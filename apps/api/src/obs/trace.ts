import type { LogLine } from "../store/types.ts";
import { num, text } from "./lines.ts";

const KINDS: Readonly<Record<string, "tool" | "model" | "repair" | "validator" | "step">> = {
  "tool.call": "tool",
  "model.call": "model",
  "repair.round": "repair",
  "validator.run": "validator",
  "run.started": "step",
  "run.proposed": "step",
  "run.confirmed": "step",
  "run.planned": "step",
  "run.failed": "step",
  "run.unschedulable": "step",
  "plan.edited": "step",
  "save.refused": "step",
  "plan.saved": "step",
  "stop.reported": "step",
};

function nameOf(line: LogLine) {
  if (line.event === "tool.call") return text(line, "tool") ?? line.event;
  if (line.event === "model.call") return text(line, "model") ?? line.event;
  if (line.event === "repair.round") return `repair round ${num(line, "round")}`;
  if (line.event === "validator.run") return `backend validator, ${text(line, "where")}`;
  return line.event;
}

/** The steps of one run, in order. `startMs` counts agent time, over both halves of the run. */
export const traceOf = (lines: readonly LogLine[]) =>
  lines.flatMap((line) => {
    const kind = KINDS[line.event];
    if (!kind) return [];
    const { startMs, durationMs, ...detail } = line.data;
    return [
      {
        kind,
        name: nameOf(line),
        time: line.time,
        startMs: typeof startMs === "number" ? startMs : null,
        durationMs: typeof durationMs === "number" ? durationMs : null,
        ok: detail.ok !== false && line.level === "info",
        detail,
      },
    ];
  });
