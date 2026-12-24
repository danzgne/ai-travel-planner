import { randomUUID } from "node:crypto";
import type pg from "pg";
import type {
  CompanionReport,
  ExtraStore,
  LogLine,
  PostComment,
  Role,
  StopReport,
  StoredPost,
} from "./extra-types.ts";

/** Timestamps come back as Date; the store speaks ISO strings. */
type Row<T, Dates extends keyof T> = Omit<T, Dates> & Record<Dates, Date>;
const isoCreated = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});
function only<T>(rows: T[]): T {
  const row = rows[0];
  if (!row) throw new Error("The query returned no row");
  return row;
}

const REPORT = `r.id, r.plan_id AS "planId", r.run_id AS "runId", r.reporter_id AS "reporterId",
  r.place_id AS "placeId", r.date, r.kind, r.note, r.created_at AS "createdAt"`;

/** $1 is the viewer. */
const POST = `SELECT p.id, p.author_id AS "authorId", u.display_name AS "authorName", p.kind, p.text,
  p.place_id AS "placeId", p.status, p.created_at AS "createdAt",
  (SELECT count(*)::int FROM post_likes l WHERE l.post_id = p.id) AS likes,
  EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = $1) AS liked,
  (SELECT count(*)::int FROM post_comments c WHERE c.post_id = p.id) AS comments
  FROM posts p JOIN users u ON u.id = p.author_id`;

