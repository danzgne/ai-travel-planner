import express from "express";
import { z } from "zod";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import { sendNotFound, sendProblem } from "../problems.ts";
import type { Store, StoredGroup } from "../store/types.ts";

const MAX_VND = 1_000_000_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const vndMessage = "Use a whole number of dong from 0 to 1,000,000,000.";

const vnd = z.number(vndMessage).int(vndMessage).min(0, vndMessage).max(MAX_VND, vndMessage);
const name = z.string().trim().min(1, "Use 1 to 80 characters.").max(80, "Use 1 to 80 characters.");
const createBody = z.object({ name, totalVnd: vnd });
const patchBody = z.object({ name: name.optional(), totalVnd: vnd.optional() });
const capBody = z.object({ capVnd: vnd.nullable() });

/** The one place `lowestCapVnd` is computed. */
export function groupView(group: StoredGroup) {
  const caps = group.members.flatMap((m) => (m.capVnd === null ? [] : [m.capVnd]));
  return { ...group, lowestCapVnd: caps.length > 0 ? Math.min(...caps) : null };
}

export function groupsRouter(store: Store, now: () => Date) {
  const router = express.Router();
  const signedIn = requireUser(store, now);

  /** True when `userId` is a member of `groupId`; ids that are not UUIDs match nothing. */
  const isMember = (groupId: string, userId: string) =>
    uuid.test(groupId) && uuid.test(userId) ? store.isMember(groupId, userId) : false;

  router.post("/groups", signedIn, async (req, res) => {
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = createBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    const group = await store.createGroup({ ...parsed.data, ownerId: res.locals.userId as string });
    res.status(201).json(groupView(group));
  });

  router.get("/groups", signedIn, async (_req, res) => {
    const groups = await store.groupsOf(res.locals.userId as string);
    res.json({ groups: groups.map(groupView) });
  });

  router.get<{ groupId: string }>("/groups/:groupId", signedIn, async (req, res) => {
    const { groupId } = req.params;
    const group = (await isMember(groupId, res.locals.userId as string))
      ? await store.group(groupId)
      : undefined;
    if (!group) return sendNotFound(res);
    res.json(groupView(group));
  });

  router.patch<{ groupId: string }>("/groups/:groupId", signedIn, async (req, res) => {
    const { groupId } = req.params;
    const group = (await isMember(groupId, res.locals.userId as string))
      ? await store.group(groupId)
      : undefined;
    if (!group) return sendNotFound(res);
    if (group.ownerId !== res.locals.userId) {
      return sendProblem(res, "not-group-owner", "Only the group's owner can change it.");
    }
    const body = await readJsonObject(req, res);
    if (!body) return;
    const parsed = patchBody.safeParse(body);
    if (!parsed.success) return sendIssues(res, parsed.error.issues);
    if (parsed.data.name === undefined && parsed.data.totalVnd === undefined) {
      return sendIssues(res, [{ path: [], message: "Send a name or a totalVnd." }]);
    }
    const updated = await store.updateGroup(groupId, parsed.data);
    if (!updated) return sendNotFound(res);
    res.json(groupView(updated));
  });

  router.put<{ groupId: string; userId: string }>(
    "/groups/:groupId/members/:userId/spending-cap",
    signedIn,
    async (req, res) => {
      const { groupId, userId } = req.params;
      const caller = res.locals.userId as string;
      if (!(await isMember(groupId, caller)) || !(await isMember(groupId, userId))) {
        return sendNotFound(res);
      }
      if (userId !== caller) {
        return sendProblem(res, "not-own-cap", "Only a member can set their own spending cap.");
      }
      const body = await readJsonObject(req, res);
      if (!body) return;
      const parsed = capBody.safeParse(body);
      if (!parsed.success) return sendIssues(res, parsed.error.issues);
      await store.setCap(groupId, userId, parsed.data.capVnd);
      const group = await store.group(groupId);
      if (!group) return sendNotFound(res);
      const { id, totalVnd, lowestCapVnd, members } = groupView(group);
      res.json({ groupId: id, totalVnd, lowestCapVnd, members });
    },
  );

  return router;
}
