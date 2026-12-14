import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appOn, interestWords, signUp } from "../auth/fixture.ts";
import { closeStores, stores } from "../stores.ts";

type Problem = { type: string; errors?: { pointer: string }[] };

afterAll(closeStores);

describe.each(stores)("profile ($name)", (entry) => {
  let app: ReturnType<typeof appOn>["app"];
  beforeAll(async () => {
    app = appOn(await entry.make()).app;
  });
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  it("reads the profile of a new account", async () => {
    const { email, id, token } = await signUp(app);
    const res = await request(app).get("/v2/me/profile").set(auth(token));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: id, email, displayName: "Đăng", interests: [] });
  });

  it("requires a token", async () => {
    for (const method of ["get", "put"] as const) {
      const res = await request(app)[method]("/v2/me/profile");
      expect(res.status).toBe(401);
      expect(res.headers["www-authenticate"]).toBe("Bearer");
    }
  });

  it("replaces the display name and interests, and reads them back", async () => {
    const { email, id, token } = await signUp(app);
    const first = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: " Thắng ", interests: ["food", "history"] });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      userId: id,
      email,
      displayName: "Thắng",
      interests: ["food", "history"],
    });

    const second = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: "Thắng", interests: ["art"] });
    expect((second.body as { interests: string[] }).interests).toEqual(["art"]);
    const read = await request(app).get("/v2/me/profile").set(auth(token));
    expect(read.body).toEqual(second.body);

    const cleared = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: "Thắng", interests: [] });
    expect((cleared.body as { interests: string[] }).interests).toEqual([]);
  });

  it("does not touch another user's profile", async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    await request(app)
      .put("/v2/me/profile")
      .set(auth(a.token))
      .send({ displayName: "A only", interests: ["food"] });

    const res = await request(app).get("/v2/me/profile").set(auth(b.token));
    expect(res.body).toMatchObject({ userId: b.id, displayName: "Đăng", interests: [] });
  });

  it("points at the unknown interest", async () => {
    const { token } = await signUp(app);
    const res = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: "X", interests: ["food", "skydiving"] });

    expect(res.status).toBe(400);
    expect((res.body as Problem).errors?.map((e) => e.pointer)).toEqual(["/interests/1"]);
  });

  it("rejects 11 interests and duplicates", async () => {
    const { token } = await signUp(app);
    const eleven = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: "X", interests: interestWords.slice(0, 11) });
    expect(eleven.status).toBe(400);
    expect((eleven.body as Problem).errors?.map((e) => e.pointer)).toEqual(["/interests"]);

    const ten = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: "X", interests: interestWords.slice(0, 10) });
    expect(ten.status).toBe(200);

    const dup = await request(app)
      .put("/v2/me/profile")
      .set(auth(token))
      .send({ displayName: "X", interests: ["food", "food"] });
    expect(dup.status).toBe(400);
    expect((dup.body as Problem).errors?.map((e) => e.pointer)).toEqual(["/interests/1"]);
  });

  it("requires both fields", async () => {
    const { token } = await signUp(app);
    const res = await request(app).put("/v2/me/profile").set(auth(token)).send({});

    expect(res.status).toBe(400);
    expect((res.body as Problem).errors?.map((e) => e.pointer).sort()).toEqual([
      "/displayName",
      "/interests",
    ]);
  });
});
