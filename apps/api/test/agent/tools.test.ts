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
