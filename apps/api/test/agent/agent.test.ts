import { describe, expect, it } from "vitest";
import { createAgent } from "../../src/agent/agent.ts";
import type { ModelClient, ModelRequest } from "../../src/agent/model.ts";
import { createDataset } from "../../src/data/dataset.ts";
import type { Proposal, TripRequest } from "../../src/shared/types.ts";
import { rawItem, rawPlace, week } from "../places/fixture.ts";
import { data } from "./fixture.ts";

const trip: TripRequest = {
  id: "t1",
  asOf: "2026-12-14",
  dates: ["2026-12-15"],
  hours: { from: "08:00", to: "18:00" },
  startingPoint: "s",
  members: [
    { id: "u-42", capVnd: null },
    { id: "u-7", capVnd: null },
  ],
  budget: { kind: "group", totalVnd: 500000 },
  interests: { "u-42": ["history"], "u-7": ["nature"] },
};

const scored = {
  places: [
    { place: "b", score: 6, reason: "A park for nature.", slot: "midday" },
    { place: "zz", score: 10, reason: "Made up.", slot: "morning" },
    { place: "a", score: 8, reason: "A museum for history.", slot: "morning" },
  ],
};
const noChange = { remove: [], add: [] };

// Each reply takes `seconds` on a fake clock that only the model moves.
function setup(replies: unknown[], seconds = 1) {
  let ms = 0;
  const requests: ModelRequest[] = [];
  const model: ModelClient = {
    complete(request) {
      requests.push(request);
      ms += seconds * 1000;
      const next = replies.shift();
      return Promise.resolve({
        text: typeof next === "string" ? next : JSON.stringify(next),
        usage: { inputTokens: 100, outputTokens: 20 },
      });
    },
  };
  const wait = (pause: number) => {
    ms += pause * 1000;
  };
  return { agent: createAgent({ data, model, now: () => ms }), requests, wait };
}

const calls = (proposal: Pick<Proposal, "run">) =>
  proposal.run.toolCalls.map((c) => `${c.seq} ${c.tool} ${JSON.stringify(c.args)}`);

describe("agent.propose", () => {
  it("calls the tools in a fixed order, then proposes the model's places by score", async () => {
    const { agent } = setup([scored]);
    const proposal = await agent.propose(trip);
    expect(calls(proposal)).toEqual([
      '1 get_weather {"date":"2026-12-15"}',
      '2 get_profile {"member":"member_1"}',
      '3 get_profile {"member":"member_2"}',
      "4 search_places {}",
    ]);
    expect(proposal.places).toEqual([
      { place: "a", score: 8, reason: "A museum for history.", slot: "morning" },
      { place: "b", score: 6, reason: "A park for nature.", slot: "midday" },
    ]);
    expect(proposal.warning).toBeNull();
    expect(proposal.run).toMatchObject({
      seconds: 1,
      repairRounds: 0,
      usage: { inputTokens: 100, outputTokens: 20 },
    });
  });

  it("sends places and interests under aliases, never a user id", async () => {
    const { agent, requests } = setup([scored]);
    await agent.propose(trip);
    const [request] = requests;
    expect(request?.prompt).toMatch(/member_1/);
    expect(request?.prompt).toMatch(/history/);
    expect(request?.prompt).toMatch(/"id":"a"/);
    expect(JSON.stringify(requests)).not.toMatch(/u-42|u-7/);
    expect(request?.schema).toMatchObject({ type: "object" });
  });

  it("leaves out the starting point and places closed on every requested date", async () => {
    const { agent, requests } = setup([scored]);
    await agent.propose({ ...trip, dates: ["2026-12-14"] });
    const prompt = requests[0]?.prompt ?? "";
    expect(prompt).toMatch(/"id":"a"/);
    expect(prompt).not.toMatch(/"id":"b"|"id":"s"/);
  });

  it("asks no weather for a date past the forecast window", async () => {
    const { agent } = setup([scored]);
    const proposal = await agent.propose({ ...trip, dates: ["2026-12-24"] });
    expect(proposal.run.toolCalls.map((c) => c.tool)).not.toContain("get_weather");
  });

  it("lets the model score only the shortlist's place ids", async () => {
    const { agent, requests } = setup([scored]);
    await agent.propose(trip);
    expect(requests[0]?.schema).toMatchObject({
      properties: {
        places: { items: { properties: { place: { type: "string", enum: ["a", "b"] } } } },
      },
    });
  });

  it("falls back to the shortlist by interest fit when the reply has no usable place", async () => {
    const madeUp = { places: [{ place: "zz", score: 9, reason: "Made up.", slot: "evening" }] };
    const { agent } = setup([madeUp]);
    const proposal = await agent.propose(trip);
    expect(proposal.places).toEqual([
      { place: "a", score: 0, reason: "Matches history.", slot: "morning" },
      { place: "b", score: 0, reason: "Matches nature.", slot: "morning" },
    ]);
    const result = await agent.schedule(trip, proposal, { pinned: [], removed: [] });
    expect(result.ok && result.draft.stops.map((s) => s.place)).toEqual(["a", "b"]);
  });

  it("rejects a reply that is not JSON or has the wrong shape", async () => {
    await expect(setup(["{oops"]).agent.propose(trip)).rejects.toThrow(/not JSON/);
    await expect(setup([{ places: [{ place: "a" }] }]).agent.propose(trip)).rejects.toThrow(
      /wrong shape/,
    );
  });
});

