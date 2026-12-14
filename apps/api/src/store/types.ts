export type User = { id: string; email: string; displayName: string; interests: string[] };
export type UserWithHash = User & { passwordHash: string };

/** Later tasks add methods here and to both implementations. Plain types only: ISO strings, numbers. */
export type Store = {
  /** Resolves `undefined` when the email already has an account. `email` arrives normalized. */
  createUser(input: {
    email: string;
    passwordHash: string;
    displayName: string;
  }): Promise<User | undefined>;
  userByEmail(email: string): Promise<UserWithHash | undefined>;
  userById(id: string): Promise<User | undefined>;
  updateProfile(
    id: string,
    profile: { displayName: string; interests: string[] },
  ): Promise<User | undefined>;
  createSession(tokenHash: string, userId: string, expiresAt: Date): Promise<void>;
  /** The user id of a live session, or `undefined` when unknown or expired at `now`. */
  sessionUser(tokenHash: string, now: Date): Promise<string | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
};
