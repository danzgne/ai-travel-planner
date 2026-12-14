import express from "express";
import { z } from "zod";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { isRealDate, parseClock } from "../data/time.ts";
import { isUuid } from "../ids.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import { priceStops, validatePlan } from "../rules/index.ts";
import type { Stop } from "../shared/types.ts";
import type { Store, StoredPlan, StoredTrip } from "../store/types.ts";
import { tripRequestOf } from "../trips/trip-request.ts";
import { MAX_REVISION, visiblePlan } from "./access.ts";
import { savePlan } from "./save.ts";
import { planView } from "./view.ts";

const MAX_STOPS = 40;
const clock = (message: string) => z.string(message).refine((v) => parseClock(v) !== null, message);

const line = z.object({
  item: z.string("Use a menu item id."),
  qty: z
    .number("Use a whole number, at least 1.")
    .int("Use a whole number, at least 1.")
    .min(1, "Use a whole number, at least 1."),
  for: z
    .array(z.string("Use a user id."), "Send a list of user ids.")
    .min(1, "Name at least one member.")
    .refine((ids) => new Set(ids).size === ids.length, "A member appears twice."),
});
const stopShape = z.object({
  date: z.string("Use YYYY-MM-DD.").refine(isRealDate, "Use a real date as YYYY-MM-DD."),
  place: z.string("Use a place id."),
  start: clock("Use HH:MM."),
  end: clock("Use HH:MM."),
  items: z.array(line, "Send a list of items."),
});
const putBody = z.object({
  revision: z
    .number("Use a whole number, at least 1.")
    .int("Use a whole number, at least 1.")
    .min(1, "Use a whole number, at least 1.")
    .max(MAX_REVISION, "Use a whole number from 1 to 2147483647."),
  stops: z
    .array(stopShape, "Send a list of stops.")
    .max(MAX_STOPS, `Send at most ${MAX_STOPS} stops.`),
});

const byDateThenStart = (a: Stop, b: Stop) =>
  a.date.localeCompare(b.date) || (parseClock(a.start) ?? 0) - (parseClock(b.start) ?? 0);

export function plansRouter(store: Store, data: Dataset, now: () => Date) {
  const router = express.Router();
  const signedIn = requireUser(store, now);

  /** The Plan as the author sees it now: violations and spending against the trip as it is. */
  const liveView = async (plan: StoredPlan, trip: StoredTrip) => {
    const request = await tripRequestOf(store, trip);
    return planView(
      plan,
      validatePlan(plan.stops, request, data),
      priceStops(plan.stops, request, data),
    );
  };

  router.get<{ planId: string }>("/plans/:planId", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    const found = await visiblePlan(store, req.params.planId, userId);
    if (!found) return sendNotFound(res);
    if (found.plan.authorId === userId)
      return void res.json(await liveView(found.plan, found.trip));
    // A member sees what was saved, never a newer draft.
    const saved = await store.lastSaved(found.plan.id);
    if (!saved) return sendNotFound(res);
    res.json(saved);
  });

  router.put<{ planId: string }>("/plans/:planId", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    const found = await visiblePlan(store, req.params.planId, userId);
    if (!found) return sendNotFound(res);
    if (found.plan.authorId !== userId) {
      return sendProblem(res, "not-plan-author", "Only the plan's author can edit it.");
    }
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = putBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const stops: Stop[] = parsed.data.stops.toSorted(byDateThenStart);
    const updated = await store.updatePlanStops(found.plan.id, parsed.data.revision, stops);
    if (!updated) return sendNotFound(res);
    if ("currentRevision" in updated) {
      return sendProblem(res, "revision-conflict", "The plan has changed since you edited it.", {
        currentRevision: updated.currentRevision,
      });
    }
    res.json(await liveView(updated, found.trip));
  });

  router.post("/plans/:planId/save", signedIn, savePlan(store, data, now));

  router.get<{ groupId: string }>("/groups/:groupId/plans", signedIn, async (req, res) => {
    const { groupId } = req.params;
    const member = isUuid(groupId) && (await store.isMember(groupId, res.locals.userId as string));
    if (!member) return sendNotFound(res);
    res.json({ plans: await store.savedPlansOfGroup(groupId) });
  });

  return router;
}
