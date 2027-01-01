import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { Postmark, Seal } from "../components/Postal.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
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

/** A group as an airmail envelope. */
function Envelope({ group }: { group: Group }) {
  return (
    <span className="envelope">
      <span className="envelope-body">
        <span className="envelope-head">
          <strong>{group.name}</strong>
          <span className="stamp" aria-hidden="true">
            <span className="stamp-letter">{group.name.charAt(0).toUpperCase()}</span>
          </span>
        </span>
        <span className="envelope-foot">
          <span>
            <span className="seals">
              {group.members.slice(0, 5).map((m) => (
                <Seal key={m.userId} name={m.displayName} />
              ))}
            </span>
            <span className="muted small">
              {group.members.length} thành viên:{" "}
              {group.members.map((m) => m.displayName).join(", ")}
            </span>
          </span>
          <span className="envelope-money">
            <strong>{formatVnd(group.totalVnd)}</strong>
            <span className="muted small">tổng ngân sách</span>
            {group.lowestCapVnd !== null && (
              <span className="muted small">
                trần thấp nhất {formatVnd(group.lowestCapVnd)} mỗi người
              </span>
            )}
          </span>
        </span>
      </span>
    </span>
  );
}

export function Groups() {
  const navigate = useNavigate();
  const toast = useToast();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const user = useUser();
  const [nameText, setNameText] = useState("");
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
    <section className="postal-page">
      <title>Nhóm của bạn · AI Travel Planner</title>
      <h1>Nhóm của bạn</h1>
      <p className="lede">Rủ bạn bè đi chung một lịch trình, mỗi người tự đặt mức chi tối đa</p>
      {loadError && <ErrorState message={loadError} onRetry={() => setAttempt((n) => n + 1)} />}
      {!groups && !loadError && <Loading label="Đang tải nhóm…" />}
      {groups && groups.length > 0 && (
        <ul className="envelopes">
          {groups.map((g) => (
            <li key={g.id}>
              <Link to={`/groups/${g.id}`}>
                <Envelope group={g} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {/* a new group is written straight on its envelope */}
      <form onSubmit={onCreate} className="envelope envelope-new" aria-busy={busy}>
        <div className="envelope-body">
          <div className="envelope-write">
            <h2>{groups?.length === 0 ? "Tạo nhóm đầu tiên" : "Tạo nhóm mới"}</h2>
            <label className="field line-field">
              <span>Tên nhóm</span>
              <input
                name="name"
                required
                maxLength={80}
                pattern=".*\S.*"
                title="Không được để trống"
                placeholder="Ví dụ: Cuối tuần Sài Gòn"
                autoComplete="off"
                value={nameText}
                onChange={(e) => setNameText(e.target.value)}
              />
            </label>
            <label className="field line-field">
              <span>Tổng ngân sách (₫)</span>
              <input
                name="totalVnd"
                type="number"
                required
                min={0}
                max={MAX_VND}
                step={1}
                placeholder="Ví dụ: 4000000"
                value={totalText}
                onChange={(e) => setTotalText(e.target.value)}
                aria-describedby="group-total-preview"
              />
              <span id="group-total-preview" className="field-hint">
                {isVndInput(totalText)
                  ? `= ${formatVnd(Number(totalText))} cho cả nhóm`
                  : "Nhập số tiền bằng đồng cho cả nhóm"}
              </span>
            </label>
            {error && (
              <p role="alert" className="status-error">
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary" disabled={busy}>
              Tạo nhóm
            </button>
          </div>
          <div className="envelope-side">
            <div className="write-postage">
              {nameText.trim() ? (
                <span className="stamp" aria-hidden="true">
                  <span className="stamp-letter">{nameText.trim().charAt(0).toUpperCase()}</span>
                </span>
              ) : (
                <span className="stamp-slot" aria-hidden="true">
                  Tem nhóm
                </span>
              )}
              <Postmark />
            </div>
            <div className="seats">
              <h3>Người đi cùng</h3>
              <div className="seals" aria-hidden="true">
                <Seal name={user?.displayName ?? ""} />
                <span className="seat" />
                <span className="seat" />
                <span className="seat" />
              </div>
              <p className="muted small">
                Bạn là người đầu tiên. Tạo xong sẽ có link để gửi cho bạn bè.
              </p>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
