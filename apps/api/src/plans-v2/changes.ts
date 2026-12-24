import type { Stop } from "../shared/types.ts";

const keyOf = ({ date, place, start, end, items }: Stop) =>
  JSON.stringify([date, place, start, end, items.map((i) => [i.item, i.qty, [...i.for].sort()])]);

/** How many stops an edit added, removed or changed. A stop that only moved in the list is the same. */
export function countChanges(before: readonly Stop[], after: readonly Stop[]) {
  const left = before.map(keyOf);
  let added = 0;
  for (const key of after.map(keyOf)) {
    const at = left.indexOf(key);
    if (at === -1) added += 1;
    else left.splice(at, 1);
  }
  return Math.max(added, left.length);
}
