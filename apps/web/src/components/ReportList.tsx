import { Link } from "react-router";
import { REPORT_LABELS } from "../labels.ts";
import { dateLabel } from "../planUtil.ts";
import { placeName, type PlaceSummary } from "../places.ts";
import type { StopReport } from "../types.ts";

interface Props {
  reports: StopReport[];
  byId: Map<string, PlaceSummary>;
  runLinks?: boolean;
}

export function ReportList({ reports, byId, runLinks = true }: Props) {
  return (
    <ul className="cards">
      {reports.map((r) => (
        <li key={r.id} className="panel card">
          <p>
            <strong>{REPORT_LABELS[r.kind] ?? r.kind}</strong> · {placeName(byId, r.placeId)}
          </p>
          {r.note && <p>{r.note}</p>}
          <p className="muted small">
            Ngày đi {dateLabel(r.date)} · gửi lúc {new Date(r.createdAt).toLocaleString("vi-VN")}
            {r.mine && " · bạn gửi"}
          </p>
          <p className="small">
            <Link to={`/plans/${r.planId}`}>Lịch trình</Link>
            {runLinks &&
              (r.runId ? (
                <>
                  {" · "}
                  <Link to={`/runs/${r.runId}`}>Nhật ký chạy của trợ lý</Link>
                </>
              ) : (
                <span className="muted"> · tự lập, không có nhật ký trợ lý</span>
              ))}
          </p>
        </li>
      ))}
    </ul>
  );
}
