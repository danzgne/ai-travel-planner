import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { createAgent } from "./agent/agent.ts";
import { createAnthropicModel, modelConfig } from "./agent/anthropic.ts";
import { createApp } from "./app.ts";
import { loadDataset } from "./data/dataset.ts";
import { createMemoryStore } from "./store/memory.ts";
import { createPgStore } from "./store/pg.ts";
import { createLiveRain, withLiveRain } from "./weather/live.ts";

const dataDir = fileURLToPath(new URL("../../../data", import.meta.url));
const frozen = await loadDataset(dataDir);
// The rain rule follows the live Open-Meteo forecast; LIVE_WEATHER=off keeps the data folder.
const liveWeather = process.env.LIVE_WEATHER !== "off";
const live = createLiveRain({ fetch });
const data = liveWeather ? withLiveRain(frozen, live) : frozen;
if (liveWeather) {
  await live.refresh();
  setInterval(() => void live.refresh(), 3_600_000).unref();
}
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

createApp({
  webRoot: existsSync(webRoot) ? webRoot : undefined,
  data,
  store,
  agent,
  publicUrl: process.env.PUBLIC_URL,
}).listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
