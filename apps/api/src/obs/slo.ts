import type { LogLine } from "../store/types.ts";
import { num } from "./lines.ts";

/** 90% of agent runs return a plan within 60 seconds of agent time, over 7 days. */
export const SLO = { target: 0.9, seconds: 60, days: 7 } as const;
/** The alert looks at a shorter window, so it fires while people are still affected. */
export const ALERT_WINDOW_MS = 3_600_000;
export const RUN_ENDS = ["run.planned", "run.failed"] as const;

export type SloState = { good: number; total: number; share: number | null; met: boolean };

export function sloOf(lines: readonly LogLine[]): SloState {
  const ends = lines.filter((line) => RUN_ENDS.some((event) => event === line.event));
  const good = ends.filter(
    (line) => line.event === "run.planned" && num(line, "seconds") <= SLO.seconds,
  ).length;
  const total = ends.length;
  const share = total === 0 ? null : good / total;
  return { good, total, share, met: share === null || share >= SLO.target };
}
