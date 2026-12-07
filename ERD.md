# ERD & KAMUS DATA BASIS DATA IBC CENTER

Dokumentasi teknis spesifikasi skema basis data PostgreSQL, kamus data (*data dictionary*), perbandingan skema migrasi terhadap produksi aktual, serta pemetaan relasi logis antarentitas untuk laporan proyek **IBC Center**.

---

## Diagram Hubungan Entitas (Entity-Relationship Diagram / ERD)

```mermaid
erDiagram
    %% Entitas Inti dan Master Data
    users {
        uuid id PK
        citext username UK
        text full_name
        text password_hash
        text role
        text area
        boolean created_by_md
        boolean is_active
        timestamptz created_at
        text user_group
        text email
        timestamptz last_login
    }

    master_products {
        serial id PK
        varchar bulk_code UK
        varchar minor_code
        varchar product_name
        boolean is_campaign
        int campaign_hold_hours
        varchar badge_color
        text description
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
        varchar created_by
        varchar updated_by
    }

    %% Status Realtime Tangki (State Tunggal per IBC)
    ibc_usage_current {
        text ibc_no PK
        text item_code
        text batch_no
        float8 weight_kg
        text status
        text cleaned
        timestamptz first_fill_at
        timestamptz exp_date
        timestamptz updated_at
        jsonb raw
        timestamptz last_clean_end_at
        text prev_item_code
        varchar allocated_product_code
        varchar allocated_batch_no
        varchar allocated_by
        timestamptz allocated_at
        text allocation_notes
    }

    ibc_action_state {
        text ibc_no PK
        text swab_flag
        text avail_flag
        timestamptz updated_at
    }

    ibc_clean_state {
        text ibc_no PK
        text last_seen_cleaned
        text last_seen_status
        float8 last_seen_weight
        text last_seen_item_code
        timestamptz cleaned_at_derived
        timestamptz updated_at
    }

    %% Transaksi & Riwayat (Banyak Baris per IBC)
    ibc_allocations {
        serial id PK
        varchar ibc_no
        varchar target_product_code
        varchar target_batch_no
        varchar assigned_by
        timestamptz assigned_at
        text notes
        varchar status
        varchar cancelled_by
        timestamptz cancelled_at
        text cancellation_reason
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    ibc_swab_history {
        bigint id PK
        text ibc_no
        text item_code
        date swab_date
        text remark
        timestamptz created_at
    }

    ibc_unavail_history {
        bigint id PK
        text ibc_no
        text item_code
        text status
        text remark
        timestamptz created_at
    }

    %% Audit & Integrasi
    audit_trail {
        bigserial id PK
        timestamptz occurred_at
        uuid actor_user_id FK
        text actor_username
        text module
        text entity_key
        text action
        text source
        jsonb before_value
        jsonb after_value
        text reason
        inet ip_address
        text user_agent
    }

    integration_tokens {
        text service_name PK
        text refresh_token
        timestamptz updated_at
        text access_token
    }

    ibc_meta {
        text key PK
        timestamptz ts
        timestamptz updated_at
    }

    raw_ibc_tank {
        bigint id PK
        jsonb payload
        timestamptz fetched_at
    }

    %% Hubungan Relasional Fisik (Dengan Foreign Key)
    users ||--o{ audit_trail : "actor_user_id (Physical FK)"

    %% Hubungan Relasional Logis (Dikelola di Layer Kode / Tanpa Foreign Key Fisik)
    ibc_usage_current ||--|| ibc_action_state : "ibc_no (Logical 1:1)"
    ibc_usage_current ||--|| ibc_clean_state : "ibc_no (Logical 1:1)"
    ibc_usage_current ||--o{ ibc_swab_history : "ibc_no (Logical 1:N)"
    ibc_usage_current ||--o{ ibc_unavail_history : "ibc_no (Logical 1:N)"
    ibc_usage_current ||--o{ ibc_allocations : "ibc_no (Logical 1:N)"

    master_products ||--o{ ibc_allocations : "bulk_code = target_product_code (Logical 1:N)"
    master_products ||--o{ ibc_usage_current : "bulk_code/minor_code = item_code (Logical 1:N)"
    users ||--o{ ibc_allocations : "username = assigned_by (Logical 1:N)"
```

---

# 1. SKEMA PRODUKSI

Berikut adalah spesifikasi detail per tabel dari skema aktual pada schema `public` database PostgreSQL produksi.

