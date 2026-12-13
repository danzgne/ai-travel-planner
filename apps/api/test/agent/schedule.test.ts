import { describe, expect, it } from "vitest";
import { scheduleStops, type Candidate } from "../../src/agent/schedule.ts";
import { validatePlan } from "../../src/rules/index.ts";
import type { TripRequest } from "../../src/shared/types.ts";
import { data, trip } from "./fixture.ts";

const rain = (date: string) => data.rain(date);
const candidate = (place: string, fields: Partial<Candidate> = {}): Candidate => ({
  place,
  score: 5,
  slot: "morning",
  pinned: false,
  ...fields,
});
const plan = (request: TripRequest, candidates: Candidate[]) =>
  scheduleStops(request, data, candidates, rain);
const times = (request: TripRequest, candidates: Candidate[]) =>
  plan(request, candidates).stops.map((s) => `${s.place} ${s.start}-${s.end}`);

describe("scheduleStops", () => {
  it("places each stop when it is open, reachable and dry, with a ticket for everyone", () => {
    const { stops, unplacedPins } = plan(trip, [candidate("a"), candidate("b", { score: 9 })]);
    expect(stops).toEqual([
      {
        date: "2026-12-15",
        place: "a",
        start: "08:30",
        end: "09:30",
        items: [{ item: "a-t", qty: 1, for: ["member_1", "member_2"] }],
      },
      {
        date: "2026-12-15",
        place: "b",
        start: "11:00",
        end: "12:00",
        items: [{ item: "b-t", qty: 1, for: ["member_1", "member_2"] }],
      },
    ]);
    expect(unplacedPins).toEqual([]);
    expect(validatePlan(stops, trip, data)).toEqual([]);
  });

  it("waits for the next opening period", () => {
    const late = { ...trip, hours: { from: "11:00", to: "18:00" } };
    expect(times(late, [candidate("a")])).toEqual(["a 13:00-14:00"]);
  });

  it("shortens a stop to the end of the requested hours, down to 30 minutes", () => {
    expect(times({ ...trip, hours: { from: "08:00", to: "09:00" } }, [candidate("a")])).toEqual([
      "a 08:30-09:00",
    ]);
    expect(times({ ...trip, hours: { from: "08:00", to: "08:45" } }, [candidate("a")])).toEqual([]);
  });

  it("skips a place whose cheapest choice breaks the lowest cap or the group total", () => {
    const capped = (capVnd: number) => ({
      ...trip,
      members: [
        { id: "member_1", capVnd: null },
        { id: "member_2", capVnd },
      ],
    });
    expect(times(capped(39999), [candidate("a")])).toEqual([]);
    expect(times(capped(40000), [candidate("a")])).toEqual(["a 08:30-09:30"]);
    const small = { ...trip, budget: { kind: "group" as const, totalVnd: 79999 } };
    expect(times(small, [candidate("a")])).toEqual([]);
  });

  it("puts a pinned place before a higher score", () => {
    const [first] = times(trip, [candidate("s", { score: 10 }), candidate("a", { pinned: true })]);
    expect(first).toBe("a 08:30-09:30");
  });

  it("returns the pins it could not place", () => {
    const monday = { ...trip, dates: ["2026-12-14"] };
    expect(plan(monday, [candidate("a"), candidate("b", { pinned: true })])).toMatchObject({
      unplacedPins: ["b"],
    });
  });

  it("uses each place once over the whole trip, dates in order", () => {
    const twoDays = { ...trip, dates: ["2026-12-16", "2026-12-15"] };
    const { stops } = plan(twoDays, [candidate("a"), candidate("s")]);
    expect(stops.map((s) => `${s.date} ${s.place}`)).toEqual(["2026-12-15 s", "2026-12-15 a"]);
  });
});
