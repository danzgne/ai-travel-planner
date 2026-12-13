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

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/v2${path}`, { ...init, headers });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as { type?: string; title?: string };
    throw new ApiError(
      res.status,
      problem.type ?? "about:blank",
      problem.title ?? res.statusText ?? "Request failed",
    );
  }
  return (await res.json()) as T;
}
