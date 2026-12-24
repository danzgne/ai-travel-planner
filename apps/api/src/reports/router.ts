import express from "express";
import { z } from "zod";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import { tagRequest } from "../obs/http.ts";
import type { Logger } from "../obs/logger.ts";
import { visiblePlan } from "../plans-v2/access.ts";
import { sendNotFound } from "../problems.ts";
import type { Stop } from "../shared/types.ts";
import { REPORT_KINDS, type StopReport, type Store } from "../store/types.ts";

const body = z.object({
  date: z.string("Send the stop's date."),
  place: z.string("Send the stop's place id."),
  kind: z.enum(REPORT_KINDS, "Use closed, wrong-price, too-far or not-a-fit."),
  note: z.string().trim().max(500, "Use at most 500 characters.").default(""),
});

export const reportView = ({ reporterId, ...report }: StopReport, viewerId: string) => ({
  ...report,
  mine: reporterId === viewerId,
});

export function reportsRouter(store: Store, now: () => Date, logger: Logger) {
  const router = express.Router();
  const signedIn = requireUser(store, now);

  router.post<{ planId: string }>("/plans/:planId/reports", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    const found = await visiblePlan(store, req.params.planId, userId);
    if (!found) return sendNotFound(res);
    const json = await readJsonObject(req, res);
    if (!json) return;
    const parsed = body.safeParse(json);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);

    const { plan } = found;
    const { date, place, kind, note } = parsed.data;
    const saved = (await store.lastSaved(plan.id))?.stops as Stop[] | undefined;
    // Only what the caller can see: a member must not learn a draft's stops from the answer.
    const seen = plan.authorId === userId || plan.coEditing ? plan.stops : [];
    const inPlan = [...seen, ...(saved ?? [])].some((s) => s.date === date && s.place === place);
    if (!inPlan) {
      return sendIssues(res, [{ path: ["place"], message: "This stop is not in the plan." }]);
    }
    const report = await store.createReport(
      { planId: plan.id, runId: plan.runId, reporterId: userId, placeId: place, date, kind, note },
      now(),
    );
    const ids = tagRequest(res, {
      planId: plan.id,
      tripId: plan.tripId,
      reportId: report.id,
      ...(plan.runId && { runId: plan.runId }),
    });
    logger.log("warn", "stop.reported", ids, { place, date, kind });
    res.status(201).json(reportView(report, userId));
  });

  router.get("/reports", signedIn, async (_req, res) => {
    const userId = res.locals.userId as string;
    const role = await store.roleOf(userId);
    const all = role === "admin" || role === "observer";
    const reports = await store.reports(all ? {} : { userId });
    res.json({ reports: reports.map((report) => reportView(report, userId)) });
  });

  return router;
}
