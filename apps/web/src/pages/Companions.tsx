import { useState, type SubmitEvent } from "react";
import { Link } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useBusy } from "../busy.ts";
import { useConfirm } from "../components/ConfirmDialog.tsx";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { INTEREST_LABELS } from "../labels.ts";
import type { Companion, OwnCompanion } from "../types.ts";
import { useApi } from "../useApi.ts";

export function Companions() {
  const own = useApi<OwnCompanion>("/me/companion");
  const list = useApi<{ companions: Companion[] }>(own.data?.optedIn ? "/companions" : null);
  const toast = useToast();
  const askConfirm = useConfirm();
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  const run = (job: () => Promise<unknown>, message: string) => {
    setError("");
    void guard(async () => {
      try {
        await job();
        own.reload();
        list.reload();
        toast(message);
      } catch (e) {
        setError(messageOf(e));
      }
    });
  };
  const optIn = (optedIn: boolean, about: string) =>
    run(
      () => sendJson("/me/companion", "PUT", { optedIn, about }),
      optedIn ? "Đã lưu" : "Đã tắt tìm bạn đồng hành",
    );
  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    optIn(true, str(new FormData(e.currentTarget), "about"));
  };
  const onBlock = async (c: Companion) => {
    const ok = await askConfirm({
      title: `Chặn ${c.displayName}? Hai người sẽ không thấy nhau nữa.`,
      confirmLabel: "Chặn",
      danger: true,
    });
    if (ok) run(() => api(`/me/blocks/${c.userId}`, { method: "PUT" }), "Đã chặn");
  };

  return (
    <section className="feed">
      <title>Bạn đồng hành · AI Travel Planner</title>
      <h1>Bạn đồng hành</h1>
      <p className="lede">
        Chỉ những người đã bật mới thấy nhau. Điểm hợp được chấm từ sở thích trong{" "}
        <Link to="/profile">hồ sơ</Link>; tên và lời giới thiệu không được gửi cho AI.
      </p>
      {own.error ? (
        <ErrorState message={messageOf(own.error)} onRetry={own.reload} />
      ) : (
        !own.data && <Loading />
      )}
      {own.data && (
        <form key={String(own.data.optedIn)} className="form panel" onSubmit={onSubmit}>
          <label className="field">
            <span>Giới thiệu ngắn (người đã bật sẽ thấy)</span>
            <textarea name="about" rows={2} maxLength={300} defaultValue={own.data.about} />
          </label>
          <div className="action-row">
            <button type="submit" className="btn-primary" disabled={busy}>
              {own.data.optedIn ? "Lưu giới thiệu" : "Bật tìm bạn đồng hành"}
            </button>
            {own.data.optedIn && (
              <button
                type="button"
                className="btn-ghost-solid"
                disabled={busy}
                onClick={() => optIn(false, "")}
              >
                Tắt
              </button>
            )}
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      {own.data?.optedIn &&
        (list.error ? (
          <ErrorState message={messageOf(list.error)} onRetry={list.reload} />
        ) : (
          !list.data && <Loading label="Đang chấm điểm hợp…" />
        ))}
      {own.data?.optedIn && list.data?.companions.length === 0 && (
        <EmptyState title="Chưa có ai khác bật tìm bạn đồng hành" />
      )}
      {own.data?.optedIn && (
        <ul className="cards one">
          {list.data?.companions.map((c) => (
            <li key={c.userId} className="panel card">
              <div className="page-head">
                <strong>{c.displayName}</strong>
                <span className="score">
                  {c.score}
                  <small>/100 {c.source === "ai" ? "AI chấm" : "theo sở thích chung"}</small>
                </span>
              </div>
              {c.about && <p>{c.about}</p>}
              <p className="muted small">{c.reason}</p>
              {c.interests.length > 0 && (
                <p className="small">
                  {c.interests.map((code) => INTEREST_LABELS[code] ?? code).join(" · ")}
                </p>
              )}
              <CompanionActions
                companion={c}
                busy={busy}
                onBlock={() => void onBlock(c)}
                onReport={(reason) =>
                  run(
                    () => sendJson(`/companions/${c.userId}/reports`, "POST", { reason }),
                    "Đã gửi báo cáo cho quản trị viên",
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}
      {own.data && own.data.blocked.length > 0 && (
        <div className="panel">
          <h2>Đã chặn</h2>
          <ul className="plan-list">
            {own.data.blocked.map((b) => (
              <li key={b.userId}>
                {b.displayName}
                <button
                  type="button"
                  className="btn-link"
                  disabled={busy}
                  onClick={() =>
                    run(() => api(`/me/blocks/${b.userId}`, { method: "DELETE" }), "Đã bỏ chặn")
                  }
                >
                  Bỏ chặn
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function CompanionActions({
  companion,
  busy,
  onBlock,
  onReport,
}: {
  companion: Companion;
  busy: boolean;
  onBlock: () => void;
  onReport: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const reason = str(new FormData(e.currentTarget), "reason").trim();
    if (!reason) return;
    setOpen(false);
    onReport(reason);
  };
  return (
    <>
      <p className="post-actions">
        <button type="button" className="btn-link" disabled={busy} onClick={onBlock}>
          Chặn
        </button>
        <button
          type="button"
          className="btn-link"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          Báo cáo
        </button>
      </p>
      {open && (
        <form className="inline-form" onSubmit={onSubmit}>
          <label className="grow">
            <span className="visually-hidden">Lý do báo cáo {companion.displayName}</span>
            <input name="reason" required maxLength={500} placeholder="Lý do báo cáo" />
          </label>
          <button type="submit" className="btn-ghost-solid" disabled={busy}>
            Gửi báo cáo
          </button>
        </form>
      )}
    </>
  );
}
