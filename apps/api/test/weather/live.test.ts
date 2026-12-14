import { describe, expect, it, vi } from "vitest";
import { createDataset, type Dataset } from "../../src/data/dataset.ts";
import { createLiveRain, parseOpenMeteo, withLiveRain } from "../../src/weather/live.ts";

const URL_FOR_HO_CHI_MINH =
  "https://api.open-meteo.com/v1/forecast?latitude=10.7769&longitude=106.7009&hourly=precipitation_probability&timezone=Asia%2FHo_Chi_Minh&forecast_days=7";

/** 2026-12-14 has hours 00 to 11 only; 2026-12-15 has hours 00 and 02. */
const hourly = {
  time: [
    ...Array.from({ length: 12 }, (_, h) => `2026-12-14T${String(h).padStart(2, "0")}:00`),
    "2026-12-15T00:00",
    "2026-12-15T02:00",
  ],
  precipitation_probability: [...Array.from({ length: 12 }, (_, h) => h * 5), 40, 80],
};

const frozenRain = Array.from({ length: 24 }, () => 3);
const data: Dataset = createDataset({
  places: [],
  menuItems: [],
  travelTimes: { place_ids: [], minutes: [] },
  weather: { days: { "2026-12-16": { rain: frozenRain } } },
});

/** A fetch that answers `respond` and never touches the network. */
function fakeFetch(respond: () => Promise<Response> | Response) {
  return vi.fn<(url: string, init: { signal: AbortSignal }) => Promise<Response>>(() =>
    Promise.resolve(respond()),
  );
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("parseOpenMeteo", () => {
  it("turns hourly times and chances into one list of 24 values per date, missing hours null", () => {
    const map = parseOpenMeteo({ hourly });
    const day = map.get("2026-12-14");
    expect(day).toHaveLength(24);
    expect(day?.slice(0, 12)).toEqual(Array.from({ length: 12 }, (_, h) => h * 5));
    expect(day?.slice(12).every((value) => value === null)).toBe(true);
    const next = map.get("2026-12-15");
    expect(next).toHaveLength(24);
    expect(next?.[0]).toBe(40);
    expect(next?.[1]).toBeNull();
    expect(next?.[2]).toBe(80);
    expect(map.has("2026-12-16")).toBe(false);
  });

  it("rejects a response whose lists do not match", () => {
    expect(() => parseOpenMeteo({ hourly: { time: ["2026-12-14T00:00"] } })).toThrow();
    expect(() =>
      parseOpenMeteo({
        hourly: { time: ["2026-12-14T00:00", "2026-12-14T01:00"], precipitation_probability: [1] },
      }),
    ).toThrow();
    expect(() => parseOpenMeteo("nonsense")).toThrow();
  });
});

describe("createLiveRain", () => {
  it("asks Open-Meteo for Ho Chi Minh City's hourly chance of rain for 7 days, with a 10 second timeout", async () => {
    const fetch = fakeFetch(() => json({ hourly }));
    await createLiveRain({ fetch }).refresh();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(URL_FOR_HO_CHI_MINH);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("is empty before the first successful refresh", () => {
    expect(createLiveRain({ fetch: fakeFetch(() => json({ hourly })) }).rain("2026-12-14")).toBe(
      undefined,
    );
  });

  it("keeps the previous forecast when a refresh fails, returns non-200, or is malformed; never throws", async () => {
    let answer: () => Promise<Response> | Response = () => json({ hourly });
    const live = createLiveRain({ fetch: fakeFetch(() => answer()) });
    await live.refresh();
    const before = live.rain("2026-12-14");
    expect(before?.[3]).toBe(15);

    const failures: (() => Promise<Response> | Response)[] = [
      () => Promise.reject(new Error("network down")),
      () => json({ error: true }, 503),
      () => json({ hourly: { time: ["2026-12-14T00:00"] } }),
      () => new Response("not json", { status: 200 }),
    ];
    for (const failure of failures) {
      answer = failure;
      await expect(live.refresh()).resolves.toBeUndefined();
      expect(live.rain("2026-12-14")).toEqual(before);
    }
  });
});

describe("withLiveRain", () => {
  it("prefers the live chance and falls back to the data folder for a date the live forecast lacks", async () => {
    const live = createLiveRain({ fetch: fakeFetch(() => json({ hourly })) });
    await live.refresh();
    const wrapped = withLiveRain(data, live);
    expect(wrapped.rain("2026-12-14")?.[3]).toBe(15);
    expect(wrapped.rain("2026-12-16")).toEqual(frozenRain);
    expect(wrapped.rain("2026-12-20")).toBeUndefined();
    expect(wrapped.places).toEqual(data.places);
  });

  it("uses the data folder while no live forecast has arrived", () => {
    const live = createLiveRain({ fetch: fakeFetch(() => json({ hourly })) });
    expect(withLiveRain(data, live).rain("2026-12-16")).toEqual(frozenRain);
  });
});
