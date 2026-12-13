import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { ApiError, api } from "../api.ts";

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

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const vnd = new Intl.NumberFormat("vi-VN");

type State =
  { kind: "loading" } | { kind: "ok"; place: Place } | { kind: "error"; message: string };

function imageSrc(page: string): string | null {
  const i = page.indexOf("/wiki/File:");
  if (i < 0) return null;
  const name = page.slice(i + "/wiki/File:".length);
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${name}?width=640`;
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
          message: e instanceof ApiError ? e.title : "Could not reach the server",
        });
      });
    return () => {
      current = false;
    };
  }, [placeId]);

  if (state.kind === "loading") return <p>Loading…</p>;
  if (state.kind === "error") return <p role="alert">{state.message}</p>;
  const p = state.place;
  const bbox = [p.lon - 0.005, p.lat - 0.003, p.lon + 0.005, p.lat + 0.003].join(",");

  return (
    <article>
      <h2>{p.name}</h2>
      {p.nameEn && <p>{p.nameEn}</p>}
      <p>
        {p.categoryVi} · {p.district}
      </p>
      {!p.candidate && <p>Not a candidate: this place cannot be planned.</p>}
      <p>{p.description}</p>
      <p>
        <strong>Address:</strong> {p.address}
      </p>

      <h3>Opening hours</h3>
      {p.hours ? (
        <table>
          <tbody>
            {DAYS.map((d) => (
              <tr key={d}>
                <th scope="row">{d}</th>
                <td>
                  {(p.hours?.[d] ?? []).length === 0
                    ? "closed"
                    : (p.hours?.[d] ?? []).map(([a, b]) => `${a}–${b}`).join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>Opening hours unknown.</p>
      )}
      {p.hoursNote && <p>{p.hoursNote}</p>}

      <h3>Menu</h3>
      {p.menu.length === 0 ? (
        <p>No menu.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Kind</th>
              <th scope="col">Price</th>
            </tr>
          </thead>
          <tbody>
            {p.menu.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{m.kind}</td>
                <td>{vnd.format(m.priceVnd)} ₫</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Photos</h3>
      <div className="gallery">
        {p.images.map((img) => {
          const src = imageSrc(img.page);
          return (
            <figure key={img.file}>
              {src && <img src={src} alt={p.name} width={640} height={427} loading="lazy" />}
              <figcaption>
                {img.author},{" "}
                {img.licenseUrl ? <a href={img.licenseUrl}>{img.license}</a> : img.license},{" "}
                <a href={img.page}>Wikimedia Commons</a>
              </figcaption>
            </figure>
          );
        })}
      </div>

      <h3>Map</h3>
      <iframe
        title={`Map of ${p.name}`}
        className="map"
        loading="lazy"
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${p.lat},${p.lon}`}
      />
    </article>
  );
}
