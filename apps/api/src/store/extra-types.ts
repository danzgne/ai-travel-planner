export const ROLES = ["member", "business", "admin", "observer"] as const;
export type Role = (typeof ROLES)[number];

export type LogLevel = "info" | "warn" | "error";
export type LogIdName =
  | "requestId"
  | "tripId"
  | "runId"
  | "proposalId"
  | "planId"
  | "groupId"
  | "reportId"
  | "alertId"
  | "postId";
export type LogIds = { [name in LogIdName]?: string };
export type LogLine = {
  /** ISO 8601 UTC. */
  time: string;
  level: LogLevel;
  service: string;
  event: string;
  ids: LogIds;
  data: Record<string, unknown>;
};
export type LogQuery = {
  /** Lines that carry this id, whichever id it is. */
  id?: string;
  events?: readonly string[];
  level?: LogLevel;
  since?: Date;
  limit: number;
};
export type LogStore = {
  appendLogs(lines: readonly LogLine[]): Promise<void>;
  /** The newest `limit` lines that match, oldest first. */
  logs(query: LogQuery): Promise<LogLine[]>;
};

export const REPORT_KINDS = ["closed", "wrong-price", "too-far", "not-a-fit"] as const;
export type StopReport = {
  id: string;
  planId: string;
  runId: string | null;
  reporterId: string;
  placeId: string;
  date: string;
  kind: (typeof REPORT_KINDS)[number];
  note: string;
  createdAt: string;
};

export type Visit = { placeId: string; count: number; lastAt: string };
export type Review = {
  userId: string;
  displayName: string;
  stars: number;
  text: string;
  createdAt: string;
};

export type PostKind = "moment" | "promotional";
export type PostStatus = "pending" | "approved" | "rejected";
export type StoredPost = {
  id: string;
  authorId: string;
  authorName: string;
  kind: PostKind;
  text: string;
  placeId: string | null;
  status: PostStatus;
  createdAt: string;
  likes: number;
  liked: boolean;
  comments: number;
};
export type PostComment = {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
};

export type Companion = {
  userId: string;
  displayName: string;
  about: string;
  interests: string[];
};
export type CompanionReport = {
  id: string;
  reporterId: string;
  reportedId: string;
  reportedName: string;
  reason: string;
  createdAt: string;
};

/** Timestamps are given by the caller, so both stores order rows the same way. */
export type ExtraStore = LogStore & {
  roleOf(userId: string): Promise<Role | undefined>;
  /** False when no account has this email. */
  setRole(email: string, role: Role): Promise<boolean>;

  createReport(input: Omit<StopReport, "id" | "createdAt">, now: Date): Promise<StopReport>;
  /** Newest first. With `userId`: the ones they sent, and the ones about plans they wrote. */
  reports(filter?: { userId?: string; runId?: string }): Promise<StopReport[]>;

  addWantToGo(userId: string, placeId: string, now: Date): Promise<void>;
  removeWantToGo(userId: string, placeId: string): Promise<void>;
  /** Newest first. */
  wantToGo(userId: string): Promise<string[]>;
  checkIn(userId: string, placeId: string, now: Date): Promise<void>;
  /** One entry a place, the latest visit first. */
  visits(userId: string): Promise<Visit[]>;
  /** Adds or replaces the user's one review of the place. */
  putReview(
    input: { userId: string; placeId: string; stars: number; text: string },
    now: Date,
  ): Promise<void>;
  reviews(placeId: string): Promise<Review[]>;

  createPost(
    input: {
      authorId: string;
      kind: PostKind;
      text: string;
      placeId: string | null;
      status: PostStatus;
    },
    now: Date,
  ): Promise<StoredPost>;
  post(id: string, viewerId: string): Promise<StoredPost | undefined>;
  /** Approved posts and the viewer's own, or every post with `status`. Newest first, at most 100. */
  posts(viewerId: string, status?: PostStatus): Promise<StoredPost[]>;
  /** Decides a pending post. False when it is not pending. */
  decidePost(id: string, status: "approved" | "rejected"): Promise<boolean>;
  setLike(postId: string, userId: string, liked: boolean): Promise<void>;
  addComment(postId: string, userId: string, text: string, now: Date): Promise<PostComment>;
  /** Oldest first. */
  comments(postId: string): Promise<PostComment[]>;

  /** The user's own opt-in text, or undefined when they have not opted in. */
  companionAbout(userId: string): Promise<string | undefined>;
  /** `null` opts out. */
  setCompanion(userId: string, about: string | null): Promise<void>;
  /** Everyone else who opted in, except where either side blocked the other. */
  companionsFor(userId: string): Promise<Companion[]>;
  setBlock(userId: string, blockedId: string, blocked: boolean): Promise<void>;
  blocked(userId: string): Promise<{ userId: string; displayName: string }[]>;
  createCompanionReport(
    input: { reporterId: string; reportedId: string; reason: string },
    now: Date,
  ): Promise<void>;
  companionReports(): Promise<CompanionReport[]>;
};
