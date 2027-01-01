import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api, messageOf, problemSlug, sendJson, str } from "../api.ts";
import { useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { useConfirm } from "../components/ConfirmDialog.tsx";
import { Seal, StampArt } from "../components/Postal.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { formatDateTime, formatVnd, isVndInput, MAX_VND } from "../labels.ts";
import { dateLabel } from "../planUtil.ts";
import { usePlaces } from "../places.ts";
import type { Plan } from "../types.ts";
import type { Group } from "./Groups.tsx";
import { NotFound } from "./NotFound.tsx";

// The first date of a plan: its stops' dates, earliest first.
const firstDate = (p: Plan) => [...p.stops.map((s) => s.date)].sort()[0];

export function GroupDetail() {
  const { groupId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useUser();
  const { byId } = usePlaces();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [group, setGroup] = useState<Group | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [invite, setInvite] = useState("");
  const [copyNote, setCopyNote] = useState("");
  const inviteRef = useRef<HTMLInputElement>(null);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [plansError, setPlansError] = useState("");
  const [plansAttempt, setPlansAttempt] = useState(0);
  const { busy, guard } = useBusy();
  const joinedShown = useRef(false);

  useEffect(() => {
    let current = true;
    setPlansError("");
    api<{ plans: Plan[] }>(`/groups/${groupId}/plans`).then(
      (r) => {
        if (current) setPlans(r.plans);
      },
      (e: unknown) => {
        if (current) setPlansError(messageOf(e));
      },
    );
    return () => {
      current = false;
    };
  }, [groupId, plansAttempt]);

  useEffect(() => {
    let current = true;
    setLoadError("");
    api<Group>(`/groups/${groupId}`).then(
      (g) => {
        if (current) setGroup(g);
      },
      (e: unknown) => {
        if (!current) return;
        if (problemSlug(e) === "not-found") setNotFound(true);
        else setLoadError(messageOf(e));
      },
    );
    return () => {
      current = false;
    };
  }, [groupId, attempt]);

  // Arrived from an invite link: say so once, then drop the state so a reload does not repeat it.
  useEffect(() => {
    const joined = (location.state as { joined?: unknown } | null)?.joined === true;
    if (!joined || joinedShown.current) return;
    joinedShown.current = true;
    toast("Bạn đã tham gia nhóm");
    void navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate, toast]);

  function run<T>(job: () => Promise<T>, done: (r: T) => void | Promise<void>) {
    setError("");
    return guard(async () => {
      try {
        await done(await job());
      } catch (e) {
        setError(messageOf(e));
      }
    });
  }

  const onRename = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = str(f, "name").trim();
    const total = str(f, "totalVnd");
    if (!name) return setError("Tên nhóm không được để trống.");
    if (!isVndInput(total))
      return setError("Tổng ngân sách phải là số nguyên từ 0 đến 1.000.000.000 ₫.");
    void run(
      () => sendJson<Group>(`/groups/${groupId}`, "PATCH", { name, totalVnd: Number(total) }),
      (g) => {
        setGroup(g);
        toast("Đã lưu cài đặt nhóm");
      },
    );
  };

  const saveCap = (capVnd: number | null, message: string) =>
    run(
      () =>
        sendJson<Group>(`/groups/${groupId}/members/${user?.id}/spending-cap`, "PUT", { capVnd }),
      // the cap endpoint answers with the budget, not the whole group: merge it in
      (r) => {
        setGroup((g) => (g ? { ...g, ...r } : g));
        toast(message);
      },
    );

  const onCap = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = str(new FormData(e.currentTarget), "capVnd");
    if (raw !== "" && !isVndInput(raw))
      return setError("Mức trần phải là số nguyên từ 0 đến 1.000.000.000 ₫.");
    void saveCap(raw === "" ? null : Number(raw), "Đã lưu mức trần của bạn");
  };

  const onClearCap = async () => {
    const ok = await askConfirm({
      title: "Bỏ mức trần của bạn?",
      confirmLabel: "Bỏ mức trần",
    });
    if (ok) void saveCap(null, "Đã bỏ mức trần");
  };

  const onInvite = () =>
    void run(
      () => api<{ url: string }>(`/groups/${groupId}/invites`, { method: "POST" }),
      (r) => {
        setInvite(r.url);
        setCopyNote("");
      },
    );

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(invite);
      setCopyNote("");
      toast("Đã sao chép link mời");
    } catch {
      setCopyNote("Trình duyệt không cho sao chép tự động. Hãy chọn link rồi nhấn Ctrl+C.");
      inviteRef.current?.select();
    }
  };

  if (notFound)
    return (
      <NotFound
        title="Không tìm thấy nhóm"
        backTo="/groups"
        backLabel="← Quay lại danh sách nhóm"
      />
    );
  if (!group)
    return loadError ? (
      <section>
        <ErrorState
          message={loadError}
          onRetry={() => setAttempt((n) => n + 1)}
          backTo="/groups"
          backLabel="← Các nhóm"
        />
      </section>
    ) : (
      <Loading label="Đang tải nhóm…" />
    );

  const isOwner = user?.id === group.ownerId;
  return (
    <section className="postal-page">
      <title>{`${group.name} · AI Travel Planner`}</title>
      <Link to="/groups" className="back">
        ← Các nhóm
      </Link>
      <div className="envelope letter">
        <div className="envelope-body">
          <div className="envelope-head">
            <div>
              <h1>{group.name}</h1>
              <p className="letter-money">
                <strong>{formatVnd(group.totalVnd)}</strong> cho cả nhóm
                {group.lowestCapVnd !== null && (
                  <>
                    , mỗi người tối đa <strong>{formatVnd(group.lowestCapVnd)}</strong>
                  </>
                )}
              </p>
            </div>
            <span className="stamp" aria-hidden="true">
              <span className="stamp-letter">{group.name.charAt(0).toUpperCase()}</span>
            </span>
          </div>
          <h2>{group.members.length} người đi cùng</h2>
          <ul className="letter-members">
            {group.members.map((m) => {
              const you = m.userId === user?.id;
              return (
                <li key={m.userId}>
                  <Seal name={m.displayName} />
                  <div className="letter-name">
                    <strong>{m.displayName}</strong>{" "}
                    {m.userId === group.ownerId && <span className="badge">Chủ nhóm</span>}{" "}
                    {you && <span className="badge badge-you">Bạn</span>}
                  </div>
                  {you ? (
                    <form key={String(m.capVnd)} onSubmit={onCap} className="inline-form">
                      <label>
                        <span className="visually-hidden">Mức trần của bạn (₫)</span>
                        <input
                          name="capVnd"
                          type="number"
                          min={0}
                          max={MAX_VND}
                          step={1}
                          defaultValue={m.capVnd ?? ""}
                          placeholder="Không đặt"
                        />
                      </label>
                      <button type="submit" className="btn-primary" disabled={busy}>
                        Lưu
                      </button>
                      <button
                        type="button"
                        className="btn-link"
                        disabled={busy || m.capVnd === null}
                        onClick={() => void onClearCap()}
                      >
                        Bỏ mức trần
                      </button>
                    </form>
                  ) : (
                    <p className={m.capVnd === null ? "muted" : undefined}>
                      {m.capVnd === null ? "Không đặt mức trần" : `Tối đa ${formatVnd(m.capVnd)}`}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="muted small">
            Mỗi thành viên chỉ đặt được mức trần của chính mình. Khi lập lịch, mỗi người chi không
            quá mức trần thấp nhất trong nhóm và cả nhóm không quá tổng ngân sách.
          </p>
          <Link to={`/trips/new?group=${group.id}`} className="btn-primary btn-link-block">
            Lập lịch cho nhóm
          </Link>
        </div>
      </div>
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}

      <div className="side-page">
        <div>
          <h2>Lịch trình đã lưu</h2>
          {plansError ? (
            <ErrorState message={plansError} onRetry={() => setPlansAttempt((n) => n + 1)} />
          ) : plans === null ? (
            <Loading label="Đang tải lịch trình…" />
          ) : plans.length === 0 ? (
            <p className="muted">
              Nhóm chưa có lịch trình nào được chia sẻ. Lập lịch xong, bấm Lưu và chia sẻ cho nhóm
              thì lịch sẽ nằm ở đây.
            </p>
          ) : (
            <ul className="trip-cards">
              {plans.map((p) => {
                const first = firstDate(p);
                const ids = [...new Set(p.stops.map((s) => s.place))].slice(0, 4);
                return (
                  <li key={p.id}>
                    <Link to={`/plans/${p.id}`}>
                      <span className="trip-card-stamps" aria-hidden="true">
                        {ids.map((id) => (
                          <span key={id} className="stamp">
                            <StampArt place={byId.get(id)} width={250} />
                          </span>
                        ))}
                      </span>
                      <strong>
                        {first ? `Chuyến đi từ ${dateLabel(first)}` : "Chuyến đi chưa có ngày"}
                      </strong>
                      <span className="muted small">
                        {p.stops.length} điểm dừng · lưu lúc {formatDateTime(p.savedAt ?? "")}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="side-stack">
          <div className="panel">
            <h2>Mời bạn bè</h2>
            <button type="button" className="btn-primary" disabled={busy} onClick={onInvite}>
              Tạo link mời
            </button>
            {invite && (
              <div className="invite">
                <p className="small muted">
                  Link có hiệu lực 7 ngày, ai có link cũng tham gia được.
                </p>
                <div className="inline-form">
                  <input
                    ref={inviteRef}
                    readOnly
                    value={invite}
                    className="invite-url"
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Link mời"
                  />
                  <button type="button" className="btn-ghost-solid" onClick={() => void onCopy()}>
                    Sao chép
                  </button>
                </div>
                <p aria-live="polite" className="small">
                  {copyNote}
                </p>
              </div>
            )}
          </div>
          {isOwner && (
            <form key={group.name + group.totalVnd} onSubmit={onRename} className="form panel">
              <h2>Cài đặt nhóm</h2>
              <label className="field">
                <span>Tên nhóm</span>
                <input
                  name="name"
                  required
                  maxLength={80}
                  pattern=".*\S.*"
                  title="Không được để trống"
                  defaultValue={group.name}
                />
              </label>
              <label className="field">
                <span>Tổng ngân sách (₫)</span>
                <input
                  name="totalVnd"
                  type="number"
                  required
                  min={0}
                  max={MAX_VND}
                  step={1}
                  defaultValue={group.totalVnd}
                />
              </label>
              <button type="submit" className="btn-primary" disabled={busy}>
                Lưu thay đổi
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
