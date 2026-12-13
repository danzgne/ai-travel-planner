export type ModelRequest = {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
};
export type ModelReply = { text: string; usage: { inputTokens: number; outputTokens: number } };
export type ModelClient = { complete(request: ModelRequest): Promise<ModelReply> };
