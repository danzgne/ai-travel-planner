import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useUser } from "../auth.ts";
import { useRecent } from "../recent.ts";
import { api, messageOf, sendJson } from "../api.ts";
import { useBusy } from "../busy.ts";
import { PlacePicker } from "../components/PlacePicker.tsx";
import { Stepper } from "../components/Stepper.tsx";
import { usePlaces, type PlaceSummary } from "../places.ts";
import type { Proposal, Trip } from "../types.ts";
import type { Group } from "./Groups.tsx";

const MAX_DATES = 7;
// The server checks dates against Ho Chi Minh City time, so does the form.
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });

export function NewTrip() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const recent = useRecent(useUser()?.id);
  const { places, error: placesError } = usePlaces();
  const [groups, setGroups] = useState<Group[]>([]);
  const [who, setWho] = useState(params.get("group") ?? ""); // "" = individual
  const [amount, setAmount] = useState("1500000");
  const [dates, setDates] = useState([today()]);
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("21:00");
  const [start, setStart] = useState<PlaceSummary | null>(null);
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();
  // The trip a failed proposal request belongs to, reused only while the body is unchanged.
  const made = useRef<{ body: string; id: string } | null>(null);

  useEffect(() => {
    api<{ groups: Group[] }>("/groups").then(
      (r) => setGroups(r.groups),
      (e: unknown) => setError(messageOf(e)),
    );
  }, []);

  const setDate = (i: number, v: string) => setDates((d) => d.map((x, j) => (j === i ? v : x)));

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    if (!start) return setError("Hãy chọn điểm xuất phát.");
    if (dates.some((d) => !d)) return setError("Hãy chọn đủ các ngày đi.");
    if (new Set(dates).size !== dates.length) return setError("Có ngày bị chọn hai lần.");
    void guard(async () => {
      try {
        const body = {
          groupId: who || null,
          dates,
          hours: { from, to },
          startingPoint: start.id,
          ...(who ? {} : { amountVnd: Number(amount) }),
        };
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
    <section>
      <Stepper step={1} />
      <h1>Lập lịch trình</h1>
      <p className="lede">
        Cho trợ lý biết bạn đi khi nào, từ đâu và chi bao nhiêu. Trợ lý sẽ đề xuất các địa điểm để
        bạn chọn.
      </p>
      <form className="form panel narrow" onSubmit={onSubmit} aria-busy={busy}>
        <label className="field">
          <span>Đi cùng</span>
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Chỉ mình tôi</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Nhóm: {g.name}
              </option>
            ))}
          </select>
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
            <button type="button" className="btn-link" onClick={() => setDates((l) => [...l, ""])}>
              + Thêm ngày
            </button>
          )}
        </fieldset>

        <div className="hours-row">
          <label className="field">
            <span>Từ giờ</span>
            <input type="time" required value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field">
            <span>Đến giờ</span>
            <input type="time" required value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>

        <div>
          <PlacePicker places={places} label="Điểm xuất phát" onPick={setStart} />
          {start && (
            <p className="picked">
              Xuất phát từ <strong>{start.name}</strong>
            </p>
          )}
          {placesError && <p className="status-error">{placesError}</p>}
        </div>

        {error && (
          <p role="alert" className="status-error">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy ? "Đang lập đề xuất…" : "Nhờ trợ lý đề xuất"}
        </button>
        <p className="muted small" role="status">
          {busy ? "Trợ lý có thể mất đến khoảng 90 giây, xin đừng đóng trang." : ""}
        </p>
      </form>
      {recent.length > 0 && (
        <nav className="panel narrow" aria-labelledby="recent-heading">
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
