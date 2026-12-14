import { useEffect, useState, type SubmitEvent } from "react";
import { api, messageOf, sendJson, str } from "../api.ts";
import { saveSession, useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { INTEREST_LABELS } from "../labels.ts";

const MAX_INTERESTS = 10;

interface ProfileData {
  displayName: string;
  interests: string[];
}

export function Profile() {
  const user = useUser();
  const toast = useToast();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);
  const { busy, guard } = useBusy();

  useEffect(() => {
    let current = true;
    setLoadError("");
    api<ProfileData>("/me/profile").then(
      (p) => {
        if (!current) return;
        setProfile(p);
        setSelected(p.interests);
      },
      (e: unknown) => {
        if (current) setLoadError(messageOf(e));
      },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  const toggle = (code: string) =>
    setSelected((s) => (s.includes(code) ? s.filter((c) => c !== code) : [...s, code]));

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const displayName = str(new FormData(e.currentTarget), "displayName").trim();
    if (!displayName) {
      setInvalid(true);
      return setError("Tên hiển thị không được để trống.");
    }
    setError("");
    setInvalid(false);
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
        toast("Đã lưu hồ sơ");
      } catch (err) {
        setError(messageOf(err));
      }
    });
  }

  const full = selected.length >= MAX_INTERESTS;
  return (
    <section className="narrow">
      <title>Hồ sơ · AI Travel Planner</title>
      <h1>Hồ sơ</h1>
      {loadError && <ErrorState message={loadError} onRetry={() => setAttempt((n) => n + 1)} />}
      {!profile && !loadError && <Loading label="Đang tải hồ sơ…" />}
      {profile && (
        <form key={profile.displayName} onSubmit={onSubmit} className="form panel">
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" value={user?.email ?? ""} readOnly />
            <span className="field-hint">Email không thể đổi.</span>
          </label>
          <label className="field">
            <span>Tên hiển thị</span>
            <input
              name="displayName"
              required
              maxLength={50}
              pattern=".*\S.*"
              title="Không được để trống"
              defaultValue={profile.displayName}
              aria-invalid={invalid || undefined}
            />
          </label>
          <fieldset className="interests">
            <legend>
              Sở thích ({selected.length}/{MAX_INTERESTS})
            </legend>
            {Object.entries(INTEREST_LABELS).map(([code, label]) => {
              const on = selected.includes(code);
              return (
                <label key={code} className="chip-check" data-checked={on || undefined}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={full && !on}
                    onChange={() => toggle(code)}
                  />
                  {label}
                </label>
              );
            })}
          </fieldset>
          {full && (
            <p className="muted small">
              Đã chọn tối đa {MAX_INTERESTS} sở thích. Bỏ chọn một mục để chọn mục khác.
            </p>
          )}
          {error && (
            <p role="alert" className="status-error">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={busy}>
            Lưu hồ sơ
          </button>
        </form>
      )}
    </section>
  );
}
