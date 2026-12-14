import express from "express";
import { requireUser } from "../auth/require-user.ts";
import { hashToken, newToken } from "../auth/tokens.ts";
import { sendNotFound } from "../problems.ts";
import type { Store } from "../store/types.ts";
import { groupView } from "./router.ts";

const INVITE_DAYS = 7;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `publicUrl` is the site's address; without it the request's own is used. */
export function invitesRouter(store: Store, now: () => Date, publicUrl?: string) {
  const router = express.Router();
  const signedIn = requireUser(store, now);

  router.post<{ groupId: string }>("/groups/:groupId/invites", signedIn, async (req, res) => {
    const { groupId } = req.params;
    const userId = res.locals.userId as string;
    if (!uuid.test(groupId) || !(await store.isMember(groupId, userId))) return sendNotFound(res);

    const { token, tokenHash } = newToken();
    const expiresAt = new Date(now().getTime() + INVITE_DAYS * 86_400_000);
    await store.createInvite(tokenHash, groupId, expiresAt);
    const base = publicUrl ?? `${req.protocol}://${req.host}`;
    res.status(201).json({ url: `${base}/invites/${token}`, expiresAt: expiresAt.toISOString() });
  });

  router.post<{ token: string }>("/invites/:token/accept", signedIn, async (req, res) => {
    const groupId = await store.inviteGroup(hashToken(req.params.token), now());
    if (!groupId) return sendNotFound(res);
    // The (group, user) primary key makes a repeat or a race a no-op.
    await store.addMember(groupId, res.locals.userId as string);
    const group = await store.group(groupId);
    if (!group) return sendNotFound(res);
    res.json(groupView(group));
  });

  return router;
}
