import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

export interface ConfirmOptions {
  title: string;
  confirmLabel?: string;
  cancelLabel?: string;
  // A destructive action: the cancel button gets focus so Enter does not confirm it.
  danger?: boolean;
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

// One native <dialog> for the whole app. Esc, or any close that did not come from a button, resolves false.
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const titleId = useId();

  const settle = useCallback((value: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(value);
    dialogRef.current?.close();
  }, []);

  const confirm = useCallback<Confirm>(
    (next) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false); // a new question replaces an open one
        resolver.current = resolve;
        setOptions(next);
      }),
    [],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!options || !dialog || dialog.open) return;
    dialog.showModal();
    (options.danger ? cancelRef : confirmRef).current?.focus();
  }, [options]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialogRef}
        className="confirm-dialog"
        aria-labelledby={titleId}
        onClose={() => {
          // Esc or a programmatic close: anything unresolved counts as "no"
          settle(false);
          setOptions(null);
        }}
      >
        {options && (
          <div className="confirm-body">
            <h2 id={titleId}>{options.title}</h2>
            <div className="confirm-actions">
              <button
                ref={cancelRef}
                type="button"
                className="btn-ghost-solid"
                onClick={() => settle(false)}
              >
                {options.cancelLabel ?? "Huỷ"}
              </button>
              <button
                ref={confirmRef}
                type="button"
                className={options.danger ? "btn-danger" : "btn-primary"}
                onClick={() => settle(true)}
              >
                {options.confirmLabel ?? "Xác nhận"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside ConfirmProvider");
  return confirm;
}
