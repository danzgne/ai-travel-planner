import { z } from "zod";
import type { Place } from "../../data/dataset.ts";
import { formatClock, parseClock, weekdayOf, type Weekday } from "../../data/time.ts";
import { searchPlaces as search } from "../../places/search.ts";
import type { PlaceQuery } from "../../shared/types.ts";
import { clock, date, defineTool, fail, id, ok } from "./define.ts";

function describePlace(place: Place, day: Weekday | undefined) {
  const { id, name, category, district, setting, priceLevel, typicalDurationMin, interests } =
    place;
  const summary = {
    id,
    name,
    category,
    district,
    setting,
    priceLevel,
    typicalDurationMin,
    interests,
  };
  if (day === undefined) return summary;
  const open = (place.hours?.[day] ?? []).map(
    (period) => `${formatClock(period.opens)}-${formatClock(period.closes)}`,
  );
  return { ...summary, open };
}

export const searchPlaces = defineTool(
  "search_places",
  z.strictObject({
    type: id.optional(),
    district: id.optional(),
    setting: z.enum(["indoor", "outdoor"]).optional(),
    date: date.optional(),
    time: clock.optional(),
    priceLevel: z.int().min(1).max(4).optional(),
  }),
  ({ data }, args) => {
    if (args.time !== undefined && args.date === undefined) {
      return fail("search_places: time needs a date");
    }
    const day = args.date === undefined ? undefined : weekdayOf(args.date);
    const query: PlaceQuery = {};
    if (args.type !== undefined) query.type = args.type;
    if (args.district !== undefined) query.district = args.district;
    if (args.setting !== undefined) query.setting = args.setting;
    if (args.priceLevel !== undefined) query.priceLevel = args.priceLevel;
    if (day !== undefined && args.time !== undefined) {
      query.openAt = { day, minute: parseClock(args.time) ?? 0 };
    }
    const found = search(data, query, true).filter(
      (place) => day === undefined || (place.hours?.[day] ?? []).length > 0,
    );
    return ok({ places: found.map((place) => describePlace(place, day)) });
  },
);
