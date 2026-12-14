import request from "supertest";
import { createApp } from "../../src/app.ts";
import type { Dataset } from "../../src/data/dataset.ts";
import type { Agent } from "../../src/shared/types.ts";
import type { Store } from "../../src/store/types.ts";
import { datasetOf, rawPlace } from "../places/fixture.ts";

export const interestWords = [
  "history",
  "food",
  "nature",
  "art",
  "music",
  "shopping",
  "nightlife",
  "temples",
  "markets",
  "coffee",
  "architecture",
  "sport",
];

export const data = datasetOf([
  rawPlace("p1", { interests: interestWords.slice(0, 6) }),
  rawPlace("p2", { interests: interestWords.slice(4) }),
]);

export const start = new Date("2026-12-14T03:00:00Z");

/** An app on `store` whose clock the test can move. */
export function appOn(store: Store, agent?: Agent, dataset: Dataset = data) {
  const clock = { now: start };
  const app = createApp(undefined, { store, data: dataset, agent, now: () => clock.now });
  return { app, clock };
}

let counter = 0;
export const freshEmail = () => `fresh${++counter}@example.com`;

export async function signUp(app: ReturnType<typeof appOn>["app"], email = freshEmail()) {
  const res = await request(app)
    .post("/v2/auth/sign-up")
    .send({ email, password: "correct horse", displayName: "Đăng" });
  const body = res.body as { token: string; user: { id: string } };
  return { email, token: body.token, id: body.user.id, res };
}
