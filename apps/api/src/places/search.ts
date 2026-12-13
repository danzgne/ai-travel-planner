import { candidateProblems, isOpenAt, type Dataset, type Place } from "../data/dataset.ts";
import type { PlaceQuery, SearchPlaces } from "../shared/types.ts";

export function isCandidate(place: Place) {
  return candidateProblems(place).length === 0;
}

// `candidatesOnly` is optional so this stays assignable to SearchPlaces (checked below).
export function searchPlaces(data: Dataset, query: PlaceQuery, candidatesOnly = false): Place[] {
  return data.places
    .filter(
      (place) =>
        (query.type === undefined || place.category === query.type) &&
        (query.district === undefined || place.district === query.district) &&
        (query.setting === undefined || place.setting === query.setting) &&
        (query.priceLevel === undefined || place.priceLevel === query.priceLevel) &&
        (query.openAt === undefined || isOpenAt(place, query.openAt.day, query.openAt.minute)) &&
        (!candidatesOnly || isCandidate(place)),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

searchPlaces satisfies SearchPlaces;
