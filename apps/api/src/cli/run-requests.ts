import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { createAgent } from "../agent/agent.ts";
import { createAnthropicModel, modelConfig } from "../agent/anthropic.ts";
import { planRequest, tripFromEvalRequest } from "../agent/batch.ts";
import { loadDataset } from "../data/dataset.ts";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    requests: { type: "string" },
    out: { type: "string" },
  },
});
if (!values.data || !values.requests || !values.out) {
  console.error("usage: npm run agent:run -- --data <dir> --requests <file.jsonl> --out <dir>");
  process.exit(2);
}
const config = modelConfig(process.env);
if (!config) {
  console.error("ANTHROPIC_API_KEY is not set");
  process.exit(2);
}

const data = await loadDataset(resolve(values.data));
const model = createAnthropicModel({
  client: new Anthropic({ apiKey: config.apiKey }),
  model: config.model,
});
const agent = createAgent({ data, model, now: () => Date.now() });

const plans: string[] = [];
const toolLog: string[] = [];
const usage = { inputTokens: 0, outputTokens: 0 };
const lines = readFileSync(resolve(values.requests), "utf8")
  .split("\n")
  .filter((l) => l.trim());
for (const line of lines) {
  const trip = tripFromEvalRequest(JSON.parse(line));
  const result = await planRequest(agent, data, trip);
  if (!result.ok) {
    console.log(`${trip.id}  no plan: ${result.error}`);
    continue;
  }
  plans.push(JSON.stringify(result.plan));
  toolLog.push(...result.toolLog.map((call) => JSON.stringify(call)));
  usage.inputTokens += result.usage.inputTokens;
  usage.outputTokens += result.usage.outputTokens;
  console.log(
    `${trip.id}  ${result.plan.stops.length} stops  ${result.plan.toolCalls} calls  ` +
      `${result.plan.seconds} s  ${result.violations} violations  ` +
      `warning ${result.warning ?? "-"}  tokens ${result.usage.inputTokens}/${result.usage.outputTokens}`,
  );
}

const out = resolve(values.out);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "plans.jsonl"), plans.map((l) => `${l}\n`).join(""));
writeFileSync(join(out, "tool-log.jsonl"), toolLog.map((l) => `${l}\n`).join(""));
writeFileSync(
  join(out, "usage.json"),
  `${JSON.stringify({ model: config.model, plans: plans.length, ...usage }, null, 2)}\n`,
);
console.log(
  `${plans.length}/${lines.length} plans, tokens in ${usage.inputTokens} out ${usage.outputTokens}`,
);
