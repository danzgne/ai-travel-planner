import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api, messageOf, problemSlug } from "../api.ts";
import { ReportList } from "../components/ReportList.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { violationText } from "../components/Violations.tsx";
import { useRole } from "../me.ts";
import { usePlaces } from "../places.ts";
import type { RunLog } from "../types.ts";
import { NotFound } from "./NotFound.tsx";

// The limits the agent runs under (README section 5): a run stops at the first one it reaches.
const LIMITS = { seconds: 90, toolCalls: 12, repairRounds: 2 } as const;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="run-stat">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function RunLogPage() {
  const { runId = "" } = useParams();
  const role = useRole();
  const { byId } = usePlaces();
  const [run, setRun] = useState<RunLog | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setError(null);
    setRun(null);
    api<RunLog>(`/runs/${encodeURIComponent(runId)}`).then(
      (r) => {
        if (current) setRun(r);
      },
      (e: unknown) => {
        if (current) setError(e);
      },
    );
    return () => {
      current = false;
    };
  }, [runId, attempt]);

  if (error) {
    if (problemSlug(error) === "not-found")
      return (
        <NotFound
          title="Không tìm thấy nhật ký chạy"
          message="Nhật ký này không tồn tại hoặc chỉ người lập lịch mới xem được."
          backTo="/trips/new"
          backLabel="← Lập lịch trình"
        />
      );
    return (
      <section>
        <ErrorState
          message={messageOf(error)}
          onRetry={() => setAttempt((n) => n + 1)}
          backTo="/trips/new"
          backLabel="← Lập lịch trình"
        />
      </section>
    );
  }
  if (!run) return <Loading label="Đang tải nhật ký…" />;

  return (
    <section>
      <title>Nhật ký chạy của trợ lý · AI Travel Planner</title>
      <Link to="/trips/new" className="back">
        ← Lập lịch trình
      </Link>
      <h1>Nhật ký chạy của trợ lý</h1>
      <p className="lede">
        Chỉ người lập lịch và quản trị viên xem được. Lời nhắc gửi cho mô hình chỉ có địa điểm và sở
        thích.
      </p>

      {(role === "admin" || role === "observer") && (
        <p>
          <Link to={`/ops/runs/${run.id}`}>Xem trace từng bước</Link>
        </p>
      )}

      <dl className="run-stats">
        <Stat label="Thời gian" value={`${run.seconds} / ${LIMITS.seconds} giây`} />
        <Stat label="Lượt tra cứu" value={`${run.toolCalls.length} / ${LIMITS.toolCalls}`} />
        <Stat label="Vòng sửa lịch" value={`${run.repairRounds} / ${LIMITS.repairRounds}`} />
        <Stat label="Token đầu vào" value={run.usage.inputTokens.toLocaleString("vi-VN")} />
        <Stat label="Token đầu ra" value={run.usage.outputTokens.toLocaleString("vi-VN")} />
      </dl>

      {run.reports.length > 0 && (
        <div className="run-block">
          <h2>Điểm dừng bị báo có vấn đề</h2>
          <ReportList reports={run.reports} byId={byId} runLinks={false} />
        </div>
      )}

      <div className="panel run-block">
        <h2>Lượt tra cứu của trợ lý</h2>
        {run.toolCalls.length === 0 ? (
          <p className="muted">Trợ lý chưa gọi công cụ nào.</p>
        ) : (
          <ol className="run-calls">
            {run.toolCalls.map((c) => (
              <li key={c.seq}>
                <details>
                  <summary>
                    <span className="run-seq">{c.seq}</span> <code>{c.tool}</code>
                  </summary>
                  <pre className="run-pre">{JSON.stringify(c.args, null, 2)}</pre>
                </details>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="panel run-block">
        <h2>Kiểm tra lịch theo vòng</h2>
        {run.rounds.length === 0 ? (
          <p className="muted">Chưa có vòng kiểm tra nào.</p>
        ) : (
          run.rounds.map((round, i) => (
            <div key={i} className="run-round">
              <h3>Vòng {i + 1}</h3>
              {round.violations.length === 0 ? (
                <p className="muted small">Không có vi phạm.</p>
              ) : (
                <ul className="violations">
                  {round.violations.map((v, j) => (
                    <li key={`${v.code}${v.pointer}${j}`}>
                      {violationText(v)} <span className="small detail">{v.pointer}</span>
                      {v.detail && <span className="small detail">{v.detail}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </div>

      <div className="panel run-block">
        <h2>Lời nhắc gửi cho mô hình</h2>
        {run.prompts.length === 0 ? (
          <p className="muted">Không có lời nhắc nào được ghi lại.</p>
        ) : (
          run.prompts.map((prompt, i) => (
            <details key={i} className="run-prompt">
              <summary>Lời nhắc {i + 1}</summary>
              <pre className="run-pre">{prompt}</pre>
            </details>
          ))
        )}
      </div>
    </section>
  );
}
