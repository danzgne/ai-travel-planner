import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useBusy } from "../busy.ts";
import { formatVnd } from "../labels.ts";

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
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  useEffect(() => {
    api<{ groups: Group[] }>("/groups").then(
      (r) => setGroups(r.groups),
      (e: unknown) => setError(messageOf(e)),
    );
  }, []);

  function onCreate(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = str(f, "name").trim();
    if (!name) return setError("Tên nhóm không được để trống.");
    setError("");
    void guard(async () => {
      try {
        const g = await sendJson<Group>("/groups", "POST", {
          name,
          totalVnd: Number(f.get("totalVnd")),
        });
        void navigate(`/groups/${g.id}`);
      } catch (err) {
        setError(messageOf(err));
      }
    });
  }

  return (
    <section>
      <h1>Nhóm của bạn</h1>
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      {groups === null && !error && <p className="status">Đang tải…</p>}
      {groups?.length === 0 && <p className="status">Bạn chưa thuộc nhóm nào.</p>}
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
      <form onSubmit={onCreate} className="form panel narrow">
        <h2>Tạo nhóm mới</h2>
        <label className="field">
          <span>Tên nhóm</span>
          <input name="name" required maxLength={80} pattern=".*\S.*" title="Không được để trống" />
        </label>
        <label className="field">
          <span>Tổng ngân sách (₫)</span>
          <input name="totalVnd" type="number" required min={0} max={1000000000} step={1} />
        </label>
        <button type="submit" className="btn-primary" disabled={busy}>
          Tạo nhóm
        </button>
      </form>
    </section>
  );
}
