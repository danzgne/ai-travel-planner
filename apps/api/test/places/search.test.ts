import { describe, expect, it } from "vitest";
import { isCandidate, searchPlaces } from "../../src/places/search.ts";
import { datasetOf, rawPlace, week } from "./fixture.ts";

const data = datasetOf(
  [
    rawPlace("p1", { category: "museum", district: "Quận 1", price_level: 1 }),
    rawPlace("p2", {
      category: "park_nature",
      district: "Quận 3",
      indoor_outdoor: "outdoor",
      price_level: 2,
    }),
    rawPlace("p3", { category: "cafe", district: "Quận 1", price_level: 3, opening_hours: null }),
  ],
  ["p1", "p2", "p3"],
);
const ids = (query: Parameters<typeof searchPlaces>[1], candidatesOnly?: boolean) =>
  searchPlaces(data, query, candidatesOnly).map((place) => place.id);

describe("searchPlaces filters", () => {
  it("returns every place without a query, sorted by id", () => {
    expect(ids({})).toEqual(["p1", "p2", "p3"]);
  });
  it("filters by type", () => expect(ids({ type: "park_nature" })).toEqual(["p2"]));
  it("filters by district exactly", () => {
    expect(ids({ district: "Quận 1" })).toEqual(["p1", "p3"]);
    expect(ids({ district: "quan 1" })).toEqual([]);
  });
  it("filters by setting", () => expect(ids({ setting: "outdoor" })).toEqual(["p2"]));
  it("filters by price level", () => expect(ids({ priceLevel: 3 })).toEqual(["p3"]));
  it("combines filters with AND", () => {
    expect(ids({ district: "Quận 1", priceLevel: 1 })).toEqual(["p1"]);
    expect(ids({ district: "Quận 3", type: "museum" })).toEqual([]);
  });
  it("candidatesOnly drops places that cannot be planned", () => {
    expect(ids({}, true)).toEqual(["p1", "p2"]);
  });
});

describe("searchPlaces openAt", () => {
  const hours = datasetOf(
    [
      rawPlace("a", {
        opening_hours: week({
          mon: [
            ["08:00", "11:30"],
            ["13:00", "17:00"],
          ],
        }),
      }),
      rawPlace("night", { opening_hours: week({ fri: [["18:00", "26:00"]] }) }),
      rawPlace("nohours", { opening_hours: null }),
    ],
    ["a", "night", "nohours"],
  );
  const open = (day: "mon" | "fri" | "sat", h: number, m = 0) =>
    searchPlaces(hours, { openAt: { day, minute: h * 60 + m } }).map((p) => p.id);

  it("includes a place inside a period", () => expect(open("mon", 9)).toEqual(["a"]));
  it("excludes the midday break", () => expect(open("mon", 12)).toEqual([]));
  it("excludes the closing minute, includes the opening minute", () => {
    expect(open("mon", 17)).toEqual([]);
    expect(open("mon", 8)).toEqual(["a"]);
  });
  it("keeps an overnight place open at 01:00 the next day", () => {
    expect(open("sat", 1)).toEqual(["night"]);
    expect(open("sat", 2)).toEqual([]);
    expect(open("fri", 20)).toEqual(["night"]);
  });
  it("combines openAt with other filters", () => {
    expect(searchPlaces(hours, { openAt: { day: "mon", minute: 540 }, type: "cafe" })).toEqual([]);
  });
});

describe("isCandidate", () => {
  it("needs hours, a ticket price and a menu item", () => {
    const places = datasetOf(
      [
        rawPlace("ok"),
        rawPlace("nohours", { opening_hours: null }),
        rawPlace("noprice", { ticket_price_vnd: null }),
        rawPlace("nomenu"),
      ],
      ["ok", "nohours", "noprice"],
    ).places;
    expect(places.map(isCandidate)).toEqual([true, false, false, false]);
  });
});
