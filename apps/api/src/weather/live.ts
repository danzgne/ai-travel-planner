import { z } from "zod";
import type { Dataset } from "../data/dataset.ts";

const FORECAST_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=10.7769&longitude=106.7009" +
  "&hourly=precipitation_probability&timezone=Asia%2FHo_Chi_Minh&forecast_days=7";
const TIMEOUT_MS = 10_000;

export type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;
export type LiveRain = {
  /** Fetches the forecast. Keeps the last good one on any failure; never throws. */
  refresh(): Promise<void>;
  rain(date: string): readonly (number | null)[] | undefined;
};

const reply = z
  .object({
    hourly: z.object({
      time: z.array(z.string()),
      precipitation_probability: z.array(z.number().nullable()),
    }),
  })
  .refine((r) => r.hourly.time.length === r.hourly.precipitation_probability.length, {
    message: "hourly.time and hourly.precipitation_probability differ in length",
  });

/** Open-Meteo hourly times are local (Asia/Ho_Chi_Minh), e.g. "2026-12-14T09:00". */
export function parseOpenMeteo(raw: unknown): Map<string, (number | null)[]> {
  const parsed = reply.parse(raw);
  const days = new Map<string, (number | null)[]>();
  parsed.hourly.time.forEach((time, index) => {
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):/.exec(time);
    if (!match) throw new Error(`unreadable time ${JSON.stringify(time)}`);
    const hour = Number(match[2]);
    if (hour > 23) throw new Error(`unreadable time ${JSON.stringify(time)}`);
    const day = match[1] ?? "";
    const values = days.get(day) ?? Array.from({ length: 24 }, () => null);
    values[hour] = parsed.hourly.precipitation_probability[index] ?? null;
    days.set(day, values);
  });
  return days;
}

export function createLiveRain({ fetch }: { fetch: Fetch }): LiveRain {
  let forecast = new Map<string, (number | null)[]>();
  return {
    async refresh() {
      try {
        const res = await fetch(FORECAST_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
        forecast = parseOpenMeteo(await res.json());
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        console.warn(`live rain: keeping the last forecast (${why})`);
      }
    },
    rain: (date) => forecast.get(date),
  };
}

/** The dataset with its rain taken from the live forecast where it has one. */
export function withLiveRain(data: Dataset, live: LiveRain): Dataset {
  return { ...data, rain: (date) => live.rain(date) ?? data.rain(date) };
}
