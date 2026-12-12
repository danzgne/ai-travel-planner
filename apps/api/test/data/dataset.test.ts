import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  candidateProblems,
  createDataset,
  fitsOpeningHours,
  isOpenAt,
  loadDataset,
  type DataFiles,
  type Place,
} from "../../src/data/dataset.ts";

type RawHours = Record<string, [string, string][]>;

function week(days: RawHours = {}) {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [], ...days };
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

function rawItem(id: string, placeId: string, priceVnd = 0) {
  return { item_id: id, place_id: placeId, name: `Item ${id}`, kind: "ticket", price_vnd: priceVnd };
}

function onePlace(hours: RawHours): Place {
  const data = createDataset({
    places: [rawPlace("p1", { opening_hours: week(hours) })],
    menuItems: [rawItem("p1-m1", "p1")],
    travelTimes: { place_ids: ["p1"], minutes: [[0]] },
    weather: { days: {} },
  });
  const place = data.place("p1");
  if (!place) throw new Error("p1 was not loaded");
  return place;
}

const at = (hours: number, minutes = 0) => hours * 60 + minutes;

describe("opening hours", () => {
  it("splits a closing time past midnight into the next day", () => {
    const bar = onePlace({ mon: [["19:00", "26:00"]] });

    expect(bar.hours?.mon).toEqual([{ opens: at(19), closes: at(24) }]);
    expect(bar.hours?.tue).toEqual([{ opens: 0, closes: at(2) }]);
    expect(isOpenAt(bar, "mon", at(23, 30))).toBe(true);
    expect(isOpenAt(bar, "tue", at(1))).toBe(true);
    expect(isOpenAt(bar, "tue", at(2))).toBe(false);
    expect(isOpenAt(bar, "mon", at(1))).toBe(false);
  });

  it("carries a late Sunday over to Monday", () => {
    const bar = onePlace({ sun: [["20:00", "25:30"]] });

    expect(isOpenAt(bar, "mon", at(1, 29))).toBe(true);
    expect(isOpenAt(bar, "mon", at(1, 30))).toBe(false);
  });

  it("keeps the periods of a day apart, so a stop cannot span the lunch break", () => {
    const pagoda = onePlace({
      tue: [
        ["08:00", "11:30"],
        ["13:00", "17:00"],
      ],
    });

    expect(isOpenAt(pagoda, "tue", at(12))).toBe(false);
    expect(fitsOpeningHours(pagoda, "tue", at(11), at(13, 30))).toBe(false);
    expect(fitsOpeningHours(pagoda, "tue", at(8), at(11, 30))).toBe(true);
    expect(fitsOpeningHours(pagoda, "tue", at(13), at(17))).toBe(true);
  });

  it("joins periods that touch, as the class eval does", () => {
    const cafe = onePlace({
      wed: [
        ["08:00", "12:00"],
        ["12:00", "17:00"],
      ],
    });

    expect(cafe.hours?.wed).toEqual([{ opens: at(8), closes: at(17) }]);
    expect(fitsOpeningHours(cafe, "wed", at(11), at(13))).toBe(true);
  });

  it("lets a stop end exactly at closing time but not after it", () => {
    const museum = onePlace({ thu: [["08:00", "17:00"]] });

    expect(fitsOpeningHours(museum, "thu", at(16), at(17))).toBe(true);
    expect(fitsOpeningHours(museum, "thu", at(16), at(17, 1))).toBe(false);
    expect(fitsOpeningHours(museum, "thu", at(7, 59), at(9))).toBe(false);
  });

  it("is closed on a day with no periods", () => {
    const museum = onePlace({ fri: [["08:00", "17:00"]] });

    expect(isOpenAt(museum, "sat", at(10))).toBe(false);
    expect(fitsOpeningHours(museum, "sat", at(10), at(11))).toBe(false);
  });
});

function files(overrides: Partial<DataFiles> = {}): DataFiles {
  return {
    places: [rawPlace("p1"), rawPlace("p2"), rawPlace("p3")],
    menuItems: [rawItem("p1-m1", "p1"), rawItem("p2-m1", "p2", 25_000), rawItem("p3-m1", "p3")],
    travelTimes: {
      place_ids: ["p1", "p2", "p3"],
      minutes: [
        [0, 8, null],
        [9, 0, 5],
        [12, 6, 0],
      ],
    },
    weather: { days: { "2026-12-14": { holiday: null, rain: Array.from({ length: 24 }, (_, h) => h * 4) } } },
    ...overrides,
  };
}

function placeIn(data: ReturnType<typeof createDataset>, id: string) {
  const place = data.place(id);
  if (!place) throw new Error(`${id} was not loaded`);
  return place;
}

describe("candidates", () => {
  it("needs opening hours, a ticket price and at least one menu item", () => {
    const data = createDataset(
      files({
        places: [
          rawPlace("p1"),
          rawPlace("p2", { opening_hours: null }),
          rawPlace("p3", { ticket_price_vnd: null }),
          rawPlace("p4"),
        ],
        menuItems: [rawItem("p1-m1", "p1"), rawItem("p2-m1", "p2"), rawItem("p3-m1", "p3")],
      }),
    );

    expect(candidateProblems(placeIn(data, "p1"))).toEqual([]);
    expect(candidateProblems(placeIn(data, "p2"))).toEqual(["opening hours unknown"]);
    expect(candidateProblems(placeIn(data, "p3"))).toEqual(["ticket price unknown"]);
    expect(candidateProblems(placeIn(data, "p4"))).toEqual(["no menu"]);
  });
});

