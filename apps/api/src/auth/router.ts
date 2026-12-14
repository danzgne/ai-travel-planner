import express from "express";
import { z } from "zod";
import { readJsonObject, sendIssues } from "../body.ts";
import { sendProblem } from "../problems.ts";
import type { Store, User } from "../store/types.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { requireUser } from "./require-user.ts";
import { SESSION_DAYS, bearerToken, hashToken, newToken } from "./tokens.ts";

const email = z.string().trim().toLowerCase();
const signUpBody = z.object({
  email: email
    .max(254)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "Use an address like name@example.com."),
  password: z.string().min(8, "Use 8 to 128 characters.").max(128, "Use 8 to 128 characters."),
  displayName: z
    .string()
    .trim()
    .min(1, "Use 1 to 50 characters.")
    .max(50, "Use 1 to 50 characters."),
});
const signInBody = z.object({ email, password: z.string().max(128) });

// Compared against when the email is unknown, so both failures cost one scrypt.
const unknownUserHash = hashPassword("no such user");

export function authRouter(store: Store, now: () => Date) {
  const router = express.Router();

  async function startSession(user: User) {
    const { token, tokenHash } = newToken();
    const expiresAt = new Date(now().getTime() + SESSION_DAYS * 86_400_000);
    await store.createSession(tokenHash, user.id, expiresAt);
    return { token, user: { id: user.id, email: user.email, displayName: user.displayName } };
  }

  router.post("/auth/sign-up", async (req, res) => {
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = signUpBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const { email, password, displayName } = parsed.data;

    const user = await store.createUser({
      email,
      passwordHash: await hashPassword(password),
      displayName,
    });
    if (!user) return sendProblem(res, "email-taken", "An account already uses this email.");
    res.status(201).json(await startSession(user));
  });

  router.post("/auth/sign-in", async (req, res) => {
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = signInBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);

    const found = await store.userByEmail(parsed.data.email);
    const ok = await verifyPassword(
      parsed.data.password,
      found?.passwordHash ?? (await unknownUserHash),
    );
    if (!found || !ok) {
      return sendProblem(res, "bad-credentials", "The email or the password is wrong.");
    }
    res.json(await startSession(found));
  });

  router.post("/auth/sign-out", requireUser(store, now), async (req, res) => {
    const token = bearerToken(req);
    if (token) await store.deleteSession(hashToken(token));
    res.status(204).end();
  });

  return router;
}
