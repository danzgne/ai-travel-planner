import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, api } from "../api.ts";
import { imageSrc } from "../images.ts";
import { DAYS, DAY_LABELS, KIND_LABELS, categoryGroup } from "../labels.ts";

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
  hours: Record<string, [string, string][]> | null;
  hoursNote: string | null;
  images: Credit[];
  menu: { id: string; name: string; kind: string; priceVnd: number }[];
  candidate: boolean;
}

const vnd = new Intl.NumberFormat("vi-VN");
const JS_DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

type State =
  { kind: "loading" } | { kind: "ok"; place: Place } | { kind: "error"; message: string };

function CreditLine({ img }: { img: Credit }) {
  return (
    <>
      {img.author}, {img.licenseUrl ? <a href={img.licenseUrl}>{img.license}</a> : img.license},{" "}
      <a href={img.page}>Wikimedia Commons</a>
    </>
  );
}

function Hours({ place }: { place: Place }) {
  const today = JS_DAYS[new Date().getDay()];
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
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let current = true;
    setState({ kind: "loading" });
    api<Place>(`/places/${encodeURIComponent(placeId)}`)
      .then((place) => current && setState({ kind: "ok", place }))
      .catch((e: unknown) => {
        if (!current) return;
        setState({
          kind: "error",
          message: e instanceof ApiError ? e.title : "Không kết nối được máy chủ",
        });
      });
    return () => {
      current = false;
    };
  }, [placeId]);

  if (state.kind === "loading") return <p className="status">Đang tải…</p>;
  if (state.kind === "error")
    return (
      <div className="status">
        <p role="alert" className="status-error">
          {state.message}
        </p>
        <Link to="/">← Quay lại danh sách</Link>
      </div>
    );

  const p = state.place;
  const bbox = [p.lon - 0.005, p.lat - 0.003, p.lon + 0.005, p.lat + 0.003].join(",");
  // ponytail: only Commons photos can be shown; data/ ships no local image files.
  const [cover, ...rest] = p.images.filter((img) => imageSrc(img.page, 800) !== null);
  const coverSrc = cover ? imageSrc(cover.page, 1600) : null;

  return (
    <article className="place" data-group={categoryGroup(p.category)}>
      <Link to="/" className="back">
        ← Tất cả địa điểm
      </Link>

      <header className={coverSrc ? "place-hero has-cover" : "place-hero"}>
        {coverSrc && <img src={coverSrc} alt="" width={1600} height={900} />}
        <div className="place-hero-text">
          <p className="eyebrow">
            {p.categoryVi} · {p.district}
          </p>
          <h1>{p.name}</h1>
          {p.nameEn && <p className="name-en">{p.nameEn}</p>}
        </div>
      </header>
      {cover && (
        <p className="cover-credit">
          Ảnh bìa: <CreditLine img={cover} />
        </p>
      )}

      <div className="place-grid">
        <div className="place-main">
          {!p.candidate && (
            <p className="badge">Chỉ để tham khảo, địa điểm này không đưa vào lịch trình.</p>
          )}
          <p className="description">{p.description}</p>
          <p className="address">
            <span>Địa chỉ</span>
            {p.address}
          </p>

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
                    <span className="menu-price">{vnd.format(m.priceVnd)} ₫</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {rest.length > 0 && (
            <section aria-labelledby="photos-heading">
              <h2 id="photos-heading">Ảnh</h2>
              <div className="gallery">
                {rest.map((img) => {
                  const src = imageSrc(img.page, 800);
                  return (
                    <figure key={img.file}>
                      <img
                        src={src ?? undefined}
                        alt={p.name}
                        width={800}
                        height={533}
                        loading="lazy"
                      />
                      <figcaption>
                        <CreditLine img={img} />
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <aside className="place-aside">
          <section className="panel" aria-labelledby="hours-heading">
            <h2 id="hours-heading">Giờ mở cửa</h2>
            <Hours place={p} />
            {p.hoursNote && <p className="muted small">{p.hoursNote}</p>}
          </section>
          <section className="panel" aria-labelledby="map-heading">
            <h2 id="map-heading">Bản đồ</h2>
            <iframe
              title={`Bản đồ ${p.name}`}
              className="map"
              loading="lazy"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${p.lat},${p.lon}`}
            />
            <a
              className="small"
              href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=17/${p.lat}/${p.lon}`}
            >
              Mở bản đồ lớn →
            </a>
          </section>
        </aside>
      </div>
    </article>
  );
}
