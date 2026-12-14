import { useEffect, useState, type SubmitEvent } from "react";
import { api, problemTitle, sendJson, str } from "../api.ts";
import { saveSession, useUser } from "../auth.ts";
import { INTEREST_LABELS } from "../labels.ts";

interface ProfileData {
  displayName: string;
  interests: string[];
}

export function Profile() {
  const user = useUser();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<ProfileData>("/me/profile").then(setProfile, (e: unknown) => setError(problemTitle(e)));
  }, []);

  async function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setMessage("");
    setError("");
    try {
      const saved = await sendJson<ProfileData>("/me/profile", "PUT", {
        displayName: str(f, "displayName"),
        interests: f.getAll("interests").filter((v) => typeof v === "string"),
      });
      setProfile(saved);
      const token = localStorage.getItem("token");
      if (user && token) saveSession(token, { ...user, displayName: saved.displayName });
      setMessage("Đã lưu hồ sơ.");
    } catch (err) {
      setError(problemTitle(err));
    }
  }

  return (
    <section className="narrow">
      <h1>Hồ sơ</h1>
      {!profile && !error && <p className="status">Đang tải…</p>}
      {profile && (
        <form
          key={profile.displayName + profile.interests.join()}
          onSubmit={(e) => void onSubmit(e)}
          className="form panel"
        >
          <label className="field">
            <span>Tên hiển thị</span>
            <input name="displayName" required maxLength={50} defaultValue={profile.displayName} />
          </label>
          <fieldset className="interests">
            <legend>Sở thích (tối đa 10)</legend>
            {Object.entries(INTEREST_LABELS).map(([code, label]) => (
              <label key={code} className="check">
                <input
                  type="checkbox"
                  name="interests"
                  value={code}
                  defaultChecked={profile.interests.includes(code)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="btn-primary">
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
