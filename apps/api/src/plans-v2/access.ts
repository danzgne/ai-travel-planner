import { isUuid } from "../ids.ts";
import type { Store, StoredPlan, StoredTrip } from "../store/types.ts";

/** The largest `revision` a request may carry: a Postgres integer. */
export const MAX_REVISION = 2_147_483_647;

/**
 * The plan and its trip when `userId` can see the plan (`post-plans-save.md` section 2): its author,
 * or a member of its trip once it has been saved. Otherwise undefined, whatever the reason.
 */
export async function visiblePlan(
  store: Store,
  planId: string,
  userId: string,
): Promise<{ plan: StoredPlan; trip: StoredTrip } | undefined> {
  const plan = isUuid(planId) ? await store.plan(planId) : undefined;
  const trip = plan && (await store.trip(plan.tripId));
  if (!plan || !trip) return undefined;
  if (plan.authorId === userId) return { plan, trip };
  const member =
    plan.savedRevision !== null &&
    trip.groupId !== null &&
    (await store.isMember(trip.groupId, userId));
  return member ? { plan, trip } : undefined;
}
