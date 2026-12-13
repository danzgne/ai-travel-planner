import { candidateProblems, fitsOpeningHours, type Dataset, type Place } from "../data/dataset.ts";
import { formatClock, isRealDate, parseClock, weekdayOf } from "../data/time.ts";
import type { Stop, TripRequest, ValidatePlan, Violation } from "../shared/types.ts";
import { priceStops } from "./price.ts";

const RAIN_LIMIT_PERCENT = 60;
const FORECAST_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

type Timed = { index: number; stop: Stop; start: number; end: number };

function problem(code: Violation["code"], pointer: string, detail: string): Violation {
  return { code, pointer, detail };
}

function inForecast(date: string, asOf: string) {
  if (!isRealDate(date) || !isRealDate(asOf)) return false;
  const days = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / DAY_MS;
  return days >= 0 && days < FORECAST_DAYS;
}

function closedProblem(place: Place, stop: Stop, start: number, end: number, at: string) {
  if (!isRealDate(stop.date) || fitsOpeningHours(place, weekdayOf(stop.date), start, end))
    return [];
  const day = weekdayOf(stop.date);
  const periods = place.hours?.[day] ?? [];
  const open = periods.length
    ? `open ${periods.map((p) => `${formatClock(p.opens)}-${formatClock(p.closes)}`).join(", ")} on ${day}`
    : `closed on ${day}`;
  return [problem("closed", at, `${open}; the stop is ${stop.start}-${stop.end}`)];
}

function rainProblem(
  place: Place,
  stop: Stop,
  start: number,
  end: number,
  trip: TripRequest,
  data: Dataset,
  at: string,
) {
  if (place.setting !== "outdoor" || !inForecast(stop.date, trip.asOf)) return [];
  const rain = data.rain(stop.date);
  if (!rain) return [];
  const wet: string[] = [];
  for (let hour = Math.floor(start / 60); hour < Math.ceil(end / 60); hour++) {
    const chance = rain[hour];
    if (typeof chance === "number" && chance > RAIN_LIMIT_PERCENT)
      wet.push(`${hour}:00 ${chance}%`);
  }
  return wet.length
    ? [
        problem(
          "rain",
          at,
          `outdoor stop with a chance of rain above ${RAIN_LIMIT_PERCENT}%: ${wet.join(", ")}`,
        ),
      ]
    : [];
}

function itemProblems(stop: Stop, s: number, trip: TripRequest, data: Dataset) {
  const found: Violation[] = [];
  const members = new Set(trip.members.map((m) => m.id));
  const chose = new Set<string>();
  stop.items.forEach((line, i) => {
    const item = data.menuItem(line.item);
    if (!item || item.placeId !== stop.place) {
      const why = item
        ? `belongs to ${item.placeId}, not to ${stop.place}`
        : "is not in the menu data";
      found.push(
        problem("unknown-item", `/stops/${s}/items/${i}/item`, `item ${line.item} ${why}`),
      );
    }
    line.for.forEach((who, k) => {
      chose.add(who);
      if (!members.has(who)) {
        found.push(
          problem(
            "unknown-member",
            `/stops/${s}/items/${i}/for/${k}`,
            `${who} is not a member of this trip`,
          ),
        );
      }
    });
  });
  const idle = [...members].filter((id) => !chose.has(id));
  if (idle.length) {
    found.push(problem("no-item", `/stops/${s}`, `no item at this stop for ${idle.join(", ")}`));
  }
  return found;
}