### 1.1 Tabel `public.users`
*Sumber: `users_backup.sql` / `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `UUID` | NOT NULL | `gen_random_uuid()` | **PRIMARY KEY** (`users_pkey`) |
| `username` | `public.citext` | NOT NULL | *tidak ada* | **UNIQUE** (`users_username_key`) |
| `full_name` | `TEXT` | NULL | *tidak ada* | Nama lengkap pengguna |
| `password_hash` | `TEXT` | NOT NULL | *tidak ada* | Hash bcrypt kredensial |
| `role` | `TEXT` | NOT NULL | `'operator'::text` | Peran RBAC (`administrator`, `operator`, `all_users`) |
| `area` | `TEXT` | NULL | *tidak ada* | Stasiun/area penempatan kerja |
| `created_by_md` | `BOOLEAN` | NOT NULL | `true` | Penanda pembuatan via impor/Master Data |
| `is_active` | `BOOLEAN` | NOT NULL | `true` | Status keaktifan akun pengguna |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pendaftaran akun |
| `user_group` | `TEXT` | NULL | *tidak ada* | Departemen pengguna |
| `email` | `TEXT` | NULL | *tidak ada* | Alamat surel |
| `last_login` | `TIMESTAMPTZ` | NULL | *tidak ada* | Stempel waktu login terakhir |

* **PRIMARY KEY:** `users_pkey` (`id`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** `users_username_key` (`username`)
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:**
  * `users_pkey` B-tree (`id`)
  * `users_username_key` B-tree (`username`)

---

### 1.2 Tabel `public.ibc_usage_current`
*Sumber: `ibc_center_backup.sql`, `deploy/db/004_prev_item_code.sql`, `deploy/db/005_master_products.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `ibc_no` | `TEXT` | NOT NULL | *tidak ada* | **PRIMARY KEY** (Nomor unik identitas tangki fisik) |
| `item_code` | `TEXT` | NULL | *tidak ada* | Kode formula/produk yang sedang dimuat |
| `batch_no` | `TEXT` | NULL | *tidak ada* | Nomor batch produksi |
| `weight_kg` | `DOUBLE PRECISION` | NULL | *tidak ada* | Bobot tangki terkini dari load cell SCADA |
| `status` | `TEXT` | NULL | *tidak ada* | Status proses telemetri SCADA |
| `cleaned` | `TEXT` | NULL | *tidak ada* | Status kebersihan (`Clean` / `Dirty`) |
| `first_fill_at` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu pengisian bahan pertama kali |
| `exp_date` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu kedaluwarsa masa campaign |
| `updated_at` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu telemetri terakhir diperbarui |
| `raw` | `JSONB` | NULL | *tidak ada* | Snapshot payload mentah SCADA per tangki |
| `last_clean_end_at` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu akhir pencucian dari Moduwash |
| `prev_item_code` | `TEXT` | NULL | *tidak ada* | Riwayat produk sebelum tangki dikosongkan |
| `allocated_product_code`| `VARCHAR(50)` | NULL | *tidak ada* | Target produk penugasan Supervisor |
| `allocated_batch_no` | `VARCHAR(50)` | NULL | *tidak ada* | Target batch penugasan Supervisor |
| `allocated_by` | `VARCHAR(50)` | NULL | *tidak ada* | Username Supervisor penugas alokasi |
| `allocated_at` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu alokasi ditetapkan |
| `allocation_notes` | `TEXT` | NULL | *tidak ada* | Catatan/instruksi khusus alokasi |

* **PRIMARY KEY:** `ibc_usage_current_pkey` (`ibc_no`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ada selain PK*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`ibc_no`)

---

