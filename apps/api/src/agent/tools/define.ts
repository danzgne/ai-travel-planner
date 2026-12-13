import { z } from "zod";
import type { Dataset } from "../../data/dataset.ts";
import { isRealDate, parseClock } from "../../data/time.ts";
import type { Stop, ToolName, TripRequest } from "../../shared/types.ts";

export type ToolContext = { trip: TripRequest; data: Dataset };
export type ToolResult = { ok: true; value: unknown } | { ok: false; error: string };
export type Tool = { name: ToolName; invoke(ctx: ToolContext, args: unknown): ToolResult };

export const ok = (value: unknown): ToolResult => ({ ok: true, value });
export const fail = (error: string): ToolResult => ({ ok: false, error });

function describe(issue: z.core.$ZodIssue | undefined) {
  if (!issue) return "invalid arguments";
  const at = issue.path.join(".");
  return at ? `${at}: ${issue.message}` : issue.message;
}

export function defineTool<S extends z.ZodType>(
  name: ToolName,
  args: S,
  run: (ctx: ToolContext, args: z.output<S>) => ToolResult,
): Tool {
  return {
    name,
    invoke(ctx, raw) {
      const parsed = args.safeParse(raw);
      return parsed.success
        ? run(ctx, parsed.data)
        : fail(`${name}: ${describe(parsed.error.issues[0])}`);
    },
  };
}

export const id = z.string().min(1, "must not be empty");
export const date = z.string().refine(isRealDate, "must be a real YYYY-MM-DD date");
export const clock = z.string().refine((time) => parseClock(time) !== null, "must be HH:MM");

const minuteOf = (time: string) => parseClock(time) ?? 0;

const planItem = z.object({
  item: id,
  qty: z.int().min(1).optional(),
  for: z
    .array(id)
    .min(1)
    .refine((who) => new Set(who).size === who.length, "lists a member twice")
    .optional(),
});
const planStop = z
  .object({ date, place: id, start: clock, end: clock, items: z.array(planItem) })
  .refine((stop) => minuteOf(stop.start) < minuteOf(stop.end), "start must be before end");

export const stopsArgs = z.strictObject({ stops: z.array(planStop) });

export function toStops(trip: TripRequest, stops: z.output<typeof planStop>[]): Stop[] {
  const everyone = trip.members.map((member) => member.id);
  return stops.map(({ date, place, start, end, items }) => ({
    date,
    place,
    start,
    end,
    items: items.map((line) => ({
      item: line.item,
      qty: line.qty ?? 1,
      for: line.for ?? everyone,
    })),
  }));
}
