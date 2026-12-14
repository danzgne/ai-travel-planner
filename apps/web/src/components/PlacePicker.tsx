import { useState } from "react";
import { categoryLabel } from "../labels.ts";
import type { PlaceSummary } from "../places.ts";

const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").toLowerCase();

interface Props {
  places: PlaceSummary[];
  label: string;
  onPick: (p: PlaceSummary) => void;
  candidatesOnly?: boolean;
}

// A name search box over the place list; the page owns what was picked.
export function PlacePicker({ places, label, onPick, candidatesOnly }: Props) {
  const [q, setQ] = useState("");
  const needle = fold(q.trim());
  const hits = needle
    ? places.filter((p) => (!candidatesOnly || p.candidate) && fold(p.name).includes(needle))
    : [];
  return (
    <div className="picker">
      <label className="field">
        <span>{label}</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Gõ tên địa điểm"
          autoComplete="off"
        />
      </label>
      {needle && (
        <ul className="picker-list" aria-live="polite">
          {hits.slice(0, 8).map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(p);
                  setQ("");
                }}
              >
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
