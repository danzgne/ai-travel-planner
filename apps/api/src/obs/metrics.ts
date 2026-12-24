import type { LogLine } from "../store/types.ts";
import { num, text, texts } from "./lines.ts";
import { SLO, sloOf } from "./slo.ts";

const HOUR_MS = 3_600_000;

export const METRIC_EVENTS = [
  "tool.call",
  "model.call",
  "repair.round",
  "plan.checked",
  "run.proposed",
  "run.planned",
  "run.failed",
  "save.refused",
] as const;

/** Nearest rank: the smallest value that at least `p` of the values do not exceed. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? null;
}

function countBy(keys: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

type Window = { now: Date; hours: number; capMicroUsd: number };

/** `lines` must reach back to the start of the month, 7 days or `hours`, whichever is earliest. */
export function metricsOf(all: readonly LogLine[], { now, hours, capMicroUsd }: Window) {
  const from = now.getTime() - hours * HOUR_MS;
  const after = (ms: number) => all.filter((line) => Date.parse(line.time) >= ms);
  const lines = after(from);
  const of = (event: (typeof METRIC_EVENTS)[number]) => lines.filter((l) => l.event === event);

  const planned = of("run.planned");
  const failed = of("run.failed");
  const seconds = planned.map((line) => num(line, "seconds"));
  const tools = of("tool.call");
  const calls = of("model.call");
  const runCalls = calls.filter((line) => line.ids.runId !== undefined);
  const plannedIds = new Set(planned.map((line) => line.ids.runId));
  const planCost = runCalls
    .filter((line) => plannedIds.has(line.ids.runId))
    .reduce((sum, line) => sum + num(line, "costMicroUsd"), 0);

  const firstHour = Math.floor(from / HOUR_MS) + 1;
  const lastHour = Math.floor(now.getTime() / HOUR_MS);
  const perHour = countBy(
    planned.map((line) => String(Math.floor(Date.parse(line.time) / HOUR_MS))),
  );
  const plansPerHour = Array.from({ length: Math.max(1, lastHour - firstHour + 1) }, (_, i) => ({
    hour: new Date((firstHour + i) * HOUR_MS).toISOString(),
    plans: perHour[String(firstHour + i)] ?? 0,
  }));

  // A limit reached while proposing is still in the warning of the plan: count a run once per limit.
  const stops = new Set(
    [...of("run.proposed"), ...planned].flatMap((line) => {
      const code = text(line, "warning");
      return code ? [`${line.ids.runId} ${code}`] : [];
    }),
  );
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const spent = after(monthStart)
    .filter((line) => line.event === "model.call")
    .reduce((sum, line) => sum + num(line, "costMicroUsd"), 0);

  return {
    from: new Date(from).toISOString(),
    to: now.toISOString(),
    plans: planned.length,
    failedRuns: failed.length,
    plansPerHour,
    planSeconds: { p50: percentile(seconds, 0.5), p90: percentile(seconds, 0.9) },
    toolCalls: { total: tools.length, wellFormed: tools.filter((l) => l.data.ok === true).length },
    repairRounds: of("repair.round").length,
    violationsBlocked: countBy(
      [...of("plan.checked"), ...of("save.refused")].flatMap((line) => texts(line, "violations")),
    ),
    limitStops: countBy([...stops].map((key) => key.split(" ")[1] ?? "")),
    model: {
      calls: calls.length,
      timeouts: calls.filter((line) => text(line, "outcome") === "timeout").length,
      errors: calls.filter((line) => line.data.ok !== true && text(line, "outcome") !== "timeout")
        .length,
      costPerPlanMicroUsd: planned.length > 0 ? Math.round(planCost / planned.length) : null,
    },
    spend: { monthMicroUsd: Math.round(spent), capMicroUsd },
    slo: { ...SLO, ...sloOf(after(now.getTime() - SLO.days * 24 * HOUR_MS)) },
  };
}
