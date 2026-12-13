import { describe, expect, it } from "vitest";
import { runTool } from "../../src/agent/tools/index.ts";
import { ctx } from "./fixture.ts";

const value = (tool: string, args: unknown) => {
  const result = runTool(ctx, tool, args);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
const error = (tool: string, args: unknown) => {
  const result = runTool(ctx, tool, args);
  if (result.ok) throw new Error(`expected an error, got ${JSON.stringify(result.value)}`);
  return result.error;
};

describe("runTool", () => {
  it("refuses a tool that is not one of the seven", () => {
    expect(error("get_hotels", {})).toMatch(/unknown tool/);
  });

  it("refuses arguments that were not valid JSON", () => {
    expect(error("get_profile", '{"member": "member_1"')).toMatch(/not valid JSON/);
  });
});

describe("get_profile", () => {
  it("returns the interests of a member of the trip", () => {
    expect(value("get_profile", { member: "member_2" })).toEqual({
      member: "member_2",
      interests: ["nature", "food"],
    });
  });

  it("reads nothing for an id outside the trip", () => {
    expect(error("get_profile", { member: "u-42" })).toMatch(/no member "u-42"/);
    expect(error("get_profile", { member: "member_3" })).toMatch(/no member/);
  });

  it("refuses a missing or extra argument", () => {
    expect(error("get_profile", {})).toMatch(/member/);
    expect(error("get_profile", { member: "member_1", group: "g1" })).toMatch(/group/);
  });
});

describe("get_menu", () => {
  it("lists the items of a place with their prices", () => {
    expect(value("get_menu", { place: "a" })).toEqual({
      place: "a",
      items: [
        { id: "a-t", name: "Item a-t", kind: "ticket", priceVnd: 40000 },
        { id: "a-m", name: "Item a-m", kind: "food", priceVnd: 30000 },
      ],
    });
  });

  it("returns an empty list for a place with no menu", () => {
    expect(value("get_menu", { place: "f" })).toEqual({ place: "f", items: [] });
  });

  it("refuses an unknown place", () => {
    expect(error("get_menu", { place: "p999" })).toMatch(/unknown place "p999"/);
  });
});

describe("get_travel_time", () => {
  it("returns the motorbike minutes between two places", () => {
    expect(value("get_travel_time", { from: "s", to: "a" })).toEqual({
      from: "s",
      to: "a",
      minutes: 30,
    });
  });

  it("returns null minutes when there is no route", () => {
    expect(value("get_travel_time", { from: "s", to: "b" })).toMatchObject({ minutes: null });
  });

  it("refuses an unknown place on either end", () => {
    expect(error("get_travel_time", { from: "s", to: "zz" })).toMatch(/unknown place "zz"/);
    expect(error("get_travel_time", { from: "zz", to: "a" })).toMatch(/unknown place "zz"/);
  });
});

describe("get_weather", () => {
  it("returns the chance of rain for each hour of a date", () => {
    const day = value("get_weather", { date: "2026-12-15" }) as { rainByHour: number[] };
    expect(day).toMatchObject({ date: "2026-12-15", forecast: true });
    expect(day.rainByHour).toHaveLength(24);
    expect(day.rainByHour[10]).toBe(61);
  });

  it("returns one hour when asked for one", () => {
    expect(value("get_weather", { date: "2026-12-15", hour: 10 })).toEqual({
      date: "2026-12-15",
      hour: 10,
      forecast: true,
      rain: 61,
    });
  });

  it("has no forecast past asOf + 6, even when the file has the date", () => {
    expect(value("get_weather", { date: "2026-12-21" })).toEqual({
      date: "2026-12-21",
      forecast: false,
    });
  });

  it("has no forecast inside the window for a date the file lacks", () => {
    expect(value("get_weather", { date: "2026-12-16" })).toEqual({
      date: "2026-12-16",
      forecast: false,
    });
  });

  it("refuses an hour outside 0-23 and a date that does not exist", () => {
    expect(error("get_weather", { date: "2026-12-15", hour: 24 })).toMatch(/hour/);
    expect(error("get_weather", { date: "2026-02-31" })).toMatch(/date/);
  });
});

describe("search_places", () => {
  const ids = (args: unknown) =>
    (value("search_places", args) as { places: { id: string }[] }).places.map((p) => p.id);

  it("returns candidates only: places with hours and a menu", () => {
    expect(ids({})).toEqual(["a", "b", "s"]);
  });

  it("filters by type, district, setting and price level", () => {
    expect(ids({ type: "park" })).toEqual(["b"]);
    expect(ids({ district: "Quận 3" })).toEqual(["b"]);
    expect(ids({ setting: "indoor" })).toEqual(["a", "s"]);
    expect(ids({ priceLevel: 2 })).toEqual(["b"]);
  });

  it("keeps places open at a time on the weekday of the date", () => {
    expect(ids({ date: "2026-12-15", time: "12:00" })).toEqual(["b", "s"]);
    expect(ids({ date: "2026-12-14", time: "09:00" })).toEqual(["a", "s"]);
  });

  it("keeps places open at some point of the date, with that day's hours", () => {
    const found = value("search_places", { date: "2026-12-14" }) as {
      places: { id: string; open: string[] }[];
    };
    expect(found.places.map((p) => p.id)).toEqual(["a", "s"]);
    expect(found.places[0]?.open).toEqual(["08:00-17:00"]);
  });

  it("describes a place for scoring, without its menu", () => {
    const [b] = (value("search_places", { type: "park" }) as { places: unknown[] }).places;
    expect(b).toEqual({
      id: "b",
      name: "Place b",
      category: "park",
      district: "Quận 3",
      setting: "outdoor",
      priceLevel: 2,
      typicalDurationMin: 60,
      interests: ["nature"],
    });
  });

  it("refuses a time without a date, and a bad setting or price level", () => {
    expect(error("search_places", { time: "09:00" })).toMatch(/time needs a date/);
    expect(error("search_places", { setting: "both" })).toMatch(/setting/);
    expect(error("search_places", { priceLevel: 5 })).toMatch(/priceLevel/);
  });
});

const stopAt = (place: string, start: string, end: string, items: unknown[]) => ({
  date: "2026-12-15",
  place,
  start,
  end,
  items,
});

describe("compute_cost", () => {
  it("prices items per member, defaulting qty to 1 and for to everyone", () => {
    const stops = [
      stopAt("a", "09:00", "10:00", [{ item: "a-t" }, { item: "a-m", qty: 2, for: ["member_1"] }]),
    ];
    expect(value("compute_cost", { stops })).toEqual({
      budgetVnd: 500000,
      totalVnd: 140000,
      members: [
        { member: "member_1", spentVnd: 100000, limitVnd: 50000 },
        { member: "member_2", spentVnd: 40000, limitVnd: 50000 },
      ],
    });
  });

  it("refuses an unknown item or member", () => {
    expect(
      error("compute_cost", { stops: [stopAt("a", "09:00", "10:00", [{ item: "x" }])] }),
    ).toMatch(/unknown item "x"/);
    const outsider = [stopAt("a", "09:00", "10:00", [{ item: "a-t", for: ["u-42"] }])];
    expect(error("compute_cost", { stops: outsider })).toMatch(/unknown member "u-42"/);
  });

  it("refuses stops in the wrong shape", () => {
    expect(error("compute_cost", { stops: [stopAt("a", "10:00", "09:00", [])] })).toMatch(/start/);
    expect(error("compute_cost", { stops: [stopAt("a", "9am", "10:00", [])] })).toMatch(/HH:MM/);
    const twice = [stopAt("a", "09:00", "10:00", [{ item: "a-t", for: ["member_1", "member_1"] }])];
    expect(error("compute_cost", { stops: twice })).toMatch(/twice/);
    expect(
      error("compute_cost", { stops: [stopAt("a", "09:00", "10:00", [{ item: "a-t", qty: 0 }])] }),
    ).toMatch(/qty/);
  });
});

describe("validate_plan", () => {
  it("returns no violations for a plan that keeps every rule", () => {
    const stops = [stopAt("a", "09:00", "10:00", [{ item: "a-t" }])];
    expect(value("validate_plan", { stops })).toEqual({ violations: [] });
  });

  it("returns the validator's violations, naming members by alias", () => {
    const stops = [stopAt("a", "12:00", "12:30", [{ item: "a-t", for: ["member_1"] }])];
    const { violations } = value("validate_plan", { stops }) as {
      violations: { code: string; detail: string }[];
    };
    expect(violations.map((v) => v.code)).toEqual(expect.arrayContaining(["closed", "no-item"]));
    expect(violations.find((v) => v.code === "no-item")?.detail).toMatch(/member_2/);
  });
});
