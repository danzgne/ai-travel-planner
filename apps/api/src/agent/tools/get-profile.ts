import { z } from "zod";
import { defineTool, fail, id, ok } from "./define.ts";

export const getProfile = defineTool(
  "get_profile",
  z.strictObject({ member: id }),
  ({ trip }, { member }) => {
    if (!trip.members.some((m) => m.id === member)) {
      return fail(`get_profile: no member "${member}" in this trip`);
    }
    const visited = trip.visited?.[member];
    return ok({ member, interests: trip.interests[member] ?? [], ...(visited && { visited }) });
  },
);
