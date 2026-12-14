import request from "supertest";
import type { appOn } from "../auth/fixture.ts";

export type Problem = {
  type: string;
  detail: string;
  places?: string[];
  errors?: { pointer: string }[];
};
export const problem = (slug: string) => `https://ai-travel-planner.example/problems/${slug}`;
export const as = (token: string) => ({ Authorization: `Bearer ${token}` });
export const missing = "00000000-0000-4000-8000-000000000000";

/** The fixture clock is 2026-12-14 10:00 in Ho Chi Minh City, so asOf is 2026-12-14. */
export const individual = {
  groupId: null,
  dates: ["2026-12-14", "2026-12-15"],
  hours: { from: "08:00", to: "20:00" },
  startingPoint: "p1",
  amountVnd: 1_500_000,
};

type App = ReturnType<typeof appOn>["app"];

export const postTrip = (app: App, token: string, body: object = individual) =>
  request(app).post("/v2/trips").set(as(token)).send(body);

export async function newTrip(app: App, token: string, body: object = individual) {
  const res = await postTrip(app, token, body);
  return (res.body as { id: string }).id;
}
