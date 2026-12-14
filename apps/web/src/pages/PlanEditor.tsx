import { useEffect, useRef, useState } from "react";
import { ApiError, messageOf, problemSlug, sendJson } from "../api.ts";
import { useBusy } from "../busy.ts";
import { AgentWarning } from "../components/AgentWarning.tsx";
import { PlacePicker } from "../components/PlacePicker.tsx";
import { SpendingPanel } from "../components/SpendingPanel.tsx";
import { StopCard } from "../components/StopCard.tsx";
import { useToast } from "../components/Toast.tsx";
import { Violations, violationsOfStop } from "../components/Violations.tsx";
import { DRAFT_PREFIX, dateLabel, groupByDay, newStopTimes } from "../planUtil.ts";
import { placeName, type PlaceSummary } from "../places.ts";
import { useMenus } from "../usePlan.ts";
import type { Plan, Stop, Trip, Violation } from "../types.ts";

interface Props {
  plan: Plan;
  trip: Trip;
  members: { id: string; name: string }[];
  places: PlaceSummary[];
  byId: Map<string, PlaceSummary>;
  onPlan: (p: Plan) => void;
  reload: () => Promise<Plan>;
}

const asViolations = (e: unknown): Violation[] =>
  e instanceof ApiError && Array.isArray(e.body.violations)
    ? (e.body.violations as Violation[])
    : [];

const TIMES_MESSAGE = "Hãy nhập đủ giờ bắt đầu và kết thúc.";

const draftKey = (planId: string) => `${DRAFT_PREFIX}${planId}`;

const isStop = (s: unknown): s is Stop =>
  !!s &&
  typeof s === "object" &&
  typeof (s as Stop).date === "string" &&
  typeof (s as Stop).place === "string" &&
  typeof (s as Stop).start === "string" &&
  typeof (s as Stop).end === "string" &&
  Array.isArray((s as Stop).items);

// The unsaved stops kept for this plan, if they were edited from the revision that is still current.
function readDraft(planId: string, revision: number): Stop[] | null {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(draftKey(planId)) ?? "null");
    if (!raw || typeof raw !== "object") return null;
    const d = raw as { revision?: unknown; stops?: unknown };
    if (d.revision === revision && Array.isArray(d.stops) && d.stops.every(isStop)) return d.stops;
  } catch {
    // a damaged entry is ignored
  }
  return null;
}

function writeDraft(planId: string, revision: number, stops: Stop[] | null) {
  try {
    if (stops) sessionStorage.setItem(draftKey(planId), JSON.stringify({ revision, stops }));
    else sessionStorage.removeItem(draftKey(planId));
  } catch {
    // storage full or blocked: the edits stay on the page, only the restore is lost
  }
}

