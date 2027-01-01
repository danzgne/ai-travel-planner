import { useEffect, useId, useState, type DragEvent, type ReactNode } from "react";
import { formatVnd } from "../labels.ts";
import { allowDrop, dateLabel, startDrag, weekdayLabel, type Menu } from "../planUtil.ts";
import type { PlaceSummary } from "../places.ts";
import type { Item, Stop, Violation } from "../types.ts";
import { useConfirm } from "./ConfirmDialog.tsx";
import { Postmark, StampArt } from "./Postal.tsx";
import { StopViolations } from "./Violations.tsx";

// The quantity box keeps the text being typed, so it can be cleared and retyped. Only a whole
// number of at least 1 is committed; blurring with anything else puts the last good value back.
function QtyInput({ value, onCommit }: { value: number; onCommit: (qty: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText(String(value));
  }, [value]);
  return (
    <input
      type="number"
      min={1}
      step={1}
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (/^\d+$/.test(raw) && Number(raw) >= 1) onCommit(Number(raw));
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

interface Props {
  id?: string; // anchor, so the editor can scroll a new stop into view
  stop: Stop;
  number: number; // 1-based, matches the violation pointer + 1
  name: string;
  place: PlaceSummary | undefined;
  menu: Menu[] | undefined;
  members: { id: string; name: string }[];
  violations: Violation[];
  readOnly?: boolean;
  onChange?: (s: Stop) => void;
  onRemove?: () => void;
  move?: {
    index: number;
    dates: string[];
    onUp?: () => void;
    onDown?: () => void;
    onDate: (date: string) => void;
    onDrop: (e: DragEvent) => void;
  };
  children?: ReactNode;
}

/** A day of the plan, postmarked with its own date. */
export function DayHead({ date }: { date: string }) {
  return (
    <div className="day-head">
      <h2>
        {weekdayLabel(date)}, {dateLabel(date)}
      </h2>
      <Postmark date={new Date(`${date}T12:00+07:00`)} />
    </div>
  );
}

const priceText = (vnd: number) => (vnd === 0 ? "Miễn phí" : formatVnd(vnd));

export function StopCard({
  id,
  stop,
  number,
  name,
  place,
  menu,
  members,
  violations,
  readOnly,
  onChange,
  onRemove,
  move,
  children,
}: Props) {
  const askConfirm = useConfirm();
  // In the editor a stop reads as one row; its fields open on demand.
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const set = (patch: Partial<Stop>) => onChange?.({ ...stop, ...patch });
  const setItem = (i: number, patch: Partial<Item>) =>
    set({ items: stop.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  const toggle = (i: number, id: string, on: boolean) => {
    const cur = stop.items[i]?.for ?? [];
    setItem(i, { for: on ? [...cur, id] : cur.filter((x) => x !== id) });
  };
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "Thành viên";

  // The first menu item nobody on this stop has yet; a new one is for everyone in the plan.
  const used = new Set(stop.items.map((it) => it.item));
  const nextItem = menu?.find((m) => !used.has(m.id));
  const addItem = () =>
    nextItem &&
    set({
      items: [...stop.items, { item: nextItem.id, qty: 1, for: members.map((m) => m.id) }],
    });
  const removeItem = (i: number) => set({ items: stop.items.filter((_, j) => j !== i) });

  const onRemoveStop = async () => {
    const ok = await askConfirm({
      title: "Bỏ điểm dừng này khỏi lịch trình?",
      confirmLabel: "Bỏ điểm dừng",
      danger: true,
    });
    if (ok) onRemove?.();
  };

  return (
    <li
      id={id}
      className="stop-card"
      data-bad={violations.length > 0 || undefined}
      onDragOver={move && allowDrop}
      onDrop={move?.onDrop}
    >
      <span className="stamp" aria-hidden="true">
        <StampArt place={place} width={250} />
      </span>
      <div className="stop-main">
        <div className="stop-head">
          <h3>
            {move && (
              <span
                className="drag-handle"
                draggable
                title="Kéo để đổi chỗ"
                aria-hidden="true"
                onDragStart={(e) => startDrag(e, { stop: move.index })}
              >
                ⠿
              </span>
            )}
            <span className="stop-n">{number}</span> {name}
          </h3>
          <p className="stop-time">
            {stop.start && stop.end ? `${stop.start} – ${stop.end}` : "Chưa đủ giờ"}
          </p>
          {!readOnly && (
            <button
              type="button"
              className="btn-link"
              aria-expanded={open}
              aria-controls={bodyId}
              aria-label={`${open ? "Xong" : "Sửa"} ${name}`}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? "Xong" : "Sửa"}
            </button>
          )}
        </div>
        {!readOnly && !open && (
          <p className="stop-summary muted small">
            {menu
              ? stop.items
                  .map((it) => `${it.qty} × ${menu.find((m) => m.id === it.item)?.name ?? it.item}`)
                  .join(", ")
              : `${stop.items.length} món`}
          </p>
        )}
        {(readOnly || open) && (
          <div id={bodyId}>
            {!readOnly && (
              <div className="stop-times">
                <label className="field">
                  <span>Bắt đầu</span>
                  <input
                    type="time"
                    step={300}
                    value={stop.start}
                    onChange={(e) => set({ start: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Kết thúc</span>
                  <input
                    type="time"
                    step={300}
                    value={stop.end}
                    onChange={(e) => set({ end: e.target.value })}
                  />
                </label>
                <button type="button" className="btn-link" onClick={() => void onRemoveStop()}>
                  Bỏ điểm dừng
                </button>
              </div>
            )}
            <ul className="items">
              {stop.items.map((it, i) => {
                const m = menu?.find((x) => x.id === it.item);
                const unit = it.unitPriceVnd ?? m?.priceVnd;
                return (
                  <li key={i} className="item-row">
                    {readOnly ? (
                      <div className="item-name">
                        <strong>{m?.name ?? it.item}</strong>
                        {unit !== undefined && (
                          <span className="muted small"> · {formatVnd(unit)}</span>
                        )}
                      </div>
                    ) : (
                      <label className="field item-pick">
                        <span>Món</span>
                        <select
                          value={it.item}
                          onChange={(e) =>
                            setItem(i, { item: e.target.value, unitPriceVnd: undefined })
                          }
                        >
                          {!m && <option value={it.item}>{it.item}</option>}
                          {/* items already on this stop are not offered again, except the one chosen here */}
                          {menu
                            ?.filter((x) => x.id === it.item || !used.has(x.id))
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name} · {priceText(x.priceVnd)}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    {readOnly ? (
                      <p className="small">
                        Số lượng {it.qty} · {it.for.map(nameOf).join(", ")}
                      </p>
                    ) : (
                      <>
                        <label className="field qty">
                          <span>Số lượng</span>
                          <QtyInput value={it.qty} onCommit={(qty) => setItem(i, { qty })} />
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
                        {stop.items.length > 1 && (
                          <button type="button" className="btn-link" onClick={() => removeItem(i)}>
                            Bỏ món
                          </button>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
            {!readOnly && (
              <button type="button" className="btn-link" disabled={!nextItem} onClick={addItem}>
                + Thêm món
              </button>
            )}
            {move && (
              <div className="stop-moves">
                <button
                  type="button"
                  className="btn-link"
                  disabled={!move.onUp}
                  onClick={move.onUp}
                >
                  ↑ Lên
                </button>
                <button
                  type="button"
                  className="btn-link"
                  disabled={!move.onDown}
                  onClick={move.onDown}
                >
                  ↓ Xuống
                </button>
                {move.dates.length > 1 && (
                  <label>
                    <span className="visually-hidden">Chuyển sang ngày</span>
                    <select value={stop.date} onChange={(e) => move.onDate(e.target.value)}>
                      {move.dates.map((d) => (
                        <option key={d} value={d}>
                          {dateLabel(d)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
            {children}
          </div>
        )}
        <StopViolations list={violations} />
      </div>
    </li>
  );
}
