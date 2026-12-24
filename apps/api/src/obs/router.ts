import express from "express";
import { z } from "zod";
import { requireRole } from "../auth/require-role.ts";
import { requireUser } from "../auth/require-user.ts";
import { sendIssues } from "../body.ts";
import type { LogIdName, Store } from "../store/types.ts";
import { ALERT_EVENTS } from "./alerts.ts";
import type { Logger } from "./logger.ts";
import { METRIC_EVENTS, metricsOf } from "./metrics.ts";
import { SESSION_EVENTS, sessionsOf } from "./sessions.ts";
import { SLO } from "./slo.ts";
import { traceOf } from "./trace.ts";

const HOUR_MS = 3_600_000;
const MAX_LINES = 50_000;

const hours = z.coerce.number().int().min(1).max(168).default(24);
const logsQuery = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  event: z.string().trim().min(1).max(64).optional(),
  level: z.enum(["info", "warn", "error"]).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});

type ObsOptions = { store: Store; logger: Logger; now: () => Date; capMicroUsd: number };

/** Read-only pages for the team and the markers. Lines hold ids and codes, never a name or a prompt. */
export function obsRouter({ store, logger, now, capMicroUsd }: ObsOptions) {
  const router = express.Router();
  const canRead = [requireUser(store, now), requireRole(store, "admin", "observer")];
  const back = (ms: number) => new Date(now().getTime() - ms);

  router.get("/obs/logs", ...canRead, async (req, res) => {
    const parsed = logsQuery.safeParse(req.query);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const { id, event, level, limit } = parsed.data;
    await logger.flush();
    const lines = await store.logs({ id, level, limit, ...(event && { events: [event] }) });
    res.json({
      lines: lines.map(({ ids, data, ...line }) => ({ ...line, ...ids, ...data })),
    });
  });

  router.get("/obs/runs", ...canRead, async (_req, res) => {
    await logger.flush();
    const lines = await store.logs({
      events: ["run.started", "run.planned", "run.failed"],
      since: back(SLO.days * 24 * HOUR_MS),
      limit: MAX_LINES,
    });
    const runs = new Map<string, Record<string, unknown>>();
    for (const line of lines) {
      const { runId, tripId } = line.ids;
      if (!runId) continue;
      const seen = runs.get(runId) ?? { runId, tripId, startedAt: line.time, outcome: "proposed" };
      if (line.event !== "run.started") {
        const { seconds, toolCalls, repairRounds, warning } = line.data;
        const outcome = line.event === "run.planned" ? "planned" : "failed";
        Object.assign(seen, { outcome, seconds, toolCalls, repairRounds, warning });
      }
      runs.set(runId, seen);
    }
    res.json({ runs: [...runs.values()].reverse().slice(0, 100) });
  });

  router.get<{ runId: string }>("/obs/runs/:runId/trace", ...canRead, async (req, res) => {
    await logger.flush();
    const lines = await store.logs({ id: req.params.runId, limit: 1000 });
    const own = lines.filter((line) => line.ids.runId === req.params.runId);
    const first = (name: LogIdName) => own.find((l) => l.ids[name])?.ids[name] ?? null;
    res.json({
      runId: req.params.runId,
      tripId: first("tripId"),
      planId: first("planId"),
      steps: traceOf(own),
    });
  });

  router.get("/obs/metrics", ...canRead, async (req, res) => {
    const parsed = z.object({ hours }).safeParse(req.query);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    await logger.flush();
    const at = now();
    const monthStart = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1);
    const since = new Date(Math.min(monthStart, back(SLO.days * 24 * HOUR_MS).getTime()));
    const lines = await store.logs({ events: METRIC_EVENTS, since, limit: MAX_LINES });
    res.json(metricsOf(lines, { now: at, hours: parsed.data.hours, capMicroUsd }));
  });

  router.get("/obs/sessions", ...canRead, async (_req, res) => {
    await logger.flush();
    const since = back(14 * 24 * HOUR_MS);
    const lines = await store.logs({ events: SESSION_EVENTS, since, limit: MAX_LINES });
    res.json({ sessions: sessionsOf(lines).slice(0, 200) });
  });

  router.get("/obs/alerts", ...canRead, async (_req, res) => {
    await logger.flush();
    const lines = await store.logs({ events: ALERT_EVENTS, limit: 100 });
    res.json({
      alerts: lines
        .map(({ time, event, ids, data }) => ({ time, event, ...ids, ...data }))
        .reverse(),
    });
  });

  return router;
}
