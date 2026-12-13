import type { Dataset } from "../../data/dataset.ts";
import { priceStops } from "../../rules/index.ts";
import type { Stop, TripRequest } from "../../shared/types.ts";
import { defineTool, fail, ok, stopsArgs, toStops } from "./define.ts";

function unknownIn(stops: readonly Stop[], trip: TripRequest, data: Dataset) {
  const members = new Set(trip.members.map((member) => member.id));
  for (const line of stops.flatMap((stop) => stop.items)) {
    if (!data.menuItem(line.item)) return `unknown item "${line.item}"`;
    const outsider = line.for.find((who) => !members.has(who));
    if (outsider !== undefined) return `unknown member "${outsider}"`;
  }
  return null;
}

export const computeCost = defineTool("compute_cost", stopsArgs, ({ trip, data }, args) => {
  const stops = toStops(trip, args.stops);
  const problem = unknownIn(stops, trip, data);
  if (problem) return fail(`compute_cost: ${problem}`);
  const { budgetVnd, totalVnd, members } = priceStops(stops, trip, data);
  return ok({
    budgetVnd,
    totalVnd,
    members: members.map(({ userId, spentVnd, limitVnd }) => ({
      member: userId,
      spentVnd,
      limitVnd,
    })),
  });
});
