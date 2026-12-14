import { useState } from "react";
import { ApiError, messageOf, problemSlug, sendJson } from "../api.ts";
import { useBusy } from "../busy.ts";
import { AgentWarning } from "../components/AgentWarning.tsx";
import { PlacePicker } from "../components/PlacePicker.tsx";
import { SpendingPanel } from "../components/SpendingPanel.tsx";
import { StopCard } from "../components/StopCard.tsx";
import { Violations, violationsOfStop } from "../components/Violations.tsx";
import { dateLabel, groupByDay, plusHour } from "../planUtil.ts";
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

export function PlanEditor({ plan, trip, members, places, byId, onPlan, reload }: Props) {
  const [stops, setStops] = useState<Stop[]>(plan.stops);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rejected, setRejected] = useState<Violation[]>([]);
  const [addDate, setAddDate] = useState(trip.dates[0] ?? "");
  const { busy, guard } = useBusy();
  const { menus, ensure } = useMenus(stops.map((s) => s.place));
  const dirty = JSON.stringify(stops) !== JSON.stringify(plan.stops);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Thành viên";

  const adopt = (p: Plan) => (onPlan(p), setStops(p.stops));
  const run = (job: () => Promise<void>) => {
    setError("");
    setNotice("");
    setRejected([]);
    return guard(async () => {
      try {
        await job();
      } catch (e) {
        setError(messageOf(e));
        if (problemSlug(e) === "plan-invalid") setRejected(asViolations(e));
        if (problemSlug(e) === "revision-conflict") {
          try {
            adopt(await reload());
          } catch {
            setError(
              "Lịch trình đã được thay đổi ở nơi khác nhưng chưa tải lại được. Các chỉnh sửa của bạn vẫn được giữ, hãy tải lại trang.",
            );
          }
        }
      }
    });
  };

  const onSaveChanges = () =>
    void run(async () => {
      adopt(await sendJson<Plan>(`/plans/${plan.id}`, "PUT", { revision: plan.revision, stops }));
      setNotice("Đã lưu thay đổi.");
    });
  const onShare = () =>
    void run(async () => {
      adopt(await sendJson<Plan>(`/plans/${plan.id}/save`, "POST", { revision: plan.revision }));
      setNotice(trip.groupId ? "Đã lưu và chia sẻ cho nhóm." : "Đã lưu lịch trình.");
    });

  const onAdd = (p: PlaceSummary) =>
    void run(async () => {
      const first = (await ensure(p.id))[0];
      if (!first) return setError("Địa điểm này chưa có thực đơn nên chưa thêm được.");
      const start = trip.hours.from;
      const added: Stop = {
        date: addDate,
        place: p.id,
        start,
        end: plusHour(start),
        items: [{ item: first.id, qty: 1, for: members.map((m) => m.id) }],
      };
      setStops((l) => [...l, added]);
    });

  const markers = dirty ? [] : plan.violations; // pointers index the saved order
  const days = groupByDay(stops);
  const saved = plan.status === "saved";

  return (
    <>
      <AgentWarning warning={plan.warning} />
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

      <SpendingPanel spending={plan.spending} name={nameOf} />
      {dirty && (
        <p className="muted small">
          Số tiền hiển thị là của bản đã lưu gần nhất, chưa gồm thay đổi.
        </p>
      )}

      <Violations list={rejected} title="Chưa thể chia sẻ vì lịch trình còn vi phạm" />
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <div className="action-bar">
        <button
          type="button"
          className="btn-ghost-solid"
          disabled={busy || !dirty}
          onClick={onSaveChanges}
        >
          Lưu thay đổi
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={busy || dirty}
          title={dirty ? "Hãy lưu thay đổi trước" : undefined}
          onClick={onShare}
        >
          {trip.groupId ? "Lưu và chia sẻ cho nhóm" : "Lưu lịch trình"}
        </button>
      </div>
    </>
  );
}
