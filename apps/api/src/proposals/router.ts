import { randomUUID } from "node:crypto";
import express, { type Response } from "express";
import { createRateLimiter } from "../agent/rate-limit.ts";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { isUuid } from "../ids.ts";
import type { AlertWatcher } from "../obs/alerts.ts";
import { requestIds, tagRequest } from "../obs/http.ts";
import { errorText, type Logger } from "../obs/logger.ts";
import { checkPlan } from "../plans-v2/check.ts";
import { planView } from "../plans-v2/view.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import { priceStops } from "../rules/index.ts";
import type { Agent, Choice, RunLog, RunObserver } from "../shared/types.ts";
import type { Store, StoredProposal } from "../store/types.ts";
import { tripRequestOf } from "../trips/trip-request.ts";

const RUNS_PER_HOUR = 10;
const HOUR_MS = 3_600_000;
const RETRY_AFTER_SECONDS = 30;

type Issue = { path: PropertyKey[]; message: string };

/** The proposal as the wizard sees it. The run log stays behind `runId`. */
export const proposalView = (p: StoredProposal) => ({
  id: p.id,
  tripId: p.tripId,
  status: p.status,
  places: p.places,
  warning: p.warning,
  runId: p.runId,
  planId: p.planId,
});

/** The choice, or every issue: places must be in the proposal, once per list, and in one list only. */
function readChoice(
  body: Record<string, unknown>,
  proposal: StoredProposal,
): { choice: Choice } | { issues: Issue[] } {
  const known = new Set(proposal.places.map((p) => p.place));
  const issues: Issue[] = [];
  const flagged = new Set<string>();
  const lists: Record<"pinned" | "removed", string[]> = { pinned: [], removed: [] };
  for (const key of ["pinned", "removed"] as const) {
    const value = body[key];
    if (!Array.isArray(value) || !value.every((v) => typeof v === "string")) {
      issues.push({ path: [key], message: "Send a list of place ids." });
      continue;
    }
    lists[key] = value;
    value.forEach((id, i) => {
      if (!known.has(id)) {
        issues.push({ path: [key, i], message: "This place is not in the proposal." });
        flagged.add(`${key}/${i}`);
      } else if (value.indexOf(id) !== i) {
        issues.push({ path: [key, i], message: "This place is already in the list." });
        flagged.add(`${key}/${i}`);
      }
    });
  }
  lists.removed.forEach((id, i) => {
    if (lists.pinned.includes(id) && !flagged.has(`removed/${i}`)) {
      issues.push({ path: ["removed", i], message: "A place cannot be pinned and removed." });
    }
  });
  return issues.length > 0 ? { issues } : { choice: lists };
}

type ProposalsOptions = {
  store: Store;
  data: Dataset;
  now: () => Date;
  logger: Logger;
  alerts: AlertWatcher;
  agent?: Agent;
};

