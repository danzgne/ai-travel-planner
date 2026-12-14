import express from "express";
import { requireUser } from "../auth/require-user.ts";
import { isUuid } from "../ids.ts";
import { sendNotFound } from "../problems.ts";
import type { Store } from "../store/types.ts";

export function runsRouter(store: Store, now: () => Date) {
  const router = express.Router();

  router.get<{ runId: string }>("/runs/:runId", requireUser(store, now), async (req, res) => {
    const { runId } = req.params;
    const run = isUuid(runId) ? await store.run(runId) : undefined;
    const trip = run && (await store.trip(run.tripId));
    if (!run || trip?.authorId !== res.locals.userId) return sendNotFound(res);
    res.json({ id: run.id, tripId: run.tripId, ...run.log });
  });

  return router;
}
