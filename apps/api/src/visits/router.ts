import express from "express";
import { z } from "zod";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import type { Store } from "../store/types.ts";

const reviewBody = z.object({
  stars: z
    .number("Use a whole number from 1 to 5.")
    .int("Use a whole number from 1 to 5.")
    .min(1, "Use a whole number from 1 to 5.")
    .max(5, "Use a whole number from 1 to 5."),
  text: z.string().trim().max(1000, "Use at most 1000 characters.").default(""),
});

type PlaceParam = { placeId: string };

export function visitsRouter(store: Store, data: Dataset, now: () => Date) {
  const router = express.Router();
  const signedIn = requireUser(store, now);

  router.get("/me/places", signedIn, async (_req, res) => {
    const userId = res.locals.userId as string;
    const [wantToGo, visits] = await Promise.all([store.wantToGo(userId), store.visits(userId)]);
    res.json({ wantToGo, visits });
  });

  router.put<PlaceParam>("/me/want-to-go/:placeId", signedIn, async (req, res) => {
    const { placeId } = req.params;
    if (!data.place(placeId)) return sendNotFound(res);
    await store.addWantToGo(res.locals.userId as string, placeId, now());
    res.status(204).end();
  });

  router.delete<PlaceParam>("/me/want-to-go/:placeId", signedIn, async (req, res) => {
    await store.removeWantToGo(res.locals.userId as string, req.params.placeId);
    res.status(204).end();
  });

  router.post<PlaceParam>("/places/:placeId/check-ins", signedIn, async (req, res) => {
    const { placeId } = req.params;
    if (!data.place(placeId)) return sendNotFound(res);
    const at = now();
    await store.checkIn(res.locals.userId as string, placeId, at);
    res.status(201).json({ placeId, at: at.toISOString() });
  });

  router.get<PlaceParam>("/places/:placeId/reviews", async (req, res) => {
    const { placeId } = req.params;
    if (!data.place(placeId)) return sendNotFound(res);
    const reviews = await store.reviews(placeId);
    const stars = reviews.reduce((sum, r) => sum + r.stars, 0);
    res.json({
      count: reviews.length,
      average: reviews.length > 0 ? Math.round((stars / reviews.length) * 10) / 10 : null,
      reviews,
    });
  });

  router.put<PlaceParam>("/places/:placeId/review", signedIn, async (req, res) => {
    const { placeId } = req.params;
    const userId = res.locals.userId as string;
    if (!data.place(placeId)) return sendNotFound(res);
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = reviewBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const visits = await store.visits(userId);
    if (!visits.some((visit) => visit.placeId === placeId)) {
      return sendProblem(res, "check-in-required", "Only people who checked in can review.");
    }
    await store.putReview({ userId, placeId, ...parsed.data }, now());
    res.json({ placeId, ...parsed.data });
  });

  return router;
}
