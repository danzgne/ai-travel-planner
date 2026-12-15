import type { Stop } from "./types.ts";

export interface Menu {
  id: string;
  name: string;
  kind: string;
  priceVnd: number;
}

export interface Day {
  date: string;
  stops: { stop: Stop; index: number }[]; // index = position in the plan, which violation pointers use
}

export function groupByDay(stops: Stop[]): Day[] {
  const days = new Map<string, Day>();
  stops.forEach((stop, index) => {
    const d = days.get(stop.date) ?? { date: stop.date, stops: [] };
    d.stops.push({ stop, index });
    days.set(stop.date, d);
  });
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// sessionStorage keys of a plan's unsaved edits are this prefix plus the plan id (cleared on sign-out).
export const DRAFT_PREFIX = "plan-draft:";

// 2026-12-16 -> 16/12/2026
export const dateLabel = (iso: string) => iso.split("-").reverse().join("/");

const toMinutes = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const toHhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Times for a stop added on `date`: it starts 15 minutes after the day's last stop ends (or at the
 * trip's start hour), lasts an hour, and ends no later than the trip's end hour.
 */
export function newStopTimes(
  stops: Stop[],
  date: string,
  hours: { from: string; to: string },
): { start: string; end: string } {
  const from = toMinutes(hours.from);
  const to = toMinutes(hours.to);
  const ends = stops.filter((s) => s.date === date).map((s) => toMinutes(s.end));
  let start = ends.length > 0 ? Math.max(...ends) + 15 : from;
  if (start >= to) start = Math.max(from, to - 60);
  const end = Math.min(start + 60, to);
  return { start: toHhmm(start), end: toHhmm(end) };
}
