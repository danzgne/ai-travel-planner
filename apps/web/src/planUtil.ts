import type { DragEvent } from "react";
import { DAYS, DAY_LABELS } from "./labels.ts";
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

/** The stops by day. `dates` adds the days that have none yet. */
export function groupByDay(stops: Stop[], dates: string[] = []): Day[] {
  const days = new Map<string, Day>(dates.map((date) => [date, { date, stops: [] }]));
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

// 2026-12-16 -> Thứ 4
export const weekdayLabel = (iso: string) =>
  DAY_LABELS[DAYS[(new Date(`${iso}T00:00Z`).getUTCDay() + 6) % 7] ?? "mon"];

const DAY_COLORS = ["var(--g-culture)", "var(--g-food)", "var(--g-fun)", "var(--g-nature)"];
/** The colour of the plan's nth day, on the map and on its stops. */
export const dayColor = (n: number) => DAY_COLORS[n % DAY_COLORS.length] ?? "var(--accent)";

const toMinutes = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const toHhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Times for a stop added on `date`: it starts 15 minutes after the day's last stop ends (or 30
 * minutes after the trip's start hour, to get there from the starting point), lasts an hour, and
 * ends no later than the trip's end hour.
 */
export function newStopTimes(
  stops: Stop[],
  date: string,
  hours: { from: string; to: string },
): { start: string; end: string } {
  const from = toMinutes(hours.from);
  const to = toMinutes(hours.to);
  const ends = stops.filter((s) => s.date === date).map((s) => toMinutes(s.end));
  let start = ends.length > 0 ? Math.max(...ends) + 15 : from + 30;
  if (start >= to) start = Math.max(from, to - 60);
  const end = Math.min(start + 60, to);
  return { start: toHhmm(start), end: toHhmm(end) };
}

/** What an editor can change in a stop. A saved plan also carries unit prices, which are not an edit. */
export const stopKey = ({ date, place, start, end, items }: Stop) =>
  JSON.stringify([date, place, start, end, items.map((i) => [i.item, i.qty, [...i.for].sort()])]);
export const sameStops = (a: Stop[], b: Stop[]) =>
  a.length === b.length && a.every((stop, i) => b[i] && stopKey(stop) === stopKey(b[i]));

/** Moves a stop to the place of another on its day. The time slots stay; what fills them shifts. */
export function reorderStops(stops: Stop[], from: number, to: number): Stop[] {
  const date = stops[from]?.date;
  if (date === undefined || stops[to]?.date !== date || from === to) return stops;
  const slots = stops.flatMap((s, i) => (s.date === date ? [i] : []));
  const order = slots.filter((i) => i !== from);
  order.splice(slots.indexOf(to), 0, from);
  return stops.map((slot, i) => {
    const filler = stops[order[slots.indexOf(i)] ?? i];
    return filler ? { ...filler, date: slot.date, start: slot.start, end: slot.end } : slot;
  });
}

/** Moves a stop to the end of another day. */
export function moveToDay(
  stops: Stop[],
  index: number,
  date: string,
  hours: { from: string; to: string },
): Stop[] {
  const stop = stops[index];
  if (!stop || stop.date === date) return stops;
  const rest = stops.filter((_, i) => i !== index);
  return [...rest, { ...stop, date, ...newStopTimes(rest, date, hours) }];
}

const DRAG_TYPE = "application/x-plan";
export type Dragged = { stop: number } | { place: string };

export const startDrag = (e: DragEvent, dragged: Dragged) => {
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(dragged));
  e.dataTransfer.effectAllowed = "move";
  const card = e.currentTarget.closest("li");
  if (card) e.dataTransfer.setDragImage(card, 12, 12);
};
export const allowDrop = (e: DragEvent) => {
  if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault();
};
export const readDrop = (e: DragEvent): Dragged | null => {
  const raw = e.dataTransfer.getData(DRAG_TYPE);
  if (!raw) return null;
  e.preventDefault();
  e.stopPropagation();
  return JSON.parse(raw) as Dragged;
};
