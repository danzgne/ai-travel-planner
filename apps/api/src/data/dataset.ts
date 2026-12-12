import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { isRealDate, WEEKDAYS, type Weekday } from "./time.ts";

export type Period = { opens: number; closes: number };
export type WeekHours = Readonly<Record<Weekday, readonly Period[]>>;
export type Setting = "indoor" | "outdoor";
export type MenuItem = {
  id: string;
  placeId: string;
  name: string;
  kind: string;
  priceVnd: number;
};
export type PlaceImage = {
  file: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  page: string;
};
export type Place = {
  id: string;
  name: string;
  nameEn: string | null;
  category: string;
  categoryVi: string;
  district: string;
  address: string;
  lat: number;
  lon: number;
  description: string;
  setting: Setting;
  ticketPriceVnd: number | null;
  priceLevel: number;
  typicalDurationMin: number;
  hours: WeekHours | null;
  hoursNote: string | null;
  interests: readonly string[];
  images: readonly PlaceImage[];
  menu: readonly MenuItem[];
};
export type Dataset = {
  places: readonly Place[];
  place(id: string): Place | undefined;
  menuItem(id: string): MenuItem | undefined;
  travelMinutes(from: string, to: string): number | null;
  rain(date: string): readonly (number | null)[] | undefined;
};
export type DataFiles = {
  places: unknown;
  menuItems: unknown;
  travelTimes: unknown;
  weather: unknown;
};

