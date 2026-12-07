import React, { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { IS_DEMO_MODE } from "../lib/demoMock";
import "./login.css";

function useClock() {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  return {
    date: new Intl.DateTimeFormat("id-ID", { dateStyle: "long" }).format(now),
    time: new Intl.DateTimeFormat("id-ID", { timeStyle: "medium" }).format(now),
  };
}

export default function LoginPage() {
  const { signIn } = useAuth();
  const { date, time } = useClock();

  const [username, setUsername] = useState(
    localStorage.getItem("ibc_username") ?? ""
  );
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");

    try {
      await signIn(username.trim(), password, true);
      window.location.href = "/";
    } catch {
      setErr("Username atau password salah");
    }
  }

  return (
    <div className="login-root">
      <div className="login-bg" />

      {/* HEADER */}
      <header className="login-header">
        <div className="header-inner stretch">
          {/* header class*/}
          <div className="header-left">
            <div className="brand-wrap">
              <img
                src="/logo-btj.jpg"
                alt="Bintang Toedjoe"
                className="brand lg"
              />
              <div className="app-title">
                <span className="app-name">IBC Center</span>
                <span className="app-subtitle">Intermediate Bulk Container Center</span>
              </div>
            </div>
          </div>

          {/* tanggal dan waktu */}
          <div className="header-right big">
            <div className="date">{date}</div>
            <div className="time">{time}</div>
          </div>
        </div>
      </header>

      {/* MAIN — card center */}
      <main className="login-main">
        <section className="login-card fade-in-up">
          <h1 className="title underline">SIGN IN TO YOUR ACCOUNT</h1>

          <form onSubmit={submit} className="form">
            {/* USERNAME */}
            <div className="row-field">
              <div className="left-icon" aria-hidden="true">
                <i className="bi bi-person" />
              </div>
              <input
                className="pill-input"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoFocus
              />
            </div>

            {/* PASSWORD + toggle */}
            <div className="row-field">
              <div className="left-icon" aria-hidden="true">
                <i className="bi bi-lock" />
              </div>
              <input
                className="pill-input has-after"
                type={showPwd ? "text" : "password"}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="toggle-eye"
                aria-label={showPwd ? "Sembunyikan password" : "Lihat password"}
                onClick={() => setShowPwd((v) => !v)}
                title={showPwd ? "Hide" : "Show"}
              >
                <i className={`bi ${showPwd ? "bi-eye-slash" : "bi-eye"}`} />
              </button>
            </div>

            {err && <div className="error">{err}</div>}

            {/* LOGIN DAN RESET */}
            <div className="buttons split">
              <button type="submit" className="btn primary">
                LOGIN
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  setUsername("");
                  setPassword("");
                }}
              >
                RESET
              </button>
            </div>

            {IS_DEMO_MODE && (
              <div
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#f1f5f9",
                  border: "1px solid #cbd5e1",
                  fontSize: 12,
                  color: "#334155",
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 6, color: "#1e3a8a" }}>
                  Akun Demo (klik untuk isi otomatis):
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {[
                    { label: "Admin", u: "admin", p: "admin123" },
                    { label: "Operator", u: "operator", p: "operator123" },
                    { label: "Viewer", u: "viewer", p: "viewer123" },
                  ].map((acc) => (
                    <button
                      key={acc.u}
                      type="button"
                      onClick={() => {
                        setUsername(acc.u);
                        setPassword(acc.p);
                        setErr("");
                      }}
                      style={{
                        flex: 1,
                        padding: "5px 8px",
                        borderRadius: 6,
                        border: "1px solid #94a3b8",
                        background: "#ffffff",
                        cursor: "pointer",
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#0f172a",
                      }}
                    >
                      {acc.label} ({acc.u})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </section>
      </main>
    </div>
  );
}
