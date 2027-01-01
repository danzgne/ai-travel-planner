import { useEffect, useState, type SubmitEvent } from "react";
import { Link } from "react-router";
import { api, messageOf, sendJson, str } from "../api.ts";
import { saveSession, useUser } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { INTERESTS, InterestStamp } from "../components/InterestStamp.tsx";
import { Postmark, StampArt } from "../components/Postal.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { useToast } from "../components/Toast.tsx";
import { placeName, usePlaces } from "../places.ts";
import type { MyPlaces } from "../types.ts";
import { useApi } from "../useApi.ts";
import type { Group } from "./Groups.tsx";

const MAX_INTERESTS = 10;

interface ProfileData {
  displayName: string;
  interests: string[];
}

/** The bottom line of a passport page, spelled from the name: MINH ANH -> VNSGN<<MINH<ANH<<<... */
const codeLine = (name: string) =>
  `VNSGN<<${name
    .normalize("NFD")
    .replace(/[đĐ]/g, "d")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .trim()
    .replace(/ +/g, "<")}`
    .slice(0, 34)
    .padEnd(34, "<");

export function Profile() {
  const user = useUser();
  const toast = useToast();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);
  const { busy, guard } = useBusy();
  const places = useApi<MyPlaces>("/me/places").data;
  const { byId } = usePlaces();
  const groups = useApi<{ groups: Group[] }>("/groups").data;

  useEffect(() => {
    let current = true;
    setLoadError("");
    api<ProfileData>("/me/profile").then(
      (p) => {
        if (!current) return;
        setProfile(p);
        setName(p.displayName);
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
        setName(saved.displayName);
        setSelected(saved.interests);
        const token = localStorage.getItem("token");
        if (user && token) saveSession(token, { ...user, displayName: saved.displayName });
        toast("Đã lưu hồ sơ");
      } catch (err) {
        setError(messageOf(err));
      }
    });
  }

  const recent =
    places && [...places.visits].sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, 3);
  // undefined (shown as a dash) until it has loaded
  const counts: [string, number | undefined, string][] = [
    ["nơi đã đến", places?.visits.length, "/me?tab=visited"],
    ["nơi muốn đi", places?.wantToGo.length, "/me"],
    ["nhóm", groups?.groups.length, "/groups"],
  ];
  const dirty =
    profile !== null &&
    (name.trim() !== profile.displayName ||
      [...selected].sort().join() !== [...profile.interests].sort().join());
  const full = selected.length >= MAX_INTERESTS;
  return (
    <section className="postal-page">
      <title>Hồ sơ · AI Travel Planner</title>
      <h1>Hồ sơ</h1>
      {loadError && <ErrorState message={loadError} onRetry={() => setAttempt((n) => n + 1)} />}
      {!profile && !loadError && <Loading label="Đang tải hồ sơ…" />}
      {profile && (
        <form onSubmit={onSubmit}>
          <div className="passport">
            <div className="passport-page">
              <h2>Người mang hộ chiếu</h2>
              <div className="passport-id">
                <span className="stamp" aria-hidden="true">
                  <span className="stamp-letter">{name.trim().charAt(0).toUpperCase() || "?"}</span>
                </span>
                <div>
                  <label className="passport-name">
                    <span>Tên hiển thị</span>
                    <input
                      name="displayName"
                      required
                      maxLength={50}
                      pattern=".*\S.*"
                      title="Không được để trống"
                      autoComplete="nickname"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      aria-invalid={invalid || undefined}
                    />
                  </label>
                  <p className="passport-email">
                    <span>Email, không thể đổi</span>
                    {user?.email}
                  </p>
                </div>
              </div>
              <ul className="passport-counts">
                {counts.map(([label, n, to]) => (
                  <li key={to}>
                    <Link to={to}>
                      <strong>{n ?? "–"}</strong>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
              {recent && (
                <div className="passport-recent">
                  <p>
                    {recent.length > 0 ? (
                      "Dấu gần nhất"
                    ) : (
                      <>
                        Chưa có dấu nào. <Link to="/">Tìm một địa điểm</Link> rồi check-in khi đến
                        nơi
                      </>
                    )}
                  </p>
                  <div>
                    {recent.map((v) => (
                      <Link
                        key={v.placeId}
                        to={`/places/${v.placeId}`}
                        aria-label={placeName(byId, v.placeId)}
                        title={placeName(byId, v.placeId)}
                      >
                        <span className="stamp">
                          <StampArt place={byId.get(v.placeId)} width={250} />
                        </span>
                      </Link>
                    ))}
                    {recent[0] && <Postmark date={new Date(recent[0].lastAt)} />}
                    {recent.length === 0 &&
                      [1, 2, 3].map((n) => <span key={n} className="stamp-slot" />)}
                  </div>
                </div>
              )}
              <p className="passport-code" aria-hidden="true">
                {codeLine(name)}
              </p>
            </div>
            <fieldset className="passport-page">
              <legend className="visually-hidden">Sở thích, chọn tối đa {MAX_INTERESTS}</legend>
              <div className="passport-head">
                <h2>Sở thích</h2>
                <p aria-live="polite">
                  {selected.length}/{MAX_INTERESTS} tem
                  {full && ", bỏ một tem để chọn tem khác"}
                </p>
              </div>
              <div className="visas">
                {INTERESTS.map((code) => {
                  const on = selected.includes(code);
                  return (
                    <InterestStamp
                      key={code}
                      code={code}
                      on={on}
                      disabled={full && !on}
                      onToggle={() => toggle(code)}
                    />
                  );
                })}
              </div>
            </fieldset>
          </div>
          {error && (
            <p role="alert" className="status-error">
              {error}
            </p>
          )}
          <div className="passport-save">
            <button type="submit" className="btn-primary" disabled={busy}>
              Lưu hồ sơ
            </button>
            <p className="muted small">
              {dirty ? "Bạn có thay đổi chưa lưu. " : ""}
              Trợ lý dựa vào sở thích để gợi ý nơi đi. Người khác chỉ thấy tên và sở thích khi bạn
              bật tìm <Link to="/companions">bạn đồng hành</Link>.
            </p>
          </div>
        </form>
      )}
    </section>
  );
}
