import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appOn, signUp, start } from "../auth/fixture.ts";
import { closeStores, stores } from "../stores.ts";

type Problem = { type: string; detail: string; errors?: { pointer: string }[] };
type Group = {
  id: string;
  name: string;
  ownerId: string;
  totalVnd: number;
  lowestCapVnd: number | null;
  members: { userId: string; displayName: string; capVnd: number | null }[];
};
const problem = (slug: string) => `https://ai-travel-planner.example/problems/${slug}`;
const missing = "00000000-0000-4000-8000-000000000000";

afterAll(closeStores);

describe.each(stores)("groups ($name)", (entry) => {
  let ctx: ReturnType<typeof appOn>;
  beforeAll(async () => {
    ctx = appOn(await entry.make());
  });
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const create = (token: string, body: object = { name: "Đà Lạt crew", totalVnd: 4_000_000 }) =>
    request(ctx.app).post("/v2/groups").set(as(token)).send(body);
  const inviteOf = async (token: string, groupId: string) => {
    const res = await request(ctx.app).post(`/v2/groups/${groupId}/invites`).set(as(token));
    const { url } = res.body as { url: string };
    return { res, token: url.slice(url.lastIndexOf("/") + 1) };
  };

  it("creates a group: 201, the creator is owner and first member, no email", async () => {
    const owner = await signUp(ctx.app);
    const res = await create(owner.token, { name: "  Đà Lạt crew ", totalVnd: 4_000_000 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: (res.body as Group).id,
      name: "Đà Lạt crew",
      ownerId: owner.id,
      totalVnd: 4_000_000,
      lowestCapVnd: null,
      members: [{ userId: owner.id, displayName: "Đăng", capVnd: null }],
    });
    expect(JSON.stringify(res.body)).not.toContain(owner.email);
  });

  it("rejects bad names and totals with every pointer, and a missing token with 401", async () => {
    const owner = await signUp(ctx.app);
    const res = await create(owner.token, { name: "", totalVnd: 1.5 });
    expect(res.status).toBe(400);
    expect((res.body as Problem).type).toBe(problem("validation"));
    expect((res.body as Problem).errors?.map((e) => e.pointer).sort()).toEqual([
      "/name",
      "/totalVnd",
    ]);
    for (const totalVnd of [-1, 1_000_000_001, "5"]) {
      expect((await create(owner.token, { name: "x", totalVnd })).status).toBe(400);
    }
    expect((await create(owner.token, { name: "x".repeat(81), totalVnd: 0 })).status).toBe(400);
    expect((await create(owner.token, { name: "x".repeat(80), totalVnd: 0 })).status).toBe(201);

    const anon = await request(ctx.app).post("/v2/groups").send({ name: "x", totalVnd: 0 });
    expect(anon.status).toBe(401);
    expect(anon.headers["www-authenticate"]).toBe("Bearer");
  });

  it("lists only the caller's groups, newest first", async () => {
    const user = await signUp(ctx.app);
    const other = await signUp(ctx.app);
    const first = (await create(user.token, { name: "one", totalVnd: 1 })).body as Group;
    const second = (await create(user.token, { name: "two", totalVnd: 2 })).body as Group;
    await create(other.token, { name: "not mine", totalVnd: 3 });

    const res = await request(ctx.app).get("/v2/groups").set(as(user.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ groups: [second, first] });
  });

  it("shows a group to its members and as 404 to everyone else", async () => {
    const owner = await signUp(ctx.app);
    const stranger = await signUp(ctx.app);
    const group = (await create(owner.token)).body as Group;

    const ok = await request(ctx.app).get(`/v2/groups/${group.id}`).set(as(owner.token));
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual(group);

    for (const id of [group.id, missing, "not-a-uuid"]) {
      const res = await request(ctx.app).get(`/v2/groups/${id}`).set(as(stranger.token));
      expect(res.status).toBe(404);
      expect((res.body as Problem).type).toBe(problem("not-found"));
    }
  });

  it("lets the owner PATCH; a member gets 403 not-group-owner; a stranger 404", async () => {
    const owner = await signUp(ctx.app);
    const member = await signUp(ctx.app);
    const stranger = await signUp(ctx.app);
    const group = (await create(owner.token)).body as Group;
    const link = await inviteOf(owner.token, group.id);
    await request(ctx.app).post(`/v2/invites/${link.token}/accept`).set(as(member.token));
    const patch = (token: string, body: object) =>
      request(ctx.app).patch(`/v2/groups/${group.id}`).set(as(token)).send(body);

    const ok = await patch(owner.token, { name: "Renamed", totalVnd: 5_000_000, junk: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ id: group.id, name: "Renamed", totalVnd: 5_000_000 });
    const nameOnly = await patch(owner.token, { name: "Again" });
    expect(nameOnly.body).toMatchObject({ name: "Again", totalVnd: 5_000_000 });

    const denied = await patch(member.token, { name: "Mine now" });
    expect(denied.status).toBe(403);
    expect((denied.body as Problem).type).toBe(problem("not-group-owner"));

    const hidden = await patch(stranger.token, { name: "Mine now" });
    expect(hidden.status).toBe(404);
    expect((hidden.body as Problem).type).toBe(problem("not-found"));

    const after = await request(ctx.app).get(`/v2/groups/${group.id}`).set(as(owner.token));
    expect(after.body).toMatchObject({ name: "Again", totalVnd: 5_000_000 });
  });

  it("answers 400 validation pointer '' for an empty or all-unknown PATCH, and checks fields", async () => {
    const owner = await signUp(ctx.app);
    const group = (await create(owner.token)).body as Group;
    const patch = (body: object) =>
      request(ctx.app).patch(`/v2/groups/${group.id}`).set(as(owner.token)).send(body);

    for (const body of [{}, { nope: true }]) {
      const res = await patch(body);
      expect(res.status).toBe(400);
      expect((res.body as Problem).type).toBe(problem("validation"));
      expect((res.body as Problem).errors?.map((e) => e.pointer)).toEqual([""]);
    }
    const bad = await patch({ totalVnd: -5 });
    expect((bad.body as Problem).errors?.map((e) => e.pointer)).toEqual(["/totalVnd"]);
    const broken = await request(ctx.app)
      .patch(`/v2/groups/${group.id}`)
      .set({ ...as(owner.token), "Content-Type": "application/json" })
      .send("{oops");
    expect((broken.body as Problem).type).toBe(problem("invalid-json"));
  });

  it("makes invite links for members only; the url ends /invites/<token>, valid 7 days", async () => {
    const owner = await signUp(ctx.app);
    const stranger = await signUp(ctx.app);
    const group = (await create(owner.token)).body as Group;

    const { res, token } = await inviteOf(owner.token, group.id);
    expect(res.status).toBe(201);
    const body = res.body as { url: string; expiresAt: string };
    expect(Object.keys(body).sort()).toEqual(["expiresAt", "url"]);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(body.url).toMatch(/^https?:\/\/[^/]+\/invites\/[\w-]{43}$/);
    expect(body.expiresAt).toBe(new Date(start.getTime() + 7 * 86_400_000).toISOString());

    const hidden = await request(ctx.app)
      .post(`/v2/groups/${group.id}/invites`)
      .set(as(stranger.token));
    expect(hidden.status).toBe(404);
    const anon = await request(ctx.app).post(`/v2/groups/${group.id}/invites`);
    expect(anon.status).toBe(401);
  });

  it("accepts an invite: caller joins last, a second accept adds no second row", async () => {
    const owner = await signUp(ctx.app);
    const guest = await signUp(ctx.app);
    const group = (await create(owner.token)).body as Group;
    const { token } = await inviteOf(owner.token, group.id);
    const accept = () => request(ctx.app).post(`/v2/invites/${token}/accept`).set(as(guest.token));

    const first = await accept();
    expect(first.status).toBe(200);
    const joined = first.body as Group;
    expect(joined.members.map((m) => m.userId)).toEqual([owner.id, guest.id]);
    expect(joined.members[1]).toEqual({ userId: guest.id, displayName: "Đăng", capVnd: null });

    const [again, parallel] = await Promise.all([accept(), accept()]);
    expect(again.status).toBe(200);
    expect(parallel.status).toBe(200);
    expect(again.body).toEqual(joined);
    const mine = await request(ctx.app).get("/v2/groups").set(as(guest.token));
    expect((mine.body as { groups: Group[] }).groups[0]?.members).toHaveLength(2);

    // the owner using their own link is also a no-op
    const own = await request(ctx.app).post(`/v2/invites/${token}/accept`).set(as(owner.token));
    expect(own.status).toBe(200);
    expect((own.body as Group).members).toHaveLength(2);
  });

  it("answers 404 for an unknown token and 401 without a session", async () => {
    const user = await signUp(ctx.app);
    const unknown = await request(ctx.app).post("/v2/invites/nope/accept").set(as(user.token));
    expect(unknown.status).toBe(404);
    expect((unknown.body as Problem).type).toBe(problem("not-found"));
    expect((await request(ctx.app).post("/v2/invites/nope/accept")).status).toBe(401);
  });

  it("treats an invite as expired once now is 7 days and 1 ms past its creation", async () => {
    const owner = await signUp(ctx.app);
    const guest = await signUp(ctx.app);
    const group = (await create(owner.token)).body as Group;
    const { token } = await inviteOf(owner.token, group.id);
    const accept = () => request(ctx.app).post(`/v2/invites/${token}/accept`).set(as(guest.token));
    const created = ctx.clock.now;
    try {
      ctx.clock.now = new Date(created.getTime() + 7 * 86_400_000 - 1);
      expect((await accept()).status).toBe(200);
      ctx.clock.now = new Date(created.getTime() + 7 * 86_400_000);
      expect((await accept()).status).toBe(404);
      ctx.clock.now = new Date(created.getTime() + 7 * 86_400_000 + 1);
      const res = await accept();
      expect(res.status).toBe(404);
      expect((res.body as Problem).type).toBe(problem("not-found"));
    } finally {
      ctx.clock.now = created;
    }
  });
});
