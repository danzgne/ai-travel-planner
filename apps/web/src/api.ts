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
const MESSAGES: Record<string, string> = {
  "bad-credentials": "Email hoặc mật khẩu không đúng.",
  "email-taken": "Email này đã được đăng ký.",
  validation: "Thông tin chưa hợp lệ, hãy kiểm tra lại các ô đã nhập.",
  "invalid-json": "Yêu cầu không hợp lệ, hãy thử lại.",
  unauthenticated: "Phiên đăng nhập đã hết hạn, hãy đăng nhập lại.",
  "not-found": "Không tìm thấy.",
  "not-group-owner": "Chỉ chủ nhóm mới được thay đổi việc này.",
  "not-own-cap": "Bạn chỉ đặt được mức trần của chính mình.",
  "rate-limited": "Bạn thao tác quá nhiều lần, hãy thử lại sau ít phút.",
  "agent-unavailable": "Trợ lý lên lịch tạm thời không dùng được, hãy thử lại sau.",
  internal: "Máy chủ gặp lỗi, hãy thử lại sau.",
};

// Vietnamese text for any error a page shows. Branches on the problem slug, falls back to the title.
export function messageOf(e: unknown): string {
  if (!(e instanceof ApiError)) return "Không kết nối được máy chủ, hãy thử lại.";
  return MESSAGES[problemSlug(e) ?? ""] ?? (e.title || "Có lỗi xảy ra, hãy thử lại sau.");
}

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
      (problem.title ?? res.statusText) || "Request failed",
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
