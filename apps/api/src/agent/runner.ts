import { z } from "zod";
import type { AgentWarning, RunLog, ToolName } from "../shared/types.ts";
import type { ModelClient, ModelReply } from "./model.ts";
import { runTool, type ToolContext } from "./tools/index.ts";

export const LIMITS = { toolCalls: 12, repairRounds: 2, seconds: 90 } as const;

export class LimitReached extends Error {
  readonly warning: AgentWarning;
  constructor(warning: AgentWarning) {
    super(warning.detail);
    this.warning = warning;
  }
}

export function emptyRun(): RunLog {
  return {
    toolCalls: [],
    repairRounds: 0,
    seconds: 0,
    rounds: [],
    prompts: [],
    usage: { inputTokens: 0, outputTokens: 0 },
  };
}

type RunnerDeps = { ctx: ToolContext; model: ModelClient; now: () => number; previous?: RunLog };

export function createRunner({ ctx, model, now, previous }: RunnerDeps) {
  const log = structuredClone(previous ?? emptyRun());
  const before = log.seconds;
  const startedAt = now();
  const elapsed = () => before + (now() - startedAt) / 1000;
  const timeLimit = () =>
    new LimitReached({
      code: "time-limit",
      detail: `the run took more than ${LIMITS.seconds} seconds`,
    });
  const checkTime = () => {
    if (elapsed() > LIMITS.seconds) throw timeLimit();
  };

  return {
    log,
    tool(tool: ToolName, args: Record<string, unknown>): unknown {
      checkTime();
      if (log.toolCalls.length >= LIMITS.toolCalls) {
        throw new LimitReached({
          code: "tool-limit",
          detail: `the run used all ${LIMITS.toolCalls} tool calls`,
        });
      }
      log.toolCalls.push({ seq: log.toolCalls.length + 1, tool, args });
      const result = runTool(ctx, tool, args);
      if (!result.ok) throw new Error(result.error);
      return result.value;
    },
    async ask<S extends z.ZodType>(schema: S, system: string, prompt: string) {
      checkTime();
      log.prompts.push(prompt);
      let reply: ModelReply;
      try {
        reply = await model.complete({
          system,
          prompt,
          schema: z.toJSONSchema(schema),
          timeoutMs: Math.max(0, Math.round((LIMITS.seconds - elapsed()) * 1000)),
        });
      } catch (error) {
        if (elapsed() >= LIMITS.seconds) throw timeLimit();
        throw error;
      }
      log.usage.inputTokens += reply.usage.inputTokens;
      log.usage.outputTokens += reply.usage.outputTokens;
      checkTime();
      let json: unknown;
      try {
        json = JSON.parse(reply.text);
      } catch {
        throw new Error("the model's reply is not JSON");
      }
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new Error(`the model's reply has the wrong shape: ${z.prettifyError(parsed.error)}`);
      }
      return parsed.data;
    },
    finish(): RunLog {
      log.seconds = Math.round(elapsed() * 10) / 10;
      return log;
    },
  };
}

export type Runner = ReturnType<typeof createRunner>;
