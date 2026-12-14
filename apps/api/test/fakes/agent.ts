import { emptyRun } from "../../src/agent/runner.ts";
import type {
  Agent,
  Choice,
  Proposal,
  ScheduleResult,
  Stop,
  TripRequest,
} from "../../src/shared/types.ts";

export const proposalOf = (): Proposal => ({
  places: [
    { place: "p1", score: 9, reason: "Fits history.", slot: "morning" },
    { place: "p2", score: 7, reason: "Fits music.", slot: "evening" },
    { place: "p3", score: 6, reason: "Fits food.", slot: "midday" },
  ],
  warning: null,
  run: { ...emptyRun(), toolCalls: [{ seq: 1, tool: "search_places", args: {} }] },
});

export const stopsOn = (date: string): Stop[] => [
  { date, place: "p1", start: "09:00", end: "10:00", items: [] },
];

type Script = {
  propose?: (trip: TripRequest) => Promise<Proposal>;
  schedule?: (trip: TripRequest, proposal: Proposal, choice: Choice) => Promise<ScheduleResult>;
};

/** A scripted Agent that records what it was asked. Never calls a model. */
export function fakeAgent(script: Script = {}) {
  const proposed: TripRequest[] = [];
  const scheduled: { trip: TripRequest; proposal: Proposal; choice: Choice }[] = [];
  const agent: Agent = {
    propose(trip) {
      proposed.push(structuredClone(trip));
      return script.propose ? script.propose(trip) : Promise.resolve(proposalOf());
    },
    schedule(trip, proposal, choice) {
      scheduled.push({
        trip: structuredClone(trip),
        proposal: structuredClone(proposal),
        choice: structuredClone(choice),
      });
      if (script.schedule) return script.schedule(trip, proposal, choice);
      const run = { ...proposal.run, repairRounds: 1 };
      return Promise.resolve({
        ok: true,
        draft: {
          stops: stopsOn(trip.dates[0] ?? "2026-12-14"),
          violations: [],
          warning: proposal.warning,
          run,
        },
      });
    },
  };
  return { agent, proposed, scheduled };
}
