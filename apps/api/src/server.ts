import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { createAgent } from "./agent/agent.ts";
import { createAnthropicModel, modelConfig } from "./agent/anthropic.ts";
import { createApp } from "./app.ts";
import { loadDataset } from "./data/dataset.ts";
import { createAlertWatcher, webhookNotifier } from "./obs/alerts.ts";
import { createLogger } from "./obs/logger.ts";
import { readCommit } from "./obs/version.ts";
import { createMatcher } from "./social/matcher.ts";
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
  setInterval(() => void live.refresh(), 600_000).unref();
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
const model = config
  ? createAnthropicModel({
      client: new Anthropic({ apiKey: config.apiKey }),
      model: config.model,
    })
  : undefined;
const agent = model ? createAgent({ data, model, now: Date.now }) : undefined;

const now = () => new Date();
const logger = createLogger({ store, now, write: (line) => console.log(line) });
const webhook = process.env.ALERT_WEBHOOK_URL;
const alerts = createAlertWatcher({
  store,
  logger,
  now,
  notify: webhook ? webhookNotifier(webhook) : undefined,
});
// A run checks the alert as it ends; this also resolves it when no run follows.
setInterval(() => void alerts.check(), 300_000).unref();
const commit = readCommit(process.env);
const spendCapUsd = Number(process.env.MODEL_SPEND_CAP_USD) || undefined;

createApp({
  webRoot: existsSync(webRoot) ? webRoot : undefined,
  data,
  store,
  agent,
  publicUrl: process.env.PUBLIC_URL,
  logger,
  alerts,
  matcher: createMatcher(model),
  commit,
  spendCapUsd,
}).listen(port, () => {
  logger.log("info", "server.started", {}, { port, commit, model: config?.model ?? "none" });
});

// Render sends SIGTERM before a new release takes over: keep the last lines.
process.once("SIGTERM", () => {
  logger.log("info", "server.stopping");
  void logger.flush().finally(() => process.exit(0));
});
