import { useState, type SubmitEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { messageOf, sendJson, str } from "../api.ts";
import { useBusy } from "../busy.ts";
import { safeNext, saveSession, type User } from "../auth.ts";

export function SignIn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState("");
  const { busy, guard } = useBusy();

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, string> = { email: str(f, "email"), password: str(f, "password") };
    if (mode === "up") {
      body.displayName = str(f, "displayName").trim();
      if (!body.displayName) return setError("Tên hiển thị không được để trống.");
    }
    setError("");
    void guard(async () => {
      try {
        const r = await sendJson<{ token: string; user: User }>(
          mode === "up" ? "/auth/sign-up" : "/auth/sign-in",
          "POST",
          body,
        );
        saveSession(r.token, r.user);
        void navigate(safeNext(params.get("next")), { replace: true });
      } catch (err) {
        setError(messageOf(err));
      }
    });
  }

  return (
    <section className="narrow">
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
            />
          </label>
        )}
        <label className="field">
          <span>Email</span>
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label className="field">
          <span>Mật khẩu{mode === "up" && " (8–128 ký tự)"}</span>
          <input
            name="password"
            type="password"
            required
            minLength={mode === "up" ? 8 : undefined}
            maxLength={128}
            autoComplete={mode === "up" ? "new-password" : "current-password"}
          />
        </label>
        {error && (
          <p role="alert" className="status-error">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary" disabled={busy}>
          {mode === "in" ? "Đăng nhập" : "Đăng ký"}
        </button>
      </form>
    </section>
  );
}
