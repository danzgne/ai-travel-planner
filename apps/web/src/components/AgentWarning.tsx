import type { AgentWarning as Warning } from "../types.ts";

const LINES: Record<string, string> = {
  "tool-limit": "Trợ lý đã dùng hết số lần tra cứu cho phép, đây là kết quả tốt nhất đến lúc dừng.",
  "repair-limit": "Trợ lý đã sửa lịch tối đa số lần cho phép, lịch có thể còn điểm chưa đạt.",
  "time-limit": "Trợ lý hết thời gian cho phép, đây là kết quả tốt nhất đến lúc dừng.",
};

export function AgentWarning({ warning }: { warning: Warning | null }) {
  if (!warning) return null;
  return (
    <div role="alert" className="status-error warn-box">
      <p>{LINES[warning.code] ?? "Trợ lý dừng trước khi hoàn tất."}</p>
      <p className="small">{warning.detail}</p>
    </div>
  );
}
