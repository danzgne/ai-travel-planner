import { clearSession } from "./auth.ts";

export class ApiError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly body: Record<string, unknown>; // the whole problem: violations, places, currentRevision
  readonly retryAfter: number | null; // seconds, from the Retry-After header

  constructor(
    status: number,
    type: string,
    title: string,
    body: Record<string, unknown> = {},
    retryAfter: number | null = null,
  ) {
    super(title);
    this.status = status;
    this.type = type;
    this.title = title;
    this.body = body;
    this.retryAfter = retryAfter;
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
  "revision-conflict": "Lịch trình đã được thay đổi ở nơi khác, đã tải lại bản mới nhất.",
  "already-confirmed": "Đề xuất này đã được xác nhận trước đó.",
  "pin-unschedulable":
    "Có địa điểm đã ghim không xếp được vào lịch, hãy bỏ ghim hoặc bỏ địa điểm đó.",
  "plan-invalid": "Lịch trình chưa đạt các quy tắc nên chưa thể chia sẻ.",
  "save-in-progress": "Đang có một lần lưu khác, hãy thử lại sau giây lát.",
  "not-plan-author": "Chỉ người lập lịch mới được sửa hoặc lưu lịch trình này.",
  "validator-unavailable": "Chưa kiểm tra được lịch trình lúc này, hãy thử lại sau.",
  "not-allowed": "Tài khoản của bạn không có quyền làm việc này.",
  "check-in-required": "Hãy check-in tại địa điểm này trước khi đánh giá.",
  "not-opted-in": "Hãy bật tìm bạn đồng hành để xem người khác.",
  "not-shared": "Hãy lưu lịch trình cho nhóm trước đã.",
  internal: "Máy chủ gặp lỗi, hãy thử lại sau.",
};

// Vietnamese text for any error a page shows. Branches on the problem slug, falls back to the title.
export function messageOf(e: unknown): string {
  if (!(e instanceof ApiError)) return "Không kết nối được máy chủ, hãy thử lại.";
  const text = MESSAGES[problemSlug(e) ?? ""] ?? (e.title || "Có lỗi xảy ra, hãy thử lại sau.");
  return e.retryAfter ? `${text} (Thử lại sau ${e.retryAfter} giây.)` : text;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = localStorage.getItem("token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`/v2${path}`, { ...init, headers });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    // Only a rejected token ends the session; a wrong password on /sign-in is a 401 too.
    if (res.status === 401 && token && String(problem.type).endsWith("/unauthenticated"))
      clearSession();
    const wait = Number(res.headers.get("Retry-After"));
    throw new ApiError(
      res.status,
      typeof problem.type === "string" ? problem.type : "about:blank",
      (typeof problem.title === "string" ? problem.title : res.statusText) || "Request failed",
      problem,
      wait > 0 ? wait : null,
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
