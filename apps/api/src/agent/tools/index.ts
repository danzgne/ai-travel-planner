import { computeCost } from "./compute-cost.ts";
import { fail, type Tool, type ToolContext, type ToolResult } from "./define.ts";
import { getMenu } from "./get-menu.ts";
import { getProfile } from "./get-profile.ts";
import { getTravelTime } from "./get-travel-time.ts";
import { getWeather } from "./get-weather.ts";
import { searchPlaces } from "./search-places.ts";
import { validatePlan } from "./validate-plan.ts";

export type { ToolContext, ToolResult } from "./define.ts";

const TOOLS = new Map<string, Tool>(
  [getProfile, searchPlaces, getMenu, getTravelTime, getWeather, computeCost, validatePlan].map(
    (tool) => [tool.name, tool],
  ),
);

export function runTool(ctx: ToolContext, tool: string, args: unknown): ToolResult {
  const found = TOOLS.get(tool);
  if (!found) return fail(`unknown tool "${tool}"`);
  if (typeof args === "string") return fail(`${tool}: the arguments are not valid JSON`);
  return found.invoke(ctx, args);
}
