import { useEffect, useMemo, useState } from "react";
import Shell from "../components/Shell";
import "./audit.css";
import api from "../lib/http";

type AuditListItem = {
  id: number;
  occurred_at: string;
  module: string;
  action: string;
  entity_key?: string | null;
  actor_username?: string | null;
  source: string;
  ip_address?: string | null;
};

type AuditDetail = {
  id: number;
  occurred_at: string;
  actor_user_id?: string | null;
  actor_username?: string | null;
  module: string;
  entity_key?: string | null;
  action: string;
  source: string;
  before_value?: any;
  after_value?: any;
  reason?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
};

type ListResp = {
  items: AuditListItem[];
  nextCursor: number | null;
  limit: number;
};

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function fmtTime(iso: string) {
  try {
    const d = new Date(iso);
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(
      d.getHours()
    )}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  } catch {
    return iso;
  }
}

function badgeForModule(m: string) {
  const mm = (m || "").toUpperCase();
  if (mm === "AUTH") return "badge badge-blue";
  if (mm.includes("USER")) return "badge badge-purple";
  if (mm.includes("IBC")) return "badge badge-green";
  if (mm.includes("CLEAN")) return "badge badge-green";
  return "badge badge-gray";
}

function badgeForAction(a: string) {
  const aa = (a || "").toUpperCase();
  if (aa.includes("LOGIN")) return "badge badge-blue";
  if (aa.includes("CREATE") || aa.includes("ADD")) return "badge badge-purple";
  if (aa.includes("UPDATE") || aa.includes("EDIT") || aa.includes("PATCH")) return "badge badge-orange";
  if (aa.includes("DELETE") || aa.includes("REMOVE")) return "badge badge-orange";
  if (aa.includes("OK") || aa.includes("SUCCESS")) return "badge badge-green";
  return "badge badge-gray";
}