### 1.3 Tabel `public.master_products`
*Sumber: `deploy/db/005_master_products.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `SERIAL` (INT4) | NOT NULL | `nextval('master_products_id_seq')` | **PRIMARY KEY** |
| `bulk_code` | `VARCHAR(50)` | NOT NULL | *tidak ada* | **UNIQUE** (`uq_master_products_bulk`) |
| `minor_code` | `VARCHAR(50)` | NULL | *tidak ada* | Pasangan kode bahan minor |
| `product_name` | `VARCHAR(150)` | NOT NULL | *tidak ada* | Nama produk / formula dagang |
| `is_campaign` | `BOOLEAN` | NOT NULL | `true` | Penanda kategori produk campaign |
| `campaign_hold_hours` | `INT` | NOT NULL | `120` | Batas toleransi masa campaign (jam) |
| `badge_color` | `VARCHAR(10)` | NOT NULL | `'#62bcc8'` | Warna solid identifikasi UI (HEX) |
| `description` | `TEXT` | NULL | *tidak ada* | Catatan formulasi R&D |
| `is_active` | `BOOLEAN` | NOT NULL | `true` | Status keaktifan produk |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pendaftaran produk |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pembaruan formula |
| `created_by` | `VARCHAR(50)` | NULL | `'system'` | Aktor pembuat record |
| `updated_by` | `VARCHAR(50)` | NULL | `'system'` | Aktor pengubah record |

* **PRIMARY KEY:** `master_products_pkey` (`id`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** `uq_master_products_bulk` (`bulk_code`)
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:**
  * `master_products_pkey` B-tree (`id`)
  * `uq_master_products_bulk` B-tree (`bulk_code`)
  * `idx_master_products_active` B-tree (`is_active`)
  * `idx_master_products_campaign` B-tree (`is_campaign`) WHERE `is_active = true`

---

### 1.4 Tabel `public.ibc_allocations`
*Sumber: `deploy/db/005_master_products.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `SERIAL` (INT4) | NOT NULL | `nextval('ibc_allocations_id_seq')` | **PRIMARY KEY** |
| `ibc_no` | `VARCHAR(50)` | NOT NULL | *tidak ada* | Nomor tangki target alokasi |
| `target_product_code` | `VARCHAR(50)` | NOT NULL | *tidak ada* | Kode produk yang ditugaskan |
| `target_batch_no` | `VARCHAR(50)` | NULL | *tidak ada* | Rencana batch penugasan |
| `assigned_by` | `VARCHAR(50)` | NOT NULL | *tidak ada* | Username Supervisor pembuat alokasi |
| `assigned_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu penetapan alokasi |
| `notes` | `TEXT` | NULL | *tidak ada* | Instruksi alokasi untuk operator |
| `status` | `VARCHAR(20)` | NOT NULL | `'ALLOCATED'` | Status alokasi |
| `cancelled_by` | `VARCHAR(50)` | NULL | *tidak ada* | Username pembatal alokasi |
| `cancelled_at` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu pembatalan |
| `cancellation_reason` | `TEXT` | NULL | *tidak ada* | Alasan pembatalan tertulis |
| `completed_at` | `TIMESTAMPTZ` | NULL | *tidak ada* | Waktu otomatis alokasi selesai |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pembuatan data |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pembaruan data |

* **PRIMARY KEY:** `ibc_allocations_pkey` (`id`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ditemukan*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:**
  * `ibc_allocations_pkey` B-tree (`id`)
  * `idx_ibc_allocations_ibc` B-tree (`ibc_no`)
  * `idx_ibc_allocations_active` B-tree (`status`) WHERE `status = 'ALLOCATED'`

---

### 1.5 Tabel `public.audit_trail`
*Sumber: `deploy/db/003_audit_trail.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `BIGSERIAL` (INT8) | NOT NULL | `nextval('audit_trail_id_seq')` | **PRIMARY KEY** |
| `occurred_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu peristiwa terjadi |
| `actor_user_id` | `UUID` | NULL | *tidak ada* | **FOREIGN KEY** $\rightarrow$ `users(id)` |
| `actor_username` | `TEXT` | NULL | *tidak ada* | Username pelaksana aksi |
| `module` | `TEXT` | NOT NULL | *tidak ada* | Modul sistem |
| `entity_key` | `TEXT` | NULL | *tidak ada* | Kunci identifier entitas target |
| `action` | `TEXT` | NOT NULL | *tidak ada* | Kode aksi sistem |
| `source` | `TEXT` | NOT NULL | *tidak ada* | Sumber pemicu (`MANUAL`/`SYSTEM`) |
| `before_value` | `JSONB` | NULL | *tidak ada* | Snapshot nilai sebelum perubahan |
| `after_value` | `JSONB` | NULL | *tidak ada* | Snapshot nilai sesudah perubahan |
| `reason` | `TEXT` | NULL | *tidak ada* | Alasan tindakan (GxP requirement) |
| `ip_address` | `INET` | NULL | *tidak ada* | Alamat IP klien |
| `user_agent` | `TEXT` | NULL | *tidak ada* | String User-Agent peramban |

* **PRIMARY KEY:** `audit_trail_pkey` (`id`)
* **FOREIGN KEY:** `actor_user_id` REFERENCES `public.users(id)`
  * `ON DELETE`: `NO ACTION`
  * `ON UPDATE`: `NO ACTION`
* **UNIQUE CONSTRAINT:** *tidak ditemukan*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:**
  * `audit_trail_pkey` B-tree (`id`)
  * `idx_audit_trail_time` B-tree (`occurred_at DESC`)
  * `idx_audit_trail_entity` B-tree (`entity_key`)
  * `idx_audit_trail_actor` B-tree (`actor_username`)
  * `idx_audit_trail_module` B-tree (`module`)

---

### 1.6 Tabel `public.ibc_clean_state`
*Sumber: `api/internal/http/ibc_handlers.go`, `ibc-center-fetch/main.go`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `ibc_no` | `TEXT` | NOT NULL | *tidak ada* | **PRIMARY KEY** (Nomor tangki) |
| `last_seen_cleaned` | `TEXT` | NULL | *tidak ada* | Nilai cleaned terakhir terbaca |
| `last_seen_status` | `TEXT` | NULL | *tidak ada* | Status proses terakhir terbaca |
| `last_seen_weight` | `DOUBLE PRECISION`| NULL | *tidak ada* | Bobot terakhir terbaca |
| `last_seen_item_code`| `TEXT` | NULL | *tidak ada* | Item code terakhir terbaca |
| `cleaned_at_derived` | `TIMESTAMPTZ` | NULL | *tidak ada* | Baseline waktu bersih (Clean Hold) |
| `updated_at` | `TIMESTAMPTZ` | NULL | `NOW()` | Waktu sinkronisasi terakhir |

* **PRIMARY KEY:** `ibc_clean_state_pkey` (`ibc_no`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ada selain PK*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`ibc_no`)

---

### 1.7 Tabel `public.ibc_action_state`
*Sumber: `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `ibc_no` | `TEXT` | NOT NULL | *tidak ada* | **PRIMARY KEY** (Nomor tangki) |
| `swab_flag` | `TEXT` | NOT NULL | `'N'::text` | Indikator swab (`'N'`, `'Y'`) |
| `avail_flag` | `TEXT` | NOT NULL | `'OK'::text` | Indikator kesiapan fisik (`'OK'`, `'NOK'`)|
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu update terakhir |

* **PRIMARY KEY:** `ibc_action_state_pkey` (`ibc_no`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ada selain PK*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`ibc_no`)

---

### 1.8 Tabel `public.ibc_swab_history`
*Sumber: `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `BIGINT` (INT8) | NOT NULL | `nextval('ibc_swab_history_id_seq')` | **PRIMARY KEY** |
| `ibc_no` | `TEXT` | NOT NULL | *tidak ada* | Nomor tangki yang diuji swab |
| `item_code` | `TEXT` | NULL | *tidak ada* | Produk terkait saat swab |
| `swab_date` | `DATE` | NOT NULL | *tidak ada* | Tanggal pelaksanaan uji swab |
| `remark` | `TEXT` | NULL | *tidak ada* | Catatan hasil uji swab |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pencatatan sistem |

* **PRIMARY KEY:** `ibc_swab_history_pkey` (`id`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ditemukan*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`id`)

---

### 1.9 Tabel `public.ibc_unavail_history`
*Sumber: `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `BIGINT` (INT8) | NOT NULL | `nextval('ibc_unavail_history_id_seq')`| **PRIMARY KEY** |
| `ibc_no` | `TEXT` | NOT NULL | *tidak ada* | Nomor tangki yang dilaporkan |
| `item_code` | `TEXT` | NULL | *tidak ada* | Produk terkait saat dilaporkan |
| `status` | `TEXT` | NOT NULL | *tidak ada* | Status kesiapan (`'NOK'` / `'OK'`) |
| `remark` | `TEXT` | NULL | *tidak ada* | Keterangan kerusakan/perbaikan |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pencatatan sistem |

