import { useEffect, useMemo, useState } from "react";
import Shell from "../components/Shell";
import "./ibc-usage.css";
import { useAuth } from "../auth/AuthContext";
import { CAMPAIGN_CODES, MINOR_CAMPAIGN_CODES } from "../lib/constants";
import {
  fetchProducts,
  allocateIBC,
  unallocateIBC,
  type MasterProduct,
} from "../lib/productApi";

const API = import.meta.env.VITE_API_URL || "";

type ReadyType = "Ready to Use" | "Available to Use" | "In Use" | "Not OK";

type Row = {
  ibc_no: string;
  item_code?: string | null;
  batch_no?: string | null;
  weight_kg?: number | null;
  status: string;
  cleaned: string;
  rank_label: string;
  usage_secs?: number | null;
  exp_date?: string | null;
  within_5_days: boolean;
  updated_at: string;

  action_swab?: "N" | "Y" | null;
  action_avail?: "OK" | "NOK" | null;
  notification?: ReadyType | string | null;

  // Alokasi Target Supervisor
  allocated_product_code?: string | null;
  allocated_batch_no?: string | null;
  allocated_by?: string | null;
  allocated_at?: string | null;
  allocation_notes?: string | null;
  allocated_badge_color?: string;
  allocated_product_name?: string;
};

type ActionState = { swab: "N" | "Y"; avail: "OK" | "NOK" };
type ActionTag = "" | "N|OK" | "Y|OK" | "N|NOK" | "Y|NOK";

type SwabHistory = {
  id: number;
  ibc_no: string;
  item_code?: string | null;
  swab_date: string;
  remark: string;
  created_at: string;
};

type UnavailHistory = {
  id: number;
  ibc_no: string;
  item_code?: string | null;
  status: string;
  remark: string;
  created_at: string;
};

const ITEM_COLORS: Record<string, string> = {
  // Ruah codes
  PEBJ3: "#ffed00",
  PBSJ1: "#62bcc8",
  PEGA2: "#cb6ce6",
  PEMA2: "#87cb28",
  PENT1: "#ffff93",
  PEOM1: "#ff9900",
  PEGM1: "#ff08c9",
  PEBK1: "#ff5400",

  // Minor codes
  XEBJ3: "#ffed00",
  XBSJ1: "#62bcc8",
  XEGA2: "#cb6ce6",
  XEMA2: "#87cb28",
  XENT1: "#ffff93",
  XEOM1: "#ff9900",
  XEGM1: "#ff08c9",
  XEBK1: "#ff5400",

  //  gray 
  "2AS006000J": "#dadee0",
  "2AC006000J": "#dadee0",
  "2AS012000": "#dadee0",
};

const pad2 = (n: number) => String(n).padStart(2, "0");
function fmtDHMS(total?: number | null) {
  if (total == null) return "-";
  let s = total;
  const d = Math.floor(s / 86400);
  s %= 86400;
  const h = Math.floor(s / 3600);
  s %= 3600;
  const m = Math.floor(s / 60);
  s %= 60;
  return `${d}D:${pad2(h)}H:${pad2(m)}M:${pad2(s)}S`;
}
const fmtStatus = (s?: string | null) =>
  !s ? "-" : s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

// Campaign detection (SSoT)
export const isCampaign = (code?: string | null): boolean =>
  !!code &&
  (CAMPAIGN_CODES.has(code.trim().toUpperCase()) ||
    MINOR_CAMPAIGN_CODES.has(code.trim().toUpperCase()));

function ItemChip({
  code,
  colorMap,
}: {
  code?: string | null;
  colorMap?: Record<string, string>;
}) {
  if (!code) return <span>-</span>;
  const bg = colorMap?.[code.toUpperCase()] ?? ITEM_COLORS[code.toUpperCase()] ?? "#ffd54f";
  return (
    <span className="chip item" style={{ background: bg }}>
      {code}
    </span>
  );
}

function ReadyChip({ type }: { type: ReadyType }) {
  const cls =
    type === "Ready to Use"
      ? "green"
      : type === "Available to Use"
        ? "yellow"
        : type === "In Use"
          ? "inuse"
          : "danger";
  return <span className={`chip ${cls}`}>{type}</span>;
}

function NotifPill({ v }: { v: "" | "Ready" | "Available" }) {
  if (v === "") return <span className="muted">All</span>;
  return (
    <span className={`chip ${v === "Ready" ? "green" : "yellow"}`}>
      {v === "Ready" ? "Ready to Use" : "Available to Use"}
    </span>
  );
}

