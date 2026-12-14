import { randomBytes } from "node:crypto";
import pg from "pg";
import { createMemoryStore } from "../src/store/memory.ts";
import { createPgStore } from "../src/store/pg.ts";
import type { Store } from "../src/store/types.ts";

const url = process.env.TEST_DATABASE_URL;
const opened: { schema: string; close(): Promise<void> }[] = [];

export const stores: { name: string; make(): Promise<Store> }[] = [
  { name: "memory", make: () => Promise.resolve(createMemoryStore()) },
  ...(url
    ? [
        {
          name: "postgres",
          async make() {
            const schema = `t_${randomBytes(6).toString("hex")}`;
            const store = await createPgStore(url, { schema });
            opened.push({ schema, close: () => store.close() });
            return store;
          },
        },
      ]
    : []),
];

/** Closes every pool `make()` opened and drops its schema. Call from `afterAll`. */
export async function closeStores() {
  const done = opened.splice(0);
  await Promise.all(done.map((entry) => entry.close()));
  if (!url || done.length === 0) return;
  const admin = new pg.Pool({ connectionString: url, max: 1 });
  try {
    for (const { schema } of done) await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await admin.end();
  }
}
