import { useEffect, useState, type SubmitEvent } from "react";
import { Link, useParams } from "react-router";
import { api, problemSlug, problemTitle, sendJson, str } from "../api.ts";
import { useUser } from "../auth.ts";
import { formatVnd } from "../labels.ts";
import type { Group } from "./Groups.tsx";

export function GroupDetail() {
  const { groupId = "" } = useParams();
  const user = useUser();
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [invite, setInvite] = useState("");

  useEffect(() => {
    api<Group>(`/groups/${groupId}`).then(setGroup, (e: unknown) => {
      if (problemSlug(e) === "not-found") setNotFound(true);
      else setError(problemTitle(e));
    });
  }, [groupId]);

  async function run<T>(job: () => Promise<T>, done: (r: T) => void) {
    setError("");
    try {
      done(await job());
    } catch (e) {
      setError(problemTitle(e));
    }
  }

  const onRename = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(
      () =>
        sendJson<Group>(`/groups/${groupId}`, "PATCH", {
          name: str(f, "name"),
          totalVnd: Number(f.get("totalVnd")),
        }),
      setGroup,
    );
  };

  const onCap = (e: SubmitEvent<HTMLFormElement>, remove: boolean) => {
    e.preventDefault();
    const raw = str(new FormData(e.currentTarget), "capVnd");
    void run(
      () =>
        sendJson<Group>(`/groups/${groupId}/members/${user?.id}/spending-cap`, "PUT", {
          capVnd: remove || raw === "" ? null : Number(raw),
        }),
      // the cap endpoint answers with the budget, not the whole group: merge it in
      (r) => setGroup((g) => (g ? { ...g, ...r } : g)),
    );
  };

  const onInvite = () =>
    void run(
      () => api<{ url: string }>(`/groups/${groupId}/invites`, { method: "POST" }),
      (r) => {
        setInvite(r.url);
        void navigator.clipboard?.writeText(r.url).catch(() => undefined);
      },
    );

  if (notFound)
    return (
      <div className="status">
        <h1>Không tìm thấy nhóm</h1>
        <Link to="/groups">← Quay lại danh sách nhóm</Link>
      </div>
    );
  if (!group)
    return error ? (
      <p role="alert" className="status status-error">
        {error}
      </p>
    ) : (
      <p className="status">Đang tải…</p>
    );

  const isOwner = user?.id === group.ownerId;
  return (
    <section>
      <Link to="/groups" className="back">
        ← Các nhóm
      </Link>
      <h1>{group.name}</h1>
      <p className="lede">
        Tổng ngân sách <strong>{formatVnd(group.totalVnd)}</strong> · Mức trần thấp nhất{" "}
        <strong>
          {group.lowestCapVnd === null ? "chưa ai đặt" : formatVnd(group.lowestCapVnd)}
        </strong>
      </p>
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}

      <div className="panel">
        <h2>Thành viên</h2>
        <table className="members">
          <thead>
            <tr>
              <th scope="col">Tên</th>
              <th scope="col">Mức trần cá nhân</th>
            </tr>
          </thead>
          <tbody>
            {group.members.map((m) => (
              <tr key={m.userId}>
                <th scope="row">
                  {m.displayName}
                  {m.userId === group.ownerId && <span className="badge"> Chủ nhóm</span>}
                </th>
                <td>
                  {m.userId === user?.id ? (
                    <form
                      key={String(m.capVnd)}
                      onSubmit={(e) => onCap(e, false)}
                      className="inline-form"
                    >
                      <label>
                        <span className="visually-hidden">Mức trần của bạn (₫)</span>
                        <input
                          name="capVnd"
                          type="number"
                          min={0}
                          max={1000000000}
                          step={1}
                          defaultValue={m.capVnd ?? ""}
                          placeholder="Không đặt mức trần"
                        />
                      </label>
                      <button type="submit" className="btn-primary">
                        Lưu
                      </button>
                      <button
                        type="button"
                        className="btn-link"
                        onClick={(e) => {
                          const form = e.currentTarget.form;
                          if (form) {
                            const input = form.querySelector("input");
                            if (input) input.value = "";
                            form.requestSubmit();
                          }
                        }}
                      >
                        Không đặt mức trần
                      </button>
                    </form>
                  ) : m.capVnd === null ? (
                    <span className="muted">Không đặt mức trần</span>
                  ) : (
                    formatVnd(m.capVnd)
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isOwner && (
        <form key={group.name + group.totalVnd} onSubmit={onRename} className="form panel narrow">
          <h2>Cài đặt nhóm</h2>
          <label className="field">
            <span>Tên nhóm</span>
            <input name="name" required maxLength={80} defaultValue={group.name} />
          </label>
          <label className="field">
            <span>Tổng ngân sách (₫)</span>
            <input
              name="totalVnd"
              type="number"
              required
              min={0}
              max={1000000000}
              step={1}
              defaultValue={group.totalVnd}
            />
          </label>
          <button type="submit" className="btn-primary">
            Lưu thay đổi
          </button>
        </form>
      )}

      <div className="panel">
        <h2>Mời bạn bè</h2>
        <button type="button" className="btn-primary" onClick={onInvite}>
          Tạo link mời
        </button>
        {invite && (
          <p aria-live="polite">
            Đã sao chép link (hiệu lực 7 ngày):{" "}
            <input
              readOnly
              value={invite}
              className="invite-url"
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Link mời"
            />
          </p>
        )}
      </div>
    </section>
  );
}
