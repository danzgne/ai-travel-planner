import { useEffect, useMemo, useState } from "react";
import { api, messageOf } from "./api.ts";

export interface PlaceSummary {
  id: string;
  name: string;
  category: string;
  district: string;
  priceLevel: number;
  candidate: boolean;
  lat: number;
  lon: number;
  image: { page: string } | null;
}

// One request for the whole list (the wizard maps ids to names and photos from it).
export function usePlaces() {
  const [places, setPlaces] = useState<PlaceSummary[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ places: PlaceSummary[] }>("/places").then(
      (r) => setPlaces(r.places),
      (e: unknown) => setError(messageOf(e)),
    );
  }, []);
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places]);
  return { places, byId, error };
}

export const placeName = (byId: Map<string, PlaceSummary>, id: string) => byId.get(id)?.name ?? id;

export type Hours = Record<string, [string, string][]> | null;

/**
 * Open at "HH:MM" on the weekday key ("mon" ... "sun"). Periods are [opens, closes) and already
 * split at midnight by the API ("26:00" arrives as "24:00" on one day and "00:00"-"02:00" on the next).
 */
export function isOpenAt(hours: Hours, weekday: string, time: string): boolean {
  return (hours?.[weekday] ?? []).some(([from, to]) => from <= time && time < to);
}
