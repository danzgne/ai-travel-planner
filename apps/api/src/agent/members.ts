import type { TripRequest } from "../shared/types.ts";

export type MemberAliases = {
  trip: TripRequest;
  memberId: (alias: string) => string | undefined;
};

export function aliasMembers(trip: TripRequest): MemberAliases {
  const pairs = trip.members.map((member, index) => ({ member, alias: `member_${index + 1}` }));
  const idOf = new Map(pairs.map(({ member, alias }) => [alias, member.id]));
  return {
    trip: {
      ...trip,
      members: pairs.map(({ member, alias }) => ({ id: alias, capVnd: member.capVnd })),
      interests: Object.fromEntries(
        pairs.map(({ member, alias }) => [alias, trip.interests[member.id] ?? []]),
      ),
      ...(trip.visited && {
        visited: Object.fromEntries(
          pairs.map(({ member, alias }) => [alias, trip.visited?.[member.id] ?? []]),
        ),
      }),
    },
    memberId: (alias) => idOf.get(alias),
  };
}
