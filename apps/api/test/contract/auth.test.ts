import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Store } from "../../src/store/types.ts";
import { appOn, freshEmail, signUp, start } from "../auth/fixture.ts";
import { closeStores, stores } from "../stores.ts";

type Problem = { type: string; detail: string; errors?: { pointer: string }[] };
const problem = (slug: string) => `https://ai-travel-planner.example/problems/${slug}`;

afterAll(closeStores);

describe.each(stores)("auth ($name)", (entry) => {
  let ctx: ReturnType<typeof appOn>;
  beforeAll(async () => {
    const store: Store = await entry.make();
    ctx = appOn(store);
  });
  const post = (path: string) => request(ctx.app).post(path);

  it("signs up with 201, a token and no password anywhere", async () => {
    const email = freshEmail();
    const res = await post("/v2/auth/sign-up").send({
      email,
      password: "correct horse",
      displayName: "  Đăng ",
    });

    expect(res.status).toBe(201);
    expect(Object.keys(res.body as object).sort()).toEqual(["token", "user"]);
    const body = res.body as { token: string; user: unknown };
    expect(body.token).toMatch(/^[\w-]{43}$/);
    expect(body.user).toEqual({ id: (body.user as { id: string }).id, email, displayName: "Đăng" });
    expect((body.user as { id: string }).id).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(res.body)).not.toMatch(/password|correct horse|scrypt/i);
  });

  it("stores the normalized email: mixed-case sign-up, then lowercase sign-in", async () => {
    const up = await post("/v2/auth/sign-up").send({
      email: "  User9@Example.COM ",
      password: "correct horse",
      displayName: "Nine",
    });
    expect(up.status).toBe(201);
    const { user } = up.body as { user: { id: string; email: string } };
    expect(user.email).toBe("user9@example.com");

    const inn = await post("/v2/auth/sign-in").send({
      email: "user9@example.com",
      password: "correct horse",
    });
    expect(inn.status).toBe(200);
    expect((inn.body as { user: { id: string } }).user.id).toBe(user.id);
  });

  it("answers 401 bad-credentials, not 400, for a very long wrong password", async () => {
    const { email } = await signUp(ctx.app);
    const res = await post("/v2/auth/sign-in").send({ email, password: "x".repeat(200) });

    expect(res.status).toBe(401);
    expect((res.body as Problem).type).toBe(problem("bad-credentials"));
  });

  it("answers 409 email-taken for the same email in another case or with spaces", async () => {
    const { email } = await signUp(ctx.app);
    const res = await post("/v2/auth/sign-up").send({
      email: `  ${email.toUpperCase()} `,
      password: "another one",
      displayName: "Other",
    });

    expect(res.status).toBe(409);
    expect((res.body as Problem).type).toBe(problem("email-taken"));
    expect(res.type).toBe("application/problem+json");
    expect((res.body as Problem).detail).not.toContain(email);
  });

  it("signs in with a differently-cased email", async () => {
    const { email, id } = await signUp(ctx.app);
    const res = await post("/v2/auth/sign-in").send({
      email: ` ${email.toUpperCase()}`,
      password: "correct horse",
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ user: { id, email, displayName: "Đăng" } });
    expect((res.body as { token: string }).token).toMatch(/^[\w-]{43}$/);
  });

  it("gives wrong password and unknown email the same 401 bad-credentials", async () => {
    const { email } = await signUp(ctx.app);
    const wrong = await post("/v2/auth/sign-in").send({ email, password: "not the password" });
    const unknown = await post("/v2/auth/sign-in").send({
      email: freshEmail(),
      password: "correct horse",
    });

    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect((res.body as Problem).type).toBe(problem("bad-credentials"));
    }
    expect((wrong.body as Problem).detail).toBe((unknown.body as Problem).detail);
  });

  it("lists every invalid sign-up field together", async () => {
    const res = await post("/v2/auth/sign-up").send({ email: "nope", password: "short" });

    expect(res.status).toBe(400);
    const body = res.body as Problem;
    expect(body.type).toBe(problem("validation"));
    expect(body.errors?.map((e) => e.pointer).sort()).toEqual([
      "/displayName",
      "/email",
      "/password",
    ]);
  });

  it("rejects out-of-range fields", async () => {
    const res = await post("/v2/auth/sign-up").send({
      email: `${"a".repeat(250)}@example.com`,
      password: "p".repeat(129),
      displayName: "n".repeat(51),
    });

    expect((res.body as Problem).errors?.map((e) => e.pointer).sort()).toEqual([
      "/displayName",
      "/email",
      "/password",
    ]);
  });

  it("treats a blank display name as invalid", async () => {
    const res = await post("/v2/auth/sign-up").send({
      email: freshEmail(),
      password: "correct horse",
      displayName: "   ",
    });

    expect(res.status).toBe(400);
    expect((res.body as Problem).errors?.map((e) => e.pointer)).toEqual(["/displayName"]);
  });

  it("answers 400 invalid-json for a broken body", async () => {
    const res = await post("/v2/auth/sign-up")
      .set("Content-Type", "application/json")
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect((res.body as Problem).type).toBe(problem("invalid-json"));
  });

  it("points at the root for a body that is not an object", async () => {
    for (const path of ["/v2/auth/sign-up", "/v2/auth/sign-in"]) {
      const res = await post(path).set("Content-Type", "application/json").send("[1]");
      expect(res.status).toBe(400);
      expect((res.body as Problem).errors?.map((e) => e.pointer)).toEqual([""]);
    }
  });

  it("validates sign-in fields", async () => {
    const res = await post("/v2/auth/sign-in").send({ email: 5 });

    expect(res.status).toBe(400);
    expect((res.body as Problem).errors?.map((e) => e.pointer).sort()).toEqual([
      "/email",
      "/password",
    ]);
  });

  it("signs out with 204 and the token stops working, other sessions stay", async () => {
    const { email, token } = await signUp(ctx.app);
    const second = await post("/v2/auth/sign-in").send({ email, password: "correct horse" });
    const other = (second.body as { token: string }).token;

    const out = await post("/v2/auth/sign-out").set("Authorization", `Bearer ${token}`);
    expect(out.status).toBe(204);
    expect(out.text).toBe("");

    const after = await request(ctx.app)
      .get("/v2/me/profile")
      .set("Authorization", `Bearer ${token}`);
    expect(after.status).toBe(401);
    expect((after.body as Problem).type).toBe(problem("unauthenticated"));
    const still = await request(ctx.app)
      .get("/v2/me/profile")
      .set("Authorization", `Bearer ${other}`);
    expect(still.status).toBe(200);
  });

  it("answers 401 with WWW-Authenticate for a missing or unknown token", async () => {
    for (const auth of [undefined, "Bearer nonsense", "Basic abc"]) {
      const req = post("/v2/auth/sign-out");
      const res = await (auth ? req.set("Authorization", auth) : req);
      expect(res.status).toBe(401);
      expect(res.headers["www-authenticate"]).toBe("Bearer");
    }
  });

  it("rejects a session past its 30 days", async () => {
    const { token } = await signUp(ctx.app);
    const get = () =>
      request(ctx.app).get("/v2/me/profile").set("Authorization", `Bearer ${token}`);
    try {
      ctx.clock.now = new Date(start.getTime() + 29 * 86_400_000);
      expect((await get()).status).toBe(200);
      ctx.clock.now = new Date(start.getTime() + 31 * 86_400_000);
      expect((await get()).status).toBe(401);
    } finally {
      ctx.clock.now = start;
    }
  });
});
