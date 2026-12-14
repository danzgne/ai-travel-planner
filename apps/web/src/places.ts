import { useEffect, useMemo, useState } from "react";
import { api, messageOf } from "./api.ts";

export interface PlaceSummary {
  id: string;
  name: string;
  category: string;
  district: string;
  priceLevel: number;
  candidate: boolean;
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
