import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useUser } from "../auth.ts";
import { useRecent } from "../recent.ts";
import { api, messageOf, sendJson } from "../api.ts";
import { useBusy } from "../busy.ts";
import { AgentProgress } from "../components/AgentProgress.tsx";
import { PlacePicker } from "../components/PlacePicker.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { TripPreview } from "../components/TripPreview.tsx";
import { imageSrc } from "../images.ts";
import { isVndInput } from "../labels.ts";
import { usePlaces, type PlaceSummary } from "../places.ts";
import { useApi } from "../useApi.ts";
import type { Plan, Proposal, Trip } from "../types.ts";
import type { Group } from "./Groups.tsx";

const MAX_DATES = 7;
// The server checks dates against Ho Chi Minh City time, so does the form.
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

// The closest places with a photo, for the stamps of the waiting screen.
const nearby = (start: PlaceSummary, places: PlaceSummary[]) => {
  const distance = (p: PlaceSummary) => Math.hypot(p.lat - start.lat, p.lon - start.lon);
  return places
    .filter((p) => p.candidate && p.image && imageSrc(p.image.page, 1) && p.id !== start.id)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, 30);
};

export function NewTrip() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const recent = useRecent(useUser()?.id);
  const { places, error: placesError } = usePlaces();
  // null while the list loads: the group select waits for it
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [groupsError, setGroupsError] = useState("");
  const [who, setWho] = useState(params.get("group") ?? ""); // "" = individual
  const [amount, setAmount] = useState("1500000");
  const [dates, setDates] = useState([today()]);
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("21:00");
  const [start, setStart] = useState<PlaceSummary | null>(null);
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();
  const [manual, setManual] = useState(false);
  const { data: calendar } = useApi<{ holidays: { date: string; name: string }[] }>("/holidays");
  const holidays = calendar?.holidays.filter((h) => dates.includes(h.date)) ?? [];
  // The trip a failed proposal request belongs to, reused only while the body is unchanged.
  const made = useRef<{ body: string; id: string } | null>(null);
  // ?start=<placeId> preselects the starting point once, when the places have loaded.
  const presetId = params.get("start");
  const presetDone = useRef(false);

  useEffect(() => {
    api<{ groups: Group[] }>("/groups").then(
      (r) => setGroups(r.groups),
      (e: unknown) => {
        setGroups([]);
        setGroupsError(messageOf(e));
      },
    );
  }, []);

  useEffect(() => {
    if (presetDone.current || !presetId || places.length === 0) return;
    presetDone.current = true;
    const hit = places.find((p) => p.id === presetId);
    if (hit) setStart(hit);
  }, [places, presetId]);

  const group = groups?.find((g) => g.id === who);
  const own = isVndInput(amount) ? Number(amount) : null;

  const setDate = (i: number, v: string) => setDates((d) => d.map((x, j) => (j === i ? v : x)));
  const hoursOk = from < to;
  const waiting = busy && !manual && start !== null;

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const byHand = (e.nativeEvent.submitter as HTMLButtonElement | null)?.value === "manual";
    setManual(byHand);
    setError("");
    if (!start) return setError("Hãy chọn điểm xuất phát.");
    if (dates.some((d) => !d)) return setError("Hãy chọn đủ các ngày đi.");
    if (new Set(dates).size !== dates.length) return setError("Có ngày bị chọn hai lần.");
    if (!hoursOk) return setError("Giờ bắt đầu phải trước giờ kết thúc.");
    void guard(async () => {
      try {
        const body = {
          groupId: who || null,
          dates,
          hours: { from, to },
          startingPoint: start.id,
          ...(who ? {} : { amountVnd: Number(amount) }),
        };
        if (byHand) {
          const { id } = await sendJson<Trip>("/trips", "POST", body);
          const plan = await api<Plan>(`/trips/${id}/manual-plan`, { method: "POST" });
          return void navigate(`/plans/${plan.id}`);
        }
        const json = JSON.stringify(body);
        if (made.current?.body !== json) {
          made.current = { body: json, id: (await sendJson<Trip>("/trips", "POST", body)).id };
        }
        const p = await api<Proposal>(`/trips/${made.current.id}/proposals`, { method: "POST" });
        void navigate(`/proposals/${p.id}`);
      } catch (err) {
        setError(messageOf(err));
      }
    });
  };

  return (
    <section className="trip-page">
      <title>Lập lịch trình · AI Travel Planner</title>
      <Stepper step={1} />
      <h1>Lập lịch trình</h1>
      <p className="lede">
        Điền phiếu chuyến đi rồi nhờ trợ lý đề xuất địa điểm để bạn chọn, hoặc tự lập với cùng dữ
        liệu và cùng bộ kiểm tra.
      </p>
      <div className="trip-slip" data-waiting={waiting || undefined}>
        <form className="form" onSubmit={onSubmit} aria-busy={busy} hidden={waiting}>
          <fieldset className="plain-set" disabled={busy}>
            <div>
              <PlacePicker places={places} label="Điểm xuất phát" onPick={setStart} />
              {start && (
                <p className="picked">
                  Xuất phát từ <strong>{start.name}</strong>
                </p>
              )}
              {placesError && <p className="status-error">{placesError}</p>}
            </div>
            <div className="trip-pair">
              <label className="field">
                <span>Đi cùng</span>
                <select
                  value={who}
                  disabled={groups === null}
                  onChange={(e) => setWho(e.target.value)}
                >
                  <option value="">Chỉ mình tôi</option>
                  {groups?.map((g) => (
                    <option key={g.id} value={g.id}>
                      Nhóm: {g.name}
                    </option>
                  ))}
                </select>
                {groups === null && <span className="field-hint">Đang tải danh sách nhóm…</span>}
                {groupsError && (
                  <span className="field-hint status-error">Chưa tải được nhóm: {groupsError}</span>
                )}
              </label>
              {who ? (
                <p className="muted small">
                  Ngân sách lấy từ tổng ngân sách và mức trần của từng thành viên trong nhóm.
                </p>
              ) : (
                <label className="field">
                  <span>Ngân sách của bạn (₫)</span>
                  <input
                    type="number"
                    required
                    min={0}
                    max={1000000000}
                    step={1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
              )}
            </div>

            <fieldset className="dates">
              <legend>Ngày đi (tối đa {MAX_DATES})</legend>
              {dates.map((d, i) => (
                <div key={i} className="date-row">
                  <label className="field">
                    <span className="visually-hidden">Ngày {i + 1}</span>
                    <input
                      type="date"
                      required
                      min={today()}
                      value={d}
                      onChange={(e) => setDate(i, e.target.value)}
                    />
                  </label>
                  {dates.length > 1 && (
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => setDates((l) => l.filter((_, j) => j !== i))}
                    >
                      Xoá ngày {i + 1}
                    </button>
                  )}
                </div>
              ))}
              {dates.length < MAX_DATES && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => setDates((l) => [...l, ""])}
                >
                  + Thêm ngày
                </button>
              )}
            </fieldset>

            {holidays.map((h) => (
              <p key={h.date} className="notice small">
                {h.date.split("-").reverse().join("/")} là {h.name}: nhiều nơi có thể đổi giờ hoặc
                nghỉ. Trợ lý sẽ ưu tiên nơi có giờ ngày lễ rõ ràng.
              </p>
            ))}

            <div className="hours-row">
              <label className="field">
                <span>Từ giờ</span>
                <input
                  type="time"
                  required
                  value={from}
                  aria-invalid={!hoursOk || undefined}
                  aria-describedby={hoursOk ? undefined : "hours-error"}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Đến giờ</span>
                <input
                  type="time"
                  required
                  value={to}
                  aria-invalid={!hoursOk || undefined}
                  aria-describedby={hoursOk ? undefined : "hours-error"}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </div>
            {!hoursOk && (
              <p id="hours-error" className="status-error small">
                Giờ bắt đầu phải trước giờ kết thúc.
              </p>
            )}
          </fieldset>

          {error && (
            <p role="alert" className="status-error">
              {error}
            </p>
          )}
          <div className="action-row">
            <button type="submit" value="agent" className="btn-primary" disabled={busy}>
              Nhờ trợ lý đề xuất
            </button>
            <button type="submit" value="manual" className="btn-ghost-solid" disabled={busy}>
              Tự lập lịch
            </button>
          </div>
        </form>
        {waiting ? (
          <AgentProgress
            label="Trợ lý đang chọn địa điểm"
            note={`Trong lúc chờ, đây là vài nơi gần ${start.name}`}
            places={nearby(start, places)}
            start={start}
            limit={90}
          />
        ) : (
          <TripPreview
            start={start}
            places={places}
            dates={dates}
            from={from}
            to={to}
            budgetVnd={who ? (group?.totalVnd ?? null) : own}
            groupName={group?.name}
          />
        )}
      </div>
      {recent.length > 0 && (
        <nav className="trip-recent" aria-labelledby="recent-heading">
          <h2 id="recent-heading">Gần đây</h2>
          <ul>
            {recent.map((r) => (
              <li key={r.id}>
                <Link to={`/${r.kind}s/${r.id}`}>{r.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </section>
  );
}
