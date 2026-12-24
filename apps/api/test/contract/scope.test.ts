import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signUp } from "../auth/fixture.ts";
import { observed, type Observed } from "../obs/fixture.ts";
import { DAY } from "../plans/fixture.ts";
import { closeStores, stores } from "../stores.ts";
import { missing, problem, type Problem } from "../trips/fixture.ts";

afterAll(closeStores);

const slugOf = (res: { body: unknown }) => (res.body as Problem).type;

describe.each(stores)("the rest of the scope ($name)", (entry) => {
  let o: Observed;
  beforeAll(async () => {
    o = observed(await entry.make());
  });

  describe("problem reports", () => {
    const report = { date: DAY, place: "p2", kind: "closed", note: "Cửa khóa." };

    it("links a reported stop to the log of its run", async () => {
      const author = await signUp(o.app);
      const admin = await o.withRole("admin");
      const stranger = await signUp(o.app);
      const { runId, plan } = await o.agentPlan(author.token);
      const place = (plan.stops[0] as { place: string }).place;
      const made = await o.send(author.token, "post", `/plans/${plan.id}/reports`, {
        ...report,
        place,
      });
      expect(made.status).toBe(201);
      expect(made.body).toMatchObject({ planId: plan.id, runId, placeId: place, kind: "closed" });

      const { id } = made.body as { id: string };
      const idsIn = async (token: string) =>
        ((await o.get(token, "/reports")).body as { reports: { id: string }[] }).reports.map(
          (r) => r.id,
        );
      expect(await idsIn(author.token)).toEqual([id]);
      expect(await idsIn(admin.token)).toContain(id);
      expect(await idsIn(stranger.token)).toEqual([]);

      const run = (await o.get(author.token, `/runs/${runId}`)).body as { reports: object[] };
      expect(run.reports).toMatchObject([{ id, kind: "closed", date: DAY }]);
      expect((await o.linesOf(runId)).map((l) => l.event)).toContain("stop.reported");
      expect(o.printed.join("\n")).not.toContain("Cửa khóa");
      expect((await o.get(admin.token, `/runs/${runId}`)).status).toBe(200);
      expect((await o.get(stranger.token, `/runs/${runId}`)).status).toBe(404);
    });

    it("refuses a stop that is not in the plan, an unknown kind, and a plan of someone else", async () => {
      const author = await signUp(o.app);
      const stranger = await signUp(o.app);
      const { plan } = await o.agentPlan(author.token);
      const path = `/plans/${plan.id}/reports`;
      const place = (plan.stops[0] as { place: string }).place;
      const send = (token: string, body: object) => o.send(token, "post", path, body);
      expect((await send(author.token, { ...report, place: "p99" })).status).toBe(400);
      expect((await send(author.token, { ...report, place, kind: "ugly" })).status).toBe(400);
      expect((await send(stranger.token, { ...report, place })).status).toBe(404);
    });
  });

  describe("your places", () => {
    it("keeps a want-to-go list", async () => {
      const { token } = await signUp(o.app);
      for (const id of ["p1", "p2", "p2"]) {
        o.later(1);
        expect((await o.send(token, "put", `/me/want-to-go/${id}`)).status).toBe(204);
      }
      expect((await o.send(token, "put", "/me/want-to-go/p99")).status).toBe(404);
      expect((await o.get(token, "/me/places")).body).toEqual({
        wantToGo: ["p2", "p1"],
        visits: [],
      });
      await o.send(token, "delete", "/me/want-to-go/p1");
      expect((await o.get(token, "/me/places")).body).toMatchObject({ wantToGo: ["p2"] });
    });

    it("refuses a review without a check-in and takes it after one", async () => {
      const { token } = await signUp(o.app);
      const review = { stars: 4, text: "Đẹp." };
      const refused = await o.send(token, "put", "/places/p3/review", review);
      expect(refused.status).toBe(403);
      expect(slugOf(refused)).toBe(problem("check-in-required"));

      await o.send(token, "post", "/places/p1/check-ins"); // another place does not count
      expect((await o.send(token, "put", "/places/p3/review", review)).status).toBe(403);

      expect((await o.send(token, "post", "/places/p3/check-ins")).status).toBe(201);
      expect((await o.send(token, "put", "/places/p3/review", review)).status).toBe(200);
      await o.send(token, "put", "/places/p3/review", { stars: 2, text: "" });
      expect((await o.get(token, "/places/p3/reviews")).body).toMatchObject({
        count: 1,
        average: 2,
        reviews: [{ displayName: "Đăng", stars: 2 }],
      });
      expect(
        ((await o.get(token, "/me/places")).body as { visits: { placeId: string }[] }).visits
          .map((v) => v.placeId)
          .toSorted(),
      ).toEqual(["p1", "p3"]);
    });

    it.each([0, 6, 2.5, "5"])("refuses %s stars", async (stars) => {
      const { token } = await signUp(o.app);
      await o.send(token, "post", "/places/p3/check-ins");
      expect((await o.send(token, "put", "/places/p3/review", { stars })).status).toBe(400);
    });
  });

  describe("posts", () => {
    const listed = async (token: string) =>
      ((await o.get(token, "/posts")).body as { posts: { id: string }[] }).posts.map((p) => p.id);

    it("shows a moment at once, with likes and comments", async () => {
      const author = await signUp(o.app);
      const reader = await signUp(o.app);
      const made = await o.send(author.token, "post", "/posts", {
        kind: "moment",
        text: "Sáng nay ở bảo tàng.",
        placeId: "p1",
      });
      expect(made.status).toBe(201);
      const { id } = made.body as { id: string };
      expect(await listed(reader.token)).toContain(id);

      await o.send(reader.token, "put", `/posts/${id}/like`);
      const twice = await o.send(reader.token, "put", `/posts/${id}/like`);
      expect(twice.body).toMatchObject({ likes: 1, liked: true, mine: false });
      const off = await o.send(reader.token, "delete", `/posts/${id}/like`);
      expect(off.body).toMatchObject({ likes: 0, liked: false });

      const comment = await o.send(reader.token, "post", `/posts/${id}/comments`, { text: "Hay!" });
      expect(comment.status).toBe(201);
      expect((await o.get(author.token, `/posts/${id}/comments`)).body).toMatchObject({
        comments: [{ text: "Hay!" }],
      });
      expect((await o.send(reader.token, "put", `/posts/${missing}/like`)).status).toBe(404);
    });

    it("holds a promotional post from a business account until an admin approves it", async () => {
      const business = await o.withRole("business");
      const admin = await o.withRole("admin");
      const reader = await signUp(o.app);
      const promo = { kind: "promotional", text: "Giảm giá 20%." };
      const refused = await o.send(reader.token, "post", "/posts", promo);
      expect(slugOf(refused)).toBe(problem("not-allowed"));

      const send = async () =>
        ((await o.send(business.token, "post", "/posts", promo)).body as { id: string }).id;
      const [good, bad] = [await send(), await send()];
      expect(await listed(reader.token)).not.toContain(good);
      expect(await listed(business.token)).toContain(good);
      expect((await o.send(reader.token, "put", `/posts/${good}/like`)).status).toBe(404);

      const decide = (token: string, id: string, approved: boolean) =>
        o.send(token, "post", `/admin/posts/${id}/decision`, { approved });
      expect((await decide(business.token, good, true)).status).toBe(403);
      expect((await decide(admin.token, good, true)).body).toMatchObject({ status: "approved" });
      expect((await decide(admin.token, bad, false)).status).toBe(200);
      expect((await decide(admin.token, bad, true)).status).toBe(404);
      const seen = await listed(reader.token);
      expect(seen).toContain(good);
      expect(seen).not.toContain(bad);
    });
  });

  describe("travel companions", () => {
    const optIn = (token: string, optedIn = true) =>
      o.send(token, "put", "/me/companion", { optedIn, about: "Đi bộ buổi sáng." });
    const seenBy = async (token: string) =>
      ((await o.get(token, "/companions")).body as { companions: { userId: string }[] }).companions;

    it("shows only people who opted in, to people who opted in", async () => {
      const [a, b, hidden] = [await signUp(o.app), await signUp(o.app), await signUp(o.app)];
      expect(slugOf(await o.get(a.token, "/companions"))).toBe(problem("not-opted-in"));
      await optIn(a.token);
      await optIn(b.token);
      const ids = (await seenBy(a.token)).map((c) => c.userId);
      expect(ids).toContain(b.id);
      expect(ids).not.toContain(a.id);
      expect(ids).not.toContain(hidden.id);
      await optIn(b.token, false);
      expect((await seenBy(a.token)).map((c) => c.userId)).not.toContain(b.id);
    });

    it("blocks in both directions, and unblocks", async () => {
      const [a, b] = [await signUp(o.app), await signUp(o.app)];
      await optIn(a.token);
      await optIn(b.token);
      expect((await o.send(a.token, "put", `/me/blocks/${b.id}`)).status).toBe(204);
      expect((await seenBy(a.token)).map((c) => c.userId)).not.toContain(b.id);
      expect((await seenBy(b.token)).map((c) => c.userId)).not.toContain(a.id);
      expect((await o.get(a.token, "/me/companion")).body).toMatchObject({
        blocked: [{ userId: b.id }],
      });
      await o.send(a.token, "delete", `/me/blocks/${b.id}`);
      expect((await seenBy(b.token)).map((c) => c.userId)).toContain(a.id);
    });

    it("sends a report to the admins, and only about someone the caller can see", async () => {
      const [a, b, hidden] = [await signUp(o.app), await signUp(o.app), await signUp(o.app)];
      const admin = await o.withRole("admin");
      await optIn(a.token);
      await optIn(b.token);
      const send = (id: string) =>
        o.send(a.token, "post", `/companions/${id}/reports`, { reason: "Spam lặp lại." });
      expect((await send(b.id)).status).toBe(201);
      expect((await send(hidden.id)).status).toBe(404);
      const { reports } = (await o.get(admin.token, "/admin/companion-reports")).body as {
        reports: { reason: string }[];
      };
      expect(reports.map((r) => r.reason)).toEqual(["Spam lặp lại."]);
      expect((await o.get(a.token, "/admin/companion-reports")).status).toBe(403);
    });
  });
});
