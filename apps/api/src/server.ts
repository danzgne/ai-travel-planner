import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { loadDataset } from "./data/dataset.ts";
import { createMemoryStore } from "./store/memory.ts";
import { createPgStore } from "./store/pg.ts";

const dataDir = fileURLToPath(new URL("../../../data", import.meta.url));
const data = await loadDataset(dataDir);
const port = Number(process.env.PORT ?? 3000);
const webRoot = fileURLToPath(new URL("../../web/dist", import.meta.url));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  console.warn("DATABASE_URL is not set: accounts are kept in memory and lost on restart.");
const store = databaseUrl ? await createPgStore(databaseUrl) : createMemoryStore();

createApp(undefined, {
  webRoot: existsSync(webRoot) ? webRoot : undefined,
  data,
  store,
  publicUrl: process.env.PUBLIC_URL,
}).listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
