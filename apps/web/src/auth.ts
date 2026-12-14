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
  clearSession();
}

// Only same-site paths, so a crafted ?next= cannot send the user elsewhere.
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
