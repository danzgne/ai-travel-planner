import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { createPgExtra } from "./extra-pg.ts";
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

const schemaSql = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const UNIQUE_VIOLATION = "23505";

/** A `date` stays the plain YYYY-MM-DD string: pg would make a Date at local midnight, a day off in UTC+7. */
type TypeId = Parameters<typeof pg.types.getTypeParser>[0];
const dateAsText = {
  getTypeParser: ((oid: TypeId, format?: "text" | "binary") => {
    if (oid === pg.types.builtins.DATE) return (value: string) => value;
    const parser = pg.types.getTypeParser(oid, format) as (value: string) => unknown;
    return parser;
  }) as typeof pg.types.getTypeParser,
};

type TripRow = {
  id: string;
  author_id: string;
  group_id: string | null;
  as_of: string;
  dates: string[];
  hours: { from: string; to: string };
  starting_point: string;
  amount_vnd: number | null;
};
const toTrip = (r: TripRow): StoredTrip => ({
  id: r.id,
  authorId: r.author_id,
  groupId: r.group_id,
  asOf: r.as_of,
  dates: r.dates,
  hours: r.hours,
  startingPoint: r.starting_point,
  amountVnd: r.amount_vnd,
});

type RunRow = { id: string; trip_id: string; log: StoredRun["log"] };
const toRun = (r: RunRow): StoredRun => ({ id: r.id, tripId: r.trip_id, log: r.log });

type ProposalRow = {
  id: string;
  trip_id: string;
  places: StoredProposal["places"];
  warning: StoredProposal["warning"];
  run_id: string;
  status: StoredProposal["status"];
  plan_id: string | null;
};
const toProposal = (r: ProposalRow): StoredProposal => ({
  id: r.id,
  tripId: r.trip_id,
  places: r.places,
  warning: r.warning,
  runId: r.run_id,
  status: r.status,
  planId: r.plan_id,
});

type PlanRow = {
  id: string;
  trip_id: string;
  author_id: string;
  revision: number;
  stops: StoredPlan["stops"];
  warning: StoredPlan["warning"];
  run_id: string | null;
  saved_revision: number | null;
  saved_at: Date | null;
  co_editing: boolean;
  edited_by: string | null;
};
const toPlan = (r: PlanRow): StoredPlan => ({
  id: r.id,
  tripId: r.trip_id,
  authorId: r.author_id,
  revision: r.revision,
  stops: r.stops,
  warning: r.warning,
  runId: r.run_id,
  savedRevision: r.saved_revision,
  savedAt: r.saved_at ? r.saved_at.toISOString() : null,
  coEditing: r.co_editing,
  editedBy: r.edited_by,
});

const json = (value: unknown) => (value === null ? null : JSON.stringify(value));

function inserted<T>(rows: T[]): T {
  const row = rows[0];
  if (!row) throw new Error("Insert returned no row");
  return row;
}

type UserRow = {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  interests: string[];
};

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  displayName: row.display_name,
  interests: row.interests,
});

type GroupRow = { id: string; name: string; owner_id: string; total_vnd: number };
type MemberRow = {
  group_id: string;
  user_id: string;
  cap_vnd: number | null;
  display_name: string;
};

/** Adds the members, in join order, to `rows`, keeping the order of `rows`. */
async function withMembers(db: pg.Pool, rows: GroupRow[]): Promise<StoredGroup[]> {
  if (rows.length === 0) return [];
  const { rows: found } = await db.query<MemberRow>(
    `SELECT m.group_id, m.user_id, m.cap_vnd, u.display_name
     FROM group_members m JOIN users u ON u.id = m.user_id
     WHERE m.group_id = ANY($1) ORDER BY m.joined_at, m.user_id`,
    [rows.map((r) => r.id)],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    ownerId: r.owner_id,
    totalVnd: r.total_vnd,
    members: found
      .filter((m) => m.group_id === r.id)
      .map((m): Member => ({ userId: m.user_id, displayName: m.display_name, capVnd: m.cap_vnd })),
  }));
}

