import { expect, it } from "vitest";
import { isUuid } from "../src/ids.ts";

it("accepts only lower-case canonical UUIDs", () => {
  expect(isUuid("0a1b2c3d-0000-4000-8000-00000000000f")).toBe(true);
  expect(isUuid("0A1B2C3D-0000-4000-8000-00000000000F")).toBe(false);
  expect(isUuid("not-a-uuid")).toBe(false);
});
