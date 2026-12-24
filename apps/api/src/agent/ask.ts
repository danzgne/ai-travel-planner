import { z } from "zod";
import { costMicroUsd } from "../obs/cost.ts";
import { errorText } from "../obs/logger.ts";
import type { ModelClient, ModelReply } from "./model.ts";

type Usage = ModelReply["usage"];
type Ask<S extends z.ZodType> = {
  schema: S;
  system: string;
  prompt: string;
  timeoutMs: number;
  /** Told once about the call, whether it worked or not. */
  observe?: (data: Record<string, unknown>) => void;
  /** Called with the tokens of a reply before its content is read. */
  onUsage?: (usage: Usage) => void;
};

const isTimeout = (error: unknown) =>
  error instanceof Error && /time(d)?[ -]?out/i.test(`${error.name} ${error.message}`);

/** One model call whose reply is JSON of `schema`, or an error. */
export async function askModel<S extends z.ZodType>(
  model: ModelClient,
  { schema, system, prompt, timeoutMs, observe, onUsage }: Ask<S>,
): Promise<z.output<S>> {
  const name = model.name ?? "unknown";
  const started = performance.now();
  const report = (outcome: string, usage?: Usage, error?: string) =>
    observe?.({
      model: name,
      durationMs: Math.round(performance.now() - started),
      ok: outcome === "ok",
      outcome,
      ...usage,
      ...(usage && { costMicroUsd: costMicroUsd(name, usage) }),
      ...(error && { error }),
    });

  let reply: ModelReply;
  try {
    reply = await model.complete({ system, prompt, schema: z.toJSONSchema(schema), timeoutMs });
  } catch (error) {
    report(isTimeout(error) ? "timeout" : "error", undefined, errorText(error));
    throw error;
  }
  let json: unknown;
  let parsed: z.ZodSafeParseResult<z.output<S>> | undefined;
  try {
    json = JSON.parse(reply.text);
    parsed = schema.safeParse(json);
  } catch {
    parsed = undefined;
  }
  report(parsed ? (parsed.success ? "ok" : "wrong-shape") : "not-json", reply.usage);
  onUsage?.(reply.usage);
  if (!parsed) throw new Error("the model's reply is not JSON");
  if (!parsed.success) {
    throw new Error(`the model's reply has the wrong shape: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
