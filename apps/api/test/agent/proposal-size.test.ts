import { describe, expect, it } from "vitest";
import { createAgent } from "../../src/agent/agent.ts";
import type { ModelClient } from "../../src/agent/model.ts";
import { createDataset } from "../../src/data/dataset.ts";
import type { Proposal, TripRequest } from "../../src/shared/types.ts";
import { rawItem, rawPlace, week } from "../places/fixture.ts";

// s is the starting point. c1..cN are candidates, all open every day and each with one menu item.
function dataOf(candidates: number) {
  const open = week({
    mon: [["08:00", "17:00"]],
    tue: [["08:00", "17:00"]],
    wed: [["08:00", "17:00"]],
    thu: [["08:00", "17:00"]],
    fri: [["08:00", "17:00"]],
    sat: [["08:00", "17:00"]],
    sun: [["08:00", "17:00"]],
  });
  const ids = Array.from({ length: candidates }, (_, i) => `c${i + 1}`);
  const places = [
    rawPlace("s", { opening_hours: open }),
    ...ids.map((id) => rawPlace(id, { opening_hours: open })),
  ];
  const all = ["s", ...ids];
  return createDataset({
    places,
    menuItems: all.map((id) => rawItem(`${id}-t`, id, 40000)),
    travelTimes: {
      place_ids: all,
      minutes: all.map(() => all.map(() => 5)),
    },
    weather: { days: {} },
  });
}

const trip: TripRequest = {
  id: "t1",
  asOf: "2026-12-14",
  dates: ["2026-12-15"],
  hours: { from: "08:00", to: "18:00" },
  startingPoint: "s",
  members: [{ id: "u-1", capVnd: null }],
  budget: { kind: "individual", amountVnd: 1000000 },
  interests: { "u-1": ["history"] },
};

function run(candidates: number, scoredIds: string[]): Promise<Proposal> {
  let ms = 0;
  const reply = {
    places: scoredIds.map((place, i) => ({
      place,
      score: 9 - i,
      reason: "Fits the history interest.",
      slot: "morning",
    })),
  };
  const model: ModelClient = {
    complete() {
      ms += 1000;
      return Promise.resolve({
        text: JSON.stringify(reply),
        usage: { inputTokens: 100, outputTokens: 20 },
      });
    },
  };
  const agent = createAgent({ data: dataOf(candidates), model, now: () => ms });
  return agent.propose(trip);
}

describe("agent.propose proposal size", () => {
  it("tops up to 8 places from the shortlist when the model scores only 3", async () => {
    const proposal = await run(10, ["c3", "c1", "c7"]);
    const places = proposal.places.map((p) => p.place);
    expect(proposal.places).toHaveLength(8);
    expect(places.slice(0, 3)).toEqual(["c3", "c1", "c7"]);
    expect(new Set(places).size).toBe(8);
    expect(places).not.toContain("s");
    const topUp = proposal.places.slice(3);
    expect(topUp).toHaveLength(5);
    expect(topUp.every((p) => p.score === 0)).toBe(true);
    expect(topUp.every((p) => ["c2", "c4", "c5", "c6", "c8", "c9", "c10"].includes(p.place))).toBe(
      true,
    );
  });

  it("keeps all 10 when the model scores all 10", async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `c${i + 1}`);
    const proposal = await run(10, ids);
    expect(proposal.places).toHaveLength(10);
    expect(new Set(proposal.places.map((p) => p.place))).toEqual(new Set(ids));
  });

  it("returns all 4 candidates when only 4 exist and the model scores 2", async () => {
    const proposal = await run(4, ["c2", "c4"]);
    const places = proposal.places.map((p) => p.place);
    expect(proposal.places).toHaveLength(4);
    expect(new Set(places)).toEqual(new Set(["c1", "c2", "c3", "c4"]));
    expect(places.slice(0, 2)).toEqual(["c2", "c4"]);
  });
});
