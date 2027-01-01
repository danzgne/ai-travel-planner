import { useState, type SubmitEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { messageOf, str } from "../api.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { Tabs } from "../components/Tabs.tsx";
import { useToast } from "../components/Toast.tsx";
import { useApi } from "../useApi.ts";
import { Dashboard } from "./OpsDashboard.tsx";
import { Reports } from "./MyPlaces.tsx";
import { Select } from "../components/Select.tsx";

const TABS = {
  dashboard: "Dashboard",
  runs: "Lần chạy",
  logs: "Log",
  sessions: "Phiên lập lịch",
  alerts: "Cảnh báo",
  reports: "Báo cáo điểm dừng",
} as const;

// Logs and traces keep the seconds; everywhere else uses formatDateTime.
export const clock = (iso: string) =>
  new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

export function Ops() {
  const [params] = useSearchParams();
  const tab = params.get("tab") ?? "dashboard";
  return (
    <section className="ops">
      <title>Vận hành · AI Travel Planner</title>
      <h1>Vận hành</h1>
      <Tabs tabs={TABS} current={tab} />
      {tab === "dashboard" && <Dashboard />}
      {tab === "runs" && <Runs />}
      {tab === "logs" && <Logs key={params.get("id") ?? ""} />}
      {tab === "sessions" && <Sessions />}
      {tab === "alerts" && <Alerts />}
      {tab === "reports" && <Reports />}
    </section>
  );
}

interface Run {
  runId: string;
  startedAt: string;
  outcome: "proposed" | "planned" | "failed";
  seconds?: number;
  toolCalls?: number;
  repairRounds?: number;
  warning?: string;
}
const OUTCOMES = { proposed: "Mới có đề xuất", planned: "✓ Có lịch", failed: "✕ Hỏng" };

function Runs() {
  const { data, error, reload } = useApi<{ runs: Run[] }>("/obs/runs");
  if (error) return <ErrorState message={messageOf(error)} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption>100 lần chạy gần nhất trong 7 ngày</caption>
        <thead>
          <tr>
            <th scope="col">Bắt đầu</th>
            <th scope="col">Kết quả</th>
            <th scope="col">Giây</th>
            <th scope="col">Lượt công cụ</th>
            <th scope="col">Vòng sửa</th>
            <th scope="col">Giới hạn</th>
            <th scope="col">Trace</th>
          </tr>
        </thead>
        <tbody>
          {data.runs.map((r) => (
            <tr key={r.runId}>
              <td>{clock(r.startedAt)}</td>
              <td>{OUTCOMES[r.outcome]}</td>
              <td>{r.seconds ?? ""}</td>
              <td>{r.toolCalls ?? ""}</td>
              <td>{r.repairRounds ?? ""}</td>
              <td>{r.warning ?? ""}</td>
              <td>
                <Link to={`/ops/runs/${r.runId}`}>
                  <code>{r.runId.slice(0, 8)}</code>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Line = Record<string, unknown> & { time: string; level: string; event: string };

function Logs() {
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const query = new URLSearchParams();
  for (const key of ["id", "event", "level"]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  const { data, error, loading, reload } = useApi<{ lines: Line[] }>(
    `/obs/logs?${query.toString()}`,
  );
  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = new URLSearchParams({ tab: "logs" });
    for (const key of ["id", "event", "level"]) {
      const value = str(f, key).trim();
      if (value) next.set(key, value);
    }
    if (next.toString() === params.toString()) reload();
    else setParams(next, { replace: true });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        (data?.lines ?? []).map((l) => JSON.stringify(l)).join("\n"),
      );
      toast("Đã sao chép các dòng JSON");
    } catch {
      toast("Trình duyệt không cho sao chép tự động");
    }
  };
  return (
    <>
      <form className="inline-form ops-filters" onSubmit={onSubmit}>
        <label className="field grow">
          <span>Id (run, plan, trip, request…)</span>
          <input name="id" defaultValue={params.get("id") ?? ""} maxLength={64} />
        </label>
        <label className="field">
          <span>Event</span>
          <input
            name="event"
            defaultValue={params.get("event") ?? ""}
            maxLength={64}
            placeholder="run.planned"
          />
        </label>
        <label className="field">
          <span>Level</span>
          <Select
            name="level"
            defaultValue={params.get("level") ?? ""}
            options={[
              ["", "Tất cả"],
              ["info", "info"],
              ["warn", "warn"],
              ["error", "error"],
            ]}
          />
        </label>
        <button type="submit" className="btn-primary">
          Tìm
        </button>
        <button type="button" className="btn-ghost-solid" onClick={() => void copy()}>
          Sao chép JSON
        </button>
      </form>
      {error ? <ErrorState message={messageOf(error)} onRetry={reload} /> : !data && <Loading />}
      {data && (
        <>
          <p className="muted small">
            {data.lines.length} dòng mới nhất khớp, cũ trước mới sau. Giờ UTC.
          </p>
          <ol className="log-lines" data-loading={loading || undefined}>
            {data.lines.map(({ time, level, event, ...rest }, i) => (
              <li key={i} data-level={level}>
                <span>{time}</span> <strong>{level}</strong> <b>{event}</b>{" "}
                <span className="log-rest">{JSON.stringify(rest)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

interface Session {
  tripId: string;
  planId: string | null;
  runId: string | null;
  mode: "manual" | "agent";
  request: { dates?: string[]; hours?: { from: string; to: string }; startingPoint?: string };
  openedAt: string;
  savedAt: string | null;
  seconds: number | null;
  violationsBlocked: string[];
  refusedSaves: number;
  edits: number;
}

function Sessions() {
  const { data, error, reload } = useApi<{ sessions: Session[] }>("/obs/sessions");
  if (error) return <ErrorState message={messageOf(error)} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption>
          Mỗi yêu cầu, tính từ lúc gửi yêu cầu (trip.created) tới lần lưu đầu tiên (plan.saved)
        </caption>
        <thead>
          <tr>
            <th scope="col">Mở lúc</th>
            <th scope="col">Cách lập</th>
            <th scope="col">Yêu cầu</th>
            <th scope="col">Lưu lúc</th>
            <th scope="col">Giây</th>
            <th scope="col">Điểm dừng đã sửa</th>
            <th scope="col">Vi phạm bị chặn</th>
            <th scope="col">Log</th>
          </tr>
        </thead>
        <tbody>
          {data.sessions.map((s) => (
            <tr key={s.tripId}>
              <td>{clock(s.openedAt)}</td>
              <td>{s.mode === "manual" ? "Tự lập" : "Trợ lý"}</td>
              <td>
                {s.request.dates?.join(", ")} {s.request.hours?.from}–{s.request.hours?.to} từ{" "}
                {s.request.startingPoint}
              </td>
              <td>{s.savedAt ? clock(s.savedAt) : "Chưa lưu"}</td>
              <td>{s.seconds ?? ""}</td>
              <td>{s.edits}</td>
              <td>{s.violationsBlocked.join(", ") || "0"}</td>
              <td>
                <Link to={`/ops?tab=logs&id=${s.tripId}`}>
                  <code>{s.tripId.slice(0, 8)}</code>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface Alert {
  time: string;
  event: "alert.fired" | "alert.resolved";
  alertId: string;
  message: string;
  notified: boolean;
}

function Alerts() {
  const { data, error, reload } = useApi<{ alerts: Alert[] }>("/obs/alerts");
  const [now] = useState(() => new Date().toISOString());
  if (error) return <ErrorState message={messageOf(error)} onRetry={reload} />;
  if (!data) return <Loading />;
  const firing = data.alerts[0]?.event === "alert.fired";
  return (
    <>
      <p className={firing ? "status-error" : undefined}>
        {firing ? "✕ Đang có cảnh báo" : "✓ Không có cảnh báo nào đang mở"}, lúc {clock(now)}.
      </p>
      <p className="muted small">
        Mục tiêu: 90% lần chạy trả về lịch trong 60 giây, tính trên 7 ngày. Cảnh báo bật khi một giờ
        gần nhất tụt dưới 90%, tắt khi giờ đó đạt lại.
      </p>
      {data.alerts.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Lúc</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Nội dung</th>
                <th scope="col">Đã gửi webhook</th>
                <th scope="col">Log</th>
              </tr>
            </thead>
            <tbody>
              {data.alerts.map((a) => (
                <tr key={a.time}>
                  <td>{clock(a.time)}</td>
                  <td>{a.event === "alert.fired" ? "✕ Bật" : "✓ Tắt"}</td>
                  <td>{a.message}</td>
                  <td>{a.notified ? "Có" : "Không"}</td>
                  <td>
                    <Link to={`/ops?tab=logs&id=${a.alertId}`}>
                      <code>{a.alertId.slice(0, 8)}</code>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