* **PRIMARY KEY:** `ibc_unavail_history_pkey` (`id`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ditemukan*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`id`)

---

### 1.10 Tabel `public.integration_tokens`
*Sumber: `deploy/db/002_integrations_tokens.sql`, `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `service_name` | `TEXT` | NOT NULL | *tidak ada* | **PRIMARY KEY** (`batch_reporter`) |
| `refresh_token` | `TEXT` | NOT NULL | *tidak ada* | Token refresh integrasi SCADA |
| `access_token` | `TEXT` | NULL | *tidak ada* | Token akses JWT aktif |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pembaruan token |

* **PRIMARY KEY:** `integration_tokens_pkey` (`service_name`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ada selain PK*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`service_name`)

---

### 1.11 Tabel `public.ibc_meta`
*Sumber: `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `key` | `TEXT` | NOT NULL | *tidak ada* | **PRIMARY KEY** (Kunci konfigurasi) |
| `ts` | `TIMESTAMPTZ` | NULL | *tidak ada* | Timestamp parameter sistem |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu pembaruan terakhir |

* **PRIMARY KEY:** `ibc_meta_pkey` (`key`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ada selain PK*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`key`)

---

### 1.12 Tabel `public.raw_ibc_tank`
*Sumber: `ibc_center_backup.sql`*

| Nama Kolom | Tipe Data | Nullable | Nilai Default | Keterangan / Constraint |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `BIGINT` (INT8) | NOT NULL | `nextval('raw_ibc_tank_id_seq')` | **PRIMARY KEY** |
| `payload` | `JSONB` | NOT NULL | *tidak ada* | Payload mentah dari API SCADA |
| `fetched_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()` | Waktu penarikan data |

* **PRIMARY KEY:** `raw_ibc_tank_pkey` (`id`)
* **FOREIGN KEY:** *tidak ditemukan*
* **UNIQUE CONSTRAINT:** *tidak ditemukan*
* **CHECK / ENUM:** *tidak ditemukan*
* **Index:** B-tree (`id`)

---

### 1.13 Tabel Draft Migrasi Saja (Tidak Aktif di Kode): `sessions` dan `audit_logs`
*Sumber: `deploy/db/001_users.sql` (Hanya ada di skrip migrasi awal, tidak ditemukan di database produksi)*

* **`sessions`:** `id BIGSERIAL PRIMARY KEY`, `user_id INT NOT NULL REFERENCES users(id)`, `jwt_id TEXT NOT NULL`, `ip TEXT`, `ua TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `revoked_at TIMESTAMPTZ`.
* **`audit_logs`:** `id BIGSERIAL PRIMARY KEY`, `user_id INT REFERENCES users(id)`, `action TEXT NOT NULL`, `path TEXT`, `at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `meta_json JSONB`.

---

# 2. SELISIH MIGRASI DAN PRODUKSI

Perbandingan antara berkas migrasi `deploy/db/001..005` dengan skema produksi aktual:

