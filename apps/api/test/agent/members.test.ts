import { describe, expect, it } from "vitest";
import { aliasMembers } from "../../src/agent/members.ts";
import type { TripRequest } from "../../src/shared/types.ts";

const trip: TripRequest = {
  id: "t1",
  asOf: "2026-12-14",
  dates: ["2026-12-15"],
  hours: { from: "08:00", to: "18:00" },
  startingPoint: "s",
  members: [
    { id: "u-42", capVnd: 100000 },
    { id: "u-7", capVnd: null },
  ],
  budget: { kind: "group", totalVnd: 500000 },
  interests: { "u-42": ["history"], "u-7": ["food"] },
};

describe("aliasMembers", () => {
  it("names the members member_1..n in trip order, keeping caps and interests", () => {
    const { trip: aliased } = aliasMembers(trip);
    expect(aliased.members).toEqual([
      { id: "member_1", capVnd: 100000 },
      { id: "member_2", capVnd: null },
    ]);
    expect(aliased.interests).toEqual({ member_1: ["history"], member_2: ["food"] });
  });

  it("leaves no user id in what the model can see", () => {
    expect(JSON.stringify(aliasMembers(trip).trip)).not.toMatch(/u-42|u-7/);
  });

  it("maps an alias back to the user id, and anything else to nothing", () => {
    const { memberId } = aliasMembers(trip);
    expect(memberId("member_2")).toBe("u-7");
    expect(memberId("u-7")).toBeUndefined();
    expect(memberId("member_3")).toBeUndefined();
  });

  it("gives a member with no interests an empty list", () => {
    const { trip: aliased } = aliasMembers({ ...trip, interests: { "u-42": ["history"] } });
    expect(aliased.interests.member_2).toEqual([]);
  });
});