describe("menus", () => {
  it("lists each place's items in file order and finds an item by id", () => {
    const data = createDataset(
      files({
        menuItems: [
          rawItem("p1-m2", "p1", 30_000),
          rawItem("p2-m1", "p2"),
          rawItem("p1-m1", "p1", 0),
          rawItem("p3-m1", "p3"),
        ],
      }),
    );

    expect(placeIn(data, "p1").menu.map((item) => item.id)).toEqual(["p1-m2", "p1-m1"]);
    expect(data.menuItem("p1-m2")).toEqual({
      id: "p1-m2",
      placeId: "p1",
      name: "Item p1-m2",
      kind: "ticket",
      priceVnd: 30_000,
    });
    expect(data.menuItem("p9-m1")).toBeUndefined();
  });
});

describe("travel times", () => {
  it("reads minutes by motorbike from one place to another, in that direction", () => {
    const data = createDataset(files());

    expect(data.travelMinutes("p1", "p2")).toBe(8);
    expect(data.travelMinutes("p2", "p1")).toBe(9);
    expect(data.travelMinutes("p2", "p2")).toBe(0);
  });

  it("gives null when there is no route or the place is not in the matrix", () => {
    const data = createDataset(files());

    expect(data.travelMinutes("p1", "p3")).toBeNull();
    expect(data.travelMinutes("p1", "p9")).toBeNull();
  });
});

describe("weather", () => {
  it("gives the chance of rain for each hour of a date in the file", () => {
    const data = createDataset(files());

    expect(data.rain("2026-12-14")?.[16]).toBe(64);
    expect(data.rain("2026-12-21")).toBeUndefined();
  });
});

describe("bad data", () => {
  it.each([
    [
      "a period that closes before it opens",
      files({ places: [rawPlace("p1", { opening_hours: week({ mon: [["17:00", "08:00"]] }) })] }),
      /p1.*opening_hours\.mon/,
    ],
    [
      "a closing time past 48:00",
      files({ places: [rawPlace("p1", { opening_hours: week({ mon: [["17:00", "49:00"]] }) })] }),
      /p1.*opening_hours\.mon/,
    ],
    [
      "a place that is neither indoor nor outdoor",
      files({ places: [rawPlace("p1", { indoor_outdoor: "both" })] }),
      /p1.*indoor_outdoor/,
    ],
    [
      "two places with one id",
      files({ places: [rawPlace("p1"), rawPlace("p1")] }),
      /p1.*duplicate/,
    ],
    [
      "a menu item of a place that does not exist",
      files({ menuItems: [rawItem("p7-m1", "p7")] }),
      /p7-m1/,
    ],
    [
      "a price that is not whole dong",
      files({ menuItems: [rawItem("p1-m1", "p1", 12.5)] }),
      /p1-m1.*price_vnd/,
    ],
    [
      "a travel-time row of the wrong length",
      files({ travelTimes: { place_ids: ["p1", "p2"], minutes: [[0, 8], [9]] } }),
      /travel_time_matrix\.json/,
    ],
    [
      "a day of weather without 24 hours",
      files({ weather: { days: { "2026-12-14": { rain: [10, 20] } } } }),
      /weather\.json.*2026-12-14/,
    ],
  ])("refuses %s, naming where it is", (_case, input, message) => {
    expect(() => createDataset(input)).toThrow(message);
  });
});

describe("the shared data in data/", () => {
  const dataDir = fileURLToPath(new URL("../../../../data", import.meta.url));

  it("loads every place and menu item, and every place can be a candidate", async () => {
    const data = await loadDataset(dataDir);

    expect(data.places).toHaveLength(150);
    expect(data.places.reduce((count, place) => count + place.menu.length, 0)).toBe(602);
    expect(data.places.filter((place) => candidateProblems(place).length > 0)).toEqual([]);
    expect(data.menuItem("p001-m1")).toMatchObject({ placeId: "p001", kind: "ticket", priceVnd: 60_000 });
  });

  it("reads the hours the way the class eval does", async () => {
    const data = await loadDataset(dataDir);
    const lateBar = placeIn(data, "p098");
    const pagoda = placeIn(data, "p002");

    expect(isOpenAt(lateBar, "sat", at(1))).toBe(true);
    expect(isOpenAt(lateBar, "sat", at(2))).toBe(false);
    expect(isOpenAt(pagoda, "mon", at(10))).toBe(false);
    expect(isOpenAt(pagoda, "tue", at(10))).toBe(true);
    expect(isOpenAt(pagoda, "tue", at(12))).toBe(false);
  });

  it("reads travel times and the frozen forecast", async () => {
    const data = await loadDataset(dataDir);

    expect(data.travelMinutes("p001", "p002")).toBe(8);
    expect(data.rain("2026-12-14")?.[16]).toBe(59);
  });

  it("names the missing file when the folder is wrong", async () => {
    const missing = fileURLToPath(new URL("./no-such-folder", import.meta.url));

    await expect(loadDataset(missing)).rejects.toThrow(/places\.json/);
  });
});
