import type { Violation } from "../types.ts";

// `/stops/3/items/0/qty` belongs to stop 3; `/stops`, `/spending/...` belong to no stop.
export function stopIndexOf(v: Violation): number | null {
  const m = /^\/stops\/(\d+)(\/|$)/.exec(v.pointer);
  return m?.[1] === undefined ? null : Number(m[1]);
}

export const violationsOfStop = (all: Violation[], index: number) =>
  all.filter((v) => stopIndexOf(v) === index);

const MESSAGES: Record<string, string> = {
  "bad-times": "Giờ kết thúc phải sau giờ bắt đầu.",
  "outside-request": "Điểm dừng nằm ngoài ngày hoặc khung giờ của chuyến đi.",
  "unknown-place": "Địa điểm này không có trong dữ liệu.",
  "not-candidate": "Địa điểm này chỉ để tham khảo, không đưa vào lịch trình được.",
  closed: "Địa điểm không mở cửa trong khoảng giờ này.",
  "travel-time": "Không đủ thời gian di chuyển từ điểm trước (hoặc từ điểm xuất phát).",
  rain: "Địa điểm ngoài trời có khả năng mưa cao vào giờ này.",
  "unknown-item": "Món hoặc vé này không thuộc địa điểm.",
  "unknown-member": "Có người không thuộc chuyến đi.",
  "no-item": "Có thành viên chưa chọn món hoặc vé nào ở điểm dừng này.",
  "empty-day": "Có một ngày của chuyến đi chưa có điểm dừng nào.",
  "over-member-limit": "Một thành viên chi vượt mức trần của mình.",
  "over-group-total": "Tổng chi vượt ngân sách của nhóm.",
};
export const violationText = (v: Violation) =>
  MESSAGES[v.code] ?? "Lịch trình chưa đạt một quy tắc kiểm tra.";

const where = (v: Violation) => {
  const i = stopIndexOf(v);
  return i === null ? "Chung" : `Điểm dừng ${i + 1}`;
};

// Marker under one stop: the detail strings the validator wrote.
export function StopViolations({ list }: { list: Violation[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="violations stop-violations" role="alert">
      {list.map((v, i) => (
        <li key={`${v.code}${v.pointer}${i}`}>
          {violationText(v)} <span className="small detail">{v.detail}</span>
        </li>
      ))}
    </ul>
  );
}

// The summary of everything the validator found.
export function Violations({ list, title }: { list: Violation[]; title?: string }) {
  if (list.length === 0) return null;
  return (
    <div className="panel violations-panel" role="alert">
      <h2>{title ?? `Có ${list.length} điểm chưa đạt quy tắc`}</h2>
      <ul className="violations">
        {list.map((v, i) => (
          <li key={`${v.code}${v.pointer}${i}`}>
            <strong>{where(v)}:</strong> {violationText(v)}{" "}
            <span className="small detail">{v.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
