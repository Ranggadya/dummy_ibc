// src/pages/User.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import Shell from "../components/Shell";
import "./ibc-usage.css";
import adminApi from "../lib/adminApi";

type UserRow = {
  id: string;
  username: string;
  full_name: string;
  email?: string | null;
  user_group: string; 
  area: string; 
  role: string; 
  last_login?: string | null;
  is_active: boolean;
};

type NewUser = {
  username: string;
  password: string;
  full_name: string;
  email: string;
  user_group: string;
  area: string;
};

type ListUserResponse = {
  items: UserRow[];
};

const DEPARTMENTS = [
  "Production",
  "IT",
  "Engineering",
  "Warehouse",
  "Quality Assurance",
  "Quality Control",
  "Quality System",
  "Manufactur Development",
  "Technical Support",
  "Analysis Development",
  "Packaging Development",
  "PPIC",
  "General Affair",
  "Human Resource",
  "Purchasing",
];

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}


function buildPageModel(page: number, pageCount: number) {
  const cur = clamp(page, 1, pageCount);
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }

  const left = Math.max(2, cur - 1);
  const right = Math.min(pageCount - 1, cur + 1);

  const items: Array<number | "..."> = [1];

  if (left > 2) items.push("...");

  for (let p = left; p <= right; p++) items.push(p);

  if (right < pageCount - 1) items.push("...");

  items.push(pageCount);
  return items;
}

