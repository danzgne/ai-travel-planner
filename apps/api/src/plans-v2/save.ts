import type { RequestHandler, Response } from "express";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { requestIds, tagRequest } from "../obs/http.ts";
import { errorText, type Logger } from "../obs/logger.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import { priceStops } from "../rules/index.ts";
import type { Spending, Stop, Violation } from "../shared/types.ts";
import type { Store } from "../store/types.ts";
import { tripRequestOf } from "../trips/trip-request.ts";
import { MAX_REVISION, visiblePlan } from "./access.ts";
import { checkPlan } from "./check.ts";
import { planView } from "./view.ts";

const RETRY_AFTER_SECONDS = 30;

/** `POST /v2/plans/:planId/save`: steps 2 to 11 of `post-plans-save.md` section 5, in order. */
export function savePlan(
  store: Store,
  data: Dataset,
  now: () => Date,
  logger: Logger,
): RequestHandler<{ planId: string }> {
  const replay = (res: Response, saved: unknown) => {
    res.set("Idempotent-Replayed", "true").json(saved);
  };

  return async (req, res) => {
    const userId = res.locals.userId as string;
    const found = await visiblePlan(store, req.params.planId, userId);
    if (!found) return sendNotFound(res);
    const { plan, trip } = found;
    tagRequest(res, { tripId: trip.id, ...(plan.runId && { runId: plan.runId }) });
    tagRequest(res, { planId: plan.id });
    if (plan.authorId !== userId) {
      return sendProblem(res, "not-plan-author", "Only the plan's author can save it.");
    }
    const body = await readJsonObject(req, res);
    if (!body) return;
    const { revision } = body;
    if (
      typeof revision !== "number" ||
      !Number.isInteger(revision) ||
      revision < 1 ||
      revision > MAX_REVISION
    ) {
      return sendIssues(res, [
        { path: ["revision"], message: "Use a whole number from 1 to 2147483647." },
      ]);
    }
    const stored = await store.savedResponse(plan.id, revision);
    if (stored) return replay(res, stored);

    if (!(await store.beginSave(plan.id, now()))) {
      return sendProblem(res, "save-in-progress", "Another save of this plan is being processed.");
    }
    // From here the lock is ours: every way out but a finished save frees it, before the answer.
    let finished = false;
    const underLock = async (): Promise<() => void> => {
      // A save that finished between the check above and the lock is a replay, not a second save.
      const late = await store.savedResponse(plan.id, revision);
      if (late) return () => replay(res, late);
      const current = await store.plan(plan.id);
      if (current?.revision !== revision) {
        return () =>
          sendProblem(res, "revision-conflict", "The plan has changed since you reviewed it.", {
            currentRevision: current?.revision ?? 0,
          });
      }

      const request = await tripRequestOf(store, trip);
      let violations: Violation[];
      let spending: Spending;
      let stops: (Stop & { items: (Stop["items"][number] & { unitPriceVnd: number })[] })[];
      try {
        violations = checkPlan({
          stops: current.stops,
          request,
          data,
          where: "save",
          log: (level, event, fields) => logger.log(level, event, requestIds(res), fields),
        });
        spending = priceStops(current.stops, request, data);
        stops = current.stops.map((stop) => ({
          ...stop,
          items: stop.items.map((line) => ({
            ...line,
            unitPriceVnd: data.menuItem(line.item)?.priceVnd ?? 0,
          })),
        }));
      } catch (error) {
        logger.log("error", "validator.failed", requestIds(res), { error: errorText(error) });
        return () => {
          res.set("Retry-After", String(RETRY_AFTER_SECONDS));
          sendProblem(res, "validator-unavailable", "The plan cannot be validated right now.");
        };
      }
      if (violations.length > 0) {
        const n = violations.length;
        logger.log("warn", "save.refused", requestIds(res), {
          revision,
          violations: violations.map((v) => v.code),
        });
        return () =>
          sendProblem(res, "plan-invalid", `${n} ${n === 1 ? "rule is" : "rules are"} broken`, {
            violations,
          });
      }

      const savedAt = now().toISOString();
      const response = {
        ...planView({ ...current, savedRevision: revision, savedAt }, [], spending),
        stops,
      };
      if (!(await store.finishSave(plan.id, revision, response, savedAt))) {
        const currentRevision = (await store.plan(plan.id))?.revision ?? 0;
        return () =>
          sendProblem(res, "revision-conflict", "The plan has changed since you reviewed it.", {
            currentRevision,
          });
      }
      finished = true;
      logger.log("info", "plan.saved", requestIds(res), {
        revision,
        mode: plan.runId ? "agent" : "manual",
      });
      return () => res.json(response);
    };

    let answer: () => void;
    try {
      answer = await underLock();
    } finally {
      if (!finished) await store.abortSave(plan.id);
    }
    answer();
  };
}
