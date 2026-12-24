import type { TripRequest } from "../shared/types.ts";
import type { Store, StoredTrip } from "../store/types.ts";

/**
 * The agent's view of a trip, read now: a group's members, caps and total are as they are at this
 * moment, not as they were when the trip was made. User ids and interests only, never a name or email.
 */
export async function tripRequestOf(store: Store, trip: StoredTrip): Promise<TripRequest> {
  const group = trip.groupId ? await store.group(trip.groupId) : undefined;
  if (trip.groupId && !group) throw new Error("The trip's group is missing");
  const members = group
    ? group.members.map((m) => ({ id: m.userId, capVnd: m.capVnd }))
    : [{ id: trip.authorId, capVnd: null }];
  const [profiles, visits] = await Promise.all([
    Promise.all(members.map((m) => store.userById(m.id))),
    Promise.all(members.map((m) => store.visits(m.id))),
  ]);
  return {
    id: trip.id,
    asOf: trip.asOf,
    dates: trip.dates,
    hours: trip.hours,
    startingPoint: trip.startingPoint,
    members,
    budget: group
      ? { kind: "group", totalVnd: group.totalVnd }
      : { kind: "individual", amountVnd: trip.amountVnd ?? 0 },
    interests: Object.fromEntries(members.map((m, i) => [m.id, profiles[i]?.interests ?? []])),
    ...(visits.some((v) => v.length > 0) && {
      visited: Object.fromEntries(
        members.map((m, i) => [m.id, (visits[i] ?? []).map((v) => v.placeId)]),
      ),
    }),
  };
}
