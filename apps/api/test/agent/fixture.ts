import { createDataset } from "../../src/data/dataset.ts";
import type { TripRequest } from "../../src/shared/types.ts";
import { rawItem, rawPlace, week } from "../places/fixture.ts";

function every(period: [string, string][]) {
  return week(
    Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, period])),
  );
}

function item(id: string, placeId: string, priceVnd: number, kind = "ticket") {
  return { ...rawItem(id, placeId, priceVnd), kind };
}

const rainDay = Array.from({ length: 24 }, () => 0);
rainDay[10] = 61;

// s: the starting point. a: indoor, lunch break on Tuesday. b: outdoor, closed on Monday.
// d: no hours, f: no menu. Minutes: s>a 30, a>b 20, no route from s to b.
export const data = createDataset({
  places: [
    rawPlace("s", { opening_hours: every([["00:00", "24:00"]]) }),
    rawPlace("a", {
      opening_hours: week({
        ...every([["08:00", "17:00"]]),
        tue: [
          ["08:00", "11:30"],
          ["13:00", "17:00"],
        ],
      }),
    }),
    rawPlace("b", {
      category: "park",
      district: "Quận 3",
      indoor_outdoor: "outdoor",
      price_level: 2,
      interests: ["nature"],
      opening_hours: week({ ...every([["06:00", "18:00"]]), mon: [] }),
    }),
    rawPlace("d", { opening_hours: null }),
    rawPlace("f", { opening_hours: every([["08:00", "17:00"]]) }),
  ],
  menuItems: [
    item("s-t", "s", 0),
    item("a-t", "a", 40000),
    item("a-m", "a", 30000, "food"),
    item("b-t", "b", 0),
    item("d-t", "d", 10000),
  ],
  travelTimes: {
    place_ids: ["s", "a", "b", "d", "f"],
    minutes: [
      [0, 30, null, 5, 5],
      [30, 0, 20, 5, 5],
      [null, 20, 0, 5, 5],
      [5, 5, 5, 0, 5],
      [5, 5, 5, 5, 0],
    ],
  },
  weather: {
    days: {
      "2026-12-15": { rain: rainDay },
      "2026-12-21": { rain: Array.from({ length: 24 }, () => 100) },
    },
  },
});

// 2026-12-15 is a Tuesday. The forecast window of asOf 2026-12-14 ends on 2026-12-20.
export const trip: TripRequest = {
  id: "t1",
  asOf: "2026-12-14",
  dates: ["2026-12-15"],
  hours: { from: "08:00", to: "18:00" },
  startingPoint: "s",
  members: [
    { id: "member_1", capVnd: null },
    { id: "member_2", capVnd: 50000 },
  ],
  budget: { kind: "group", totalVnd: 500000 },
  interests: { member_1: ["history"], member_2: ["nature", "food"] },
};

export const ctx = { trip, data };
