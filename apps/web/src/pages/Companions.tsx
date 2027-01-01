import { useState, type ReactNode, type SubmitEvent } from "react";
import { Link } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { useConfirm } from "../components/ConfirmDialog.tsx";
import { InterestIcon } from "../components/InterestStamp.tsx";
import { Postmark, Seal } from "../components/Postal.tsx";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { INTEREST_LABELS } from "../labels.ts";
import type { Companion, OwnCompanion } from "../types.ts";
import { useApi } from "../useApi.ts";

function Interests({ codes }: { codes: string[] }) {
  return (
    <ul className="tags" aria-label="Sở thích">
      {codes.map((code) => (
        <li key={code}>
          <InterestIcon code={code} />
          {INTEREST_LABELS[code] ?? code}
        </li>
      ))}
    </ul>
  );
}

/** The card of another traveller. */
function NameCard({
  name,
  about,
  interests,
  aside,
  children,
}: {
  name: string;
  about: string;
  interests: string[];
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="namecard">
      <div className="namecard-head">
        <Seal name={name} />
        <strong>{name}</strong>
        {aside}
      </div>
      {about && <p className="namecard-about">{about}</p>}
      {interests.length > 0 && <Interests codes={interests} />}
      {children}
    </div>
  );
}

export function Companions() {
  const user = useUser();
  const profile = useApi<{ interests: string[] }>("/me/profile");
  // null until the user types: the box then shows the saved introduction
  const [draft, setDraft] = useState<string | null>(null);
  const own = useApi<OwnCompanion>("/me/companion");
  const list = useApi<{ companions: Companion[] }>(own.data?.optedIn ? "/companions" : null);
  const toast = useToast();
  const askConfirm = useConfirm();
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  const about = draft ?? own.data?.about ?? "";
  const live = own.data?.optedIn && about === own.data.about;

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
    optIn(true, about);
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
    <section className="postal-page">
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
        // the card others see, written in place
        <form className="intro-card" onSubmit={onSubmit}>
          <div className="intro-who">
            <p className="intro-state" data-live={live || undefined}>
              {live
                ? "Người khác đang thấy thẻ này"
                : own.data.optedIn
                  ? "Có thay đổi chưa lưu"
                  : "Chưa ai thấy thẻ này"}
            </p>
            <div className="intro-name">
              <Seal name={user?.displayName ?? ""} />
              <h2>{user?.displayName}</h2>
            </div>
            {profile.data && profile.data.interests.length > 0 ? (
              <Interests codes={profile.data.interests} />
            ) : (
              profile.data && (
                <div className="intro-none">
                  <div aria-hidden="true">
                    {["food", "photography", "history", "music"].map((code) => (
                      <span key={code} className="stamp-slot">
                        <InterestIcon code={code} />
                      </span>
                    ))}
                  </div>
                  <p className="small">
                    Bạn chưa chọn sở thích nào. <Link to="/profile">Thêm trong hồ sơ</Link> để có
                    điểm hợp.
                  </p>
                </div>
              )
            )}
          </div>
          <div className="intro-write">
            <Postmark />
            <label className="write-text">
              <span>Lời giới thiệu</span>
              <textarea
                name="about"
                rows={4}
                maxLength={300}
                value={about}
                placeholder="Ví dụ: thích đi bộ, chụp ảnh, dậy sớm"
                onChange={(e) => setDraft(e.target.value)}
              />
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
                  onClick={() => {
                    setDraft(null);
                    optIn(false, "");
                  }}
                >
                  Tắt
                </button>
              )}
              <span className="muted small">{about.length}/300</span>
            </div>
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
        <ul className="namecards">
          {list.data?.companions.map((c) => (
            <li key={c.userId}>
              <NameCard
                name={c.displayName}
                about={c.about}
                interests={c.interests}
                aside={
                  <span className="score">
                    {c.score}
                    <small>/100 {c.source === "ai" ? "AI chấm" : "theo sở thích chung"}</small>
                  </span>
                }
              >
                <p className="muted small">{c.reason}</p>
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
              </NameCard>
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
