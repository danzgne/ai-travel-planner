import { useEffect, useRef, useState } from "react";
import type { PlaceSummary } from "../places.ts";
import { StampArt } from "./Postal.tsx";
import { StartMap } from "./TripPreview.tsx";

const SLOTS = 6;
const SECONDS_PER_STAMP = 3;

interface Props {
  label: string;
  /** What the stamps are: they are places to look at, not the agent's answer. */
  note: string;
  places: PlaceSummary[];
  /** Shows the map around this place above the stamps. */
  start?: PlaceSummary;
  /** The longest the agent may run, in seconds. */
  limit?: number;
}

/** Shown while the planning agent works: how long it has been running, and stamps that fill a strip. */
export function AgentProgress({ label, note, places, start, limit }: Props) {
  const [seconds, setSeconds] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // It takes the place of the form the user just sent, so it takes the focus too.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "center" });
  }, []);

  // One new stamp per step. When the strip is full, the oldest stamp makes room.
  const step = Math.floor(seconds / SECONDS_PER_STAMP);
  const slots = Math.min(SLOTS, places.length);
  const stamps = Array.from({ length: slots }, (_, slot) =>
    step < slot ? undefined : places[(step - ((step - slot) % slots)) % places.length],
  );

  return (
    <div className="agent-wait" ref={ref} tabIndex={-1}>
      {start && (
        <StartMap
          start={start}
          places={places}
          width={1200}
          marked={stamps.flatMap((p) => (p ? [p.id] : []))}
        />
      )}
      <div className="agent-wait-body">
        <div className="agent-wait-head">
          <div>
            {/* only the label is a live region: the counter would be read out every second */}
            <h2 role="status">{label}</h2>
            <p className="muted">{note}</p>
          </div>
          <p className="agent-wait-time" aria-hidden="true">
            <strong>{seconds}</strong> giây
            {limit && <span className="muted small">tối đa {limit} giây</span>}
          </p>
        </div>
        {limit && (
          <div className="trip-hours-bar" aria-hidden="true">
            <span style={{ left: 0, width: `${Math.min(100, (seconds / limit) * 100)}%` }} />
          </div>
        )}
        <ul className="agent-stamps" aria-hidden="true">
          {stamps.map((p, slot) => (
            <li key={p?.id ?? slot}>
              {p ? (
                <>
                  <span className="stamp">
                    <StampArt place={p} width={250} />
                  </span>
                  <span>{p.name}</span>
                </>
              ) : (
                <span className="stamp-slot" />
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
