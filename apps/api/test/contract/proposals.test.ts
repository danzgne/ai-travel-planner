import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validatePlan } from "../../src/rules/index.ts";
import type { Store } from "../../src/store/types.ts";
import { appOn, data, signUp } from "../auth/fixture.ts";
import { fakeAgent, proposalOf, stopsOn } from "../fakes/agent.ts";
import { closeStores, stores } from "../stores.ts";
import { as, individual, missing, newTrip, problem, type Problem } from "../trips/fixture.ts";

afterAll(closeStores);

type ProposalJson = {
  id: string;
  tripId: string;
  status: string;
  places: { place: string }[];
  warning: unknown;
  runId: string;
  planId: string | null;
};
type PlanJson = {
  id: string;
  tripId: string;
  authorId: string;
  revision: number;
  status: string;
  stops: unknown[];
  violations: unknown[];
  warning: unknown;
  runId: string;
  spending: unknown;
};

describe.each(stores)("proposals and confirmation 1 ($name)", (entry) => {
  let store: Store;
  let ctx: ReturnType<typeof appOn>;
  let fake: ReturnType<typeof fakeAgent>;
  let throwOn: { propose: boolean; schedule: boolean };
  let unschedulable: string[];
  /** While set, the fake `schedule` waits for it: a confirmation stays in flight. */
  let gate: Promise<void> | null;
  let failFinish: boolean;
  let writes: { runs: number; proposals: number; plans: number };

  beforeAll(async () => {
    const real = await entry.make();
    writes = { runs: 0, proposals: 0, plans: 0 };
    store = {
      ...real,
      createRun: (...args) => (writes.runs++, real.createRun(...args)),
      createProposal: (...args) => (writes.proposals++, real.createProposal(...args)),
      createPlan: (...args) => (writes.plans++, real.createPlan(...args)),
      finishProposal: (...args) =>
        failFinish ? Promise.reject(new Error("db down")) : real.finishProposal(...args),
    };
    throwOn = { propose: false, schedule: false };
    unschedulable = [];
    gate = null;
    failFinish = false;
    fake = fakeAgent({
      propose: () =>
        throwOn.propose ? Promise.reject(new Error("model down")) : Promise.resolve(proposalOf()),
      schedule: async (trip, proposal) => {
        if (throwOn.schedule) throw new Error("model down");
        if (unschedulable.length > 0) return { ok: false, unschedulablePins: [...unschedulable] };
        await gate;
        return {
          ok: true,
          draft: {
            stops: stopsOn(trip.dates[0] ?? ""),
            violations: [],
            warning: { code: "repair-limit", detail: "the run used both repair rounds" },
            run: { ...proposal.run, repairRounds: 2 },
          },
        };
      },
    });
    ctx = appOn(store, fake.agent);
  });

  const propose = (token: string, tripId: string) =>
    request(ctx.app).post(`/v2/trips/${tripId}/proposals`).set(as(token));
  const confirm = (token: string, id: string, body: object = { pinned: [], removed: [] }) =>
    request(ctx.app).post(`/v2/proposals/${id}/confirm`).set(as(token)).send(body);
  const getProposal = (token: string, id: string) =>
    request(ctx.app).get(`/v2/proposals/${id}`).set(as(token));
  const getRun = (token: string, id: string) =>
    request(ctx.app).get(`/v2/runs/${id}`).set(as(token));

  /** A signed-in author with an individual trip and an open proposal. */
  async function open() {
    const author = await signUp(ctx.app);
    const tripId = await newTrip(ctx.app, author.token);
    const res = await propose(author.token, tripId);
    return { author, tripId, proposal: res.body as ProposalJson };
  }

  it("proposes: 201, no run log in the JSON, the run behind runId", async () => {
    const { author, tripId, proposal } = await open();
    expect(proposal).toEqual({
      id: proposal.id,
      tripId,
      status: "open",
      places: proposalOf().places,
      warning: null,
      runId: proposal.runId,
      planId: null,
    });
    expect(JSON.stringify(proposal)).not.toContain("toolCalls");

    const run = await getRun(author.token, proposal.runId);
    expect(run.status).toBe(200);
    expect(run.body).toMatchObject({ id: proposal.runId, tripId, repairRounds: 0 });
    expect((run.body as { toolCalls: unknown[] }).toolCalls).toHaveLength(1);

    const again = await getProposal(author.token, proposal.id);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(proposal);
  });

  it("gives the agent ids and interests, never an email or a name", async () => {
    const owner = await signUp(ctx.app);
    const member = await signUp(ctx.app);
    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "Secret crew", totalVnd: 9 });
    const groupId = (g.body as { id: string }).id;
    const invite = await request(ctx.app)
      .post(`/v2/groups/${groupId}/invites`)
      .set(as(owner.token));
    const url = (invite.body as { url: string }).url;
    await request(ctx.app)
      .post(`/v2/invites/${url.slice(url.lastIndexOf("/") + 1)}/accept`)
      .set(as(member.token));
    await request(ctx.app)
      .put(`/v2/me/profile`)
      .set(as(owner.token))
      .send({ displayName: "Đăng", interests: ["food"] });
    const tripId = await newTrip(ctx.app, owner.token, { ...individual, groupId, amountVnd: null });

    const before = fake.proposed.length;
    expect((await propose(owner.token, tripId)).status).toBe(201);
    const seen = fake.proposed[before];
    expect(seen?.members.map((m) => m.id)).toEqual([owner.id, member.id]);
    expect(seen?.interests[owner.id]).toEqual(["food"]);
    expect(seen?.budget).toEqual({ kind: "group", totalVnd: 9 });
    const text = JSON.stringify(seen);
    for (const secret of [owner.email, member.email, "Đăng", "Secret crew"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("hides a proposal and its run from a stranger, and from unknown or upper-case ids", async () => {
    const { tripId, proposal } = await open();
    const stranger = await signUp(ctx.app);
    expect((await propose(stranger.token, tripId)).status).toBe(404);
    expect((await getProposal(stranger.token, proposal.id)).status).toBe(404);
    expect((await getRun(stranger.token, proposal.runId)).status).toBe(404);
    expect((await confirm(stranger.token, proposal.id)).status).toBe(404);
    for (const id of [missing, "nope", proposal.id.toUpperCase()]) {
      expect((await getProposal(stranger.token, id)).status).toBe(404);
      expect((await getRun(stranger.token, id)).status).toBe(404);
    }
    expect((await request(ctx.app).get(`/v2/proposals/${proposal.id}`)).status).toBe(401);
  });

  it("hides a group trip's proposal and run from a member who is not the author", async () => {
    const owner = await signUp(ctx.app);
    const member = await signUp(ctx.app);
    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "g", totalVnd: 9 });
    const groupId = (g.body as { id: string }).id;
    const invite = await request(ctx.app)
      .post(`/v2/groups/${groupId}/invites`)
      .set(as(owner.token));
    const url = (invite.body as { url: string }).url;
    const accepted = await request(ctx.app)
      .post(`/v2/invites/${url.slice(url.lastIndexOf("/") + 1)}/accept`)
      .set(as(member.token));
    expect(accepted.status).toBe(200);
    const tripId = await newTrip(ctx.app, owner.token, { ...individual, groupId, amountVnd: null });
    const proposal = (await propose(owner.token, tripId)).body as ProposalJson;
    expect(proposal.status).toBe("open");

    const answers = [
      await propose(member.token, tripId),
      await getProposal(member.token, proposal.id),
      await getRun(member.token, proposal.runId),
      await confirm(member.token, proposal.id),
    ];
    for (const res of answers) {
      expect(res.status).toBe(404);
      expect((res.body as Problem).type).toBe(problem("not-found"));
    }
    const after = await getProposal(owner.token, proposal.id);
    expect((after.body as ProposalJson).status).toBe("open");
  });

  it("the 11th run within an hour is 429 with Retry-After in seconds", async () => {
    const author = await signUp(ctx.app);
    const tripId = await newTrip(ctx.app, author.token);
    for (let i = 0; i < 10; i++) expect((await propose(author.token, tripId)).status).toBe(201);

    const res = await propose(author.token, tripId);
    expect(res.status).toBe(429);
    expect((res.body as Problem).type).toBe(problem("rate-limited"));
    expect(Number(res.headers["retry-after"])).toBe(3600);
  });

  it("a failing agent is 503 with Retry-After 30 and stores nothing", async () => {
    const author = await signUp(ctx.app);
    const tripId = await newTrip(ctx.app, author.token);
    const mark = { ...writes };
    throwOn.propose = true;
    try {
      const res = await propose(author.token, tripId);
      expect(res.status).toBe(503);
      expect((res.body as Problem).type).toBe(problem("agent-unavailable"));
      expect(res.headers["retry-after"]).toBe("30");
      expect(JSON.stringify(res.body)).not.toContain("model down");
    } finally {
      throwOn.propose = false;
    }
    expect(writes).toEqual(mark);
    expect((await propose(author.token, tripId)).status).toBe(201);
  });

  it("without an agent: 503 on propose and confirm, reads still work", async () => {
    const bare = appOn(store);
    const author = await signUp(bare.app);
    const tripId = await newTrip(bare.app, author.token);
    const res = await request(bare.app).post(`/v2/trips/${tripId}/proposals`).set(as(author.token));
    expect(res.status).toBe(503);
    expect(res.headers["retry-after"]).toBe("30");
    expect((await request(bare.app).get(`/v2/trips/${tripId}`).set(as(author.token))).status).toBe(
      200,
    );

    // A proposal made with an agent, then read and confirmed through the app that has none.
    const withAgent = await propose(author.token, tripId); // author is known to the shared store
    const { id, runId } = withAgent.body as ProposalJson;
    const read = await request(bare.app).get(`/v2/proposals/${id}`).set(as(author.token));
    expect(read.status).toBe(200);
    expect((await request(bare.app).get(`/v2/runs/${runId}`).set(as(author.token))).status).toBe(
      200,
    );
    const c = await request(bare.app)
      .post(`/v2/proposals/${id}/confirm`)
      .set(as(author.token))
      .send({ pinned: [], removed: [] });
    expect(c.status).toBe(503);
    expect(c.headers["retry-after"]).toBe("30");
    expect(((await getProposal(author.token, id)).body as ProposalJson).status).toBe("open");
  });

  it("confirms: 201 Plan, revision 1, violations are validatePlan's, the run continues", async () => {
    const { author, tripId, proposal } = await open();
    const res = await confirm(author.token, proposal.id, { pinned: ["p1"], removed: ["p3"] });

    expect(res.status).toBe(201);
    const plan = res.body as PlanJson;
    expect(plan).toMatchObject({
      tripId,
      authorId: author.id,
      revision: 1,
      status: "draft",
      savedRevision: null,
      savedAt: null,
      warning: { code: "repair-limit", detail: "the run used both repair rounds" },
      runId: proposal.runId,
    });
    expect(plan.stops).toEqual(stopsOn("2026-12-14"));
    const asked = fake.proposed.at(-1);
    if (!asked) throw new Error("agent was not asked");
    const expected = validatePlan(stopsOn("2026-12-14"), asked, data);
    expect(expected.length).toBeGreaterThan(0);
    expect(plan.violations).toEqual(expected);
    expect(plan.spending).toBeDefined();

    // The agent got the proposal's own run back, and the choice as sent.
    const call = fake.scheduled.at(-1);
    expect(call?.choice).toEqual({ pinned: ["p1"], removed: ["p3"] });
    expect(call?.proposal.run.repairRounds).toBe(0);
    expect(call?.proposal.places).toEqual(proposalOf().places);
    // The run row now holds the continued log, and the proposal points at the plan.
    expect((await getRun(author.token, proposal.runId)).body).toMatchObject({ repairRounds: 2 });
    expect((await getProposal(author.token, proposal.id)).body).toMatchObject({
      status: "confirmed",
      planId: plan.id,
    });
  });

  it("the agent sees a cap set after the trip was made", async () => {
    const owner = await signUp(ctx.app);
    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "g", totalVnd: 9 });
    const groupId = (g.body as { id: string }).id;
    const tripId = await newTrip(ctx.app, owner.token, { ...individual, groupId, amountVnd: null });
    const p = (await propose(owner.token, tripId)).body as ProposalJson;
    await request(ctx.app)
      .put(`/v2/groups/${groupId}/members/${owner.id}/spending-cap`)
      .set(as(owner.token))
      .send({ capVnd: 123_000 });
    await request(ctx.app)
      .patch(`/v2/groups/${groupId}`)
      .set(as(owner.token))
      .send({ totalVnd: 77 });

    expect((await confirm(owner.token, p.id)).status).toBe(201);
    const trip = fake.scheduled.at(-1)?.trip;
    expect(trip?.members).toEqual([{ id: owner.id, capVnd: 123_000 }]);
    expect(trip?.budget).toEqual({ kind: "group", totalVnd: 77 });
  });

  it("rejects places that are not in the proposal, repeats and overlaps, with pointers", async () => {
    const { author, proposal } = await open();
    const bad = async (body: object) => {
      const res = await confirm(author.token, proposal.id, body);
      expect(res.status).toBe(400);
      expect((res.body as Problem).type).toBe(problem("validation"));
      return (res.body as Problem).errors?.map((e) => e.pointer).sort();
    };
    expect(await bad({ pinned: ["p1", "p9"], removed: [] })).toEqual(["/pinned/1"]);
    expect(await bad({ pinned: ["p9"], removed: ["p8"] })).toEqual(["/pinned/0", "/removed/0"]);
    expect(await bad({ pinned: ["p1", "p1"], removed: [] })).toEqual(["/pinned/1"]);
    expect(await bad({ pinned: ["p1"], removed: ["p2", "p1"] })).toEqual(["/removed/1"]);
    expect(await bad({ pinned: "p1", removed: [] })).toEqual(["/pinned"]);
    expect(await bad({ removed: [] })).toEqual(["/pinned"]);
    // Nothing was spent: still open, still confirmable.
    expect(((await getProposal(author.token, proposal.id)).body as ProposalJson).status).toBe(
      "open",
    );
    expect((await confirm(author.token, proposal.id)).status).toBe(201);
  });

  it("a second confirm while the first is in flight is 409; the first then gets 201", async () => {
    const { author, proposal } = await open();
    const mark = writes.plans;
    const calls = fake.scheduled.length;
    let release: () => void = () => undefined;
    gate = new Promise<void>((resolve) => (release = resolve));
    try {
      const first = confirm(author.token, proposal.id).then((r) => r);
      for (let i = 0; i < 200 && fake.scheduled.length === calls; i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(fake.scheduled.length).toBe(calls + 1); // the first one is inside the agent

      const second = await confirm(author.token, proposal.id);
      expect(second.status).toBe(409);
      expect((second.body as Problem).type).toBe(problem("already-confirmed"));
      expect(fake.scheduled.length).toBe(calls + 1);
      expect(writes.plans).toBe(mark);

      release();
      expect((await first).status).toBe(201);
    } finally {
      release();
      gate = null;
    }
    expect(writes.plans - mark).toBe(1);
    expect((await confirm(author.token, proposal.id)).status).toBe(409);
  });

  it("a failure after the plan exists never reopens the proposal", async () => {
    const { author, proposal } = await open();
    const mark = writes.plans;
    failFinish = true;
    try {
      const res = await confirm(author.token, proposal.id);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("db down");
    } finally {
      failFinish = false;
    }
    expect(writes.plans - mark).toBe(1);
    // Still claimed: a retry is refused rather than making a second plan.
    expect(((await getProposal(author.token, proposal.id)).body as ProposalJson).status).toBe(
      "confirming",
    );
    expect((await confirm(author.token, proposal.id)).status).toBe(409);
    expect(writes.plans - mark).toBe(1);
  });

  it("two confirms fired together: one 201, one 409, one plan", async () => {
    const { author, proposal } = await open();
    const mark = writes.plans;
    const results = await Promise.all([
      confirm(author.token, proposal.id),
      confirm(author.token, proposal.id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const loser = results.find((r) => r.status === 409);
    expect((loser?.body as Problem).type).toBe(problem("already-confirmed"));
    expect(writes.plans - mark).toBe(1);
  });

  it("a confirmation that never finished frees the proposal after 120 seconds", async () => {
    const { author, proposal } = await open();
    const claimedAt = ctx.clock.now;
    const at = (seconds: number) => new Date(claimedAt.getTime() + seconds * 1000);
    // A crash mid-confirm: claimed, never finished, never released.
    expect(await store.claimProposal(proposal.id, claimedAt)).toBe("claimed");
    try {
      ctx.clock.now = at(119);
      expect((await confirm(author.token, proposal.id)).status).toBe(409);
      expect(((await getProposal(author.token, proposal.id)).body as ProposalJson).status).toBe(
        "confirming",
      );
      ctx.clock.now = at(121);
      const res = await confirm(author.token, proposal.id);
      expect(res.status).toBe(201);
      expect(((await getProposal(author.token, proposal.id)).body as ProposalJson).status).toBe(
        "confirmed",
      );
    } finally {
      ctx.clock.now = claimedAt;
    }
  });

  it("claimProposal: one winner among open claims; a fresh claim blocks, a stale one is retaken", async () => {
    const { proposal } = await open();
    const t = new Date("2026-12-14T03:00:00Z");
    const claims = await Promise.all([
      store.claimProposal(proposal.id, t),
      store.claimProposal(proposal.id, t),
    ]);
    expect(claims.sort()).toEqual(["busy-or-done", "claimed"]);
    expect(await store.claimProposal(proposal.id, new Date(t.getTime() + 119_000))).toBe(
      "busy-or-done",
    );
    expect(await store.claimProposal(proposal.id, new Date(t.getTime() + 121_000))).toBe("claimed");
    await store.releaseProposal(proposal.id);
    expect(await store.claimProposal(proposal.id, t)).toBe("claimed");
  });

  it("an unschedulable pin is 422 with places, the proposal stays open, then confirms without it", async () => {
    const { author, proposal } = await open();
    unschedulable = ["p2"];
    try {
      const res = await confirm(author.token, proposal.id, { pinned: ["p2"], removed: [] });
      expect(res.status).toBe(422);
      expect((res.body as Problem).type).toBe(problem("pin-unschedulable"));
      expect((res.body as Problem).places).toEqual(["p2"]);
    } finally {
      unschedulable = [];
    }
    expect(((await getProposal(author.token, proposal.id)).body as ProposalJson).status).toBe(
      "open",
    );
    const ok = await confirm(author.token, proposal.id, { pinned: ["p1"], removed: [] });
    expect(ok.status).toBe(201);
  });

  it("a failing agent at confirm is 503, the proposal is open again, nothing else stored", async () => {
    const { author, proposal } = await open();
    const mark = writes.plans;
    throwOn.schedule = true;
    try {
      const res = await confirm(author.token, proposal.id);
      expect(res.status).toBe(503);
      expect(res.headers["retry-after"]).toBe("30");
      expect((res.body as Problem).type).toBe(problem("agent-unavailable"));
    } finally {
      throwOn.schedule = false;
    }
    expect(writes.plans).toBe(mark);
    expect(((await getProposal(author.token, proposal.id)).body as ProposalJson).status).toBe(
      "open",
    );
    expect((await confirm(author.token, proposal.id)).status).toBe(201);
  });

  it("a confirmation counts against the same limit, and 429 leaves the proposal open", async () => {
    const author = await signUp(ctx.app);
    const tripId = await newTrip(ctx.app, author.token);
    const first = (await propose(author.token, tripId)).body as ProposalJson;
    for (let i = 0; i < 9; i++) expect((await propose(author.token, tripId)).status).toBe(201);

    const res = await confirm(author.token, first.id);
    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(((await getProposal(author.token, first.id)).body as ProposalJson).status).toBe("open");
  });
});
