// src/pages/MasterProducts.tsx
import { useEffect, useMemo, useState } from "react";
import Shell from "../components/Shell";
import { useAuth } from "../auth/AuthContext";
import {
  fetchProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  type MasterProduct,
} from "../lib/productApi";
import "./ibc-usage.css";
import "./master-products.css";

const COLOR_PRESETS = [
  { label: "Kuning Cerah (PEBJ3)", hex: "#ffed00" },
  { label: "Cyan Biru (PBSJ1)", hex: "#62bcc8" },
  { label: "Ungu Magenta (PEGA2)", hex: "#cb6ce6" },
  { label: "Hijau Muda (PEMA2)", hex: "#87cb28" },
  { label: "Kuning Lembut (PENT1)", hex: "#ffff93" },
  { label: "Orange Terang (PEOM1)", hex: "#ff9900" },
  { label: "Hot Pink (PEGM1)", hex: "#ff08c9" },
  { label: "Orange Tua (PEBK1)", hex: "#ff5400" },
  { label: "Sky Blue", hex: "#38bdf8" },
  { label: "Indigo", hex: "#6366f1" },
  { label: "Emerald Green", hex: "#10b981" },
  { label: "Abu-Abu Netral", hex: "#94a3b8" },
];

export default function MasterProducts() {
  const { user } = useAuth();
  const canEdit = user?.role === "administrator" || user?.role === "operator";

  const [products, setProducts] = useState<MasterProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [campaignFilter, setCampaignFilter] = useState<"all" | "campaign" | "non-campaign">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("active");

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Modal Create / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<MasterProduct | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form Fields
  const [bulkCode, setBulkCode] = useState("");
  const [minorCode, setMinorCode] = useState("");
  const [productName, setProductName] = useState("");
  const [isCampaign, setIsCampaign] = useState(true);
  const [holdDays, setHoldDays] = useState(5);
  const [badgeColor, setBadgeColor] = useState("#ffed00");
  const [description, setDescription] = useState("");
  const [changeReason, setChangeReason] = useState("");

  // Modal Discontinue
  const [discontinueModalOpen, setDiscontinueModalOpen] = useState(false);
  const [productToDiscontinue, setProductToDiscontinue] = useState<MasterProduct | null>(null);
  const [discontinueReason, setDiscontinueReason] = useState("");

  async function loadData() {
    setLoading(true);
    try {
      const items = await fetchProducts(true);
      setProducts(items);
    } catch (err: any) {
      console.error("Gagal memuat katalog produk:", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // Filtered products
  const filtered = useMemo(() => {
    return products.filter((p) => {
      const q = search.trim().toUpperCase();
      const matchSearch =
        !q ||
        p.bulk_code.toUpperCase().includes(q) ||
        (p.minor_code && p.minor_code.toUpperCase().includes(q)) ||
        p.product_name.toUpperCase().includes(q);

      const matchCampaign =
        campaignFilter === "all" ||
        (campaignFilter === "campaign" && p.is_campaign) ||
        (campaignFilter === "non-campaign" && !p.is_campaign);

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && p.is_active) ||
        (statusFilter === "inactive" && !p.is_active);

      return matchSearch && matchCampaign && matchStatus;
    });
  }, [products, search, campaignFilter, statusFilter]);

  // Page data
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageData = useMemo(() => {
    return filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  }, [filtered, safePage, pageSize]);

  // Stats
  const statTotal = products.length;
  const statCampaign = products.filter((p) => p.is_campaign && p.is_active).length;
  const statNonCampaign = products.filter((p) => !p.is_campaign && p.is_active).length;
  const statDiscontinued = products.filter((p) => !p.is_active).length;

  function openCreateModal() {
    setEditingProduct(null);
    setBulkCode("");
    setMinorCode("");
    setProductName("");
    setIsCampaign(true);
    setHoldDays(5);
    setBadgeColor("#ffed00");
    setDescription("");
    setChangeReason("");
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(p: MasterProduct) {
    setEditingProduct(p);
    setBulkCode(p.bulk_code);
    setMinorCode(p.minor_code || "");
    setProductName(p.product_name);
    setIsCampaign(p.is_campaign);
    setHoldDays(p.campaign_hold_hours > 0 ? Math.round(p.campaign_hold_hours / 24) : 5);
    setBadgeColor(p.badge_color || "#ffed00");
    setDescription(p.description || "");
    setChangeReason("");
    setFormError(null);
    setModalOpen(true);
  }

  function openDiscontinue(p: MasterProduct) {
    setProductToDiscontinue(p);
    setDiscontinueReason("");
    setDiscontinueModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const bCode = bulkCode.trim().toUpperCase();
    const mCode = minorCode.trim().toUpperCase() || undefined;
    const name = productName.trim();

    if (!bCode) {
      setFormError("Kode Ruah wajib diisi");
      return;
    }
    if (!name) {
      setFormError("Nama Produk wajib diisi");
      return;
    }

    if (editingProduct && !changeReason.trim()) {
      setFormError("Alasan perubahan wajib diisi untuk audit trail (GxP)");
      return;
    }

    setSubmitting(true);
    try {
      const holdHours = isCampaign ? Math.max(1, holdDays * 24) : 0;

      if (editingProduct) {
        await updateProduct(editingProduct.id, {
          bulk_code: bCode,
          minor_code: mCode,
          product_name: name,
          is_campaign: isCampaign,
          campaign_hold_hours: holdHours,
          badge_color: badgeColor,
          description: description.trim() || undefined,
          reason: changeReason.trim(),
        });
      } else {
        await createProduct({
          bulk_code: bCode,
          minor_code: mCode,
          product_name: name,
          is_campaign: isCampaign,
          campaign_hold_hours: holdHours,
          badge_color: badgeColor,
          description: description.trim() || undefined,
        });
      }

      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || "Gagal menyimpan produk";
      setFormError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDiscontinue(e: React.FormEvent) {
    e.preventDefault();
    if (!productToDiscontinue) return;

    if (!discontinueReason.trim()) {
      alert("Alasan penonaktifan produk wajib diisi!");
      return;
    }

    setSubmitting(true);
    try {
      await deleteProduct(productToDiscontinue.id, discontinueReason.trim());
      setDiscontinueModalOpen(false);
      await loadData();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err.message || "Gagal menonaktifkan produk";
      alert(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Shell>
      <div className="mp-container">
        {/* HEADER */}
        <div className="mp-header">
          <div className="mp-header-left">
            <h2>Katalog Master Produk & Parameter Campaign</h2>
            <p>Pengelolaan kode ruah, kode minor, toleransi batas campaign, dan identifikasi visual IBC</p>
          </div>
          {canEdit && (
            <button className="mp-btn-add" onClick={openCreateModal}>
              <i className="bi bi-plus-circle-fill" />
              <span>Tambah Produk Baru</span>
            </button>
          )}
        </div>

        {/* STATS ROW */}
        <div className="mp-stats-row">
          <div className="mp-stat-card">
            <div className="mp-stat-icon blue">
              <i className="bi bi-box-seam" />
            </div>
            <div>
              <div className="mp-stat-value">{statTotal}</div>
              <div className="mp-stat-label">Total Formula Terdaftar</div>
            </div>
          </div>

          <div className="mp-stat-card">
            <div className="mp-stat-icon green">
              <i className="bi bi-arrow-repeat" />
            </div>
            <div>
              <div className="mp-stat-value">{statCampaign}</div>
              <div className="mp-stat-label">Produk Campaign Aktif</div>
            </div>
          </div>

          <div className="mp-stat-card">
            <div className="mp-stat-icon amber">
              <i className="bi bi-dash-circle" />
            </div>
            <div>
              <div className="mp-stat-value">{statNonCampaign}</div>
              <div className="mp-stat-label">Non-Campaign (1x Cuci)</div>
            </div>
          </div>

          <div className="mp-stat-card">
            <div className="mp-stat-icon gray">
              <i className="bi bi-archive" />
            </div>
            <div>
              <div className="mp-stat-value">{statDiscontinued}</div>
              <div className="mp-stat-label">Discontinue / Nonaktif</div>
            </div>
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="mp-toolbar">
          <div className="mp-toolbar-filters">
            <div className="mp-search-wrapper">
              <i className="bi bi-search" />
              <input
                className="mp-search-input"
                placeholder="Cari kode ruah, minor, nama..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <select
              className="mp-select"
              value={campaignFilter}
              onChange={(e) => {
                setCampaignFilter(e.target.value as any);
                setPage(1);
              }}
            >
              <option value="all">Semua Tipe Material</option>
              <option value="campaign">Hanya Campaign</option>
              <option value="non-campaign">Hanya Non-Campaign</option>
            </select>

            <select
              className="mp-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setPage(1);
              }}
            >
              <option value="active">Hanya Aktif</option>
              <option value="all">Semua Status</option>
              <option value="inactive">Hanya Discontinue</option>
            </select>
          </div>

          <div style={{ fontSize: 13, color: "#64748b", fontWeight: 600 }}>
            Menampilkan {filtered.length} produk
          </div>
        </div>

        {/* TABLE */}
        <div className="mp-table-card">
          <table className="mp-table">
            <thead>
              <tr>
                <th style={{ width: 140 }}>Kode Ruah</th>
                <th style={{ width: 120 }}>Kode Minor</th>
                <th>Nama Produk & Varian</th>
                <th style={{ width: 130 }}>Kategori</th>
                <th style={{ width: 160 }}>Toleransi Campaign</th>
                <th style={{ width: 130 }}>Warna Badge</th>
                <th style={{ width: 110 }}>Status</th>
                {canEdit && <th style={{ width: 100, textAlign: "center" }}>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 8 : 7} style={{ textAlign: "center", padding: 32, color: "#94a3b8" }}>
                    <i className="bi bi-arrow-repeat bi-spin" style={{ fontSize: 20, marginRight: 8 }} />
                    Memuat data katalog produk...
                  </td>
                </tr>
              ) : pageData.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 8 : 7} style={{ textAlign: "center", padding: 32, color: "#94a3b8" }}>
                    Tidak ada produk yang cocok dengan pencarian / filter.
                  </td>
                </tr>
              ) : (
                pageData.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <span className="chip item" style={{ background: p.badge_color || "#ffed00" }}>
                        {p.bulk_code}
                      </span>
                    </td>
                    <td>
                      {p.minor_code ? (
                        <span className="chip item" style={{ background: p.badge_color || "#ffed00" }}>
                          {p.minor_code}
                        </span>
                      ) : (
                        <span style={{ color: "#94a3b8" }}>-</span>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: "#0f172a" }}>{p.product_name}</div>
                      {p.description && (
                        <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>{p.description}</div>
                      )}
                    </td>
                    <td>
                      {p.is_campaign ? (
                        <span className="chip green">Campaign</span>
                      ) : (
                        <span className="chip gray">Non-Campaign</span>
                      )}
                    </td>
                    <td>
                      {p.is_campaign ? (
                        <span style={{ fontWeight: 700, color: "#166534" }}>
                          {Math.round(p.campaign_hold_hours / 24)} Hari ({p.campaign_hold_hours} Jam)
                        </span>
                      ) : (
                        <span style={{ color: "#94a3b8" }}>Wajib Cuci Langsung</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span className="mp-badge-circle" style={{ background: p.badge_color || "#ffed00" }} />
                        <code style={{ fontSize: 12, color: "#475569" }}>{p.badge_color || "#ffed00"}</code>
                      </div>
                    </td>
                    <td>
                      {p.is_active ? (
                        <span className="chip green">Aktif</span>
                      ) : (
                        <span className="chip danger">Discontinue</span>
                      )}
                    </td>
                    {canEdit && (
                      <td style={{ textAlign: "center" }}>
                        <button
                          className="mp-action-btn edit"
                          title="Ubah Produk"
                          onClick={() => openEditModal(p)}
                        >
                          <i className="bi bi-pencil" />
                        </button>
                        {p.is_active && (
                          <button
                            className="mp-action-btn delete"
                            title="Discontinue Produk"
                            onClick={() => openDiscontinue(p)}
                          >
                            <i className="bi bi-trash" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        {pageCount > 1 && (
          <div className="pagination">
            <button
              className="page-btn nav"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              ‹ Prev
            </button>
            <div className="page-numbers">
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((num) => (
                <button
                  key={num}
                  className={`page-btn number ${num === safePage ? "active" : ""}`}
                  onClick={() => setPage(num)}
                >
                  {num}
                </button>
              ))}
            </div>
            <button
              className="page-btn nav"
              disabled={safePage >= pageCount}
              onClick={() => setPage((p) => p + 1)}
            >
              Next ›
            </button>
          </div>
        )}

        {/* MODAL CREATE / EDIT */}
        {modalOpen && (
          <div className="mp-modal-backdrop" onClick={() => !submitting && setModalOpen(false)}>
            <div className="mp-modal-box" onClick={(e) => e.stopPropagation()}>
              <div className="mp-modal-header">
                <h3>{editingProduct ? "Ubah Data Produk & Campaign" : "Tambah Master Produk Baru"}</h3>
                <button className="mp-modal-close" onClick={() => !submitting && setModalOpen(false)} aria-label="Close">
                  <i className="bi bi-x-lg" style={{ fontSize: 13 }} />
                </button>
              </div>

              <form onSubmit={handleSubmit}>
                <div className="mp-modal-body">
                  {formError && (
                    <div
                      style={{
                        background: "#fee2e2",
                        color: "#991b1b",
                        padding: "10px 14px",
                        borderRadius: 8,
                        fontSize: 13,
                        marginBottom: 16,
                        fontWeight: 600,
                      }}
                    >
                      {formError}
                    </div>
                  )}

                  <div className="mp-form-row">
                    <div className="mp-form-group">
                      <label className="mp-form-label">
                        Kode Ruah <span className="required">*</span>
                      </label>
                      <input
                        className="mp-form-input"
                        placeholder="Contoh: PEOM2"
                        value={bulkCode}
                        onChange={(e) => setBulkCode(e.target.value.toUpperCase())}
                        required
                      />
                    </div>

                    <div className="mp-form-group">
                      <label className="mp-form-label">Kode Minor (Pasangan)</label>
                      <input
                        className="mp-form-input"
                        placeholder="Contoh: XEOM2"
                        value={minorCode}
                        onChange={(e) => setMinorCode(e.target.value.toUpperCase())}
                      />
                    </div>
                  </div>

                  <div className="mp-form-group">
                    <label className="mp-form-label">
                      Nama Produk / Formula Dagang <span className="required">*</span>
                    </label>
                    <input
                      className="mp-form-input"
                      placeholder="Contoh: Promag Cair Sachet"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      required
                    />
                  </div>

                  {/* Campaign Switch */}
                  <div className="mp-form-group">
                    <div className="mp-toggle-wrapper" onClick={() => setIsCampaign(!isCampaign)}>
                      <div>
                        <div className="mp-toggle-label-title">Kategori Campaign (Multi-Batch)</div>
                        <div className="mp-toggle-label-desc">
                          {isCampaign
                            ? "Tangki boleh dipakai berulang tanpa pencucian selama dalam toleransi hari"
                            : "Tangki berstatus non-campaign wajib dicuci setiap selesai pengosongan"}
                        </div>
                      </div>
                      <label className="mp-switch" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isCampaign}
                          onChange={(e) => setIsCampaign(e.target.checked)}
                        />
                        <span className="mp-slider" />
                      </label>
                    </div>
                  </div>

                  {isCampaign && (
                    <div className="mp-form-group">
                      <label className="mp-form-label">
                        Toleransi Durasi Campaign (Hari) <span className="required">*</span>
                      </label>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <input
                          type="number"
                          min="1"
                          max="30"
                          className="mp-form-input"
                          style={{ width: 100 }}
                          value={holdDays}
                          onChange={(e) => setHoldDays(Number(e.target.value))}
                          required
                        />
                        <span style={{ fontSize: 13, color: "#64748b", fontWeight: 600 }}>
                          Hari (= {holdDays * 24} Jam) sejak pertama kali diisi material
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Badge Color Picker */}
                  <div className="mp-form-group">
                    <label className="mp-form-label">Warna Badge Identifikasi Visual</label>
                    <div className="mp-color-presets">
                      {COLOR_PRESETS.map((p) => (
                        <button
                          key={p.hex}
                          type="button"
                          className={`mp-color-btn ${badgeColor.toLowerCase() === p.hex.toLowerCase() ? "selected" : ""}`}
                          style={{ background: p.hex }}
                          title={p.label}
                          onClick={() => setBadgeColor(p.hex)}
                        />
                      ))}
                    </div>

                    <div className="mp-color-picker-row">
                      <input
                        type="color"
                        className="mp-color-native"
                        value={badgeColor}
                        onChange={(e) => setBadgeColor(e.target.value)}
                      />
                      <input
                        className="mp-form-input"
                        style={{ width: 120 }}
                        value={badgeColor}
                        onChange={(e) => setBadgeColor(e.target.value)}
                      />
                      <div className="chip item" style={{ background: badgeColor }}>
                        {bulkCode || "KODE"}
                      </div>
                    </div>
                  </div>

                  <div className="mp-form-group">
                    <label className="mp-form-label">Deskripsi / Catatan R&D</label>
                    <textarea
                      rows={2}
                      className="mp-form-textarea"
                      placeholder="Catatan formulasi atau referensi dokumen perubahan..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  {editingProduct && (
                    <div className="mp-form-group">
                      <label className="mp-form-label">
                        Alasan Perubahan (Audit Trail GxP) <span className="required">*</span>
                      </label>
                      <textarea
                        rows={2}
                        className="mp-form-textarea"
                        placeholder="Contoh: Penyesuaian toleransi campaign sesuai Change Control CC-B7CKR-..."
                        value={changeReason}
                        onChange={(e) => setChangeReason(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </div>

                <div className="mp-modal-footer">
                  <button
                    type="button"
                    className="mp-btn-cancel"
                    disabled={submitting}
                    onClick={() => setModalOpen(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="mp-btn-submit" disabled={submitting}>
                    {submitting ? "Menyimpan..." : editingProduct ? "Simpan Perubahan" : "Tambah Produk"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL DISCONTINUE */}
        {discontinueModalOpen && productToDiscontinue && (
          <div
            className="mp-modal-backdrop"
            onClick={() => !submitting && setDiscontinueModalOpen(false)}
          >
            <div className="mp-modal-box" onClick={(e) => e.stopPropagation()}>
              <div className="mp-modal-header">
                <h3>Nonaktifkan / Discontinue Produk</h3>
                <button
                  className="mp-modal-close"
                  onClick={() => !submitting && setDiscontinueModalOpen(false)}
                  aria-label="Close"
                >
                  <i className="bi bi-x-lg" style={{ fontSize: 13 }} />
                </button>
              </div>

              <form onSubmit={handleDiscontinue}>
                <div className="mp-modal-body">
                  <p style={{ margin: "0 0 14px", fontSize: 13.5, color: "#334155" }}>
                    Anda akan menonaktifkan produk{" "}
                    <strong>
                      {productToDiscontinue.bulk_code} - {productToDiscontinue.product_name}
                    </strong>
                    . Kode ini tidak akan lagi muncul dalam opsi alokasi tangki baru, namun riwayat
                    penggunaan terdahulu tetap terjaga sesuai kepatuhan ALCOA+.
                  </p>

                  <div className="mp-form-group">
                    <label className="mp-form-label">
                      Alasan Penonaktifan (Audit Trail) <span className="required">*</span>
                    </label>
                    <textarea
                      rows={3}
                      className="mp-form-textarea"
                      placeholder="Contoh: Produk discontinue sesuai edaran R&D No. xxx"
                      value={discontinueReason}
                      onChange={(e) => setDiscontinueReason(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="mp-modal-footer">
                  <button
                    type="button"
                    className="mp-btn-cancel"
                    disabled={submitting}
                    onClick={() => setDiscontinueModalOpen(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="mp-btn-danger" disabled={submitting}>
                    {submitting ? "Memproses..." : "Konfirmasi Discontinue"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