| Entitas / Kolom | Definisi di Berkas Migrasi (`deploy/db/*.sql`) | Skema Aktual di Produksi (`*.sql` / Database) | Versi yang Dipakai Kode Saat Ini | Penjelasan Detail & Analisis Dampak |
| :--- | :--- | :--- | :--- | :--- |
| **`users.id`** | `SERIAL PRIMARY KEY` (Integer autoincrement) di `001_users.sql` | `UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY` | **Versi Produksi (UUID)** | Seluruh model Go (`model.User.ID string`), ekstraksi JWT claims (`UserID string`), dan FK di `audit_trail.actor_user_id (UUID)` mengikat ke tipe UUID. Skrip `001_users.sql` adalah draf awal yang tidak diimplementasikan. |
| **`users.username`** | `TEXT NOT NULL UNIQUE` (case-sensitive) di `001_users.sql` | `public.citext NOT NULL UNIQUE` (case-insensitive) | **Versi Produksi (`citext`)** | Ekstensi PostgreSQL `citext` mencegah duplikasi username akibat variasi huruf besar/kecil. Kode Go melakukan `lower(username) = lower($1)`. |
| **`users.full_name`** | Kolom bernama `fullname TEXT NOT NULL` di `001_users.sql` | Kolom bernama `full_name TEXT NULL` di `users_backup.sql` | **Versi Produksi (`full_name`)** | Kode Go pada `user_repo.go:45` mengeksekusi `SELECT full_name ...`. Kueri akan gagal (*column fullname does not exist*) jika skema `001_users.sql` yang diterapkan. |
| **Departemen Pengguna**| Kolom bernama `department TEXT` di `001_users.sql` | Kolom bernama `user_group TEXT` di `users_backup.sql` | **Versi Produksi (`user_group`)** | Kode Go pada `user_repo.go:48` mengeksekusi `COALESCE(user_group, '') AS user_group`. |
| **Area Kerja Pengguna**| *tidak ditemukan* (tidak ada kolom `area` di `001_users.sql`) | Kolom `area TEXT` tersedia di produksi | **Versi Produksi (`area`)** | Layer autentikasi `user_repo.go:21` memetakan hak akses role berdasarkan nilai kolom `area`. |
| **Audit Penanda MD** | *tidak ditemukan* di `001_users.sql` | `created_by_md BOOLEAN DEFAULT true` | **Versi Produksi (`created_by_md`)** | Digunakan pada skrip impor data personil `import_users.go`. |
| **Waktu Login Pengguna**| `last_login_at TIMESTAMPTZ` di `001_users.sql` | `last_login TIMESTAMPTZ` (tanpa `_at`) | **Versi Produksi (`last_login`)** | Kode Go pada `user_repo.go:270` mengeksekusi `UPDATE users SET last_login = now()`. |
| **Tabel `sessions`** | Didefinisikan di `001_users.sql` dengan FK ke `users.id` (INT) | *tidak ditemukan* di database produksi | **Tidak Dipakai (Legacy Draft)** | Sistem beralih ke arsitektur stateless token JWT + HTTP-Only Cookie tanpa tabel penyimpanan sesi di database. |
| **Tabel `audit_logs`** | Didefinisikan di `001_users.sql` dengan FK ke `users.id` (INT) | *tidak ditemukan* di database produksi | **Tidak Dipakai (Legacy Draft)** | Digantikan sepenuhnya oleh tabel `audit_trail` (`003_audit_trail.sql`) berstandar kepatuhan GxP / ALCOA+. |
| **`integration_tokens.access_token`** | *tidak ditemukan* di `002_integrations_tokens.sql` (hanya `refresh_token`) | Kolom `access_token TEXT` tersedia di produksi | **Versi Produksi (`access_token`)** | Worker ingestion `ibc-center-fetch/main.go:50` aktif melakukan `SELECT access_token, refresh_token ...`. |
| **`audit_trail.actor_user_id`** | Didefinisikan sebagai `UUID NULL REFERENCES public.users(id)` | Bertipe `UUID NULL REFERENCES public.users(id)` | **Versi Produksi (`UUID`)** | Membuktikan bahwa berkas `003_audit_trail.sql` sinkron dengan `users.id` versi produksi (`UUID`), bukan versi draf `001_users.sql` (`SERIAL`). |
| **`ibc_clean_state.last_seen_item_code`** | *tidak ditemukan* di berkas `deploy/db/` | Ditambahkan di produksi via `ALTER TABLE` | **Versi Produksi (Kode Go)** | Dieksekusi otomatis secara runtime oleh `ibc_handlers.go:145` dan `main.go:485`. |
| **`ibc_usage_current.prev_item_code`** | Ditambahkan melalui `004_prev_item_code.sql` | Kolom `prev_item_code TEXT` aktif | **Versi `004` & Kode Go** | Menahan status notifikasi agar tidak keliru memunculkan `Wait` saat SCADA mengosongkan item code di sela batch. |

---

# 3. PEMAKAIAN TABEL

Status keterbacaan, penulisan, dan siklus hidup seluruh tabel dalam sistem:

| Nama Tabel | Operasi Baca (*Read*) | Operasi Tulis (*Write*) | Komponen / File Pelaksana | Status Siklus Hidup |
| :--- | :---: | :---: | :--- | :--- |
| **`users`** | Ya | Ya | **API Read:** `user_repo.go` (`FindByUsername`, `FindByUsernameAndPassword`, `FindByID`, `ListUsers`), `auth_handlers.go` (`Login`, `Refresh`).<br>**API Write:** `user_repo.go` (`CreateUser`, `SetActive`, `UpdateLastLogin`), `admin_user.go` (`CreateUser`, `UpdateStatus`), `import_users.go`. | **Aktif** |
| **`sessions`** | Tidak | Tidak | *tidak ditemukan* di kode manapun. | **Legacy (Sisa Draft)** |
| **`audit_logs`** | Tidak | Tidak | *tidak ditemukan* di kode manapun. | **Legacy (Sisa Draft)** |
| **`audit_trail`** | Ya | Ya | **API Read:** `audit_handlers.go` (`ListAuditTrail`, `GetAuditTrailDetail`, `ExportAuditTrail`).<br>**API Write:** `audit_helpers.go` (`logAudit` dipanggil lintas modul saat login, user CRUD, swab, alokasi, dll.). | **Aktif** |
| **`integration_tokens`** | Ya | Ya | **Worker Fetch Read:** `ibc-center-fetch/main.go:50` (`loadToken`).<br>**Worker Fetch Write:** `ibc-center-fetch/main.go:65, 176, 246` (`refreshTokenIfNeeded`, `login`). | **Aktif** |
| **`ibc_usage_current`** | Ya | Ya | **API Read:** `ibc_handlers.go` (`Usage`, `Cleaning`, `Dashboard`, `Export`).<br>**API Write:** `allocation_repo.go` (`Assign`, `Unassign`), `ibc_handlers.go` (auto-complete).<br>**Worker Fetch Write:** `ibc-center-fetch/main.go:405` (`upsertUsageCurrent`). | **Aktif** |
| **`ibc_clean_state`** | Ya | Ya | **API Read/Write:** `ibc_handlers.go` (`syncCleanState`, `Cleaning`, `Dashboard`).<br>**Worker Fetch Write:** `ibc-center-fetch/main.go:491` (`syncCleanState`). | **Aktif** |
| **`ibc_action_state`** | Ya | Ya | **API Read:** `ibc_handlers.go` (`Usage`, `RecordSwab`, `RecordUnavailable`).<br>**API Write:** `ibc_handlers.go` (`RecordSwab`, `RecordUnavailable`, auto-reset swab saat bobot $> 0.05$). | **Aktif** |
| **`ibc_swab_history`** | Ya | Ya | **API Read:** `ibc_handlers.go` (`ListSwabHistory`).<br>**API Write:** `ibc_handlers.go` (`RecordSwab`, `UpdateSwabHistory`, `DeleteSwabHistory`). | **Aktif** |
| **`ibc_unavail_history`**| Ya | Ya | **API Read:** `ibc_handlers.go` (`ListUnavailHistory`, `UnavailHistory`).<br>**API Write:** `ibc_handlers.go` (`RecordUnavailable`, `UpdateUnavailHistory`, `DeleteUnavailHistory`). | **Aktif** |
| **`ibc_meta`** | Ya | Ya | **API Read/Write:** `api/internal/ibc/store.go:37, 52` (`GetCleanHoldBaseline`, `SetCleanHoldBaseline`). | **Aktif** |
| **`raw_ibc_tank`** | Tidak | Ya | **API:** Tidak dibaca secara langsung.<br>**Worker Fetch Write:** `ibc-center-fetch/main.go:345` (penyimpanan arsip data mentah SCADA per siklus fetch). | **Aktif (Arsip)** |
| **`master_products`** | Ya | Ya | **API Read:** `product_repo.go` (`ListProducts`, `GetByID`, `GetCampaignCodes`), `ibc_handlers.go` (pengecekan campaign & JOIN alokasi).<br>**API Write:** `product_repo.go` (`Create`, `Update`, `SetStatus`). | **Aktif** |
| **`ibc_allocations`** | Ya | Ya | **API Read:** `allocation_repo.go` (`GetActiveByIBC`, `ListAllocations`).<br>**API Write:** `allocation_repo.go` (`Assign`, `Unassign`), `ibc_handlers.go` (auto-complete alokasi). | **Aktif** |

