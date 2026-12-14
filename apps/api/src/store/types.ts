import type { AgentWarning, ProposedPlace, RunLog, Stop } from "../shared/types.ts";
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

export type StoredTrip = {
  id: string;
  authorId: string;
  groupId: string | null;
  /** YYYY-MM-DD, exactly as stored (a Postgres `date` is not turned into a Date). */
  asOf: string;
  dates: string[];
  hours: { from: string; to: string };
  startingPoint: string;
  amountVnd: number | null;
};
export type StoredRun = { id: string; tripId: string; log: RunLog };
export type ProposalStatus = "open" | "confirming" | "confirmed";
export type StoredProposal = {
  id: string;
  tripId: string;
  places: ProposedPlace[];
  warning: AgentWarning | null;
  runId: string;
  status: ProposalStatus;
  planId: string | null;
};
/** A confirmation older than this is taken to have died (the agent's 90 s cap plus a margin). */
export const CLAIM_TTL_MS = 120_000;

export type StoredPlan = {
  id: string;
  tripId: string;
  authorId: string;
  revision: number;
  stops: Stop[];
  warning: AgentWarning | null;
  runId: string | null;
  savedRevision: number | null;
  /** ISO 8601 UTC, or null. */
  savedAt: string | null;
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
  createTrip(input: Omit<StoredTrip, "id">): Promise<StoredTrip>;
  trip(id: string): Promise<StoredTrip | undefined>;
  /** True once any plan of the trip has a saved revision. */
  hasSavedPlan(tripId: string): Promise<boolean>;
  createRun(tripId: string, log: RunLog): Promise<StoredRun>;
  run(id: string): Promise<StoredRun | undefined>;
  updateRun(id: string, log: RunLog): Promise<void>;
  createProposal(input: {
    tripId: string;
    places: ProposedPlace[];
    warning: AgentWarning | null;
    runId: string;
  }): Promise<StoredProposal>;
  proposal(id: string): Promise<StoredProposal | undefined>;
  /**
   * Atomic: open, or confirming since before `now` - CLAIM_TTL_MS, becomes confirming since `now`.
   * One caller gets "claimed", every other gets "busy-or-done".
   */
  claimProposal(id: string, now: Date): Promise<"claimed" | "busy-or-done">;
  /** Confirming back to open, after a failed confirmation. False when it was not confirming. */
  releaseProposal(id: string): Promise<boolean>;
  /** Confirming to confirmed, pointing at the plan. False when it was not confirming. */
  finishProposal(id: string, planId: string): Promise<boolean>;
  /** A new plan at revision 1, never saved. */
  createPlan(input: {
    tripId: string;
    authorId: string;
    stops: Stop[];
    warning: AgentWarning | null;
    runId: string;
  }): Promise<StoredPlan>;
};
