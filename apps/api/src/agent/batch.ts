import { z } from "zod";
import type { Dataset } from "../data/dataset.ts";
import { priceStops } from "../rules/price.ts";
import type { Agent, AgentWarning, Stop, TripRequest } from "../shared/types.ts";

const evalRequest = z.object({
  id: z.string(),
  asOf: z.string(),
  dates: z.array(z.string()),
  hours: z.object({ from: z.string(), to: z.string() }),
  startingPoint: z.string(),
  budget: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("individual"), amount: z.number() }),
    z.object({
      kind: z.literal("group"),
      total: z.number(),
      members: z.array(z.object({ id: z.string(), cap: z.number().nullish() })),
    }),
  ]),
  interests: z.record(z.string(), z.array(z.string())),
});

export function tripFromEvalRequest(json: unknown): TripRequest {
  const parsed = evalRequest.safeParse(json);
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error));
  const { budget, ...rest } = parsed.data;
  return budget.kind === "individual"
    ? {
        ...rest,
        members: [{ id: "me", capVnd: null }],
        budget: { kind: "individual", amountVnd: budget.amount },
      }
    : {
        ...rest,
        members: budget.members.map((m) => ({ id: m.id, capVnd: m.cap ?? null })),
        budget: { kind: "group", totalVnd: budget.total },
      };
}

export type EvalPlan = {
  requestId: string;
  stops: Stop[];
  perPersonCost: Record<string, number>;
  toolCalls: number;
  seconds: number;
};

export type PlannedRequest =
  | {
      ok: true;
      plan: EvalPlan;
      toolLog: { requestId: string; seq: number; tool: string; args: unknown }[];
      usage: { inputTokens: number; outputTokens: number };
      warning: AgentWarning["code"] | null;
      violations: number;
    }
  | { ok: false; error: string };

export async function planRequest(
  agent: Agent,
  data: Dataset,
  trip: TripRequest,
): Promise<PlannedRequest> {
  try {
    const proposal = await agent.propose(trip);
    const result = await agent.schedule(trip, proposal, { pinned: [], removed: [] });
    if (!result.ok) {
      return { ok: false, error: `could not schedule ${result.unschedulablePins.join(", ")}` };
    }
    const { stops, run, warning, violations } = result.draft;
    const spending = priceStops(stops, trip, data);
    return {
      ok: true,
      plan: {
        requestId: trip.id,
        stops,
        perPersonCost: Object.fromEntries(spending.members.map((m) => [m.userId, m.spentVnd])),
        toolCalls: run.toolCalls.length,
        seconds: run.seconds,
      },
      toolLog: run.toolCalls.map((call) => ({ requestId: trip.id, ...call })),
      usage: run.usage,
      warning: warning?.code ?? null,
      violations: violations.length,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