export function proposalsRouter({ store, data, now, logger, alerts, agent }: ProposalsOptions) {
  const router = express.Router();
  const signedIn = requireUser(store, now);
  // One limiter for the whole app: proposing and confirming both take from it.
  const limiter = createRateLimiter({
    limit: RUNS_PER_HOUR,
    windowMs: HOUR_MS,
    now: () => now().getTime(),
  });

  const unavailable = (res: Response) => {
    res.set("Retry-After", String(RETRY_AFTER_SECONDS));
    sendProblem(res, "agent-unavailable", "The planner is not available. Try again shortly.");
  };
  /** Spends one of the caller's runs; `ok` is false when they have none left. */
  const takeRun = (userId: string) => limiter.take(userId);
  type Taken = ReturnType<typeof takeRun>;
  const sendLimited = (res: Response, taken: Taken) => {
    if (taken.ok) return;
    res.set("Retry-After", String(Math.max(1, Math.ceil(taken.retryAfterMs / 1000))));
    sendProblem(res, "rate-limited", "Too many planner runs. Try again later.");
  };
  /** True after sending 429 when the caller has used up their runs. */
  const limited = (res: Response, userId: string) => {
    const taken = takeRun(userId);
    sendLimited(res, taken);
    return !taken.ok;
  };
  const observer =
    (res: Response): RunObserver =>
    (event, data) =>
      logger.log(data.ok === false ? "warn" : "info", event, requestIds(res), data);
  /** Logs a run that ended with no plan. */
  const logFailure = (res: Response, phase: string, startedAt: number, error: unknown) => {
    logger.log("error", "run.failed", requestIds(res), {
      phase,
      seconds: Math.round((performance.now() - startedAt) / 100) / 10,
      error: errorText(error),
    });
    void alerts.check();
  };
  const totals = (run: RunLog) => ({
    seconds: run.seconds,
    toolCalls: run.toolCalls.length,
    repairRounds: run.repairRounds,
    ...run.usage,
  });
  /** The caller's own proposal with its trip, or undefined. */
  const ownProposal = async (id: string, userId: string) => {
    const proposal = isUuid(id) ? await store.proposal(id) : undefined;
    const trip = proposal && (await store.trip(proposal.tripId));
    return proposal && trip?.authorId === userId ? { proposal, trip } : undefined;
  };

  router.post<{ tripId: string }>("/trips/:tripId/proposals", signedIn, async (req, res) => {
    const { tripId } = req.params;
    const userId = res.locals.userId as string;
    const trip = isUuid(tripId) ? await store.trip(tripId) : undefined;
    if (trip?.authorId !== userId) return sendNotFound(res);
    if (!agent) return unavailable(res);
    if (limited(res, userId)) return;

    const runId = randomUUID();
    const ids = tagRequest(res, { runId, tripId });
    logger.log("info", "run.started", ids);
    const startedAt = performance.now();
    let proposed;
    try {
      proposed = await agent.propose(await tripRequestOf(store, trip), observer(res));
    } catch (error) {
      logFailure(res, "propose", startedAt, error);
      return unavailable(res);
    }
    const run = await store.createRun(trip.id, proposed.run, runId);
    const proposal = await store.createProposal({
      tripId: trip.id,
      places: proposed.places,
      warning: proposed.warning,
      runId: run.id,
    });
    logger.log("info", "run.proposed", tagRequest(res, { proposalId: proposal.id }), {
      places: proposed.places.length,
      ...totals(proposed.run),
      ...(proposed.warning && { warning: proposed.warning.code }),
    });
    res.status(201).json(proposalView(proposal));
  });

  router.get<{ proposalId: string }>("/proposals/:proposalId", signedIn, async (req, res) => {
    const own = await ownProposal(req.params.proposalId, res.locals.userId as string);
    if (!own) return sendNotFound(res);
    res.json(proposalView(own.proposal));
  });

  router.post<{ proposalId: string }>(
    "/proposals/:proposalId/confirm",
    signedIn,
    async (req, res) => {
      const userId = res.locals.userId as string;
      const own = await ownProposal(req.params.proposalId, userId);
      if (!own) return sendNotFound(res);
      const { proposal, trip } = own;
      const body = await readJsonObject(req, res);
      if (!body) return;
      const read = readChoice(body, proposal);
      if ("issues" in read) return sendIssues(res, read.issues);
      if (!agent) return unavailable(res);

      // From here the proposal is ours alone until it is finished or released.
      if ((await store.claimProposal(proposal.id, now())) !== "claimed") {
        return sendProblem(res, "already-confirmed", "This proposal has already been confirmed.");
      }
      // Once the plan exists the proposal is never released: a retry would make a second plan.
      let planned = false;
      // Release before an error answer goes out, so a client that retries at once finds it open.
      // The finally below stays as the net for thrown errors; a second release does nothing.
      const release = () => store.releaseProposal(proposal.id);
      try {
        const taken = takeRun(userId);
        if (!taken.ok) {
          await release();
          return sendLimited(res, taken);
        }
        const run = await store.run(proposal.runId);
        if (!run) throw new Error("The proposal's run is missing");
        const ids = tagRequest(res, { runId: run.id, tripId: trip.id, proposalId: proposal.id });
        logger.log("info", "run.confirmed", ids, {
          pinned: read.choice.pinned.length,
          removed: read.choice.removed.length,
        });
        const request = await tripRequestOf(store, trip);
        const startedAt = performance.now();
        let result;
        try {
          result = await agent.schedule(
            request,
            { places: proposal.places, warning: proposal.warning, run: run.log },
            read.choice,
            observer(res),
          );
        } catch (error) {
          logFailure(res, "schedule", startedAt, error);
          await release();
          return unavailable(res);
        }
        if (!result.ok) {
          logger.log("warn", "run.unschedulable", ids, { places: result.unschedulablePins });
          await release();
          return sendProblem(
            res,
            "pin-unschedulable",
            "A pinned place cannot be scheduled on any date of the trip.",
            { places: result.unschedulablePins },
          );
        }
        const { draft } = result;
        await store.updateRun(run.id, draft.run);
        const plan = await store.createPlan({
          tripId: trip.id,
          authorId: userId,
          stops: draft.stops,
          warning: draft.warning,
          runId: run.id,
        });
        planned = true;
        if (!(await store.finishProposal(proposal.id, plan.id))) {
          throw new Error("The proposal was taken over during its confirmation");
        }
        const planIds = tagRequest(res, { planId: plan.id });
        const violations = checkPlan({
          stops: plan.stops,
          request,
          data,
          where: "confirm",
          log: (level, event, fields) => logger.log(level, event, planIds, fields),
        });
        logger.log("info", "run.planned", planIds, {
          ...totals(draft.run),
          stops: plan.stops.length,
          violations: violations.length,
          ...(draft.warning && { warning: draft.warning.code }),
        });
        void alerts.check();
        res.status(201).json(planView(plan, violations, priceStops(plan.stops, request, data)));
      } finally {
        if (!planned) await store.releaseProposal(proposal.id);
      }
    },
  );

  return router;
}
