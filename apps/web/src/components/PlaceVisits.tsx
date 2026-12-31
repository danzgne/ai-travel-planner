import { useState, type SubmitEvent } from "react";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { formatDateTime } from "../labels.ts";
import type { MyPlaces, Reviews } from "../types.ts";
import { useApi } from "../useApi.ts";
import { useToast } from "./Toast.tsx";

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

export function PlaceVisits({ placeId }: { placeId: string }) {
  const user = useUser();
  const toast = useToast();
  const mine = useApi<MyPlaces>(user ? "/me/places" : null);
  const reviews = useApi<Reviews>(`/places/${placeId}/reviews`);
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  const wanted = mine.data?.wantToGo.includes(placeId) ?? false;
  const visit = mine.data?.visits.find((v) => v.placeId === placeId);
  const own = reviews.data?.reviews.find((r) => r.userId === user?.id);

  const run = (job: () => Promise<unknown>, message: string) => {
    setError("");
    void guard(async () => {
      try {
        await job();
        mine.reload();
        reviews.reload();
        toast(message);
      } catch (e) {
        setError(messageOf(e));
      }
    });
  };
  const onReview = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(
      () =>
        sendJson(`/places/${placeId}/review`, "PUT", {
          stars: Number(str(f, "stars")),
          text: str(f, "text"),
        }),
      "Đã lưu đánh giá",
    );
  };

  return (
    <section aria-labelledby="reviews-heading">
      <h2 id="reviews-heading">Đánh giá</h2>
      {user && mine.data && (
        <div className="action-row">
          <button
            type="button"
            className="btn-ghost-solid"
            aria-pressed={wanted}
            disabled={busy}
            onClick={() =>
              run(
                () => api(`/me/want-to-go/${placeId}`, { method: wanted ? "DELETE" : "PUT" }),
                wanted ? "Đã bỏ khỏi danh sách muốn đi" : "Đã thêm vào danh sách muốn đi",
              )
            }
          >
            {wanted ? "✓ Trong danh sách muốn đi" : "+ Muốn đi"}
          </button>
          <button
            type="button"
            className="btn-ghost-solid"
            disabled={busy}
            onClick={() =>
              run(() => api(`/places/${placeId}/check-ins`, { method: "POST" }), "Đã check-in")
            }
          >
            Check-in tại đây
          </button>
        </div>
      )}
      {visit && (
        <p className="muted small">
          Bạn đã check-in {visit.count} lần, gần nhất {formatDateTime(visit.lastAt)}.
        </p>
      )}
      {user &&
        mine.data &&
        (visit ? (
          <form key={own?.createdAt ?? "new"} className="form panel" onSubmit={onReview}>
            <label className="field">
              <span>Số sao</span>
              <select name="stars" defaultValue={own?.stars ?? 5}>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {stars(n)} ({n})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Nhận xét</span>
              <textarea name="text" maxLength={1000} rows={3} defaultValue={own?.text ?? ""} />
            </label>
            <button type="submit" className="btn-primary" disabled={busy}>
              {own ? "Sửa đánh giá" : "Gửi đánh giá"}
            </button>
          </form>
        ) : (
          <p className="muted small">Check-in tại đây rồi bạn mới viết đánh giá được.</p>
        ))}
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
      {reviews.data && reviews.data.count === 0 && <p className="muted">Chưa có đánh giá nào.</p>}
      {reviews.data && reviews.data.count > 0 && (
        <>
          <p>
            <strong>{reviews.data.average?.toLocaleString("vi-VN")}</strong> / 5 từ{" "}
            {reviews.data.count} người đã đến
          </p>
          <ul className="cards">
            {reviews.data.reviews.map((r) => (
              <li key={r.userId} className="panel card">
                <p>
                  <strong>{r.displayName}</strong>{" "}
                  <span className="stars" aria-label={`${r.stars} trên 5 sao`}>
                    {stars(r.stars)}
                  </span>
                </p>
                {r.text && <p>{r.text}</p>}
                <p className="muted small">{new Date(r.createdAt).toLocaleDateString("vi-VN")}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