function NotifSelect({ 
  value,
  onChange,
}: {
  value: "" | "Ready" | "Available";
  onChange: (v: "" | "Ready" | "Available") => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="dd" tabIndex={0} onBlur={() => setOpen(false)}>
      <button
        className="dd-btn"
        type="button"
        onClick={() => setOpen((o) => !o)}
      >
        <NotifPill v={value} />
        <span className="caret">▾</span>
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
              onChange("Ready");
              setOpen(false);
            }}
          >
            <span className="chip green">Ready to Use</span>
          </div>
          <div
            className="dd-item"
            onMouseDown={() => {
              onChange("Available");
              setOpen(false);
            }}
          >
            <span className="chip yellow">Available to Use</span>
          </div>
        </div>
      )}
    </div>
  );
}

function ActionBadge({
  swab,
  avail,
  onClickSwab,
  onClickAvail,
  onClickAlloc,
  disabled,
}: {
  swab: "N" | "Y";
  avail: "OK" | "NOK";
  onClickSwab?: () => void;
  onClickAvail?: () => void;
  onClickAlloc?: () => void;
  disabled?: boolean;
}) {
  return (
    <span className="act-badge">
      <button
        type="button"
        className={`left ${swab === "N" ? "n" : "y"}`}
        onClick={onClickSwab}
        disabled={disabled || !onClickSwab}
        title="Swab Action"
      >
        {swab}
      </button>
      <button
        type="button"
        className={`right ${avail === "OK" ? "ok" : "nok"}`}
        onClick={onClickAvail}
        disabled={disabled || !onClickAvail}
        title="Availability Action"
      >
        {avail}
      </button>
      {onClickAlloc && (
        <button
          type="button"
          className="edit-btn"
          onClick={onClickAlloc}
          disabled={disabled}
          title="Tentukan / Alokasikan Produk Tangki"
        >
          <i className="bi bi-pencil" />
        </button>
      )}
    </span>
  );
}

