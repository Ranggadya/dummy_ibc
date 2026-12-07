# 📋 Rencana Teknis Penambahan Fitur History Item Code Sebelumnya (Cleaning IBC)

Dokumen ini berisi spesifikasi teknis, rancangan arsitektur, skrip migrasi database, perubahan kode pada setiap komponen sistem, serta panduan pengujian dan *deployment* untuk penambahan fitur **History Item Code Sebelumnya (`prev_item_code`)** pada halaman **Cleaning IBC**.

> [!IMPORTANT]
> **STATUS DOKUMEN: PROPOSAL / DALAM TAHAP INVESTIGASI & VALIDASI SCADA (BELUM FINAL / ON HOLD)**
> 
> Rencana teknis ini **belum dijadikan keputusan final** dan **tidak ada perubahan kode aplikasi yang dieksekusi** terlebih dahulu. 
> 
> Saat ini sedang dilakukan investigasi terhadap perilaku data aktual dari **Batch Reporter / SCADA**:
> 1. **Pertanyaan Validasi:** Apakah status `cleaned` dari Batch Reporter sebenarnya **sudah valid secara otomatis** (langsung berubah menjadi `Dirty` setelah produk non-campaign selesai diproses / tangki kosong)?
> 2. **Skenario A (Jika SCADA sudah otomatis `Dirty`):** Sistem IBC Center **tidak perlu** membuat logika pengecekan atau *workaround* manual untuk non-campaign, karena cukup mengandalkan status `cleaned` SCADA sebagai *Single Source of Truth*.
> 3. **Skenario B (Jika SCADA terbukti masih mengirim `Clean` pada non-campaign kosong):** Barulah rencana penambahan dan evaluasi `prev_item_code` ini akan dieksekusi.
> 
> *Catatan: Seluruh kode program tetap dibiarkan as-is tanpa modifikasi sampai hasil investigasi Batch Reporter selesai divalidasi.*

---

## 1. Latar Belakang & Kebutuhan Bisnis

### 1.1 Masalah Saat Ini & Celah Integritas Data

1. **Ketiadaan Riwayat Produk Terakhir:**
   - Pada sistem eksisting, tabel `ibc_usage_current` hanya menyimpan 1 nilai `item_code` (nilai terkini yang diterima dari SCADA / Batch Reporter).
   - Setiap kali *worker* `ibc-center-fetch` berjalan (setiap 10–15 detik), data yang masuk langsung menimpa (*overwrite*) data lama melalui klausa `ON CONFLICT (ibc_no) DO UPDATE SET item_code = EXCLUDED.item_code`.
   - Akibatnya:
     - Ketika IBC berganti produk (misal dari `PEBJ4` ke `PEOM1`), data `PEBJ4` hilang seketika.
     - Ketika IBC telah kosong (status `Empty`), `item_code` sering kali langsung di-reset oleh SCADA menjadi `-` atau `NULL`.

2. **Perbedaan Perilaku Produk Campaign vs Non-Campaign:**
   - **Produk Campaign (Ruah P & Minor X Pengecualian):**
     - Sesuai standar operasional dan URS, produk campaign memiliki toleransi pemakaian hingga **6 hari (6 × 24 jam)** sejak pengisian pertama (`first_fill_at`).
     - Dalam rentang 6 hari tersebut, tangki diperbolehkan mengalami siklus berulang kali (*diisi material $\to$ proses $\to$ empty $\to$ diisi lagi $\to$ dst.*).
     - Sistem Batch Reporter / SCADA di lini produksi **sudah memperhitungkan masa 6 hari ini**, sehingga status `Clean` dari SCADA untuk produk campaign sudah valid dan menjadi *source of truth*. Tangki baru diubah menjadi `Dirty` oleh SCADA jika masa campaign berakhir atau melebihi batas waktu.
   - **Produk Non-Campaign (Wajib Cuci Setelah Pakai):**
     - Sesuai URS Halaman 20: *"Setelah pengisian material non-campaign, meskipun statusnya clean, IBC harus dicuci ulang sebelum digunakan kembali, karena pengisian material dianggap sebagai pemakaian yang menyebabkan IBC menjadi 'dirty'."*
     - Tangki non-campaign **TIDAK BOLEH** digunakan berulang kali tanpa pencucian ulang.

