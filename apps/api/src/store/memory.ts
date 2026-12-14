import { randomUUID } from "node:crypto";
import type { Member, Store, StoredGroup, User, UserWithHash } from "./types.ts";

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
  };
}
