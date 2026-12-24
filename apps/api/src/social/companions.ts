import express from "express";
import { z } from "zod";
import { createRateLimiter } from "../agent/rate-limit.ts";
import { requireRole } from "../auth/require-role.ts";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import { isUuid } from "../ids.ts";
import { requestIds } from "../obs/http.ts";
import type { Logger } from "../obs/logger.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import type { Store } from "../store/types.ts";
import { overlapMatch, type Matcher } from "./matcher.ts";

const MATCHES_PER_HOUR = 20;
const optInBody = z.object({
  optedIn: z.boolean("Send true or false."),
  about: z.string().trim().max(300, "Use at most 300 characters.").default(""),
});
const reportBody = z.object({
  reason: z
    .string("Use 1 to 500 characters.")
    .trim()
    .min(1, "Use 1 to 500 characters.")
    .max(500, "Use 1 to 500 characters."),
});

type UserParam = { userId: string };
type CompanionsOptions = { store: Store; now: () => Date; logger: Logger; matcher: Matcher };

export function companionsRouter({ store, now, logger, matcher }: CompanionsOptions) {
  const router = express.Router();
  const signedIn = requireUser(store, now);
  const limiter = createRateLimiter({
    limit: MATCHES_PER_HOUR,
    windowMs: 3_600_000,
    now: () => now().getTime(),
  });

  const ownView = async (userId: string) => {
    const about = await store.companionAbout(userId);
    return {
      optedIn: about !== undefined,
      about: about ?? "",
      blocked: await store.blocked(userId),
    };
  };

  router.get("/me/companion", signedIn, async (_req, res) => {
    res.json(await ownView(res.locals.userId as string));
  });

  router.put("/me/companion", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = optInBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    await store.setCompanion(userId, parsed.data.optedIn ? parsed.data.about : null);
    res.json(await ownView(userId));
  });

  router.get("/companions", signedIn, async (_req, res) => {
    const userId = res.locals.userId as string;
    if ((await store.companionAbout(userId)) === undefined) {
      return sendProblem(res, "not-opted-in", "Turn on companion search to see other people.");
    }
    const mine = (await store.userById(userId))?.interests ?? [];
    const people = await store.companionsFor(userId);
    const interests = people.map((p) => p.interests);
    // Past the limit the page still works, on the score that needs no model.
    const scores = limiter.take(userId).ok
      ? await matcher.match(mine, interests, (data) =>
          logger.log(data.ok === false ? "warn" : "info", "model.call", requestIds(res), {
            purpose: "companion-match",
            ...data,
          }),
        )
      : interests.map((theirs) => overlapMatch(mine, theirs));
    const companions = people.map((person, i) => ({
      ...person,
      ...(scores[i] ?? overlapMatch(mine, person.interests)),
    }));
    res.json({ companions: companions.toSorted((a, b) => b.score - a.score) });
  });

  /** Only someone the caller can see in the list, so an id cannot be used to probe for accounts. */
  const visible = async (userId: string, otherId: string) =>
    (await store.companionsFor(userId)).some((person) => person.userId === otherId);

  router.put<UserParam>("/me/blocks/:userId", signedIn, async (req, res) => {
    const userId = res.locals.userId as string;
    if (!isUuid(req.params.userId) || !(await visible(userId, req.params.userId))) {
      return sendNotFound(res);
    }
    await store.setBlock(userId, req.params.userId, true);
    res.status(204).end();
  });

  router.delete<UserParam>("/me/blocks/:userId", signedIn, async (req, res) => {
    if (!isUuid(req.params.userId)) return sendNotFound(res);
    await store.setBlock(res.locals.userId as string, req.params.userId, false);
    res.status(204).end();
  });

  router.post<UserParam>("/companions/:userId/reports", signedIn, async (req, res) => {
    const reporterId = res.locals.userId as string;
    const reportedId = req.params.userId;
    if (!isUuid(reportedId) || !(await visible(reporterId, reportedId))) return sendNotFound(res);
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = reportBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    await store.createCompanionReport(
      { reporterId, reportedId, reason: parsed.data.reason },
      now(),
    );
    logger.log("warn", "companion.reported", requestIds(res));
    res.status(201).json({ reported: true });
  });

  router.get(
    "/admin/companion-reports",
    signedIn,
    requireRole(store, "admin"),
    async (_req, res) => {
      const reports = await store.companionReports();
      res.json({
        reports: reports.map(({ id, reportedName, reason, createdAt }) => ({
          id,
          reportedName,
          reason,
          createdAt,
        })),
      });
    },
  );

  return router;
}
