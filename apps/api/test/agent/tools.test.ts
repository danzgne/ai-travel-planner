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
