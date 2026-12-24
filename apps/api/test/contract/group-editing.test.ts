import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { expectProblem, stopAt, world, type World } from "../plans/fixture.ts";
import { closeStores, stores } from "../stores.ts";
import { as, missing, problem, type Problem } from "../trips/fixture.ts";
import request from "supertest";

afterAll(closeStores);

type PlanJson = {
  id: string;
  revision: number;
  runId: string | null;
  stops: { start: string }[];
  violations: { code: string }[];
  coEditing?: boolean;
  editedBy?: string;
};

describe.each(stores)("manual plans and group editing ($name)", (entry) => {
  let w: World;
  beforeAll(async () => {
    w = world(await entry.make());
  });
  const post = (token: string, path: string) => request(w.app).post(path).set(as(token));

  describe("POST /v2/trips/{id}/manual-plan", () => {
    it("gives the author an empty draft the same validator checks, and nobody else sees it", async () => {
      const { owner, member, tripId, groupId } = await w.crew();
      const res = await post(owner.token, `/v2/trips/${tripId}/manual-plan`);
      expect(res.status).toBe(201);
      const plan = res.body as PlanJson;
      expect(plan).toMatchObject({ revision: 1, runId: null, stops: [], status: "draft" });
      expect(plan.violations.map((v) => v.code)).toEqual(["empty-day"]);
      expectProblem(await w.save(owner.token, plan.id, { revision: 1 }), "plan-invalid", 422);

      const edit = await w.put(owner.token, `/v2/plans/${plan.id}`, {
        revision: 1,
        stops: [stopAt([owner.id, member.id])],
      });
      expect((edit.body as PlanJson).violations).toEqual([]);
      expectProblem(await w.get(member.token, `/v2/plans/${plan.id}`), "not-found", 404);
      expect((await w.save(owner.token, plan.id, { revision: 2 })).status).toBe(200);
      const shared = (await w.get(member.token, `/v2/groups/${groupId}/plans`)).body as {
        plans: PlanJson[];
      };
      expect(shared.plans.map((p) => p.id)).toEqual([plan.id]);
    });

    it("is only for the trip's author", async () => {
      const { member, stranger, tripId } = await w.crew();
      for (const { token } of [member, stranger])
        expectProblem(await post(token, `/v2/trips/${tripId}/manual-plan`), "not-found", 404);
      expectProblem(await post(member.token, `/v2/trips/${missing}/manual-plan`), "not-found", 404);
    });
  });

  describe("PUT /v2/plans/{id}/co-editing", () => {
    const open = (token: string, planId: string, enabled = true) =>
      w.put(token, `/v2/plans/${planId}/co-editing`, { enabled });

    it("needs a saved group plan and its author", async () => {
      const { owner, member, stranger, planId } = await w.crew();
      const early = await open(owner.token, planId);
      expect(early.status).toBe(409);
      expect((early.body as Problem).type).toBe(problem("not-shared"));
      await w.save(owner.token, planId, { revision: 1 });
      expectProblem(await open(member.token, planId), "not-plan-author", 403);
      expectProblem(await open(stranger.token, planId), "not-found", 404);
      const alone = await w.solo();
      await w.save(alone.author.token, alone.planId, { revision: 1 });
      expect((await open(alone.author.token, alone.planId)).status).toBe(409);
      const bad = await w.put(owner.token, `/v2/plans/${planId}/co-editing`, { enabled: "yes" });
      expectProblem(bad, "validation", 400);
    });

    it("lets a member edit, and never loses a change silently when two edit at once", async () => {
      const { owner, member, stranger, planId } = await w.crew();
      await w.save(owner.token, planId, { revision: 1 });
      expect((await open(owner.token, planId)).body).toMatchObject({ coEditing: true });

      const edit = (token: string, revision: number, start: string) =>
        w.put(token, `/v2/plans/${planId}`, {
          revision,
          stops: [stopAt([owner.id, member.id], { start, end: "12:00" })],
        });
      const both = await Promise.all([
        edit(owner.token, 1, "09:15"),
        edit(member.token, 1, "09:45"),
      ]);
      expect(both.map((r) => r.status).toSorted()).toEqual([200, 409]);
      const won = both.find((r) => r.status === 200)?.body as PlanJson;
      const lost = both.find((r) => r.status === 409);
      if (!lost) throw new Error("one edit must lose");
      expect(expectProblem(lost, "revision-conflict", 409).currentRevision).toBe(2);

      // Both see the winner and who made it; the loser can apply its change on top.
      for (const { token } of [owner, member]) {
        const seen = (await w.get(token, `/v2/plans/${planId}`)).body as PlanJson;
        expect(seen.stops[0]?.start).toBe(won.stops[0]?.start);
        expect([owner.id, member.id]).toContain(seen.editedBy);
      }
      expect((await edit(member.token, 2, "10:00")).status).toBe(200);
      expectProblem(await edit(stranger.token, 3, "10:00"), "not-found", 404);
    });

    it("keeps Save for the author, and closes again", async () => {
      const { owner, member, planId } = await w.crew();
      await w.save(owner.token, planId, { revision: 1 });
      await open(owner.token, planId);
      expectProblem(await w.save(member.token, planId, { revision: 1 }), "not-plan-author", 403);
      await open(owner.token, planId, false);
      const body = { revision: 1, stops: [] };
      expectProblem(await w.put(member.token, `/v2/plans/${planId}`, body), "not-plan-author", 403);
      expect((await w.get(owner.token, `/v2/plans/${planId}`)).body).not.toHaveProperty(
        "coEditing",
      );
    });
  });
});
