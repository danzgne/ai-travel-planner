import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useBusy } from "../busy.ts";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { MAX_VND, formatVnd, isVndInput } from "../labels.ts";

export interface Member {
  userId: string;
  displayName: string;
  capVnd: number | null;
}
export interface Group {
  id: string;
  name: string;
  ownerId: string;
  totalVnd: number;
  lowestCapVnd: number | null;
  members: Member[];
}

export function Groups() {
  const navigate = useNavigate();
  const toast = useToast();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [totalText, setTotalText] = useState("");
  const { busy, guard } = useBusy();

  useEffect(() => {
    let current = true;
    setLoadError("");
    api<{ groups: Group[] }>("/groups").then(
      (r) => {
        if (current) setGroups(r.groups);
      },
      (e: unknown) => {
        if (current) setLoadError(messageOf(e));
      },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  function onCreate(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = str(f, "name").trim();
    if (!name) return setError("Tên nhóm không được để trống.");
    if (!isVndInput(totalText))
      return setError("Tổng ngân sách phải là số nguyên từ 0 đến 1.000.000.000 ₫.");
    setError("");
    void guard(async () => {
      try {
        const g = await sendJson<Group>("/groups", "POST", { name, totalVnd: Number(totalText) });
        toast("Đã tạo nhóm");
        void navigate(`/groups/${g.id}`);
      } catch (err) {
        setError(messageOf(err));
      }
    });
  }

  return (
    <section>
      <title>Nhóm của bạn · AI Travel Planner</title>
      <h1>Nhóm của bạn</h1>
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      {loadError && <ErrorState message={loadError} onRetry={() => setAttempt((n) => n + 1)} />}
      {!groups && !loadError && <Loading label="Đang tải nhóm…" />}
      {groups?.length === 0 && (
        <EmptyState title="Bạn chưa thuộc nhóm nào.">
          <p className="muted">Tạo nhóm bên dưới, rồi mời bạn bè bằng link.</p>
        </EmptyState>
      )}
      <ul className="group-list">
        {groups?.map((g) => (
          <li key={g.id}>
            <Link to={`/groups/${g.id}`} className="panel group-card">
              <strong>{g.name}</strong>
              <span className="muted small">
                {g.members.length} thành viên · Tổng {formatVnd(g.totalVnd)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <form onSubmit={onCreate} className="form panel narrow" aria-busy={busy}>
        <h2>Tạo nhóm mới</h2>
        <label className="field">
          <span>Tên nhóm</span>
          <input name="name" required maxLength={80} pattern=".*\S.*" title="Không được để trống" />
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
            value={totalText}
            onChange={(e) => setTotalText(e.target.value)}
            aria-describedby="group-total-preview"
          />
          <span id="group-total-preview" className="field-hint">
            {isVndInput(totalText)
              ? `= ${formatVnd(Number(totalText))}`
              : "Nhập số tiền bằng đồng, ví dụ 4000000."}
          </span>
        </label>
        <button type="submit" className="btn-primary" disabled={busy}>
          Tạo nhóm
        </button>
      </form>
    </section>
  );
}
