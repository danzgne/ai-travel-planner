import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { Seal } from "./Postal.tsx";

interface Props {
  name: string;
  /** The phone menu closes when this one opens. */
  onOpen: () => void;
  onSignOut: () => void;
}

/** The signed-in person's initial; pressing it opens the links about their account. */
export function AccountMenu({ name, onOpen, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="account"
      onBlur={(e) => {
        // tabbing out of the menu closes it
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="account-toggle"
        aria-expanded={open}
        aria-controls="account-menu"
        aria-label={`Tài khoản của ${name}`}
        title={name}
        data-here={pathname === "/me" || pathname === "/profile" || undefined}
        onClick={() => {
          if (!open) onOpen();
          setOpen(!open);
        }}
      >
        <Seal name={name} />
      </button>
      <div id="account-menu" className="account-menu" hidden={!open}>
        <strong>{name}</strong>
        <NavLink to="/me" onClick={() => setOpen(false)}>
          Của tôi
        </NavLink>
        <NavLink to="/profile" onClick={() => setOpen(false)}>
          Hồ sơ
        </NavLink>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onSignOut();
          }}
        >
          Đăng xuất
        </button>
      </div>
    </div>
  );
}