export default function Audit() {
  const [pages, setPages] = useState<AuditListItem[][]>([]);
  const [nextCursors, setNextCursors] = useState<(number | null)[]>([]);
  const [pageIndex, setPageIndex] = useState(0);

  const [loading, setLoading] = useState(false);

  const [module, setModule] = useState("");
  const [action, setAction] = useState("");
  const [actor, setActor] = useState("");
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<AuditDetail | null>(null);

  const limit = 10;

  const moduleOptions = useMemo(
    () => ["", "AUTH", "USER", "IBC_USAGE", "CLEANING"],
    []
  );

  const actionOptions = useMemo(
    () => [
      "",
      "LOGIN_SUCCESS",
      "LOGIN_FAILED",
      "DISABLE_USER",
      "ENABLE_USER",
      "ACTION_SET",
      "CREATE_USER",
      "RECORD_SWAB",
      "RECORD_UNAVAILABLE",
      "UPDATE_SWAB_HISTORY",
      "DELETE_SWAB_HISTORY",
      "UPDATE_UNAVAIL_HISTORY",
      "DELETE_UNAVAIL_HISTORY",
    ],
    []
  );

  const currentItems = pages[pageIndex] ?? [];
  const currentNextCursor = nextCursors[pageIndex] ?? null;

  async function fetchPage(beforeId?: number) {
    const res = await api.get<ListResp>("/admin/audit-trail", {
      params: {
        limit,
        before_id: beforeId || undefined,
        module: module || undefined,
        action: action || undefined,
        actor: actor || undefined,
        q: q || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      },
    });
    return res.data;
  }

  async function loadFirst() {
    setLoading(true);
    try {
      const data = await fetchPage(undefined);
      setPages([data.items || []]);
      setNextCursors([data.nextCursor ?? null]);
      setPageIndex(0);
    } finally {
      setLoading(false);
    }
  }

  async function goToPage(i: number) {
    if (i < 0) return;
    if (i < pages.length) {
      setPageIndex(i);
      return;
    }
  }

  async function nextPage() {
    // if already loaded, just move
    if (pageIndex < pages.length - 1) {
      setPageIndex(pageIndex + 1);
      return;
    }

    // else fetch next using current cursor
    if (!currentNextCursor) return;

    setLoading(true);
    try {
      const data = await fetchPage(currentNextCursor);
      setPages((prev) => [...prev, data.items || []]);
      setNextCursors((prev) => [...prev, data.nextCursor ?? null]);
      setPageIndex((p) => p + 1);
    } finally {
      setLoading(false);
    }
  }

  function prevPage() {
    if (pageIndex > 0) setPageIndex(pageIndex - 1);
  }

  async function openDetail(id: number) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await api.get<{ item: AuditDetail }>(`/admin/audit-trail/${id}`);
      setDetail(res.data.item);
    } finally {
      setDetailLoading(false);
    }
  }

  function resetFilters() {
    setModule("");
    setAction("");
    setActor("");
    setQ("");
    setDateFrom("");
    setDateTo("");
    setTimeout(loadFirst, 0);
  }

  async function exportCsv() {
    try {
      const res = await api.get("/admin/audit-trail/export", {
        params: {
          module: module || undefined,
          action: action || undefined,
          actor: actor || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        },
        responseType: "blob"
      });

      const blob = new Blob([res.data as BlobPart], {type: "text/csv;charset=utf-8"});
      const url = URL.createObjectURL(blob)

      const a = document.createElement("a");
      a.href = url;
      a.download = `audit_trail_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Export CSV failed:", err);
    }
  }

  useEffect(() => {
    loadFirst();
  }, []);

  return (
    <Shell>
      <div className="audit-page">
        <div className="audit-head">
          <div>
            <h2 className="audit-title">Audit Trail</h2>
            <div className="audit-sub">Only Administrator/IT can access this page.</div>
          </div>
          {loading && <div className="audit-sub">Loading...</div>}
        </div>

        <div className="audit-card">
          {/* Filters */}
          <div className="audit-filters">
            <div className="audit-field">
              <label>Module</label>
              <select value={module} onChange={(e) => setModule(e.target.value)}>
                {moduleOptions.map((m) => (
                  <option key={m || "ALL"} value={m}>
                    {m === "" ? "All" : m}
                  </option>
                ))}
              </select>
            </div>

            <div className="audit-field">
              <label>Action</label>
              <select value={action} onChange={(e) => setAction(e.target.value)}>
                {actionOptions.map((a) => (
                  <option key={a || "ALL"} value={a}>
                    {a === "" ? "All" : a}
                  </option>
                ))}
              </select>
            </div>

            <div className="audit-field">
              <label>Actor</label>
              <input
              type="text"
                placeholder="username"
                value={actor}
                onChange={(e) => setActor(e.target.value)}
              />
            </div>

            <div className="audit-field">
              <label>Search (q)</label>
              <input type="text" placeholder="search..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>

            <div className="audit-field">
              <label>Date From</label>
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </div>

            <div className="audit-field">
              <label>Date To</label>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          </div>

          <div className="audit-actions">
            <button className="btn btn-primary" onClick={loadFirst} disabled={loading}>
              Search
            </button>
            <button className="btn btn-ghost" onClick={resetFilters} disabled={loading}>
              Reset
            </button>
            <button className="btn btn-success" onClick={exportCsv} disabled={!pages.flat().length}>
              Export CSV
            </button>
          </div>

          {/* Table */}
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th style={{ width: 180 }}>Time</th>
                  <th style={{ width: 140 }}>Module</th>
                  <th style={{ width: 190 }}>Action</th>
                  <th style={{ width: 140 }}>Actor</th>
                  <th style={{ width: 120 }}>Source</th>
                  <th style={{ width: 160 }}>IP</th>
                  <th style={{ width: 120 }} />
                </tr>
              </thead>
              <tbody>
                {currentItems.map((it) => (
                  <tr key={it.id}>
                    <td>{fmtTime(it.occurred_at)}</td>
                    <td>
                      <span className={badgeForModule(it.module)}>{it.module}</span>
                    </td>
                    <td>
                      <span className={badgeForAction(it.action)}>{it.action}</span>
                    </td>
                    <td>{it.actor_username ?? <span className="audit-muted">-</span>}</td>
                    <td>{it.source}</td>
                    <td>{it.ip_address ?? <span className="audit-muted">-</span>}</td>
                    <td>
                      <button className="btn btn-ghost" onClick={() => openDetail(it.id)}>
                        Details
                      </button>
                    </td>
                  </tr>
                ))}

                {currentItems.length === 0 && !loading && (
                  <tr>
                    <td colSpan={8} className="audit-muted" style={{ padding: 14 }}>
                      No data
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination (model seperti gambar kanan) */}
          <div className="audit-pagination">
            <button
              className="pg-btn pg-prev"
              onClick={prevPage}
              disabled={loading || pageIndex === 0}
            >
              ‹ Prev
            </button>

            <div className="pg-pages">
              {pages.map((_, i) => (
                <button
                  key={i}
                  className={"pg-num" + (i === pageIndex ? " active" : "")}
                  onClick={() => goToPage(i)}
                  disabled={loading}
                >
                  {i + 1}
                </button>
              ))}
            </div>

            <button
              className="pg-btn pg-next"
              onClick={nextPage}
              disabled={loading || (pageIndex === pages.length - 1 && !currentNextCursor)}
            >
              Next ›
            </button>
          </div>
        </div>

        {/* Modal */}
        {detailOpen && (
          <div className="audit-modal-overlay" onClick={() => setDetailOpen(false)}>
            <div className="audit-modal" onClick={(e) => e.stopPropagation()}>
              <div className="audit-modal__header">
                <div className="audit-modal__title">Audit Detail</div>
                <button className="audit-modal__close" onClick={() => setDetailOpen(false)}>
                  Close
                </button>
              </div>

              <div className="audit-modal__body">
                {detailLoading && <div className="audit-sub">Loading...</div>}

                {!detailLoading && detail && (
                  <>
                    <div className="audit-detail-grid">
                      <Field k="ID" v={detail.id} />
                      <Field k="Time" v={fmtTime(detail.occurred_at)} />

                      <Field k="Module" v={<span className="audit-chip">{detail.module}</span>} />
                      <Field k="Action" v={<span className="audit-chip">{detail.action}</span>} />

                      <Field k="Actor" v={detail.actor_username ?? "-"} />

                      <Field k="Source" v={detail.source} />
                      <Field k="IP" v={detail.ip_address ?? "-"} />

                      <Field k="User Agent" v={detail.user_agent ?? "-"} full />
                      <Field k="Reason" v={detail.reason ?? "-"} full />
                    </div>

                    <div className="audit-json-wrap">
                      <div className="audit-json">
                        <div className="audit-json__head">Before</div>
                        <div className="audit-json__body">
                          {JSON.stringify(detail.before_value ?? {}, null, 2)}
                        </div>
                      </div>
                      <div className="audit-json">
                        <div className="audit-json__head">After</div>
                        <div className="audit-json__body">
                          {JSON.stringify(detail.after_value ?? {}, null, 2)}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {!detailLoading && !detail && <div className="audit-sub">No detail.</div>}
              </div>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}

function Field({ k, v, full }: { k: string; v: any; full?: boolean }) {
  return (
    <div className={"audit-fieldrow" + (full ? " full" : "")}>
      <div className="audit-label">{k}</div>
      <div className="audit-value">{v}</div>
    </div>
  );
}