3. **Kondisi Kritis di Lapangan (Akar Masalah Utama):**
   - Di lapangan, ketika IBC selesai memproses produk **Non-Campaign** (misal selesai discharging dan muatan habis $0.00\text{ kg}$), operator melepas tangki sehingga status di SCADA berubah menjadi **`Empty`** dan **`item_code` langsung hilang (menjadi `NULL` / `""`)**, namun status kebersihannya **masih tercatat `Clean`** di SCADA.
   - **Dampak Fatal pada Sistem Eksisting Tanpa `prev_item_code`:**
     1. **Notifikasi Cleaning Salah Menjadi `Wait` (Kuning):**
        Fungsi `needsWash()` di `CleaningIBC.tsx` hanya memeriksa `r.item_code`. Karena `item_code` sudah bernilai `NULL`, sistem mengira tidak ada material non-campaign di tangki tersebut $\to$ tombol notifikasi justru berubah menjadi **`Wait`** (dianggap tidak perlu dicuci)!
     2. **Clean Hold Time Alarm Palsu (Menghitung Waktu Simpan):**
        Query backend & frontend memeriksa `isClean && isEmpty && (item_code IS NULL) && weight <= 0.05`. Karena `item_code` kosong, sistem keliru mengira tangki bekas non-campaign ini adalah tangki bersih yang baru selesai dicuci di Moduwash dan sedang *standby* di gudang. Akibatnya, **Clean Hold Time malah berjalan menghitung durasi**, padahal tangki itu baru saja selesai dipakai dan kotor!
     3. **Tampil sebagai `Available to Use` di Halaman Usage:**
        Di modul monitoring pemakaian, tangki kotor tersebut dikategorikan sebagai **`Available to Use`**, sehingga operator blending berisiko tinggi mengambil tangki tersebut untuk proses batch lain (potensi **kontaminasi silang / cross-contamination** yang melanggar CPOB & GMP).

### 1.2 Tujuan Solusi `prev_item_code`
- **Menyimpan jejak produk terakhir:** Menyimpan nilai `prev_item_code` agar ketika tangki berstatus `Empty` dan `item_code` menjadi `NULL`, sistem tetap mengetahui produk apa yang baru saja dikeluarkan dari tangki tersebut.
- **Menutup celah notifikasi `Wash`:** Jika `prev_item_code` adalah produk **Non-Campaign**, sistem secara otomatis **memaksa notifikasi `Wash` (merah)** meskipun `item_code` saat ini sudah kosong dan SCADA masih mencatat `Clean`.
- **Memblokir Clean Hold Time palsu:** Mencegah Clean Hold Time berjalan pada tangki yang baru selesai memproses non-campaign sampai tangki tersebut benar-benar dicuci (mengalami transisi `Dirty $\to$ Clean` atau terkonfirmasi pencucian Moduwash).
- **Meningkatkan visibilitas operator & tim QA:** Menampilkan informasi produk saat ini (*Now*) dan produk sebelumnya (*Prev*) pada tabel **Cleaning IBC**.

---

## 2. Arsitektur Solusi

```mermaid
flowchart TD
    A[SCADA / Batch Reporter API] -->|Fetch data tiap 10-15s| B[ibc-center-fetch Worker]
    B -->|Bandingkan material_code baru vs lama| C[(PostgreSQL: ibc_usage_current)]
    subgraph Database
        C --- D[Kolom: item_code <br/> Kolom baru: prev_item_code]
    end
    C -->|Query /api/v1/ibc/cleaning| E[Golang API Service]
    E -->|JSON Response with prev_item_code| F[Web Frontend: CleaningIBC.tsx]
    F -->|Render Now Badge + Prev Subtext| G[User / Operator Display]
```