describe("agent.schedule", () => {
  const choice = { pinned: [], removed: [] };

  it("schedules, prices and validates the proposal, with user ids back in the draft", async () => {
    const { agent } = setup([scored]);
    const proposal = await agent.propose(trip);
    const result = await agent.schedule(trip, proposal, choice);
    if (!result.ok) throw new Error("expected a draft");
    const { draft } = result;
    expect(draft.stops.map((s) => `${s.place} ${s.start}-${s.end}`)).toEqual([
      "a 08:30-09:30",
      "b 11:00-12:00",
    ]);
    expect(draft.stops[0]?.items).toEqual([{ item: "a-t", qty: 1, for: ["u-42", "u-7"] }]);
    expect(draft.violations).toEqual([]);
    expect(draft.warning).toBeNull();
    expect(calls(draft).slice(4)).toEqual([
      '5 compute_cost {"stops":[{"date":"2026-12-15","place":"a","start":"08:30","end":"09:30","items":[{"item":"a-t"}]},{"date":"2026-12-15","place":"b","start":"11:00","end":"12:00","items":[{"item":"b-t"}]}]}',
      '6 validate_plan {"stops":[{"date":"2026-12-15","place":"a","start":"08:30","end":"09:30","items":[{"item":"a-t"}]},{"date":"2026-12-15","place":"b","start":"11:00","end":"12:00","items":[{"item":"b-t"}]}]}',
    ]);
    expect(draft.run.rounds).toEqual([{ violations: [] }]);
  });

  it("refuses pins it cannot schedule, and pins outside the proposal", async () => {
    const { agent } = setup([scored]);
    const proposal = await agent.propose(trip);
    expect(await agent.schedule(trip, proposal, { pinned: ["zz"], removed: [] })).toEqual({
      ok: false,
      unschedulablePins: ["zz"],
    });
    expect(await agent.schedule(trip, proposal, { pinned: ["b"], removed: ["a"] })).toEqual({
      ok: false,
      unschedulablePins: ["b"],
    });
  });

  it("does not use a removed place", async () => {
    const { agent } = setup([scored]);
    const proposal = await agent.propose(trip);
    const result = await agent.schedule(trip, proposal, { pinned: [], removed: ["b"] });
    expect(result.ok && result.draft.stops.map((s) => s.place)).toEqual(["a"]);
  });
});

describe("the three limits", () => {
  const evening = { ...trip, dates: ["2026-12-14"], hours: { from: "18:30", to: "20:00" } };

  it("stops after 2 repair rounds with a repair-limit warning", async () => {
    const { agent, requests } = setup([scored, noChange, noChange, noChange]);
    const proposal = await agent.propose(evening);
    const result = await agent.schedule(evening, proposal, { pinned: [], removed: [] });
    if (!result.ok) throw new Error("expected a draft");
    expect(result.draft.warning).toMatchObject({ code: "repair-limit" });
    expect(result.draft.violations.map((v) => v.code)).toEqual(["empty-day"]);
    expect(result.draft.run.repairRounds).toBe(2);
    expect(result.draft.run.rounds).toHaveLength(3);
    expect(requests).toHaveLength(3);
    expect(requests.map((r) => r.timeoutMs)).toEqual([90000, 89000, 88000]);
  });

  it("never makes more than 12 tool calls", async () => {
    const crowd = {
      ...trip,
      members: Array.from({ length: 9 }, (_, i) => ({ id: `u-${i}`, capVnd: null })),
      interests: {},
    };
    const { agent } = setup([scored]);
    const proposal = await agent.propose(crowd);
    expect(proposal.run.toolCalls).toHaveLength(11);
    const result = await agent.schedule(crowd, proposal, { pinned: [], removed: [] });
    if (!result.ok) throw new Error("expected a draft");
    expect(result.draft.warning).toMatchObject({ code: "tool-limit" });
    expect(result.draft.run.toolCalls).toHaveLength(12);
    expect(result.draft.run.toolCalls.at(-1)?.tool).toBe("compute_cost");
  });

  it("stops past 90 seconds with a time-limit warning", async () => {
    const { agent } = setup([scored], 95);
    const proposal = await agent.propose(trip);
    expect(proposal.warning).toMatchObject({ code: "time-limit" });
    expect(proposal.run.seconds).toBe(95);
    const result = await agent.schedule(trip, proposal, { pinned: [], removed: [] });
    expect(result.ok && result.draft.warning).toMatchObject({ code: "time-limit" });
    expect(result.ok && result.draft.run.toolCalls).toHaveLength(4);
  });

  it("counts the time of both phases, not the time between them", async () => {
    const { agent, wait } = setup([scored, noChange, noChange], 40);
    const proposal = await agent.propose(evening);
    wait(600);
    const result = await agent.schedule(evening, proposal, { pinned: [], removed: [] });
    expect(result.ok && result.draft.warning).toMatchObject({ code: "time-limit" });
    expect(result.ok && result.draft.run.seconds).toBe(120);
  });

  // A real SDK timeout rejects with an ordinary Error, and the fake clock moves by the timeout.
  function timingOut(first?: unknown) {
    let ms = 0;
    const requests: ModelRequest[] = [];
    const replies = first === undefined ? [] : [first];
    const model: ModelClient = {
      complete(request) {
        requests.push(request);
        const next = replies.shift();
        if (next !== undefined) {
          ms += 1000;
          return Promise.resolve({
            text: JSON.stringify(next),
            usage: { inputTokens: 100, outputTokens: 20 },
          });
        }
        ms += request.timeoutMs;
        return Promise.reject(new Error("Request timed out."));
      },
    };
    return { agent: createAgent({ data, model, now: () => ms }), requests };
  }

  it("keeps the best draft when the repair call times out", async () => {
    const { agent } = timingOut(scored);
    const proposal = await agent.propose(evening);
    const result = await agent.schedule(evening, proposal, { pinned: [], removed: [] });
    if (!result.ok) throw new Error("expected a draft");
    expect(result.draft.warning).toMatchObject({ code: "time-limit" });
    expect(result.draft.violations.map((v) => v.code)).toEqual(["empty-day"]);
    expect(result.draft.run.repairRounds).toBe(1);
  });

  it("a proposal call that times out is a time-limit warning, not an error", async () => {
    const { agent } = timingOut();
    const proposal = await agent.propose(trip);
    expect(proposal.warning).toMatchObject({ code: "time-limit" });
  });

  it("a proposal stopped at the time limit still offers the shortlist", async () => {
    const { agent } = timingOut();
    const proposal = await agent.propose(trip);
    expect(proposal.places.map((p) => p.place)).toEqual(["a", "b"]);
  });
});

