import { z } from "zod";
import { defineTool, fail, id, ok } from "./define.ts";

export const getTravelTime = defineTool(
  "get_travel_time",
  z.strictObject({ from: id, to: id }),
  ({ data }, { from, to }) => {
    const unknown = [from, to].find((place) => !data.place(place));
    if (unknown !== undefined) return fail(`get_travel_time: unknown place "${unknown}"`);
    return ok({ from, to, minutes: data.travelMinutes(from, to) });
  },
);