---

# 4. RELASI LOGIS TANPA FOREIGN KEY

Pada basis data produksi, integritas relasi antar-entitas mayoritas dijamin di tingkat **aplikasi (*software-managed*)** tanpa konstrain fisik `FOREIGN KEY` PostgreSQL:

| Tabel Asal & Kolom | Tabel Tujuan & Kolom | Kardinalitas | Bukti Lokasi di Kode Sumber | Indikator Riwayat (*History Indicator*) |
| :--- | :--- | :---: | :--- | :--- |
| `ibc_swab_history.ibc_no` | `ibc_usage_current.ibc_no` | **1 : N** | `ibc_handlers.go:500` (`INSERT INTO ibc_swab_history`), `ibc_handlers.go:934` (`WHERE ibc_no = $1`), `ibc_handlers.go:1093` (`COUNT(*) ... WHERE ibc_no = $1`). | **Ada (Riwayat):** Satu tangki memiliki banyak baris historis hasil uji swab (`swab_date`, `created_at`, `remark`). |
| `ibc_unavail_history.ibc_no`| `ibc_usage_current.ibc_no` | **1 : N** | `ibc_handlers.go:638` (`INSERT INTO ibc_unavail_history`), `ibc_handlers.go:566` (`WHERE ibc_no = $1`), `ibc_handlers.go:688` (`ORDER BY created_at DESC`). | **Ada (Riwayat):** Satu tangki memiliki banyak baris historis kerusakan/perbaikan (`status`, `remark`, `created_at`). |
| `ibc_allocations.ibc_no` | `ibc_usage_current.ibc_no` | **1 : N** | `allocation_repo.go:38` (`UPDATE ... WHERE ibc_no = $1 AND status = 'ALLOCATED'`), `allocation_repo.go:49` (`INSERT INTO ibc_allocations`), `allocation_repo.go:62` (`UPDATE ibc_usage_current`). | **Ada (Riwayat):** Satu tangki memiliki banyak baris alokasi historis (`ALLOCATED`, `COMPLETED`, `CANCELLED`). |
| `ibc_action_state.ibc_no` | `ibc_usage_current.ibc_no` | **1 : 1** | `ibc_handlers.go:524` (`ON CONFLICT (ibc_no) DO UPDATE SET swab_flag = 'Y'`), `ibc_handlers.go:662` (`ON CONFLICT (ibc_no) DO UPDATE SET avail_flag = $2`). | **Tidak (State Tunggal):** Hanya memegang 1 baris nilai toggle aktif per tangki. |
| `ibc_clean_state.ibc_no` | `ibc_usage_current.ibc_no` | **1 : 1** | `ibc_handlers.go:150-164` (`INSERT ... SELECT u.ibc_no ... ON CONFLICT (ibc_no) DO UPDATE`), `ibc_handlers.go:1177` (`LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no`). | **Tidak (State Tunggal):** Hanya memegang 1 baris baseline kebersihan per tangki. |
| `ibc_allocations.target_product_code` | `master_products.bulk_code` | **N : 1** | `allocation_repo.go:127, 158` (`LEFT JOIN master_products mp ON mp.bulk_code = a.target_product_code`), `ibc_handlers.go:248`. | **Tidak:** Relasi pencocokan string kode formula ruah. |
| `ibc_allocations.assigned_by` | `users.username` | **N : 1** | `allocation_handlers.go:48–53` (`actorName := actor.Username ... Repo.Assign`), `allocation_repo.go:48`. | **Tidak:** String username Supervisor pencatat alokasi. |
| `ibc_allocations.cancelled_by`| `users.username` | **N : 1** | `allocation_handlers.go:98–103` (`actorName := actor.Username ... Repo.Unassign`), `allocation_repo.go:93` (`SET cancelled_by = $1`). | **Tidak:** String username Supervisor pembatal alokasi. |
| `ibc_usage_current.allocated_product_code` | `master_products.bulk_code` / `minor_code` | **N : 1** | `ibc_handlers.go:248` (`LEFT JOIN master_products mp ON (UPPER(mp.bulk_code) = UPPER(u.allocated_product_code) OR UPPER(COALESCE(mp.minor_code, '')) = UPPER(u.allocated_product_code))`). | **Tidak:** Relasi pencocokan visual warna badge alokasi. |
| `ibc_usage_current.item_code` | `master_products.bulk_code` / `minor_code` | **N : 1** | `ibc_handlers.go:62–64` (`SELECT UPPER(bulk_code) ... FROM master_products`), `ibc_handlers.go:1342` (`isCampaignCode(itemCode)`). | **Tidak:** Validasi apakah item code SCADA masuk kategori campaign. |
| `audit_trail.entity_key` | Polimorfik: `ibc_usage_current.ibc_no`, `master_products.bulk_code`, `users.username` | **N : 1** | `admin_user.go:117` (`u.Username`), `allocation_handlers.go:60` (`req.IBCNo`), `product_handlers.go:114` (`result.BulkCode`). | **Ada (Riwayat):** Deretan catatan log audit pada entitas terkait. |

