import { useState, type KeyboardEvent } from "react";
import { categoryLabel, foldVi } from "../labels.ts";
import { startDrag } from "../planUtil.ts";
import type { PlaceSummary } from "../places.ts";

interface Props {
  places: PlaceSummary[];
  label: string;
  onPick: (p: PlaceSummary) => void;
  candidatesOnly?: boolean;
  draggable?: boolean;
}

// A name search box over the place list; the page owns what was picked.
export function PlacePicker({ places, label, onPick, candidatesOnly, draggable }: Props) {
  const [q, setQ] = useState("");
  const needle = foldVi(q.trim());
  const hits = needle
    ? places.filter((p) => (!candidatesOnly || p.candidate) && foldVi(p.name).includes(needle))
    : [];
  const pick = (p: PlaceSummary) => {
    onPick(p);
    setQ("");
  };
  // Enter picks the only match and never submits the form around the picker.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const only = hits.length === 1 ? hits[0] : undefined;
    if (only) pick(only);
  };
  return (
    <div className="picker">
      <label className="field">
        <span>{label}</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Gõ tên địa điểm"
          autoComplete="off"
        />
      </label>
      {needle && (
        <ul className="picker-list" aria-live="polite">
          {hits.slice(0, 8).map((p) => (
            <li key={p.id}>
              {draggable && (
                <span
                  className="drag-handle"
                  draggable
                  title="Kéo vào một ngày"
                  aria-hidden="true"
                  onDragStart={(e) => startDrag(e, { place: p.id })}
                >
                  ⠿
                </span>
              )}
              <button type="button" onClick={() => pick(p)}>
                <strong>{p.name}</strong>
                <span className="muted small">
                  {categoryLabel(p.category)} · {p.district}
                </span>
              </button>
            </li>
          ))}
          {hits.length === 0 && (
            <li className="muted small picker-empty">Không có địa điểm khớp.</li>
          )}
        </ul>
      )}
    </div>
  );
}
