import { useEffect, useState } from "react";
import Login from "./Login";
import Discover from "./Discover";
import { api, clearToken, getToken } from "./api";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      api("/auth/me")
        .then((value) => { if (active) setUser(value); })
        .catch(() => { if (active) setUser(null); })
        .finally(() => { if (active) setLoading(false); });
    })();
    return () => { active = false; };
  }, []);

  // Token hết hạn → quay về màn đăng nhập
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener("auth-expired", onExpired);
    return () => window.removeEventListener("auth-expired", onExpired);
  }, []);

  if (loading) return <div className="loading">Đang tải...</div>;
  if (!user) {
    return (
      <Login
        onLogin={() => api("/auth/me").then(setUser).catch(() => setUser(null))}
      />
    );
  }
  return (
    <Discover
      user={user}
      onLogout={() => {
        clearToken();
        setUser(null);
      }}
    />
  );
}
