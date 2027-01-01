import { messageOf, sendJson } from "../api.ts";
import { useBusy } from "../busy.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { formatDateTime } from "../labels.ts";
import { usePlaces } from "../places.ts";
import type { Post } from "../types.ts";
import { useApi } from "../useApi.ts";
import { PostBody } from "./Posts.tsx";

interface CompanionReport {
  id: string;
  reportedName: string;
  reason: string;
  createdAt: string;
}

export function Admin() {
  const posts = useApi<{ posts: Post[] }>("/admin/posts");
  const reports = useApi<{ reports: CompanionReport[] }>("/admin/companion-reports");
  const { byId } = usePlaces();
  const toast = useToast();
  const { busy, guard } = useBusy();

  const decide = (id: string, approved: boolean) =>
    void guard(async () => {
      try {
        await sendJson(`/admin/posts/${id}/decision`, "POST", { approved });
        toast(approved ? "Đã duyệt bài" : "Đã từ chối bài");
      } catch (e) {
        toast(messageOf(e));
      }
      posts.reload();
    });

  return (
    <section className="feed">
      <title>Quản trị · AI Travel Planner</title>
      <h1>Quản trị</h1>
      <div className="panel">
        <h2>Bài quảng cáo chờ duyệt</h2>
        {posts.error ? (
          <ErrorState message={messageOf(posts.error)} onRetry={posts.reload} />
        ) : (
          !posts.data && <Loading />
        )}
        {posts.data?.posts.length === 0 && <p className="muted">Không có bài nào chờ duyệt.</p>}
        <ul className="cards one">
          {posts.data?.posts.map((post) => (
            <li key={post.id} className="card">
              <PostBody post={post} byId={byId} />
              <div className="action-row">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => decide(post.id, true)}
                >
                  Duyệt
                </button>
                <button
                  type="button"
                  className="btn-ghost-solid"
                  disabled={busy}
                  onClick={() => decide(post.id, false)}
                >
                  Từ chối
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="panel">
        <h2>Báo cáo về người dùng</h2>
        {reports.error ? (
          <ErrorState message={messageOf(reports.error)} onRetry={reports.reload} />
        ) : (
          !reports.data && <Loading />
        )}
        {reports.data?.reports.length === 0 && <p className="muted">Chưa có báo cáo nào.</p>}
        <ul className="plan-list">
          {reports.data?.reports.map((r) => (
            <li key={r.id}>
              <strong>{r.reportedName}</strong>: {r.reason}{" "}
              <span className="muted small">{formatDateTime(r.createdAt)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
