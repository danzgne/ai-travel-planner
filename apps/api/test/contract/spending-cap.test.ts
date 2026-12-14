import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appOn, signUp } from "../auth/fixture.ts";
import { closeStores, stores } from "../stores.ts";

type Problem = { type: string; errors?: { pointer: string }[] };
type Budget = {
  groupId: string;
  totalVnd: number;
  lowestCapVnd: number | null;
  members: { userId: string; displayName: string; capVnd: number | null }[];
};
const problem = (slug: string) => `https://ai-travel-planner.example/problems/${slug}`;
const missing = "00000000-0000-4000-8000-000000000000";

afterAll(closeStores);

describe.each(stores)("spending cap ($name)", (entry) => {
  let ctx: ReturnType<typeof appOn>;
  beforeAll(async () => {
    ctx = appOn(await entry.make());
  });
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  /** An owner and a guest in one group, plus an outsider. */
  async function setup() {
    const owner = await signUp(ctx.app);
    const guest = await signUp(ctx.app);
    const outsider = await signUp(ctx.app);
    const made = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "Crew", totalVnd: 4_000_000 });
    const groupId = (made.body as { id: string }).id;
    const invite = await request(ctx.app)
      .post(`/v2/groups/${groupId}/invites`)
      .set(as(owner.token));
    const url = (invite.body as { url: string }).url;
    await request(ctx.app)
      .post(`/v2/invites/${url.slice(url.lastIndexOf("/") + 1)}/accept`)
      .set(as(guest.token));
    return { owner, guest, outsider, groupId };
  }
  const put = (groupId: string, userId: string, token?: string) => {
    const req = request(ctx.app).put(`/v2/groups/${groupId}/members/${userId}/spending-cap`);
    return token ? req.set(as(token)) : req;
  };
  const groupOf = async (token: string, groupId: string) =>
    (await request(ctx.app).get(`/v2/groups/${groupId}`).set(as(token))).body as unknown;

  it("sets the caller's own cap and answers the budget in join order", async () => {
    const { owner, guest, groupId } = await setup();
    const res = await put(groupId, guest.id, guest.token).send({ capVnd: 600_000 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      groupId,
      totalVnd: 4_000_000,
      lowestCapVnd: 600_000,
      members: [
        { userId: owner.id, displayName: "Đăng", capVnd: null },
        { userId: guest.id, displayName: "Đăng", capVnd: 600_000 },
      ],
    });
  });

  it("takes the lowest cap, accepts 0 and the bounds, and null removes the cap", async () => {
    const { owner, guest, groupId } = await setup();
    await put(groupId, owner.id, owner.token).send({ capVnd: 900_000 });
    const low = await put(groupId, guest.id, guest.token).send({ capVnd: 0 });
    expect((low.body as Budget).lowestCapVnd).toBe(0);
    const top = await put(groupId, guest.id, guest.token).send({ capVnd: 1_000_000_000 });
    expect((top.body as Budget).lowestCapVnd).toBe(900_000);

    const cleared = await put(groupId, owner.id, owner.token).send({ capVnd: null });
    expect((cleared.body as Budget).members[0]?.capVnd).toBeNull();
    expect((cleared.body as Budget).lowestCapVnd).toBe(1_000_000_000);
    const none = await put(groupId, guest.id, guest.token).send({ capVnd: null });
    expect((none.body as Budget).lowestCapVnd).toBeNull();
  });

  it("is idempotent: the same PUT twice gives the same body and state", async () => {
    const { guest, groupId } = await setup();
    const a = await put(groupId, guest.id, guest.token).send({ capVnd: 600_000 });
    const b = await put(groupId, guest.id, guest.token).send({ capVnd: 600_000 });
    expect(b.status).toBe(200);
    expect(b.body).toEqual(a.body);
  });

  it("shows the cap in the group's own view too", async () => {
    const { guest, groupId } = await setup();
    await put(groupId, guest.id, guest.token).send({ capVnd: 250_000 });
    expect(await groupOf(guest.token, groupId)).toMatchObject({ lowestCapVnd: 250_000 });
  });

  it("checks in order: 401, then 404 group, 404 userId, 403 not-own-cap, then the body", async () => {
    const { owner, guest, outsider, groupId } = await setup();

    const anon = await put(groupId, guest.id).send({ capVnd: 1 });
    expect(anon.status).toBe(401);
    expect(anon.headers["www-authenticate"]).toBe("Bearer");
    // a bad body does not beat a bad token
    expect((await put(groupId, guest.id).send("oops")).status).toBe(401);

    for (const id of [missing, "not-a-uuid"]) {
      const none = await put(id, guest.id, guest.token).send({ capVnd: 1 });
      expect(none.status).toBe(404);
      expect((none.body as Problem).type).toBe(problem("not-found"));
    }
    const hidden = await put(groupId, outsider.id, outsider.token).send({ capVnd: 1 });
    expect(hidden.status).toBe(404);
    // a stranger naming a real member gets 404, never 403
    expect((await put(groupId, guest.id, outsider.token).send({ capVnd: 1 })).status).toBe(404);

    for (const id of [missing, "not-a-uuid"]) {
      const notMember = await put(groupId, id, guest.token).send({ capVnd: 1 });
      expect(notMember.status).toBe(404);
      expect((notMember.body as Problem).type).toBe(problem("not-found"));
    }
    const notOutsider = await put(groupId, outsider.id, guest.token).send({ capVnd: 1 });
    expect(notOutsider.status).toBe(404);

    const other = await put(groupId, guest.id, owner.token).send({ capVnd: 1 });
    expect(other.status).toBe(403);
    expect((other.body as Problem).type).toBe(problem("not-own-cap"));
    // not-own-cap beats a broken body
    expect((await put(groupId, guest.id, owner.token).send("oops")).status).toBe(403);

    expect(await groupOf(owner.token, groupId)).toMatchObject({ lowestCapVnd: null });
  });

  it("answers 400 invalid-json, then validation pointers; failures change nothing", async () => {
    const { guest, groupId } = await setup();
    await put(groupId, guest.id, guest.token).send({ capVnd: 700_000 });

    const broken = await put(groupId, guest.id, guest.token)
      .set("Content-Type", "application/json")
      .send("{oops");
    expect(broken.status).toBe(400);
    expect((broken.body as Problem).type).toBe(problem("invalid-json"));

    for (const body of [
      { capVnd: -1 },
      { capVnd: 1.5 },
      { capVnd: "600000" },
      { capVnd: 1_000_000_001 },
      {},
    ]) {
      const res = await put(groupId, guest.id, guest.token).send(body);
      expect(res.status).toBe(400);
      expect((res.body as Problem).type).toBe(problem("validation"));
      expect((res.body as Problem).errors?.map((e) => e.pointer)).toEqual(["/capVnd"]);
    }
    for (const send of [
      () => put(groupId, guest.id, guest.token).type("text/plain").send("x"),
      () => put(groupId, guest.id, guest.token).send([1]),
      () => put(groupId, guest.id, guest.token).send("5"),
    ]) {
      const res = await send();
      expect(res.status).toBe(400);
      expect((res.body as Problem).type).toBe(problem("validation"));
      expect((res.body as Problem).errors?.map((e) => e.pointer)).toEqual([""]);
    }

    expect(await groupOf(guest.token, groupId)).toMatchObject({ lowestCapVnd: 700_000 });
  });
});