type RawImage = {
  file: string;
  author: string;
  license: string;
  license_url?: string | null;
  page: string;
};
type RawPlace = {
  id: string;
  name: string;
  name_en: string | null;
  category: string;
  category_vi: string;
  district: string;
  address: string;
  lat: number;
  lon: number;
  description: string;
  indoor_outdoor: string;
  ticket_price_vnd?: number | null;
  price_level: number;
  typical_duration_min: number;
  opening_hours?: unknown;
  opening_hours_note: string | null;
  interests: string[];
  images: RawImage[];
};
type RawItem = { item_id: string; place_id: string; name: string; kind: string; price_vnd: number };
type Matrix = { place_ids: string[]; minutes: (number | null)[][] };

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVnd(value: unknown) {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function dataClock(time: unknown) {
  const match = typeof time === "string" ? /^(\d\d):([0-5]\d)$/.exec(time) : null;
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : null;
  return minutes !== null && minutes <= 2 * 1440 ? minutes : null;
}

function joinTouching(periods: readonly Period[]) {
  const joined: Period[] = [];
  for (const { opens, closes } of periods.toSorted((a, b) => a.opens - b.opens)) {
    const last = joined.at(-1);
    if (last && opens <= last.closes) last.closes = Math.max(last.closes, closes);
    else joined.push({ opens, closes });
  }
  return joined;
}

function readHours(raw: unknown, where: string): WeekHours | null {
  if (raw === null || raw === undefined) return null;
  check(isObject(raw), `${where}: "opening_hours" must be an object or null`);
  const days = Object.fromEntries(WEEKDAYS.map((day) => [day, [] as Period[]])) as Record<
    Weekday,
    Period[]
  >;
  WEEKDAYS.forEach((day, index) => {
    const list = raw[day];
    check(Array.isArray(list), `${where}: "opening_hours.${day}" must be a list`);
    for (const period of list) {
      const pair = Array.isArray(period) && period.length === 2 ? period : [];
      const opens = dataClock(pair[0]);
      const closes = dataClock(pair[1]);
      check(
        opens !== null && closes !== null && opens < closes && opens < 1440,
        `${where}: "opening_hours.${day}" has a bad period ${JSON.stringify(period)}`,
      );
      days[day].push({ opens, closes: Math.min(closes, 1440) });
      if (closes > 1440) {
        const nextDay = WEEKDAYS[(index + 1) % WEEKDAYS.length] as Weekday;
        days[nextDay].push({ opens: 0, closes: Math.min(closes - 1440, 1440) });
      }
    }
  });
  return Object.fromEntries(WEEKDAYS.map((day) => [day, joinTouching(days[day])])) as Record<
    Weekday,
    Period[]
  >;
}

function readPlace(value: unknown, index: number): Place & { menu: MenuItem[] } {
  check(
    isObject(value) && typeof value.id === "string" && value.id !== "",
    `places.json[${index}]: "id" must be a non-empty string`,
  );
  const raw = value as RawPlace;
  const where = `places.json (${raw.id})`;
  check(
    raw.indoor_outdoor === "indoor" || raw.indoor_outdoor === "outdoor",
    `${where}: "indoor_outdoor" must be indoor or outdoor`,
  );
  const ticketPriceVnd = raw.ticket_price_vnd ?? null;
  check(
    ticketPriceVnd === null || isVnd(ticketPriceVnd),
    `${where}: "ticket_price_vnd" must be whole dong, or null when unknown`,
  );
  return {
    id: raw.id,
    name: raw.name,
    nameEn: raw.name_en,
    category: raw.category,
    categoryVi: raw.category_vi,
    district: raw.district,
    address: raw.address,
    lat: raw.lat,
    lon: raw.lon,
    description: raw.description,
    setting: raw.indoor_outdoor,
    ticketPriceVnd,
    priceLevel: raw.price_level,
    typicalDurationMin: raw.typical_duration_min,
    hours: readHours(raw.opening_hours, where),
    hoursNote: raw.opening_hours_note,
    interests: raw.interests,
    images: raw.images.map((image) => ({
      file: image.file,
      author: image.author,
      license: image.license,
      licenseUrl: image.license_url ?? null,
      page: image.page,
    })),
    menu: [],
  };
}

function readItem(value: unknown, index: number): MenuItem {
  check(
    isObject(value) && typeof value.item_id === "string" && value.item_id !== "",
    `menu_items.json[${index}]: "item_id" must be a non-empty string`,
  );
  const raw = value as RawItem;
  check(isVnd(raw.price_vnd), `menu_items.json (${raw.item_id}): "price_vnd" must be whole dong`);
  return {
    id: raw.item_id,
    placeId: raw.place_id,
    name: raw.name,
    kind: raw.kind,
    priceVnd: raw.price_vnd,
  };
}

function readTravelTimes(raw: unknown) {
  const file = "travel_time_matrix.json";
  check(
    isObject(raw) && Array.isArray(raw.place_ids) && Array.isArray(raw.minutes),
    `${file}: needs "place_ids" and "minutes"`,
  );
  const { place_ids: ids, minutes } = raw as Matrix;
  check(ids.length === minutes.length, `${file}: ${minutes.length} rows for ${ids.length} places`);
  minutes.forEach((row, index) => {
    check(
      Array.isArray(row) && row.length === ids.length,
      `${file}: row ${index} must have ${ids.length} values`,
    );
    check(
      row.every((value) => value === null || (Number.isFinite(value) && value >= 0)),
      `${file}: row ${index} must hold minutes >= 0, or null when there is no route`,
    );
  });
  const position = new Map(ids.map((id, index) => [id, index]));
  return (from: string, to: string) => {
    const row = position.get(from);
    const column = position.get(to);
    if (row === undefined || column === undefined) return null;
    return minutes[row]?.[column] ?? null;
  };
}

function readWeather(raw: unknown) {
  check(isObject(raw) && isObject(raw.days), 'weather.json: needs "days", keyed by date');
  const days = new Map<string, readonly (number | null)[]>();
  for (const [date, day] of Object.entries(raw.days)) {
    const rain = isObject(day) ? day.rain : undefined;
    check(
      isRealDate(date) &&
        Array.isArray(rain) &&
        rain.length === 24 &&
        rain.every((value) => value === null || (Number.isFinite(value) && value >= 0 && value <= 100)),
      `weather.json (${date}): needs a real date and "rain" with 24 values from 0 to 100, or null`,
    );
    days.set(date, rain as (number | null)[]);
  }
  return days;
}

export function createDataset(files: DataFiles): Dataset {
  check(Array.isArray(files.places), "places.json: expected a list");
  check(Array.isArray(files.menuItems), "menu_items.json: expected a list");

  const places = new Map<string, Place & { menu: MenuItem[] }>();
  files.places.forEach((value, index) => {
    const place = readPlace(value, index);
    check(!places.has(place.id), `places.json (${place.id}): duplicate id`);
    places.set(place.id, place);
  });

  const items = new Map<string, MenuItem>();
  files.menuItems.forEach((value, index) => {
    const item = readItem(value, index);
    check(!items.has(item.id), `menu_items.json (${item.id}): duplicate id`);
    const place = places.get(item.placeId);
    check(place, `menu_items.json (${item.id}): no place ${JSON.stringify(item.placeId)}`);
    items.set(item.id, item);
    place.menu.push(item);
  });

  const travelMinutes = readTravelTimes(files.travelTimes);
  const rain = readWeather(files.weather);

  return {
    places: [...places.values()],
    place: (id) => places.get(id),
    menuItem: (id) => items.get(id),
    travelMinutes,
    rain: (date) => rain.get(date),
  };
}

async function readJson(dir: string, name: string): Promise<unknown> {
  const path = join(dir, name);
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new Error(`Cannot read ${path}`, { cause: error });
  }
  return JSON.parse(text.replace(/^\uFEFF/, ""));
}

export async function loadDataset(dir: string) {
  return createDataset({
    places: await readJson(dir, "places.json"),
    menuItems: await readJson(dir, "menu_items.json"),
    travelTimes: await readJson(dir, "travel_time_matrix.json"),
    weather: await readJson(dir, "weather.json"),
  });
}

export function isOpenAt(place: Place, day: Weekday, minute: number) {
  return place.hours?.[day].some(({ opens, closes }) => opens <= minute && minute < closes) ?? false;
}

export function fitsOpeningHours(place: Place, day: Weekday, start: number, end: number) {
  return place.hours?.[day].some(({ opens, closes }) => opens <= start && end <= closes) ?? false;
}

export function candidateProblems(place: Place) {
  const problems: string[] = [];
  if (!place.hours) problems.push("opening hours unknown");
  if (place.ticketPriceVnd === null) problems.push("ticket price unknown");
  if (place.menu.length === 0) problems.push("no menu");
  return problems;
}
