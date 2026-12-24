export type ModelRequest = {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
};
export type ModelReply = { text: string; usage: { inputTokens: number; outputTokens: number } };
export type ModelClient = {
  /** The model id, for the logs and the cost of a call. */
  name?: string;
  complete(request: ModelRequest): Promise<ModelReply>;
};
