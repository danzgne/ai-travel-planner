import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { createAnthropicModel, modelConfig } from "../../src/agent/anthropic.ts";

type Call = { body: Record<string, unknown>; options: Record<string, unknown> };

function fakeClient(reply: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const client = {
    messages: {
      create(body: Record<string, unknown>, options: Record<string, unknown>) {
        calls.push({ body, options });
        return Promise.resolve({
          content: [{ type: "text", text: '{"places":[]}' }],
          stop_reason: "end_turn",
          usage: { input_tokens: 120, output_tokens: 30 },
          ...reply,
        });
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

const request = {
  system: "Score places.",
  prompt: '{"places":[]}',
  schema: {
    type: "object",
    properties: { places: { type: "array", items: { type: "string" } } },
    required: ["places"],
  },
  timeoutMs: 42000,
};

describe("createAnthropicModel", () => {
  it("sends one prompt with the system text and a JSON schema format, and returns text and usage", async () => {
    const { client, calls } = fakeClient();
    const model = createAnthropicModel({ client, model: "claude-haiku-5-5" });
    expect(await model.complete(request)).toEqual({
      text: '{"places":[]}',
      usage: { inputTokens: 120, outputTokens: 30 },
    });
    const [call] = calls;
    expect(call?.body).toMatchObject({
      model: "claude-haiku-5-5",
      system: "Score places.",
      messages: [{ role: "user", content: '{"places":[]}' }],
      output_config: { format: { type: "json_schema", schema: { type: "object" } } },
    });
  });

  it("gives the request the time left and no retries, so it cannot outlive the run", async () => {
    const { client, calls } = fakeClient();
    await createAnthropicModel({ client, model: "claude-haiku-5-5" }).complete(request);
    expect(calls[0]?.options).toEqual({ timeout: 42000, maxRetries: 0 });
  });

  it("joins the text blocks and skips thinking blocks", async () => {
    const { client } = fakeClient({
      content: [
        { type: "thinking", thinking: "", signature: "x" },
        { type: "text", text: '{"places":' },
        { type: "text", text: "[]}" },
      ],
    });
    const reply = await createAnthropicModel({ client, model: "claude-haiku-5-5" }).complete(
      request,
    );
    expect(reply.text).toBe('{"places":[]}');
  });

  it("fails on a refusal or a reply cut off at max_tokens", async () => {
    const refused = fakeClient({ stop_reason: "refusal" }).client;
    await expect(
      createAnthropicModel({ client: refused, model: "claude-haiku-5-5" }).complete(request),
    ).rejects.toThrow(/refused/);
    const cut = fakeClient({ stop_reason: "max_tokens" }).client;
    await expect(
      createAnthropicModel({ client: cut, model: "claude-haiku-5-5" }).complete(request),
    ).rejects.toThrow(/cut off/);
  });
});

describe("modelConfig", () => {
  it("is null without a key, so the agent can answer that it is unavailable", () => {
    expect(modelConfig({})).toBeNull();
    expect(modelConfig({ ANTHROPIC_API_KEY: "" })).toBeNull();
  });

  it("uses ANTHROPIC_MODEL, or claude-haiku-5-5 when it is empty", () => {
    expect(modelConfig({ ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "claude-sonnet-5-5" })).toEqual({
      apiKey: "k",
      model: "claude-sonnet-5-5",
    });
    expect(modelConfig({ ANTHROPIC_API_KEY: "k", ANTHROPIC_MODEL: "" })).toEqual({
      apiKey: "k",
      model: "claude-haiku-5-5",
    });
  });
});
