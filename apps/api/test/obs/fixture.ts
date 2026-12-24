import request from "supertest";
import { createAgent } from "../../src/agent/agent.ts";
import type { ModelClient } from "../../src/agent/model.ts";
import { createApp } from "../../src/app.ts";
import { createAlertWatcher } from "../../src/obs/alerts.ts";
import { createLogger } from "../../src/obs/logger.ts";
import { createMatcher } from "../../src/social/matcher.ts";
import type { Role, Store } from "../../src/store/types.ts";
import { signUp, start } from "../auth/fixture.ts";
import { DAY, planData } from "../plans/fixture.ts";
import { as } from "../trips/fixture.ts";

export type Line = Record<string, unknown> & { event: string; time: string; level: string };

/** The whole app on a real agent with a scripted model, a clock the test moves and a fake webhook. */
export function observed(store: Store) {
  const clock = { now: start };
  const now = () => clock.now;
  const printed: string[] = [];
  const sent: string[] = [];
  const replies = { fail: false, malformed: false };
  const model: ModelClient = {
    name: "claude-haiku-5-5",
    complete({ prompt }) {
      if (replies.fail) return Promise.reject(new Error("model down for ana@example.com"));
      const { places = [] } = JSON.parse(prompt) as { places?: { id: string }[] };
      const text = JSON.stringify({
        places: places.map(({ id }) => ({ place: id, score: 7, reason: "Hợp.", slot: "morning" })),
      });
      return Promise.resolve({
        text: replies.malformed ? "{oops" : text,
        usage: { inputTokens: 1000, outputTokens: 2000 },
      });
    },
  };
  const logger = createLogger({ store, now, write: (line) => printed.push(line) });
  const alerts = createAlertWatcher({
    store,
    logger,
    now,
    notify: (message) => {
      sent.push(message);
      return Promise.resolve();
    },
  });
  const app = createApp({
    store,
    data: planData,
    now,
    logger,
    alerts,
    agent: createAgent({ data: planData, model, now: () => clock.now.getTime() }),
    matcher: createMatcher(model),
    commit: "abc1234",
  });

  const later = (seconds: number) => {
    clock.now = new Date(clock.now.getTime() + seconds * 1000);
  };
  const get = (token: string, path: string) => request(app).get(`/v2${path}`).set(as(token));
  const send = (token: string, method: "post" | "put" | "delete", path: string, body?: object) => {
    const req = request(app)[method](`/v2${path}`).set(as(token));
    return body ? req.send(body) : req;
  };
  const withRole = async (role: Role) => {
    const user = await signUp(app);
    await store.setRole(user.email, role);
    return user;
  };
  const trip = async (token: string) => {
    const body = {
      groupId: null,
      dates: [DAY],
      hours: { from: "08:00", to: "17:00" },
      startingPoint: "p1",
      amountVnd: 500_000,
    };
    return ((await send(token, "post", "/trips", body)).body as { id: string }).id;
  };
  /** From the request to a draft made by the agent. */
  const agentPlan = async (token: string) => {
    const tripId = await trip(token);
    const proposed = await send(token, "post", `/trips/${tripId}/proposals`);
    const proposal = proposed.body as { id: string; runId: string };
    later(4);
    const confirmed = await send(token, "post", `/proposals/${proposal.id}/confirm`, {
      pinned: [],
      removed: [],
    });
    const plan = confirmed.body as { id: string; revision: number; stops: object[] };
    return { tripId, runId: proposal.runId, plan, status: confirmed.status };
  };
  const linesOf = async (id: string) => {
    await logger.flush();
    const lines = await store.logs({ id, limit: 1000 });
    return lines.map(({ ids, data, ...line }): Line => ({ ...line, ...ids, ...data }));
  };

  return {
    ...{ app, store, clock, later, get, send, withRole, trip, agentPlan, linesOf },
    ...{ printed, sent, replies, alerts, logger },
  };
}
export type Observed = ReturnType<typeof observed>;