---

# 5. KUNCI DAN IDENTITAS

Klasifikasi tabel berdasarkan siklus hidup per tangki (*State* vs *History*) serta integrasi identitas UUID pengguna:

| Nama Tabel | Tipe Identitas Per Tangki IBC | Penjelasan Granularitas & Desain Relasi |
| :--- | :--- | :--- |
| **`ibc_usage_current`** | **Baris Tunggal (State)** | Menyimpan kondisi operasional *saat ini* dari SCADA. Setiap tangki fisik hanya memiliki tepat satu baris data (Primary Key `ibc_no`). |
| **`ibc_clean_state`** | **Baris Tunggal (State)** | Menyimpan stempel waktu kebersihan derived *terkini* untuk timer 14 hari. Menggunakan Primary Key `ibc_no` (`ON CONFLICT DO UPDATE`). |
| **`ibc_action_state`** | **Baris Tunggal (State)** | Menyimpan status toggle cepat *terkini* (`swab_flag` dan `avail_flag`). Menggunakan Primary Key `ibc_no`. |
| **`ibc_swab_history`** | **Banyak Baris (History)** | Merekam setiap kali uji usap dilakukan pada tangki. Satu nomor tangki memiliki deretan rekaman pengujian sepanjang masa pakainya (PK `id`). |
| **`ibc_unavail_history`**| **Banyak Baris (History)** | Merekam setiap kali status kerusakan/kesiapan dilaporkan. Satu nomor tangki memiliki deretan rekaman riwayat kerusakan dan perbaikan (PK `id`). |
| **`ibc_allocations`** | **Banyak Baris (History)** | Merekam riwayat transaksi penugasan produk/batch oleh Supervisor. Satu nomor tangki memiliki banyak baris historis (`ALLOCATED`, `COMPLETED`, `CANCELLED`). |
| **`master_products`** | **Bukan Tangki (Master Data)** | Master katalog formula produk obat (PK `id`, Unique `bulk_code`). |
| **`users`** | **Bukan Tangki (Master Identitas)** | Master identitas personil pengguna sistem dengan Primary Key bertipe native `UUID`. |
| **`audit_trail`** | **Banyak Baris (Log Historis)** | Rekam jejak kepatuhan GxP global seluruh modul sistem. |
| **`raw_ibc_tank`** | **Banyak Baris (Log Telemetri)** | Penampung seluruh rekaman mentah telemetri SCADA/IoT dari waktu ke waktu. |
| **`integration_tokens`** | **Baris Tunggal (Konfigurasi)** | Token otorisasi integrasi per nama layanan (PK `service_name`). |
| **`ibc_meta`** | **Baris Tunggal (Konfigurasi)** | Parameter sistem terisolasi per kata kunci konfigurasi (PK `key`). |

### Mekanisme Penggunaan `users.id` (UUID) pada `audit_trail.actor_user_id`:
1. **Penerbitan Token:** Saat pengguna login sukses (`auth_handlers.go:87`), sistem memasukkan `users.id` bertipe UUID string ke dalam klaim token JWT `sub` (`RegisteredClaims.Subject`).
2. **Ekstraksi Sesi:** Setiap pemanggilan API terlindungi middleware `JWTAuth()`, token didekripsi dan objek klaim disimpan pada context fiber (`c.Locals("claims")`).
3. **Penyusunan Objek Aktor:** Fungsi `actorFromClaims(c)` pada `audit_helpers.go:21` memetakan nilai klaim `cl.UserID` ke dalam struct `AuditActor.UserID`.
4. **Penyimpanan Database:** Fungsi `logAudit()` pada `audit_helpers.go:76` mengeksekusi perintah SQL:
   ```sql
   INSERT INTO audit_trail (actor_user_id, ...) VALUES (NULLIF($1, '')::uuid, ...)
   ```
   * Jika request terotentikasi, string UUID dikonversi menjadi tipe data native PostgreSQL `UUID` dan divalidasi oleh konstrain fisik **Foreign Key** `REFERENCES public.users(id)`.
   * Jika request unauthenticated (misalnya aksi `LOGIN_FAILED` dengan username salah), string `actor.UserID` bernilai kosong `""`, sehingga fungsi `NULLIF($1, '')` menghasilkan `NULL` dan tidak memicu pelanggaran konstrain Foreign Key.

