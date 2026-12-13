import { fail, type Tool, type ToolContext, type ToolResult } from "./define.ts";
import { getMenu } from "./get-menu.ts";
import { getProfile } from "./get-profile.ts";

export type { ToolContext, ToolResult } from "./define.ts";

const TOOLS = new Map<string, Tool>([getProfile, getMenu].map((tool) => [tool.name, tool]));

export function runTool(ctx: ToolContext, tool: string, args: unknown): ToolResult {
  const found = TOOLS.get(tool);
  if (!found) return fail(`unknown tool "${tool}"`);
  if (typeof args === "string") return fail(`${tool}: the arguments are not valid JSON`);
  return found.invoke(ctx, args);
}
