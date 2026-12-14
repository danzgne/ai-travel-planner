import { useId, useRef, useState, type SubmitEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { messageOf, problemSlug, sendJson, str } from "../api.ts";
import { safeNext, saveSession, signOut, useUser, type User } from "../auth.ts";
import { useBusy } from "../busy.ts";
import { useConfirm } from "../components/ConfirmDialog.tsx";
import { useToast } from "../components/Toast.tsx";

type FieldName = "displayName" | "email" | "password";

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
      <section className="narrow">
        <title>{`Đăng nhập · AI Travel Planner`}</title>
        <h1>Đăng nhập</h1>
        <div className="panel signed-in">
          <p>
            Bạn đang đăng nhập với tên <strong>{user.displayName}</strong>.
          </p>
          <div className="action-row">
            <button type="button" className="btn-primary" onClick={() => void navigate(next)}>
              Tiếp tục
            </button>
            <button type="button" className="btn-ghost-solid" onClick={() => void onSignOut()}>
              Đăng xuất
            </button>
          </div>
        </div>
      </section>
    );

  return (
    <section className="narrow">
      <title>{`${mode === "in" ? "Đăng nhập" : "Tạo tài khoản"} · AI Travel Planner`}</title>
      <h1>{mode === "in" ? "Đăng nhập" : "Tạo tài khoản"}</h1>
      <div className="tabs" role="group" aria-label="Chế độ">
        <button type="button" aria-pressed={mode === "in"} onClick={() => setMode("in")}>
          Đăng nhập
        </button>
        <button type="button" aria-pressed={mode === "up"} onClick={() => setMode("up")}>
          Đăng ký
        </button>
      </div>
      <form key={mode} onSubmit={onSubmit} className="form panel">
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
              className="btn-ghost-solid password-toggle"
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
            >
              Hiện mật khẩu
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
      <p className="muted small">
        <Link to="/">← Tìm địa điểm</Link>
      </p>
    </section>
  );
}