### Logika Transisi Nilai `item_code` dan `prev_item_code`:
| Kondisi di SCADA | State di DB Sebelumnya (`item_code`, `prev_item_code`) | State di DB Baru (`item_code`, `prev_item_code`) | Keterangan |
| :--- | :--- | :--- | :--- |
| Datang produk baru `PEOM1` | `item_code = 'PEBJ4'`, `prev = NULL` | `item_code = 'PEOM1'`, `prev_item_code = 'PEBJ4'` | Produk lama dipindahkan ke `prev_item_code`. |
| Produk sama tetap `PEOM1` | `item_code = 'PEOM1'`, `prev = 'PEBJ4'` | `item_code = 'PEOM1'`, `prev_item_code = 'PEBJ4'` | Tidak ada perubahan nilai. |
| Tangki dikosongkan (`NULL` / `""`) | `item_code = 'PEOM1'`, `prev = 'PEBJ4'` | `item_code = NULL`, `prev_item_code = 'PEOM1'` | Produk terakhir menjadi `prev_item_code`, tangki status kosong. |
| Tangki tetap kosong (`NULL` / `""`) | `item_code = NULL`, `prev = 'PEOM1'` | `item_code = NULL`, `prev_item_code = 'PEOM1'` | Nilai `prev_item_code` **dipertahankan**, tidak ditimpa `NULL`. |

---

## 3. Rencana Perubahan Detail Per Komponen

### 3.1 Database (PostgreSQL)

#### Migrasi DDL
Tambahkan kolom `prev_item_code` pada tabel `ibc_usage_current`:

```sql
-- Migration: Add prev_item_code to ibc_usage_current
ALTER TABLE public.ibc_usage_current 
ADD COLUMN IF NOT EXISTS prev_item_code VARCHAR(50);

-- Opsional: index untuk optimasi pencarian jika filter history sering digunakan
CREATE INDEX IF NOT EXISTS idx_ibc_usage_prev_item_code ON public.ibc_usage_current(prev_item_code);
```

---

### 3.2 Data Fetcher (`ibc-center-fetch/main.go`)

#### A. Auto-Migration saat Startup
Tambahkan eksekusi DDL di fungsi `main()` agar aman saat restart kontainer/service:

```go
// Pastikan kolom prev_item_code tersedia di ibc_usage_current
if _, err := pool.Exec(ctx, "ALTER TABLE ibc_usage_current ADD COLUMN IF NOT EXISTS prev_item_code VARCHAR(50);"); err != nil {
    log.Printf("[WARN] auto migration prev_item_code: %v\n", err)
}
```

#### B. Penyesuaian Query Upsert di `runOnce()`
Pada file `ibc-center-fetch/main.go`, modifikasi klausa `ON CONFLICT (ibc_no) DO UPDATE SET`:

```sql
INSERT INTO ibc_usage_current
  (ibc_no, item_code, batch_no, weight_kg, status, cleaned,
   first_fill_at, exp_date, updated_at, raw)
VALUES
  ($1,$2,$3,$4,$5,$6,
   $7,$8,$9,$10)
ON CONFLICT (ibc_no) DO UPDATE SET
  prev_item_code = CASE
    -- Kasus 1: Ada pergantian item code baru yang valid (bukan kosong/sama)
    WHEN EXCLUDED.item_code IS NOT NULL 
         AND TRIM(EXCLUDED.item_code) <> '' 
         AND EXCLUDED.item_code IS DISTINCT FROM ibc_usage_current.item_code
    THEN COALESCE(NULLIF(TRIM(ibc_usage_current.item_code), ''), ibc_usage_current.prev_item_code)

    -- Kasus 2: Tangki menjadi kosong (EXCLUDED.item_code NULL/kosong) tapi sebelumnya ada isinya
    WHEN (EXCLUDED.item_code IS NULL OR TRIM(EXCLUDED.item_code) = '')
         AND (ibc_usage_current.item_code IS NOT NULL AND TRIM(ibc_usage_current.item_code) <> '')
    THEN ibc_usage_current.item_code

    -- Kasus 3: Tetap pertahankan prev_item_code lama
    ELSE ibc_usage_current.prev_item_code
  END,
  item_code     = EXCLUDED.item_code,
  batch_no      = EXCLUDED.batch_no,
  weight_kg     = EXCLUDED.weight_kg,
  status        = EXCLUDED.status,
  cleaned       = EXCLUDED.cleaned,
  first_fill_at = EXCLUDED.first_fill_at,
  exp_date      = EXCLUDED.exp_date,
  updated_at    = EXCLUDED.updated_at,
  raw           = EXCLUDED.raw;
```

