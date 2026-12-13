import { z } from "zod";
import { date, defineTool, ok } from "./define.ts";

const DAY_MS = 86_400_000;
const FORECAST_DAYS = 7;

function inForecast(asOf: string, day: string) {
  const offset = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / DAY_MS;
  return offset >= 0 && offset < FORECAST_DAYS;
}

export const getWeather = defineTool(
  "get_weather",
  z.strictObject({ date, hour: z.int().min(0).max(23).optional() }),
  ({ trip, data }, { date: day, hour }) => {
    const rain = inForecast(trip.asOf, day) ? data.rain(day) : undefined;
    if (!rain) return ok({ date: day, forecast: false });
    if (hour === undefined) return ok({ date: day, forecast: true, rainByHour: rain });
    return ok({ date: day, hour, forecast: true, rain: rain[hour] ?? null });
  },
);
