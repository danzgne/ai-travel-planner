import request, { type Response } from "supertest";
import { expect } from "vitest";
import { emptyRun } from "../../src/agent/runner.ts";
import { createDataset, type Dataset } from "../../src/data/dataset.ts";
import type { Stop } from "../../src/shared/types.ts";
import type { Store } from "../../src/store/types.ts";
import { appOn, signUp } from "../auth/fixture.ts";
import { rawItem, rawPlace, week } from "../places/fixture.ts";
import { as, individual } from "../trips/fixture.ts";

const allWeek = week(
  Object.fromEntries(
    ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, [["08:00", "17:00"]]]),
  ),
);

/** p1, p2, p3 open 08:00-17:00 every day; p1 to p2 takes 30 minutes. p1-m1 costs 50000, p2-m1 30000. */
export const planData = createDataset({
  places: ["p1", "p2", "p3"].map((id) => rawPlace(id, { opening_hours: allWeek })),
  menuItems: [
    rawItem("p1-m1", "p1", 50000),
    rawItem("p2-m1", "p2", 30000),
    rawItem("p3-m1", "p3", 0),
  ],
  travelTimes: {
    place_ids: ["p1", "p2", "p3"],
    minutes: [
      [0, 30, 5],
      [30, 0, 5],
      [5, 5, 0],
    ],
  },
  weather: { days: {} },
});

/** The fixture clock is 2026-12-14, a Monday. */
export const DAY = "2026-12-14";
export const oneDay = { ...individual, dates: [DAY] };

export const stopAt = (who: string[], fields: Partial<Stop> = {}): Stop => ({
  date: DAY,
  place: "p1",
  start: "09:00",
  end: "10:00",
  items: [{ item: "p1-m1", qty: 1, for: who }],
  ...fields,
});

const url = "https://ai-travel-planner.example/problems/";
/** Slug to title: post-plans-save.md section 8 and README.md section 6 (problems.ts). */
const titles: Record<string, string> = {
  "invalid-json": "Malformed JSON",
  validation: "Invalid request",
  unauthenticated: "Authentication required",
  "not-plan-author": "Not the plan's author",
  "not-found": "Not found",
  "save-in-progress": "Save in progress",
  "revision-conflict": "Plan has changed",
  "plan-invalid": "Plan breaks the rules",
  internal: "Internal error",
  "validator-unavailable": "Cannot validate now",
};
export function expectProblem(res: Response, slug: string, status: number) {
  expect(res.status).toBe(status);
  expect(res.get("Content-Type")).toMatch(/^application\/problem\+json\b/);
  const body = res.body as { type: string; title: string; status: number; detail: string };
  expect(body.type).toBe(`${url}${slug}`);
  expect(body.title).toBe(titles[slug]);
  expect(body.status).toBe(status);
  expect(body.detail).not.toMatch(/secret|\n|\/tmp|at .*\.ts/i);
  return res.body as Record<string, unknown> & { detail: string };
}

export function world(store: Store, dataset: Dataset = planData) {
  const ctx = appOn(store, undefined, dataset);
  const { app } = ctx;
  const get = (token: string | null, path: string) => {
    const req = request(app).get(path);
    return token === null ? req : req.set(as(token));
  };
  const put = (token: string | null, path: string, body: unknown) => {
    const req = request(app).put(path);
    return (token === null ? req : req.set(as(token))).send(body as object);
  };
  const save = (token: string | null, id: string, body: unknown = {}) => {
    const req = request(app).post(`/v2/plans/${id}/save`);
    return (token === null ? req : req.set(as(token))).send(body as object);
  };

  const planFor = async (tripId: string, authorId: string, stops: Stop[]) => {
    const run = await store.createRun(tripId, emptyRun());
    return store.createPlan({ tripId, authorId, stops, warning: null, runId: run.id });
  };

  /** An author with a one-day individual trip and a draft plan of one valid stop. */
  async function solo(stops?: (authorId: string) => Stop[]) {
    const author = await signUp(app);
    const res = await request(app).post("/v2/trips").set(as(author.token)).send(oneDay);
    const tripId = (res.body as { id: string }).id;
    const plan = await planFor(tripId, author.id, stops ? stops(author.id) : [stopAt([author.id])]);
    return { author, tripId, plan, planId: plan.id };
  }

  /** A group trip of an owner (the author) and a member, with a draft plan taking both for p1-m1. */
  async function crew(totalVnd = 1_000_000) {
    const owner = await signUp(app);
    const member = await signUp(app);
    const stranger = await signUp(app);
    const g = await request(app)
      .post("/v2/groups")
      .set(as(owner.token))
      .send({ name: "Crew", totalVnd });
    const groupId = (g.body as { id: string }).id;
    await store.addMember(groupId, member.id);
    const t = await request(app)
      .post("/v2/trips")
      .set(as(owner.token))
      .send({ ...oneDay, groupId, amountVnd: null });
    const tripId = (t.body as { id: string }).id;
    const plan = await planFor(tripId, owner.id, [stopAt([owner.id, member.id])]);
    return { owner, member, stranger, groupId, tripId, plan, planId: plan.id };
  }

  return { ...ctx, store, get, put, save, solo, crew, planFor };
}
export type World = ReturnType<typeof world>;
