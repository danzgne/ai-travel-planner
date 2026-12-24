import express from "express";
import { requireUser } from "../auth/require-user.ts";
import { isUuid } from "../ids.ts";
import { sendNotFound } from "../problems.ts";
import { reportView } from "../reports/router.ts";
import type { Store } from "../store/types.ts";

export function runsRouter(store: Store, now: () => Date) {
  const router = express.Router();

  router.get<{ runId: string }>("/runs/:runId", requireUser(store, now), async (req, res) => {
    const { runId } = req.params;
    const run = isUuid(runId) ? await store.run(runId) : undefined;
    const trip = run && (await store.trip(run.tripId));
    const userId = res.locals.userId as string;
    if (!run || !trip) return sendNotFound(res);
    if (trip.authorId !== userId) {
      const role = await store.roleOf(userId);
      if (role !== "admin" && role !== "observer") return sendNotFound(res);
    }
    const reports = await store.reports({ runId: run.id });
    res.json({
      id: run.id,
      tripId: run.tripId,
      ...run.log,
      reports: reports.map((report) => reportView(report, userId)),
    });
  });

  return router;
}