---

### 3.3 Backend API (`api/internal/http/ibc_handlers.go`)

#### A. Penyesuaian Handler `Cleaning(c *fiber.Ctx)`
1. **Perbarui Query SELECT:**
   ```sql
   SELECT
     u.ibc_no,
     NULLIF(u.item_code, '') AS item_code,
     NULLIF(u.prev_item_code, '') AS prev_item_code,
     u.weight_kg,
     u.cleaned::text AS cleaned,
     LOWER(u.status) AS status,
     s.cleaned_at_derived AS clean_end_at,
     ...
   FROM ibc_usage_current u
   LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
   ORDER BY u.ibc_no
   LIMIT 300;
   ```

2. **Perbarui Struct `Row`:**
   ```go
   type Row struct {
       IBCNo        string     `json:"ibc_no"`
       ItemCode     *string    `json:"item_code"`
       PrevItemCode *string    `json:"prev_item_code"`
       WeightKg     *float64   `json:"weight_kg"`
       Cleaned      string     `json:"cleaned"`
       Status       string     `json:"status"`
       CleanEnd     *time.Time `json:"clean_end_at"`
       CleanHoldSec *int64     `json:"clean_hold_secs"`
       Within14     bool       `json:"within_14_days"`
       UpdatedAt    time.Time  `json:"updated_at"`
   }
   ```

3. **Perbarui `rows.Scan`:**
   Menambahkan `&r.PrevItemCode` pada pemanggilan scan database.

---

### 3.4 Web Frontend (`web/src/pages/CleaningIBC.tsx`)

#### A. Type Definition
Perbarui tipe data `Row`:
```typescript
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
```

#### B. Tampilan 2 Kolom Terpisah di Tabel Cleaning IBC
Sesuai preferensi, tabel menggunakan **2 kolom terpisah** berdampingan agar tampilan bersih, rapi, dan mudah dibaca:

1. **Header Tabel (`<thead>`):**
```tsx
<tr>
  <th>IBC Tank</th>
  <th>Item Code</th>
  <th>Prev Item</th>
  <th>Weight</th>
  <th>Clean Hold Time</th>
  <th>Cleaned</th>
  <th>Status</th>
  <th>Notification</th>
</tr>
```

2. **Isi Baris (`<tbody>`):**
```tsx
<td>{r.ibc_no}</td>
{/* Kolom 1: Item Code Saat Ini */}
<td>
  <ItemChip code={r.item_code ?? undefined} />
</td>
{/* Kolom 2: Item Code Sebelumnya */}
<td>
  {r.prev_item_code && r.prev_item_code.trim() !== "" ? (
    <ItemChip code={r.prev_item_code} />
  ) : (
    <span className="muted">-</span>
  )}
</td>
<td>{(r.weight_kg ?? 0).toFixed(2)}</td>
...
```

3. **Empty State:**
Ubah `colSpan={7}` menjadi `colSpan={8}` pada kondisi *No data*.

#### D. Penyesuaian Logika Notifikasi `needsWash()` dengan `prev_item_code`
Celah utama terjadi saat tangki berstatus `Empty` dan SCADA mengosongkan `item_code` menjadi `NULL`, sehingga sistem gagal mendeteksi produk non-campaign. Logika `needsWash()` disempurnakan dengan mengevaluasi `effectiveItem` (`item_code` saat ini, atau `prev_item_code` jika saat ini kosong):

