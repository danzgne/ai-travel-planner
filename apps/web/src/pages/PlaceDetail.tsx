import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useParams } from "react-router";
import { api, messageOf, problemSlug } from "../api.ts";
import { useUser } from "../auth.ts";
import { Postmark } from "../components/Postal.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { PlaceVisits } from "../components/PlaceVisits.tsx";
import { TileMap } from "../components/VisitMap.tsx";
import { imageSrc } from "../images.ts";
import { DAYS, DAY_LABELS, KIND_LABELS, categoryGroup, formatVnd, hcmNow } from "../labels.ts";
import { isOpenAt, type Hours } from "../places.ts";
import { NotFound } from "./NotFound.tsx";

interface Credit {
  file: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  page: string;
}

interface Place {
  id: string;
  name: string;
  nameEn: string | null;
  category: string;
  categoryVi: string;
  district: string;
  address: string;
  description: string;
  lat: number;
  lon: number;
  hours: Hours;
  hoursNote: string | null;
  images: Credit[];
  menu: { id: string; name: string; kind: string; priceVnd: number }[];
  candidate: boolean;
}

type State = { kind: "loading" } | { kind: "ok"; place: Place } | { kind: "error"; error: unknown };

function CreditLine({ img }: { img: Credit }) {
  return (
    <>
      {img.author}, {img.licenseUrl ? <a href={img.licenseUrl}>{img.license}</a> : img.license},{" "}
      <a href={img.page}>Wikimedia Commons</a>
    </>
  );
}