---

# 6. DAFTAR NILAI

Daftar lengkap nilai yang diterima pada kolom bertipe teks terbatas, membedakan antara nilai yang aktif dioperasikan di kode program (*runtime*) versus nilai yang hanya disebut pada komentar/dokumentasi:

| Kolom Teks Terbatas | Nilai yang Benar-Benar Dipakai Kode | Lokasi Pembuktian di Kode Sumber | Nilai yang Hanya Disebut di Komentar / Draf Migrasi | Lokasi Komentar |
| :--- | :--- | :--- | :--- | :--- |
| **`users.role`** | 1. `"administrator"`<br>2. `"operator"`<br>3. `"all_users"` | • `user_repo.go:21–38` (`mapRoleFromArea`)<br>• `role.go:9–12` (`RoleAdmin`, `RoleOperator`, `RoleAllUsers`)<br>• `authz.go:16`<br>• `Shell.tsx:34–38` | • `"IT_ADMIN"`<br>• `"OPERATOR_MODUWASH_CR"`<br>• `"USER"` | • `deploy/db/001_users.sql:9` *(komentar draf awal)* |
| **`ibc_allocations.status`** | 1. `'ALLOCATED'`<br>2. `'COMPLETED'`<br>3. `'CANCELLED'` | • `allocation_repo.go:49` (`'ALLOCATED'`)<br>• `allocation_repo.go:196` & `ibc_handlers.go:431` (`'COMPLETED'`)<br>• `allocation_repo.go:34, 92` (`'CANCELLED'`) | • `'IN_PROCESS'` | • `deploy/db/005_master_products.sql:53`<br>• `model/allocation.go:13` *(tidak pernah ditulis oleh kode)* |
| **`ibc_action_state.swab_flag`** | 1. `'N'`<br>2. `'Y'` | • `ibc_handlers.go:421` (`swab_flag = 'N'`)<br>• `ibc_handlers.go:523` (`swab_flag = 'Y'`)<br>• `ibc_handlers.go:391` | *tidak ada* | *seluruh nilai aktif dipakai* |
| **`ibc_action_state.avail_flag`** | 1. `'OK'`<br>2. `'NOK'` | • `ibc_handlers.go:523, 611` (`'OK'`)<br>• `ibc_handlers.go:609–611` (`'NOK'`)<br>• `IBCUsage.tsx:793` | *tidak ada* | *seluruh nilai aktif dipakai* |
| **`audit_trail.source`** | 1. `"MANUAL"` | • `auth_handlers.go:50, 65, 81`<br>• `admin_user.go:117, 182`<br>• `allocation_handlers.go:60, 109`<br>• `ibc_handlers.go:509, 647`<br>• `product_handlers.go:114, 191, 249` | • `"SYSTEM"` | • `deploy/db/003_audit_trail.sql:11`<br>• `Project.md:444` *(saat ini seluruh kueri menyuplai literal `"MANUAL"`)* |
| **`audit_trail.module`** | 1. `"AUTH"`<br>2. `"USER"`<br>3. `"IBC_USAGE"`<br>4. `"MASTER_PRODUCT"` | • `auth_handlers.go:50, 81`<br>• `admin_user.go:117, 182`<br>• `allocation_handlers.go:60, 109`<br>• `ibc_handlers.go:509, 647`<br>• `product_handlers.go:114, 191` | • `"CLEANING"` | • `Audit.tsx:94`<br>• `BUG REPORT IBC.md:391` *(opsi filter UI, belum ada trigger penulisan dari backend)* |
| **`audit_trail.action`** | 1. `"LOGIN_FAILED"`<br>2. `"LOGIN_SUCCESS"`<br>3. `"CREATE_USER"`<br>4. `"ENABLE_USER"`<br>5. `"DISABLE_USER"`<br>6. `"ASSIGN_ALLOCATION"`<br>7. `"CANCEL_ALLOCATION"`<br>8. `"RECORD_SWAB"`<br>9. `"UPDATE_SWAB_HISTORY"`<br>10. `"DELETE_SWAB_HISTORY"`<br>11. `"RECORD_UNAVAILABLE"`<br>12. `"UPDATE_UNAVAILABLE_HISTORY"`<br>13. `"DELETE_UNAVAILABLE_HISTORY"`<br>14. `"ACTION_SET"`<br>15. `"CREATE_PRODUCT"`<br>16. `"UPDATE_PRODUCT"`<br>17. `"DISCONTINUE_PRODUCT"`<br>18. `"REACTIVATE_PRODUCT"` | • `auth_handlers.go:50, 81`<br>• `admin_user.go:117, 175, 177`<br>• `allocation_handlers.go:60, 109`<br>• `ibc_handlers.go:509, 533, 647, 772, 860, 1028, 1080`<br>• `product_handlers.go:114, 191, 241, 244` | • `"LOGOUT"`<br>• `"UPDATE_SWAB"`<br>• `"CREATE_UNAVAIL"`<br>• `"UPDATE_UNAVAIL"` | • `BUG REPORT IBC.md:391` *(audit logout belum diimplementasikan)*<br>• `Project.md:447` *(hanya nama ringkasan pada teks bab laporan)* |

