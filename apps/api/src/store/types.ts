export type User = { id: string; email: string; displayName: string; interests: string[] };
export type UserWithHash = User & { passwordHash: string };

export type Member = { userId: string; displayName: string; capVnd: number | null };
/** Members in join order. `lowestCapVnd` is not stored: `groupView` computes it. */
export type StoredGroup = {
  id: string;
  name: string;
  ownerId: string;
  totalVnd: number;
  members: Member[];
};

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
  createGroup(input: { name: string; totalVnd: number; ownerId: string }): Promise<StoredGroup>;
  /** Groups the user belongs to, newest first. */
  groupsOf(userId: string): Promise<StoredGroup[]>;
  group(id: string): Promise<StoredGroup | undefined>;
  updateGroup(
    id: string,
    changes: { name?: string; totalVnd?: number },
  ): Promise<StoredGroup | undefined>;
  isMember(groupId: string, userId: string): Promise<boolean>;
  /** Does nothing when the user is already a member. */
  addMember(groupId: string, userId: string): Promise<void>;
  setCap(groupId: string, userId: string, capVnd: number | null): Promise<void>;
  createInvite(tokenHash: string, groupId: string, expiresAt: Date): Promise<void>;
  /** The group id of a live invite, or `undefined` when unknown or expired at `now`. */
  inviteGroup(tokenHash: string, now: Date): Promise<string | undefined>;
};
