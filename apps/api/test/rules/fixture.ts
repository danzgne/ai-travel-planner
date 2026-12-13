import { createDataset } from "../../src/data/dataset.ts";
import type { Stop, TripRequest } from "../../src/shared/types.ts";

type RawHours = Record<string, [string, string][]>;

function week(days: RawHours = {}) {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [], ...days };
}

function every(period: [string, string][]) {
  return week(
    Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, period])),
  );
}

function rawPlace(id: string, fields: Record<string, unknown> = {}) {
  return {
    id,
    name: `Place ${id}`,
    name_en: null,
    category: "museum",
    category_vi: "Bảo tàng",
    district: "Quận 1",
    address: "1 Lê Lợi, Quận 1",
    lat: 10.77,
    lon: 106.7,
    description: "A place.",
    indoor_outdoor: "indoor",
    ticket_price_vnd: 40000,
    price_level: 1,
    typical_duration_min: 60,
    opening_hours: every([["08:00", "17:00"]]),
    opening_hours_note: null,
    interests: ["history"],
    images: [],
    ...fields,
  };
}

function rawItem(id: string, placeId: string, priceVnd: number) {
  return {
    item_id: id,
    place_id: placeId,
    name: `Item ${id}`,
    kind: "ticket",
    price_vnd: priceVnd,
  };
}

// s = starting point. a: indoor, midday break on tue. b: outdoor. c: opens 20:00 until 02:00.
// d: no hours, e: no ticket price, f: no menu. Minutes: s>a 30, s>b 15, s>c none, a>b 20, b>a 30.
const ids = ["s", "a", "b", "c", "d", "e", "f"];
const minutes = [
  [0, 30, 15, null, 5, 5, 5],
  [30, 0, 20, 10, 5, 5, 5],
  [30, 30, 0, 10, 5, 5, 5],
  [10, 10, 10, 0, 5, 5, 5],
  [5, 5, 5, 5, 0, 5, 5],
  [5, 5, 5, 5, 5, 0, 5],
  [5, 5, 5, 5, 5, 5, 0],
];

const rainDay = Array.from({ length: 24 }, () => 0);
rainDay[10] = 61;
rainDay[11] = 60;
rainDay[13] = 61;

export const data = createDataset({
  places: [
    rawPlace("a", {
      opening_hours: week({
        ...every([["08:00", "17:00"]]),
        tue: [
          ["08:00", "11:30"],
          ["13:00", "17:00"],
        ],
      }),
    }),
    rawPlace("b", { indoor_outdoor: "outdoor", opening_hours: every([["08:00", "18:00"]]) }),
    rawPlace("c", { opening_hours: every([["20:00", "26:00"]]) }),
    rawPlace("d", { opening_hours: null }),
    rawPlace("e", { ticket_price_vnd: null }),
    rawPlace("f"),
  ],
  menuItems: [
    rawItem("a-m1", "a", 50000),
    rawItem("a-m2", "a", 30000),
    rawItem("b-m1", "b", 20000),
    rawItem("c-m1", "c", 10000),
    rawItem("d-m1", "d", 10000),
    rawItem("e-m1", "e", 10000),
  ],
  travelTimes: { place_ids: ids, minutes },
  weather: {
    days: {
      "2026-12-15": { rain: rainDay },
      "2026-12-19": { rain: Array.from({ length: 24 }, () => 100) },
      "2026-12-20": { rain: Array.from({ length: 24 }, () => 100) },
    },
  },
});

// 2026-12-15 is a Tuesday, two days after asOf.
export const TUE = "2026-12-15";

export const trip: TripRequest = {
  id: "t1",
  asOf: "2026-12-13",
  dates: [TUE],
  hours: { from: "08:00", to: "22:00" },
  startingPoint: "s",
  members: [
    { id: "u1", capVnd: null },
    { id: "u2", capVnd: null },
  ],
  budget: { kind: "group", totalVnd: 1_000_000 },
  interests: {},
};

export function stop(fields: Partial<Stop> = {}): Stop {
  return {
    date: TUE,
    place: "a",
    start: "09:00",
    end: "10:00",
    items: [{ item: "a-m1", qty: 1, for: ["u1", "u2"] }],
    ...fields,
  };
}