function Hours({ place, today }: { place: Place; today: string }) {
  if (!place.hours) return <p className="muted">Chưa có giờ mở cửa.</p>;
  return (
    <table className="hours">
      <tbody>
        {DAYS.map((d) => {
          const slots = place.hours?.[d] ?? [];
          return (
            <tr key={d} className={d === today ? "today" : undefined}>
              <th scope="row">
                {DAY_LABELS[d]}
                {d === today && <span className="visually-hidden"> (hôm nay)</span>}
              </th>
              <td>
                {slots.length === 0 ? (
                  <span className="closed">Đóng cửa</span>
                ) : (
                  slots.map(([a, b]) => `${a}–${b}`).join(", ")
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function PlaceDetail() {
  const { placeId = "" } = useParams();
  const location = useLocation();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  // The search page passes its filters as location state, so "back" keeps them.
  const from = (location.state as { from?: unknown } | null)?.from;
  const backTo = `/${typeof from === "string" && from.startsWith("?") ? from : ""}`;

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    api<Place>(`/places/${encodeURIComponent(placeId)}`).then(
      (place) => {
        if (current) setState({ kind: "ok", place });
      },
      (error: unknown) => {
        if (current) setState({ kind: "error", error });
      },
    );
    return () => {
      current = false;
    };
  }, [placeId, attempt]);

  if (state.kind === "loading") return <Loading label="Đang tải địa điểm…" />;
  if (state.kind === "error") {
    if (problemSlug(state.error) === "not-found")
      return (
        <NotFound title="Không tìm thấy địa điểm" backTo={backTo} backLabel="← Tất cả địa điểm" />
      );
    return (
      <ErrorState
        message={messageOf(state.error)}
        onRetry={() => setAttempt((n) => n + 1)}
        backTo={backTo}
        backLabel="← Tất cả địa điểm"
      />
    );
  }
  return <PlaceView place={state.place} backTo={backTo} />;
}

interface ViewProps {
  place: Place;
  backTo: string;
}

function PlaceView({ place: p, backTo }: ViewProps) {
  const user = useUser();
  const now = hcmNow();
  const open = p.hours ? isOpenAt(p.hours, now.day, now.time) : null;
  const [lightbox, setLightbox] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  // ponytail: only Commons photos can be shown; data/ ships no local image files.
  const [cover, ...rest] = p.images.filter((img) => imageSrc(img.page, 800) !== null);
  const coverSrc = cover ? imageSrc(cover.page, 1600) : null;
  const shot = lightbox === null ? undefined : rest[lightbox];

  // The native dialog opens and closes with the selected photo.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (lightbox !== null && !dialog.open) dialog.showModal();
    if (lightbox === null && dialog.open) dialog.close();
  }, [lightbox]);

  const step = (delta: number) =>
    setLightbox((i) => (i === null ? i : (i + delta + rest.length) % rest.length));
  const onLightboxKey = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft") step(-1);
  };

  return (
    <article className="place" data-group={categoryGroup(p.category)}>
      <title>{`${p.name} · AI Travel Planner`}</title>
      <Link to={backTo} className="back">
        ← Tất cả địa điểm
      </Link>

      <header className="place-card">
        <div className="place-photo">
          <div className="stamp">
            {coverSrc ? (
              <img src={coverSrc} alt="" width={1600} height={1067} />
            ) : (
              <span className="stamp-letter" aria-hidden="true">
                {p.name.charAt(0)}
              </span>
            )}
          </div>
          <Postmark />
          {cover && (
            <p className="cover-credit">
              Ảnh bìa: <CreditLine img={cover} />
            </p>
          )}
        </div>
        <div className="place-card-text">
          <p className="eyebrow">
            {p.categoryVi} · {p.district}
          </p>
          <h1>{p.name}</h1>
          {p.nameEn && <p className="name-en">{p.nameEn}</p>}
          {open !== null && (
            <p className={open ? "open-chip is-open" : "open-chip"}>
              {open ? "Đang mở cửa" : "Đang đóng cửa"}
            </p>
          )}
          <p className="address">
            <span>Địa chỉ</span>
            {p.address}
          </p>
          {user && (
            <Link
              to={`/trips/new?start=${encodeURIComponent(p.id)}`}
              className="btn-primary btn-link-block"
            >
              Lập lịch xuất phát từ đây
            </Link>
          )}
        </div>
      </header>

      <div className="place-grid">
        <div className="place-main">
          {!p.candidate && (
            <p className="badge">Chỉ để tham khảo, địa điểm này không đưa vào lịch trình.</p>
          )}
          <p className="description">{p.description}</p>

          <section aria-labelledby="menu-heading">
            <h2 id="menu-heading">Thực đơn & vé</h2>
            {p.menu.length === 0 ? (
              <p className="muted">Không có thực đơn.</p>
            ) : (
              <ul className="menu">
                {p.menu.map((m) => (
                  <li key={m.id}>
                    <span className="menu-name">
                      {m.name}
                      <small>{KIND_LABELS[m.kind] ?? m.kind}</small>
                    </span>
                    <span className="menu-dots" aria-hidden="true" />
                    <span className="menu-price">
                      {m.priceVnd === 0 ? "Miễn phí" : formatVnd(m.priceVnd)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {rest.length > 0 && (
            <section aria-labelledby="photos-heading">
              <h2 id="photos-heading">Ảnh</h2>
              <div className="gallery">
                {rest.map((img, i) => {
                  const src = imageSrc(img.page, 800);
                  return (
                    <figure key={img.file}>
                      <button
                        type="button"
                        className="gallery-open"
                        aria-label={`Xem ảnh ${i + 1} của ${p.name}`}
                        onClick={() => setLightbox(i)}
                      >
                        <span className="stamp">
                          <img
                            src={src ?? undefined}
                            alt={p.name}
                            width={800}
                            height={533}
                            loading="lazy"
                          />
                        </span>
                      </button>
                      <figcaption>
                        <CreditLine img={img} />
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          )}

          <PlaceVisits placeId={p.id} />
        </div>

        <aside className="place-aside">
          <section className="panel" aria-labelledby="hours-heading">
            <h2 id="hours-heading">Giờ mở cửa</h2>
            <Hours place={p} today={now.day} />
            {p.hoursNote && <p className="muted small">{p.hoursNote}</p>}
          </section>
          <section className="panel" aria-labelledby="map-heading">
            <h2 id="map-heading">Bản đồ</h2>
            <TileMap
              points={[p]}
              width={320}
              height={260}
              pin={(at, style) => <span key={at.id} className="route-start" style={style} />}
            >
              <a
                href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=17/${p.lat}/${p.lon}`}
              >
                Mở bản đồ lớn →
              </a>
              <br />
            </TileMap>
          </section>
        </aside>
      </div>

      {rest.length > 0 && (
        <dialog
          ref={dialogRef}
          className="lightbox"
          aria-label={`Ảnh của ${p.name}`}
          onClose={() => setLightbox(null)}
          onKeyDown={onLightboxKey}
        >
          {shot && lightbox !== null && (
            <figure className="lightbox-figure">
              <img
                src={imageSrc(shot.page, 1600) ?? undefined}
                alt={p.name}
                width={1600}
                height={1067}
              />
              <figcaption>
                {lightbox + 1}/{rest.length} · <CreditLine img={shot} />
              </figcaption>
            </figure>
          )}
          <div className="lightbox-bar">
            <button type="button" onClick={() => step(-1)}>
              ← Ảnh trước
            </button>
            <button type="button" onClick={() => step(1)}>
              Ảnh sau →
            </button>
            <button
              type="button"
              className="lightbox-close"
              onClick={() => dialogRef.current?.close()}
            >
              Đóng
            </button>
          </div>
        </dialog>
      )}
    </article>
  );
}
