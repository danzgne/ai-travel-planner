import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { ApiError, api, problemSlug, messageOf } from "../api.ts";
import type { Group } from "./Groups.tsx";

export function AcceptInvite() {
  const { token = "" } = useParams();
  const [groupId, setGroupId] = useState("");
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice
    started.current = true;
    api<Group>(`/invites/${encodeURIComponent(token)}/accept`, { method: "POST" }).then(
      (g) => setGroupId(g.id),
      (e: unknown) =>
        setError(
          problemSlug(e) === "not-found" && e instanceof ApiError
            ? "Link mời đã hết hạn hoặc không tồn tại."
            : messageOf(e),
        ),
    );
  }, [token]);

  if (groupId) return <Navigate to={`/groups/${groupId}`} replace state={{ joined: true }} />;
  if (error)
    return (
      <div className="status">
        <h1 className="status-error">{error}</h1>
        <Link to="/groups">← Các nhóm của bạn</Link>
      </div>
    );
  return <p className="status">Đang tham gia nhóm…</p>;
}
