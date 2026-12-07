import { useEffect, useMemo, useState } from "react";
import Shell from "../components/Shell";
import "./ibc-usage.css";
import api from "../lib/http";
import { CAMPAIGN_CODES, MINOR_CAMPAIGN_CODES } from "../lib/constants";

const API_BASE =
  (api.defaults?.baseURL as string | undefined) ??
  ((import.meta.env.VITE_API_URL as string | undefined) ??
    "http://localhost:8000/api/v1");

type Row = {
  ibc_no: string;
  item_code?: string | null;
  prev_item_code?: string | null;
  weight_kg?: number | null;
  cleaned: string;
  status: string;

  clean_end_at?: string | null;
  clean_hold_secs?: number | null;
  within_14_days?: boolean;

  updated_at?: string;
};

const ITEM_COLORS: Record<string, string> = {
  PEBJ3: "#ffed00",
  PBSJ1: "#62bcc8",
  PEGA2: "#cb6ce6",
  PEMA2: "#87cb28",
  PEOM1: "#ff9900",
  PEGM1: "#ff08c9",
  PENT1: "#ffff93",
  PEBK1: "#ff5400",

  XEBJ3: "#ffed00",
  XBSJ1: "#62bcc8",
  XEGA2: "#cb6ce6",
  XEMA2: "#87cb28",
  XENT1: "#ffff93",
  XEOM1: "#ff9900",
  XEGM1: "#ff08c9",
  XEBK1: "#ff5400",

  "2AS006000J": "#dadee0",
  "2AC006000J": "#dadee0",
  "2AS012000": "#dadee0",
};

type CleanHoldBadgeProps = {
  secs: number | null;
  within14?: boolean;
  cleaned?: string | null;
  weight?: number | null;
  status?: string | null;
  itemCode?: string | null;
};

const MAX_REASONABLE_SECS = 5 * 365 * 24 * 3600;
const FOURTEEN_DAYS_SECS = 14 * 24 * 3600;

const pad2 = (n: number) => String(n).padStart(2, "0");

function fmtDHMS(total?: number | null) {
  if (total == null || total <= 0) return "00D:00H:00M:00S";
  let s = Math.floor(total);

  const d = Math.floor(s / 86400);
  s %= 86400;
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  s %= 60;

  return `${d}D:${pad2(h)}H:${pad2(m)}M:${pad2(s)}S`;
}

function ItemChip({ code }: { code?: string | null }) {
  if (!code) return <span>-</span>;
  const bg = ITEM_COLORS[code.toUpperCase()] ?? "#ffd54f";
  return (
    <span className="chip item" style={{ background: bg }}>
      {code}
    </span>
  );
}

const isMinorNonExcept = (code?: string | null): boolean =>
  !!code && /^X/i.test(code) && !MINOR_CAMPAIGN_CODES.has(code.trim().toUpperCase());

const isBulkNonCampaign = (code?: string | null): boolean =>
  !!code && /^P/i.test(code) && !CAMPAIGN_CODES.has(code.trim().toUpperCase());

function needsWash(r: Row): boolean {
  const w = Number(r.weight_kg ?? 0);
  if (w > 0) return false;

  const cleanedDirty = r.cleaned?.trim().toLowerCase() === "dirty";
  if (cleanedDirty) return true;

  if (isMinorNonExcept(r.item_code)) return true;
  if (isBulkNonCampaign(r.item_code)) return true;

  return false;
}

function CleanHoldBadge({
  secs,
  within14,
  cleaned,
  weight,
  status,
  itemCode,
}: CleanHoldBadgeProps) {
  const isClean = cleaned?.trim().toLowerCase() === "clean";
  const isIdle = Number(weight ?? 0) <= 0.5;
  const isEmpty = (status ?? "").trim().toLowerCase() === "empty"
  const noItem = !itemCode || itemCode.trim() === "" || itemCode.trim() === "-"

  if (!isClean || !isIdle || !isEmpty || !noItem || secs == null || secs <= 0 || secs > MAX_REASONABLE_SECS) {
    return <span className="chip gray">-</span>;
  }

  const isRed =
    within14 === undefined ? secs > FOURTEEN_DAYS_SECS : within14 === false;

  return (
    <span className={`chip ${isRed ? "danger" : "green"}`}>{fmtDHMS(secs)}</span>
  );
}

