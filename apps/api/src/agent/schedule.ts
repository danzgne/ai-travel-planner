import type { Dataset, MenuItem, Place } from "../data/dataset.ts";
import { formatClock, parseClock, weekdayOf, type Weekday } from "../data/time.ts";
import type { Slot, Stop, TripRequest } from "../shared/types.ts";

export type Candidate = { place: string; score: number; slot: Slot; pinned: boolean };
export type Rain = (date: string) => readonly (number | null)[] | undefined;

const MAX_STOPS_PER_DAY = 5;
const MIN_STOP_MINUTES = 30;
const RAIN_LIMIT = 60;
const PINNED = 1000;
const SLOT_MATCH = 3;

export function memberLimitVnd(trip: TripRequest) {
  if (trip.budget.kind === "individual") return trip.budget.amountVnd;
  const caps = trip.members.flatMap((m) => (m.capVnd === null ? [] : [m.capVnd]));
  return caps.length === 0 ? null : Math.min(...caps);
}

// Ticket names for children, students, seniors and policy groups. Matched on lowercase Vietnamese.
const CONCESSION =
  /trẻ em|trẻ nhỏ|em bé|học sinh|sinh viên|hssv|u22|cao tuổi|chính sách|khuyết tật|thương binh|giảm|dưới \d|cao 0,\d|họa sĩ|hoạ sĩ|nhà nghiên cứu|giảng viên/;

const isConcession = (item: MenuItem) => CONCESSION.test(item.name.normalize("NFC").toLowerCase());

export function itemFor(place: Place): MenuItem | undefined {
  const tickets = place.menu.filter((item) => item.kind === "ticket");
  const adult = tickets.filter((item) => !isConcession(item));
  const choices = adult.length > 0 ? adult : tickets.length > 0 ? tickets : place.menu;
  return choices.reduce<MenuItem | undefined>(
    (cheapest, item) =>
      cheapest === undefined || item.priceVnd < cheapest.priceVnd ? item : cheapest,
    undefined,
  );
}

export function canAfford(trip: TripRequest, spentEachVnd: number, priceVnd: number) {
  const each = spentEachVnd + priceVnd;
  const limit = memberLimitVnd(trip);
  if (limit !== null && each > limit) return false;
  return trip.budget.kind === "individual" || each * trip.members.length <= trip.budget.totalVnd;
}

function slotAt(minute: number): Slot {
  if (minute < 11 * 60) return "morning";
  if (minute < 14 * 60) return "midday";
  if (minute < 18 * 60) return "afternoon";
  return "evening";
}

function firstWetHour(rain: readonly (number | null)[] | undefined, start: number, end: number) {
  if (!rain) return null;
  for (let hour = Math.floor(start / 60); hour < Math.ceil(end / 60); hour++) {
    const chance = rain[hour];
    if (chance !== null && chance !== undefined && chance > RAIN_LIMIT) return hour;
  }
  return null;
}

type Day = {
  date: string;
  weekday: Weekday;
  rain: readonly (number | null)[] | undefined;
  close: number;
};

function slotFor(place: Place, day: Day, arrive: number) {
  const length = Math.max(place.typicalDurationMin, MIN_STOP_MINUTES);
  for (const period of place.hours?.[day.weekday] ?? []) {
    let start = Math.max(arrive, period.opens);
    for (;;) {
      const end = Math.min(start + length, period.closes, day.close);
      if (end - start < MIN_STOP_MINUTES) break;
      const wet = place.setting === "outdoor" ? firstWetHour(day.rain, start, end) : null;
      if (wet === null) return { start, end };
      start = (wet + 1) * 60;
    }
  }
  return null;
}

export function scheduleStops(
  trip: TripRequest,
  data: Dataset,
  candidates: readonly Candidate[],
  rain: Rain,
) {
  const everyone = trip.members.map((m) => m.id);
  const from = parseClock(trip.hours.from) ?? 0;
  const close = parseClock(trip.hours.to) ?? 24 * 60;
  const used = new Set<string>();
  const stops: Stop[] = [];
  let spentEachVnd = 0;

  for (const date of [...trip.dates].sort()) {
    const day: Day = { date, weekday: weekdayOf(date), rain: rain(date), close };
    let now = from;
    let at = trip.startingPoint;
    for (let count = 0; count < MAX_STOPS_PER_DAY; count++) {
      let best: { place: Place; item: MenuItem; start: number; end: number; key: number } | null =
        null;
      for (const candidate of candidates) {
        const place = data.place(candidate.place);
        const item = place && itemFor(place);
        const travel = place ? data.travelMinutes(at, place.id) : null;
        if (!place || !item || used.has(place.id) || travel === null) continue;
        if (!canAfford(trip, spentEachVnd, item.priceVnd)) continue;
        const arrive = now + travel;
        const slot = slotFor(place, day, arrive);
        if (!slot) continue;
        const key =
          (candidate.pinned ? PINNED : 0) +
          candidate.score +
          (slotAt(slot.start) === candidate.slot ? SLOT_MATCH : 0) -
          (slot.start - arrive) / 30 -
          travel / 15;
        if (!best || key > best.key) best = { place, item, ...slot, key };
      }
      if (!best) break;
      used.add(best.place.id);
      spentEachVnd += best.item.priceVnd;
      stops.push({
        date,
        place: best.place.id,
        start: formatClock(best.start),
        end: formatClock(best.end),
        items: [{ item: best.item.id, qty: 1, for: everyone }],
      });
      now = best.end;
      at = best.place.id;
    }
  }

  const unplacedPins = candidates.filter((c) => c.pinned && !used.has(c.place)).map((c) => c.place);
  return { stops, unplacedPins };
}
