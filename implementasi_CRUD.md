# 📋 Panduan Implementasi Teknis: CRUD Master Produk & Sistem Alokasi Tangki oleh Supervisor (`IBC Allocation & Product Engine`)

> **Sistem:** IBC Center Web Application  
> **Departemen:** Manufacturing Development (MD) / Operational Technology (OT) & Production  
> **Target Rilis:** 
> 1. Modul Master Data Produk & Dynamic Campaign Engine (CRUD)  
> 2. Modul Penugasan / Alokasi Tangki IBC oleh Supervisor (*Supervisor IBC Allocation Engine*)  
> 3. *Future Roadmap:* Pelacakan Lokasi Lantai Produksi (*Floor Level Staging*)  
> **Acuan Regulasi:** CPOB 2024 Aneks 7 (Sistem Komputerisasi) & ALCOA+ Data Integrity  
> **Status Dokumen:** Dokumen Panduan Arsitektur & Langkah Implementasi Kode Lengkap

---

## DAFTAR ISI
1. [Ringkasan Perubahan & Konsep Operasional Terbaru](#1-ringkasan-perubahan--konsep-operasional-terbaru)
2. [Alur Kerja Lapangan: Sinergi Supervisor dan Operator](#2-alur-kerja-lapangan-sinergi-supervisor-dan-operator)
3. [Spesifikasi Fitur yang Dibangun](#3-spesifikasi-fitur-yang-dibangun)
   - [3.1 Pilar 1: CRUD Master Data Produk & Parameter Campaign](#31-pilar-1-crud-master-data-produk--parameter-campaign)
   - [3.2 Pilar 2: Sistem Alokasi / Penugasan Tangki oleh Supervisor](#32-pilar-2-sistem-alokasi--penugasan-tangki-oleh-supervisor)
   - [3.3 Pilar 3 (Future Roadmap): Pelacakan Posisi Lantai Produksi](#33-pilar-3-future-roadmap-pelacakan-posisi-lantai-produksi)
4. [Langkah 1: Migrasi Database (PostgreSQL)](#4-langkah-1-migrasi-database-postgresql)
5. [Langkah 2: Pengembangan Backend API (Golang Fiber v2)](#5-langkah-2-pengembangan-backend-api-golang-fiber-v2)
6. [Langkah 3: Integrasi Dinamis ke Modul Monitoring Eksisting](#6-langkah-3-integrasi-dinamis-ke-modul-monitoring-eksisting)
7. [Langkah 4: Pengembangan Antarmuka Web (React + TypeScript)](#7-langkah-4-pengembangan-antarmuka-web-react--typescript)
8. [Kepatuhan Regulasi Farmasi & Integritas Data (ALCOA+)](#8-kepatuhan-regulasi-farmasi--integritas-data-alcoa)
9. [Panduan Pengujian & Checklist UAT (User Acceptance Testing)](#9-panduan-pengujian--checklist-uat-user-acceptance-testing)

---

## 1. Ringkasan Perubahan & Konsep Operasional Terbaru

Berdasarkan evaluasi operasional dan kebutuhan lini produksi terkini di PT. Bintang Toedjoe, implementasi sistem IBC Center ditingkatkan dari sekadar *dashboard monitoring pasif* menjadi **Sistem Manajemen Alokasi & Aset Terpadu**.

### 1.1 Masalah & Kebutuhan Utama
1. **Fleksibilitas Formula & Produk Baru:**  
   Saat ini, daftar produk (`PEBJ3`, `PBSJ1`, `XEGM1`, dll.) masih di-*hardcode* di frontend dan backend. Dibutuhkan fitur mandiri agar tim produksi/R&D bisa mendaftarkan produk baru secara mandiri dan menonaktifkan (*discontinue*) formula lama tanpa kompilasi ulang software.
2. **Ketiadaan Instruksi Penugasan Tangki dari Supervisor (*Missing Link*):**  
   Sebelumnya, sistem hanya menampilkan status fisik tangki (apakah tangki kosong/bersih). Namun, **belum ada mekanisme di mana Supervisor dapat menentukan tangki kosong mana yang akan digunakan untuk menampung produk apa**. Akibatnya, operator di lapangan masih harus berkomunikasi manual/lisan untuk mengetahui tangki mana yang harus diambil.
3. **Penyelarasan Informasi Lantai (Floor Staging):**  
   Fasilitas produksi terdiri dari **4 lantai** (dengan Lantai 3 sebagai area utama proses penuangan/tipping bahan ke tangki). Supervisor membutuhkan informasi lantai untuk memprioritaskan tangki mana yang siap dipakai langsung atau perlu dinaikkan ke Lantai 3.  
   *(Catatan: Sesuai arahan, rincian implementasi teknis posisi lantai dijadwalkan pada fase lanjutan agar tim fokus menyelesaikan alokasi produk terlebih dahulu).*

---

## 2. Alur Kerja Lapangan: Sinergi Supervisor dan Operator

```mermaid
sequenceDiagram
    autonumber
    actor SPV as Supervisor Produksi
    participant SYS as IBC Center System
    actor OP as Operator Lantai Produksi
    participant SCADA as SCADA / Batch Reporter

    Note over SPV,SYS: FASE 1: Master Formula & Perencanaan
    opt Ada Produk Baru dari R&D / MD
        SPV->>SYS: Input Master Produk Baru (Kode Ruah, Minor, Campaign, Warna)
    end
    
    Note over SPV,SYS: FASE 2: Penugasan Tangki (Alokasi)
    SPV->>SYS: Buka Menu Monitoring (Lihat IBC Kosong / Available)
    SPV->>SYS: Pilih Tangki (misal TK005) -> Klik "Alokasikan Produk"
    SPV->>SYS: Set Target Produk: PEOM1, Rencana Batch: 26A01, Catatan: "Siapkan di Staging"
    SYS-->>SYS: Simpan Alokasi & Rekam Audit Trail (Status: ALLOCATED)

    Note over OP,SYS: FASE 3: Eksekusi Lapangan oleh Operator
    OP->>SYS: Buka Layar IBC Usage di Stasiun Kerja
    SYS-->>OP: Tampil Badge Khusus: "🎯 Target: PEOM1 (Batch 26A01)"
    OP->>OP: Ambil Tangki Fisik TK005 sesuai instruksi sistem
    OP->>SCADA: Bawa tangki ke area penuangan & mulai pengisian material
    
    Note over SCADA,SYS: FASE 4: Deteksi Otomatis & Pelepasan Alokasi
    SCADA->>SYS: Telemetri Bobot Naik (weight > 0.05 kg) & Status berubah In Use
    SYS-->>SYS: Alokasi otomatis beralih ke status COMPLETED
```

---

## 3. Spesifikasi Fitur yang Dibangun

---

### 3.1 Pilar 1: CRUD Master Data Produk & Parameter Campaign
Menghilangkan ketergantungan pada kode program (*hardcode*) dan memberikan kendali penuh kepada pengguna berwenang:
* **CREATE:**
  * Input Kode Ruah (misal `PEOM2`).
  * Input Kode Minor Pasangannya (misal `XEOM2`).
  * Input Nama Produk Resmi (misal *"Komix Herbal Jahe 15ml"*).
  * Kategori Campaign (`Ya` / `Tidak`).
  * Toleransi Durasi Campaign (default `120 jam` / `5 hari`).
  * Pilihan Warna Identifikasi (*Preset Color Palette* + *Hex Color Picker*).
  * Deskripsi/Catatan teknis formula.
* **READ:**
  * Katalog interaktif dengan pencarian cepat (*search by code/name*).
  * Preview langsung warna *badge* yang akan tampil di halaman monitoring.
  * Filter status: *All*, *Active Only*, *Campaign Only*, *Discontinued*.
* **UPDATE:**
  * Pengubahan nama dagang, penyesuaian toleransi masa campaign, atau koreksi warna badge.
* **DELETE (Soft Delete / Discontinue):**
  * Menonaktifkan kode produk lama (`is_active = false`). Data tetap tersimpan demi integritas riwayat batch masa lalu.

---

### 3.2 Pilar 2: Sistem Alokasi / Penugasan Tangki oleh Supervisor (*Core Update*)
Memberikan wewenang kepada Supervisor untuk menugaskan tangki kosong secara langsung di sistem:
* **Target Tangki yang Dapat Dialokasikan:**
  * Tangki dengan kondisi siap pakai: status `Available to Use` (kosong bersih) atau `Ready to Use` (discharged campaign valid).
* **Fitur Form Alokasi Supervisor:**
  * **Pilih Tangki:** Otomatis mendeteksi nomor tangki yang dipilih di tabel.
  * **Pilih Target Produk:** Dropdown yang memuat daftar produk aktif dari Master Data Produk.
  * **Rencana Batch No (Opsional):** No batch produksi yang ditargetkan (misal: `26B012`).
  * **Instruksi Khusus untuk Operator:** Kolom teks catatan (misal: *"Siapkan untuk penimbangan shift malam"*, *"Gunakan valve tipe A"*).
* **Tampilan bagi Operator di Halaman [IBC Usage](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx):**
  * Kolom khusus **"Rencana Tampung / Alokasi"**:
    * Jika belum dialokasikan: Menampilkan strip abu-abu `-`.
    * Jika sudah dialokasikan: Menampilkan badge biru/emas mencolok:  
      `🎯 PEOM1 | Batch: 26B012 (Catatan: Shift Malam)`.
  * Operator tidak lagi ragu atau salah mengambil tangki di gudang karena tangki sudah memiliki identitas peruntukan yang jelas.
* **Fitur Batal Alokasi (*Unassign / Release Allocation*):**
  * Jika rencana produksi berubah, Supervisor dapat membatalkan penugasan tangki dengan menyertakan alasan (*mandatory reason*) yang tercatat di Audit Trail.
* **Pelepasan Alokasi Otomatis (*Auto-Complete*):**
  * Saat worker membaca data SCADA bahwa tangki tersebut mulai terisi bahan (`weight > 0.05 kg`), sistem otomatis mengubah status alokasi menjadi `COMPLETED`.

---

### 3.3 Pilar 3 (Future Roadmap): Pelacakan Posisi Lantai Produksi
* **Konteks:** Fasilitas produksi memiliki 4 lantai bertingkat, di mana Lantai 3 adalah stasiun penuangan/tipping bahan ruah ke tangki.
* **Rencana Masa Depan (Fase Lanjutan):**
  * Penambahan atribut `floor_level` (Lantai 1, Lantai 2, Lantai 3, Lantai 4).
  * Pemantauan posisi tangki kosong: apakah sedang standby di Lantai 1 (gudang bersih) atau sudah standby di Lantai 3.
  * Informasi ini nantinya melengkapi Supervisor dalam menentukan prioritas alokasi: memprioritaskan tangki yang posisinya sudah berada di Lantai 3 agar menghemat waktu transfer lift barang.
* **Status Saat Ini:** Didokumentasikan sebagai arsitektur tahap berikutnya; implementasi saat ini diprioritaskan pada CRUD Master Produk & Alokasi Penugasan.

---

## 4. Langkah 1: Migrasi Database (PostgreSQL)

Buat berkas migrasi database: [`deploy/db/005_master_products.sql`](file:///d:/KCH/IBC/IBC_Center/deploy/db/005_master_products.sql).

```sql
-- deploy/db/005_master_products.sql
-- Migrasi: Master Data Produk, Dynamic Campaign, dan Alokasi Tangki oleh Supervisor

-- 1. TABEL MASTER PRODUK & FORMULA
CREATE TABLE IF NOT EXISTS public.master_products (
    id SERIAL PRIMARY KEY,
    bulk_code VARCHAR(50) NOT NULL,
    minor_code VARCHAR(50),
    product_name VARCHAR(150) NOT NULL,
    is_campaign BOOLEAN NOT NULL DEFAULT true,
    campaign_hold_hours INT NOT NULL DEFAULT 120,
    badge_color VARCHAR(10) NOT NULL DEFAULT '#62bcc8',
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by VARCHAR(50) DEFAULT 'system',
    updated_by VARCHAR(50) DEFAULT 'system',
    CONSTRAINT uq_master_products_bulk UNIQUE (bulk_code)
);

CREATE INDEX IF NOT EXISTS idx_master_products_active ON public.master_products(is_active);
CREATE INDEX IF NOT EXISTS idx_master_products_campaign ON public.master_products(is_campaign) WHERE is_active = true;

-- 2. SEEDING DATA PRODUK EKSISTING
INSERT INTO public.master_products 
    (bulk_code, minor_code, product_name, is_campaign, campaign_hold_hours, badge_color, created_by)
VALUES
    ('PEBJ3', 'XEBJ3', 'Produk Ruah PEBJ3 / Minor XEBJ3', true, 120, '#ffed00', 'migration_seed'),
    ('PEBJ4', 'XEBJ4', 'Produk Ruah PEBJ4 / Minor XEBJ4', true, 120, '#ffed00', 'migration_seed'),
    ('PBSJ1', 'XBSJ1', 'Produk Ruah PBSJ1 / Minor XBSJ1', true, 120, '#62bcc8', 'migration_seed'),
    ('PEGA2', 'XEGA2', 'Produk Ruah PEGA2 / Minor XEGA2', true, 120, '#cb6ce6', 'migration_seed'),
    ('PEMA2', 'XEMA2', 'Produk Ruah PEMA2 / Minor XEMA2', true, 120, '#87cb28', 'migration_seed'),
    ('PEMA3', 'XEMA3', 'Produk Ruah PEMA3 / Minor XEMA3', true, 120, '#87cb28', 'migration_seed'),
    ('PENT1', 'XENT1', 'Produk Ruah PENT1 / Minor XENT1', true, 120, '#ffff93', 'migration_seed'),
    ('PEOM1', 'XEOM1', 'Produk Ruah PEOM1 / Minor XEOM1', true, 120, '#ff9900', 'migration_seed'),
    ('PEGM1', 'XEGM1', 'Produk Ruah PEGM1 / Minor XEGM1', true, 120, '#ff08c9', 'migration_seed'),
    ('PEBK1', 'XEBK1', 'Produk Ruah PEBK1 / Minor XEBK1', true, 120, '#ff5400', 'migration_seed'),
    ('2AS006000J', NULL, 'Material Pendukung 2AS006', false, 0, '#dadee0', 'migration_seed'),
    ('2AC006000J', NULL, 'Material Pendukung 2AC006', false, 0, '#dadee0', 'migration_seed'),
    ('2AS012000',  NULL, 'Material Pendukung 2AS012', false, 0, '#dadee0', 'migration_seed')
ON CONFLICT (bulk_code) DO NOTHING;

-- 3. TABEL PENUGASAN / ALOKASI TANGKI OLEH SUPERVISOR
CREATE TABLE IF NOT EXISTS public.ibc_allocations (
    id SERIAL PRIMARY KEY,
    ibc_no VARCHAR(50) NOT NULL,
    target_product_code VARCHAR(50) NOT NULL,
    target_batch_no VARCHAR(50),
    assigned_by VARCHAR(50) NOT NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'ALLOCATED', -- 'ALLOCATED', 'IN_PROCESS', 'COMPLETED', 'CANCELLED'
    cancelled_by VARCHAR(50),
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ibc_allocations_ibc ON public.ibc_allocations(ibc_no);
CREATE INDEX IF NOT EXISTS idx_ibc_allocations_active ON public.ibc_allocations(status) WHERE status = 'ALLOCATED';

-- 4. KOLOM ALOKASI PADA TABEL REALTIME ibc_usage_current
ALTER TABLE public.ibc_usage_current
    ADD COLUMN IF NOT EXISTS allocated_product_code VARCHAR(50),
    ADD COLUMN IF NOT EXISTS allocated_batch_no VARCHAR(50),
    ADD COLUMN IF NOT EXISTS allocated_by VARCHAR(50),
    ADD COLUMN IF NOT EXISTS allocated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS allocation_notes TEXT;
```

---

## 5. Langkah 2: Pengembangan Backend API (Golang Fiber v2)

### 5.1 Model Data Alokasi (`api/internal/model/allocation.go`)
Buat file baru: `api/internal/model/allocation.go`

```go
package model

import "time"

type IBCAllocation struct {
	ID                 int64      `json:"id"`
	IBCNo              string     `json:"ibc_no"`
	TargetProductCode  string     `json:"target_product_code"`
	TargetBatchNo      *string    `json:"target_batch_no"`
	AssignedBy         string     `json:"assigned_by"`
	AssignedAt         time.Time  `json:"assigned_at"`
	Notes              *string    `json:"notes"`
	Status             string     `json:"status"` // ALLOCATED, COMPLETED, CANCELLED
	CancelledBy        *string    `json:"cancelled_by"`
	CancellationReason *string    `json:"cancellation_reason"`
	CompletedAt        *time.Time `json:"completed_at"`
	BadgeColor         string     `json:"badge_color,omitempty"`
	ProductName        string     `json:"product_name,omitempty"`
}
```

---

### 5.2 Layer Repository Alokasi (`api/internal/repo/allocation_repo.go`)
Buat file baru: `api/internal/repo/allocation_repo.go`

```go
package repo

import (
	"context"
	"strings"
	"time"

	"ibc_center/api/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AllocationRepo struct {
	db *pgxpool.Pool
}

func NewAllocationRepo(db *pgxpool.Pool) *AllocationRepo {
	return &AllocationRepo{db: db}
}

// Assign menugaskan produk ke tangki IBC dan menyinkronkan ke ibc_usage_current
func (r *AllocationRepo) Assign(ctx context.Context, ibcNo, productCode string, batchNo, notes *string, actor string) (*model.IBCAllocation, error) {
	ibcNo = strings.TrimSpace(ibcNo)
	productCode = strings.ToUpper(strings.TrimSpace(productCode))

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// 1. Batalkan alokasi aktif sebelumnya pada tangki ini jika ada
	_, err = tx.Exec(ctx, `
		UPDATE ibc_allocations
		SET status = 'CANCELLED', cancelled_by = 'system_reassigned', cancelled_at = NOW(), cancellation_reason = 'Reassigned to new product'
		WHERE ibc_no = $1 AND status = 'ALLOCATED'
	`, ibcNo)
	if err != nil {
		return nil, err
	}

	// 2. Insert record penugasan baru
	var alloc model.IBCAllocation
	err = tx.QueryRow(ctx, `
		INSERT INTO ibc_allocations 
			(ibc_no, target_product_code, target_batch_no, assigned_by, notes, status, assigned_at)
		VALUES ($1, $2, $3, $4, $5, 'ALLOCATED', NOW())
		RETURNING id, ibc_no, target_product_code, target_batch_no, assigned_by, assigned_at, notes, status
	`, ibcNo, productCode, batchNo, actor, notes).Scan(
		&alloc.ID, &alloc.IBCNo, &alloc.TargetProductCode, &alloc.TargetBatchNo,
		&alloc.AssignedBy, &alloc.AssignedAt, &alloc.Notes, &alloc.Status,
	)
	if err != nil {
		return nil, err
	}

	// 3. Sinkronisasi kolom alokasi pada ibc_usage_current untuk respon cepat di UI
	_, err = tx.Exec(ctx, `
		UPDATE ibc_usage_current
		SET allocated_product_code = $1,
		    allocated_batch_no = $2,
		    allocated_by = $3,
		    allocated_at = $4,
		    allocation_notes = $5
		WHERE ibc_no = $6
	`, alloc.TargetProductCode, alloc.TargetBatchNo, alloc.AssignedBy, alloc.AssignedAt, alloc.Notes, ibcNo)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &alloc, nil
}

// Unassign membatalkan penugasan tangki dengan alasan tertulis
func (r *AllocationRepo) Unassign(ctx context.Context, ibcNo string, reason string, actor string) error {
	ibcNo = strings.TrimSpace(ibcNo)

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		UPDATE ibc_allocations
		SET status = 'CANCELLED', cancelled_by = $1, cancelled_at = NOW(), cancellation_reason = $2
		WHERE ibc_no = $3 AND status = 'ALLOCATED'
	`, actor, reason, ibcNo)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		UPDATE ibc_usage_current
		SET allocated_product_code = NULL,
		    allocated_batch_no = NULL,
		    allocated_by = NULL,
		    allocated_at = NULL,
		    allocation_notes = NULL
		WHERE ibc_no = $1
	`, ibcNo)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}
```

---

### 5.3 Controller Handlers (`api/internal/http/allocation_handlers.go`)
Buat file baru: `api/internal/http/allocation_handlers.go`

```go
package http

import (
	"context"
	"strings"
	"time"

	"ibc_center/api/internal/repo"
	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AllocationHandler struct {
	Repo *repo.AllocationRepo
	DB   *pgxpool.Pool
}

func NewAllocationHandler(r *repo.AllocationRepo, db *pgxpool.Pool) *AllocationHandler {
	return &AllocationHandler{Repo: r, DB: db}
}

// POST /api/v1/ibc/allocate
func (h *AllocationHandler) Allocate(c *fiber.Ctx) error {
	var req struct {
		IBCNo       string  `json:"ibc_no"`
		ProductCode string  `json:"product_code"`
		BatchNo     *string `json:"batch_no"`
		Notes       *string `json:"notes"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	req.IBCNo = strings.TrimSpace(req.IBCNo)
	req.ProductCode = strings.TrimSpace(req.ProductCode)
	if req.IBCNo == "" || req.ProductCode == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Nomor IBC dan Kode Produk wajib diisi"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	actor := actorFromClaims(c)
	alloc, err := h.Repo.Assign(ctx, req.IBCNo, req.ProductCode, req.BatchNo, req.Notes, actor)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Gagal mengalokasikan tangki: " + err.Error()})
	}

	// AUDIT TRAIL
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "ASSIGN_ALLOCATION", req.IBCNo, "MANUAL",
		nil,
		fiber.Map{
			"ibc_no":              alloc.IBCNo,
			"target_product_code": alloc.TargetProductCode,
			"target_batch_no":     alloc.TargetBatchNo,
			"notes":               alloc.Notes,
		},
		"Supervisor menentukan alokasi produk untuk tangki",
	)

	return c.JSON(fiber.Map{"ok": true, "data": alloc})
}

// POST /api/v1/ibc/unallocate
func (h *AllocationHandler) Unallocate(c *fiber.Ctx) error {
	var req struct {
		IBCNo  string `json:"ibc_no"`
		Reason string `json:"reason"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	req.IBCNo = strings.TrimSpace(req.IBCNo)
	req.Reason = strings.TrimSpace(req.Reason)
	if req.IBCNo == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Nomor IBC wajib diisi"})
	}
	if req.Reason == "" {
		return c.Status(400).JSON(fiber.Map{"error": "Alasan pembatalan alokasi wajib diisi"})
	}

	ctx, cancel := context.WithTimeout(c.Context(), 3*time.Second)
	defer cancel()

	actor := actorFromClaims(c)
	if err := h.Repo.Unassign(ctx, req.IBCNo, req.Reason, actor); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	// AUDIT TRAIL
	_ = logAudit(ctx, h.DB, actor, c,
		"IBC_USAGE", "CANCEL_ALLOCATION", req.IBCNo, "MANUAL",
		fiber.Map{"status": "ALLOCATED"},
		fiber.Map{"status": "CANCELLED", "cancellation_reason": req.Reason},
		req.Reason,
	)

	return c.JSON(fiber.Map{"ok": true, "message": "Alokasi tangki berhasil dibatalkan"})
}
```

---

## 6. Langkah 3: Integrasi Dinamis ke Modul Monitoring Eksisting

Di handler [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go), tambahkan field alokasi pada query endpoint `/api/v1/ibc/usage`:

```sql
SELECT
  r.ibc_no,
  r.item_code,
  r.batch_no,
  r.weight_kg,
  r.status,
  r.cleaned,
  COALESCE(r.rank_no::text,'-') AS rank_label,
  r.usage_secs,
  r.exp_calculated AS exp_date,
  r.within_5_days,
  r.updated_at,
  a.swab_flag,
  a.avail_flag,
  -- Kolom Alokasi Baru:
  b.allocated_product_code,
  b.allocated_batch_no,
  b.allocated_by,
  b.allocation_notes,
  mp.badge_color AS allocated_color,
  mp.product_name AS allocated_product_name
FROM ranked r
LEFT JOIN ibc_usage_current b ON b.ibc_no = r.ibc_no
LEFT JOIN master_products mp ON mp.bulk_code = b.allocated_product_code
LEFT JOIN ibc_action_state a ON a.ibc_no = r.ibc_no
```

---

## 7. Langkah 4: Pengembangan Antarmuka Web (React + TypeScript)

### 7.1 Penambahan Tombol & Modal Alokasi di [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx)

1. **Kolom Baru pada Tabel IBC Usage:**
   * Ditambahkan kolom **"Alokasi Supervisor"** di antara kolom `Item Code` dan `Weight`.
   * Jika tangki sudah dialokasikan:
     ```tsx
     <div className="alloc-badge" style={{ borderColor: r.allocated_color || '#007bff' }}>
       <span className="alloc-tag" style={{ backgroundColor: r.allocated_color || '#007bff' }}>
         🎯 {r.allocated_product_code}
       </span>
       {r.allocated_batch_no && <span className="alloc-batch">Batch: {r.allocated_batch_no}</span>}
       {canEditMonitor && (
         <button className="alloc-clear-btn" title="Batalkan Alokasi" onClick={() => openCancelAlloc(r)}>
           ✕
         </button>
       )}
     </div>
     ```
   * Jika tangki masih kosong dan belum dialokasikan:
     ```tsx
     {canEditMonitor ? (
       <button className="btn-assign-sm" onClick={() => openAssignModal(r)}>
         + Alokasikan
       </button>
     ) : (
       <span className="muted">-</span>
     )}
     ```

2. **Modal Form: "ALOKASIKAN PRODUK KE IBC"**
   * Pilihan Dropdown Target Produk (mengambil dari API `/api/v1/products`).
   * Input Target Nomor Batch (opsional).
   * Input Catatan Khusus untuk Operator.
   * Tombol Simpan Alokasi.

---

## 8. Kepatuhan Regulasi Farmasi & Integritas Data (ALCOA+)

| Aspek Mutu CPOB | Penerapan pada Modul CRUD & Alokasi Supervisor |
| :--- | :--- |
| **Attributable** | Setiap alokasi tangki mencatat identitas Supervisor (`assigned_by`, timestamp). Jika alokasi dibatalkan, dicatat alasan pembatalannya (`cancellation_reason`). |
| **Pencegahan Kontaminasi Silang** | Supervisor dapat memastikan bahwa tangki yang baru dicuci dialokasikan khusus untuk formula yang kompatibel sebelum disentuh oleh operator. |
| **No Data Loss** | Master produk lama yang dinonaktifkan (`is_active = false`) tidak hilang dari basis data, sehingga dokumen riwayat audit di masa lalu tetap valid. |
| **Pemisahan Peran (RBAC)** | Operator hanya membaca arahan alokasi (`View Only`), sementara penetapan alokasi dan penambahan master produk dikontrol oleh Supervisor / Administrator (`Editor/Admin Role`). |

---

## 9. Panduan Pengujian & Checklist UAT (User Acceptance Testing)

| No | Skenario Pengujian | Hasil yang Diharapkan | Status |
|:---:| :--- | :--- |:---:|
| 1 | **Create Master Produk Baru** | Menambahkan produk `PEOM2` via web. Produk tersimpan dan muncul di katalog produk. | ⬜ |
| 2 | **Supervisor Alokasi Tangki** | Supervisor memilih tangki kosong `TK005`, menugaskan target `PEOM2`, Batch `26B01`. Data tersimpan. | ⬜ |
| 3 | **Verifikasi Tampilan Operator** | Operator membuka tabel IBC Usage. Tangki `TK005` menampilkan badge jelas: *"🎯 PEOM2 | Batch: 26B01"*. | ⬜ |
| 4 | **Batal Alokasi (Cancel)** | Supervisor membatalkan alokasi dengan alasan *"Perubahan jadwal produksi"*. Badge alokasi hilang dan log pembatalan tercatat di Audit Trail. | ⬜ |
| 5 | **Deteksi Pengisian Otomatis** | Tangki yang dialokasikan diisi bahan oleh operator (SCADA weight > 0). Alokasi otomatis diselesaikan (*completed*). | ⬜ |
| 6 | **Audit Trail Logging** | Memeriksa tabel Audit Trail. Tercatat aksi `ASSIGN_ALLOCATION` dan `CANCEL_ALLOCATION` dengan username aktor. | ⬜ |

---

*Dokumen ini merupakan spesifikasi arsitektur resmi yang menggabungkan Master Data Produk dan Alokasi Penugasan Tangki di PT. Bintang Toedjoe.*
