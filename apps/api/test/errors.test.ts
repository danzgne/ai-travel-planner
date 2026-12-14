import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import type { Store } from "../src/store/types.ts";
import { appOn } from "./auth/fixture.ts";
import { createMemoryStore } from "../src/store/memory.ts";

const webRoot = fileURLToPath(new URL("./fixtures/web", import.meta.url));

afterEach(() => vi.restoreAllMocks());

describe("unhandled errors", () => {
  it("logs a store failure once and answers 500 internal without a stack", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = {
      ...createMemoryStore(),
      userByEmail: () => Promise.reject(new Error("db down")),
    } as Store;

    const res = await request(appOn(store).app)
      .post("/v2/auth/sign-in")
      .send({ email: "a@example.com", password: "correct horse" });

    expect(res.status).toBe(500);
    expect(res.type).toBe("application/problem+json");
    expect((res.body as { type: string }).type).toMatch(/\/problems\/internal$/);
    expect(res.text).not.toMatch(/db down|\bat \S+ \(|\.ts:\d+/);
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]?.[1])).toContain("db down");
    expect(JSON.stringify(log.mock.calls)).not.toContain("correct horse");
  });

  it("answers a malformed URI outside /v2 with plain text and no stack or path", async () => {
    const res = await request(createApp({ webRoot })).get("/%E0");

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.type).toBe("text/plain");
    expect(res.text).not.toMatch(/\bat \S|[A-Za-z]:\\|\/src\/|node_modules|URIError/);
  });
});
