import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import type { Store, User, UserWithHash } from "./types.ts";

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
