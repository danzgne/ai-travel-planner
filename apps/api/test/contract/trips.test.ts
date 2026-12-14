import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appOn, signUp } from "../auth/fixture.ts";
import { fakeAgent } from "../fakes/agent.ts";
import { closeStores, stores } from "../stores.ts";
import {
  as,
  individual,
  missing,
  newTrip,
  postTrip,
  problem,
  type Problem,
} from "../trips/fixture.ts";

afterAll(closeStores);

describe.each(stores)("trips ($name)", (entry) => {
  let ctx: ReturnType<typeof appOn>;
  beforeAll(async () => {
    ctx = appOn(await entry.make(), fakeAgent().agent);
  });
  const pointers = (body: unknown) => ((body as Problem).errors ?? []).map((e) => e.pointer).sort();

  it("creates an individual trip: 201, asOf is today in Ho Chi Minh City", async () => {
    const author = await signUp(ctx.app);
    const res = await postTrip(ctx.app, author.token);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: (res.body as { id: string }).id,
      authorId: author.id,
      groupId: null,
      asOf: "2026-12-14",
      dates: ["2026-12-14", "2026-12-15"],
      hours: { from: "08:00", to: "20:00" },
      startingPoint: "p1",
      amountVnd: 1_500_000,
    });
  });

  it("asOf follows the Vietnam day, not the UTC day", async () => {
    const author = await signUp(ctx.app);
    const before = ctx.clock.now;
    ctx.clock.now = new Date("2026-12-14T18:00:00Z"); // 01:00 on the 15th in Ho Chi Minh City
    try {
      const res = await postTrip(ctx.app, author.token, { ...individual, dates: ["2026-12-15"] });
      expect(res.status).toBe(201);
      expect((res.body as { asOf: string }).asOf).toBe("2026-12-15");
      expect(
        (await postTrip(ctx.app, author.token, { ...individual, dates: ["2026-12-14"] })).status,
      ).toBe(400);
    } finally {
      ctx.clock.now = before;
    }
  });

  it("creates a group trip with no amount, for a member", async () => {
    const owner = await signUp(ctx.app);
    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "g", totalVnd: 3_000_000 });
    const groupId = (g.body as { id: string }).id;

    const res = await postTrip(ctx.app, owner.token, {
      ...individual,
      groupId,
      amountVnd: undefined,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ groupId, amountVnd: null });
    const withNull = await postTrip(ctx.app, owner.token, {
      ...individual,
      groupId,
      amountVnd: null,
    });
    expect(withNull.status).toBe(201);
  });

  it("points at every broken field", async () => {
    const author = await signUp(ctx.app);
    const bad = await postTrip(ctx.app, author.token, {
      groupId: null,
      dates: ["2026-12-14", "2026-02-30", "2026-12-14"],
      hours: { from: "20:00", to: "08:00" },
      startingPoint: "nowhere",
      amountVnd: 1.5,
    });
    expect(bad.status).toBe(400);
    expect((bad.body as Problem).type).toBe(problem("validation"));
    expect(pointers(bad.body)).toEqual([
      "/amountVnd",
      "/dates/1",
      "/dates/2",
      "/hours",
      "/startingPoint",
    ]);
  });

  it("checks dates: past, empty, more than 7", async () => {
    const author = await signUp(ctx.app);
    const past = await postTrip(ctx.app, author.token, { ...individual, dates: ["2026-12-13"] });
    expect(pointers(past.body)).toEqual(["/dates/0"]);
    const none = await postTrip(ctx.app, author.token, { ...individual, dates: [] });
    expect(pointers(none.body)).toEqual(["/dates"]);
    const eight = Array.from({ length: 8 }, (_, i) => `2026-12-${String(14 + i).padStart(2, "0")}`);
    expect(
      pointers((await postTrip(ctx.app, author.token, { ...individual, dates: eight })).body),
    ).toEqual(["/dates"]);
    const seven = eight.slice(0, 7);
    expect((await postTrip(ctx.app, author.token, { ...individual, dates: seven })).status).toBe(
      201,
    );
  });

  it("checks hours: format and order, 24:00 allowed", async () => {
    const author = await signUp(ctx.app);
    const send = (hours: object) => postTrip(ctx.app, author.token, { ...individual, hours });
    expect(pointers((await send({ from: "8am", to: "20:00" })).body)).toEqual(["/hours/from"]);
    expect(pointers((await send({ from: "10:00", to: "10:00" })).body)).toEqual(["/hours"]);
    expect(pointers((await send({ from: "08:00" })).body)).toEqual(["/hours/to"]);
    expect((await send({ from: "00:00", to: "24:00" })).status).toBe(201);
  });

  it("an individual trip needs amountVnd in range; a group trip refuses a number", async () => {
    const author = await signUp(ctx.app);
    const send = (amountVnd: unknown) =>
      postTrip(ctx.app, author.token, { ...individual, amountVnd });
    for (const amountVnd of [undefined, null, -1, 1_000_000_001, "5"]) {
      expect(pointers((await send(amountVnd)).body)).toEqual(["/amountVnd"]);
    }
    expect((await send(0)).status).toBe(201);
    expect((await send(1_000_000_000)).status).toBe(201);

    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(author.token))
      .send({ name: "g", totalVnd: 1 });
    const groupId = (g.body as { id: string }).id;
    const res = await postTrip(ctx.app, author.token, { ...individual, groupId, amountVnd: 5 });
    expect(pointers(res.body)).toEqual(["/amountVnd"]);
  });

  it("answers 404 for a group the caller is not in, or that does not exist, or a bad id", async () => {
    const owner = await signUp(ctx.app);
    const stranger = await signUp(ctx.app);
    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "g", totalVnd: 1 });
    const groupId = (g.body as { id: string }).id;

    for (const id of [groupId, missing, "nope", groupId.toUpperCase()]) {
      const res = await postTrip(ctx.app, stranger.token, {
        ...individual,
        groupId: id,
        amountVnd: null,
      });
      expect(res.status).toBe(404);
      expect((res.body as Problem).type).toBe(problem("not-found"));
    }
  });

  it("needs a token and a JSON object", async () => {
    const anon = await request(ctx.app).post("/v2/trips").send(individual);
    expect(anon.status).toBe(401);
    const author = await signUp(ctx.app);
    const raw = await request(ctx.app)
      .post("/v2/trips")
      .set(as(author.token))
      .set("Content-Type", "application/json")
      .send("{");
    expect((raw.body as Problem).type).toBe(problem("invalid-json"));
  });

  it("GET trip: the author sees it; a group member not before a save; a stranger never", async () => {
    const owner = await signUp(ctx.app);
    const member = await signUp(ctx.app);
    const stranger = await signUp(ctx.app);
    const g = await request(ctx.app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "g", totalVnd: 1 });
    const groupId = (g.body as { id: string }).id;
    const invite = await request(ctx.app)
      .post(`/v2/groups/${groupId}/invites`)
      .set(as(owner.token));
    const url = (invite.body as { url: string }).url;
    await request(ctx.app)
      .post(`/v2/invites/${url.slice(url.lastIndexOf("/") + 1)}/accept`)
      .set(as(member.token));
    const id = await newTrip(ctx.app, owner.token, { ...individual, groupId, amountVnd: null });

    const get = (token: string, tripId = id) =>
      request(ctx.app).get(`/v2/trips/${tripId}`).set(as(token));
    expect((await get(owner.token)).status).toBe(200);
    expect((await get(owner.token)).body).toMatchObject({ id, groupId, authorId: owner.id });
    expect((await get(member.token)).status).toBe(404);
    expect((await get(stranger.token)).status).toBe(404);
    expect((await get(owner.token, missing)).status).toBe(404);
    expect((await get(owner.token, id.toUpperCase())).status).toBe(404);
    expect((await request(ctx.app).get(`/v2/trips/${id}`)).status).toBe(401);
  });
});
