import { describe, expect, it } from "vitest";
import { validatePlan } from "../../src/rules/index.ts";
import type { Stop, TripRequest } from "../../src/shared/types.ts";
import { data, stop, trip, TUE } from "./fixture.ts";

const WED = "2026-12-16";
const both = ["u1", "u2"];

function found(stops: Stop[], request: TripRequest = trip) {
  return validatePlan(stops, request, data).map(({ code, pointer }) => ({ code, pointer }));
}

const at = (code: string, pointer: string) => ({ code, pointer });

describe("validatePlan", () => {
  it("accepts a valid plan", () => {
    expect(validatePlan([stop()], trip, data)).toEqual([]);
  });

  it("reports stop violations in plan order, then empty-day, then spending", () => {
    const stops = [
      stop({ start: "11:00", end: "13:30" }),
      stop({
        place: "b",
        start: "14:00",
        end: "15:00",
        items: [{ item: "zzz", qty: 1, for: both }],
      }),
    ];
    const request = {
      ...trip,
      dates: [TUE, WED],
      budget: { kind: "group" as const, totalVnd: 10 },
    };
    expect(found(stops, request)).toEqual([
      at("closed", "/stops/0"),
      at("unknown-item", "/stops/1/items/0/item"),
      at("empty-day", "/stops"),
      at("over-group-total", "/spending/totalVnd"),
    ]);
  });
});

describe("bad-times", () => {
  it("flags a stop that ends at or before its start", () => {
    expect(found([stop({ start: "10:00", end: "10:00" })])).toEqual([at("bad-times", "/stops/0")]);
    expect(found([stop({ start: "10:00", end: "09:00" })])).toEqual([at("bad-times", "/stops/0")]);
  });
});

describe("outside-request", () => {
  it("flags a date that is not one of the trip's dates", () => {
    expect(found([stop(), stop({ date: WED })])).toEqual([at("outside-request", "/stops/1")]);
  });

  it("flags a start before hours.from", () => {
    const request = { ...trip, hours: { from: "09:30", to: "22:00" } };
    expect(found([stop()], request)).toEqual([at("outside-request", "/stops/0")]);
  });

  it("flags an end after hours.to", () => {
    const request = { ...trip, hours: { from: "08:00", to: "09:30" } };
    expect(found([stop()], request)).toEqual([at("outside-request", "/stops/0")]);
  });
});

describe("unknown-place", () => {
  it("flags the place and runs no other check on that stop", () => {
    expect(found([stop({ place: "zzz" })])).toEqual([at("unknown-place", "/stops/0/place")]);
  });
});

describe("not-candidate", () => {
  it("flags a place with no opening hours", () => {
    const items = [{ item: "d-m1", qty: 1, for: both }];
    expect(found([stop({ place: "d", items })])).toEqual([at("not-candidate", "/stops/0/place")]);
  });

  it("flags a place with no ticket price", () => {
    const items = [{ item: "e-m1", qty: 1, for: both }];
    expect(found([stop({ place: "e", items })])).toEqual([at("not-candidate", "/stops/0/place")]);
  });

  it("flags a place with no menu", () => {
    expect(found([stop({ place: "f", items: [] })])).toContainEqual(
      at("not-candidate", "/stops/0/place"),
    );
  });
});

describe("closed", () => {
  it("flags a stop across the midday break, with the opening periods in the detail", () => {
    const result = validatePlan([stop({ start: "11:00", end: "13:30" })], trip, data);
    expect(result).toEqual([
      {
        code: "closed",
        pointer: "/stops/0",
        detail: "open 08:00-11:30, 13:00-17:00 on tue; the stop is 11:00-13:30",
      },
    ]);
  });

  it("allows a stop that ends exactly at closing time", () => {
    expect(found([stop({ start: "16:00", end: "17:00" })])).toEqual([]);
  });

  it("allows a stop after midnight in the closing time past 24:00 of the day before", () => {
    const items = [{ item: "c-m1", qty: 1, for: both }];
    const request = { ...trip, startingPoint: "b", hours: { from: "00:00", to: "23:00" } };
    expect(found([stop({ place: "c", start: "00:30", end: "01:30", items })], request)).toEqual([]);
  });
});

