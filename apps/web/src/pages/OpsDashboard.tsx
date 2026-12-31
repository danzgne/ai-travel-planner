import { useState, type ReactNode } from "react";
import { messageOf } from "../api.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { formatUsd } from "../labels.ts";
import { useApi } from "../useApi.ts";

interface Metrics {
  from: string;
  to: string;
  plans: number;
  failedRuns: number;
  plansPerHour: { hour: string; plans: number }[];
  planSeconds: { p50: number | null; p90: number | null };
  toolCalls: { total: number; wellFormed: number };
  repairRounds: number;
  violationsBlocked: Record<string, number>;
  limitStops: Record<string, number>;
  model: { calls: number; timeouts: number; errors: number; costPerPlanMicroUsd: number | null };
  spend: { monthMicroUsd: number; capMicroUsd: number };
  slo: {
    target: number;
    seconds: number;
    days: number;
    good: number;
    total: number;
    share: number | null;
    met: boolean;
  };
}

const RANGES = { 1: "1 giờ qua", 24: "24 giờ qua", 168: "7 ngày qua" };
const percent = (part: number, total: number) =>
  total === 0
    ? "Chưa có"
    : `${((part / total) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const seconds = (n: number | null) =>
  n === null ? "Chưa có" : `${n.toLocaleString("vi-VN")} giây`;

function Tile({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="run-stat">
      <dt>{label}</dt>
      <dd>
        {value}
        {note && <small className="tile-note">{note}</small>}
      </dd>
    </div>
  );
}

export function Dashboard() {
  const [hours, setHours] = useState(24);
  const { data, error, loading, reload } = useApi<Metrics>(`/obs/metrics?hours=${hours}`);
  if (error) return <ErrorState message={messageOf(error)} onRetry={reload} />;
  if (!data) return <Loading />;
  const { slo, model, spend, toolCalls } = data;
  const limit = (code: string) => data.limitStops[code] ?? 0;
  const violations = Object.entries(data.violationsBlocked).sort((a, b) => b[1] - a[1]);
  const blocked = violations.reduce((sum, [, n]) => sum + n, 0);
  return (
    <>
      <div className="inline-form ops-filters">
        <label className="field">
          <span>Khoảng thời gian</span>
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {Object.entries(RANGES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-ghost-solid" onClick={reload}>
          Làm mới
        </button>
      </div>

      <div data-loading={loading || undefined}>
        <dl className="run-stats ops-stats">
          <Tile
            label="Lịch đã lập"
            value={String(data.plans)}
            note={`${data.failedRuns} lần chạy hỏng`}
          />
          <Tile label="Thời gian lập, p50" value={seconds(data.planSeconds.p50)} />
          <Tile label="Thời gian lập, p90" value={seconds(data.planSeconds.p90)} />
          <Tile
            label="Lệnh gọi công cụ đúng cấu trúc"
            value={percent(toolCalls.wellFormed, toolCalls.total)}
            note={`${toolCalls.wellFormed}/${toolCalls.total} lượt`}
          />
          <Tile label="Vòng sửa lịch" value={String(data.repairRounds)} />
          <Tile label="Vi phạm bị chặn" value={String(blocked)} />
          <Tile
            label="Dừng vì giới hạn"
            value={String(limit("tool-limit") + limit("time-limit") + limit("repair-limit"))}
            note={`${limit("tool-limit")} do 12 lượt gọi, ${limit("time-limit")} do 90 giây, ${limit("repair-limit")} do 2 vòng sửa`}
          />
          <Tile
            label="Lỗi mô hình"
            value={String(model.errors + model.timeouts)}
            note={`${model.timeouts} quá giờ, trên ${model.calls} lượt gọi`}
          />
          <Tile
            label="Chi phí mỗi lịch"
            value={
              model.costPerPlanMicroUsd === null ? "Chưa có" : formatUsd(model.costPerPlanMicroUsd)
            }
          />
          <Tile
            label="Chi tháng này"
            value={formatUsd(spend.monthMicroUsd)}
            note={`${percent(spend.monthMicroUsd, spend.capMicroUsd)} của trần ${formatUsd(spend.capMicroUsd, 2)}`}
          />
        </dl>

        <div className="panel run-block">
          <h2>
            SLO: {slo.target * 100}% lần chạy có lịch trong {slo.seconds} giây, trên {slo.days} ngày
          </h2>
          <p className={slo.met ? "slo-state" : "slo-state status-error"}>
            {slo.total === 0 ? "Chưa có lần chạy nào" : slo.met ? "✓ Đang đạt" : "✕ Không đạt"}
            {slo.total > 0 && `: ${percent(slo.good, slo.total)} (${slo.good}/${slo.total})`}
          </p>
        </div>

        <div className="panel run-block">
          <h2>Số lịch lập mỗi giờ</h2>
          <HourColumns points={data.plansPerHour} />
        </div>

        <div className="panel run-block">
          <h2>Vi phạm bị chặn theo loại</h2>
          {violations.length === 0 ? (
            <p className="muted">Không có vi phạm nào trong khoảng này.</p>
          ) : (
            <ul className="bar-list">
              {violations.map(([code, n]) => (
                <li key={code}>
                  <code>{code}</code>
                  <span className="bar-track">
                    <span style={{ width: `${(n / (violations[0]?.[1] ?? n)) * 100}%` }} />
                  </span>
                  <span className="bar-value">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

const hourLabel = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });

function HourColumns({ points }: { points: Metrics["plansPerHour"] }) {
  const top = Math.max(1, ...points.map((p) => p.plans));
  const labels = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  return (
    <>
      <div className="columns">
        <span className="columns-top">{top}</span>
        <span className="columns-zero">0</span>
        <div className="columns-plot">
          {points.map((p, i) => (
            <div
              key={p.hour}
              className="column"
              data-side={i > points.length / 2 ? "left" : undefined}
            >
              <span className="column-bar" style={{ height: `${(p.plans / top) * 100}%` }} />
              <span className="column-tip">
                <strong>{p.plans} lịch</strong> {hourLabel(p.hour)}
              </span>
            </div>
          ))}
        </div>
        <div className="columns-x">
          {labels.map((i) => (
            <span key={i}>{points[i] && hourLabel(points[i].hour)}</span>
          ))}
        </div>
      </div>
      <details className="small">
        <summary>Xem dạng bảng</summary>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Giờ (Việt Nam)</th>
              <th scope="col">Số lịch</th>
            </tr>
          </thead>
          <tbody>
            {points
              .filter((p) => p.plans > 0)
              .map((p) => (
                <tr key={p.hour}>
                  <td>{hourLabel(p.hour)}</td>
                  <td>{p.plans}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p className="muted">Các giờ không có lịch nào được bỏ khỏi bảng.</p>
      </details>
    </>
  );
}
