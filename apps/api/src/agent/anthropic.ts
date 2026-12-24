import type Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import type { ModelClient } from "./model.ts";

const DEFAULT_MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 16000;

export function modelConfig(env: Readonly<Record<string, string | undefined>>) {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  return { apiKey, model: env.ANTHROPIC_MODEL || DEFAULT_MODEL };
}

export function createAnthropicModel({
  client,
  model,
}: {
  client: Anthropic;
  model: string;
}): ModelClient {
  return {
    name: model,
    async complete({ system, prompt, schema, timeoutMs }) {
      const response = await client.messages.create(
        {
          model,
          max_tokens: MAX_TOKENS,
          system,
          messages: [{ role: "user", content: prompt }],
          output_config: {
            effort: "low",
            format: jsonSchemaOutputFormat(schema as { type: "object" }),
          },
        },
        { timeout: timeoutMs, maxRetries: 0 },
      );
      if (response.stop_reason === "refusal") throw new Error("the model refused the request");
      if (response.stop_reason === "max_tokens") throw new Error("the model's reply was cut off");
      return {
        text: response.content
          .flatMap((block) => (block.type === "text" ? [block.text] : []))
          .join(""),
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        },
      };
    },
  };
}
