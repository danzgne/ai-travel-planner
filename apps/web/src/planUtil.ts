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

// 2026-12-16 -> 16/12/2026
export const dateLabel = (iso: string) => iso.split("-").reverse().join("/");

// Default end of a new stop: one hour after the start, never past 24:00.
export function plusHour(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h + 1 >= 24 ? "24:00" : `${String(h + 1).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
