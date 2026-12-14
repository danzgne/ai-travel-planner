import { clearSession } from "./auth.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;

  constructor(status: number, type: string, title: string) {
    super(title);
    this.status = status;
    this.type = type;
    this.title = title;
  }
}

// Clients branch on the last segment of the problem `type` (README section 6), never on `title`.
export const problemSlug = (e: unknown) =>
  e instanceof ApiError ? e.type.split("/").pop() : undefined;
export const problemTitle = (e: unknown) =>
  e instanceof ApiError ? e.title : "Có lỗi xảy ra, thử lại sau.";

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/v2${path}`, { ...init, headers });
  if (!res.ok) {
    if (res.status === 401) clearSession();
    const problem = (await res.json().catch(() => ({}))) as { type?: string; title?: string };
    throw new ApiError(
      res.status,
      problem.type ?? "about:blank",
      problem.title ?? res.statusText ?? "Request failed",
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function sendJson<T>(path: string, method: string, body: unknown): Promise<T> {
  return api<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function str(f: FormData, key: string): string {
  const v = f.get(key);
  return typeof v === "string" ? v : "";
}