describe("agent.schedule pins", () => {
  it("keeps a pinned place even when it has the lowest score", async () => {
    const { agent } = setup([scored]);
    const proposal = await agent.propose(trip);
    const lowest = proposal.places.reduce((low, p) => (p.score < low.score ? p : low));
    expect(lowest.place).toBe("b");
    const result = await agent.schedule(trip, proposal, { pinned: [lowest.place], removed: [] });
    if (!result.ok) throw new Error("expected a draft");
    expect(result.draft.stops.map((s) => s.place)).toContain(lowest.place);
  });

  it("prioritizes places open during the requested hours ahead of daytime-only interest matches", async () => {
    const daytime = week({
      tue: [["08:00", "17:00"]],
    });
    const lateOpen = week({
      tue: [["18:00", "24:00"]],
    });
    const places = [
      rawPlace("s", { opening_hours: week({ tue: [["00:00", "24:00"]] }) }),
      ...Array.from({ length: 22 }, (_, i) =>
        rawPlace(`day-${String(i).padStart(2, "0")}`, {
          interests: ["history", "art"],
          opening_hours: daytime,
        }),
      ),
      rawPlace("night-cafe", {
        interests: ["cafe"],
        opening_hours: lateOpen,
      }),
    ];
    const items = places.map((p) => rawItem(`${p.id}-t`, p.id, 0));
    const lateData = createDataset({
      places,
      menuItems: items,
      travelTimes: {
        place_ids: places.map((p) => p.id),
        minutes: places.map(() => places.map(() => 10)),
      },
      weather: { days: { "2026-12-15": { rain: Array.from({ length: 24 }, () => 0) } } },
    });
    const requests: ModelRequest[] = [];
    const model: ModelClient = {
      complete(request) {
        requests.push(request);
        return Promise.resolve({
          text: JSON.stringify({
            places: [{ place: "night-cafe", score: 7, reason: "Open late.", slot: "evening" }],
          }),
          usage: { inputTokens: 100, outputTokens: 20 },
        });
      },
    };
    const agent = createAgent({ data: lateData, model, now: () => 0 });
    const lateTrip: TripRequest = {
      id: "late-1",
      asOf: "2026-12-14",
      dates: ["2026-12-15"],
      hours: { from: "21:30", to: "23:30" },
      startingPoint: "s",
      members: [{ id: "me", capVnd: null }],
      budget: { kind: "individual", amountVnd: 100_000 },
      interests: { me: ["history", "art"] },
    };
    const proposal = await agent.propose(lateTrip);
    expect(requests[0]?.prompt).toContain('"id":"night-cafe"');
    const result = await agent.schedule(lateTrip, proposal, { pinned: [], removed: [] });
    expect(result.ok && result.draft.violations).toEqual([]);
    expect(result.ok && result.draft.stops.map((s) => s.place)).toEqual(["night-cafe"]);
  });
});
