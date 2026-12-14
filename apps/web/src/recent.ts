import { useMemo } from "react";

// A small per-user list of proposals and plans the user opened, kept in localStorage because the
// API has no "my plans" endpoint. Keyed by user id so another account on this browser sees none.
export interface Recent {
  kind: "proposal" | "plan";
  id: string;
  label: string;
  at: number;
}
const MAX = 10;
const key = (userId: string) => `recent:${userId}`;

export function readRecent(userId: string): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(key(userId)) ?? "[]") as unknown;
    return Array.isArray(list)
      ? list.filter((r): r is Recent => {
          const x = r as Partial<Recent> | null;
          return (
            !!x &&
            (x.kind === "proposal" || x.kind === "plan") &&
            typeof x.id === "string" &&
            typeof x.label === "string"
          );
        })
      : [];
  } catch {
    return [];
  }
}

export function recordRecent(userId: string, entry: Omit<Recent, "at">) {
  const rest = readRecent(userId).filter((r) => r.id !== entry.id);
  localStorage.setItem(
    key(userId),
    JSON.stringify([{ ...entry, at: Date.now() }, ...rest].slice(0, MAX)),
  );
}

export const clearRecent = (userId: string) => localStorage.removeItem(key(userId));

export function useRecent(userId: string | undefined): Recent[] {
  return useMemo(() => (userId ? readRecent(userId) : []), [userId]);
}

const dmy = (d: string) => d.split("-").reverse().join("/");
/** "Lịch trình 16/12/2026", or a range when the trip spans several dates. */
export function tripLabel(prefix: string, dates: string[]): string {
  const sorted = [...dates].sort();
  const [first, last] = [sorted[0], sorted[sorted.length - 1]];
  if (!first || !last) return prefix;
  return `${prefix} ${dmy(first)}${last === first ? "" : ` – ${dmy(last)}`}`;
}
