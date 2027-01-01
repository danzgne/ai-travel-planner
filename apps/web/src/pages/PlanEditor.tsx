import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { api, ApiError, messageOf, problemSlug, sendJson } from "../api.ts";
import { useBusy } from "../busy.ts";
import { AgentWarning } from "../components/AgentWarning.tsx";
import { PlacePicker } from "../components/PlacePicker.tsx";
import { ReportStop } from "../components/ReportStop.tsx";
import { SpendingPanel } from "../components/SpendingPanel.tsx";
import { RouteMap } from "../components/RouteMap.tsx";
import { DayHead, StopCard } from "../components/StopCard.tsx";
import { useToast } from "../components/Toast.tsx";
import { Violations, violationsOfStop } from "../components/Violations.tsx";
import {
  allowDrop,
  DRAFT_PREFIX,
  dateLabel,
  dayColor,
  groupByDay,
  moveToDay,
  newStopTimes,
  readDrop,
  reorderStops,
  sameStops,
  stopKey,
} from "../planUtil.ts";
import { formatVnd } from "../labels.ts";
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
  isAuthor: boolean;
  userId: string | undefined;
}

const POLL_MS = 5000;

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

export function PlanEditor({ plan, trip, members, places, byId, onPlan, isAuthor, userId }: Props) {
  // Unsaved stops from an earlier visit to this plan, if any (read once, on mount).
  const [initialDraft] = useState(() => readDraft(plan.id, plan.revision));
  const [stops, setStops] = useState<Stop[]>(initialDraft ?? plan.stops);
  const [restored, setRestored] = useState(
    () => initialDraft !== null && !sameStops(initialDraft, plan.stops),
  );
  const [error, setError] = useState("");
  // Someone else's newer version, while this page holds edits that are not in it.
  const [conflict, setConflict] = useState<Plan | null>(null);
  const [rejected, setRejected] = useState<Violation[]>([]);
  const [addDate, setAddDate] = useState(trip.dates[0] ?? "");
  const { busy, guard } = useBusy();
  const toast = useToast();
  const { menus, ensure } = useMenus(stops.map((s) => s.place));
  const dirty = !sameStops(stops, plan.stops);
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
    setConflict(null);
  };
  const editorOf = (p: Plan) =>
    p.editedBy && p.editedBy !== userId ? nameOf(p.editedBy) : "Một nơi khác";
  // Never drops an edit: a newer version is taken at once only when there is nothing to lose.
  const meet = (theirs: Plan) => {
    if (dirty && !sameStops(stops, theirs.stops)) return setConflict(theirs);
    adopt(theirs);
    toast(`${editorOf(theirs)} vừa sửa lịch trình, trang đã cập nhật`);
  };

  const onPolled = useRef<(theirs: Plan) => void>(() => undefined);
  useEffect(() => {
    onPolled.current = (theirs) => {
      if (busy || !plan.coEditing) return;
      if (theirs.revision > plan.revision) meet(theirs);
      else if (theirs.coEditing !== plan.coEditing || theirs.savedAt !== plan.savedAt)
        onPlan(theirs);
    };
  });
  useEffect(() => {
    if (!plan.coEditing) return;
    const timer = setInterval(() => {
      api<Plan>(`/plans/${plan.id}`).then(
        (theirs) => onPolled.current(theirs),
        () => undefined,
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [plan.id, plan.coEditing]);
  const run = (job: () => Promise<void>) => {
    setError("");
    setRejected([]);
    return guard(async () => {
      try {
        await job();
      } catch (e) {
        if (problemSlug(e) === "revision-conflict") {
          try {
            meet(await api<Plan>(`/plans/${plan.id}`));
          } catch {
            setError(
              "Lịch trình đã được thay đổi ở nơi khác nhưng chưa tải lại được. Các chỉnh sửa của bạn vẫn được giữ, hãy thử lại.",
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

  const onCoEditing = (enabled: boolean) =>
    void run(async () => {
      onPlan(await sendJson<Plan>(`/plans/${plan.id}/co-editing`, "PUT", { enabled }));
      toast(enabled ? "Cả nhóm sửa được lịch trình này" : "Chỉ còn bạn sửa được lịch trình này");
    });

  const onDrop = (e: DragEvent, date: string, index?: number) => {
    const dragged = readDrop(e);
    if (!dragged) return;
    if ("place" in dragged) {
      const place = byId.get(dragged.place);
      if (place) onAdd(place, date);
      return;
    }
    const from = dragged.stop;
    setStops((l) =>
      l[from]?.date !== date
        ? moveToDay(l, from, date, trip.hours)
        : index === undefined
          ? l
          : reorderStops(l, from, index),
    );
  };

  const onAdd = (p: PlaceSummary, date = addDate) =>
    void run(async () => {
      const first = (await ensure(p.id))[0];
      if (!first) return setError("Địa điểm này chưa có thực đơn nên chưa thêm được.");
      const { start, end } = newStopTimes(stops, date, trip.hours);
      const added: Stop = {
        date,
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
  const days = groupByDay(stops, trip.dates);
  const inPlan = (s: Stop) => plan.stops.some((x) => x.date === s.date && x.place === s.place);
  const swapWith = (index: number, other: number | undefined) =>
    other === undefined ? undefined : () => setStops((l) => reorderStops(l, index, other));
  // A stop keeps its card (open or closed) when it moves up or down, so the key follows the place.
  const keyOf = (list: { stop: Stop }[], at: number) => {
    const place = list[at]?.stop.place ?? "";
    return `${place}#${list.slice(0, at).filter((x) => x.stop.place === place).length}`;
  };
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
        <ConflictPanel
          who={editorOf(conflict)}
          mine={stops}
          theirs={conflict.stops}
          describe={(s) => `${dateLabel(s.date)} ${s.start}–${s.end} ${placeName(byId, s.place)}`}
          onTheirs={() => adopt(conflict)}
          onMine={() => {
            onPlan(conflict);
            setConflict(null);
          }}
        />
      )}
      <RouteMap days={days} byId={byId} start={byId.get(trip.startingPoint)} />
      {trip.groupId && isAuthor && (
        <label className="check co-editing">
          <input
            type="checkbox"
            checked={plan.coEditing === true}
            disabled={busy || plan.savedRevision === null}
            onChange={(e) => onCoEditing(e.target.checked)}
          />
          Cho cả nhóm cùng sửa
          {plan.savedRevision === null && (
            <span className="muted small">(lưu và chia sẻ lần đầu rồi mới bật được)</span>
          )}
        </label>
      )}
      {plan.coEditing && (
        <p className="muted small" role="status">
          Cả nhóm đang sửa chung, trang tự cập nhật.
          {plan.editedBy && ` Người sửa gần nhất: ${nameOf(plan.editedBy)}.`}
          {!isAuthor && ` Khi xong, ${nameOf(plan.authorId)} là người lưu bản chính thức.`}
        </p>
      )}
      {saved && isAuthor && (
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
      <fieldset className="plain-set editor" disabled={busy}>
        <div className="editor-days">
          {days.map((d, n) => (
            <div
              key={d.date}
              className="day"
              style={{ "--day": dayColor(n) } as CSSProperties}
              onDragOver={allowDrop}
              onDrop={(e) => onDrop(e, d.date)}
            >
              <DayHead date={d.date} />
              <ol className="stops">
                {d.stops.map(({ stop, index }, at) => (
                  <StopCard
                    key={keyOf(d.stops, at)}
                    id={`stop-${index}`}
                    stop={stop}
                    number={index + 1}
                    name={placeName(byId, stop.place)}
                    place={byId.get(stop.place)}
                    menu={menus.get(stop.place)}
                    members={members}
                    violations={violationsOfStop(markers, index)}
                    onChange={(s) => setStops((l) => l.map((x, i) => (i === index ? s : x)))}
                    onRemove={() => setStops((l) => l.filter((_, i) => i !== index))}
                    move={{
                      index,
                      dates: trip.dates,
                      onUp: swapWith(index, d.stops[at - 1]?.index),
                      onDown: swapWith(index, d.stops[at + 1]?.index),
                      onDate: (date) => setStops((l) => moveToDay(l, index, date, trip.hours)),
                      onDrop: (e) => onDrop(e, d.date, index),
                    }}
                  >
                    {inPlan(stop) && <ReportStop planId={plan.id} stop={stop} />}
                  </StopCard>
                ))}
              </ol>
              {d.stops.length === 0 && (
                <p className="day-empty muted">
                  Chưa có điểm dừng nào. Kéo một địa điểm vào đây, hoặc thêm ở mục Thêm điểm dừng.
                </p>
              )}
            </div>
          ))}
        </div>
        <div className="editor-side">
          <SpendingPanel spending={plan.spending} name={nameOf} grouped={trip.groupId !== null} />
          {dirty && (
            <p className="muted small">
              Số tiền hiển thị là của bản đã lưu gần nhất, chưa gồm thay đổi.
            </p>
          )}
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
            <PlacePicker
              places={places}
              label="Địa điểm"
              candidatesOnly
              draggable
              onPick={(p) => onAdd(p)}
            />
          </div>
        </div>
      </fieldset>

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
      {conflict === null && (
        <div className="action-bar">
          <p
            className="summary"
            data-over={plan.spending.totalVnd > plan.spending.budgetVnd || undefined}
          >
            Tổng <strong>{formatVnd(plan.spending.totalVnd)}</strong> /{" "}
            {formatVnd(plan.spending.budgetVnd)}
          </p>
          {plan.violations.length > 0 && (
            <p className="small status-error">
              Còn {plan.violations.length} vi phạm; máy chủ sẽ từ chối khi chia sẻ.
            </p>
          )}
          {dirty ? (
            <>
              <button
                type="button"
                className="btn-ghost-solid"
                disabled={busy}
                onClick={onSaveDraft}
              >
                {isAuthor ? "Lưu nháp" : "Lưu thay đổi"}
              </button>
              {isAuthor && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={onSaveAndShare}
                >
                  Lưu thay đổi và chia sẻ
                </button>
              )}
            </>
          ) : (
            // Always enabled: pressing it again sends the same revision, which the server replays.
            isAuthor && (
              <button type="button" className="btn-primary" disabled={busy} onClick={onShare}>
                {shareLabel}
              </button>
            )
          )}
        </div>
      )}
    </>
  );
}

interface ConflictProps {
  who: string;
  mine: Stop[];
  theirs: Stop[];
  describe: (s: Stop) => string;
  onTheirs: () => void;
  onMine: () => void;
}

function ConflictPanel({ who, mine, theirs, describe, onTheirs, onMine }: ConflictProps) {
  const without = (a: Stop[], b: Stop[]) =>
    a.filter((s) => !b.some((x) => stopKey(x) === stopKey(s)));
  const list = (title: string, stops: Stop[]) => (
    <div>
      <h3>{title}</h3>
      {stops.length === 0 ? (
        <p className="muted small">Không có gì khác.</p>
      ) : (
        <ul className="small">
          {stops.map((s, i) => (
            <li key={i}>
              {describe(s)} · {s.items.length} món
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <div className="panel warn-box conflict" role="alert">
      <h2>{who} vừa lưu một bản khác</h2>
      <p>
        Chưa có gì bị ghi đè. Chỉnh sửa của bạn vẫn còn trên trang này, hãy chọn bản để đi tiếp.
      </p>
      <div className="conflict-sides">
        {list("Chỉ có trong bản mới", without(theirs, mine))}
        {list("Chỉ có trong bản của bạn", without(mine, theirs))}
      </div>
      <div className="action-row">
        <button type="button" className="btn-primary" onClick={onTheirs}>
          Lấy bản mới, bỏ sửa của tôi
        </button>
        <button type="button" className="btn-ghost-solid" onClick={onMine}>
          Giữ bản của tôi để lưu đè
        </button>
      </div>
    </div>
  );
}
