import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import type { Member, Store, StoredGroup, User, UserWithHash } from "./types.ts";

const schemaSql = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const UNIQUE_VIOLATION = "23505";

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
    max: 5,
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
