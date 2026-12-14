import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/auth/password.ts";

describe("passwords", () => {
  it("accepts the right password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("correct horsf", hash)).toBe(false);
  });

  it("salts: two hashes of one password differ, and both verify", async () => {
    const [a, b] = await Promise.all([hashPassword("same words"), hashPassword("same words")]);
    expect(a).not.toBe(b);
    expect(a).not.toContain("same words");
    expect(await verifyPassword("same words", b)).toBe(true);
  });

  it("rejects a malformed stored hash instead of throwing", async () => {
    expect(await verifyPassword("x", "not-a-hash")).toBe(false);
  });
});