export function createPgExtra(pool: pg.Pool): ExtraStore {
  const post = async (id: string, viewerId: string) => {
    const { rows } = await pool.query<Row<StoredPost, "createdAt">>(`${POST} WHERE p.id = $2`, [
      viewerId,
      id,
    ]);
    return rows[0] && isoCreated(rows[0]);
  };

  return {
    async roleOf(userId) {
      const { rows } = await pool.query<{ role: Role }>("SELECT role FROM users WHERE id = $1", [
        userId,
      ]);
      return rows[0]?.role;
    },
    async setRole(email, role) {
      const { rowCount } = await pool.query("UPDATE users SET role = $2 WHERE email = $1", [
        email,
        role,
      ]);
      return rowCount === 1;
    },
    async appendLogs(lines) {
      const rows = lines.map((line) => ({
        time: line.time,
        level: line.level,
        event: line.event,
        ids: Object.values(line.ids),
        line,
      }));
      await pool.query(
        `INSERT INTO log_lines (time, level, event, ids, line)
         SELECT (r->>'time')::timestamptz, r->>'level', r->>'event',
           ARRAY(SELECT jsonb_array_elements_text(r->'ids')), r->'line'
         FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS t(r, n) ORDER BY n`,
        [JSON.stringify(rows)],
      );
    },
    async logs({ id, events, level, since, limit }) {
      const { rows } = await pool.query<{ line: LogLine }>(
        `SELECT line FROM log_lines
         WHERE ($1::text IS NULL OR ids @> ARRAY[$1::text])
           AND ($2::text[] IS NULL OR event = ANY($2))
           AND ($3::text IS NULL OR level = $3)
           AND ($4::timestamptz IS NULL OR time >= $4)
         ORDER BY time DESC, seq DESC LIMIT $5`,
        [id ?? null, events ?? null, level ?? null, since ?? null, limit],
      );
      return rows.map((r) => r.line).reverse();
    },
    async createReport(input, now) {
      const { rows } = await pool.query<Row<StopReport, "createdAt">>(
        `INSERT INTO stop_reports AS r
           (id, plan_id, run_id, reporter_id, place_id, date, kind, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${REPORT}`,
        [
          randomUUID(),
          input.planId,
          input.runId,
          input.reporterId,
          input.placeId,
          input.date,
          input.kind,
          input.note,
          now,
        ],
      );
      return isoCreated(only(rows));
    },
    async reports({ userId, runId } = {}) {
      const { rows } = await pool.query<Row<StopReport, "createdAt">>(
        `SELECT ${REPORT} FROM stop_reports r JOIN plans p ON p.id = r.plan_id
         WHERE ($1::uuid IS NULL OR r.reporter_id = $1 OR p.author_id = $1)
           AND ($2::uuid IS NULL OR r.run_id = $2)
         ORDER BY r.created_at DESC, r.id`,
        [userId ?? null, runId ?? null],
      );
      return rows.map(isoCreated);
    },
    async addWantToGo(userId, placeId, now) {
      await pool.query(
        `INSERT INTO want_to_go (user_id, place_id, created_at) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [userId, placeId, now],
      );
    },
    async removeWantToGo(userId, placeId) {
      await pool.query("DELETE FROM want_to_go WHERE user_id = $1 AND place_id = $2", [
        userId,
        placeId,
      ]);
    },
    async wantToGo(userId) {
      const { rows } = await pool.query<{ place_id: string }>(
        "SELECT place_id FROM want_to_go WHERE user_id = $1 ORDER BY created_at DESC, place_id",
        [userId],
      );
      return rows.map((r) => r.place_id);
    },
    async checkIn(userId, placeId, now) {
      await pool.query(
        "INSERT INTO check_ins (id, user_id, place_id, created_at) VALUES ($1, $2, $3, $4)",
        [randomUUID(), userId, placeId, now],
      );
    },
    async visits(userId) {
      const { rows } = await pool.query<{ placeId: string; count: number; lastAt: Date }>(
        `SELECT place_id AS "placeId", count(*)::int AS count, max(created_at) AS "lastAt"
         FROM check_ins WHERE user_id = $1 GROUP BY place_id ORDER BY 3 DESC, 1`,
        [userId],
      );
      return rows.map((r) => ({ ...r, lastAt: r.lastAt.toISOString() }));
    },
    async putReview({ userId, placeId, stars, text }, now) {
      await pool.query(
        `INSERT INTO reviews (user_id, place_id, stars, text, created_at)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (user_id, place_id)
         DO UPDATE SET stars = $3, text = $4, created_at = $5`,
        [userId, placeId, stars, text, now],
      );
    },
    async reviews(placeId) {
      const { rows } = await pool.query<{
        userId: string;
        displayName: string;
        stars: number;
        text: string;
        createdAt: Date;
      }>(
        `SELECT r.user_id AS "userId", u.display_name AS "displayName", r.stars, r.text,
           r.created_at AS "createdAt"
         FROM reviews r JOIN users u ON u.id = r.user_id
         WHERE r.place_id = $1 ORDER BY r.created_at DESC, r.user_id`,
        [placeId],
      );
      return rows.map(isoCreated);
    },
    async createPost({ authorId, kind, text, placeId, status }, now) {
      const id = randomUUID();
      await pool.query(
        `INSERT INTO posts (id, author_id, kind, text, place_id, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, authorId, kind, text, placeId, status, now],
      );
      const created = await post(id, authorId);
      if (!created) throw new Error("The post was not stored");
      return created;
    },
    post,
    async posts(viewerId, status) {
      const { rows } = await pool.query<Row<StoredPost, "createdAt">>(
        `${POST} WHERE CASE WHEN $2::text IS NULL
           THEN p.status = 'approved' OR p.author_id = $1 ELSE p.status = $2 END
         ORDER BY p.created_at DESC, p.id LIMIT 100`,
        [viewerId, status ?? null],
      );
      return rows.map(isoCreated);
    },
    async decidePost(id, status) {
      const { rowCount } = await pool.query(
        "UPDATE posts SET status = $2 WHERE id = $1 AND status = 'pending'",
        [id, status],
      );
      return rowCount === 1;
    },
    async setLike(postId, userId, liked) {
      await pool.query(
        liked
          ? "INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
          : "DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2",
        [postId, userId],
      );
    },
    async addComment(postId, userId, text, now) {
      const { rows } = await pool.query<Row<PostComment, "createdAt">>(
        `WITH added AS (
           INSERT INTO post_comments (id, post_id, user_id, text, created_at)
           VALUES ($1, $2, $3, $4, $5) RETURNING *
         ) SELECT a.id, u.display_name AS "authorName", a.text, a.created_at AS "createdAt"
           FROM added a JOIN users u ON u.id = a.user_id`,
        [randomUUID(), postId, userId, text, now],
      );
      return isoCreated(only(rows));
    },
    async comments(postId) {
      const { rows } = await pool.query<Row<PostComment, "createdAt">>(
        `SELECT c.id, u.display_name AS "authorName", c.text, c.created_at AS "createdAt"
         FROM post_comments c JOIN users u ON u.id = c.user_id
         WHERE c.post_id = $1 ORDER BY c.created_at, c.id`,
        [postId],
      );
      return rows.map(isoCreated);
    },
    async companionAbout(userId) {
      const { rows } = await pool.query<{ about: string }>(
        "SELECT about FROM companions WHERE user_id = $1",
        [userId],
      );
      return rows[0]?.about;
    },
    async setCompanion(userId, about) {
      if (about === null) {
        await pool.query("DELETE FROM companions WHERE user_id = $1", [userId]);
        return;
      }
      await pool.query(
        `INSERT INTO companions (user_id, about) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET about = $2`,
        [userId, about],
      );
    },
    async companionsFor(userId) {
      const { rows } = await pool.query<{
        userId: string;
        displayName: string;
        about: string;
        interests: string[];
      }>(
        `SELECT u.id AS "userId", u.display_name AS "displayName", c.about, u.interests
         FROM companions c JOIN users u ON u.id = c.user_id
         WHERE u.id <> $1 AND NOT EXISTS (
           SELECT 1 FROM blocks b WHERE (b.user_id = $1 AND b.blocked_id = u.id)
             OR (b.user_id = u.id AND b.blocked_id = $1))
         ORDER BY u.id`,
        [userId],
      );
      return rows;
    },
    async setBlock(userId, blockedId, blocked) {
      await pool.query(
        blocked
          ? "INSERT INTO blocks (user_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
          : "DELETE FROM blocks WHERE user_id = $1 AND blocked_id = $2",
        [userId, blockedId],
      );
    },
    async blocked(userId) {
      const { rows } = await pool.query<{ userId: string; displayName: string }>(
        `SELECT u.id AS "userId", u.display_name AS "displayName"
         FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = $1 ORDER BY u.id`,
        [userId],
      );
      return rows;
    },
    async createCompanionReport({ reporterId, reportedId, reason }, now) {
      await pool.query(
        `INSERT INTO companion_reports (id, reporter_id, reported_id, reason, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), reporterId, reportedId, reason, now],
      );
    },
    async companionReports() {
      const { rows } = await pool.query<Row<CompanionReport, "createdAt">>(
        `SELECT r.id, r.reporter_id AS "reporterId", r.reported_id AS "reportedId",
           u.display_name AS "reportedName", r.reason, r.created_at AS "createdAt"
         FROM companion_reports r JOIN users u ON u.id = r.reported_id
         ORDER BY r.created_at DESC, r.id`,
      );
      return rows.map(isoCreated);
    },
  };
}
