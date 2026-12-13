import { createDataset } from "../../src/data/dataset.ts";

type RawHours = Record<string, [string, string][]>;

export function week(days: RawHours = {}) {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [], ...days };
}

export function rawPlace(id: string, fields: Record<string, unknown> = {}) {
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
    ticket_price_vnd: 0,
    price_level: 1,
    typical_duration_min: 60,
    opening_hours: week({ mon: [["08:00", "17:00"]] }),
    opening_hours_note: null,
    interests: ["history"],
    images: [],
    ...fields,
  };
}

export function rawItem(id: string, placeId: string, priceVnd = 0) {
  return {
    item_id: id,
    place_id: placeId,
    name: `Item ${id}`,
    kind: "ticket",
    price_vnd: priceVnd,
  };
}

export function datasetOf(places: ReturnType<typeof rawPlace>[], itemFor: string[] = []) {
  return createDataset({
    places,
    menuItems: itemFor.map((id) => rawItem(`${id}-m1`, id, 50000)),
    travelTimes: {
      place_ids: places.map((p) => p.id),
      minutes: places.map(() => places.map(() => 0)),
    },
    weather: { days: {} },
  });
}
