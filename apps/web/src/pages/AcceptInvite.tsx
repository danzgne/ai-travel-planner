import { useEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router";
import { api, problemSlug, messageOf } from "../api.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import type { Group } from "./Groups.tsx";
import { NotFound } from "./NotFound.tsx";

export function AcceptInvite() {
  const { token = "" } = useParams();
  const [groupId, setGroupId] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);

  useEffect(() => {
    if (started.current === attempt) return; // StrictMode runs effects twice
    started.current = attempt;
    api<Group>(`/invites/${encodeURIComponent(token)}/accept`, { method: "POST" }).then(
      (g) => setGroupId(g.id),
      (e: unknown) => setError(e),
    );
  }, [token, attempt]);

  if (groupId) return <Navigate to={`/groups/${groupId}`} replace state={{ joined: true }} />;
  if (error && problemSlug(error) === "not-found")
    return (
      <NotFound
        title="Lời mời không còn dùng được"
        message="Link mời đã hết hạn hoặc không tồn tại. Hãy nhờ người mời gửi lại một link mới."
        stamp="Hết hạn"
        backTo="/groups"
        backLabel="← Các nhóm của bạn"
      />
    );
  return (
    <section className="not-found">
      <title>Lời mời vào nhóm · AI Travel Planner</title>
      <h1>Lời mời vào nhóm</h1>
      {error ? (
        <ErrorState
          message={messageOf(error)}
          onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
          backTo="/groups"
          backLabel="← Các nhóm của bạn"
        />
      ) : (
        <Loading label="Đang mở thư mời…" />
      )}
    </section>
  );
}
