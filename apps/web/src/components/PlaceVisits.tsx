import { useState, type SubmitEvent } from "react";
import { api, messageOf, sendJson, str } from "../api.ts";
import { useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { formatDateTime } from "../labels.ts";
import type { MyPlaces, Reviews } from "../types.ts";
import { useApi } from "../useApi.ts";
import { Postmark, Seal } from "./Postal.tsx";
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
          <form key={own?.createdAt ?? "new"} className="write-card" onSubmit={onReview}>
            <label className="write-text">
              <span>Nhận xét của bạn</span>
              <textarea
                name="text"
                maxLength={1000}
                defaultValue={own?.text ?? ""}
                placeholder="Nơi này có gì đáng nhớ, nên đi lúc nào?"
              />
            </label>
            <div className="write-side">
              <div className="write-postage">
                <Postmark date={new Date(visit.lastAt)} />
              </div>
              <fieldset className="star-pick">
                <legend>Số sao</legend>
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n}>
                    <input
                      type="radio"
                      name="stars"
                      value={n}
                      defaultChecked={n === (own?.stars ?? 5)}
                    />
                    <span className="visually-hidden">{n} sao</span>
                    <span aria-hidden="true">★</span>
                  </label>
                ))}
              </fieldset>
              <button type="submit" className="btn-primary" disabled={busy}>
                {own ? "Sửa đánh giá" : "Gửi đánh giá"}
              </button>
            </div>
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
          <p className="review-sum">
            <strong>{reviews.data.average?.toLocaleString("vi-VN")}</strong> / 5 từ{" "}
            {reviews.data.count} người đã đến
          </p>
          <ul className="reviews">
            {reviews.data.reviews.map((r) => (
              <li key={r.userId}>
                <Seal name={r.displayName} />
                <div>
                  <p>
                    <strong>{r.displayName}</strong>{" "}
                    <span className="stars" role="img" aria-label={`${r.stars} trên 5 sao`}>
                      {stars(r.stars)}
                    </span>
                  </p>
                  {r.text && <p>{r.text}</p>}
                  <p className="muted small">{new Date(r.createdAt).toLocaleDateString("vi-VN")}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