```typescript
function needsWash(r: Row): boolean {
  const w = Number(r.weight_kg ?? 0);
  // Tangki masih memuat material (> 0 kg) -> sedang proses, jangan cuci dulu (Wait)
  if (w > 0) return false;

  // Jika status SCADA sudah Dirty -> WAJIB cuci (Wash)
  if (r.cleaned?.toLowerCase() === "dirty") return true;

  // Evaluasi produk: gunakan item_code aktif; jika kosong (misal tangki Empty), gunakan prev_item_code
  const effectiveCode = (r.item_code && r.item_code.trim() !== "" && r.item_code !== "-")
    ? r.item_code
    : r.prev_item_code;

  // Produk minor non-exception (selesai dipakai) -> WAJIB cuci
  if (isMinorNonExcept(effectiveCode)) return true;

  // Produk bulk non-campaign (selesai dipakai) -> WAJIB cuci
  if (isBulkNonCampaign(effectiveCode)) return true;

  return false;
}
```

#### E. Proteksi Clean Hold Time pada Tangki Bekas Non-Campaign
Clean Hold Time hanya boleh berjalan pada tangki yang benar-benar bersih dan belum pernah diisi material sejak pencucian terakhir. Jika tangki `Empty` memiliki riwayat produk Non-Campaign yang belum dicuci murni, Clean Hold Time wajib diblokir (tampil strip `-`):

```typescript
// Deteksi apakah tangki memiliki riwayat sisa produk non-campaign yang belum dicuci
const isPrevNonCampaign = isMinorNonExcept(r.prev_item_code) || isBulkNonCampaign(r.prev_item_code);

// Clean Hold Time HANYA aktif jika tangki benar-benar bersih idle di penyimpanan,
// tanpa material aktif dan BUKAN bekas proses non-campaign yang belum dicuci
const chSecs =
  isClean && isIdle && isEmpty && noItem && !isPrevNonCampaign
    ? liveSecs(r.clean_hold_secs ?? null)
    : null;
```

---

## 4. Mockup Desain Tampilan 2 Kolom (UI Mockup)

```
+-------------------------------------------------------------------------------------------------------------------+
|                                                   CLEANING IBC                                                    |
|                                                                                                                   |
| [ Search by IBC Tank ]    [ Search by Item Code ]    [ Search ]                                  [ Status: All ▾] |
+----------------+---------------+---------------+-----------+-------------------+---------+------------+-----------+
| IBC Tank       | Item Code     | Prev Item     | Weight    | Clean Hold Time   | Cleaned | Status     | Notif     |
+----------------+---------------+---------------+-----------+-------------------+---------+------------+-----------+
| K1C1P01TK001   | -             | -             | 0.00      | 0D:19H:56M:09S    | Clean   | Empty      | Wait      |
| K1C2P01TK001   | -             | [ PEOM1 ]     | 0.00      | -                 | Clean   | Empty      | Wash      |
| K1C3P01TK001   | -             | [ PEBJ3 ]     | 0.00      | -                 | Clean   | Empty      | Wait      |
| K1C4P01TK001   | [ PEOM1 ]     | [ PEBJ4 ]     | 1002.89   | -                 | Clean   | Discharging| Wait      |
| K1C5P01TK001   | [ PEOM1 ]     | -             | 1000.51   | -                 | Clean   | Batched    | Wait      |
| K1C6P01TK001   | [ PEBJ4 ]     | [ PEMA2 ]     | 1503.86   | -                 | Clean   | Batched    | Wait      |
+----------------+---------------+---------------+-----------+-------------------+---------+------------+-----------+
```
> **Keterangan Contoh Kritis:**
> - `K1C1P01TK001`: Tangki murni baru dicuci (tanpa prev item), Clean Hold Time berjalan normal, Notif `Wait`.
> - `K1C2P01TK001`: Tangki `Empty` bekas produk **Non-Campaign** (`PEOM1`). Walaupun `item_code` sekarang kosong dan status SCADA masih `Clean`, sistem mendeteksi `prev_item_code = PEOM1` $\to$ Notifikasi menyala merah **`Wash`** dan Clean Hold Time diblokir (`-`).
> - `K1C3P01TK001`: Tangki `Empty` bekas produk **Campaign** (`PEBJ3`). Karena dalam siklus campaign SCADA, tangki siap dipakai ulang $\to$ Notifikasi **`Wait`** (kuning).

