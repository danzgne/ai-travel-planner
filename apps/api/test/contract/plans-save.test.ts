import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Dataset } from "../../src/data/dataset.ts";
import type { Stop } from "../../src/shared/types.ts";
import type { Store } from "../../src/store/types.ts";
import { as, missing } from "../trips/fixture.ts";
import { closeStores, stores } from "../stores.ts";
import { expectProblem, planData, stopAt, world, type World } from "../plans/fixture.ts";

afterAll(closeStores);

const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
type SaveJson = { savedAt: string; revision: number; savedRevision: number; violations: unknown[] };

describe.each(stores)("POST /v2/plans/{id}/save ($name)", (entry) => {
  // The dataset the app reads: a test can make it slow or broken.
  const control = {
    broken: false,
    places: 0,
    gate: null as Promise<void> | null,
    entered: null as (() => void) | null,
  };
  let w: World;
  let real: Store;
  const failFinish = { on: false };
  const slowAbort = { on: false };

  const dataset: Dataset = {
    ...planData,
    place(id) {
      control.places++;
      if (control.broken) throw new Error("secret-diagnostic /tmp/data");
      return planData.place(id);
    },
    menuItem(id) {
      return planData.menuItem(id);
    },
  };

  beforeAll(async () => {
    real = await entry.make();
    const store: Store = {
      ...real,
      async finishSave(...args) {
        if (control.entered) {
          control.entered();
          control.entered = null;
          await control.gate;
        }
        if (failFinish.on) throw new Error("secret-diagnostic db down");
        return real.finishSave(...args);
      },
      async abortSave(...args) {
        if (slowAbort.on) await new Promise((resolve) => setTimeout(resolve, 100));
        return real.abortSave(...args);
      },
    };
    w = world(store, dataset);
  });

  /** The next finishSave waits, lock held and validation done, until `release()`. */
  function hold() {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    control.gate = release.promise;
    control.entered = () => entered.resolve();
    return { entered: entered.promise, release: () => release.resolve() };
  }

  const savedCount = async (planId: string) => {
    const plan = await real.plan(planId);
    return plan?.savedRevision;
  };

  it.each([null, "nonsense"])("401 for token %s, with WWW-Authenticate", async (token) => {
    const { planId } = await w.solo();
    const res = await w.save(token, planId, { revision: 1 });
    expectProblem(res, "unauthenticated", 401);
    expect(res.get("WWW-Authenticate")).toBe("Bearer");
  });

  it("gives outsiders the same 404 for a saved plan and a missing plan", async () => {
    const { owner, stranger, planId } = await w.crew();
    await w.save(owner.token, planId, { revision: 1 });
    const hidden = expectProblem(
      await w.save(stranger.token, planId, { revision: 1 }),
      "not-found",
      404,
    );
    const gone = expectProblem(
      await w.save(stranger.token, missing, { revision: 1 }),
      "not-found",
      404,
    );
    expect(hidden).toEqual(gone);
  });

  it("404 for a member before the first save, 403 after it", async () => {
    const { owner, member, planId } = await w.crew();
    expectProblem(await w.save(member.token, planId, { revision: 1 }), "not-found", 404);
    expect((await w.save(owner.token, planId, { revision: 1 })).status).toBe(200);
    expectProblem(await w.save(member.token, planId, { revision: 1 }), "not-plan-author", 403);
  });

  it.each(["abc", "0", "-1", "42"])("404 for the plan id %s", async (id) => {
    const { author } = await w.solo();
    expectProblem(await w.save(author.token, id, { revision: 1 }), "not-found", 404);
  });

  it("400 invalid-json from the author, but rights are checked first", async () => {
    const { owner, member, stranger, planId } = await w.crew();
    const raw = (token: string | null) => {
      const req = request(w.app).post(`/v2/plans/${planId}/save`);
      return (token === null ? req : req.set(as(token))).type("json").send("{");
    };
    expectProblem(await raw(owner.token), "invalid-json", 400);
    expectProblem(await raw(null), "unauthenticated", 401);
    expectProblem(await raw(stranger.token), "not-found", 404);
    expectProblem(await raw(member.token), "not-found", 404);
    await w.save(owner.token, planId, { revision: 1 });
    expectProblem(await raw(member.token), "not-plan-author", 403);
  });

  it.each([
    ["[]", "application/json"],
    ['"x"', "application/json"],
    ["null", "application/json"],
    ['{"revision":1}', "text/plain"],
  ])("validation with pointer '' for body %s as %s", async (body, type) => {
    const { author, planId } = await w.solo();
    const res = await request(w.app)
      .post(`/v2/plans/${planId}/save`)
      .set(as(author.token))
      .set("Content-Type", type)
      .send(body);
    expect(expectProblem(res, "validation", 400).errors).toMatchObject([{ pointer: "" }]);
  });

  it.each([{}, { revision: 0 }, { revision: "1" }, { revision: 1.5 }])(
    "validation at /revision for %j",
    async (body) => {
      const { author, planId } = await w.solo();
      const res = await w.save(author.token, planId, body);
      expect(expectProblem(res, "validation", 400).errors).toMatchObject([
        { pointer: "/revision" },
      ]);
    },
  );

  it("saves: authoritative prices, spending, UTC savedAt, and shares the plan with the trip", async () => {
    const { owner, member, planId, plan } = await w.crew();
    const res = await w.save(owner.token, planId, { revision: 1, futureField: true });
    expect(res.status).toBe(200);
    expect(res.get("Content-Type")).toMatch(/^application\/json\b/);
    expect(res.get("Idempotent-Replayed")).toBeUndefined();
    expect(res.body).toEqual({
      id: planId,
      tripId: plan.tripId,
      authorId: owner.id,
      revision: 1,
      status: "saved",
      savedRevision: 1,
      savedAt: expect.stringMatching(utc) as unknown,
      stops: [
        stopAt([owner.id, member.id], {
          items: [
            { item: "p1-m1", qty: 1, for: [owner.id, member.id], unitPriceVnd: 50_000 } as never,
          ],
        }),
      ],
      violations: [],
      warning: null,
      runId: plan.runId,
      spending: {
        budgetVnd: 1_000_000,
        totalVnd: 100_000,
        members: [
          { userId: owner.id, spentVnd: 50_000, limitVnd: null },
          { userId: member.id, spentVnd: 50_000, limitVnd: null },
        ],
      },
    });
    expect((await w.get(member.token, `/v2/plans/${planId}`)).status).toBe(200);
  });

  it("an individual trip's limit is its budget; a group with a cap uses the lowest cap", async () => {
    const solo = await w.solo();
    const one = await w.save(solo.author.token, solo.planId, { revision: 1 });
    expect(
      (one.body as { spending: { members: { limitVnd: number }[] } }).spending.members[0]?.limitVnd,
    ).toBe(1_500_000);

    const { owner, member, groupId, planId } = await w.crew();
    await request(w.app)
      .put(`/v2/groups/${groupId}/members/${member.id}/spending-cap`)
      .set(as(member.token))
      .send({ capVnd: 70_000 });
    const group = await w.save(owner.token, planId, { revision: 1 });
    expect(
      (group.body as { spending: { members: { limitVnd: number }[] } }).spending.members.map(
        (m) => m.limitVnd,
      ),
    ).toEqual([70_000, 70_000]);
  });

  it("replays the stored response for the same revision: same body and savedAt, header set, even after an edit and without validating again", async () => {
    const { owner, planId } = await w
      .solo()
      .then(({ author, planId }) => ({ owner: author, planId }));
    const original = await w.save(owner.token, planId, { revision: 1 });
    expect(original.status).toBe(200);
    const edit = await w.put(owner.token, `/v2/plans/${planId}`, { revision: 1, stops: [] });
    expect(edit.status).toBe(200);

    w.clock.now = new Date(w.clock.now.getTime() + 3_600_000);
    const before = control.places;
    const replay = await w.save(owner.token, planId, { revision: 1 });
    expect(replay.status).toBe(200);
    expect(replay.get("Idempotent-Replayed")).toBe("true");
    expect(replay.body).toEqual(original.body);
    expect((replay.body as SaveJson).savedAt).toBe((original.body as SaveJson).savedAt);
    expect(control.places).toBe(before);
  });

  it("a replay is a copy: changing the plan or the replay body cannot change the next replay", async () => {
    const { author, planId } = await w.solo();
    const original = await w.save(author.token, planId, { revision: 1 });
    await w.put(author.token, `/v2/plans/${planId}`, { revision: 1, stops: [] });
    const first = await w.save(author.token, planId, { revision: 1 });
    (first.body as { stops: unknown[] }).stops = [];
    const second = await w.save(author.token, planId, { revision: 1 });
    expect(second.body).toEqual(original.body);
  });

  it("two saves at once never share the plan twice", async () => {
    const { author, planId } = await w.solo();
    const results = await Promise.all([
      w.save(author.token, planId, { revision: 1 }),
      w.save(author.token, planId, { revision: 1 }),
    ]);
    const statuses = results.map((r) => r.status).toSorted();
    expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);
    const winners = results.filter(
      (r) => r.status === 200 && r.get("Idempotent-Replayed") === undefined,
    );
    expect(winners).toHaveLength(1);
    const ok = results.filter((r) => r.status === 200);
    expect(new Set(ok.map((r) => (r.body as SaveJson).savedAt)).size).toBe(1);
    expect(await real.savedResponse(planId, 1)).toEqual(winners[0]?.body);
  });

  it("409 save-in-progress while a save is being processed; the first still completes; lock released", async () => {
    const { author, planId } = await w.solo();
    const held = hold();
    const first = w.save(author.token, planId, { revision: 1 }).then((r) => r);
    try {
      await held.entered;
      expectProblem(await w.save(author.token, planId, { revision: 1 }), "save-in-progress", 409);
    } finally {
      control.gate = null;
      held.release();
    }
    expect((await first).status).toBe(200);
    const replay = await w.save(author.token, planId, { revision: 1 });
    expect(replay.get("Idempotent-Replayed")).toBe("true");
  });

  it("409 revision-conflict with currentRevision; the same (planId, revision) is not cached", async () => {
    const { author, planId } = await w.solo();
    const conflict = expectProblem(
      await w.save(author.token, planId, { revision: 2 }),
      "revision-conflict",
      409,
    );
    expect(conflict.currentRevision).toBe(1);
    expect(await savedCount(planId)).toBeNull();

    await w.put(author.token, `/v2/plans/${planId}`, { revision: 1, stops: [stopAt([author.id])] });
    const retry = await w.save(author.token, planId, { revision: 2 });
    expect(retry.status).toBe(200);
    expect(retry.get("Idempotent-Replayed")).toBeUndefined();
  });

  it("a 422 stores nothing and releases the lock; the same (planId, revision) is validated again, not replayed", async () => {
    const { owner, member, groupId, planId } = await w.crew();
    await request(w.app)
      .put(`/v2/groups/${groupId}/members/${member.id}/spending-cap`)
      .set(as(member.token))
      .send({ capVnd: 10_000 });
    const first = expectProblem(
      await w.save(owner.token, planId, { revision: 1 }),
      "plan-invalid",
      422,
    );
    expect((first.violations as { code: string }[]).map((v) => v.code)).toContain(
      "over-member-limit",
    );
    const reads = control.places;
    const again = expectProblem(
      await w.save(owner.token, planId, { revision: 1 }),
      "plan-invalid",
      422,
    );
    expect(again.violations).toEqual(first.violations);
    expect(control.places).toBeGreaterThan(reads);
    expect(await savedCount(planId)).toBeNull();
    expect(await real.savedResponse(planId, 1)).toBeUndefined();

    // Nothing about the plan changes, only the cap: the same key now succeeds.
    await request(w.app)
      .put(`/v2/groups/${groupId}/members/${member.id}/spending-cap`)
      .set(as(member.token))
      .send({ capVnd: null });
    const before = control.places;
    const ok = await w.save(owner.token, planId, { revision: 1 });
    expect(ok.status).toBe(200);
    expect(ok.get("Idempotent-Replayed")).toBeUndefined();
    expect(control.places).toBeGreaterThan(before);
  });

  const closed = (id: string): Stop[] => [stopAt([id], { start: "16:30", end: "17:30" })];
  const overLimit = (id: string): Stop[] => [
    stopAt([id], { items: [{ item: "p1-m1", qty: 40, for: [id] }] }),
  ];
  const travel = (id: string): Stop[] => [
    stopAt([id]),
    stopAt([id], {
      place: "p2",
      start: "10:10",
      end: "11:00",
      items: [{ item: "p2-m1", qty: 1, for: [id] }],
    }),
  ];
  const unknownPlace = (id: string): Stop[] => [stopAt([id], { place: "p999" })];
  const unknownItem = (id: string): Stop[] => [
    stopAt([id], { items: [{ item: "p2-m1", qty: 1, for: [id] }] }),
  ];

  it.each([
    ["closed", closed, "/stops/0"],
    ["over-member-limit", overLimit, "/spending/members/0"],
    ["travel-time", travel, "/stops/1"],
    ["unknown-place", unknownPlace, "/stops/0/place"],
    ["unknown-item", unknownItem, "/stops/0/items/0/item"],
  ])("422 names %s with its pointer and the plan stays private", async (code, make, pointer) => {
    const { author, planId } = await w.solo(make);
    const res = expectProblem(
      await w.save(author.token, planId, { revision: 1 }),
      "plan-invalid",
      422,
    );
    expect(res.violations).toContainEqual({ code, pointer, detail: expect.any(String) as unknown });
    expect(await savedCount(planId)).toBeNull();
  });

  it("422 lists exactly every violation, in plan order", async () => {
    const { author, planId } = await w.solo((id) => [
      stopAt([id], { start: "16:30", end: "17:30" }),
      stopAt([id], { place: "p999", start: "12:00", end: "13:00" }),
    ]);
    const res = expectProblem(
      await w.save(author.token, planId, { revision: 1 }),
      "plan-invalid",
      422,
    );
    const found = (res.violations as { code: string; pointer: string }[]).map(
      ({ code, pointer }) => ({ code, pointer }),
    );
    expect(found).toEqual([
      { code: "closed", pointer: "/stops/0" },
      { code: "unknown-place", pointer: "/stops/1/place" },
    ]);
  });

  it("503 validator-unavailable with Retry-After when the data cannot be read; nothing stored, lock released", async () => {
    const { author, planId } = await w.solo();
    control.broken = true;
    try {
      const res = await w.save(author.token, planId, { revision: 1 });
      expectProblem(res, "validator-unavailable", 503);
      expect(res.get("Retry-After")).toBe("30");
    } finally {
      control.broken = false;
    }
    expect(await savedCount(planId)).toBeNull();
    expect(await real.savedResponse(planId, 1)).toBeUndefined();
    const retry = await w.save(author.token, planId, { revision: 1 });
    expect(retry.status).toBe(200);
    expect(retry.get("Idempotent-Replayed")).toBeUndefined();
  });

  it("frees the lock before it answers, so a save right after a refused one goes through", async () => {
    const { author, planId } = await w.solo();
    control.broken = true;
    slowAbort.on = true;
    try {
      expectProblem(
        await w.save(author.token, planId, { revision: 1 }),
        "validator-unavailable",
        503,
      );
      control.broken = false;
      expect((await w.save(author.token, planId, { revision: 1 })).status).toBe(200);
    } finally {
      control.broken = false;
      slowAbort.on = false;
    }
  });

  it("500 internal with a generic detail when the store fails at the end; lock released, nothing cached", async () => {
    const { author, planId } = await w.solo();
    failFinish.on = true;
    try {
      const res = expectProblem(
        await w.save(author.token, planId, { revision: 1 }),
        "internal",
        500,
      );
      expect(res.detail).not.toMatch(/secret|db down/);
    } finally {
      failFinish.on = false;
    }
    expect(await savedCount(planId)).toBeNull();
    const retry = await w.save(author.token, planId, { revision: 1 });
    expect(retry.status).toBe(200);
    expect(retry.get("Idempotent-Replayed")).toBeUndefined();
  });

  it("an edit that lands during a save ends it in revision-conflict and saves nothing", async () => {
    const { author, planId } = await w.solo();
    const held = hold();
    const first = w.save(author.token, planId, { revision: 1 }).then((r) => r);
    try {
      await held.entered;
      const edit = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [stopAt([author.id])],
      });
      expect(edit.status).toBe(200);
    } finally {
      control.gate = null;
      held.release();
    }
    expectProblem(await first, "revision-conflict", 409);
    expect(await savedCount(planId)).toBeNull();
    expect((await w.save(author.token, planId, { revision: 2 })).status).toBe(200);
  });

  it.each([2_147_483_648, 3_000_000_000])(
    "400 validation at /revision for %i, not a 500",
    async (revision) => {
      const { author, planId } = await w.solo();
      const res = await w.save(author.token, planId, { revision });
      expect(expectProblem(res, "validation", 400).errors).toMatchObject([
        { pointer: "/revision" },
      ]);
    },
  );

  it("the save lock expires after 60 seconds and abortSave frees it", async () => {
    const { planId } = await w.solo();
    const t0 = new Date("2026-12-14T03:00:00Z");
    const at = (s: number) => new Date(t0.getTime() + s * 1000);
    expect(await real.beginSave(planId, t0)).toBe(true);
    expect(await real.beginSave(planId, at(30))).toBe(false);
    expect(await real.beginSave(planId, at(61))).toBe(true);
    await real.abortSave(planId);
    expect(await real.beginSave(planId, at(62))).toBe(true);
    await real.abortSave(planId);
  });
});