describe("travel-time", () => {
  it("flags a first stop too close to the starting point at hours.from", () => {
    const request = { ...trip, hours: { from: "09:00", to: "22:00" } };
    expect(found([stop({ start: "09:10", end: "10:00" })], request)).toEqual([
      at("travel-time", "/stops/0"),
    ]);
  });

  it("accepts a gap equal to the travel time", () => {
    const request = { ...trip, hours: { from: "09:00", to: "22:00" } };
    expect(found([stop({ start: "09:30", end: "10:00" })], request)).toEqual([]);
  });

  it("flags a route that is null in the matrix", () => {
    const items = [{ item: "c-m1", qty: 1, for: both }];
    expect(found([stop({ place: "c", start: "20:30", end: "21:30", items })])).toEqual([
      at("travel-time", "/stops/0"),
    ]);
  });

  it("flags a stop that starts before the previous one ends", () => {
    const stops = [
      stop({ start: "14:00", end: "16:00" }),
      stop({
        place: "b",
        start: "15:00",
        end: "16:30",
        items: [{ item: "b-m1", qty: 1, for: both }],
      }),
    ];
    expect(found(stops)).toEqual([at("travel-time", "/stops/1")]);
  });

  it("checks stops in time order and reports the original index", () => {
    const stops = [
      stop({ start: "10:10", end: "11:00" }),
      stop({
        place: "b",
        start: "09:00",
        end: "10:00",
        items: [{ item: "b-m1", qty: 1, for: both }],
      }),
    ];
    expect(found(stops)).toEqual([at("travel-time", "/stops/0")]);
  });

  it("does not check travel from an unknown place", () => {
    const stops = [stop({ place: "zzz" }), stop({ start: "09:05", end: "10:00" })];
    expect(found(stops)).toEqual([at("unknown-place", "/stops/0/place")]);
  });

  it("merges travel violations into plan order", () => {
    const stops = [
      stop({ start: "10:10", end: "11:00" }),
      stop({
        place: "b",
        start: "09:00",
        end: "10:00",
        items: [{ item: "zzz", qty: 1, for: both }],
      }),
    ];
    expect(found(stops)).toEqual([
      at("travel-time", "/stops/0"),
      at("unknown-item", "/stops/1/items/0/item"),
    ]);
  });
});

describe("rain", () => {
  const outdoor = (start: string, end: string, date = TUE) =>
    stop({ date, place: "b", start, end, items: [{ item: "b-m1", qty: 1, for: both }] });

  it("flags an outdoor stop in an hour above 60%", () => {
    expect(found([outdoor("10:00", "11:00")])).toEqual([at("rain", "/stops/0")]);
  });

  it("allows exactly 60%", () => {
    expect(found([outdoor("11:00", "12:00")])).toEqual([]);
  });

  it("ignores the hour a stop ends on", () => {
    expect(found([outdoor("12:00", "13:00")])).toEqual([]);
  });

  it("applies on asOf + 6 days and not after", () => {
    expect(
      found([outdoor("10:00", "11:00", "2026-12-19")], { ...trip, dates: ["2026-12-19"] }),
    ).toEqual([at("rain", "/stops/0")]);
    expect(
      found([outdoor("10:00", "11:00", "2026-12-20")], { ...trip, dates: ["2026-12-20"] }),
    ).toEqual([]);
  });

  it("ignores indoor places", () => {
    expect(found([stop({ start: "10:00", end: "11:00" })])).toEqual([]);
  });
});

describe("unknown-item", () => {
  it("flags an id that is not in the menu", () => {
    const items = [{ item: "zzz", qty: 1, for: both }];
    expect(found([stop({ items })])).toEqual([at("unknown-item", "/stops/0/items/0/item")]);
  });

  it("flags an item of another place", () => {
    const items = [{ item: "b-m1", qty: 1, for: both }];
    expect(found([stop({ items })])).toEqual([at("unknown-item", "/stops/0/items/0/item")]);
  });
});

describe("unknown-member", () => {
  it("flags a user who is not in the trip", () => {
    const items = [
      { item: "a-m1", qty: 1, for: ["u1", "ghost"] },
      { item: "a-m2", qty: 1, for: ["u2"] },
    ];
    expect(found([stop({ items })])).toEqual([at("unknown-member", "/stops/0/items/0/for/1")]);
  });
});

describe("no-item", () => {
  it("flags a member who takes nothing at a stop", () => {
    const items = [{ item: "a-m1", qty: 1, for: ["u1"] }];
    expect(found([stop({ items })])).toEqual([at("no-item", "/stops/0")]);
  });

  it("flags a stop with no items", () => {
    expect(found([stop({ items: [] })])).toEqual([at("no-item", "/stops/0")]);
  });
});

describe("empty-day", () => {
  it("flags a trip date with no stop and names the date", () => {
    const result = validatePlan([stop()], { ...trip, dates: [TUE, WED] }, data);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ code: "empty-day", pointer: "/stops" });
    expect(result[0]?.detail).toContain(WED);
  });

  it("flags every date when there are no stops", () => {
    expect(found([])).toEqual([at("empty-day", "/stops")]);
  });
});

describe("spending", () => {
  it("flags only the member over the individual amount", () => {
    const items = [
      { item: "a-m1", qty: 1, for: ["u1"] },
      { item: "a-m1", qty: 1, for: ["u2"] },
      { item: "a-m2", qty: 1, for: ["u2"] },
    ];
    const request = { ...trip, budget: { kind: "individual" as const, amountVnd: 60000 } };
    expect(found([stop({ items })], request)).toEqual([
      at("over-member-limit", "/spending/members/1"),
    ]);
  });

  it("holds every member to the lowest cap of the group", () => {
    const request = {
      ...trip,
      members: [
        { id: "u1", capVnd: 40000 },
        { id: "u2", capVnd: null },
      ],
    };
    expect(found([stop()], request)).toEqual([
      at("over-member-limit", "/spending/members/0"),
      at("over-member-limit", "/spending/members/1"),
    ]);
  });

  it("flags a group total above the budget", () => {
    const request = { ...trip, budget: { kind: "group" as const, totalVnd: 90000 } };
    expect(found([stop()], request)).toEqual([at("over-group-total", "/spending/totalVnd")]);
  });
});
