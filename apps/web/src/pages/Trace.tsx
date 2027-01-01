import { Link, useParams } from "react-router";
import { messageOf } from "../api.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { formatUsd } from "../labels.ts";
import { useApi } from "../useApi.ts";
import { clock } from "./Ops.tsx";

interface Step {
  kind: "tool" | "model" | "repair" | "validator" | "step";
  name: string;
  time: string;
  startMs: number | null;
  durationMs: number | null;
  ok: boolean;
  detail: Record<string, unknown>;
}
interface TraceData {
  runId: string;
  tripId: string | null;
  planId: string | null;
  steps: Step[];
}

const KINDS = {
  tool: "Công cụ",
  model: "Mô hình",
  repair: "Vòng sửa",
  validator: "Validator của backend",
  step: "Mốc",
};
const ms = (n: number) =>
  n >= 1000
    ? `${(n / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} s`
    : `${n.toLocaleString("vi-VN")} ms`;
const num = (step: Step, key: string) => {
  const value = step.detail[key];
  return typeof value === "number" ? value : null;
};

function summary(step: Step) {
  if (step.kind === "model") {
    const cost = num(step, "costMicroUsd");
    return [
      `${num(step, "inputTokens") ?? 0} token vào, ${num(step, "outputTokens") ?? 0} token ra`,
      cost !== null && formatUsd(cost, 6),
    ]
      .filter(Boolean)
      .join(", ");
  }
  const violations = step.detail.violations;
  if (Array.isArray(violations))
    return violations.length === 0 ? "0 vi phạm" : `vi phạm: ${violations.join(", ")}`;
  return "";
}

export function Trace() {
  const { runId = "" } = useParams();
  const { data, error, reload } = useApi<TraceData>(`/obs/runs/${encodeURIComponent(runId)}/trace`);
  if (error)
    return (
      <section>
        <ErrorState
          message={messageOf(error)}
          onRetry={reload}
          backTo="/ops?tab=runs"
          backLabel="← Lần chạy"
        />
      </section>
    );
  if (!data) return <Loading label="Đang tải trace…" />;
  const end = Math.max(1, ...data.steps.map((s) => (s.startMs ?? 0) + (s.durationMs ?? 0)));

  return (
    <section className="ops">
      <title>Trace · AI Travel Planner</title>
      <Link to="/ops?tab=runs" className="back">
        ← Lần chạy
      </Link>
      <h1>Trace của một lần chạy</h1>
      <p className="muted small">
        <code>{data.runId}</code> · <Link to={`/ops?tab=logs&id=${data.runId}`}>Dòng log</Link> ·{" "}
        <Link to={`/runs/${data.runId}`}>Nhật ký đầy đủ (lời nhắc, tham số)</Link>
      </p>
      {data.steps.length === 0 ? (
        <p className="status">Không có dòng log nào cho lần chạy này.</p>
      ) : (
        <>
          <p className="legend small">
            {(["tool", "model", "repair"] as const).map((kind) => (
              <span key={kind} data-kind={kind}>
                {KINDS[kind]}
              </span>
            ))}
            <span className="muted">
              Trục là thời gian của trợ lý, 0 tới {ms(end)}, không tính lúc chờ người dùng chọn.
            </span>
          </p>
          <ol className="trace">
            {data.steps.map((s, i) => (
              <li key={i} data-kind={s.kind}>
                <details>
                  <summary>
                    <span className="trace-name">
                      <span className="visually-hidden">{KINDS[s.kind]}: </span>
                      {s.name}
                    </span>
                    <span className="trace-track" aria-hidden="true">
                      {s.startMs !== null && (
                        <span
                          style={{
                            left: `${(s.startMs / end) * 100}%`,
                            width: `${((s.durationMs ?? 0) / end) * 100}%`,
                          }}
                        />
                      )}
                    </span>
                    <span className="trace-time">
                      {s.durationMs === null ? "" : ms(s.durationMs)}
                    </span>
                    <span className={s.ok ? "trace-ok" : "trace-ok status-error"}>
                      {s.kind === "step" || s.kind === "repair"
                        ? s.ok
                          ? ""
                          : "✕"
                        : s.ok
                          ? "✓ đúng"
                          : "✕ sai"}
                    </span>
                    <span className="trace-note muted">{summary(s)}</span>
                  </summary>
                  <pre className="run-pre">
                    {clock(s.time)} {JSON.stringify(s.detail, null, 2)}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
