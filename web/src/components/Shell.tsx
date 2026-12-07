import type { PropsWithChildren } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useWIBClock } from "../hooks/useWIBClock";
import { useAuth } from "../auth/AuthContext";
import "./shell.css";

export default function Shell({ children }: PropsWithChildren) {
  const { dateText, timeText } = useWIBClock();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const year = new Date().getFullYear();

  const navClass = ({ isActive }: { isActive: boolean }) =>
    "sb-item" + (isActive ? " active" : "");

  const handleLogout = async () => {
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } catch (err) {
      console.error("Logout failed:", err);
    } finally {
      signOut();
      localStorage.removeItem("ibc_access");
      localStorage.removeItem("ibc_username");
      navigate("/login", { replace: true });
    }
  };

  const roleLabel =
    user?.role === "administrator"
      ? "Admin"
      : user?.role === "operator"
      ? "Operator"
      : "All Users";

  return (
    <div className="shell-root">
      {/* HEADER */}
      <header className="shell-header">
        <div className="shell-container shell-header__inner">
          <div className="brand">
            <img src="/logo-btj.jpg" alt="btj" />
            <div className="brand-text"></div>
            <h1>IBC CENTER</h1>
          </div>

          <div className="header-right">
            <div className="header-datetime">
              <div className="date">{dateText}</div>
              <div className="time">{timeText}</div>
            </div>

            <div className="header-avatar" aria-hidden="true">
              <i className="bi bi-person" />
            </div>

            <div className="header-role">
              <div>{user?.fullName || user?.username || "User"}</div>
              <div className="role-chip">{roleLabel}</div>
            </div>
          </div>
        </div>
      </header>

      {/* BODY */}
      <div className="shell-container shell-body">
        <aside className="sidebar" role="navigation" aria-label="Main">
          <div className="sb-group">Menu</div>
          <NavLink to="/dashboard" className={navClass}>
            <i className="bi bi-speedometer2" />
            <span>Dashboard</span>
          </NavLink>

          <div className="sb-group">Monitor</div>
          <NavLink to="/monitor/ibc-usage" className={navClass}>
            <i className="bi bi-activity" />
            <span>IBC Usage</span>
          </NavLink>
          <NavLink to="/monitor/cleaning-ibc" className={navClass}>
            <i className="bi bi-water" />
            <span>Cleaning IBC</span>
          </NavLink>

          {/* Master Data */}
          <div className="sb-group">Master Data</div>
          <NavLink to="/master/products" className={navClass}>
            <i className="bi bi-box-seam" />
            <span>Katalog Produk</span>
          </NavLink>

          {/* Admin selalu ada, role dibatasi di halaman User */}
          <div className="sb-group">Admin</div>
          <NavLink to="/Admin" className={navClass}>
            <i className="bi bi-people" />
            <span>User</span>
          </NavLink>

          {user?.role === "administrator" && (
            <NavLink to="/Audit" className={navClass}>
              <i className="bi bi-journal-text" />
              <span>Audit Trail</span>
            </NavLink>
          )}

          <button className="logout" type="button" onClick={handleLogout}>
            <i className="bi bi-box-arrow-right" />
            <span>Logout</span>
          </button>
        </aside>

        <main className="shell-content">{children}</main>
      </div>

      {/* FOOTER */}
      <footer className="shell-footer">
        <div className="shell-container">
          <div className="shell-footer__text">
            © IBC Center - {year}, Developed By{" "}
            <span className="brand-btj">Bintang Toedjoe</span> 
          </div>
        </div>
      </footer>
    </div>
  );
}
