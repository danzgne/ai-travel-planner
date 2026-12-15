import { clearRecent } from "./recent.ts";
import { DRAFT_PREFIX } from "./planUtil.ts";
import { useMemo, useSyncExternalStore } from "react";

export interface User {
  id: string;
  email: string;
  displayName: string;
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb); // other tabs
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function saveSession(token: string, user: User) {
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));
  notify();
}

export function clearSession() {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  notify();
}

export function useUser(): User | null {
  const raw = useSyncExternalStore(subscribe, () =>
    localStorage.getItem("token") ? localStorage.getItem("user") : null,
  );
  return useMemo(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  }, [raw]);
}

export async function signOut() {
  const token = localStorage.getItem("token");
  try {
    if (token)
      await fetch("/v2/auth/sign-out", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
  } catch {
    // clear locally anyway
  }
  const id = (JSON.parse(localStorage.getItem("user") ?? "null") as User | null)?.id;
  if (id) clearRecent(id);
  // Unsaved plan edits kept in this tab belong to the account that made them.
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith(DRAFT_PREFIX)) sessionStorage.removeItem(key);
  clearSession();
}

// Only same-site paths. The URL parser reads "/\\evil.com" and "/<tab>/evil.com" as "//evil.com",
// so check the parsed origin instead of the first characters.
export function safeNext(next: string | null): string {
  if (!next?.startsWith("/")) return "/";
  try {
    const u = new URL(next, location.origin);
    return u.origin === location.origin ? u.pathname + u.search + u.hash : "/";
  } catch {
    return "/";
  }
}
