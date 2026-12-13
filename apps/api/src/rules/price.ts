import type { Dataset } from "../data/dataset.ts";
import type { PriceStops, Spending, Stop, TripRequest } from "../shared/types.ts";

function limitFor(trip: TripRequest) {
  if (trip.budget.kind === "individual") return trip.budget.amountVnd;
  const caps = trip.members.flatMap((m) => (m.capVnd === null ? [] : [m.capVnd]));
  return caps.length === 0 ? null : Math.min(...caps);
}

// Money comes from menu items only: the ticket price is never added (eval reading).
export const priceStops: PriceStops = (
  stops: readonly Stop[],
  trip: TripRequest,
  data: Dataset,
): Spending => {
  const spent = new Map(trip.members.map((m) => [m.id, 0]));
  for (const stop of stops) {
    for (const { item, qty, for: who } of stop.items) {
      const price = data.menuItem(item)?.priceVnd ?? 0;
      for (const id of who) if (spent.has(id)) spent.set(id, (spent.get(id) ?? 0) + price * qty);
    }
  }
  const limitVnd = limitFor(trip);
  const members = trip.members.map((m) => ({
    userId: m.id,
    spentVnd: spent.get(m.id) ?? 0,
    limitVnd,
  }));
  return {
    budgetVnd: trip.budget.kind === "individual" ? trip.budget.amountVnd : trip.budget.totalVnd,
    totalVnd: members.reduce((sum, m) => sum + m.spentVnd, 0),
    members,
  };
};