function ActionSelect({
  value,
  onChange,
}: {
  value: ActionTag;
  onChange: (v: ActionTag) => void;
}) {
  const [open, setOpen] = useState(false);
  const items: ActionTag[] = ["", "N|OK", "Y|OK", "N|NOK", "Y|NOK"];
  return (
    <div className="dd" tabIndex={0} onBlur={() => setOpen(false)}>
      <button
        className="dd-btn"
        type="button"
        onClick={() => setOpen((o) => !o)}
      >
        {value === "" ? (
          <span className="muted">All</span>
        ) : (
          <ActionBadge
            swab={value.split("|")[0] as "N" | "Y"}
            avail={value.split("|")[1] as "OK" | "NOK"}
          />
        )}
        <span className="caret">▾</span>
      </button>
      {open && (
        <div className="dd-menu wide">
          {items.map((k) => {
            if (k === "")
              return (
                <div
                  key="all"
                  className="dd-item"
                  onMouseDown={() => {
                    onChange("");
                    setOpen(false);
                  }}
                >
                  All
                </div>
              );
            const [sw, av] = k.split("|") as ["N" | "Y", "OK" | "NOK"];
            return (
              <div
                key={k}
                className="dd-item"
                onMouseDown={() => {
                  onChange(k);
                  setOpen(false);
                }}
              >
                <ActionBadge swab={sw} avail={av} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Modal({
  title,
  tone,
  onClose,
  children,
}: {
  title: string;
  tone: "green" | "red" | "blue";
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className={`modal-head ${tone}`}>
          <div className="modal-title">{title}</div>
          <button className="modal-x" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" style={{ fontSize: 13 }} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ===================== MAIN ===================== */
export default function IBCUsage() {
  const { user } = useAuth();
  const role = user?.role ?? "";
  const canEditMonitor = role === "administrator" || role === "operator";

  const [rows, setRows] = useState<Row[]>([]);
  const [qIbc, setQIbc] = useState("");
  const [qItem, setQItem] = useState("");
  const [notif, setNotif] = useState<"" | "Ready" | "Available">("");
  const [actFilter, setActFilter] = useState<ActionTag>("");

  const [fetchedAt, setFetchedAt] = useState<number>(Date.now());

  // realtime ticker
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const [, setRerender] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setRerender((v) => (v + 1) % 10000), 1000);
    return () => clearInterval(id);
  }, []);

  // modal states
  const [swabRow, setSwabRow] = useState<Row | undefined>();
  const [unavailRow, setUnavailRow] = useState<Row | undefined>();
  const [swabDate, setSwabDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [remark, setRemark] = useState<string>("");
  const [availChoice, setAvailChoice] = useState<"OK" | "NOK">("NOK");

  // swab history state
  const [swabHistory, setSwabHistory] = useState<SwabHistory[]>([]);
  const [swabHistLoading, setSwabHistLoading] = useState(false);
  const [editingSwabId, setEditingSwabId] = useState<number | null>(null);

  // unavailable history state
  const [unavailHistory, setUnavailHistory] = useState<UnavailHistory[]>([]);
  const [unavailHistLoading, setUnavailHistLoading] = useState(false);
  const [editingUnavailId, setEditingUnavailId] = useState<number | null>(null);

  // Master Products dynamic state
  const [masterProducts, setMasterProducts] = useState<MasterProduct[]>([]);

  useEffect(() => {
    fetchProducts().then(setMasterProducts).catch(console.error);
  }, []);

  const colorMap = useMemo(() => {
    const m = { ...ITEM_COLORS };
    for (const p of masterProducts) {
      if (p.badge_color) {
        m[p.bulk_code.toUpperCase()] = p.badge_color;
        if (p.minor_code) m[p.minor_code.toUpperCase()] = p.badge_color;
      }
    }
    return m;
  }, [masterProducts]);

  const dynamicCampaignCodes = useMemo(() => {
    const s = new Set<string>();
    for (const c of CAMPAIGN_CODES) s.add(c);
    for (const c of MINOR_CAMPAIGN_CODES) s.add(c);
    for (const p of masterProducts) {
      if (p.is_campaign && p.is_active) {
        s.add(p.bulk_code.toUpperCase());
        if (p.minor_code) s.add(p.minor_code.toUpperCase());
      }
    }
    return s;
  }, [masterProducts]);

  // Alokasi modal states
  const [allocRow, setAllocRow] = useState<Row | undefined>();
  const [allocProductCode, setAllocProductCode] = useState<string>("");
  const [allocBatchNo, setAllocBatchNo] = useState<string>("");
  const [allocNotes, setAllocNotes] = useState<string>("");
  const [allocSubmitting, setAllocSubmitting] = useState(false);
  const [allocError, setAllocError] = useState<string | null>(null);

  // Unalokasi modal states
  const [unallocRow, setUnallocRow] = useState<Row | undefined>();
  const [unallocReason, setUnallocReason] = useState<string>("");
  const [unallocSubmitting, setUnallocSubmitting] = useState(false);
  const [unallocError, setUnallocError] = useState<string | null>(null);

  function openAllocModal(r: Row) {
    if (!canEditMonitor) return;
    setAllocRow(r);
    setAllocProductCode(r.allocated_product_code || "");
    setAllocBatchNo(r.allocated_batch_no || "");
    setAllocNotes(r.allocation_notes || "");
    setAllocError(null);
  }

  async function handleAllocSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!allocRow || !allocProductCode) return;
    setAllocSubmitting(true);
    setAllocError(null);
    try {
      await allocateIBC({
        ibc_no: allocRow.ibc_no,
        product_code: allocProductCode,
        target_batch_no: allocBatchNo.trim() || undefined,
        notes: allocNotes.trim() || undefined,
      });
      setAllocRow(undefined);
      await load();
    } catch (err: any) {
      setAllocError(err?.response?.data?.error || err.message || "Gagal mengalokasikan IBC");
    } finally {
      setAllocSubmitting(false);
    }
  }

  function openUnallocModal(r: Row) {
    if (!canEditMonitor) return;
    setUnallocRow(r);
    setUnallocReason("");
    setUnallocError(null);
  }

  async function handleUnallocSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!unallocRow || !unallocReason.trim()) {
      setUnallocError("Alasan pembatalan wajib diisi (GxP Audit Trail)");
      return;
    }
    setUnallocSubmitting(true);
    setUnallocError(null);
    try {
      await unallocateIBC({
        ibc_no: unallocRow.ibc_no,
        reason: unallocReason.trim(),
      });
      setUnallocRow(undefined);
      await load();
    } catch (err: any) {
      setUnallocError(err?.response?.data?.error || err.message || "Gagal membatalkan alokasi");
    } finally {
      setUnallocSubmitting(false);
    }
  }

  async function load() {
    const t = localStorage.getItem("ibc_access");
    const headers: Record<string, string> = {};
    if (t) headers.Authorization = `Bearer ${t}`;

    try {
      const r = await fetch(`${API}/api/v1/ibc/usage`, {
        credentials: "include",
        headers,
      });
      if (!r.ok) {
        setRows([]);
        return;
      }
      const j = await r.json();
      setRows(j.items ?? []);
      setFetchedAt(Date.now());
    } catch (e) {
      console.error("Gagal load usage:", e);
    }
  }
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    const es = new EventSource(`${API}/api/v1/stream/ibc`, {
      withCredentials: true,
    } as any);
    es.onmessage = () => load();
    return () => es.close();
  }, []);

  // ===================== LOGIC: READINESS =====================
  function readiness(r: Row): ReadyType {
    const n = (r.notification ?? "").toString().trim();
    if (
      n === "Ready to Use" ||
      n === "Available to Use" ||
      n === "In Use" ||
      n === "Not OK"
    ) {
      return n as ReadyType;
    }

    const w = Number(r.weight_kg ?? 0);
    const clean = r.cleaned?.toLowerCase() === "clean";
    const st = (r.status ?? "").toLowerCase();

    if (clean && st === "discharged" && w === 0) return "Ready to Use";
    if (clean && st === "empty" && w === 0) return "Available to Use";
    if (w > 0) return "In Use";
    return "Not OK";
  }

  // ===================== LOGIC: ACTION =====================
  function viewAction(r: Row): ActionState {
    let swab: "N" | "Y" = (r.action_swab ?? "N") as "N" | "Y";
    const avail: "OK" | "NOK" = (r.action_avail ?? "OK") as "OK" | "NOK";

    const w = Number(r.weight_kg ?? 0);

    // reset swab kalau dipakai produk baru (weight > 0)
    if (w > 0 && swab === "Y") {
      swab = "N";
    }

    return { swab, avail };
  }

  const isCampaignLive = (code?: string | null): boolean => {
    if (!code) return false;
    return dynamicCampaignCodes.has(code.trim().toUpperCase());
  };

  // realtime helpers
  const liveUsageSecs = (r: Row): number | null => {
    if (!isCampaignLive(r.item_code)) return null;
    if (r.usage_secs == null) return null;

    const elapsedSeconds = Math.max(0, Math.floor((Date.now() - fetchedAt) / 1000));
    return r.usage_secs + elapsedSeconds;
  };

  const isWithin5DaysLive = (r: Row): boolean => {
    if (!isCampaignLive(r.item_code)) return false;
    if (r.cleaned?.toLowerCase() !== "clean") return false;
    return !!r.within_5_days;
  };

  const filtered = useMemo(
    () =>
      rows
        .map((r) => ({ ...r, _ready: readiness(r), _action: viewAction(r) }))
        .filter(
          (r) => !qIbc || r.ibc_no.toLowerCase().includes(qIbc.toLowerCase())
        )
        .filter(
          (r) =>
            !qItem ||
            (r.item_code ?? "").toLowerCase().includes(qItem.toLowerCase())
        )
        .filter((r) =>
          !notif
            ? true
            : notif === "Ready"
              ? r._ready === "Ready to Use"
              : r._ready === "Available to Use"
        )
        .filter((r) => {
          if (!actFilter) return true;
          const tag = `${r._action.swab}|${r._action.avail}` as ActionTag;
          return tag === actFilter;
        }),
    [rows, qIbc, qItem, notif, actFilter]
  );

  const [page, setPage] = useState(1);
  const pageSize = 10;
  useEffect(() => {
    setPage(1);
  }, [qIbc, qItem, notif, actFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageData = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page]
  );

  //  PAGINATION (ELLIPSIS)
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

  const pageItems = useMemo(() => getPageItems(page, pageCount), [page, pageCount]);

  // ===== Swab History loader =====
  async function loadSwabHistory(ibc_no: string) {
    setSwabHistLoading(true);
    try {
      const t = localStorage.getItem("ibc_access");
      const headers: Record<string, string> = {};
      if (t) headers.Authorization = `Bearer ${t}`;

      const r = await fetch(
        `${API}/api/v1/ibc/swab-history?ibc_no=${encodeURIComponent(ibc_no)}`,
        { credentials: "include", headers }
      );
      if (!r.ok) {
        setSwabHistory([]);
        return;
      }
      const j = await r.json();
      setSwabHistory((j.items ?? []) as SwabHistory[]);
    } finally {
      setSwabHistLoading(false);
    }
  }

  function swabDateTime(h: SwabHistory): { date: string; time: string } {
    const date = h.swab_date || "";
    let time = "";
    if (h.created_at) {
      const d = new Date(h.created_at);
      if (!isNaN(d.getTime())) {
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        time = `${hh}:${mm}`;
      }
    }
    return { date, time };
  }

  // ===== Unavailable History loader =====
  async function loadUnavailHistory(ibc_no: string) {
    setUnavailHistLoading(true);
    try {
      const t = localStorage.getItem("ibc_access");
      const headers: Record<string, string> = {};
      if (t) headers.Authorization = `Bearer ${t}`;

      const r = await fetch(
        `${API}/api/v1/ibc/unavail-history?ibc_no=${encodeURIComponent(ibc_no)}`,
        { credentials: "include", headers }
      );
      if (!r.ok) {
        setUnavailHistory([]);
        return;
      }
      const j = await r.json();
      setUnavailHistory((j.items ?? []) as UnavailHistory[]);
    } finally {
      setUnavailHistLoading(false);
    }
  }

  function formatDateTime(iso: string): { date: string; time: string } {
    if (!iso) return { date: "", time: "" };
    const d = new Date(iso);
    if (isNaN(d.getTime())) return { date: "", time: "" };
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${mi}` };
  }

  function startEditSwab(h: SwabHistory) {
    if (!canEditMonitor) return;
    setEditingSwabId(h.id);
    setSwabDate(h.swab_date);
    setRemark(h.remark);
  }

  async function deleteSwab(h: SwabHistory) {
    if (!canEditMonitor) return;
    const ok = window.confirm("Are you sure you want to delete this swab record?");
    if (!ok) return;

    const t = localStorage.getItem("ibc_access");
    const headers: Record<string, string> = {};
    if (t) headers.Authorization = `Bearer ${t}`;

    await fetch(`${API}/api/v1/ibc/swab-history/${h.id}`, {
      method: "DELETE",
      credentials: "include",
      headers,
    });

    if (editingSwabId === h.id) {
      setEditingSwabId(null);
      setRemark("");
      setSwabDate(new Date().toISOString().slice(0, 10));
    }

    await loadSwabHistory(h.ibc_no);
    await load();
  }

  function startEditUnavail(h: UnavailHistory) {
    if (!canEditMonitor) return;
    setEditingUnavailId(h.id);
    setAvailChoice(h.status === "NOK" ? "NOK" : "OK");
    setRemark(h.remark);
  }

  async function deleteUnavail(h: UnavailHistory) {
    if (!canEditMonitor) return;
    const ok = window.confirm("Are you sure you want to delete this unavailable record?");
    if (!ok) return;

    const t = localStorage.getItem("ibc_access");
    const headers: Record<string, string> = {};
    if (t) headers.Authorization = `Bearer ${t}`;

    await fetch(`${API}/api/v1/ibc/unavail-history/${h.id}`, {
      method: "DELETE",
      credentials: "include",
      headers,
    });

    if (editingUnavailId === h.id) {
      setEditingUnavailId(null);
      setRemark("");
    }

    await loadUnavailHistory(h.ibc_no);
    await load();
  }

  // open modals
  const openSwab = (r: Row) => {
    setSwabRow(r);
    setSwabDate(new Date().toISOString().slice(0, 10));
    setRemark("");
    setSwabHistory([]);
    setEditingSwabId(null);
    loadSwabHistory(r.ibc_no);
  };

  const openUnavail = (r: Row) => {
    setUnavailRow(r);
    setAvailChoice("NOK");
    setRemark("");
    setUnavailHistory([]);
    setEditingUnavailId(null);
    loadUnavailHistory(r.ibc_no);
  };

  // submit SWAB
  async function submitSwab() {
    if (!swabRow) return;
    if (!canEditMonitor) return;

    if (!remark.trim()) {
      alert("Remark harus diisi sebelum menyimpan swab.");
      return;
    }

    const t = localStorage.getItem("ibc_access");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (t) headers.Authorization = `Bearer ${t}`;

    try {
      if (editingSwabId != null) {
        await fetch(`${API}/api/v1/ibc/swab-history/${editingSwabId}`, {
          method: "PATCH",
          headers,
          credentials: "include",
          body: JSON.stringify({ swab_date: swabDate, remark }),
        });
        await loadSwabHistory(swabRow.ibc_no);
      } else {
        await fetch(`${API}/api/v1/ibc/record-swab`, {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            ibc_no: swabRow.ibc_no,
            item_code: swabRow.item_code,
            swab_date: swabDate,
            remark,
          }),
        });
      }
    } finally {
      setSwabRow(undefined);
      setEditingSwabId(null);
      await load();
    }
  }

  async function submitUnavailable() {
    if (!unavailRow) return;
    if (!canEditMonitor) return;

    const t = localStorage.getItem("ibc_access");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (t) headers.Authorization = `Bearer ${t}`;

    try {
      if (editingUnavailId != null) {
        await fetch(`${API}/api/v1/ibc/unavail-history/${editingUnavailId}`, {
          method: "PATCH",
          headers,
          credentials: "include",
          body: JSON.stringify({ status: availChoice, remark }),
        });
        await loadUnavailHistory(unavailRow.ibc_no);
      } else {
        await fetch(`${API}/api/v1/ibc/record-unavailable`, {
          method: "POST",
          headers,
          credentials: "include",
          body: JSON.stringify({
            ibc_no: unavailRow.ibc_no,
            item_code: unavailRow.item_code,
            status: availChoice,
            remark,
          }),
        });
      }
    } finally {
      setUnavailRow(undefined);
      setEditingUnavailId(null);
      await load();
    }
  }

  return (
    <Shell>
      <h2 className="page-title">IBC USAGE</h2>
      {/* Toolbar */}
      <div className="toolbar toolbar--with-filters">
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
          <div className="filter-block">
            <span className="filter-label"></span>
            <NotifSelect value={notif} onChange={setNotif} />
          </div>
          <div className="filter-block">
            <span className="filter-label"></span>
            <ActionSelect value={actFilter} onChange={setActFilter} />
          </div>
        </div>
      </div>

      <div className="table-wrap">
        <table className="usage-table">
          <thead>
            <tr>
              <th style={{ width: 60, textAlign: "center" }}>Rank</th>
              <th style={{ width: 140 }}>IBC Tank</th>
              <th>Item Code</th>
              <th style={{ width: 90 }}>Weight</th>
              <th style={{ width: 130 }}>Usage Time</th>
              <th style={{ width: 100 }}>Cleaned</th>
              <th style={{ width: 90 }}>Status</th>
              <th style={{ width: 155, whiteSpace: "nowrap" }}>Notification</th>
              <th className="th-action" style={{ width: 140, textAlign: "center" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {pageData.map((r) => {
              const ready = readiness(r);
              const act = viewAction(r);
              const u = liveUsageSecs(r);
              const showUsage = isCampaign(r.item_code) && u != null ? fmtDHMS(u) : "-";
              const green = isWithin5DaysLive(r);

              return (
                <tr key={r.ibc_no}>
                  <td className="col-rank">{r.rank_label}</td>
                  <td>{r.ibc_no}</td>
                  <td>
                    {r.item_code ? (
                      <div>
                        <ItemChip code={r.item_code} colorMap={colorMap} />
                        {r.allocated_product_code && r.allocated_product_code !== r.item_code && (
                          <div style={{ fontSize: 11, color: "#2563eb", fontWeight: 700, marginTop: 3 }}>
                            🎯 Alokasi: {r.allocated_product_code}
                          </div>
                        )}
                      </div>
                    ) : r.allocated_product_code ? (
                      <div>
                        <ItemChip code={r.allocated_product_code} colorMap={colorMap} />
                        <div style={{ fontSize: 11, color: "#2563eb", fontWeight: 700, marginTop: 3 }}>
                          🎯 Alokasi{r.allocated_batch_no ? ` (${r.allocated_batch_no})` : ""}
                        </div>
                      </div>
                    ) : (
                      <span>-</span>
                    )}
                  </td>
                  <td>{(r.weight_kg ?? 0).toFixed(2)}</td>
                  <td className={green ? "text-green" : ""}>{showUsage}</td>
                  <td>{r.cleaned}</td>
                  <td>{fmtStatus(r.status)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <ReadyChip type={ready} />
                  </td>
                  <td className="col-action" style={{ textAlign: "center" }}>
                    <ActionBadge
                      swab={act.swab}
                      avail={act.avail}
                      onClickSwab={() => openSwab(r)}
                      onClickAvail={() => openUnavail(r)}
                      onClickAlloc={() => openAllocModal(r)}
                      disabled={!canEditMonitor}
                    />
                  </td>
                </tr>
              );
            })}
            {pageData.length === 0 && (
              <tr>
                <td colSpan={9} className="empty">
                  No data
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination (ellipsis) */}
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

      {/* ===== Modal: Record Swab ===== */}
      {swabRow && (
        <Modal
          title="RECORD SWAB IBC TANK"
          tone="green"
          onClose={() => {
            setSwabRow(undefined);
            setEditingSwabId(null);
          }}
        >
          <div className="form-rows">
            <label>IBC Tank No</label>
            <div className="pill-input">
              <input disabled value={swabRow.ibc_no} />
            </div>

            <label>Item Code</label>
            <div className="pill-input">
              <input disabled value={swabRow.item_code ?? ""} />
            </div>

            <label>Swab Date</label>
            <div className="pill-input">
              <input
                type="date"
                value={swabDate}
                onChange={(e) => setSwabDate(e.target.value)}
                disabled={!canEditMonitor}
              />
            </div>

            <label className="align-top">Remark</label>
            <div className="pill-textarea">
              <textarea
                rows={3}
                placeholder="Remark.."
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                disabled={!canEditMonitor}
              />
            </div>
          </div>

          <div className="swab-history">
            <h4>SWAB HISTORY</h4>

            {swabHistLoading && <div className="muted">Loading...</div>}

            {!swabHistLoading && swabHistory.length === 0 && (
              <div className="muted">No swab history for this IBC.</div>
            )}

            {!swabHistLoading && swabHistory.length > 0 && (
              <ul className="swab-history-list">
                {swabHistory.map((h) => {
                  const dt = swabDateTime(h);
                  return (
                    <li key={h.id}>
                      <div className="swab-history-date">
                        <span className="swab-date-main">{dt.date}</span>
                        {dt.time && <span className="swab-time">{dt.time}</span>}
                      </div>
                      <div className="swab-history-remark">
                        {h.remark || <span className="muted">(no remark)</span>}
                      </div>
                      <div className="swab-history-actions">
                        {canEditMonitor && (
                          <>
                            <button
                              type="button"
                              className="swab-icon-btn"
                              title="Edit swab"
                              onClick={() => startEditSwab(h)}
                            >
                              <i className="bi bi-pencil-square" />
                            </button>
                            <button
                              type="button"
                              className="swab-icon-btn danger"
                              title="Delete swab"
                              onClick={() => deleteSwab(h)}
                            >
                              <i className="bi bi-trash" />
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="modal-actions center">
            <button
              className="btn std danger"
              onClick={() => {
                setSwabRow(undefined);
                setEditingSwabId(null);
              }}
            >
              Cancel
            </button>
            <button
              className="btn std primary"
              onClick={submitSwab}
              disabled={!canEditMonitor}
            >
              {editingSwabId != null ? "Update" : "Save"}
            </button>
          </div>
        </Modal>
      )}

      {/* ===== Modal: Record Unavailable ===== */}
      {unavailRow && (
        <Modal
          title="RECORD UNAVAILABLE IBC TANK"
          tone="red"
          onClose={() => setUnavailRow(undefined)}
        >
          <div className="form-rows">
            <label>IBC Tank No</label>
            <div className="pill-input">
              <input disabled value={unavailRow.ibc_no} />
            </div>

            <label>Item Code</label>
            <div className="pill-input">
              <input disabled value={unavailRow.item_code ?? ""} />
            </div>

            <label>Availability</label>
            <div className="pill-select">
              <select
                value={availChoice}
                onChange={(e) => setAvailChoice(e.target.value as "OK" | "NOK")}
                disabled={!canEditMonitor}
              >
                <option value="NOK">NOK (Unavailable)</option>
                <option value="OK">OK (Available again)</option>
              </select>
            </div>

            <label className="align-top">Remark</label>
            <div className="pill-textarea">
              <textarea
                rows={3}
                placeholder="Remark.."
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                disabled={!canEditMonitor}
              />
            </div>
          </div>

          <div className="swab-history">
            <h4>UNAVAILABLE HISTORY</h4>

            {unavailHistLoading && <div className="muted">Loading...</div>}

            {!unavailHistLoading && unavailHistory.length === 0 && (
              <div className="muted">No unavailable history for this IBC.</div>
            )}

            {!unavailHistLoading && unavailHistory.length > 0 && (
              <ul className="swab-history-list">
                {unavailHistory.map((h) => {
                  const dt = formatDateTime(h.created_at);
                  return (
                    <li key={h.id}>
                      <div className="swab-history-date">
                        <span className="swab-date-main">{dt.date}</span>
                        {dt.time && <span className="swab-time">{dt.time}</span>}
                      </div>
                      <div className="swab-history-remark">
                        <strong>{h.status}</strong>{" "}
                        {h.remark || <span className="muted">(no remark)</span>}
                      </div>
                      <div className="swab-history-actions">
                        {canEditMonitor && (
                          <>
                            <button
                              type="button"
                              className="swab-icon-btn"
                              title="Edit unavailable"
                              onClick={() => startEditUnavail(h)}
                            >
                              <i className="bi bi-pencil-square" />
                            </button>
                            <button
                              type="button"
                              className="swab-icon-btn danger"
                              title="Delete unavailable"
                              onClick={() => deleteUnavail(h)}
                            >
                              <i className="bi bi-trash" />
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="modal-actions center">
            <button className="btn std danger" onClick={() => setUnavailRow(undefined)}>
              Cancel
            </button>
            <button
              className="btn std primary"
              onClick={submitUnavailable}
              disabled={!canEditMonitor}
            >
              {editingUnavailId != null ? "Update" : "Save"}
            </button>
          </div>
        </Modal>
      )}

      {/* ===== Modal: Alokasi IBC Supervisor ===== */}
      {allocRow && (
        <Modal
          title={`ALOKASI TANGKI IBC [${allocRow.ibc_no}]`}
          tone="blue"
          onClose={() => !allocSubmitting && setAllocRow(undefined)}
        >
          <form onSubmit={handleAllocSubmit}>
            {allocError && (
              <div
                style={{
                  background: "#fee2e2",
                  color: "#991b1b",
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                  marginBottom: 14,
                  fontWeight: 600,
                }}
              >
                {allocError}
              </div>
            )}

            <div className="form-rows">
              <label>Tangki IBC</label>
              <div className="pill-input">
                <input disabled value={allocRow.ibc_no} />
              </div>

              <label>Pilih Target Produk *</label>
              <div className="pill-select">
                <select
                  value={allocProductCode}
                  onChange={(e) => setAllocProductCode(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    -- Pilih Produk --
                  </option>
                  {masterProducts
                    .filter((p) => p.is_active)
                    .map((p) => (
                      <option key={p.id} value={p.bulk_code}>
                        {p.bulk_code} - {p.product_name} {p.is_campaign ? "(Campaign)" : ""}
                      </option>
                    ))}
                </select>
              </div>

              <label>Target Batch No</label>
              <div className="pill-input">
                <input
                  placeholder="Contoh: B2600123 (Opsional)"
                  value={allocBatchNo}
                  onChange={(e) => setAllocBatchNo(e.target.value.toUpperCase())}
                />
              </div>

              <label className="align-top">Instruksi / Catatan</label>
              <div className="pill-textarea">
                <textarea
                  rows={2}
                  placeholder="Contoh: Tangki siap dipakai untuk blending shift 2..."
                  value={allocNotes}
                  onChange={(e) => setAllocNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-actions center" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn std danger"
                disabled={allocSubmitting}
                onClick={() => setAllocRow(undefined)}
              >
                Batal
              </button>
              {allocRow.allocated_product_code && (
                <button
                  type="button"
                  className="btn std danger"
                  style={{ background: "#dc2626", color: "#fff" }}
                  disabled={allocSubmitting}
                  onClick={() => {
                    const r = allocRow;
                    setAllocRow(undefined);
                    openUnallocModal(r);
                  }}
                >
                  Hapus Alokasi
                </button>
              )}
              <button
                type="submit"
                className="btn std primary"
                disabled={allocSubmitting || !allocProductCode}
              >
                {allocSubmitting ? "Menyimpan..." : allocRow.allocated_product_code ? "Simpan Perubahan" : "Konfirmasi Alokasi"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ===== Modal: Batalkan Alokasi ===== */}
      {unallocRow && (
        <Modal
          title={`BATALKAN ALOKASI [${unallocRow.ibc_no}]`}
          tone="red"
          onClose={() => !unallocSubmitting && setUnallocRow(undefined)}
        >
          <form onSubmit={handleUnallocSubmit}>
            {unallocError && (
              <div
                style={{
                  background: "#fee2e2",
                  color: "#991b1b",
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                  marginBottom: 14,
                  fontWeight: 600,
                }}
              >
                {unallocError}
              </div>
            )}

            <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "#334155" }}>
              Anda akan membatalkan alokasi produk{" "}
              <strong>
                {unallocRow.allocated_product_code} ({unallocRow.allocated_product_name || ""})
              </strong>{" "}
              pada tangki <strong>{unallocRow.ibc_no}</strong>.
            </p>

            <div className="form-rows">
              <label className="align-top">Alasan Pembatalan *</label>
              <div className="pill-textarea">
                <textarea
                  rows={3}
                  placeholder="Contoh: Perubahan jadwal produksi dari PPIC / Batch dialihkan..."
                  value={unallocReason}
                  onChange={(e) => setUnallocReason(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="modal-actions center" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn std danger"
                disabled={unallocSubmitting}
                onClick={() => setUnallocRow(undefined)}
              >
                Kembali
              </button>
              <button
                type="submit"
                className="btn std primary"
                disabled={unallocSubmitting || !unallocReason.trim()}
              >
                {unallocSubmitting ? "Memproses..." : "Konfirmasi Pembatalan"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Shell>
  );
}
