import { useId, useRef, useState, type ReactNode, type SubmitEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { messageOf, problemSlug, sendJson, str } from "../api.ts";
import { safeNext, saveSession, signOut, useUser, type User } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { useConfirm } from "../components/ConfirmDialog.tsx";
import { useToast } from "../components/Toast.tsx";
import { imageSrc } from "../images.ts";

type FieldName = "displayName" | "email" | "password";

const COMMONS = "https://commons.wikimedia.org/wiki/File:";
const COVER = `${COMMONS}Ho_Chi_Minh_City,_Central_Post_Office,_2020-01_CN-01.jpg`;
const STAMP = `${COMMONS}T%C3%A2n_%C4%90%E1%BB%8Bnh_Church_20190922.jpg`;

/** The page as a postcard from the Saigon post office: the photo on one side, the form on the other. */
function Postcard({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  const today = new Date().toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  return (
    <section className="postcard-page">
      <title>{`${title} · AI Travel Planner`}</title>
      <div className="postcard">
        <div className="postcard-photo">
          <img src={imageSrc(COVER, 1280) ?? undefined} alt="Bưu điện Trung tâm Sài Gòn" />
          <p>
            Gửi từ <span>Sài Gòn</span>
          </p>
        </div>
        <div className="postcard-back">
          <div className="postcard-head">
            <div>
              <h1>{title}</h1>
              <p className="muted">{intro}</p>
            </div>
            <div className="postage" aria-hidden="true">
              <div className="stamp">
                <img src={imageSrc(STAMP, 330) ?? undefined} alt="" />
              </div>
              <svg className="postmark" viewBox="0 0 150 90">
                <path id="postmark-arc" d="M 14 45 a 31 31 0 0 1 62 0" />
                <circle cx="45" cy="45" r="42" />
                <circle cx="45" cy="45" r="26" />
                <path d="M 88 28 q 8 -7 16 0 t 16 0 t 16 0 M 90 40 q 8 -7 16 0 t 16 0 t 16 0 M 90 52 q 8 -7 16 0 t 16 0 t 16 0 M 88 64 q 8 -7 16 0 t 16 0 t 16 0" />
                <text>
                  <textPath href="#postmark-arc" startOffset="50%">
                    SÀI GÒN
                  </textPath>
                </text>
                <text x="45" y="48">
                  {today}
                </text>
              </svg>
            </div>
          </div>
          {children}
        </div>
      </div>
    </section>
  );
}

export function SignIn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useUser();
  const askConfirm = useConfirm();
  const toast = useToast();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState<FieldName[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  // Set just before the session is saved: the page then goes on to the return path, never the signed-in panel.
  const leaving = useRef(false);
  const passwordId = useId();
  const { busy, guard } = useBusy();

  const next = safeNext(params.get("next"));
  const isInvalid = (f: FieldName) => (invalid.includes(f) ? true : undefined);

  // An error about one form says nothing about the other.
  function switchTo(m: "in" | "up") {
    setMode(m);
    setError("");
    setInvalid([]);
  }

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, string> = { email: str(f, "email"), password: str(f, "password") };
    if (mode === "up") {
      body.displayName = str(f, "displayName").trim();
      if (!body.displayName) {
        setInvalid(["displayName"]);
        return setError("Tên hiển thị không được để trống.");
      }
    }
    setError("");
    setInvalid([]);
    void guard(async () => {
      try {
        const r = await sendJson<{ token: string; user: User }>(
          mode === "up" ? "/auth/sign-up" : "/auth/sign-in",
          "POST",
          body,
        );
        leaving.current = true;
        saveSession(r.token, r.user);
        toast(mode === "up" ? "Đã tạo tài khoản" : "Đã đăng nhập");
        void navigate(next, { replace: true });
      } catch (err) {
        setError(messageOf(err));
        const slug = problemSlug(err);
        if (slug === "email-taken") setInvalid(["email"]);
        else if (slug === "bad-credentials") setInvalid(["email", "password"]);
        else if (slug === "validation")
          setInvalid(mode === "up" ? ["displayName", "email", "password"] : ["email", "password"]);
      }
    });
  }

  async function onSignOut() {
    const ok = await askConfirm({
      title: "Đăng xuất khỏi tài khoản này?",
      confirmLabel: "Đăng xuất",
      danger: true,
    });
    if (!ok) return;
    await signOut();
    toast("Đã đăng xuất");
  }

  if (user && !leaving.current)
    return (
      <Postcard title="Đăng nhập" intro={`Bạn đang đăng nhập với tên ${user.displayName}.`}>
        <div className="action-row">
          <button type="button" className="btn-primary" onClick={() => void navigate(next)}>
            Tiếp tục
          </button>
          <button type="button" className="btn-ghost-solid" onClick={() => void onSignOut()}>
            Đăng xuất
          </button>
        </div>
      </Postcard>
    );

  return (
    <Postcard
      title={mode === "in" ? "Đăng nhập" : "Tạo tài khoản"}
      intro={
        mode === "in"
          ? "Mở lại lịch trình, nhóm và địa điểm bạn đã lưu"
          : "Để lập lịch trình cùng trợ lý, rủ nhóm đi chung và lưu địa điểm"
      }
    >
      <div className="tabs" role="group" aria-label="Chế độ">
        <button type="button" aria-pressed={mode === "in"} onClick={() => switchTo("in")}>
          Đăng nhập
        </button>
        <button type="button" aria-pressed={mode === "up"} onClick={() => switchTo("up")}>
          Đăng ký
        </button>
      </div>
      <form key={mode} onSubmit={onSubmit} className="form">
        {mode === "up" && (
          <label className="field">
            <span>Tên hiển thị</span>
            <input
              name="displayName"
              required
              maxLength={50}
              pattern=".*\S.*"
              title="Không được để trống"
              autoComplete="nickname"
              aria-invalid={isInvalid("displayName")}
            />
          </label>
        )}
        <label className="field">
          <span>Email</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            aria-invalid={isInvalid("email")}
          />
        </label>
        <div className="field">
          <span id={passwordId}>Mật khẩu{mode === "up" && " (8–128 ký tự)"}</span>
          <div className="password-row">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={mode === "up" ? 8 : undefined}
              maxLength={128}
              autoComplete={mode === "up" ? "new-password" : "current-password"}
              aria-labelledby={passwordId}
              aria-invalid={isInvalid("password")}
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? "Ẩn" : "Hiện"}
            </button>
          </div>
        </div>
        {error && (
          <p role="alert" className="status-error">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={busy}>
          {mode === "in" ? "Đăng nhập" : "Đăng ký"}
        </button>
      </form>
    </Postcard>
  );
}
