import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { createAgent } from "./agent/agent.ts";
import { createAnthropicModel, modelConfig } from "./agent/anthropic.ts";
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

// No key, no agent: proposals answer 503, everything else works.
const config = modelConfig(process.env);
if (!config) console.warn("ANTHROPIC_API_KEY is not set: the planner is unavailable.");
const agent = config
  ? createAgent({
      data,
      model: createAnthropicModel({
        client: new Anthropic({ apiKey: config.apiKey }),
        model: config.model,
      }),
      now: Date.now,
    })
  : undefined;

createApp(undefined, {
  webRoot: existsSync(webRoot) ? webRoot : undefined,
  data,
  store,
  agent,
  publicUrl: process.env.PUBLIC_URL,
}).listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