export default function UserPage() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(false);

  const [fUsername, setFUsername] = useState("");
  const [fFullname, setFFullname] = useState("");
  const [fGroup, setFGroup] = useState("");
  const [fEmail, setFEmail] = useState("");
  const [fLogin, setFLogin] = useState("");
  const [fStatus, setFStatus] = useState<"" | "active" | "inactive">("");

  const [form, setForm] = useState<NewUser>({
    username: "",
    password: "",
    full_name: "",
    email: "",
    user_group: "",
    area: "",
  });
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const usernameRef = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      setLoading(true);
      const r = await adminApi.get<ListUserResponse>("/admin/users");
      const j = r.data;
      setRows(j.items ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (fUsername && !r.username.toLowerCase().includes(fUsername.toLowerCase()))
        return false;

      if (fFullname && !r.full_name.toLowerCase().includes(fFullname.toLowerCase()))
        return false;

      if (fGroup && r.user_group !== fGroup) return false;

      if (fEmail && !(r.email ?? "").toLowerCase().includes(fEmail.toLowerCase()))
        return false;

      if (fLogin && !(r.last_login ?? "").toLowerCase().includes(fLogin.toLowerCase()))
        return false;

      if (fStatus === "active" && !r.is_active) return false;
      if (fStatus === "inactive" && r.is_active) return false;

      return true;
    });
  }, [rows, fUsername, fFullname, fGroup, fEmail, fLogin, fStatus]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrMsg(null);
    setOkMsg(null);

    if (!form.username.trim()) return setErrMsg("Username wajib diisi.");
    if (form.password.length < 8) return setErrMsg("Password minimal 8 karakter.");
    if (!form.user_group) return setErrMsg("User group (departemen) wajib dipilih.");
    if (!form.area.trim()) return setErrMsg("Area kerja wajib diisi.");

    try {
      setSubmitting(true);

      const payload = {
        username: form.username,
        password: form.password,
        full_name: form.full_name,
        email: form.email,
        user_group: form.user_group,
        group_name: form.user_group,
        area: form.area,
      };

      const r = await adminApi.post("/admin/users", payload);
      if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);

      setOkMsg("User berhasil dibuat.");
      setForm({
        username: "",
        password: "",
        full_name: "",
        email: "",
        user_group: "",
        area: "",
      });
      usernameRef.current?.focus();
      await load();
    } catch (err: any) {
      const resp = err?.response?.data;
      if (resp && typeof resp === "object" && typeof resp.error === "string") {
        setErrMsg(resp.error);
      } else {
        setErrMsg(err?.message || "Gagal menyimpan user.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function onReset() {
    setForm({
      username: "",
      password: "",
      full_name: "",
      email: "",
      user_group: "",
      area: "",
    });
    setErrMsg(null);
    setOkMsg(null);
    usernameRef.current?.focus();
  }

  async function toggleActive(u: UserRow) {
    const next = !u.is_active;
    setRows((prev) => prev.map((x) => (x.id === u.id ? { ...x, is_active: next } : x)));

    try {
      const r = await adminApi.patch(`/admin/users/${u.id}/status`, { is_active: next });
      if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
    } catch (err: any) {
      setRows((prev) => prev.map((x) => (x.id === u.id ? { ...x, is_active: !next } : x)));

      const resp = err?.response?.data;
      if (resp && typeof resp === "object" && typeof resp.error === "string") {
        alert(`Gagal update status: ${resp.error}`);
      } else {
        alert("Gagal update status");
      }
    }
  }

  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    setPage(1);
  }, [fUsername, fFullname, fGroup, fEmail, fLogin, fStatus]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = clamp(page, 1, pageCount);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [pageCount]);

  const pageData = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage]
  );

  const pageModel = useMemo(
    () => buildPageModel(safePage, pageCount),
    [safePage, pageCount]
  );

  return (
    <Shell>
      <h2 className="page-title">USER</h2>

      <div className="card shadow mb16">
        <div className="card-title">Add User</div>

        <form className="user-grid" onSubmit={onSubmit}>
          <div className="fg">
            <label className="lbl">Username</label>
            <div className="input-wrap icon-left">
              <span className="ic">
                <i className="bi bi-person-fill" />
              </span>
              <input
                ref={usernameRef}
                value={form.username}
                onChange={(e) => setForm((s) => ({ ...s, username: e.target.value }))}
                placeholder="username"
              />
            </div>
          </div>

          <div className="fg">
            <label className="lbl">Full Name</label>
            <div className="input-wrap icon-left">
              <span className="ic">
                <i className="bi bi-person-lines-fill" />
              </span>
              <input
                value={form.full_name}
                onChange={(e) => setForm((s) => ({ ...s, full_name: e.target.value }))}
                placeholder="Nama lengkap"
              />
            </div>
          </div>

          <div className="fg">
            <label className="lbl">Password</label>
            <div className="input-wrap icon-left icon-right">
              <span className="ic">
                <i className="bi bi-lock-fill" />
              </span>
              <input
                type={showPwd ? "text" : "password"}
                value={form.password}
                onChange={(e) => setForm((s) => ({ ...s, password: e.target.value }))}
                placeholder="••••••••"
              />
              <button
                type="button"
                className="trailing"
                onClick={() => setShowPwd((s) => !s)}
                title={showPwd ? "Hide" : "Show"}
                aria-label={showPwd ? "Sembunyikan password" : "Lihat password"}
              >
                <i className={`bi ${showPwd ? "bi-eye-slash" : "bi-eye"}`} />
              </button>
            </div>
          </div>

          <div className="fg">
            <label className="lbl">Email</label>
            <div className="input-wrap icon-left">
              <span className="ic">
                <i className="bi bi-envelope-fill" />
              </span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))}
                placeholder="email@contoh.com"
              />
            </div>
          </div>

          <div className="fg">
            <label className="lbl">User Group (Department)</label>
            <div className="input-wrap icon-left">
              <span className="ic">
                <i className="bi bi-people-fill" />
              </span>
              <select
                value={form.user_group}
                onChange={(e) => setForm((s) => ({ ...s, user_group: e.target.value }))}
              >
                <option value="">- pilih departemen -</option>
                {DEPARTMENTS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="fg">
            <label className="lbl">Area Kerja</label>
            <div className="input-wrap icon-left">
              <span className="ic">
                <i className="bi bi-geo-alt-fill" />
              </span>
              <input
                value={form.area}
                onChange={(e) => setForm((s) => ({ ...s, area: e.target.value }))}
                placeholder="Compounding / Weighing / dll"
              />
            </div>
          </div>

          <div className="fg buttons-inline">
            <button type="button" className="btn danger std" onClick={onReset}>
              Reset
            </button>
            <button type="submit" className="btn primary std" disabled={submitting}>
              {submitting ? "Saving..." : "Submit"}
            </button>
          </div>

          <div className="fg messages">
            {errMsg && <div className="form-msg error">{errMsg}</div>}
            {okMsg && <div className="form-msg ok">{okMsg}</div>}
          </div>
        </form>
      </div>

      <div className="card shadow">
        <div className="card-title">Table User</div>

        <div className="table-wrap">
          <table className="usage-table">
            <thead>
              <tr>
                <th style={{ width: 60 }}>No</th>
                <th>Username</th>
                <th>Fullname</th>
                <th>Department</th>
                <th>Email</th>
                <th>Last Login</th>
                <th>Status</th>
                <th style={{ width: 80 }}></th>
              </tr>
              <tr className="filters-row">
                <th></th>
                <th>
                  <input
                    value={fUsername}
                    onChange={(e) => setFUsername(e.target.value)}
                    placeholder="search..."
                  />
                </th>
                <th>
                  <input
                    value={fFullname}
                    onChange={(e) => setFFullname(e.target.value)}
                    placeholder="search..."
                  />
                </th>
                <th>
                  <select value={fGroup} onChange={(e) => setFGroup(e.target.value)}>
                    <option value="">All</option>
                    {DEPARTMENTS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </th>
                <th>
                  <input
                    value={fEmail}
                    onChange={(e) => setFEmail(e.target.value)}
                    placeholder="search..."
                  />
                </th>
                <th>
                  <input
                    value={fLogin}
                    onChange={(e) => setFLogin(e.target.value)}
                    placeholder="search..."
                  />
                </th>
                <th>
                  <select
                    value={fStatus}
                    onChange={(e) => setFStatus(e.target.value as "" | "active" | "inactive")}
                  >
                    <option value="">All</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              {loading && (
                <tr>
                  <td colSpan={8} style={{ textAlign: "center" }}>
                    Loading…
                  </td>
                </tr>
              )}
              {!loading && pageData.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty">
                    No data
                  </td>
                </tr>
              )}
              {!loading &&
                pageData.map((r, i) => (
                  <tr key={r.id}>
                    <td>{(safePage - 1) * pageSize + i + 1}</td>
                    <td>{r.username}</td>
                    <td>{r.full_name}</td>
                    <td>{r.user_group}</td>
                    <td>{r.email || "-"}</td>
                    <td>{r.last_login ? new Date(r.last_login).toLocaleString("id-ID") : "-"}</td>
                    <td>
                      {r.is_active ? (
                        <span className="chip green">Active</span>
                      ) : (
                        <span className="chip gray">Inactive</span>
                      )}
                    </td>
                    <td>
                      <button
                        className={`btn tiny ${r.is_active ? "action-disable" : "action-enable"}`}
                        onClick={() => toggleActive(r)}
                      >
                        {r.is_active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {/* Pagination with ellipsis */}
        <div className="pagination">
          <button
            className="page-btn nav"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            ‹ Prev
          </button>

          <div className="page-numbers">
            {pageModel.map((it, idx) =>
              it === "..." ? (
                <span key={`dots-${idx}`} className="page-dots">
                  …
                </span>
              ) : (
                <button
                  key={it}
                  className={`page-btn number ${it === safePage ? "active" : ""}`}
                  onClick={() => setPage(it)}
                >
                  {it}
                </button>
              )
            )}
          </div>

          <button
            className="page-btn nav"
            disabled={safePage >= pageCount}
            onClick={() => setPage((p) => p + 1)}
          >
            Next ›
          </button>
        </div>
      </div>
    </Shell>
  );
}
