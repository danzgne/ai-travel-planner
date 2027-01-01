import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError, api, messageOf, problemSlug, sendJson } from "../api.ts";
import { useUser } from "../auth.ts";
import { recordRecent, tripLabel } from "../recent.ts";
import { useBusy } from "../busy.ts";
import { AgentProgress } from "../components/AgentProgress.tsx";
import { AgentWarning } from "../components/AgentWarning.tsx";
import { StampArt } from "../components/Postal.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { categoryLabel } from "../labels.ts";
import { usePlaces } from "../places.ts";
import type { Plan, Proposal as ProposalT, ProposalPlace, Trip } from "../types.ts";
import { NotFound } from "./NotFound.tsx";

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

// The API's fallbackOf (apps/api/src/agent/agent.ts) gives score 0 and one of these two reasons to the
// places it adds without the model. Any other score-0 place is one the model scored, and is shown as such.
const FALLBACK_REASON = "Open on the trip's dates and within the budget.";
const isFallback = (p: { score: number; reason: string }) =>
  p.score === 0 && (p.reason === FALLBACK_REASON || p.reason.startsWith("Matches "));

export function Proposal() {
  const { proposalId = "" } = useParams();
  const navigate = useNavigate();
  const { byId } = usePlaces();
  const user = useUser();
  const [proposal, setProposal] = useState<ProposalT | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const { busy, guard } = useBusy();

  const load = useCallback(
    () =>
      api<ProposalT>(`/proposals/${proposalId}`).then(setProposal, (e: unknown) => {
        if (problemSlug(e) === "not-found") setNotFound(true);
        else setError(messageOf(e));
      }),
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

  if (notFound)
    return (
      <NotFound
        title="Không tìm thấy đề xuất"
        message="Đề xuất này không tồn tại hoặc không thuộc về bạn."
        backTo="/trips/new"
        backLabel="← Lập lịch trình mới"
      />
    );
  if (!proposal)
    return error ? (
      <p role="alert" className="status status-error">
        {error}
      </p>
    ) : (
      <p className="status">Đang tải đề xuất…</p>
    );

  const choiceOf = (id: string): Choice => choices[id] ?? "normal";
  const count = (c: Choice) => proposal.places.filter((p) => choiceOf(p.place) === c).length;
  const pins = count("pin");
  const kept = count("normal");
  const removed = count("remove");
  const locked = busy || proposal.status === "confirmed";

  // By part of the day; the places added without the model have no real slot, so they come last.
  const sections = [...new Set([...Object.keys(SLOTS), ...proposal.places.map((p) => p.slot)])]
    .map((slot): [string, string, ProposalPlace[]] => [
      slot,
      SLOTS[slot] ?? slot,
      proposal.places.filter((p) => p.slot === slot && !isFallback(p)),
    ])
    .concat([["", "Gợi ý thêm theo sở thích", proposal.places.filter(isFallback)]])
    .filter(([, , places]) => places.length > 0);

  return (
    <section className="postal-page">
      <title>Đề xuất của trợ lý · AI Travel Planner</title>
      <Stepper step={2} />
      <h1>Đề xuất của trợ lý</h1>
      <p className="lede">
        Ghim những nơi bạn nhất định muốn đến, bỏ những nơi không hợp. Bước tiếp theo trợ lý sẽ xếp
        lịch từ lựa chọn của bạn.
      </p>
      <p className="small">
        <Link to={`/runs/${proposal.runId}`}>Xem nhật ký chạy của trợ lý →</Link>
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

      {busy ? (
        <AgentProgress
          label="Trợ lý đang xếp lịch"
          note="Những nơi bạn giữ lại đang được xếp theo giờ mở cửa và đường đi"
          places={proposal.places.flatMap((p) => {
            const info = byId.get(p.place);
            return info && choiceOf(p.place) !== "remove" ? [info] : [];
          })}
        />
      ) : (
        sections.map(([slot, title, places]) => (
          <div key={slot} className="picks">
            <h2>
              {title} <span className="muted small">{places.length} nơi</span>
            </h2>
            <ul>
              {places.map((p) => {
                const info = byId.get(p.place);
                const c = choiceOf(p.place);
                const name = info?.name ?? p.place;
                return (
                  <li
                    key={p.place}
                    className="pick"
                    data-choice={c}
                    data-bad={bad.includes(p.place) || undefined}
                  >
                    <div className="pick-photo">
                      <StampArt place={info} width={500} />
                      {/* a fallback has no score or reason from the model */}
                      {!isFallback(p) && (
                        <p className="pick-score">
                          <span className="visually-hidden">Điểm hợp </span>
                          <strong>{p.score.toLocaleString("vi-VN")}</strong>
                          <span>/10</span>
                        </p>
                      )}
                    </div>
                    <div className="pick-body">
                      <h3>
                        <Link to={`/places/${p.place}`} target="_blank" rel="noopener">
                          {name}
                          <span className="visually-hidden"> (mở trong tab mới)</span>
                        </Link>
                      </h3>
                      {info && (
                        <p className="muted small">
                          {categoryLabel(info.category)} · {info.district}
                        </p>
                      )}
                      {!isFallback(p) && <p>{p.reason}</p>}
                      {bad.includes(p.place) && (
                        <p role="alert" className="status-error small">
                          Không xếp được địa điểm đã ghim này vào lịch.
                        </p>
                      )}
                      <div className="toggle" role="group" aria-label={`Lựa chọn cho ${name}`}>
                        {CHOICES.map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={c === value}
                            data-kind={value}
                            disabled={locked}
                            onClick={() => choose(p.place, value)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      <p className="muted small">
        Địa điểm đã ghim chắc chắn có trong lịch; địa điểm đã bỏ sẽ không xuất hiện.
      </p>
      <div className="action-bar">
        <button
          type="button"
          className="btn-primary"
          disabled={locked || proposal.status === "confirmed" || pins + kept === 0}
          onClick={onConfirm}
        >
          {busy ? "Đang xếp lịch…" : "Xác nhận"}
        </button>
        <p className="summary" aria-live="polite">
          Ghim <strong>{pins}</strong> · Giữ <strong>{kept}</strong> · Bỏ <strong>{removed}</strong>
        </p>
      </div>
    </section>
  );
}
