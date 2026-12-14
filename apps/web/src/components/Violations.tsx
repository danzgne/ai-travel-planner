import type { Violation } from "../types.ts";

// `/stops/3/items/0/qty` belongs to stop 3; `/stops`, `/spending/...` belong to no stop.
export function stopIndexOf(v: Violation): number | null {
  const m = /^\/stops\/(\d+)(\/|$)/.exec(v.pointer);
  return m?.[1] === undefined ? null : Number(m[1]);
}

export const violationsOfStop = (all: Violation[], index: number) =>
  all.filter((v) => stopIndexOf(v) === index);

const where = (v: Violation) => {
  const i = stopIndexOf(v);
  return i === null ? "Chung" : `Điểm dừng ${i + 1}`;
};

// Marker under one stop: the detail strings the validator wrote.
export function StopViolations({ list }: { list: Violation[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="violations stop-violations" role="alert">
      {list.map((v, i) => (
        <li key={`${v.code}${v.pointer}${i}`}>{v.detail}</li>
      ))}
    </ul>
  );
}

// The summary of everything the validator found.
export function Violations({ list, title }: { list: Violation[]; title?: string }) {
  if (list.length === 0) return null;
  return (
    <div className="panel violations-panel" role="alert">
      <h2>{title ?? `Có ${list.length} điểm chưa đạt quy tắc`}</h2>
      <ul className="violations">
        {list.map((v, i) => (
          <li key={`${v.code}${v.pointer}${i}`}>
            <strong>{where(v)}:</strong> {v.detail}
          </li>
        ))}
      </ul>
    </div>
  );
}