function NotifChip({ wash }: { wash: boolean }) {
  return (
    <span className={`chip ${wash ? "danger" : "yellow"}`}>
      {wash ? "Wash" : "Wait"}
    </span>
  );
}

type NotifVal = "" | "Wash" | "Wait";

function NotifTrigger({ v }: { v: NotifVal }) {
  return (
    <div className="notif-trigger-content">
      {v === "" ? (
        <span className="muted">All</span>
      ) : (
        <span className={`chip ${v === "Wash" ? "danger" : "yellow"}`}>{v}</span>
      )}
      <span className="caret">▾</span>
    </div>
  );
}

function NotifDropdown({
  value,
  onChange,
}: {
  value: NotifVal;
  onChange: (v: NotifVal) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="dd dd-input" tabIndex={0} onBlur={() => setOpen(false)}>
      <button
        className="dd-input-btn"
        onClick={() => setOpen((o) => !o)}
        type="button"
      >
        <NotifTrigger v={value} />
      </button>
      {open && (
        <div className="dd-menu">
          <div
            className="dd-item"
            onMouseDown={() => {
              onChange("");
              setOpen(false);
            }}
          >
            All
          </div>
          <div
            className="dd-item"
            onMouseDown={() => {
              onChange("Wash");
              setOpen(false);
            }}
          >
            <span className="chip danger">Wash</span>
          </div>
          <div
            className="dd-item"
            onMouseDown={() => {
              onChange("Wait");
              setOpen(false);
            }}
          >
            <span className="chip yellow">Wait</span>
          </div>
        </div>
      )}
    </div>
  );
}

function compareIbcNo(a: string, b: string) {
  const ax = (a ?? "").toUpperCase().match(/\d+|\D+/g) ?? [];
  const bx = (b ?? "").toUpperCase().match(/\d+|\D+/g) ?? [];

  const n = Math.max(ax.length, bx.length);
  for (let i = 0; i < n; i++) {
    const as = ax[i] ?? "";
    const bs = bx[i] ?? "";

    const an = /^\d+$/.test(as);
    const bn = /^\d+$/.test(bs);

    if (an && bn) {
      const av = parseInt(as, 10);
      const bv = parseInt(bs, 10);
      if (av !== bv) return av - bv;
    } else {
      if (as !== bs) return as.localeCompare(bs);
    }
  }
  return 0;
}