export function PlanEditor({ plan, trip, members, places, byId, onPlan, reload }: Props) {
  // Unsaved stops from an earlier visit to this plan, if any (read once, on mount).
  const [initialDraft] = useState(() => readDraft(plan.id, plan.revision));
  const [stops, setStops] = useState<Stop[]>(initialDraft ?? plan.stops);
  const [restored, setRestored] = useState(
    () => initialDraft !== null && JSON.stringify(initialDraft) !== JSON.stringify(plan.stops),
  );
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [rejected, setRejected] = useState<Violation[]>([]);
  const [addDate, setAddDate] = useState(trip.dates[0] ?? "");
  const { busy, guard } = useBusy();
  const toast = useToast();
  const { menus, ensure } = useMenus(stops.map((s) => s.place));
  const dirty = JSON.stringify(stops) !== JSON.stringify(plan.stops);
  const blankTimes = stops.some((s) => !s.start || !s.end);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Thành viên";
  // The anchor of a stop just added, scrolled into view once it has rendered.
  const scrollTarget = useRef<string | null>(null);
  const rejectedRef = useRef<HTMLDivElement>(null);

  // Unsaved edits stay in this tab (keyed by plan and revision), so in-app navigation does not lose them.
  useEffect(() => {
    writeDraft(plan.id, plan.revision, dirty ? stops : null);
  }, [plan.id, plan.revision, dirty, stops]);

  // Leaving the page (closing the tab, a reload) with unsaved edits asks the browser to confirm.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!scrollTarget.current) return;
    document
      .getElementById(scrollTarget.current)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
    scrollTarget.current = null;
  }, [stops]);

  // A refused share shows its violation list where the author can read it.
  useEffect(() => {
    if (rejected.length > 0) rejectedRef.current?.scrollIntoView({ block: "start" });
  }, [rejected]);

  const adopt = (p: Plan) => {
    onPlan(p);
    setStops(p.stops);
    setRestored(false);
  };
  const run = (job: () => Promise<void>) => {
    setError("");
    setConflict(false);
    setRejected([]);
    return guard(async () => {
      try {
        await job();
      } catch (e) {
        if (problemSlug(e) === "revision-conflict") {
          try {
            adopt(await reload());
            setConflict(true);
            toast(messageOf(e));
          } catch {
            setError(
              "Lịch trình đã được thay đổi ở nơi khác nhưng chưa tải lại được. Các chỉnh sửa của bạn vẫn được giữ, hãy tải lại trang.",
            );
          }
          return;
        }
        setError(messageOf(e));
        if (problemSlug(e) === "plan-invalid") setRejected(asViolations(e));
      }
    });
  };

  // Saves the edits as a draft: only the PUT.
  const onSaveDraft = () => {
    if (blankTimes) return setError(TIMES_MESSAGE);
    void run(async () => {
      adopt(await sendJson<Plan>(`/plans/${plan.id}`, "PUT", { revision: plan.revision, stops }));
      toast("Đã lưu bản nháp");
    });
  };
  // Saves the current revision and shares it with the group.
  const shared = () => (trip.groupId ? "Đã lưu và chia sẻ cho nhóm" : "Đã lưu lịch trình");
  const onShare = () =>
    void run(async () => {
      adopt(await sendJson<Plan>(`/plans/${plan.id}/save`, "POST", { revision: plan.revision }));
      toast(shared());
    });
  // Unsaved edits: the PUT and then the save of the revision it returned, in one guard.
  const onSaveAndShare = () => {
    if (blankTimes) return setError(TIMES_MESSAGE);
    void run(async () => {
      const draft = await sendJson<Plan>(`/plans/${plan.id}`, "PUT", {
        revision: plan.revision,
        stops,
      });
      adopt(draft);
      adopt(await sendJson<Plan>(`/plans/${plan.id}/save`, "POST", { revision: draft.revision }));
      toast(shared());
    });
  };

  const onAdd = (p: PlaceSummary) =>
    void run(async () => {
      const first = (await ensure(p.id))[0];
      if (!first) return setError("Địa điểm này chưa có thực đơn nên chưa thêm được.");
      const { start, end } = newStopTimes(stops, addDate, trip.hours);
      const added: Stop = {
        date: addDate,
        place: p.id,
        start,
        end,
        items: [{ item: first.id, qty: 1, for: members.map((m) => m.id) }],
      };
      scrollTarget.current = `stop-${stops.length}`;
      setStops((l) => [...l, added]);
      toast(`Đã thêm ${p.name}, nhớ lưu`);
    });

  const markers = dirty ? [] : plan.violations; // pointers index the saved order
  const days = groupByDay(stops);
  const saved = plan.status === "saved";
  const shareLabel = saved
    ? trip.groupId
      ? "Đã chia sẻ · Lưu lại"
      : "Đã lưu · Lưu lại"
    : trip.groupId
      ? "Lưu và chia sẻ cho nhóm"
      : "Lưu lịch trình";

  return (
    <>
      <AgentWarning warning={plan.warning} />
      {restored && (
        <p className="notice" role="status">
          Đã khôi phục thay đổi chưa lưu.{" "}
          <button
            type="button"
            className="btn-link"
            onClick={() => {
              setStops(plan.stops);
              setRestored(false);
            }}
          >
            Bỏ thay đổi
          </button>
        </p>
      )}
      {conflict && (
        <p className="status-error" role="alert">
          Lịch trình đã được thay đổi ở nơi khác. Các chỉnh sửa của bạn trên trang này đã được thay
          bằng bản mới nhất.
        </p>
      )}
      {saved && (
        <p className="panel saved-note" role="status">
          Bản này đã được lưu{trip.groupId && " và chia sẻ cho nhóm"}. Nếu sửa tiếp, hãy lưu và chia
          sẻ lại.
        </p>
      )}
      {dirty && (
        <p className="muted small">
          Bạn có thay đổi chưa lưu; kết quả kiểm tra bên dưới là của bản đã lưu gần nhất.
        </p>
      )}
      <Violations list={plan.violations} />
      <fieldset className="plain-set" disabled={busy}>
        {days.map((d) => (
          <div key={d.date} className="day">
            <h2>{dateLabel(d.date)}</h2>
            <ol className="stops">
              {d.stops.map(({ stop, index }) => (
                <StopCard
                  key={index}
                  id={`stop-${index}`}
                  stop={stop}
                  number={index + 1}
                  name={placeName(byId, stop.place)}
                  menu={menus.get(stop.place)}
                  members={members}
                  violations={violationsOfStop(markers, index)}
                  onChange={(s) => setStops((l) => l.map((x, i) => (i === index ? s : x)))}
                  onRemove={() => setStops((l) => l.filter((_, i) => i !== index))}
                />
              ))}
            </ol>
          </div>
        ))}
        {stops.length === 0 && <p className="status">Lịch trình chưa có điểm dừng nào.</p>}

        <div className="panel add-stop">
          <h2>Thêm điểm dừng</h2>
          <label className="field">
            <span>Ngày</span>
            <select value={addDate} onChange={(e) => setAddDate(e.target.value)}>
              {trip.dates.map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d)}
                </option>
              ))}
            </select>
          </label>
          <PlacePicker places={places} label="Địa điểm" candidatesOnly onPick={onAdd} />
        </div>
      </fieldset>

      <SpendingPanel spending={plan.spending} name={nameOf} grouped={trip.groupId !== null} />
      {dirty && (
        <p className="muted small">
          Số tiền hiển thị là của bản đã lưu gần nhất, chưa gồm thay đổi.
        </p>
      )}

      <div ref={rejectedRef}>
        <Violations list={rejected} title="Chưa thể chia sẻ vì lịch trình còn vi phạm" />
      </div>
      {blankTimes && (
        <p role="alert" className="status-error">
          {TIMES_MESSAGE}
        </p>
      )}
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      <div className="action-bar">
        {plan.violations.length > 0 && (
          <p className="small status-error">
            Còn {plan.violations.length} vi phạm; máy chủ sẽ từ chối khi chia sẻ.
          </p>
        )}
        {dirty ? (
          <>
            <button type="button" className="btn-ghost-solid" disabled={busy} onClick={onSaveDraft}>
              Lưu nháp
            </button>
            <button type="button" className="btn-primary" disabled={busy} onClick={onSaveAndShare}>
              Lưu thay đổi và chia sẻ
            </button>
          </>
        ) : (
          // Always enabled: pressing it again sends the same revision, which the server replays.
          <button type="button" className="btn-primary" disabled={busy} onClick={onShare}>
            {shareLabel}
          </button>
        )}
      </div>
    </>
  );
}
