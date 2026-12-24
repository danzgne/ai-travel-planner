import type { LogLine } from "../store/types.ts";
import { num, texts } from "./lines.ts";

export const SESSION_EVENTS = [
  "trip.created",
  "plan.started",
  "plan.checked",
  "run.planned",
  "plan.edited",
  "save.refused",
  "plan.saved",
] as const;

/**
 * One entry a request: from `trip.created`, when the request is opened, to its first `plan.saved`.
 * Everything after that save is left out.
 */
export function sessionsOf(lines: readonly LogLine[]) {
  const byTrip = new Map<string, LogLine[]>();
  for (const line of lines) {
    const { tripId } = line.ids;
    if (tripId) byTrip.set(tripId, [...(byTrip.get(tripId) ?? []), line]);
  }
  return [...byTrip]
    .flatMap(([tripId, all]) => {
      const opened = all.find((line) => line.event === "trip.created");
      if (!opened) return [];
      const end = all.findIndex((line) => line.event === "plan.saved");
      const until = end === -1 ? all : all.slice(0, end + 1);
      const saved = end === -1 ? undefined : all[end];
      const of = (event: (typeof SESSION_EVENTS)[number]) =>
        until.filter((line) => line.event === event);
      const manual = of("plan.started").length > 0;
      const blocked = [...of("plan.checked"), ...of("save.refused")];
      return [
        {
          tripId,
          planId: until.findLast((line) => line.ids.planId)?.ids.planId ?? null,
          runId: until.findLast((line) => line.ids.runId)?.ids.runId ?? null,
          mode: manual ? ("manual" as const) : ("agent" as const),
          request: opened.data,
          openedAt: opened.time,
          savedAt: saved?.time ?? null,
          seconds: saved
            ? Math.round((Date.parse(saved.time) - Date.parse(opened.time)) / 100) / 10
            : null,
          violationsBlocked: blocked.flatMap((line) => texts(line, "violations")),
          refusedSaves: of("save.refused").length,
          edits: of("plan.edited").reduce((sum, line) => sum + num(line, "changes"), 0),
        },
      ];
    })
    .toSorted((a, b) => b.openedAt.localeCompare(a.openedAt));
}
