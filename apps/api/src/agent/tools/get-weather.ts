import { z } from "zod";
import type { Dataset } from "../../data/dataset.ts";
import { holidayName } from "../../data/holidays.ts";
import { date, defineTool, ok } from "./define.ts";

const DAY_MS = 86_400_000;
const FORECAST_DAYS = 7;

export function inForecast(asOf: string, day: string) {
  const offset = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / DAY_MS;
  return offset >= 0 && offset < FORECAST_DAYS;
}

export function forecastRain(asOf: string, data: Dataset, day: string) {
  return inForecast(asOf, day) ? data.rain(day) : undefined;
}

export const getWeather = defineTool(
  "get_weather",
  z.strictObject({ date, hour: z.int().min(0).max(23).optional() }),
  ({ trip, data }, { date: day, hour }) => {
    const rain = forecastRain(trip.asOf, data, day);
    const holiday = holidayName(day);
    const base = { date: day, ...(holiday && { holiday }) };
    if (!rain) return ok({ ...base, forecast: false });
    if (hour === undefined) return ok({ ...base, forecast: true, rainByHour: rain });
    return ok({ ...base, hour, forecast: true, rain: rain[hour] ?? null });
  },
);
