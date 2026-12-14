import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, missing } from "../trips/fixture.ts";
import request from "supertest";
import { closeStores, stores } from "../stores.ts";
import { DAY, expectProblem, stopAt, world, type World } from "../plans/fixture.ts";

afterAll(closeStores);

type PlanJson = {
  id: string;
  revision: number;
  status: string;
  savedRevision: number | null;
  savedAt: string | null;
  stops: { date: string; start: string; items: { unitPriceVnd?: number }[] }[];
  violations: { code: string; pointer: string }[];
  spending: {
    budgetVnd: number;
    totalVnd: number;
    members: { spentVnd: number; limitVnd: number | null }[];
  };
};

describe.each(stores)("reading and editing a plan ($name)", (entry) => {
  let w: World;
  beforeAll(async () => {
    w = world(await entry.make());
  });

  describe("GET /v2/plans/{id}", () => {
    it("401 without a valid token", async () => {
      const { planId } = await w.solo();
      const res = await w.get(null, `/v2/plans/${planId}`);
      expectProblem(res, "unauthenticated", 401);
      expect(res.get("WWW-Authenticate")).toBe("Bearer");
    });

    it("gives the author the current draft with spending and violations", async () => {
      const { author, plan } = await w.solo();
      const res = await w.get(author.token, `/v2/plans/${plan.id}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        id: plan.id,
        tripId: plan.tripId,
        authorId: author.id,
        revision: 1,
        status: "draft",
        savedRevision: null,
        savedAt: null,
        stops: plan.stops,
        violations: [],
        warning: null,
        runId: plan.runId,
        spending: {
          budgetVnd: 1_500_000,
          totalVnd: 50_000,
          members: [{ userId: author.id, spentVnd: 50_000, limitVnd: 1_500_000 }],
        },
      });
    });

    it("answers a stranger, a missing plan and a bad id with the same 404", async () => {
      const { planId } = await w.solo();
      const { stranger } = await w.crew();
      const hidden = expectProblem(
        await w.get(stranger.token, `/v2/plans/${planId}`),
        "not-found",
        404,
      );
      const gone = expectProblem(
        await w.get(stranger.token, `/v2/plans/${missing}`),
        "not-found",
        404,
      );
      expect(hidden).toEqual(gone);
      expectProblem(await w.get(stranger.token, "/v2/plans/abc"), "not-found", 404);
    });

    it("hides a group plan from its members until the first save, then shows the saved revision, not the newer draft", async () => {
      const { owner, member, planId } = await w.crew();
      expectProblem(await w.get(member.token, `/v2/plans/${planId}`), "not-found", 404);

      const saved = await w.save(owner.token, planId, { revision: 1 });
      expect(saved.status).toBe(200);
      const seen = await w.get(member.token, `/v2/plans/${planId}`);
      expect(seen.status).toBe(200);
      expect(seen.body).toEqual(saved.body);
      expect((seen.body as PlanJson).stops[0]?.items[0]?.unitPriceVnd).toBe(50_000);

      // The author edits: a newer draft that the member must not see.
      const edit = await w.put(owner.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [stopAt([owner.id, member.id], { start: "09:30", end: "10:30" })],
      });
      expect(edit.status).toBe(200);
      const after = await w.get(member.token, `/v2/plans/${planId}`);
      expect(after.body).toEqual(saved.body);
      const mine = (await w.get(owner.token, `/v2/plans/${planId}`)).body as PlanJson;
      expect(mine).toMatchObject({ revision: 2, status: "draft", savedRevision: 1 });
      expect(mine.stops[0]?.start).toBe("09:30");
    });

    it("does not change a saved plan for members when someone lowers their cap, but the author sees the violation", async () => {
      const { owner, member, planId } = await w.crew();
      const saved = await w.save(owner.token, planId, { revision: 1 });
      expect(saved.status).toBe(200);
      const plan = await w.store.plan(planId);
      const trip = await w.store.trip(plan?.tripId ?? "");
      const set = await request(w.app)
        .put(`/v2/groups/${trip?.groupId}/members/${member.id}/spending-cap`)
        .set(as(member.token))
        .send({ capVnd: 10_000 });
      expect(set.status).toBe(200);

      expect((await w.get(member.token, `/v2/plans/${planId}`)).body).toEqual(saved.body);
      const mine = (await w.get(owner.token, `/v2/plans/${planId}`)).body as PlanJson;
      expect(mine.violations.map((v) => v.code)).toContain("over-member-limit");
      expect(mine.spending.members[0]?.limitVnd).toBe(10_000);

      // Save of a new revision runs the validator again and refuses.
      const edit = await w.put(owner.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [stopAt([owner.id, member.id])],
      });
      expect(edit.status).toBe(200);
      const refused = expectProblem(
        await w.save(owner.token, planId, { revision: 2 }),
        "plan-invalid",
        422,
      );
      expect(JSON.stringify(refused.violations)).toContain("over-member-limit");
      expect((await w.get(member.token, `/v2/plans/${planId}`)).body).toEqual(saved.body);
    });

    it("GET /v2/trips/{id}: a group member gets 404 before the first save and 200 after", async () => {
      const { owner, member, tripId, planId } = await w.crew();
      expectProblem(await w.get(member.token, `/v2/trips/${tripId}`), "not-found", 404);
      await w.save(owner.token, planId, { revision: 1 });
      const res = await w.get(member.token, `/v2/trips/${tripId}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: tripId, authorId: owner.id });
    });
  });

  describe("PUT /v2/plans/{id}", () => {
    it("stores the stops sorted by date then start, raises the revision, and answers the new Plan", async () => {
      const { author, planId } = await w.solo();
      const second = stopAt([author.id], {
        place: "p3",
        start: "14:00",
        end: "15:00",
        items: [{ item: "p3-m1", qty: 1, for: [author.id] }],
      });
      const first = stopAt([author.id], { start: "09:00", end: "10:00" });
      const res = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [second, first],
      });
      expect(res.status).toBe(200);
      const body = res.body as PlanJson;
      expect(body).toMatchObject({
        revision: 2,
        status: "draft",
        savedRevision: null,
        violations: [],
      });
      expect(body.stops.map((s) => s.start)).toEqual(["09:00", "14:00"]);
      expect(body.spending.totalVnd).toBe(50_000);
      expect(((await w.get(author.token, `/v2/plans/${planId}`)).body as PlanJson).revision).toBe(
        2,
      );
    });

    it("409 revision-conflict with currentRevision for a stale revision, changing nothing", async () => {
      const { author, planId } = await w.solo();
      const ok = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [stopAt([author.id])],
      });
      expect(ok.status).toBe(200);
      const stale = expectProblem(
        await w.put(author.token, `/v2/plans/${planId}`, { revision: 1, stops: [] }),
        "revision-conflict",
        409,
      );
      expect(stale.currentRevision).toBe(2);
      const now = (await w.get(author.token, `/v2/plans/${planId}`)).body as PlanJson;
      expect(now.revision).toBe(2);
      expect(now.stops).toHaveLength(1);
    });

    it("lets only one of two edits of the same revision win", async () => {
      const { author, planId } = await w.solo();
      const send = (start: string) =>
        w.put(author.token, `/v2/plans/${planId}`, {
          revision: 1,
          stops: [stopAt([author.id], { start, end: "11:00" })],
        });
      const results = await Promise.all([send("09:00"), send("10:00")]);
      expect(results.map((r) => r.status).toSorted()).toEqual([200, 409]);
      expect((await w.store.plan(planId))?.revision).toBe(2);
    });

    it("401, then 404 for strangers and unsaved members, 403 for a member of a saved plan", async () => {
      const { owner, member, stranger, planId } = await w.crew();
      const body = { revision: 1, stops: [] };
      expectProblem(await w.put(null, `/v2/plans/${planId}`, body), "unauthenticated", 401);
      expectProblem(await w.put(stranger.token, `/v2/plans/${planId}`, body), "not-found", 404);
      expectProblem(await w.put(member.token, `/v2/plans/${planId}`, body), "not-found", 404);
      expectProblem(await w.put(owner.token, "/v2/plans/abc", body), "not-found", 404);
      await w.save(owner.token, planId, { revision: 1 });
      expectProblem(await w.put(member.token, `/v2/plans/${planId}`, body), "not-plan-author", 403);
      expectProblem(await w.put(stranger.token, `/v2/plans/${planId}`, body), "not-found", 404);
      expect((await w.store.plan(planId))?.revision).toBe(1);
    });

    it("400 for a body that is not JSON, not an object, or the wrong media type", async () => {
      const { author, planId } = await w.solo();
      const bad = await request(w.app)
        .put(`/v2/plans/${planId}`)
        .set(as(author.token))
        .type("json")
        .send("{");
      expectProblem(bad, "invalid-json", 400);
      const arr = await w.put(author.token, `/v2/plans/${planId}`, []);
      expect(expectProblem(arr, "validation", 400).errors).toMatchObject([{ pointer: "" }]);
      const text = await request(w.app)
        .put(`/v2/plans/${planId}`)
        .set(as(author.token))
        .type("text/plain")
        .send("{}");
      expect(expectProblem(text, "validation", 400).errors).toMatchObject([{ pointer: "" }]);
    });

    it("400 lists every shape error with pointers; nothing is stored", async () => {
      const { author, planId } = await w.solo();
      const res = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 0,
        stops: [
          {
            date: "2026-13-40",
            place: 5,
            start: "9:00",
            end: "25:00",
            items: [{ item: "p1-m1", qty: 0, for: [] }],
          },
          {
            date: DAY,
            place: "p1",
            start: "09:00",
            end: "10:00",
            items: [{ item: "p1-m1", qty: 1, for: ["a", "a"] }],
          },
          { date: DAY, place: "p1", start: "09:00", end: "10:00" },
        ],
      });
      const pointers = (expectProblem(res, "validation", 400).errors as { pointer: string }[]).map(
        (e) => e.pointer,
      );
      expect(pointers).toEqual(
        expect.arrayContaining([
          "/revision",
          "/stops/0/date",
          "/stops/0/place",
          "/stops/0/start",
          "/stops/0/end",
          "/stops/0/items/0/qty",
          "/stops/0/items/0/for",
          "/stops/1/items/0/for",
          "/stops/2/items",
        ]),
      );
      expect((await w.store.plan(planId))?.revision).toBe(1);
    });

    it.each([2_147_483_648, 3_000_000_000])(
      "400 validation at /revision for %i, not a 500",
      async (revision) => {
        const { author, planId } = await w.solo();
        const res = await w.put(author.token, `/v2/plans/${planId}`, { revision, stops: [] });
        expect(expectProblem(res, "validation", 400).errors).toMatchObject([
          { pointer: "/revision" },
        ]);
        expect((await w.store.plan(planId))?.revision).toBe(1);
      },
    );

    it("409, not 400, for the largest valid revision", async () => {
      const { author, planId } = await w.solo();
      const res = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 2_147_483_647,
        stops: [],
      });
      expectProblem(res, "revision-conflict", 409);
    });

    it("400 for more than 40 stops, 200 for exactly 40", async () => {
      const { author, planId } = await w.solo();
      const many = (n: number) => Array.from({ length: n }, () => stopAt([author.id]));
      const bad = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: many(41),
      });
      expect(expectProblem(bad, "validation", 400).errors).toMatchObject([{ pointer: "/stops" }]);
      const ok = await w.put(author.token, `/v2/plans/${planId}`, { revision: 1, stops: many(40) });
      expect(ok.status).toBe(200);
    });

    it("rule problems are not 400: they come back in violations", async () => {
      const { author, planId } = await w.solo();
      const res = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [
          stopAt([author.id], { place: "p999" }),
          stopAt([author.id], {
            start: "12:00",
            end: "13:00",
            items: [{ item: "zzz", qty: 1, for: [author.id] }],
          }),
        ],
      });
      expect(res.status).toBe(200);
      const codes = (res.body as PlanJson).violations.map((v) => v.code);
      expect(codes).toContain("unknown-place");
      expect(codes).toContain("unknown-item");
    });

    it("ignores prices and unknown fields sent by the client", async () => {
      const { author, planId } = await w.solo();
      const stop = stopAt([author.id]);
      const tampered = { ...stop, items: [{ ...stop.items[0], unitPriceVnd: 1 }], extra: true };
      const res = await w.put(author.token, `/v2/plans/${planId}`, {
        revision: 1,
        stops: [tampered],
        other: 1,
      });
      expect(res.status).toBe(200);
      expect((await w.store.plan(planId))?.stops).toEqual([stop]);
      expect((res.body as PlanJson).spending.totalVnd).toBe(50_000);
    });
  });

  describe("GET /v2/groups/{id}/plans", () => {
    it("lists saved plans only, newest save first, to members only", async () => {
      const { owner, member, stranger, groupId, tripId } = await w.crew();
      const a = await w.planFor(tripId, owner.id, [stopAt([owner.id, member.id])]);
      const b = await w.planFor(tripId, owner.id, [stopAt([owner.id, member.id])]);
      const draft = await w.planFor(tripId, owner.id, [stopAt([owner.id, member.id])]);
      const path = `/v2/groups/${groupId}/plans`;

      const empty = await w.get(member.token, path);
      expect(empty.status).toBe(200);
      expect(empty.body).toEqual({ plans: [] });

      expect((await w.save(owner.token, a.id, { revision: 1 })).status).toBe(200);
      w.clock.now = new Date(w.clock.now.getTime() + 60_000);
      const savedB = await w.save(owner.token, b.id, { revision: 1 });
      expect(savedB.status).toBe(200);

      const res = await w.get(member.token, path);
      expect(res.status).toBe(200);
      const ids = (res.body as { plans: PlanJson[] }).plans.map((p) => p.id);
      expect(ids).toEqual([b.id, a.id]);
      expect(ids).not.toContain(draft.id);
      expect((res.body as { plans: PlanJson[] }).plans[0]).toEqual(savedB.body);

      expectProblem(await w.get(stranger.token, path), "not-found", 404);
      expectProblem(await w.get(owner.token, `/v2/groups/${missing}/plans`), "not-found", 404);
      expectProblem(await w.get(owner.token, "/v2/groups/abc/plans"), "not-found", 404);
      expectProblem(await w.get(null, path), "unauthenticated", 401);
    });
  });
});
