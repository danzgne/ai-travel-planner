import { useState } from "react";
import type { PlaceSummary } from "../places.ts";
import { dateLabel, dayColor, weekdayLabel, type Day } from "../planUtil.ts";
import { TileMap } from "./VisitMap.tsx";

interface Props {
  days: Day[];
  byId: Map<string, PlaceSummary>;
  start: PlaceSummary | undefined;
}

/** The plan on a map: every day a line from the starting point through its stops in order. */
export function RouteMap({ days, byId, start }: Props) {
  // ponytail: the frame is chosen once; a window resized across the limit keeps it and only scales
  const [size] = useState(() =>
    window.innerWidth < 700 ? { width: 400, height: 400 } : { width: 960, height: 400 },
  );
  // on a phone the whole trip is a heap of pins, so it opens on the first day
  const [picked, setPicked] = useState<string | null>(
    size.width < 700 ? (days[0]?.date ?? null) : null,
  );
  const routes = days
    .map((d, i) => ({
      date: d.date,
      color: dayColor(i),
      stops: d.stops.flatMap(({ stop, index }) => {
        const place = byId.get(stop.place);
        return place ? [{ ...place, index, time: stop.start, color: dayColor(i) }] : [];
      }),
    }))
    .filter((r) => r.stops.length > 0);
  if (routes.length === 0) return null;
  // the picked day may have lost its last stop since
  const day = routes.some((r) => r.date === picked) ? picked : null;
  const shown = routes.filter((r) => day === null || r.date === day);
  const home = start ? [{ ...start, index: -1, time: "", color: "" }] : [];
  return (
    <div className="route">
      {routes.length > 1 && (
        <div className="toggle" role="group" aria-label="Ngày hiện trên bản đồ">
          <button type="button" aria-pressed={day === null} onClick={() => setPicked(null)}>
            Cả chuyến
          </button>
          {routes.map((r) => (
            <button
              key={r.date}
              type="button"
              aria-pressed={day === r.date}
              onClick={() => setPicked(r.date)}
            >
              <span className="route-key" style={{ background: r.color }} aria-hidden="true" />
              {weekdayLabel(r.date)}, {dateLabel(r.date).slice(0, 5)}
            </button>
          ))}
        </div>
      )}
      <TileMap
        key={day}
        {...size}
        points={[...home, ...shown.flatMap((r) => r.stops)]}
        lines={shown.map((r) => ({ color: r.color, points: [...home, ...r.stops] }))}
        pin={(p, style) =>
          p.index < 0 ? (
            <span
              key="start"
              className="route-start"
              style={style}
              role="img"
              aria-label={`Xuất phát: ${p.name}`}
              title={`Xuất phát: ${p.name}`}
            />
          ) : (
            <button
              key={p.index}
              type="button"
              className="visit-pin"
              style={{ ...style, background: p.color }}
              title={`${p.time} ${p.name}`}
              aria-label={`Điểm ${p.index + 1}, ${p.name}, ${p.time}. Xem trong lịch`}
              onClick={() =>
                document
                  .getElementById(`stop-${p.index}`)
                  ?.scrollIntoView({ block: "center", behavior: "smooth" })
              }
            >
              {p.index + 1}
            </button>
          )
        }
      >
        Đường nối cho thấy thứ tự đi, không phải đường đi thật.
      </TileMap>
    </div>
  );
}
