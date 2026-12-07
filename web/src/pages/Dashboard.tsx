import React, { useEffect, useMemo, useState } from "react";
import Shell from "../components/Shell";
import api from "../lib/http";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts";

type AnyObj = Record<string, any>;
type Accent = "green" | "yellow" | "red" | "orange" | "pink" | "white";

type StatusKey =
  | "ready_to_use"
  | "available_to_use"
  | "need_wash"
  | "in_use"
  | "clean_hold_gt_14"
  | "ibc_total";

type StatusMeta = {
  key: StatusKey;
  title: string;
  accent: Accent;
  subtitle?: string;
  listField?: string;
  hasViewList?: boolean;
};

function Modal({
  open,
  title,
  subtitle,
  items,
  onClose,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  items: string[];
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.35)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 9999,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(720px, 100%)",
          background: "#fff",
          borderRadius: 14,
          border: "1px solid #d6d6d6",
          boxShadow: "0 8px 30px rgba(0,0,0,0.2)",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: 16, borderBottom: "1px solid #eee" }}>
          <div style={{ fontSize: 20, fontWeight: 900, color: "#111" }}>
            {title}{" "}
            {subtitle ? (
              <span style={{ fontWeight: 500, color: "#555" }}>
                ({subtitle})
              </span>
            ) : null}
          </div>
          <div style={{ marginTop: 6, color: "#666", fontSize: 13 }}>
            List kode IBC Tank untuk status ini
          </div>
        </div>

        <div style={{ padding: 16 }}>
          {items.length === 0 ? (
            <div style={{ color: "#777", textAlign: "center", padding: 18 }}>
              No data
            </div>
          ) : (
            <div
              style={{
                maxHeight: 360,
                overflow: "auto",
                border: "1px solid #eee",
                borderRadius: 12,
                padding: 12,
              }}
            >
              <div style={{ fontWeight: 800, marginBottom: 10 }}>
                IBC Tank Codes:
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
                {items.map((code) => (
                  <li key={code} style={{ fontWeight: 600 }}>
                    {code}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div
          style={{
            padding: 16,
            borderTop: "1px solid #eee",
            display: "flex",
            justifyContent: "flex-end",
          }}
        >
          <button
            onClick={onClose}
            style={{
              border: "1px solid #cfcfcf",
              background: "#fff",
              padding: "10px 14px",
              borderRadius: 10,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function Card({
  title,
  subtitle,
  value,
  accent,
  showLink,
  onViewList,
}: {
  title: string;
  subtitle?: string;
  value: string | number;
  accent: Accent;
  showLink?: boolean;
  onViewList?: () => void;
}) {
  const accentColor =
    accent === "green"
      ? "#1aa64a"
      : accent === "yellow"
      ? "#f2c200"
      : accent === "red"
      ? "#e53935"
      : accent === "orange"
      ? "#f39c12"
      : accent === "pink"
      ? "#e53935"
      : "#111";

  const bg =
    accent === "green"
      ? "#e9f7ee"
      : accent === "yellow"
      ? "#fff8d6"
      : accent === "red"
      ? "#fde7e7"
      : accent === "orange"
      ? "#fff0db"
      : accent === "pink"
      ? "#fff0f0"
      : "#ffffff";

  return (
    <div
      style={{
        border: "1px solid #cfcfcf",
        borderRadius: 12,
        background: bg,
        padding: 16,
        minHeight: 115,
        boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div>
        <div style={{ fontSize: 18, fontWeight: 700, color: "#111" }}>
          {title}
        </div>

        {subtitle ? (
          <div style={{ fontSize: 13, marginTop: 6, color: "#333" }}>
            ({subtitle})
          </div>
        ) : null}

        <div
          style={{
            fontSize: 34,
            fontWeight: 800,
            marginTop: 10,
            color: accentColor,
          }}
        >
          {value}
        </div>
      </div>

      {showLink ? (
        <button
          onClick={onViewList}
          style={{
            marginTop: 10,
            alignSelf: "flex-start",
            border: "none",
            background: "transparent",
            padding: 0,
            color: "#1b2f9b",
            textDecoration: "underline",
            fontWeight: 800,
            cursor: "pointer",
          }}
        >
          View list
        </button>
      ) : (
        <div />
      )}
    </div>
  );
}

function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        border: "1px solid #cfcfcf",
        borderRadius: 12,
        background: "#fff",
        padding: 14,
        boxShadow: "0 2px 6px rgba(0,0,0,0.08)",
      }}
    >
      <div
        style={{
          fontSize: 18,
          fontWeight: 800,
          color: "#1b2f9b",
          textAlign: "center",
          marginBottom: 10,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function Pill({ text }: { text: string }) {
  return (
    <div
      style={{
        background: "#ffe3e6",
        color: "#e30000",
        fontWeight: 900,
        borderRadius: 999,
        padding: "10px 18px",
        textAlign: "center",
        minWidth: 160,
        boxShadow: "inset 0 0 0 1px rgba(227,0,0,0.12)",
      }}
    >
      {text}
    </div>
  );
}

function makeNumber(x: any): number {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

export default function Dashboard() {
  const [data, setData] = useState<AnyObj | null>(null);
  const [error, setError] = useState<string>("");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState("");
  const [modalSubtitle, setModalSubtitle] = useState<string | undefined>(
    undefined
  );
  const [modalItems, setModalItems] = useState<string[]>([]);

  useEffect(() => {
    api
      .get("/ibc/dashboard")
      .then((res) => {
        setData(res.data as AnyObj);
        setError("");
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        setError(msg);
        setData(null);
      });
  }, []);

  const washList = useMemo<string[]>(
    () =>
      data && Array.isArray(data.wash_list)
        ? (data.wash_list as string[])
        : [],
    [data]
  );

  const sd = useMemo<AnyObj>(
    () => (data?.status_distribution ? (data.status_distribution as AnyObj) : {}),
    [data]
  );

  const clean = makeNumber(sd.clean);
  const dirty = makeNumber(sd.dirty);

  const pieData = useMemo(
    () => [
      { name: "Clean", value: clean },
      { name: "Dirty", value: dirty },
    ],
    [clean, dirty]
  );

  const COLORS: Record<string, string> = {
    Clean: "#7EDC7A",
    Dirty: "#D32F2F",
  };

  const totalPie = clean + dirty;

  const STATUS: StatusMeta[] = [
    {
      key: "ready_to_use",
      title: "Ready to Use",
      accent: "green",
      subtitle: "IBC siap batching",
      listField: "ready_to_use_list",
      hasViewList: true,
    },
    {
      key: "available_to_use",
      title: "Available to Use",
      accent: "yellow",
      subtitle: "IBC kosong siap digunakan",
      listField: "available_to_use_list",
      hasViewList: true,
    },
    {
      key: "need_wash",
      title: "Need Wash",
      accent: "red",
      subtitle: "IBC perlu dicuci",
      listField: "wash_list", 
      hasViewList: true,
    },
    {
      key: "in_use",
      title: "In Use",
      accent: "orange",
      subtitle: "IBC sedang digunakan",
      listField: "in_use_list",
      hasViewList: true,
    },
    {
      key: "clean_hold_gt_14",
      title: "Clean hold >14",
      accent: "red",
      subtitle: "IBC clean tetapi hold time > 14 hari",
      listField: "clean_hold_gt_14_list",
      hasViewList: true,
    },
    {
      key: "ibc_total",
      title: "Total IBC Tank",
      accent: "white",
      subtitle: "Total seluruh IBC",
      hasViewList: false,
    },
  ];

  function getValueByKey(key: StatusKey): string | number {
    if (!data) return "-";
    return data[key] ?? "-";
  }

  function openList(meta: StatusMeta) {
    let items: string[] = [];

    if (data && meta.listField && Array.isArray(data[meta.listField])) {
      items = data[meta.listField] as string[];
    } else if (meta.key === "need_wash") {
      // fallback biar tetap aman kalau field belum ada
      items = washList;
    }

    setModalTitle(meta.title);
    setModalSubtitle(meta.subtitle);
    setModalItems(items);
    setModalOpen(true);
  }

  return (
    <Shell>
      <div style={{ padding: 18 }}>
        <h2 className="page-title">DASHBOARD IBC CENTER</h2>

        {error ? (
          <div style={{ color: "#e53935", marginBottom: 12 }}>
            <b>Error:</b> {error}
          </div>
        ) : null}

        <Modal
          open={modalOpen}
          title={modalTitle}
          subtitle={modalSubtitle}
          items={modalItems}
          onClose={() => setModalOpen(false)}
        />

        {/* TOP GRID */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(220px, 1fr))",
            gap: 14,
            marginBottom: 12,
          }}
        >
          {STATUS.slice(0, 3).map((s) => (
            <Card
              key={s.key}
              title={s.title}
              subtitle={s.subtitle}
              value={getValueByKey(s.key)}
              accent={s.accent}
              showLink={s.hasViewList}
              onViewList={() => openList(s)}
            />
          ))}
        </div>

        {/* SECOND GRID */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(220px, 1fr))",
            gap: 14,
            marginBottom: 14,
          }}
        >
          {STATUS.slice(3, 6).map((s) => (
            <Card
              key={s.key}
              title={s.title}
              subtitle={s.subtitle}
              value={getValueByKey(s.key)}
              accent={s.accent}
              showLink={s.hasViewList}
              onViewList={() => openList(s)}
            />
          ))}
        </div>

        {/* BOTTOM PANELS */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1.35fr",
            gap: 14,
            alignItems: "stretch",
          }}
        >
          <Panel title="IBC Status Distribution">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 12,
              }}
            >
              <div
                style={{
                  border: "1px solid #d6d6d6",
                  borderRadius: 12,
                  background: "#fff",
                  padding: 8,
                  width: "100%",
                  minHeight: 260,
                  height: 260,
                }}
              >
                <div style={{ width: "100%", height: 240 }}>
                  {totalPie === 0 ? (
                    <div
                      style={{
                        height: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#777",
                      }}
                    >
                      No data
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={85}
                          innerRadius={0}
                          isAnimationActive={false}
                        >
                          {pieData.map((entry) => (
                            <Cell
                              key={entry.name}
                              fill={COLORS[entry.name] || "#999"}
                            />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend verticalAlign="bottom" height={24} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    border: "1px solid #d6d6d6",
                    borderRadius: 12,
                    padding: 12,
                    background: "#fff",
                  }}
                >
                  <div style={{ fontWeight: 800, color: "#111" }}>Clean</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: "#1aa64a" }}>
                    {clean}
                  </div>
                </div>

                <div
                  style={{
                    border: "1px solid #d6d6d6",
                    borderRadius: 12,
                    padding: 12,
                    background: "#fff",
                  }}
                >
                  <div style={{ fontWeight: 800, color: "#111" }}>Dirty</div>
                  <div style={{ fontSize: 26, fontWeight: 900, color: "#e53935" }}>
                    {dirty}
                  </div>
                </div>

              </div>
            </div>
          </Panel>

          <Panel title="IBC Wash Needed">
            {washList.length === 0 ? (
              <div style={{ color: "#777", textAlign: "center", padding: 20 }}>
                No data
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(180px, 1fr))",
                  gap: 12,
                  justifyItems: "stretch",
                }}
              >
                {washList.slice(0, 10).map((code: string) => (
                  <Pill key={code} text={code} />
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </Shell>
  );
}