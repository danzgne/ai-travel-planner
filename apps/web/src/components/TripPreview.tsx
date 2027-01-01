import { imageSrc } from "../images.ts";
import { categoryGroup, formatVnd } from "../labels.ts";
import type { PlaceSummary } from "../places.ts";
import { weekdayLabel } from "../planUtil.ts";
import { TILE, worldX, worldY } from "./VisitMap.tsx";

const ZOOM = 14;
const RADIUS_M = 1000;
// The tallest the map gets on screen; tiles outside the frame are clipped.
const HEIGHT = 320;
const GROUP_LABELS = {
  culture: "văn hoá",
  food: "ăn uống",
  nature: "thiên nhiên",
  fun: "giải trí",
};
const CITY_CENTER = { lat: 10.7769, lon: 106.7009 };

const metersPerPx = (lat: number) => (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** ZOOM;

const range = (from: number, to: number) => {
  const first = Math.floor(from / TILE);
  return Array.from({ length: Math.floor(to / TILE) - first + 1 }, (_, i) => first + i);
};

interface StartMapProps {
  start: PlaceSummary | null;
  places: PlaceSummary[];
  /** The widest the map gets on screen. */
  width?: number;
  /** Ids of the places to point out. Given these, the map leaves out the stamp of the start. */
  marked?: string[];
}

/** The streets around the starting point, with the places a plan may use as dots. */
export function StartMap({ start, places, width = 900, marked }: StartMapProps) {
  const { lat, lon } = start ?? CITY_CENTER;
  const cx = worldX(lon, ZOOM);
  const cy = worldY(lat, ZOOM);
  const at = (x: number, y: number) => ({
    left: `calc(50% + ${x - cx}px)`,
    top: `calc(50% + ${y - cy}px)`,
  });
  const ring = (2 * RADIUS_M) / metersPerPx(lat);
  const photo = !marked && start?.image ? imageSrc(start.image.page, 330) : null;
  return (
    <div className="trip-map">
      <div aria-hidden="true">
        {range(cx - width / 2, cx + width / 2).flatMap((x) =>
          range(cy - HEIGHT / 2, cy + HEIGHT / 2).map((y) => (
            <img
              key={`${x}/${y}`}
              src={`https://tile.openstreetmap.org/${ZOOM}/${x}/${y}.png`}
              alt=""
              className="trip-map-tile"
              style={at(x * TILE, y * TILE)}
            />
          )),
        )}
        {start && <span className="trip-map-ring" style={{ width: ring, height: ring }} />}
        {places.map((p) => (
          <span
            key={p.id}
            className="trip-map-dot"
            data-marked={marked?.includes(p.id) || undefined}
            style={{
              ...at(worldX(p.lon, ZOOM), worldY(p.lat, ZOOM)),
              background: `var(--g-${categoryGroup(p.category)})`,
            }}
          />
        ))}
        {start && <span className="trip-map-pin" />}
        {photo && (
          <div className="stamp">
            <img key={photo} src={photo} alt="" />
          </div>
        )}
      </div>
      <a className="trip-map-credit" href="https://www.openstreetmap.org/copyright">
        © OpenStreetMap
      </a>
    </div>
  );
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const duration = (min: number) =>
  [min >= 60 && `${Math.floor(min / 60)} giờ`, min % 60 && `${min % 60} phút`]
    .filter(Boolean)
    .join(" ");

interface Props {
  start: PlaceSummary | null;
  places: PlaceSummary[];
  dates: string[];
  from: string;
  to: string;
  /** null while the amount is not a usable number */
  budgetVnd: number | null;
  groupName: string | undefined;
}

/** The stub of the trip slip: what the form beside it adds up to. */
export function TripPreview({ start, places, dates, from, to, budgetVnd, groupName }: Props) {
  const candidates = places.filter((p) => p.candidate && p.id !== start?.id);
  const near = start
    ? candidates.filter(
        (p) =>
          Math.hypot(
            worldX(p.lon, ZOOM) - worldX(start.lon, ZOOM),
            worldY(p.lat, ZOOM) - worldY(start.lat, ZOOM),
          ) *
            metersPerPx(start.lat) <=
          RADIUS_M,
      )
    : candidates;
  const groups = Object.entries(GROUP_LABELS)
    .map(([group, label]) => ({
      group,
      label,
      count: near.filter((p) => categoryGroup(p.category) === group).length,
    }))
    .filter((g) => g.count > 0);
  const days = [...new Set(dates.filter(Boolean))].sort();
  const length = from && to ? minutes(to) - minutes(from) : 0;
  return (
    <aside className="trip-stub" aria-label="Tóm tắt chuyến đi">
      <StartMap start={start} places={candidates} />
      <div className="trip-stub-body">
        <div className="trip-from">
          <h2>{start ? start.name : "Bạn đi từ đâu?"}</h2>
          <p className="muted small">
            {start
              ? `${start.district} · ${near.length > 0 ? "trong bán kính 1 km có" : "chưa có địa điểm nào khác trong bán kính 1 km"}`
              : "Chọn điểm xuất phát để xem quanh đó có những gì"}
          </p>
          {groups.length > 0 && (
            <ul className="trip-near">
              {groups.map((g) => (
                <li key={g.group}>
                  <span
                    className="trip-map-dot"
                    style={{ background: `var(--g-${g.group})` }}
                    aria-hidden="true"
                  />
                  {g.count} {g.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        {days.length > 0 && (
          <ul className="trip-days">
            {days.map((d) => (
              <li key={d}>
                <span>Tháng {Number(d.slice(5, 7))}</span>
                <strong>{Number(d.slice(8, 10))}</strong>
                <span>{weekdayLabel(d)}</span>
              </li>
            ))}
          </ul>
        )}
        {length > 0 && (
          <div className="trip-hours">
            <p>
              <strong>
                {from} – {to}
              </strong>{" "}
              <span className="muted small">{duration(length)} mỗi ngày</span>
            </p>
            <div className="trip-hours-bar" aria-hidden="true">
              <span
                style={{
                  left: `${(minutes(from) / 1440) * 100}%`,
                  width: `${(length / 1440) * 100}%`,
                }}
              />
            </div>
            <div className="trip-hours-ticks" aria-hidden="true">
              {["0h", "6h", "12h", "18h", "24h"].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
        )}
        {budgetVnd !== null && (
          <p className="trip-budget">
            <strong>{formatVnd(budgetVnd)}</strong>
            <span className="muted small">
              {groupName ? `ngân sách nhóm ${groupName}` : "ngân sách"}
              {days.length > 1 &&
                `, trung bình ${formatVnd(Math.floor(budgetVnd / days.length))} mỗi ngày`}
            </span>
          </p>
        )}
      </div>
    </aside>
  );
}
