import { describe, expect, it } from "vitest";
import { itemFor, scheduleStops, type Candidate } from "../../src/agent/schedule.ts";
import { createDataset } from "../../src/data/dataset.ts";
import { validatePlan } from "../../src/rules/index.ts";
import type { TripRequest } from "../../src/shared/types.ts";
import { rawItem, rawPlace } from "../places/fixture.ts";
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

  it("with balanceDays, seeds every day of a tight multi-day budget so no day is empty", () => {
    const every = {
      mon: [["08:00", "22:00"]] as [string, string][],
      tue: [["08:00", "22:00"]] as [string, string][],
      wed: [["08:00", "22:00"]] as [string, string][],
      thu: [["08:00", "22:00"]] as [string, string][],
      fri: [["08:00", "22:00"]] as [string, string][],
      sat: [["08:00", "22:00"]] as [string, string][],
      sun: [["08:00", "22:00"]] as [string, string][],
    };
    const multiData = createDataset({
      places: [
        rawPlace("s", { opening_hours: every }),
        rawPlace("p1", { opening_hours: every }),
        rawPlace("p2", { opening_hours: every }),
        rawPlace("p3", { opening_hours: every }),
        rawPlace("p4", { opening_hours: every }),
      ],
      menuItems: [
        rawItem("s-t", "s", 0),
        rawItem("p1-t", "p1", 60_000),
        rawItem("p2-t", "p2", 60_000),
        rawItem("p3-t", "p3", 40_000),
        rawItem("p4-t", "p4", 40_000),
      ],
      travelTimes: {
        place_ids: ["s", "p1", "p2", "p3", "p4"],
        minutes: Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 10)),
      },
      weather: { days: {} },
    });
    const threeDays: TripRequest = {
      id: "multi-tight",
      asOf: "2026-12-14",
      dates: ["2026-12-16", "2026-12-17", "2026-12-18"],
      hours: { from: "09:00", to: "18:00" },
      startingPoint: "s",
      members: [{ id: "me", capVnd: null }],
      budget: { kind: "individual", amountVnd: 140_000 },
      interests: { me: ["history"] },
    };
    const candidates = [
      candidate("p1", { score: 10 }),
      candidate("p2", { score: 9 }),
      candidate("p3", { score: 8 }),
      candidate("p4", { score: 7 }),
    ];
    const { stops } = scheduleStops(threeDays, multiData, candidates, () => undefined, {
      balanceDays: true,
    });
    expect(new Set(stops.map((s) => s.date))).toEqual(new Set(threeDays.dates));
    expect(validatePlan(stops, threeDays, multiData)).toEqual([]);
  });
});

describe("itemFor", () => {
  /** One place x whose menu has the given items: [name, kind, price]. */
  function menuOf(items: [string, string, number][]) {
    const place = createDataset({
      places: [rawPlace("x")],
      menuItems: items.map(([name, kind, price], i) => ({
        ...rawItem(`x-${i}`, "x", price),
        name,
        kind,
      })),
      travelTimes: { place_ids: ["x"], minutes: [[0]] },
      weather: { days: {} },
    }).place("x");
    if (!place) throw new Error("place x is missing");
    return place;
  }

  it("picks the adult ticket over cheaper child, student and senior concessions", () => {
    const place = menuOf([
      ["Vé trẻ em, học sinh, sinh viên (miễn phí)", "ticket", 0],
      ["Vé người cao tuổi", "ticket", 30000],
      ["Vé thông thường (người lớn)", "ticket", 60000],
    ]);
    expect(itemFor(place)?.name).toBe("Vé thông thường (người lớn)");
  });

  it("returns the cheapest concession when a place has only concession tickets", () => {
    const place = menuOf([
      ["Vé học sinh", "ticket", 20000],
      ["Vé trẻ em", "ticket", 0],
    ]);
    expect(itemFor(place)?.name).toBe("Vé trẻ em");
  });

  it("keeps a free general entry selectable", () => {
    const place = menuOf([
      ["Vé trẻ em", "ticket", 0],
      ["Vào cửa (miễn phí)", "ticket", 0],
    ]);
    expect(itemFor(place)?.name).toBe("Vào cửa (miễn phí)");
  });

  it("keeps the cheapest choice for a menu with no tickets", () => {
    const place = menuOf([
      ["Cà phê", "food", 50000],
      ["Trà", "food", 30000],
    ]);
    expect(itemFor(place)?.name).toBe("Trà");
  });

  it("prefers an item named Vé thông thường over a child ticket listed first", () => {
    const place = menuOf([
      ["Vé trẻ em", "ticket", 0],
      ["Vé thông thường", "ticket", 60000],
    ]);
    expect(itemFor(place)?.name).toBe("Vé thông thường");
  });
  it("does not pick a ticket priced by a child's height or for artists over an adult ticket", () => {
    expect(
      itemFor(
        menuOf([
          ["Vé khách lẻ (cao 0,8m–1m4)", "ticket", 180000],
          ["Vé khách lẻ (cao trên 1m4)", "ticket", 220000],
        ]),
      )?.name,
    ).toBe("Vé khách lẻ (cao trên 1m4)");
    expect(
      itemFor(
        menuOf([
          ["Vé trọn gói (dưới 1m4, cổng chính)", "ticket", 220000],
          ["Vé trọn gói (trên 1m4)", "ticket", 300000],
        ]),
      )?.name,
    ).toBe("Vé trọn gói (trên 1m4)");
    expect(
      itemFor(
        menuOf([
          ["Vé họa sĩ & nhà nghiên cứu nghệ thuật", "ticket", 100000],
          ["Vé người lớn", "ticket", 200000],
        ]),
      )?.name,
    ).toBe("Vé người lớn");
  });
});
