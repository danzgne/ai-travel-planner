import { formatVnd } from "../labels.ts";
import type { Menu } from "../planUtil.ts";
import type { Item, Stop, Violation } from "../types.ts";
import { StopViolations } from "./Violations.tsx";

interface Props {
  id?: string; // anchor, so the editor can scroll a new stop into view
  stop: Stop;
  number: number; // 1-based, matches the violation pointer + 1
  name: string;
  menu: Menu[] | undefined;
  members: { id: string; name: string }[];
  violations: Violation[];
  readOnly?: boolean;
  onChange?: (s: Stop) => void;
  onRemove?: () => void;
}

export function StopCard({
  id,
  stop,
  number,
  name,
  menu,
  members,
  violations,
  readOnly,
  onChange,
  onRemove,
}: Props) {
  const set = (patch: Partial<Stop>) => onChange?.({ ...stop, ...patch });
  const setItem = (i: number, patch: Partial<Item>) =>
    set({ items: stop.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const toggle = (i: number, id: string, on: boolean) => {
    const cur = stop.items[i]?.for ?? [];
    setItem(i, { for: on ? [...cur, id] : cur.filter((x) => x !== id) });
  };
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Thành viên";

  return (
    <li id={id} className="stop-card" data-bad={violations.length > 0 || undefined}>
      <div className="stop-head">
        <h3>
          <span className="stop-n">{number}</span> {name}
        </h3>
        {readOnly ? (
          <p className="stop-time">
            {stop.start} – {stop.end}
          </p>
        ) : (
          <div className="stop-times">
            <label className="field">
              <span>Bắt đầu</span>
              <input
                type="time"
                value={stop.start}
                onChange={(e) => set({ start: e.target.value })}
              />
            </label>
            <label className="field">
              <span>Kết thúc</span>
              <input type="time" value={stop.end} onChange={(e) => set({ end: e.target.value })} />
            </label>
            <button type="button" className="btn-link" onClick={onRemove}>
              Bỏ điểm dừng
            </button>
          </div>
        )}
      </div>
      <ul className="items">
        {stop.items.map((it, i) => {
          const m = menu?.find((x) => x.id === it.item);
          const unit = it.unitPriceVnd ?? m?.priceVnd;
          return (
            <li key={`${it.item}${i}`} className="item-row">
              <div className="item-name">
                <strong>{m?.name ?? it.item}</strong>
                {unit !== undefined && <span className="muted small"> · {formatVnd(unit)}</span>}
              </div>
              {readOnly ? (
                <p className="small">
                  Số lượng {it.qty} · {it.for.map(nameOf).join(", ")}
                </p>
              ) : (
                <>
                  <label className="field qty">
                    <span>Số lượng</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={it.qty}
                      onChange={(e) =>
                        setItem(i, { qty: Math.max(1, Math.floor(Number(e.target.value)) || 1) })
                      }
                    />
                  </label>
                  <fieldset className="takers">
                    <legend className="visually-hidden">Ai dùng {m?.name ?? it.item}</legend>
                    {members.map((mb) => (
                      <label key={mb.id} className="check">
                        <input
                          type="checkbox"
                          checked={it.for.includes(mb.id)}
                          disabled={it.for.length === 1 && it.for.includes(mb.id)}
                          onChange={(e) => toggle(i, mb.id, e.target.checked)}
                        />
                        {mb.name}
                      </label>
                    ))}
                  </fieldset>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <StopViolations list={violations} />
    </li>
  );
}
