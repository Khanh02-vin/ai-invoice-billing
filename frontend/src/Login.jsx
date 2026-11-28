import { useState, useEffect, useRef } from "react";
import { api, setToken } from "./api";

const MODE_TITLE = {
  login: "Đăng nhập",
  register: "Đăng ký",
};

export default function Login({ onLogin, initialError = "" }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);

  const errorRef = useRef(null);
  const usernameRef = useRef(null);

  useEffect(() => {
    if (error && errorRef.current) errorRef.current.focus();
  }, [error]);

  const isLogin = mode === "login";
  const isRegister = mode === "register";

  function gotoMode(next) {
    setMode(next);
    setError("");
  }

  async function submit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const payload = { username, password };
      if (isRegister && email) payload.email = email;
      const res = await api("/auth/" + mode, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setToken(res.access_token);
      onLogin();
    } catch (err) {
      setError(err.message);
      usernameRef.current?.focus();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <form onSubmit={submit} noValidate>
          <h1>🍜 Quanh Ta</h1>
          <h2>{MODE_TITLE[mode]}</h2>

          {isRegister && (
            <div className="msg info" role="note">
              Tạo tài khoản mới. Dùng được ngay sau khi tạo — không cần xác minh email.
            </div>
          )}

          <div className="form-group">
            <label htmlFor="login-username" id="login-username-label">
              {isLogin ? "Tên đăng nhập hoặc email" : "Tên đăng nhập"}{" "}
              <span className="required" aria-hidden="true">*</span>
              <span className="sr-only">(bắt buộc)</span>
            </label>
            <input
              ref={usernameRef}
              id="login-username"
              type="text"
              placeholder={isLogin ? "Nhập tên đăng nhập hoặc email" : "Nhập tên đăng nhập"}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              aria-required="true"
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : "login-username-label"}
              autoComplete="username"
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password" id="login-password-label">
              Mật khẩu <span className="required" aria-hidden="true">*</span>
              <span className="sr-only">(bắt buộc, tối thiểu 6 ký tự)</span>
            </label>
            <input
              id="login-password"
              type="password"
              placeholder="Nhập mật khẩu"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              aria-required="true"
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : "login-password-label"}
              autoComplete={isLogin ? "current-password" : "new-password"}
            />
          </div>

          {isRegister && (
            <div className="form-group">
              <label htmlFor="login-email" id="login-email-label">
                Email <span className="sr-only">(không bắt buộc)</span>
              </label>
              <input
                id="login-email"
                type="email"
                placeholder="ban@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby="login-email-label"
                autoComplete="email"
              />
            </div>
          )}

          {error && (
            <div
              id="login-error"
              className="err"
              role="alert"
              aria-live="assertive"
              ref={errorRef}
              tabIndex={-1}
            >
              ⚠ {error}
            </div>
          )}

          <button type="submit" disabled={loading} aria-busy={loading}>
            {loading ? "Đang xử lý..." : isLogin ? "Đăng nhập" : "Tạo tài khoản"}
          </button>

          <p className="toggle">
            {isLogin ? (
              <button
                type="button"
                onClick={() => gotoMode("register")}
                className="link-button"
                aria-label="Chuyển sang chế độ đăng ký"
              >
                Đăng ký
              </button>
            ) : (
              <>
                Đã có tài khoản?{" "}
                <button
                  type="button"
                  onClick={() => gotoMode("login")}
                  className="link-button"
                  aria-label="Quay lại chế độ đăng nhập"
                >
                  Đăng nhập
                </button>
              </>
            )}
          </p>

          {isLogin && (
            <p className="toggle">
              <small>Quên mật khẩu? Liên hệ quản trị viên để đặt lại.</small>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
