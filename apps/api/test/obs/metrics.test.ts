import { describe, expect, it } from "vitest";
import { costMicroUsd } from "../../src/obs/cost.ts";
import { createLogger, scrubText } from "../../src/obs/logger.ts";
import { metricsOf, percentile } from "../../src/obs/metrics.ts";
import { sloOf } from "../../src/obs/slo.ts";
import { countChanges } from "../../src/plans-v2/changes.ts";
import type { LogLine } from "../../src/store/types.ts";
import { stopAt } from "../plans/fixture.ts";

const now = new Date("2026-12-24T10:30:00Z");
const line = (event: string, minutesAgo: number, data = {}, runId = "r1"): LogLine => ({
  time: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
  level: "info",
  service: "api",
  event,
  ids: { runId },
  data,
});

describe("metrics", () => {
  it("takes percentiles by nearest rank", () => {
    expect(percentile([], 0.9)).toBeNull();
    expect(percentile([3, 1, 2], 0.5)).toBe(2);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
  });

  it("counts a run stopped by one limit once, though both halves carry the warning", () => {
    const m = metricsOf(
      [
        line("run.proposed", 3, { warning: "tool-limit" }),
        line("run.planned", 2, { seconds: 9, warning: "tool-limit" }),
        line("run.planned", 1, { seconds: 95, warning: "time-limit" }, "r2"),
      ],
      { now, hours: 1, capMicroUsd: 5 },
    );
    expect(m.limitStops).toEqual({ "tool-limit": 1, "time-limit": 1 });
    expect(m.planSeconds).toEqual({ p50: 9, p90: 95 });
  });

  it("keeps the window apart from the month's spend", () => {
    const call = (minutesAgo: number) =>
      line("model.call", minutesAgo, { ok: true, outcome: "ok", costMicroUsd: 100 });
    const m = metricsOf([call(60 * 24 * 40), call(60 * 48), call(5)], {
      now,
      hours: 24,
      capMicroUsd: 5_000_000,
    });
    expect(m.model.calls).toBe(1);
    expect(m.spend.monthMicroUsd).toBe(200);
  });

  it("counts a slow plan and a failed run against the SLO", () => {
    const ok = Array.from({ length: 9 }, () => line("run.planned", 1, { seconds: 60 }));
    expect(sloOf(ok)).toMatchObject({ share: 1, met: true });
    expect(sloOf([...ok, line("run.failed", 1)])).toMatchObject({ share: 0.9, met: true });
    expect(sloOf([...ok, line("run.failed", 1), line("run.planned", 1, { seconds: 61 })]).met).toBe(
      false,
    );
    expect(sloOf([])).toMatchObject({ share: null, met: true });
  });

  it("prices a call at the model's list price, and not at all for an unknown model", () => {
    expect(costMicroUsd("claude-haiku-5-5", { inputTokens: 1953, outputTokens: 2154 })).toBe(
      1272.3,
    );
    expect(costMicroUsd("other", { inputTokens: 1, outputTokens: 1 })).toBeUndefined();
  });
});

describe("the logger", () => {
  it("removes addresses, keys, tokens and database URLs from text", () => {
    const text = scrubText(
      "ana@example.com sk-ant-api03-abc_DEF Bearer abc.def postgres://u:p@host/db",
    );
    expect(text).toBe("[email] [key] Bearer [token] [database]");
  });

  it("keeps running when the store is down, and says so", async () => {
    const printed: string[] = [];
    const logger = createLogger({
      now: () => now,
      write: (l) => printed.push(l),
      store: {
        appendLogs: () => Promise.reject(new Error("db down")),
        logs: () => Promise.resolve([]),
      },
    });
    logger.log("info", "x");
    await logger.flush();
    expect(printed.map((l) => (JSON.parse(l) as { event: string }).event)).toEqual([
      "x",
      "log.store-failed",
    ]);
  });
});

describe("countChanges", () => {
  const [a, b, c] = ["09:00", "11:00", "13:00"].map((start) => stopAt(["u"], { start }));
  it("counts stops added, removed or changed, not reordered", () => {
    if (!a || !b || !c) throw new Error("fixture");
    expect(countChanges([a, b], [b, a])).toBe(0);
    expect(countChanges([a, b], [a])).toBe(1);
    expect(countChanges([a], [a, b, c])).toBe(2);
    expect(countChanges([a, b], [a, { ...b, end: "15:00" }])).toBe(1);
  });
});
