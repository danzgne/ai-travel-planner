import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { foldVi } from "../labels.ts";

interface Props {
  /** `[value, label]` pairs; the first one shows when the value matches none. */
  options: readonly (readonly [value: string, label: string])[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Sends the value with the form around it. */
  name?: string;
  disabled?: boolean;
}

const GAP = 6;
const EDGE = 8;

/**
 * The one dropdown of the site, used in place of `<select>`. Put it in a `<label>`.
 * Focus stays on the button; the list follows the ARIA select-only combobox pattern.
 */
export function Select({ options, value, defaultValue = "", onChange, name, disabled }: Props) {
  const [own, setOwn] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();

  const current = Math.max(
    0,
    options.findIndex(([v]) => v === (value ?? own)),
  );

  const show = () => {
    button.current?.focus({ preventScroll: true }); // Safari does not focus a clicked button
    setActive(current);
    setOpen(true);
  };
  const pick = (i: number) => {
    setOpen(false);
    const next = options[i];
    if (!next || i === current) return;
    setOwn(next[0]);
    onChange?.(next[0]);
  };

  // `form.reset()` leaves hidden inputs alone
  useEffect(() => {
    const form = button.current?.form;
    const onReset = () => setOwn(defaultValue);
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, [defaultValue]);

  // The list is in the top layer, so no card clips it: place it by hand, above when below is tight.
  useLayoutEffect(() => {
    const ul = list.current;
    if (!open || !ul || !button.current) return;
    const at = button.current.getBoundingClientRect();
    ul.style.minWidth = `${at.width}px`;
    ul.showPopover();
    const below = innerHeight - at.bottom - GAP - EDGE;
    const above = at.top - GAP - EDGE;
    const up = ul.offsetHeight > below && above > below;
    ul.style.maxHeight = `min(20rem, ${up ? above : below}px)`;
    ul.style.top = `${up ? at.top - GAP - ul.offsetHeight : at.bottom + GAP}px`;
    const right = document.documentElement.clientWidth - EDGE - ul.offsetWidth;
    ul.style.left = `${Math.max(EDGE, Math.min(at.left, right))}px`;

    // closes only once the button has moved: the tail of a finished scroll must not count
    const close = () => {
      const now = button.current?.getBoundingClientRect();
      if (now?.top !== at.top || now.left !== at.left || now.width !== at.width) setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  // Typing jumps to the option that starts with the text, with or without Vietnamese marks.
  const jump = (key: string) => {
    const now = Date.now();
    const text = (now - typed.current.at < 700 ? typed.current.text : "") + foldVi(key);
    typed.current = { text, at: now };
    const hit = options.findIndex(([, label]) => foldVi(label).startsWith(text));
    if (hit >= 0) setActive(hit);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey) return;
    const typing = Date.now() - typed.current.at < 700;
    const last = options.length - 1;
    if (e.key === "Tab") {
      if (open) pick(active);
      return;
    }
    if (e.key === "Escape") {
      if (open) e.preventDefault();
      return setOpen(false);
    }
    if (e.key === "Enter" || (e.key === " " && !typing)) {
      if (open) pick(active);
      else show();
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      if (!open) show();
      else if (e.key === "ArrowDown") setActive(Math.min(last, active + 1));
      else if (e.key === "ArrowUp") setActive(Math.max(0, active - 1));
      else setActive(e.key === "Home" ? 0 : last);
    } else if (e.key.length === 1) {
      if (!open) show();
      jump(e.key);
    } else return;
    e.preventDefault();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        id={id}
        className="select"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        // Firefox clicks a button when Space goes up
        onKeyUp={(e) => e.key === " " && e.preventDefault()}
        onBlur={() => setOpen(false)}
      >
        <span>{options[current]?.[1]}</span>
      </button>
      {name && <input type="hidden" name={name} value={options[current]?.[0] ?? ""} />}
      {open &&
        // outside the <label>, which would send a click on an option back to the button
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            className="select-list"
            popover="manual"
            role="listbox"
            aria-labelledby={id}
            onMouseDown={(e) => e.preventDefault()} // keeps the focus on the button
          >
            {options.map(([v, label], i) => (
              <li
                key={v}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === current}
                data-active={i === active || undefined}
                onPointerMove={() => setActive(i)}
                onClick={() => pick(i)}
              >
                {label}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
