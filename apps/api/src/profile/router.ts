import express from "express";
import { z } from "zod";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { sendProblem } from "../problems.ts";
import type { Store, User } from "../store/types.ts";

const MAX_INTERESTS = 10;

const toProfile = (user: User) => ({
  userId: user.id,
  email: user.email,
  displayName: user.displayName,
  interests: user.interests,
});

export function profileRouter(store: Store, data: Dataset, now: () => Date) {
  const router = express.Router();
  const vocabulary = new Set(data.places.flatMap((place) => place.interests));
  const putBody = z.object({
    displayName: z
      .string()
      .trim()
      .min(1, "Use 1 to 50 characters.")
      .max(50, "Use 1 to 50 characters."),
    interests: z
      .array(z.string())
      .max(MAX_INTERESTS, `Choose at most ${MAX_INTERESTS} interests.`)
      .superRefine((list, ctx) => {
        list.forEach((word, index) => {
          if (!vocabulary.has(word)) {
            ctx.addIssue({ code: "custom", path: [index], message: "Not a known interest." });
          } else if (list.indexOf(word) !== index) {
            ctx.addIssue({ code: "custom", path: [index], message: "Listed twice." });
          }
        });
      }),
  });
  const signedIn = requireUser(store, now);

  async function currentUser(res: express.Response) {
    const user = await store.userById(res.locals.userId as string);
    if (!user) {
      res.set("WWW-Authenticate", "Bearer");
      sendProblem(res, "unauthenticated", "A valid bearer token is required.");
    }
    return user;
  }

  router.get("/me/profile", signedIn, async (_req, res) => {
    const user = await currentUser(res);
    if (user) res.json(toProfile(user));
  });

  router.put("/me/profile", signedIn, async (req, res) => {
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = putBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const user = await store.updateProfile(res.locals.userId as string, parsed.data);
    if (!user) return void (await currentUser(res));
    res.json(toProfile(user));
  });

  return router;
}
