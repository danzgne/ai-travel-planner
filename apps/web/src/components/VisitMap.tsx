import { useState } from "react";
import { Link } from "react-router";
import type { PlaceSummary } from "../places.ts";

export const TILE = 256;
const WIDTH = 720;
const HEIGHT = 420;
const MIN_ZOOM = 9;
const MAX_ZOOM = 16;

export const worldX = (lon: number, zoom: number) => ((lon + 180) / 360) * TILE * 2 ** zoom;
export const worldY = (lat: number, zoom: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** zoom;
};

type Pin = PlaceSummary & { visits: number };

function fit(pins: Pin[]) {
  const lons = pins.map((p) => p.lon);
  const lats = pins.map((p) => p.lat);
  const [west, east] = [Math.min(...lons), Math.max(...lons)];
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  let zoom = 15;
  while (
    zoom > MIN_ZOOM &&
    (worldX(east, zoom) - worldX(west, zoom) > WIDTH - 120 ||
      worldY(south, zoom) - worldY(north, zoom) > HEIGHT - 120)
  )
    zoom -= 1;
  return { zoom, lon: (west + east) / 2, lat: (south + north) / 2 };
}

export function VisitMap({ pins }: { pins: Pin[] }) {
  const [extra, setExtra] = useState(0);
  if (pins.length === 0) return null;
  const center = fit(pins);
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, center.zoom + extra));
  const left = worldX(center.lon, zoom) - WIDTH / 2;
  const top = worldY(center.lat, zoom) - HEIGHT / 2;
  const range = (from: number, size: number) => {
    const first = Math.floor(from / TILE);
    return Array.from(
      { length: Math.floor((from + size) / TILE) - first + 1 },
      (_, i) => first + i,
    );
  };
  const percent = (value: number, size: number) => `${(value / size) * 100}%`;

  return (
    <figure className="visit-map">
      <div className="visit-map-view" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
        {range(left, WIDTH).flatMap((x) =>
          range(top, HEIGHT).map((y) => (
            <img
              key={`${zoom}/${x}/${y}`}
              src={`https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`}
              alt=""
              draggable={false}
              style={{
                left: percent(x * TILE - left, WIDTH),
                top: percent(y * TILE - top, HEIGHT),
                width: percent(TILE, WIDTH),
                height: percent(TILE, HEIGHT),
              }}
            />
          )),
        )}
        {pins.map((p) => (
          <Link
            key={p.id}
            to={`/places/${p.id}`}
            className="visit-pin"
            title={`${p.name}: ${p.visits} lần`}
            aria-label={`${p.name}, đã đến ${p.visits} lần`}
            style={{
              left: percent(worldX(p.lon, zoom) - left, WIDTH),
              top: percent(worldY(p.lat, zoom) - top, HEIGHT),
            }}
          >
            {p.visits}
          </Link>
        ))}
        <div className="visit-zoom">
          <button
            type="button"
            aria-label="Phóng to"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => setExtra(zoom + 1 - center.zoom)}
          >
            +
          </button>
          <button
            type="button"
            aria-label="Thu nhỏ"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => setExtra(zoom - 1 - center.zoom)}
          >
            −
          </button>
        </div>
      </div>
      <figcaption className="muted small">
        Số trên ghim là số lần check-in. Bản đồ ©{" "}
        <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.
      </figcaption>
    </figure>
  );
}
