import { randomUUID } from "node:crypto";
import { createMemoryExtra } from "./extra-memory.ts";
import { CLAIM_TTL_MS, SAVE_LOCK_TTL_MS } from "./types.ts";
import type {
  Member,
  SavedPlan,
  Store,
  StoredGroup,
  StoredPlan,
  StoredProposal,
  StoredRun,
  StoredTrip,
  User,
  UserWithHash,
} from "./types.ts";

const plain = (user: UserWithHash): User => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
  interests: [...user.interests],
});

export function createMemoryStore(): Store {
  const users = new Map<string, UserWithHash>();
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
  // A Map keeps insertion order: groups by creation, caps by join.
  const groups = new Map<
    string,
    Omit<StoredGroup, "members"> & { caps: Map<string, number | null> }
  >();
  const invites = new Map<string, { groupId: string; expiresAt: Date }>();
  // Copies in and out, so a caller never holds a row the store changes later.
  const trips = new Map<string, StoredTrip>();
  const runs = new Map<string, StoredRun>();
  const proposals = new Map<string, StoredProposal>();
  const plans = new Map<string, StoredPlan>();
  const claimedAt = new Map<string, Date>();
  const savingSince = new Map<string, Date>();
  const saves = new Map<string, SavedPlan>(); // key: planId/revision
  const view = (id: string): StoredGroup | undefined => {
    const g = groups.get(id);
    if (!g) return undefined;
    const members: Member[] = [...g.caps].map(([userId, capVnd]) => ({
      userId,
      displayName: users.get(userId)?.displayName ?? "",
      capVnd,
    }));
    return { id: g.id, name: g.name, ownerId: g.ownerId, totalVnd: g.totalVnd, members };
  };
  const byEmail = (email: string) => [...users.values()].find((u) => u.email === email);

  return {
    ...createMemoryExtra({
      users: () => [...users.values()],
      planAuthor: (planId) => plans.get(planId)?.authorId,
    }),
    createUser(input) {
      if (byEmail(input.email)) return Promise.resolve(undefined);
      const user: UserWithHash = { id: randomUUID(), interests: [], ...input };
      users.set(user.id, user);
      return Promise.resolve(plain(user));
    },
    userByEmail(email) {
      const user = byEmail(email);
      return Promise.resolve(user && { ...user, interests: [...user.interests] });
    },
    userById(id) {
      const user = users.get(id);
      return Promise.resolve(user && plain(user));
    },
    updateProfile(id, profile) {
      const user = users.get(id);
      if (!user) return Promise.resolve(undefined);
      const next = { ...user, displayName: profile.displayName, interests: [...profile.interests] };
      users.set(id, next);
      return Promise.resolve(plain(next));
    },
    createSession(tokenHash, userId, expiresAt) {
      sessions.set(tokenHash, { userId, expiresAt });
      return Promise.resolve();
    },
    sessionUser(tokenHash, now) {
      const session = sessions.get(tokenHash);
      return Promise.resolve(session && session.expiresAt > now ? session.userId : undefined);
    },
    deleteSession(tokenHash) {
      sessions.delete(tokenHash);
      return Promise.resolve();
    },
    createGroup({ name, totalVnd, ownerId }) {
      const id = randomUUID();
      groups.set(id, { id, name, ownerId, totalVnd, caps: new Map([[ownerId, null]]) });
      return Promise.resolve({
        id,
        name,
        ownerId,
        totalVnd,
        members: view(id)?.members ?? [],
      });
    },
    groupsOf(userId) {
      const mine = [...groups.values()].filter((g) => g.caps.has(userId)).reverse();
      return Promise.resolve(mine.flatMap((g) => view(g.id) ?? []));
    },
    group(id) {
      return Promise.resolve(view(id));
    },
    updateGroup(id, changes) {
      const g = groups.get(id);
      if (g) groups.set(id, { ...g, ...changes });
      return Promise.resolve(view(id));
    },
    isMember(groupId, userId) {
      return Promise.resolve(groups.get(groupId)?.caps.has(userId) ?? false);
    },
    addMember(groupId, userId) {
      const caps = groups.get(groupId)?.caps;
      if (caps && !caps.has(userId)) caps.set(userId, null);
      return Promise.resolve();
    },
    setCap(groupId, userId, capVnd) {
      const caps = groups.get(groupId)?.caps;
      if (caps?.has(userId)) caps.set(userId, capVnd);
      return Promise.resolve();
    },
    createInvite(tokenHash, groupId, expiresAt) {
      invites.set(tokenHash, { groupId, expiresAt });
      return Promise.resolve();
    },
    inviteGroup(tokenHash, now) {
      const invite = invites.get(tokenHash);
      return Promise.resolve(invite && invite.expiresAt > now ? invite.groupId : undefined);
    },
    createTrip(input) {
      const trip = { ...structuredClone(input), id: randomUUID() };
      trips.set(trip.id, trip);
      return Promise.resolve(structuredClone(trip));
    },
    trip(id) {
      return Promise.resolve(structuredClone(trips.get(id)));
    },
    hasSavedPlan(tripId) {
      const saved = [...plans.values()].some(
        (p) => p.tripId === tripId && p.savedRevision !== null,
      );
      return Promise.resolve(saved);
    },
    createRun(tripId, log, id = randomUUID()) {
      const run = { id, tripId, log: structuredClone(log) };
      runs.set(run.id, run);
      return Promise.resolve(structuredClone(run));
    },
    run(id) {
      return Promise.resolve(structuredClone(runs.get(id)));
    },
    updateRun(id, log) {
      const run = runs.get(id);
      if (run) runs.set(id, { ...run, log: structuredClone(log) });
      return Promise.resolve();
    },
    createProposal(input) {
      const proposal: StoredProposal = {
        ...structuredClone(input),
        id: randomUUID(),
        status: "open",
        planId: null,
      };
      proposals.set(proposal.id, proposal);
      return Promise.resolve(structuredClone(proposal));
    },
    proposal(id) {
      return Promise.resolve(structuredClone(proposals.get(id)));
    },
    claimProposal(id, now) {
      // Synchronous check and set: the memory twin of the one UPDATE ... WHERE of the pg store.
      const proposal = proposals.get(id);
      const since = claimedAt.get(id);
      const stale = since !== undefined && since.getTime() < now.getTime() - CLAIM_TTL_MS;
      const free = proposal?.status === "open" || (proposal?.status === "confirming" && stale);
      if (!proposal || !free) return Promise.resolve("busy-or-done");
      proposals.set(id, { ...proposal, status: "confirming" });
      claimedAt.set(id, now);
      return Promise.resolve("claimed");
    },
    releaseProposal(id) {
      const proposal = proposals.get(id);
      if (proposal?.status !== "confirming") return Promise.resolve(false);
      proposals.set(id, { ...proposal, status: "open" });
      claimedAt.delete(id);
      return Promise.resolve(true);
    },
    finishProposal(id, planId) {
      const proposal = proposals.get(id);
      if (proposal?.status !== "confirming") return Promise.resolve(false);
      proposals.set(id, { ...proposal, status: "confirmed", planId });
      claimedAt.delete(id);
      return Promise.resolve(true);
    },
    createPlan(input) {
      const plan: StoredPlan = {
        ...structuredClone(input),
        id: randomUUID(),
        revision: 1,
        savedRevision: null,
        savedAt: null,
        coEditing: false,
        editedBy: null,
      };
      plans.set(plan.id, plan);
      return Promise.resolve(structuredClone(plan));
    },
    plan(id) {
      return Promise.resolve(structuredClone(plans.get(id)));
    },
    updatePlanStops(id, revision, stops, editedBy) {
      const plan = plans.get(id);
      if (!plan) return Promise.resolve(undefined);
      if (plan.revision !== revision) return Promise.resolve({ currentRevision: plan.revision });
      const next = {
        ...plan,
        revision: revision + 1,
        stops: structuredClone(stops),
        editedBy: editedBy ?? null,
      };
      plans.set(id, next);
      return Promise.resolve(structuredClone(next));
    },
    setCoEditing(id, enabled) {
      const plan = plans.get(id);
      if (plan) plans.set(id, { ...plan, coEditing: enabled });
      return Promise.resolve(structuredClone(plans.get(id)));
    },
    beginSave(id, now) {
      // Synchronous check and set: the memory twin of the one UPDATE ... WHERE of the pg store.
      const since = savingSince.get(id);
      if (!plans.has(id) || (since && since.getTime() >= now.getTime() - SAVE_LOCK_TTL_MS)) {
        return Promise.resolve(false);
      }
      savingSince.set(id, now);
      return Promise.resolve(true);
    },
    finishSave(id, revision, response, savedAt) {
      const plan = plans.get(id);
      if (plan?.revision !== revision || !savingSince.has(id)) return Promise.resolve(false);
      plans.set(id, { ...plan, savedRevision: revision, savedAt });
      saves.set(`${id}/${revision}`, structuredClone(response));
      savingSince.delete(id);
      return Promise.resolve(true);
    },
    abortSave(id) {
      savingSince.delete(id);
      return Promise.resolve();
    },
    savedResponse(id, revision) {
      return Promise.resolve(structuredClone(saves.get(`${id}/${revision}`)));
    },
    lastSaved(id) {
      const revision = plans.get(id)?.savedRevision;
      const saved = revision == null ? undefined : saves.get(`${id}/${revision}`);
      return Promise.resolve(structuredClone(saved));
    },
    savedPlansOfGroup(groupId) {
      const mine = [...plans.values()].filter(
        (p) => p.savedRevision !== null && trips.get(p.tripId)?.groupId === groupId,
      );
      // Newest save first; the plan id breaks a tie, as the ORDER BY of the pg store does.
      mine.sort(
        (a, b) => (b.savedAt ?? "").localeCompare(a.savedAt ?? "") || (a.id < b.id ? -1 : 1),
      );
      return Promise.resolve(
        mine.flatMap((p) => {
          const saved = saves.get(`${p.id}/${p.savedRevision}`);
          return saved ? [structuredClone(saved)] : [];
        }),
      );
    },
  };
}
