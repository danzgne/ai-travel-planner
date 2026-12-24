import { z } from "zod";
import type { AgentWarning, RunLog, RunObserver, ToolName } from "../shared/types.ts";
import type { ModelClient } from "./model.ts";
import { askModel } from "./ask.ts";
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

type RunnerDeps = {
  ctx: ToolContext;
  model: ModelClient;
  now: () => number;
  previous?: RunLog;
  observe?: RunObserver;
};

export function createRunner({ ctx, model, now, previous, observe }: RunnerDeps) {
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

  /** Milliseconds of agent time so far, over both halves of the run. */
  const startMs = () => Math.round(elapsed() * 1000);

  return {
    log,
    observe(event: Parameters<RunObserver>[0], data: Record<string, unknown>) {
      observe?.(event, { startMs: startMs(), ...data });
    },
    tool(tool: ToolName, args: Record<string, unknown>): unknown {
      checkTime();
      if (log.toolCalls.length >= LIMITS.toolCalls) {
        throw new LimitReached({
          code: "tool-limit",
          detail: `the run used all ${LIMITS.toolCalls} tool calls`,
        });
      }
      log.toolCalls.push({ seq: log.toolCalls.length + 1, tool, args });
      const step = { startMs: startMs(), seq: log.toolCalls.length, tool };
      const started = performance.now();
      const result = runTool(ctx, tool, args);
      observe?.("tool.call", {
        ...step,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        ok: result.ok,
        ...(!result.ok && { error: result.error }),
      });
      if (!result.ok) throw new Error(result.error);
      return result.value;
    },
    async ask<S extends z.ZodType>(schema: S, system: string, prompt: string) {
      checkTime();
      log.prompts.push(prompt);
      const step = { startMs: startMs() };
      try {
        const reply = await askModel(model, {
          schema,
          system,
          prompt,
          timeoutMs: Math.max(0, Math.round((LIMITS.seconds - elapsed()) * 1000)),
          observe: (data) => observe?.("model.call", { ...step, ...data }),
          onUsage(usage) {
            log.usage.inputTokens += usage.inputTokens;
            log.usage.outputTokens += usage.outputTokens;
            checkTime();
          },
        });
        return reply;
      } catch (error) {
        if (!(error instanceof LimitReached) && elapsed() >= LIMITS.seconds) throw timeLimit();
        throw error;
      }
    },
    finish(): RunLog {
      log.seconds = Math.round(elapsed() * 10) / 10;
      return log;
    },
  };
}

export type Runner = ReturnType<typeof createRunner>;
