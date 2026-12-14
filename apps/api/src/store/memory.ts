import { randomUUID } from "node:crypto";
import type { Store, User, UserWithHash } from "./types.ts";

const plain = (user: UserWithHash): User => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
  interests: [...user.interests],
});

export function createMemoryStore(): Store {
  const users = new Map<string, UserWithHash>();
  const sessions = new Map<string, { userId: string; expiresAt: Date }>();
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
  };
}
