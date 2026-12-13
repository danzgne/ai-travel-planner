import { describe, expect, it } from "vitest";
import { priceStops } from "../../src/rules/index.ts";
import { data, stop, trip } from "./fixture.ts";

const spent = (result: ReturnType<typeof priceStops>) => result.members.map((m) => m.spentVnd);

describe("priceStops", () => {
  it('sums price x qty for each member in "for"', () => {
    const stops = [
      stop({
        items: [
          { item: "a-m1", qty: 2, for: ["u1", "u2"] },
          { item: "a-m2", qty: 1, for: ["u1"] },
        ],
      }),
      stop({ place: "b", items: [{ item: "b-m1", qty: 3, for: ["u2"] }] }),
    ];
    expect(spent(priceStops(stops, trip, data))).toEqual([130000, 160000]);
  });

  it("never adds ticketPriceVnd", () => {
    const stops = [stop({ items: [{ item: "a-m2", qty: 1, for: ["u1"] }] })];
    expect(data.place("a")?.ticketPriceVnd).toBe(40000);
    expect(spent(priceStops(stops, trip, data))).toEqual([30000, 0]);
  });

  it("costs an unknown item nothing", () => {
    const stops = [stop({ items: [{ item: "nope", qty: 1, for: ["u1"] }] })];
    expect(spent(priceStops(stops, trip, data))).toEqual([0, 0]);
  });

  it("individual: limit is amountVnd", () => {
    const result = priceStops(
      [stop()],
      { ...trip, budget: { kind: "individual", amountVnd: 700000 } },
      data,
    );
    expect(result.members.map((m) => m.limitVnd)).toEqual([700000, 700000]);
    expect(result.budgetVnd).toBe(700000);
    expect(result.totalVnd).toBe(100000);
  });

  it("group: every member gets the lowest cap (also one with capVnd null)", () => {
    const capped = {
      ...trip,
      members: [
        { id: "u1", capVnd: 500000 },
        { id: "u2", capVnd: null },
        { id: "u3", capVnd: 300000 },
      ],
    };
    expect(priceStops([], capped, data).members.map((m) => m.limitVnd)).toEqual([
      300000, 300000, 300000,
    ]);
  });

  it("group with no caps: limitVnd null", () => {
    expect(priceStops([stop()], trip, data).members.map((m) => m.limitVnd)).toEqual([null, null]);
  });

  it("totalVnd is the sum, budgetVnd the group total", () => {
    const result = priceStops([stop()], trip, data);
    expect(result.totalVnd).toBe(100000);
    expect(result.budgetVnd).toBe(1_000_000);
    expect(result.members.map((m) => m.userId)).toEqual(["u1", "u2"]);
  });
});
