import { afterAll, describe, expect, it } from "vitest";
import { accessFile, createMarkingAccounts } from "../../src/cli/marking-accounts.ts";
import { verifyPassword } from "../../src/auth/password.ts";
import { closeStores, stores } from "../stores.ts";

afterAll(closeStores);

describe.each(stores)("marking accounts ($name)", (entry) => {
  it("creates one working account per role and lists them for the markers", async () => {
    const store = await entry.make();
    const accounts = await createMarkingAccounts(store);
    expect(accounts.map((a) => a.role)).toEqual([
      "member",
      "member",
      "business",
      "admin",
      "observer",
    ]);
    const text = accessFile("https://site.example", accounts);
    for (const { email, password, role } of accounts) {
      const user = await store.userByEmail(email);
      if (!user) throw new Error(`${email} is missing`);
      expect(await store.roleOf(user.id)).toBe(role);
      expect(await verifyPassword(password, user.passwordHash)).toBe(true);
      expect(text).toContain(`${email} | \`${password}\``);
    }
  });
});