---

## 5. Rencana Tahapan Eksekusi (Implementation Steps)

1. **Tahap 1: Persiapan Database**
   - Menjalankan migrasi kolom `prev_item_code` pada database PostgreSQL.
2. **Tahap 2: Update Worker Fetcher (`ibc-center-fetch`)**
   - Mengubah query upsert untuk memproses `prev_item_code`.
   - Menjalankan testing lokal / staging worker untuk memastikan data transisi tercatat dengan benar.
3. **Tahap 3: Update API Backend (`api`)**
   - Mengubah query dan struct respons handler `/ibc/cleaning`.
   - Menguji endpoint via curl / Postman untuk memastikan key `prev_item_code` tampil di JSON.
4. **Tahap 4: Update Web Frontend (`web`)**
   - Memperbarui type `Row` di `CleaningIBC.tsx`.
   - Memperbarui fungsi `needsWash()` dan display guard Clean Hold Time dengan evaluasi `prev_item_code`.
   - Mengimplementasikan kolom `Prev Item` berdampingan dengan `Item Code`.
   - Menyesuaikan fungsi pencarian *search by item code* (mendukung pencarian kode sekarang dan sebelumnya).
5. **Tahap 5: Pengujian & Validasi**
   - Validasi kasus pergantian produk di tangki aktif.
   - Validasi kasus tangki kosong / dibilas.
   - Uji kasus tangki non-campaign yang dikosongkan (memastikan notifikasi menyala merah `Wash`).

---

## 6. Skenario Pengujian (Test Matrix)

| No | Skenario Uji | Tindakan / Kondisi | Ekspektasi Hasil |
| :---: | :--- | :--- | :--- |
| 1 | Tangki baru terisi pertama kali | Nilai awal kosong, incoming `PEOM1` | Now: `PEOM1`, Prev: `-`, Notif: `Wait` (In-Use) |
| 2 | Tangki berganti produk | Nilai lama `PEBJ4`, incoming `PEOM1` | Now: `PEOM1`, Prev: `PEBJ4`, Notif: `Wait` |
| 3 | Tangki dikosongkan (Empty) | Nilai lama `PEOM1`, incoming `""` / `NULL` | Now: `-`, Prev: `PEOM1` |
| 4 | Tangki standby kosong berulang kali | State sudah kosong, fetch terus berulang | Now: `-`, Prev tetap `PEOM1` (tidak terhapus) |
| 5 | Filter Pencarian | Mencari "PEBJ4" pada kotak pencarian item code | Tangki yang memiliki prev `PEBJ4` ikut muncul di tabel |
| 6 | **Tangki Empty Bekas Non-Campaign** | Status `Empty`, `item_code = NULL`, `prev = PEOM1`, status SCADA `Clean` | **Notif: `Wash` (Merah)**, Clean Hold: `-` |
| 7 | **Tangki Empty Bekas Campaign** | Status `Empty`, `item_code = NULL`, `prev = PEBJ3`, status SCADA `Clean` | **Notif: `Wait` (Kuning)**, siap pakai ulang |
| 8 | **Tangki Selesai Dicuci Murni** | Transisi SCADA dari `Dirty` $\to$ `Clean` di Moduwash | Now: `-`, Prev di-reset ke `-`, Clean Hold mulai menghitung |

---

## 7. Rollback Plan
Jika terdapat kendala saat implementasi:
1. Kolom `prev_item_code` bersifat *nullable* sehingga tidak mempengaruhi integritas data eksisting.
2. Frontend dapat dengan mudah mengembalikan tampilan kolom `Item Code` ke `ItemChip` semula jika diperlukan tanpa memutus aliran data.

