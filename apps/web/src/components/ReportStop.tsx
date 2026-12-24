import { useId, useState, type SubmitEvent } from "react";
import { messageOf, sendJson, str } from "../api.ts";
import { useBusy } from "../busy.ts";
import { REPORT_LABELS } from "../labels.ts";
import type { Stop } from "../types.ts";
import { useToast } from "./Toast.tsx";

export function ReportStop({ planId, stop }: { planId: string; stop: Stop }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();
  const toast = useToast();
  const id = useId();

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    void guard(async () => {
      try {
        await sendJson(`/plans/${planId}/reports`, "POST", {
          date: stop.date,
          place: stop.place,
          kind: str(f, "kind"),
          note: str(f, "note"),
        });
        setOpen(false);
        toast("Đã gửi báo cáo, xem trong mục Của tôi");
      } catch (err) {
        setError(messageOf(err));
      }
    });
  };

  return (
    <div className="report-stop">
      <button
        type="button"
        className="btn-link"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
      >
        Báo điểm dừng có vấn đề
      </button>
      {open && (
        <form id={id} className="inline-form" onSubmit={onSubmit}>
          <label className="field">
            <span>Vấn đề</span>
            <select name="kind">
              {Object.entries(REPORT_LABELS).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field grow">
            <span>Ghi chú (không bắt buộc)</span>
            <input name="note" maxLength={500} />
          </label>
          <button type="submit" className="btn-ghost-solid" disabled={busy}>
            Gửi báo cáo
          </button>
          {error && (
            <p role="alert" className="status-error small">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
