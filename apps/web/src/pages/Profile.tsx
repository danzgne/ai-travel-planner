import { useEffect, useState, type SubmitEvent } from "react";
import { api, messageOf, sendJson, str } from "../api.ts";
import { saveSession, useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { INTEREST_LABELS } from "../labels.ts";

const MAX_INTERESTS = 10;

interface ProfileData {
  displayName: string;
  interests: string[];
}

export function Profile() {
  const user = useUser();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  useEffect(() => {
    api<ProfileData>("/me/profile").then(
      (p) => {
        setProfile(p);
        setSelected(p.interests);
      },
      (e: unknown) => setError(messageOf(e)),
    );
  }, []);

  const toggle = (code: string) =>
    setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]));

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const displayName = str(new FormData(e.currentTarget), "displayName").trim();
    setMessage("");
    if (!displayName) return setError("Tên hiển thị không được để trống.");
    setError("");
    void guard(async () => {
      try {
        const saved = await sendJson<ProfileData>("/me/profile", "PUT", {
          displayName,
          interests: selected,
        });
        setProfile(saved);
        setSelected(saved.interests);
        const token = localStorage.getItem("token");
        if (user && token) saveSession(token, { ...user, displayName: saved.displayName });
        setMessage("Đã lưu hồ sơ.");
      } catch (err) {
        setError(messageOf(err));
      }
    });
  }

  const full = selected.length >= MAX_INTERESTS;
  return (
    <section className="narrow">
      <h1>Hồ sơ</h1>
      {!profile && !error && <p className="status">Đang tải…</p>}
      {profile && (
        <form key={profile.displayName} onSubmit={onSubmit} className="form panel">
          <label className="field">
            <span>Tên hiển thị</span>
            <input
              name="displayName"
              required
              maxLength={50}
              pattern=".*\S.*"
              title="Không được để trống"
              defaultValue={profile.displayName}
            />
          </label>
          <fieldset className="interests">
            <legend>
              Sở thích ({selected.length}/{MAX_INTERESTS})
            </legend>
            {Object.entries(INTEREST_LABELS).map(([code, label]) => (
              <label key={code} className="check">
                <input
                  type="checkbox"
                  checked={selected.includes(code)}
                  disabled={full && !selected.includes(code)}
                  onChange={() => toggle(code)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {full && (
            <p className="muted small">
              Đã chọn tối đa {MAX_INTERESTS} sở thích. Bỏ chọn một mục để chọn mục khác.
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={busy}>
            Lưu hồ sơ
          </button>
        </form>
      )}
      <p aria-live="polite">{message}</p>
      {error && (
        <p role="alert" className="status-error">
          {error}
        </p>
      )}
    </section>
  );
}
