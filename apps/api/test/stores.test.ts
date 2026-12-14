import { expect, it } from "vitest";
import { stores } from "./stores.ts";

it("never skips the Postgres suite in CI", () => {
  if (process.env.CI) expect(process.env.TEST_DATABASE_URL).toBeTruthy();
  expect(stores.map((s) => s.name)).toEqual(
    process.env.TEST_DATABASE_URL ? ["memory", "postgres"] : ["memory"],
  );
});
