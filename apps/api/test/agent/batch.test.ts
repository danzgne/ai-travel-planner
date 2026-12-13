import { describe, expect, it } from "vitest";
import { planRequest, tripFromEvalRequest } from "../../src/agent/batch.ts";
import { emptyRun } from "../../src/agent/runner.ts";
import type { Agent, Draft, Proposal, TripRequest } from "../../src/shared/types.ts";
import { data } from "./fixture.ts";

describe("tripFromEvalRequest", () => {
  it("reads an individual request as one member called me", () => {
    const trip = tripFromEvalRequest({
      id: "d01",
      asOf: "2026-12-14",
      dates: ["2026-12-14"],
      hours: { from: "08:00", to: "18:00" },
      startingPoint: "p014",
      budget: { kind: "individual", amount: 300000 },
      interests: { me: ["history"] },
    });
    expect(trip).toEqual({
      id: "d01",
      asOf: "2026-12-14",
      dates: ["2026-12-14"],
      hours: { from: "08:00", to: "18:00" },
      startingPoint: "p014",
      members: [{ id: "me", capVnd: null }],
      budget: { kind: "individual", amountVnd: 300000 },
      interests: { me: ["history"] },
    });
  });

  it("reads a group request with a cap only where one is given", () => {
    const trip = tripFromEvalRequest({
      id: "d03",
      asOf: "2026-12-14",
      dates: ["2026-12-15"],
      hours: { from: "09:00", to: "20:00" },
      startingPoint: "p017",
      budget: { kind: "group", total: 900000, members: [{ id: "m1", cap: 200000 }, { id: "m2" }] },
      interests: { m1: ["art"], m2: ["food"] },
    });
    expect(trip.members).toEqual([
      { id: "m1", capVnd: 200000 },
      { id: "m2", capVnd: null },
    ]);
    expect(trip.budget).toEqual({ kind: "group", totalVnd: 900000 });
  });

  it("rejects a request without a budget", () => {
    expect(() => tripFromEvalRequest({ id: "x", asOf: "2026-12-14" })).toThrow(/budget/);
  });
});

const trip: TripRequest = {
  id: "d09",
  asOf: "2026-12-14",
  dates: ["2026-12-15"],
  hours: { from: "08:00", to: "18:00" },
  startingPoint: "s",
  members: [
    { id: "m1", capVnd: null },
    { id: "m2", capVnd: 50000 },
  ],
  budget: { kind: "group", totalVnd: 500000 },
  interests: { m1: ["history"], m2: ["nature"] },
};

const proposal: Proposal = {
  places: [{ place: "a", score: 8, reason: "History.", slot: "morning" }],
  warning: null,
  run: { ...emptyRun(), usage: { inputTokens: 900, outputTokens: 100 } },
};

function draftWith(itemsFor: string[]): Draft {
  return {
    stops: [
      {
        date: "2026-12-15",
        place: "a",
        start: "08:30",
        end: "09:30",
        items: [{ item: "a-m", qty: 1, for: itemsFor }],
      },
    ],
    violations: [],
    warning: { code: "repair-limit", detail: "two rounds" },
    run: {
      ...emptyRun(),
      toolCalls: [
        { seq: 1, tool: "get_profile", args: { member: "member_1" } },
        { seq: 2, tool: "compute_cost", args: { stops: [] } },
      ],
      seconds: 7.4,
      usage: { inputTokens: 1500, outputTokens: 300 },
    },
  };
}

function fakeAgent(schedule: Agent["schedule"], propose?: Agent["propose"]): Agent {
  return { propose: propose ?? (() => Promise.resolve(proposal)), schedule };
}

describe("planRequest", () => {
  it("writes the eval plan with the cost from our own pricing, and one log line per tool call", async () => {
    const agent = fakeAgent(() => Promise.resolve({ ok: true, draft: draftWith(["m1", "m2"]) }));
    const result = await planRequest(agent, data, trip);
    expect(result).toMatchObject({ ok: true, warning: "repair-limit", violations: 0 });
    if (!result.ok) return;
    expect(result.plan).toEqual({
      requestId: "d09",
      stops: draftWith(["m1", "m2"]).stops,
      perPersonCost: { m1: 30000, m2: 30000 },
      toolCalls: 2,
      seconds: 7.4,
    });
    expect(result.toolLog).toEqual([
      { requestId: "d09", seq: 1, tool: "get_profile", args: { member: "member_1" } },
      { requestId: "d09", seq: 2, tool: "compute_cost", args: { stops: [] } },
    ]);
    expect(result.usage).toEqual({ inputTokens: 1500, outputTokens: 300 });
  });

  it("schedules what was proposed with nothing pinned or removed", async () => {
    const seen: unknown[] = [];
    const agent = fakeAgent((t, p, choice) => {
      seen.push([t.id, p, choice]);
      return Promise.resolve({ ok: true, draft: draftWith(["m1"]) });
    });
    await planRequest(agent, data, trip);
    expect(seen).toEqual([["d09", proposal, { pinned: [], removed: [] }]]);
  });

  it("returns the error, and no plan, when the model call fails", async () => {
    const agent = fakeAgent(
      () => Promise.reject(new Error("unused")),
      () => Promise.reject(new Error("the model's reply is not JSON")),
    );
    expect(await planRequest(agent, data, trip)).toEqual({
      ok: false,
      error: "the model's reply is not JSON",
    });
  });

  it("returns an error when the proposal cannot be scheduled", async () => {
    const agent = fakeAgent(() => Promise.resolve({ ok: false, unschedulablePins: ["a"] }));
    expect(await planRequest(agent, data, trip)).toEqual({
      ok: false,
      error: "could not schedule a",
    });
  });
});
