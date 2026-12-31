import { useState, type SubmitEvent } from "react";
import { Link } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useBusy } from "../busy.ts";
import { PlacePicker } from "../components/PlacePicker.tsx";
import { EmptyState, ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { formatDateTime } from "../labels.ts";
import { useRole } from "../me.ts";
import { placeName, usePlaces, type PlaceSummary } from "../places.ts";
import type { Post, PostComment } from "../types.ts";
import { useApi } from "../useApi.ts";

const STATUS_LABELS: Record<Post["status"], string> = {
  pending: "Đang chờ duyệt",
  approved: "",
  rejected: "Không được duyệt",
};

export function PostBody({ post, byId }: { post: Post; byId: Map<string, PlaceSummary> }) {
  return (
    <>
      <p>
        <strong>{post.authorName}</strong>{" "}
        {post.kind === "promotional" && <span className="badge">Quảng cáo</span>}{" "}
        {STATUS_LABELS[post.status] && (
          <span className="badge badge-you">{STATUS_LABELS[post.status]}</span>
        )}
      </p>
      <p className="post-text">{post.text}</p>
      <p className="muted small">
        {formatDateTime(post.createdAt)}
        {post.placeId && (
          <>
            {" · "}
            <Link to={`/places/${post.placeId}`}>{placeName(byId, post.placeId)}</Link>
          </>
        )}
      </p>
    </>
  );
}

function Comments({ postId, onAdded }: { postId: string; onAdded: () => void }) {
  const { data, error, reload } = useApi<{ comments: PostComment[] }>(`/posts/${postId}/comments`);
  const [failed, setFailed] = useState("");
  const { busy, guard } = useBusy();
  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const text = str(new FormData(form), "text").trim();
    if (!text) return;
    setFailed("");
    void guard(async () => {
      try {
        await sendJson(`/posts/${postId}/comments`, "POST", { text });
        form.reset();
        reload();
        onAdded();
      } catch (err) {
        setFailed(messageOf(err));
      }
    });
  };
  return (
    <div className="comments">
      {error ? <ErrorState message={messageOf(error)} onRetry={reload} /> : !data && <Loading />}
      <ul>
        {data?.comments.map((c) => (
          <li key={c.id}>
            <strong>{c.authorName}</strong> {c.text}{" "}
            <span className="muted small">{formatDateTime(c.createdAt)}</span>
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={onSubmit}>
        <label className="grow">
          <span className="visually-hidden">Viết bình luận</span>
          <input name="text" required maxLength={500} placeholder="Viết bình luận" />
        </label>
        <button type="submit" className="btn-ghost-solid" disabled={busy}>
          Gửi
        </button>
      </form>
      {failed && (
        <p role="alert" className="status-error small">
          {failed}
        </p>
      )}
    </div>
  );
}

function PostCard({
  post,
  byId,
  onChange,
}: {
  post: Post;
  byId: Map<string, PlaceSummary>;
  onChange: (p: Post) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const { busy, guard } = useBusy();
  const onLike = () =>
    void guard(async () => {
      try {
        const method = post.liked ? "DELETE" : "PUT";
        onChange(await api<Post>(`/posts/${post.id}/like`, { method }));
      } catch (e) {
        toast(messageOf(e));
      }
    });
  return (
    <li className="panel card">
      <PostBody post={post} byId={byId} />
      {post.status === "approved" && (
        <p className="post-actions">
          <button
            type="button"
            className="btn-link"
            aria-pressed={post.liked}
            disabled={busy}
            onClick={onLike}
          >
            {post.liked ? "♥ Đã thích" : "♡ Thích"} ({post.likes})
          </button>
          <button
            type="button"
            className="btn-link"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            Bình luận ({post.comments})
          </button>
        </p>
      )}
      {open && (
        <Comments
          postId={post.id}
          onAdded={() => onChange({ ...post, comments: post.comments + 1 })}
        />
      )}
    </li>
  );
}

export function Posts() {
  const role = useRole();
  const toast = useToast();
  const { places, byId } = usePlaces();
  const { data, error, reload, setData } = useApi<{ posts: Post[] }>("/posts");
  const [place, setPlace] = useState<PlaceSummary | null>(null);
  const [failed, setFailed] = useState("");
  const { busy, guard } = useBusy();

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const text = str(f, "text").trim();
    if (!text) return setFailed("Hãy viết vài chữ trước khi đăng.");
    setFailed("");
    void guard(async () => {
      try {
        const kind = str(f, "kind") || "moment";
        await sendJson("/posts", "POST", { kind, text, placeId: place?.id ?? null });
        form.reset();
        setPlace(null);
        reload();
        toast(kind === "promotional" ? "Đã gửi, chờ quản trị viên duyệt" : "Đã đăng");
      } catch (err) {
        setFailed(messageOf(err));
      }
    });
  };

  return (
    <section className="feed">
      <title>Bảng tin · AI Travel Planner</title>
      <h1>Bảng tin</h1>
      <form className="form panel" onSubmit={onSubmit}>
        {role === "business" && (
          <label className="field">
            <span>Loại bài</span>
            <select name="kind">
              <option value="moment">Khoảnh khắc</option>
              <option value="promotional">Quảng cáo (cần duyệt)</option>
            </select>
          </label>
        )}
        <label className="field">
          <span>Khoảnh khắc của bạn</span>
          <textarea name="text" required maxLength={1000} rows={3} />
        </label>
        {place ? (
          <p className="picked">
            Ở <strong>{place.name}</strong>
            <button type="button" className="btn-link" onClick={() => setPlace(null)}>
              Bỏ
            </button>
          </p>
        ) : (
          <PlacePicker places={places} label="Địa điểm (không bắt buộc)" onPick={setPlace} />
        )}
        {failed && (
          <p role="alert" className="status-error">
            {failed}
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={busy}>
          Đăng
        </button>
      </form>
      {error ? <ErrorState message={messageOf(error)} onRetry={reload} /> : !data && <Loading />}
      {data?.posts.length === 0 && <EmptyState title="Chưa có bài nào" />}
      <ul className="cards one">
        {data?.posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            byId={byId}
            onChange={(p) => setData({ posts: data.posts.map((x) => (x.id === p.id ? p : x)) })}
          />
        ))}
      </ul>
    </section>
  );
}
