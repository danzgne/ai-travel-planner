import type { AgentWarning, ProposedPlace, RunLog, Stop } from "../shared/types.ts";
import type { ExtraStore } from "./extra-types.ts";

export * from "./extra-types.ts";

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

/** A save's response as stored: the Plan JSON, kept apart from the live plan. */
export type SavedPlan = Record<string, unknown>;
/** A save lock older than this is taken to have died. */
export const SAVE_LOCK_TTL_MS = 60_000;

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
  /** The author let the group edit this plan. */
  coEditing: boolean;
  /** Who made the current revision; null while it is still the first one. */
  editedBy: string | null;
};

/** Plain types only: ISO strings, numbers. */
export type Store = CoreStore & ExtraStore;

export type CoreStore = {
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
  /** `id` lets the caller log lines under the run's id before the run is stored. */
  createRun(tripId: string, log: RunLog, id?: string): Promise<StoredRun>;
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
    /** Null for a plan made by hand. */
    runId: string | null;
  }): Promise<StoredPlan>;
  plan(id: string): Promise<StoredPlan | undefined>;
  /** Atomic on `revision`: stores the stops at revision + 1. A stale revision changes nothing. */
  updatePlanStops(
    id: string,
    revision: number,
    stops: Stop[],
    editedBy?: string,
  ): Promise<StoredPlan | { currentRevision: number } | undefined>;
  setCoEditing(id: string, enabled: boolean): Promise<StoredPlan | undefined>;
  /** Atomic: takes the save lock when it is free or older than SAVE_LOCK_TTL_MS before `now`. */
  beginSave(id: string, now: Date): Promise<boolean>;
  /**
   * One transaction: marks `revision` saved at `savedAt`, stores a copy of `response`, frees the
   * lock. False, writing nothing, when the plan is no longer at `revision` or the lock is not held.
   */
  finishSave(id: string, revision: number, response: SavedPlan, savedAt: string): Promise<boolean>;
  /** Frees the save lock after any outcome but success. */
  abortSave(id: string): Promise<void>;
  /** The stored response of the successful save of this revision. */
  savedResponse(id: string, revision: number): Promise<SavedPlan | undefined>;
  /** The stored response of the plan's latest save. */
  lastSaved(id: string): Promise<SavedPlan | undefined>;
  /** The latest saved response of each saved plan of the group's trips, newest save first. */
  savedPlansOfGroup(groupId: string): Promise<SavedPlan[]>;
};
