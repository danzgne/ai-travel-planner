import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { signUp } from "../auth/fixture.ts";
import { observed, type Observed } from "../obs/fixture.ts";
import { DAY } from "../plans/fixture.ts";
import { closeStores, stores } from "../stores.ts";
import { problem, type Problem } from "../trips/fixture.ts";

afterAll(closeStores);

type Step = { kind: string; name: string; ok: boolean; startMs: number | null };
const stop = (who: string) => ({
  date: DAY,
  place: "p2",
  start: "09:00",
  end: "10:00",
  items: [{ item: "p2-m1", qty: 1, for: [who] }],
});

describe.each(stores)("logs, traces and metrics ($name)", (entry) => {
  let o: Observed;
  beforeEach(async () => {
    o = observed(await entry.make());
  });

  it("finds every line of a run by its id, structured, with no name, email or prompt", async () => {
    const author = await signUp(o.app);
    const { runId, plan, status } = await o.agentPlan(author.token);
    expect(status).toBe(201);
    await o.send(author.token, "post", `/plans/${plan.id}/save`, { revision: 1 });

    const lines = await o.linesOf(runId);
    const events = lines.map((l) => l.event);
    expect(events[0]).toBe("run.started");
    for (const event of ["tool.call", "model.call", "run.proposed", "validator.run", "plan.saved"])
      expect(events).toContain(event);
    for (const line of lines) {
      expect(line).toMatchObject({ service: "api", runId });
      expect(line.level).toMatch(/^(info|warn|error)$/);
      expect(Number.isNaN(Date.parse(line.time))).toBe(false);
    }
    expect(o.printed.length).toBeGreaterThanOrEqual(lines.length);
    for (const line of o.printed) expect(() => JSON.parse(line) as unknown).not.toThrow();
    expect(o.printed.join("\n")).not.toMatch(/Đăng|@example\.com|correct horse|"places":\[/);
  });

  it("never writes an invite token, which is in the URL of the request", async () => {
    const owner = await signUp(o.app);
    const group = await o.send(owner.token, "post", "/groups", { name: "Crew", totalVnd: 1 });
    const { id } = group.body as { id: string };
    const { url } = (await o.send(owner.token, "post", `/groups/${id}/invites`)).body as {
      url: string;
    };
    const token = url.slice(url.lastIndexOf("/") + 1);
    await o.send(owner.token, "post", `/invites/${token}/accept`);
    expect(o.printed.join("\n")).toContain("/v2/invites/:token/accept");
    expect(o.printed.join("\n")).not.toContain(token);
  });

  it("shows a run as steps: each tool call, the model call with its cost, both backend validators", async () => {
    const author = await signUp(o.app);
    const observer = await o.withRole("observer");
    const { runId, plan } = await o.agentPlan(author.token);
    await o.send(author.token, "post", `/plans/${plan.id}/save`, { revision: 1 });
    const res = await o.get(observer.token, `/obs/runs/${runId}/trace`);
    expect(res.status).toBe(200);
    const { steps } = res.body as { steps: Step[] };

    const run = (await o.get(author.token, `/runs/${runId}`)).body as {
      toolCalls: { tool: string }[];
    };
    expect(steps.filter((s) => s.kind === "tool").map((s) => s.name)).toEqual(
      run.toolCalls.map((c) => c.tool),
    );
    expect(steps.filter((s) => s.kind === "tool").every((s) => s.ok && s.startMs !== null)).toBe(
      true,
    );
    expect(steps.find((s) => s.kind === "model")).toMatchObject({
      name: "claude-haiku-5-5",
      ok: true,
      detail: { inputTokens: 1000, outputTokens: 2000, costMicroUsd: 1100 },
    });
    expect(steps.filter((s) => s.kind === "validator").map((s) => s.name)).toEqual([
      "backend validator, confirm",
      "backend validator, save",
    ]);
  });

  it("is closed to members and business accounts, open to observers and admins", async () => {
    const member = await signUp(o.app);
    const business = await o.withRole("business");
    const observer = await o.withRole("observer");
    const admin = await o.withRole("admin");
    const paths = ["/obs/logs", "/obs/runs", "/obs/runs/x/trace", "/obs/metrics", "/obs/sessions"];
    for (const path of [...paths, "/obs/alerts"]) {
      expect((await request(o.app).get(`/v2${path}`)).status).toBe(401);
      for (const { token } of [member, business]) {
        const res = await o.get(token, path);
        expect(res.status).toBe(403);
        expect((res.body as Problem).type).toBe(problem("not-allowed"));
      }
      expect((await o.get(observer.token, path)).status).toBe(200);
      expect((await o.get(admin.token, path)).status).toBe(200);
    }
    // Reading is all an observer can do.
    expect((await o.get(observer.token, "/admin/posts")).status).toBe(403);
  });

  it("computes the dashboard from the lines", async () => {
    const author = await signUp(o.app);
    const observer = await o.withRole("observer");
    await o.agentPlan(author.token);
    const { plan } = await o.agentPlan(author.token);
    await o.send(author.token, "put", `/plans/${plan.id}`, {
      revision: 1,
      stops: [{ ...stop(author.id), start: "18:00", end: "19:00" }],
    });
    await o.send(author.token, "post", `/plans/${plan.id}/save`, { revision: 2 });
    o.replies.malformed = true;
    await o.send(author.token, "post", `/trips/${await o.trip(author.token)}/proposals`);

    const res = await o.get(observer.token, "/obs/metrics?hours=24");
    const body = res.body as {
      plansPerHour: { plans: number }[];
      violationsBlocked: Record<string, number>;
    };
    expect(body).toMatchObject({
      plans: 2,
      failedRuns: 1,
      planSeconds: { p50: 0, p90: 0 },
      repairRounds: 0,
      model: { calls: 3, errors: 1, timeouts: 0, costPerPlanMicroUsd: 1100 },
      spend: { monthMicroUsd: 3300, capMicroUsd: 5_000_000 },
      slo: { good: 2, total: 3, met: false },
    });
    expect(body.plansPerHour).toHaveLength(24);
    expect(body.plansPerHour.reduce((sum, h) => sum + h.plans, 0)).toBe(2);
    expect(body.violationsBlocked.closed).toBe(1);
  });

  it("fires the alert once when runs fail, tells the webhook, and resolves it an hour later", async () => {
    const author = await signUp(o.app);
    const observer = await o.withRole("observer");
    o.replies.fail = true;
    for (let i = 0; i < 2; i++) {
      const tripId = await o.trip(author.token);
      expect((await o.send(author.token, "post", `/trips/${tripId}/proposals`)).status).toBe(503);
    }
    await o.alerts.check();
    expect(o.sent).toHaveLength(1);
    expect(o.sent[0]).toContain("FIRING");
    expect(o.printed.join("\n")).toContain("model down for [email]");

    o.later(3700);
    await o.alerts.check();
    await o.alerts.check();
    expect(o.sent).toHaveLength(2);
    expect(o.sent[1]).toContain("RESOLVED");

    const { alerts } = (await o.get(observer.token, "/obs/alerts")).body as {
      alerts: { event: string; notified: boolean; alertId: string }[];
    };
    expect(alerts.map((a) => [a.event, a.notified])).toEqual([
      ["alert.resolved", true],
      ["alert.fired", true],
    ]);
    expect(alerts[0]?.alertId).toBe(alerts[1]?.alertId);
  });

  it("times a request from its opening to the first save, in both modes", async () => {
    const author = await signUp(o.app);
    const observer = await o.withRole("observer");
    const agent = await o.agentPlan(author.token); // 4 seconds
    o.later(6);
    await o.send(author.token, "post", `/plans/${agent.plan.id}/save`, { revision: 1 });
    o.later(500);
    await o.send(author.token, "post", `/plans/${agent.plan.id}/save`, { revision: 1 });

    const tripId = await o.trip(author.token);
    const made = await o.send(author.token, "post", `/trips/${tripId}/manual-plan`);
    const { id } = made.body as { id: string };
    o.later(40);
    expect((await o.send(author.token, "post", `/plans/${id}/save`, { revision: 1 })).status).toBe(
      422,
    );
    await o.send(author.token, "put", `/plans/${id}`, { revision: 1, stops: [stop(author.id)] });
    o.later(20);
    await o.send(author.token, "post", `/plans/${id}/save`, { revision: 2 });

    const { sessions } = (await o.get(observer.token, "/obs/sessions")).body as {
      sessions: object[];
    };
    expect(sessions).toMatchObject([
      {
        tripId,
        planId: id,
        runId: null,
        mode: "manual",
        seconds: 60,
        edits: 1,
        refusedSaves: 1,
        violationsBlocked: ["empty-day"],
      },
      { tripId: agent.tripId, runId: agent.runId, mode: "agent", seconds: 10, edits: 0 },
    ]);
  });

  it("shows the deployed commit without signing in", async () => {
    const res = await request(o.app).get("/version");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ commit: "abc1234" });
  });
});
