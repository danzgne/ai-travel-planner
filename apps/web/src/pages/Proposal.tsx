import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, api, messageOf, problemSlug, sendJson } from "../api.ts";
import { useUser } from "../auth.ts";
import { recordRecent, tripLabel } from "../recent.ts";
import { useBusy } from "../busy.ts";
import { AgentWarning } from "../components/AgentWarning.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { imageSrc } from "../images.ts";
import { categoryGroup, categoryLabel } from "../labels.ts";
import { usePlaces } from "../places.ts";
import type { Plan, Proposal as ProposalT, Trip } from "../types.ts";

type Choice = "pin" | "normal" | "remove";
const SLOTS: Record<string, string> = {
  morning: "Sáng",
  midday: "Trưa",
  afternoon: "Chiều",
  evening: "Tối",
};
const CHOICES: [Choice, string][] = [
  ["pin", "Ghim"],
  ["normal", "Bình thường"],
  ["remove", "Bỏ"],
];

export function Proposal() {
  const { proposalId = "" } = useParams();
  const navigate = useNavigate();
  const { byId } = usePlaces();
  const user = useUser();
  const [proposal, setProposal] = useState<ProposalT | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  const load = useCallback(
    () =>
      api<ProposalT>(`/proposals/${proposalId}`).then(setProposal, (e: unknown) =>
        setError(messageOf(e)),
      ),
    [proposalId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  // Remember this page for "Gần đây" on /trips/new. Best effort: the label needs the trip's dates.
  const userId = user?.id;
  const tripId = proposal?.tripId;
  useEffect(() => {
    if (!userId || !tripId) return;
    void api<Trip>(`/trips/${tripId}`).then(
      (t) =>
        recordRecent(userId, {
          kind: "proposal",
          id: proposalId,
          label: tripLabel("Đề xuất", t.dates),
        }),
      () => undefined,
    );
  }, [userId, tripId, proposalId]);

  const choose = (id: string, c: Choice) => {
    setBad((b) => b.filter((x) => x !== id));
    setChoices((m) => ({ ...m, [id]: c }));
  };

  const onConfirm = () => {
    if (!proposal) return;
    setError("");
    const ids = (c: Choice) =>
      proposal.places.map((p) => p.place).filter((id) => choices[id] === c);
    void guard(async () => {
      try {
        const plan = await sendJson<Plan>(`/proposals/${proposal.id}/confirm`, "POST", {
          pinned: ids("pin"),
          removed: ids("remove"),
        });
        void navigate(`/plans/${plan.id}`);
      } catch (e) {
        setError(messageOf(e));
        const slug = problemSlug(e);
        if (slug === "pin-unschedulable") {
          const named = e instanceof ApiError ? e.body.places : undefined;
          setBad(
            Array.isArray(named) ? named.filter((x): x is string => typeof x === "string") : [],
          );
        } else if (slug === "already-confirmed") await load();
      }
    });
  };

  if (!proposal)
    return error ? (
      <p role="alert" className="status status-error">
        {error}
      </p>
    ) : (
      <p className="status">Đang tải đề xuất…</p>
    );

  const left = proposal.places.filter((p) => choices[p.place] !== "remove").length;
  return (
    <section>
      <Stepper step={2} />
      <h1>Đề xuất của trợ lý</h1>
      <p className="lede">
        Ghim những nơi bạn nhất định muốn đến, bỏ những nơi không hợp. Bước tiếp theo trợ lý sẽ xếp
        lịch từ lựa chọn của bạn.
      </p>
      <AgentWarning warning={proposal.warning} />

      {proposal.status === "confirmed" && proposal.planId && (
        <p className="panel">
          Đề xuất này đã được xác nhận.{" "}
          <Link to={`/plans/${proposal.planId}`}>Mở lịch trình →</Link>
        </p>
      )}
      {proposal.status === "confirming" && (
        <p className="panel" role="status">
          Một lần xác nhận đang chạy. Hãy thử lại sau ít phút.{" "}
          <button type="button" className="btn-link" onClick={() => void load()}>
            Tải lại
          </button>
        </p>
      )}

      <ol className="proposal-list">
        {proposal.places.map((p) => {
          const info = byId.get(p.place);
          const src = info?.image ? imageSrc(info.image.page, 240) : null;
          const c = choices[p.place] ?? "normal";
          return (
            <li
              key={p.place}
              className="proposal-row"
              data-group={info ? categoryGroup(info.category) : undefined}
              data-choice={c}
              data-bad={bad.includes(p.place) || undefined}
            >
              <span className="proposal-thumb" aria-hidden="true">
                {src ? (
                  <img src={src} alt="" width={240} height={180} loading="lazy" />
                ) : (
                  <span className="result-placeholder">{(info?.name ?? "?").charAt(0)}</span>
                )}
              </span>
              <div className="proposal-body">
                <h2>{info?.name ?? p.place}</h2>
                <p className="muted small">
                  {info && `${categoryLabel(info.category)} · ${info.district} · `}
                  <span className="slot">{SLOTS[p.slot] ?? p.slot}</span> · Điểm{" "}
                  <strong>{p.score}</strong>
                </p>
                <p>{p.reason}</p>
                {bad.includes(p.place) && (
                  <p role="alert" className="status-error small">
                    Không xếp được địa điểm đã ghim này vào lịch.
                  </p>
                )}
              </div>
              <div
                className="toggle"
                role="group"
                aria-label={`Lựa chọn cho ${info?.name ?? p.place}`}
              >
                {CHOICES.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={c === value}
                    data-kind={value}
                    onClick={() => choose(p.place, value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ol>

      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      <div className="action-bar">
        <button
          type="button"
          className="btn-primary"
          disabled={busy || proposal.status === "confirmed" || left === 0}
          onClick={onConfirm}
        >
          {busy ? "Đang xếp lịch…" : "Xác nhận"}
        </button>
        <span className="muted small">
          Giữ {left}/{proposal.places.length} địa điểm
        </span>
      </div>
    </section>
  );
}
