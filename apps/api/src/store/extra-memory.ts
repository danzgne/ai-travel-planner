import { randomUUID } from "node:crypto";
import type {
  CompanionReport,
  ExtraStore,
  LogLine,
  PostComment,
  Role,
  StopReport,
  StoredPost,
} from "./extra-types.ts";

type Person = { id: string; email: string; displayName: string; interests: string[] };
type Core = { users: () => Person[]; planAuthor: (planId: string) => string | undefined };
type PostRow = Omit<StoredPost, "authorName" | "likes" | "liked" | "comments">;

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) =>
  b.createdAt.localeCompare(a.createdAt);
const setOf = (map: Map<string, Set<string>>, key: string) => {
  const found = map.get(key) ?? new Set<string>();
  map.set(key, found);
  return found;
};

export function createMemoryExtra({ users, planAuthor }: Core): ExtraStore {
  const roles = new Map<string, Role>();
  const lines: LogLine[] = [];
  const reports: StopReport[] = [];
  const wants = new Map<string, Map<string, string>>();
  const checkIns: { userId: string; placeId: string; at: string }[] = [];
  const reviews = new Map<
    string,
    { userId: string; placeId: string; stars: number; text: string; createdAt: string }
  >();
  const posts: PostRow[] = [];
  const likes = new Map<string, Set<string>>();
  const comments: (PostComment & { postId: string })[] = [];
  const companions = new Map<string, string>();
  const blocks = new Map<string, Set<string>>();
  const companionReports: CompanionReport[] = [];

  const person = (id: string) => users().find((u) => u.id === id);
  const nameOf = (id: string) => person(id)?.displayName ?? "";
  const postView = (row: PostRow, viewerId: string): StoredPost => ({
    ...row,
    authorName: nameOf(row.authorId),
    likes: likes.get(row.id)?.size ?? 0,
    liked: likes.get(row.id)?.has(viewerId) ?? false,
    comments: comments.filter((c) => c.postId === row.id).length,
  });

  return {
    roleOf(userId) {
      return Promise.resolve(person(userId) && (roles.get(userId) ?? "member"));
    },
    setRole(email, role) {
      const user = users().find((u) => u.email === email);
      if (user) roles.set(user.id, role);
      return Promise.resolve(user !== undefined);
    },
    appendLogs(added) {
      lines.push(...structuredClone([...added]));
      return Promise.resolve();
    },
    logs({ id, events, level, since, limit }) {
      const found = lines.filter(
        (line) =>
          (id === undefined || Object.values(line.ids).includes(id)) &&
          (events === undefined || events.includes(line.event)) &&
          (level === undefined || line.level === level) &&
          (since === undefined || line.time >= since.toISOString()),
      );
      return Promise.resolve(
        structuredClone(found.toSorted((a, b) => a.time.localeCompare(b.time)).slice(-limit)),
      );
    },
    createReport(input, now) {
      const report = { ...input, id: randomUUID(), createdAt: now.toISOString() };
      reports.push(report);
      return Promise.resolve({ ...report });
    },
    reports({ userId, runId } = {}) {
      const found = reports.filter(
        (r) =>
          (runId === undefined || r.runId === runId) &&
          (userId === undefined || r.reporterId === userId || planAuthor(r.planId) === userId),
      );
      return Promise.resolve(structuredClone(found.toSorted(newestFirst)));
    },
    addWantToGo(userId, placeId, now) {
      const mine = wants.get(userId) ?? new Map<string, string>();
      if (!mine.has(placeId)) mine.set(placeId, now.toISOString());
      wants.set(userId, mine);
      return Promise.resolve();
    },
    removeWantToGo(userId, placeId) {
      wants.get(userId)?.delete(placeId);
      return Promise.resolve();
    },
    wantToGo(userId) {
      const mine = [...(wants.get(userId) ?? [])];
      mine.sort(([a, atA], [b, atB]) => atB.localeCompare(atA) || a.localeCompare(b));
      return Promise.resolve(mine.map(([placeId]) => placeId));
    },
    checkIn(userId, placeId, now) {
      checkIns.push({ userId, placeId, at: now.toISOString() });
      return Promise.resolve();
    },
    visits(userId) {
      const byPlace = new Map<string, { count: number; lastAt: string }>();
      for (const { placeId, at } of checkIns.filter((c) => c.userId === userId)) {
        const seen = byPlace.get(placeId);
        byPlace.set(placeId, {
          count: (seen?.count ?? 0) + 1,
          lastAt: seen && seen.lastAt > at ? seen.lastAt : at,
        });
      }
      const found = [...byPlace].map(([placeId, visit]) => ({ placeId, ...visit }));
      found.sort((a, b) => b.lastAt.localeCompare(a.lastAt) || a.placeId.localeCompare(b.placeId));
      return Promise.resolve(found);
    },
    putReview(input, now) {
      const createdAt = now.toISOString();
      reviews.set(`${input.userId}/${input.placeId}`, { ...input, createdAt });
      return Promise.resolve();
    },
    reviews(placeId) {
      const found = [...reviews.values()].filter((r) => r.placeId === placeId);
      return Promise.resolve(
        found.toSorted(newestFirst).map(({ userId, stars, text, createdAt }) => ({
          userId,
          displayName: nameOf(userId),
          stars,
          text,
          createdAt,
        })),
      );
    },
    createPost(input, now) {
      const row = { ...input, id: randomUUID(), createdAt: now.toISOString() };
      posts.push(row);
      return Promise.resolve(postView(row, input.authorId));
    },
    post(id, viewerId) {
      const row = posts.find((p) => p.id === id);
      return Promise.resolve(row && postView(row, viewerId));
    },
    posts(viewerId, status) {
      const found = posts.filter((p) =>
        status ? p.status === status : p.status === "approved" || p.authorId === viewerId,
      );
      return Promise.resolve(
        found
          .toSorted(newestFirst)
          .slice(0, 100)
          .map((p) => postView(p, viewerId)),
      );
    },
    decidePost(id, status) {
      const row = posts.find((p) => p.id === id && p.status === "pending");
      if (row) row.status = status;
      return Promise.resolve(row !== undefined);
    },
    setLike(postId, userId, liked) {
      if (liked) setOf(likes, postId).add(userId);
      else likes.get(postId)?.delete(userId);
      return Promise.resolve();
    },
    addComment(postId, userId, text, now) {
      const comment = {
        id: randomUUID(),
        authorName: nameOf(userId),
        text,
        createdAt: now.toISOString(),
      };
      comments.push({ ...comment, postId });
      return Promise.resolve(comment);
    },
    comments(postId) {
      const found = comments.filter((c) => c.postId === postId);
      return Promise.resolve(
        found.map(({ id, authorName, text, createdAt }) => ({ id, authorName, text, createdAt })),
      );
    },
    companionAbout(userId) {
      return Promise.resolve(companions.get(userId));
    },
    setCompanion(userId, about) {
      if (about === null) companions.delete(userId);
      else companions.set(userId, about);
      return Promise.resolve();
    },
    companionsFor(userId) {
      const found = users().flatMap((u) => {
        const about = companions.get(u.id);
        const apart = blocks.get(userId)?.has(u.id) || blocks.get(u.id)?.has(userId);
        if (u.id === userId || about === undefined || apart) return [];
        return [{ userId: u.id, displayName: u.displayName, about, interests: [...u.interests] }];
      });
      return Promise.resolve(found.toSorted((a, b) => (a.userId < b.userId ? -1 : 1)));
    },
    setBlock(userId, blockedId, blocked) {
      if (blocked) setOf(blocks, userId).add(blockedId);
      else blocks.get(userId)?.delete(blockedId);
      return Promise.resolve();
    },
    blocked(userId) {
      const found = [...(blocks.get(userId) ?? [])].sort();
      return Promise.resolve(found.map((id) => ({ userId: id, displayName: nameOf(id) })));
    },
    createCompanionReport(input, now) {
      companionReports.push({
        ...input,
        id: randomUUID(),
        reportedName: nameOf(input.reportedId),
        createdAt: now.toISOString(),
      });
      return Promise.resolve();
    },
    companionReports() {
      return Promise.resolve(structuredClone(companionReports.toSorted(newestFirst)));
    },
  };
}