function storeOn(pool: pg.Pool): Store {
  return {
    ...createPgExtra(pool),
    async createUser({ email, passwordHash, displayName }) {
      try {
        const { rows } = await pool.query<UserRow>(
          `INSERT INTO users (id, email, password_hash, display_name)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [randomUUID(), email, passwordHash, displayName],
        );
        const row = rows[0];
        if (!row) throw new Error("Insert returned no row");
        return toUser(row);
      } catch (error) {
        if (error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION) return undefined;
        throw error;
      }
    },
    async userByEmail(email) {
      const { rows } = await pool.query<UserRow>("SELECT * FROM users WHERE email = $1", [email]);
      const row = rows[0];
      return row && ({ ...toUser(row), passwordHash: row.password_hash } satisfies UserWithHash);
    },
    async userById(id) {
      const { rows } = await pool.query<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
      const row = rows[0];
      return row && toUser(row);
    },
    async updateProfile(id, { displayName, interests }) {
      const { rows } = await pool.query<UserRow>(
        "UPDATE users SET display_name = $2, interests = $3 WHERE id = $1 RETURNING *",
        [id, displayName, interests],
      );
      const row = rows[0];
      return row && toUser(row);
    },
    async createSession(tokenHash, userId, expiresAt) {
      await pool.query(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
        [tokenHash, userId, expiresAt],
      );
    },
    async sessionUser(tokenHash, now) {
      const { rows } = await pool.query<{ user_id: string }>(
        "SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > $2",
        [tokenHash, now],
      );
      return rows[0]?.user_id;
    },
    async deleteSession(tokenHash) {
      await pool.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
    },
    async createGroup({ name, totalVnd, ownerId }) {
      const id = randomUUID();
      const client = await pool.connect();
      client.on("error", (e) => console.error("pg client error:", e.message));
      try {
        await client.query("BEGIN");
        await client.query(
          "INSERT INTO groups (id, name, owner_id, total_vnd) VALUES ($1, $2, $3, $4)",
          [id, name, ownerId, totalVnd],
        );
        await client.query("INSERT INTO group_members (group_id, user_id) VALUES ($1, $2)", [
          id,
          ownerId,
        ]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      const [created] = await withMembers(pool, [
        { id, name, owner_id: ownerId, total_vnd: totalVnd },
      ]);
      if (!created) throw new Error("Insert returned no row");
      return created;
    },
    async groupsOf(userId) {
      const { rows } = await pool.query<GroupRow>(
        `SELECT g.* FROM groups g JOIN group_members m ON m.group_id = g.id
         WHERE m.user_id = $1 ORDER BY g.created_at DESC, g.id DESC`,
        [userId],
      );
      return withMembers(pool, rows);
    },
    async group(id) {
      const { rows } = await pool.query<GroupRow>("SELECT * FROM groups WHERE id = $1", [id]);
      return (await withMembers(pool, rows))[0];
    },
    async updateGroup(id, { name, totalVnd }) {
      const { rows } = await pool.query<GroupRow>(
        `UPDATE groups SET name = COALESCE($2, name), total_vnd = COALESCE($3, total_vnd)
         WHERE id = $1 RETURNING *`,
        [id, name ?? null, totalVnd ?? null],
      );
      return (await withMembers(pool, rows))[0];
    },
    async isMember(groupId, userId) {
      const { rowCount } = await pool.query(
        "SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2",
        [groupId, userId],
      );
      return rowCount === 1;
    },
    async addMember(groupId, userId) {
      await pool.query(
        "INSERT INTO group_members (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [groupId, userId],
      );
    },
    async setCap(groupId, userId, capVnd) {
      await pool.query(
        "UPDATE group_members SET cap_vnd = $3 WHERE group_id = $1 AND user_id = $2",
        [groupId, userId, capVnd],
      );
    },
    async createInvite(tokenHash, groupId, expiresAt) {
      await pool.query(
        "INSERT INTO invites (token_hash, group_id, expires_at) VALUES ($1, $2, $3)",
        [tokenHash, groupId, expiresAt],
      );
    },
    async inviteGroup(tokenHash, now) {
      const { rows } = await pool.query<{ group_id: string }>(
        "SELECT group_id FROM invites WHERE token_hash = $1 AND expires_at > $2",
        [tokenHash, now],
      );
      return rows[0]?.group_id;
    },
    async createTrip(input) {
      const { rows } = await pool.query<TripRow>(
        `INSERT INTO trips (id, author_id, group_id, as_of, dates, hours, starting_point, amount_vnd)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [
          randomUUID(),
          input.authorId,
          input.groupId,
          input.asOf,
          json(input.dates),
          json(input.hours),
          input.startingPoint,
          input.amountVnd,
        ],
      );
      return toTrip(inserted(rows));
    },
    async trip(id) {
      const { rows } = await pool.query<TripRow>("SELECT * FROM trips WHERE id = $1", [id]);
      const row = rows[0];
      return row && toTrip(row);
    },
    async hasSavedPlan(tripId) {
      const { rowCount } = await pool.query(
        "SELECT 1 FROM plans WHERE trip_id = $1 AND saved_revision IS NOT NULL LIMIT 1",
        [tripId],
      );
      return rowCount === 1;
    },
    async createRun(tripId, log, id = randomUUID()) {
      const { rows } = await pool.query<RunRow>(
        "INSERT INTO runs (id, trip_id, log) VALUES ($1, $2, $3) RETURNING *",
        [id, tripId, json(log)],
      );
      return toRun(inserted(rows));
    },
    async run(id) {
      const { rows } = await pool.query<RunRow>("SELECT * FROM runs WHERE id = $1", [id]);
      const row = rows[0];
      return row && toRun(row);
    },
    async updateRun(id, log) {
      await pool.query("UPDATE runs SET log = $2 WHERE id = $1", [id, json(log)]);
    },
    async createProposal(input) {
      const { rows } = await pool.query<ProposalRow>(
        `INSERT INTO proposals (id, trip_id, places, warning, run_id, status)
         VALUES ($1, $2, $3, $4, $5, 'open') RETURNING *`,
        [randomUUID(), input.tripId, json(input.places), json(input.warning), input.runId],
      );
      return toProposal(inserted(rows));
    },
    async proposal(id) {
      const { rows } = await pool.query<ProposalRow>("SELECT * FROM proposals WHERE id = $1", [id]);
      const row = rows[0];
      return row && toProposal(row);
    },
    async claimProposal(id, now) {
      const staleBefore = new Date(now.getTime() - CLAIM_TTL_MS);
      const { rowCount } = await pool.query(
        `UPDATE proposals SET status = 'confirming', claimed_at = $2
         WHERE id = $1 AND (status = 'open' OR (status = 'confirming' AND claimed_at < $3))`,
        [id, now, staleBefore],
      );
      return rowCount === 1 ? "claimed" : "busy-or-done";
    },
    async releaseProposal(id) {
      const { rowCount } = await pool.query(
        "UPDATE proposals SET status = 'open', claimed_at = NULL WHERE id = $1 AND status = 'confirming'",
        [id],
      );
      return rowCount === 1;
    },
    async finishProposal(id, planId) {
      const { rowCount } = await pool.query(
        "UPDATE proposals SET status = 'confirmed', plan_id = $2, claimed_at = NULL WHERE id = $1 AND status = 'confirming'",
        [id, planId],
      );
      return rowCount === 1;
    },
    async createPlan(input) {
      const { rows } = await pool.query<PlanRow>(
        `INSERT INTO plans (id, trip_id, author_id, revision, stops, warning, run_id)
         VALUES ($1, $2, $3, 1, $4, $5, $6) RETURNING *`,
        [
          randomUUID(),
          input.tripId,
          input.authorId,
          json(input.stops),
          json(input.warning),
          input.runId,
        ],
      );
      return toPlan(inserted(rows));
    },
    async plan(id) {
      const { rows } = await pool.query<PlanRow>("SELECT * FROM plans WHERE id = $1", [id]);
      const row = rows[0];
      return row && toPlan(row);
    },
    async updatePlanStops(id, revision, stops, editedBy) {
      const { rows } = await pool.query<PlanRow>(
        `UPDATE plans SET stops = $3, revision = revision + 1, edited_by = $4
         WHERE id = $1 AND revision = $2 RETURNING *`,
        [id, revision, json(stops), editedBy ?? null],
      );
      if (rows[0]) return toPlan(rows[0]);
      const { rows: now } = await pool.query<{ revision: number }>(
        "SELECT revision FROM plans WHERE id = $1",
        [id],
      );
      return now[0] && { currentRevision: now[0].revision };
    },
    async setCoEditing(id, enabled) {
      const { rows } = await pool.query<PlanRow>(
        "UPDATE plans SET co_editing = $2 WHERE id = $1 RETURNING *",
        [id, enabled],
      );
      return rows[0] && toPlan(rows[0]);
    },
    async beginSave(id, now) {
      const staleBefore = new Date(now.getTime() - SAVE_LOCK_TTL_MS);
      const { rowCount } = await pool.query(
        "UPDATE plans SET saving_since = $2 WHERE id = $1 AND (saving_since IS NULL OR saving_since < $3)",
        [id, now, staleBefore],
      );
      return rowCount === 1;
    },
    async finishSave(id, revision, response, savedAt) {
      const client = await pool.connect();
      client.on("error", (e) => console.error("pg client error:", e.message));
      try {
        await client.query("BEGIN");
        const { rowCount } = await client.query(
          `UPDATE plans SET saved_revision = $2, saved_at = $3, saving_since = NULL
           WHERE id = $1 AND revision = $2 AND saving_since IS NOT NULL`,
          [id, revision, savedAt],
        );
        if (rowCount !== 1) {
          await client.query("ROLLBACK");
          return false;
        }
        await client.query(
          "INSERT INTO plan_saves (plan_id, revision, response) VALUES ($1, $2, $3)",
          [id, revision, json(response)],
        );
        await client.query("COMMIT");
        return true;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async abortSave(id) {
      await pool.query("UPDATE plans SET saving_since = NULL WHERE id = $1", [id]);
    },
    async savedResponse(id, revision) {
      const { rows } = await pool.query<{ response: SavedPlan }>(
        "SELECT response FROM plan_saves WHERE plan_id = $1 AND revision = $2",
        [id, revision],
      );
      return rows[0]?.response;
    },
    async lastSaved(id) {
      const { rows } = await pool.query<{ response: SavedPlan }>(
        `SELECT s.response FROM plans p JOIN plan_saves s
         ON s.plan_id = p.id AND s.revision = p.saved_revision WHERE p.id = $1`,
        [id],
      );
      return rows[0]?.response;
    },
    async savedPlansOfGroup(groupId) {
      const { rows } = await pool.query<{ response: SavedPlan }>(
        `SELECT s.response FROM plans p
         JOIN trips t ON t.id = p.trip_id
         JOIN plan_saves s ON s.plan_id = p.id AND s.revision = p.saved_revision
         WHERE t.group_id = $1 ORDER BY p.saved_at DESC, p.id`,
        [groupId],
      );
      return rows.map((r) => r.response);
    },
  };
}

/** `schema` (tests) is created if missing and put on the search_path of every connection. */
export async function createPgStore(
  url: string,
  options: { schema?: string } = {},
): Promise<Store & { close(): Promise<void> }> {
  const { schema } = options;
  if (schema !== undefined && !/^[a-z_][a-z0-9_]*$/.test(schema)) {
    throw new Error("Invalid schema name");
  }
  if (schema) {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    try {
      await admin.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
    } finally {
      await admin.end();
    }
  }
  // A startup option, so no connection ever runs a query before its search_path is set.
  const pool = new pg.Pool({
    connectionString: url,
    types: dateAsText,
    max: 5,
    connectionTimeoutMillis: 10_000,
    ...(schema && { options: `-c search_path=${schema}` }),
  });
  // An idle client dropped by the server must not become an uncaught exception.
  pool.on("error", (error) => console.error("pg pool error:", error.message));
  try {
    await pool.query(schemaSql);
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { ...storeOn(pool), close: () => pool.end() };
}