export default function CleaningIBC() {
  const [rows, setRows] = useState<Row[]>([]);
  const [qIbc, setQIbc] = useState("");
  const [qItem, setQItem] = useState("");
  const [notif, setNotif] = useState<NotifVal>("");

  const [fetchedAt, setFetchedAt] = useState<number>(Date.now());
  const [, setTick] = useState(0);

  async function load() {
    try {
      const r = await api.get("/ibc/cleaning");
      const data = r.data as any;
      setRows(data.items ?? []);
      setFetchedAt(Date.now());
    } catch (err) {
      console.error("failed to load cleaning:", err);
      setRows([]);
      setFetchedAt(Date.now());
    }
  }

  // initial load
  useEffect(() => {
    load();
  }, []);

  // SSE refresh (only when server pushes events)
  useEffect(() => {
    const base = API_BASE.replace(/\/+$/, "");
    const es = new EventSource(`${base}/stream/ibc`, {
      withCredentials: true,
    } as any);
    es.onmessage = () => load();
    es.onerror = () => { };
    return () => es.close();
  }, []);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  function liveSecs(base?: number | null) {
    if (base == null) return null;
    const elapsed = Math.floor((Date.now() - fetchedAt) / 1000);
    return base + Math.max(0, elapsed);
  }

  const filtered = useMemo(
    () =>
      rows
        .filter(
          (r) => !qIbc || r.ibc_no.toLowerCase().includes(qIbc.toLowerCase())
        )
        .filter((r) =>
          !qItem
            ? true
            : (r.item_code ?? "").toLowerCase().includes(qItem.toLowerCase()) ||
              (r.prev_item_code ?? "").toLowerCase().includes(qItem.toLowerCase())
        )
        .filter((r) => {
          if (!notif) return true;
          const need = needsWash(r);
          return notif === "Wash" ? need : !need;
        })
        .slice()
        .sort((a, b) => compareIbcNo(a.ibc_no, b.ibc_no)),
    [rows, qIbc, qItem, notif]
  );

  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    setPage(1);
  }, [qIbc, qItem, notif]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageData = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page]
  );

  function getPageItems(cur: number, total: number): (number | "…")[] {
    const items: (number | "…")[] = [];
    if (total <= 7) {
      for (let i = 1; i <= total; i++) items.push(i);
      return items;
    }

    const pushRange = (a: number, b: number) => {
      for (let i = a; i <= b; i++) items.push(i);
    };

    const left = Math.max(2, cur - 1);
    const right = Math.min(total - 1, cur + 1);

    items.push(1);

    if (left > 2) items.push("…");
    pushRange(left, right);
    if (right < total - 1) items.push("…");

    items.push(total);

    return items.filter((v, i, arr) => i === 0 || v !== arr[i - 1]);
  }

  const pageItems = useMemo(
    () => getPageItems(page, pageCount),
    [page, pageCount]
  );

  return (
    <Shell>
      <h2 className="page-title">CLEANING IBC</h2>

      <div className="toolbar toolbar--cleaning">
        <div className="filters">
          <input
            className="w-ibc"
            placeholder="Search by IBC Tank"
            value={qIbc}
            onChange={(e) => setQIbc(e.target.value)}
          />
          <input
            className="w-item"
            placeholder="Search by Item Code"
            value={qItem}
            onChange={(e) => setQItem(e.target.value)}
          />
          <button className="btn-search" onClick={() => setPage(1)}>
            Search
          </button>
        </div>

        <div className="filters-right">
          <NotifDropdown value={notif} onChange={setNotif} />
        </div>
      </div>

      <div className="table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th>IBC Tank</th>
              <th>Prev Item Code</th>
              <th>Item Code</th>
              <th>Weight</th>
              <th>Clean Hold Time</th>
              <th>Cleaned</th>
              <th>Status</th>
              <th>Notification</th>
            </tr>
          </thead>
          <tbody>
            {pageData.map((r) => {
              const isClean = r.cleaned?.trim().toLowerCase() === "clean";
              const isIdle = Number(r.weight_kg ?? 0) <= 0.05;
              const isEmpty = r.status?.trim().toLowerCase() === "empty";
              const noItem = !r.item_code || r.item_code.trim() === "" || r.item_code.trim() === "-";

              const chSecs =
                isClean && isIdle && isEmpty && noItem ? liveSecs(r.clean_hold_secs ?? null) : null;

              const need = needsWash(r);
              const cleanedLower = r.cleaned?.toLowerCase();

              return (
                <tr key={r.ibc_no}>
                  <td>{r.ibc_no}</td>
                  <td>
                    <ItemChip code={r.prev_item_code ?? undefined} />
                  </td>
                  <td>
                    <ItemChip code={r.item_code ?? undefined} />
                  </td>
                  <td>{(r.weight_kg ?? 0).toFixed(2)}</td>
                  <td>
                    <CleanHoldBadge
                      secs={chSecs}
                      within14={r.within_14_days}
                      cleaned={r.cleaned}
                      weight={r.weight_kg}
                      status={r.status}
                      itemCode={r.item_code}
                    />
                  </td>
                  <td>
                    <span
                      className={`chip ${cleanedLower === "clean" ? "green" : "danger"
                        }`}
                    >
                      {r.cleaned}
                    </span>
                  </td>
                  <td className="capitalize">{r.status}</td>
                  <td>
                    <NotifChip wash={need} />
                  </td>
                </tr>
              );
            })}

            {pageData.length === 0 && (
              <tr>
                <td colSpan={8} className="empty">
                  No data
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="pagination">
        <button
          className="page-btn nav"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
        >
          ‹ Prev
        </button>

        <div className="page-numbers">
          {pageItems.map((it, idx) =>
            it === "…" ? (
              <span key={`dots-${idx}`} className="page-dots">
                …
              </span>
            ) : (
              <button
                key={it}
                className={`page-btn number ${it === page ? "active" : ""}`}
                onClick={() => setPage(it)}
              >
                {it}
              </button>
            )
          )}
        </div>

        <button
          className="page-btn nav"
          disabled={page >= pageCount}
          onClick={() => setPage((p) => p + 1)}
        >
          Next ›
        </button>
      </div>
    </Shell>
  );
}