// Checks of one stop alone. Returns the violations and the stop's times when they can be used.
function stopProblems(stop: Stop, s: number, trip: TripRequest, data: Dataset) {
  const at = `/stops/${s}`;
  const found: Violation[] = [];
  const start = parseClock(stop.start);
  const end = parseClock(stop.end);
  const timed = start !== null && end !== null && end > start;
  if (!timed)
    found.push(
      problem(
        "bad-times",
        at,
        `the stop is ${stop.start}-${stop.end}; the end must be after the start`,
      ),
    );

  const from = parseClock(trip.hours.from);
  const to = parseClock(trip.hours.to);
  if (!trip.dates.includes(stop.date)) {
    found.push(problem("outside-request", at, `${stop.date} is not one of the trip's dates`));
  } else if (timed && from !== null && to !== null && (start < from || end > to)) {
    found.push(
      problem(
        "outside-request",
        at,
        `the trip's hours are ${trip.hours.from}-${trip.hours.to}; the stop is ${stop.start}-${stop.end}`,
      ),
    );
  }

  const place = data.place(stop.place);
  if (!place) {
    found.push(problem("unknown-place", `${at}/place`, `no place ${stop.place} in the data`));
    return { found, place, start, end };
  }
  const bad = candidateProblems(place);
  if (bad.length)
    found.push(problem("not-candidate", `${at}/place`, `${stop.place}: ${bad.join(", ")}`));
  if (timed && place.hours) found.push(...closedProblem(place, stop, start, end, at));
  if (timed) found.push(...rainProblem(place, stop, start, end, trip, data, at));
  found.push(...itemProblems(stop, s, trip, data));
  return { found, place, start: timed ? start : null, end: timed ? end : null };
}

function travelProblems(timed: Timed[], known: Set<number>, trip: TripRequest, data: Dataset) {
  const found = new Map<number, Violation>();
  const from = parseClock(trip.hours.from) ?? 0;
  const dates = new Set(timed.map((t) => t.stop.date));
  for (const date of dates) {
    const day = timed
      .filter((t) => t.stop.date === date)
      .toSorted((a, b) => a.start - b.start || a.index - b.index);
    let prev: { place: string; end: number; label: string } | null = {
      place: trip.startingPoint,
      end: from,
      label: `the starting point ${trip.startingPoint}`,
    };
    let first = true;
    for (const { index, stop, start, end } of day) {
      if (!known.has(index)) {
        prev = null;
        first = false;
        continue;
      }
      if (prev && !(first && start < from)) {
        const need = data.travelMinutes(prev.place, stop.place);
        const gap = start - prev.end;
        const at = `/stops/${index}`;
        if (need === null)
          found.set(
            index,
            problem("travel-time", at, `no route from ${prev.label} to ${stop.place}`),
          );
        else if (gap < 0)
          found.set(
            index,
            problem("travel-time", at, `starts ${-gap} min before ${prev.label} ends`),
          );
        else if (need > gap)
          found.set(
            index,
            problem("travel-time", at, `${need} min from ${prev.label}, but the gap is ${gap} min`),
          );
      }
      prev = { place: stop.place, end, label: `stop ${index} (${stop.place})` };
      first = false;
    }
  }
  return found;
}

function spendingProblems(stops: readonly Stop[], trip: TripRequest, data: Dataset) {
  const spending = priceStops(stops, trip, data);
  const found: Violation[] = [];
  spending.members.forEach(({ spentVnd, limitVnd }, m) => {
    if (limitVnd !== null && spentVnd > limitVnd) {
      found.push(
        problem(
          "over-member-limit",
          `/spending/members/${m}`,
          `spends ${spentVnd} against a limit of ${limitVnd}`,
        ),
      );
    }
  });
  if (trip.budget.kind === "group" && spending.totalVnd > spending.budgetVnd) {
    found.push(
      problem(
        "over-group-total",
        "/spending/totalVnd",
        `the group spends ${spending.totalVnd} against a total of ${spending.budgetVnd}`,
      ),
    );
  }
  return found;
}

export const validatePlan: ValidatePlan = (stops, trip, data) => {
  const results = stops.map((stop, s) => stopProblems(stop, s, trip, data));
  const timed: Timed[] = [];
  const known = new Set<number>();
  results.forEach(({ place, start, end }, index) => {
    const stop = stops[index];
    if (stop && start !== null && end !== null) timed.push({ index, stop, start, end });
    if (place) known.add(index);
  });
  const travel = travelProblems(timed, known, trip, data);

  const found = results.flatMap(({ found: own }, index) => {
    const late = travel.get(index);
    return late ? [...own, late] : own;
  });
  for (const date of trip.dates) {
    if (!stops.some((stop) => stop.date === date)) {
      found.push(problem("empty-day", "/stops", `no stop on ${date}`));
    }
  }
  return [...found, ...spendingProblems(stops, trip, data)];
};
