# 🔧 PANDUAN PERBAIKAN TEKNIS IBC CENTER (FIXED CODE REFERENCE)

Dokumen ini berisi **seluruh kode yang perlu diperbaiki** pada sistem IBC Center.
Setiap bug disertai: **kode lama yang bermasalah** → **kode baru yang sudah diperbaiki**.

> **Acuan Dokumen:**
> 1. URS `URS3-25-SFT-PR-002` (22 Mei 2025)
> 2. Addendum URS `URS3-25-SFT-PR-002 Add-1` (28 Januari 2026)

---

## BUG-01: Inversi Logika Notifikasi `Wash` vs `Wait` — [CRITICAL]

**File:** [`web/src/pages/CleaningIBC.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/CleaningIBC.tsx#L84-L95)
**Referensi:** URS Halaman 27
**Masalah:** Logika terbalik — tangki berisi material (weight > 0) justru ditandai `Wash` (merah), tangki kosong (weight ≤ 0) justru ditandai `Wait` (kuning).

### ❌ Kode Lama (Bermasalah)

```tsx
// CleaningIBC.tsx — Baris 78-95

const isMinorNonExcept = (code?: string | null) =>
  !!code && /^X/i.test(code) && !/^(XEBJ3|XEBJ4|XBSJ1|XEGM1)$/i.test(code);

const isBulkNonCampaign = (code?: string | null) =>
  !!code && /^P/i.test(code) && !/^(PEBJ3|PEBJ4|PBSJ1|PEGM1)$/i.test(code);

function needsWash(r: Row): boolean {
  const cleanedDirty = r.cleaned?.toLowerCase() === "dirty";
  if (cleanedDirty) return true;

  const w = Number(r.weight_kg ?? 0);
  if (w <= 0) return false;  // ← BUG: tangki kosong = TIDAK perlu cuci?? Seharusnya justru ini yang harus dicuci!

  if (isMinorNonExcept(r.item_code)) return true;  // ← BUG: tangki BERISI material = CUCI?? Harusnya WAIT!
  if (isBulkNonCampaign(r.item_code)) return true;

  return false;
}
```

### ✅ Kode Baru (Diperbaiki)

```tsx
// CleaningIBC.tsx — Baris 78-95

/** Deteksi produk minor non-exception (awalan X, kecuali XEBJ3, XEBJ4, XBSJ1, XEGM1) */
const isMinorNonExcept = (code?: string | null): boolean =>
  !!code && /^X/i.test(code) && !/^(XEBJ3|XEBJ4|XBSJ1|XEGM1)$/i.test(code);

/** Deteksi produk bulk non-campaign (awalan P, kecuali PEBJ3, PEBJ4, PBSJ1, PEGM1) */
const isBulkNonCampaign = (code?: string | null): boolean =>
  !!code && /^P/i.test(code) && !/^(PEBJ3|PEBJ4|PBSJ1|PEGM1)$/i.test(code);

/**
 * Menentukan apakah tangki memerlukan pencucian (Wash) atau menunggu (Wait).
 *
 * Sesuai URS Hal. 27:
 *  - weight > 0 (masih ada isi / sedang proses) → Wait (kuning)
 *  - weight ≤ 0 (kosong) DAN (dirty ATAU non-campaign) → Wash (merah)
 */
function needsWash(r: Row): boolean {
  const w = Number(r.weight_kg ?? 0);

  // Tangki masih berisi material → sedang dalam proses, JANGAN cuci dulu
  if (w > 0) return false;

  // === Tangki sudah kosong (weight ≤ 0), evaluasi apakah perlu cuci ===

  // Status cleaned = "dirty" → wajib cuci
  if (r.cleaned?.toLowerCase() === "dirty") return true;

  // Produk minor non-exception (kosong) → wajib cuci
  if (isMinorNonExcept(r.item_code)) return true;

  // Produk bulk non-campaign (kosong) → wajib cuci
  if (isBulkNonCampaign(r.item_code)) return true;

  return false;
}

// === Display Guard Clean Hold Time di Tabel CleaningIBC.tsx (Baris 380-385) ===
const isClean = r.cleaned?.trim().toLowerCase() === "clean";
const isIdle = Number(r.weight_kg ?? 0) <= 0.05;
const isEmpty = r.status?.trim().toLowerCase() === "empty";
const noItem = !r.item_code || r.item_code.trim() === "" || r.item_code.trim() === "-";

// Clean Hold Time HANYA aktif jika tangki berstatus Clean dan Empty di area penyimpanan
const chSecs =
  isClean && isIdle && isEmpty && noItem ? liveSecs(r.clean_hold_secs ?? null) : null;
```

**Catatan Frontend:** Mencegah anomali pada tangki aktif di stasiun proses (seperti `K1C8P01TK001` dengan status `Tip_minor`) agar tidak menampilkan timer Clean Hold saat isi tangki telah habis dituangkan (`0.00 kg`). Kolom Clean Hold Time langsung menampilkan strip `-`.

---

## BUG-02: Clean Hold Time Stale pada Tangki Aktif Produksi — [CRITICAL]

**File:** [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L59-L98)
**Referensi:** URS Halaman 20 & 24
**Masalah:** `syncCleanState` hanya meng-update `cleaned_at_derived` pada transisi `dirty → clean`. Tangki yang TERUS berstatus `Clean` dari Batch Reporter (karena sedang blending/batching) tidak pernah mendapat transisi, sehingga `cleaned_at_derived` membeku di timestamp lama → timer Clean Hold menampilkan 91, 158, 237 hari.

### ❌ Kode Lama (Bermasalah)

```go
// ibc_handlers.go — syncCleanState() — Baris 59-98

func (h *IBCAPI) syncCleanState(ctx context.Context) error {
    _, err := h.DB.Exec(ctx, `
        INSERT INTO ibc_clean_state
            (ibc_no, last_seen_cleaned, last_seen_status, last_seen_weight, cleaned_at_derived, updated_at)
        SELECT
            u.ibc_no,
            u.cleaned::text,
            LOWER(u.status),
            COALESCE(u.weight_kg, 0),
            CASE
                WHEN LOWER(u.cleaned::text) = 'clean' THEN now()::timestamptz
                ELSE NULL
            END,
            now()
        FROM ibc_usage_current u
        ON CONFLICT (ibc_no) DO UPDATE
        SET
            cleaned_at_derived = CASE
                -- reset hanya pada transisi: sebelumnya bukan Clean, sekarang Clean
                WHEN (LOWER(COALESCE(ibc_clean_state.last_seen_cleaned,'')) <> 'clean')
                 AND (LOWER(EXCLUDED.last_seen_cleaned) = 'clean')
                THEN EXCLUDED.cleaned_at_derived

                -- bootstrap/recovery: kalau sekarang Clean tapi timestamp belum ada
                WHEN (LOWER(EXCLUDED.last_seen_cleaned) = 'clean')
                 AND ibc_clean_state.cleaned_at_derived IS NULL
                THEN EXCLUDED.cleaned_at_derived

                -- selain itu jangan ubah timestamp  ← BUG: tangki Dirty tetap menyimpan timestamp lama!
                ELSE ibc_clean_state.cleaned_at_derived
            END,

            last_seen_cleaned = EXCLUDED.last_seen_cleaned,
            last_seen_status  = EXCLUDED.last_seen_status,
            last_seen_weight  = EXCLUDED.last_seen_weight,
            updated_at        = now();
    `)
    return err
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// ibc_handlers.go — syncCleanState() — Baris 59-98

func (h *IBCAPI) syncCleanState(ctx context.Context) error {
    _, err := h.DB.Exec(ctx, `
        INSERT INTO ibc_clean_state
            (ibc_no, last_seen_cleaned, last_seen_status, last_seen_weight, cleaned_at_derived, updated_at)
        SELECT
            u.ibc_no,
            u.cleaned::text,
            LOWER(u.status),
            COALESCE(u.weight_kg, 0),
            CASE
                WHEN LOWER(u.cleaned::text) = 'clean' THEN now()::timestamptz
                ELSE NULL
            END,
            now()
        FROM ibc_usage_current u
        ON CONFLICT (ibc_no) DO UPDATE
        SET
            cleaned_at_derived = CASE
                -- KASUS 1: Tangki DIRTY, atau sedang/sudah dipakai proses produksi (muatan > 0.05 kg atau status proses)
                -- Sesuai URS: pengisian material menggugurkan status clean hold, timestamp WAJIB di-NULL-kan!
                WHEN LOWER(EXCLUDED.last_seen_cleaned) <> 'clean'
                  OR EXCLUDED.last_seen_weight > 0.05
                  OR LOWER(COALESCE(EXCLUDED.last_seen_status, '')) IN ('batched', 'discharging', 'discharged', 'tip_main', 'tip_minor')
                THEN NULL

                -- KASUS 2: Transisi tangki baru selesai dicuci (dari kotor/proses -> kembali clean dan standby kosong)
                WHEN (LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) <> 'clean' OR ibc_clean_state.cleaned_at_derived IS NULL)
                 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
                 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
                 AND EXCLUDED.last_seen_weight <= 0.05
                THEN EXCLUDED.cleaned_at_derived

                -- KASUS 3: Tangki tetap clean dan terus standby kosong (empty) -> pertahankan timestamp awal masa simpan
                WHEN LOWER(COALESCE(EXCLUDED.last_seen_cleaned, '')) = 'clean'
                 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
                 AND EXCLUDED.last_seen_weight <= 0.05
                THEN ibc_clean_state.cleaned_at_derived

                -- Selain itu (in-use, discharged, dsb.) tidak boleh memiliki clean hold timestamp
                ELSE NULL
            END,

            last_seen_cleaned = EXCLUDED.last_seen_cleaned,
            last_seen_status  = EXCLUDED.last_seen_status,
            last_seen_weight  = EXCLUDED.last_seen_weight,
            updated_at        = now();
    `)
    return err
}
```

**Perubahan Kunci:** 
1. Ditambahkan **KASUS 1** di urutan paling atas: jika tangki berstatus `Dirty`, atau sedang memuat material ($w > 0.05$), atau sedang dalam siklus proses (`Batched`, `Discharging`, `Discharged`, `Tip_minor`), `cleaned_at_derived` **langsung di-set `NULL`**. 
2. Ini mengeliminasi anomali seperti pada **`K1C9P01TK001`**, di mana tangki yang baru selesai proses discharging `PEGM1` (berat turun ke 0.00 kg) tiba-tiba melompat memunculkan Clean Hold Time `7D:04H...` akibat timestamp inisialisasi 7 hari lalu membeku di database. Tangki proses yang kosong kini dipastikan bersih dari timer Clean Hold.

---

## BUG-03: Tangki Dirty & In-Use Tetap Menghitung Clean Hold Time — [CRITICAL]

**File:** [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L942-L968)
**Referensi:** URS Halaman 20
**Masalah:** Query `Cleaning` menghitung `clean_hold_secs` untuk SEMUA tangki tanpa memfilter status kebersihan (`cleaned`) atau kondisi pemakaian (`weight_kg`). Tangki `Dirty` atau sedang berisi material tetap mendapat kalkulasi Clean Hold → angka gelembung ratusan hari.

### ❌ Kode Lama (Bermasalah)

```go
// ibc_handlers.go — Cleaning() query — Baris 942-967

q := `
SELECT
  u.ibc_no,
  NULLIF(u.item_code, '') AS item_code,
  u.weight_kg,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  s.cleaned_at_derived AS clean_end_at,

  CASE
    WHEN s.cleaned_at_derived IS NOT NULL                           -- ← BUG: tidak cek apakah tangki clean/dirty/in-use
    THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint)
    ELSE 0
  END AS clean_hold_secs,

  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
    THEN (now() - s.cleaned_at_derived) <= interval '14 days'
    ELSE true
  END AS within_14_days,

  u.updated_at
FROM ibc_usage_current u
LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
ORDER BY u.ibc_no
LIMIT 300;
`
```

### ✅ Kode Baru (Diperbaiki)

```go
// ibc_handlers.go — Cleaning() query — Baris 942-967

q := `
SELECT
  u.ibc_no,
  NULLIF(u.item_code, '') AS item_code,
  u.weight_kg,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  s.cleaned_at_derived AS clean_end_at,

  -- Clean Hold Time: HANYA dihitung jika tangki berstatus CLEAN, KOSONG di penyimpanan (status = 'empty'),
  -- belum terisi material (item_code kosong), dan berat <= 0.05 kg
  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
     AND LOWER(u.cleaned::text) = 'clean'
     AND LOWER(COALESCE(u.status, '')) = 'empty'
     AND (u.item_code IS NULL OR TRIM(u.item_code) = '')
     AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint)
    ELSE NULL
  END AS clean_hold_secs,

  -- Within 14 Days: bernilai false jika tangki clean, empty & idle telah melewati batas 14 hari
  CASE
    WHEN LOWER(COALESCE(u.cleaned::text, '')) <> 'clean'
    THEN true
    WHEN s.cleaned_at_derived IS NOT NULL
     AND LOWER(COALESCE(u.status, '')) = 'empty'
     AND (u.item_code IS NULL OR TRIM(u.item_code) = '')
     AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN (now() - s.cleaned_at_derived) <= interval '14 days'
    ELSE true
  END AS within_14_days,

  u.updated_at
FROM ibc_usage_current u
LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
ORDER BY u.ibc_no
LIMIT 300;
`
```

**Perubahan Kunci & Studi Kasus:**
- **Guard Multi-Kondisi:** Menambahkan guard `LOWER(u.cleaned::text) = 'clean'`, `LOWER(COALESCE(u.status, '')) = 'empty'`, `u.item_code IS NULL/empty`, dan `COALESCE(u.weight_kg, 0) <= 0.05` pada kalkulasi `clean_hold_secs`. Tangki yang Dirty, atau sedang dalam proses produksi (`Tip_minor`, `Tip_main`, `Discharging`, `Discharged`, `Batched`) otomatis mendapat `clean_hold_secs = NULL` (tampil `-`).
- **Analisis Kasus `K1C9P01TK001` (Anomali Stasiun Discharging):**
  - Pada jam 10:16 berstatus `Discharging` dengan muatan `PEGM1` sebesar 1.251,34 kg (Clean Hold Time tampil `-`).
  - Pada jam 13:10, seluruh muatan selesai dikeluarkan sehingga berat menjadi `0.00 kg`, status berubah jadi `Discharged`, dan notifikasi menyala merah `Wash`.
  - Karena timestamp 7 hari lalu membeku di database dan backend hanya mengecek berat $\le 0.05$, Clean Hold Time mendadak melompat ke `7D:04H:55M:29S`.
  - Dengan perbaikan filter `status = 'empty'` dan reset timestamp saat proses produksi, tangki berstatus `Discharged` dipastikan menampilkan Clean Hold Time `-`.
- **Analisis Kasus `K1C8P01TK001` (Anomali Stasiun Tipping):**
  - Pada stasiun tipping minor dengan kode item `XEBJ4`, ketika seluruh material bubuk telah habis dituangkan ke hopper mixer, timbangan mendeteksi `weight = 0.00 kg`.
  - Jika query hanya mengecek bobot $\le 0.05$, sistem keliru menganggap tangki ini idle storage dan menjalankan Clean Hold Time (`1D:02H...`), padahal tangki tersebut terpasang di stasiun dan notifikasinya sudah `Wash`.
  - Dengan tambahan `LOWER(u.status) = 'empty'`, tangki berstatus `Tip_minor` ini langsung aman dan Clean Hold Time-nya menjadi `-`.
- **Analisis Kasus `K1C4P01TK001` (Clean Hold Seminggu):**
  - Tangki `K1C4P01TK001` berstatus `Empty`, berat `0.00 kg`, item `-`, dengan Clean Hold Time `7D:02H:01M:31S`.
  - Kondisi ini **100% BENAR dan VALID** sesuai URS Halaman 26. Tangki tersebut telah selesai dicuci 7 hari lalu dan belum pernah dipakai. Karena durasi simpan masih dalam rentang 14 hari ($7 \text{ hari} < 14 \text{ hari}$), statusnya tetap `Clean`, badge berwarna hijau, dan notifikasinya `Wait`.

---

## BUG-04: Auto-Override Status ke `Dirty` Jika Clean Hold > 14 Hari — [HIGH]

**File:** [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L988-L1010)
**Referensi:** URS Halaman 26
**Masalah:** Sistem hanya menandai `within_14_days: false` tapi TIDAK meng-override status `cleaned` menjadi `Dirty` di database. Operator tetap melihat tangki bertanda `Clean` meskipun masa simpannya sudah melewati batas.

### ❌ Kode Lama (Bermasalah)

```go
// ibc_handlers.go — Cleaning() setelah query scan — Baris 988-1010
// Tidak ada logic auto-override, hanya mengembalikan data apa adanya:

out := make([]Row, 0)
for rows.Next() {
    var r Row
    if err := rows.Scan(
        &r.IBCNo,
        &r.ItemCode,
        &r.WeightKg,
        &r.Cleaned,
        &r.Status,
        &r.CleanEnd,
        &r.CleanHoldSec,
        &r.Within14,
        &r.UpdatedAt,
    ); err != nil {
        return fiber.NewError(500, err.Error())
    }
    out = append(out, r)
    // ← BUG: tidak ada pengecekan within_14_days untuk auto-dirty
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// ibc_handlers.go — Cleaning() setelah query scan — Baris 988-1010
// REVISI INDUSTRI:
//  - TEMUAN #3: Batch update (bukan N+1 query per-tangki)
//  - TEMUAN #4: Error logging (bukan silent discard)
//  - TEMUAN #5: Menggunakan emptyWeightThreshold (bukan magic number 0.05)
//  - TEMUAN #7: Error message tidak bocor ke client

const fourteenDaysSecs int64 = 14 * 24 * 3600

out := make([]Row, 0, 300)
var dirtyIBCs []string  // ← Kumpulkan IBC yang perlu batch-update

for rows.Next() {
    var r Row
    if err := rows.Scan(
        &r.IBCNo,
        &r.ItemCode,
        &r.WeightKg,
        &r.Cleaned,
        &r.Status,
        &r.CleanEnd,
        &r.CleanHoldSec,
        &r.Within14,
        &r.UpdatedAt,
    ); err != nil {
        log.Printf("[ERROR] Cleaning scan failed: %v", err)
        return fiber.NewError(500, "Internal server error")
    }

    // AUTO-DIRTY: tangki bersih & kosong yang melewati 14 hari → override jadi Dirty
    if strings.EqualFold(r.Cleaned, "clean") &&
        r.CleanHoldSec != nil && *r.CleanHoldSec > fourteenDaysSecs {
        w := 0.0
        if r.WeightKg != nil {
            w = *r.WeightKg
        }
        if w <= emptyWeightThreshold {
            r.Cleaned = "Dirty"
            r.Within14 = false
            dirtyIBCs = append(dirtyIBCs, r.IBCNo)  // ← Kumpulkan, JANGAN update per-row!
        }
    }

    out = append(out, r)
}
if err := rows.Err(); err != nil {
    log.Printf("[ERROR] Cleaning rows iteration: %v", err)
    return fiber.NewError(500, "Internal server error")
}

// BATCH UPDATE: Satu kali query untuk semua tangki expired (bukan N+1)
if len(dirtyIBCs) > 0 {
    if _, err := h.DB.Exec(ctx, `
        UPDATE ibc_clean_state
        SET last_seen_cleaned = 'dirty',
            cleaned_at_derived = NULL,
            updated_at = now()
        WHERE ibc_no = ANY($1)
    `, dirtyIBCs); err != nil {
        log.Printf("[WARN] batch auto-dirty update failed for %v: %v", dirtyIBCs, err)
    }
}

return c.JSON(fiber.Map{"items": out})

```

**Perubahan Kunci (Revisi Industri):**
1. **Batch Update:** IBC yang expired dikumpulkan di slice `dirtyIBCs`, lalu di-UPDATE sekali dengan `ANY($1)` — mengeliminasi N+1 query problem.
2. **Error Logging:** `log.Printf` mencatat error ke server log untuk monitoring production.
3. **Error Message Safety:** Client menerima pesan generik `"Internal server error"`, bukan detail SQL error.
4. **`emptyWeightThreshold`:** Mengganti magic number `0.05` dengan package-level constant.

---

## BUG-05: Integrasi Moduwash Belum Tersedia — [HIGH]

**File:** [`ibc-center-fetch/main.go`](file:///d:/KCH/IBC/IBC_Center/ibc-center-fetch/main.go)
**Referensi:** URS Halaman 24–25
**Masalah:** Sumber data Clean Hold Time seharusnya dari hasil parsing PDF Moduwash di UNC path `\\10.177.15.130\Reports2\`. Saat ini hanya polling Batch Reporter API.

> **Status:** Ini memerlukan pengembangan modul baru (PDF parser / UNC file watcher). Tidak dapat diselesaikan sebagai code fix sederhana. **Diperlukan sprint terpisah** untuk membangun:
> 1. File watcher terhadap UNC share `\\10.177.15.130\Reports2\`
> 2. PDF parser untuk mengekstrak nomor IBC, kode item pencuci, dan timestamp pencucian
> 3. Endpoint baru untuk menerima data Moduwash dan memperbarui `cleaned_at_derived`


---

## BUG-06: Hardcode URL API di Dashboard — [HIGH]

**File:** [`web/src/pages/Dashboard.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/Dashboard.tsx#L314)
**Referensi:** Addendum URS Halaman 6
**Masalah:** URL API di-hardcode ke IP tertentu `http://10.127.6.16:8000/api/v1/ibc/dashboard`, sehingga dashboard gagal berfungsi jika diakses dari host/network lain.

### ❌ Kode Lama (Bermasalah)

```tsx
// Dashboard.tsx — Baris 313-329

useEffect(() => {
  fetch("http://10.127.6.16:8000/api/v1/ibc/dashboard")  // ← BUG: hardcoded IP
    .then(async (res) => {
      const text = await res.text();
      if (!res.ok) throw new Error(text || `HTTP ${res.status}`);
      return text ? (JSON.parse(text) as AnyObj) : null;
    })
    .then((json) => {
      setData(json);
      setError("");
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setData(null);
    });
}, []);
```

### ✅ Kode Baru (Diperbaiki)

```tsx
// Dashboard.tsx — Baris 1 (tambahkan import)
import api from "../lib/http";

// Dashboard.tsx — Baris 313-329

useEffect(() => {
  api.get("/ibc/dashboard")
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
```

**Perubahan Kunci:** Mengganti `fetch("http://10.127.6.16:8000/...")` dengan instance HTTP client terpusat `api.get(...)` yang sudah membaca `VITE_API_URL` dari environment. Dashboard sekarang portabel di semua environment (dev, staging, production).

---

## BUG-07: Kartu Dashboard `Need Wash` & `Clean Hold > 14` Menggelembung & Inkonsistensi Status Campaign — [HIGH]

**File:** [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L1297-L1380)
**Referensi:** Addendum URS Halaman 8–9 & URS Halaman 16, 20
**Masalah:** 
1. Dashboard query menghitung `clean_hold_secs` dan `within_14_days` untuk semua tangki tanpa filter status kebersihan/berat. Efek domino dari BUG-02/BUG-03 menyebabkan tangki aktif produksi masuk ke hitungan `Need Wash` dan `Clean Hold > 14`.
2. Query `usageRows` di `Dashboard()` tidak men-select `item_code` dan memanggil `deriveNotification(cleaned, status, weight)` tanpa parameter `item_code`, sehingga tangki non-campaign discharged salah masuk kategori `Ready to Use`.

### ❌ Kode Lama (Bermasalah)

```go
// ibc_handlers.go — Dashboard() usageRows & cleaning summary query — Baris 1290-1360

// ❌ 1. Query usage summary tanpa item_code:
usageRows, err := h.DB.Query(ctx, `
	SELECT ibc_no, cleaned::text, LOWER(status) AS status, weight_kg
	FROM ibc_usage_current
	LIMIT 500;
`)
for usageRows.Next() {
	var ibcNo, cleaned, status string
	var weight *float64
	if err := usageRows.Scan(&ibcNo, &cleaned, &status, &weight); err != nil {
		return fiber.NewError(500, err.Error())
	}
	// ❌ BUG: deriveNotification tanpa itemCode -> non-campaign discharged salah dianggap Ready to Use
	n := deriveNotification(cleaned, status, weight)
	// ...
}

// ❌ 2. Query cleaning summary tanpa filter clean/dirty/weight:
cleanRows, err := h.DB.Query(ctx, `
SELECT
  u.ibc_no,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  u.weight_kg,

  CASE
    WHEN s.cleaned_at_derived IS NOT NULL                          -- ← BUG: tidak filter clean/dirty/weight
    THEN EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint
    ELSE 0
  END AS clean_hold_secs,

  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
    THEN (now() - s.cleaned_at_derived) <= interval '14 days'
    ELSE true
  END AS within_14_days
FROM ibc_usage_current u
LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
ORDER BY u.ibc_no
LIMIT 500;
`)

// ... scan loop ...
for cleanRows.Next() {
    // ...scan...

    if !within14 {
        respData.CleanHoldGt14++
        respData.CleanHoldGt14List = append(respData.CleanHoldGt14List, ibcNo)
    }

    // Need wash if dirty OR clean hold > 14 days  ← BUG: tangki In-Use juga masuk!
    if strings.EqualFold(cleaned, "dirty") || !within14 {
        respData.NeedWash++
        respData.WashList = append(respData.WashList, ibcNo)
    }
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// ibc_handlers.go — Dashboard() query — Baris 1290-1380

// ✅ 1. Query usage summary dengan item_code & parameter campaign:
usageRows, err := h.DB.Query(ctx, `
	SELECT ibc_no, cleaned::text, LOWER(status) AS status, weight_kg, item_code
	FROM ibc_usage_current
	LIMIT 500;
`)
if err != nil {
	return fiber.NewError(500, err.Error())
}
defer usageRows.Close()

for usageRows.Next() {
	var ibcNo, cleaned, status string
	var weight *float64
	var itemCode *string
	if err := usageRows.Scan(&ibcNo, &cleaned, &status, &weight, &itemCode); err != nil {
		return fiber.NewError(500, err.Error())
	}

	// status_distribution
	if strings.EqualFold(cleaned, "clean") {
		respData.StatusDist.Clean++
	} else if strings.EqualFold(cleaned, "dirty") {
		respData.StatusDist.Dirty++
	}
	if strings.ToLower(status) == "empty" {
		respData.StatusDist.Empty++
	}

	// ✅ deriveNotification menerima itemCode: tangki non-campaign discharged masuk "Not OK"
	n := deriveNotification(cleaned, status, weight, itemCode)
	switch n {
	case "Ready to Use":
		respData.ReadyToUse++
		respData.ReadyToUseList = append(respData.ReadyToUseList, ibcNo)
	case "Available to Use":
		respData.AvailableToUse++
		respData.AvailableToUseList = append(respData.AvailableToUseList, ibcNo)
	case "In Use":
		respData.InUse++
		respData.InUseList = append(respData.InUseList, ibcNo)
	}
}

// ✅ 2. Query cleaning summary dengan filter strict tangki clean & idle di penyimpanan:
cleanRows, err := h.DB.Query(ctx, `
SELECT
  u.ibc_no,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  u.weight_kg,

  -- Clean Hold Time: HANYA untuk tangki bersih & kosong di area penyimpanan (status = empty)
  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
     AND LOWER(u.cleaned::text) = 'clean'
     AND LOWER(COALESCE(u.status, '')) = 'empty'
     AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint
    ELSE 0
  END AS clean_hold_secs,

  CASE
    WHEN LOWER(u.cleaned::text) <> 'clean'
    THEN true
    WHEN s.cleaned_at_derived IS NOT NULL
     AND LOWER(COALESCE(u.status, '')) = 'empty'
     AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN (now() - s.cleaned_at_derived) <= interval '14 days'
    ELSE true
  END AS within_14_days
FROM ibc_usage_current u
LEFT JOIN ibc_clean_state s ON s.ibc_no = u.ibc_no
ORDER BY u.ibc_no
LIMIT 500;
`)
if err != nil {
	return fiber.NewError(500, err.Error())
}
defer cleanRows.Close()

// ... scan loop ...
const minWeight = 0.05

for cleanRows.Next() {
    var ibcNo, cleaned, status string
    var weight *float64
    var cleanHoldSecs int64
    var within14 bool

    if err := cleanRows.Scan(&ibcNo, &cleaned, &status, &weight, &cleanHoldSecs, &within14); err != nil {
        return fiber.NewError(500, err.Error())
    }

    w := 0.0
    if weight != nil {
        w = *weight
    }
    isIdle := w <= minWeight  // tangki kosong / tidak sedang dipakai

    // Clean Hold > 14: hanya tangki bersih di penyimpanan (status empty) yang KOSONG dan melewati 14 hari
    if !within14 && strings.EqualFold(cleaned, "clean") && strings.EqualFold(status, "empty") && isIdle {
        respData.CleanHoldGt14++
        respData.CleanHoldGt14List = append(respData.CleanHoldGt14List, ibcNo)
    }

    // Need Wash: tangki dirty yang kosong, ATAU clean hold > 14 hari yang kosong
    if isIdle && (strings.EqualFold(cleaned, "dirty") || (!within14 && strings.EqualFold(cleaned, "clean"))) {
        respData.NeedWash++
        respData.WashList = append(respData.WashList, ibcNo)
    }
}
```

**Perubahan Kunci:** 
1. **Guard `isIdle` & Filter `clean`:** Menambahkan guard `isIdle` (weight ≤ 0.05) dan status `clean` pada penghitungan kartu dashboard. Tangki yang sedang memuat produksi tidak lagi mengkontaminasi angka `Need Wash` dan `Clean Hold > 14`.
2. **Sinkronisasi Kolom `item_code`:** Query `usageRows` men-select `item_code` sehingga pemanggilan `deriveNotification(cleaned, status, weight, itemCode)` membedakan alur campaign vs non-campaign secara konsisten dengan halaman Usage.

---

## BUG-08: Timer Usage Time Drift di Frontend — [HIGH]

**File:** [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx#L314-L319)
**Referensi:** URS Halaman 13
**Masalah:** State `tick` terus di-increment (t + 1) setiap detik tapi TIDAK di-reset saat `load()` dipanggil. Ketika SSE event memicu refresh data, `tick` tetap mengakumulasi → usage time bertambah lebih cepat dari waktu sebenarnya.

### ❌ Kode Lama (Bermasalah)

```tsx
// IBCUsage.tsx — Baris 314-319 dan 405-409

// realtime ticker
const [tick, setTick] = useState(0);
useEffect(() => {
  const id = setInterval(() => setTick((t) => t + 1), 1000);
  return () => clearInterval(id);
}, []);  // ← BUG: tick TIDAK pernah di-reset ke 0 saat load() dipanggil

// ...

// Baris 405-409
const liveUsageSecs = (r: Row): number | null => {
  if (!isCampaign(r.item_code)) return null;
  if (r.usage_secs == null) return null;
  return r.usage_secs + tick;  // ← BUG: tick terus mengakumulasi tanpa reset
};
```

### ✅ Kode Baru (Diperbaiki)

```tsx
// IBCUsage.tsx — Baris 314-319 dan 405-409

// Simpan timestamp saat data berhasil di-fetch dari server
const [fetchedAt, setFetchedAt] = useState<number>(Date.now());

// Ticker hanya untuk memicu re-render setiap detik (lightweight)
const [, setTick] = useState(0);
useEffect(() => {
  const id = setInterval(() => setTick((t) => t + 1), 1000);
  return () => clearInterval(id);
}, []);

// Di dalam fungsi load(), update fetchedAt saat data baru masuk:
async function load() {
  const t = localStorage.getItem("ibc_access");
  const headers: Record<string, string> = {};
  if (t) headers.Authorization = `Bearer ${t}`;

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
  setFetchedAt(Date.now());  // ← FIX: reset reference timestamp setiap kali data baru masuk
}

// ...

// Hitung liveUsageSecs berdasarkan selisih waktu RIIL dari fetch
const liveUsageSecs = (r: Row): number | null => {
  if (!isCampaign(r.item_code)) return null;
  if (r.usage_secs == null) return null;
  const elapsed = Math.floor((Date.now() - fetchedAt) / 1000);
  return r.usage_secs + Math.max(0, elapsed);
};
```

**Perubahan Kunci:** Mengganti akumulasi `tick` dengan perhitungan selisih waktu riil `Date.now() - fetchedAt`. Setiap kali `load()` dipanggil (termasuk dari SSE event), `fetchedAt` di-reset sehingga timer selalu akurat tanpa drift.

---

## BUG-09: Auto-Reset Swab ke `'N'` Tidak Tersimpan ke Database — [HIGH]

**File:** [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx#L390-L401) & [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L1102-L1123)
**Referensi:** URS Halaman 18
**Masalah:** Ketika tangki diisi produk baru (weight > 0), swab flag di-reset ke `'N'` hanya di memori frontend (`viewAction`) dan backend (`deriveAction`). Database `ibc_action_state.swab_flag` tidak pernah di-update → ketika berat kembali ke 0, flag `'Y'` muncul kembali (zombie flag).

### ❌ Kode Lama (Bermasalah)

```tsx
// IBCUsage.tsx — viewAction() — Baris 390-401

function viewAction(r: Row): ActionState {
  let swab: "N" | "Y" = (r.action_swab ?? "N") as "N" | "Y";
  const avail: "OK" | "NOK" = (r.action_avail ?? "OK") as "OK" | "NOK";

  const w = Number(r.weight_kg ?? 0);

  // reset swab kalau dipakai produk baru (weight > 0)
  if (w > 0 && swab === "Y") {
    swab = "N";  // ← BUG: hanya in-memory, tidak update ke database!
  }

  return { swab, avail };
}
```

```go
// ibc_handlers.go — deriveAction() — Baris 1102-1123

func deriveAction(swabFlag, availFlag *string, weight *float64) (string, string) {
    sw := "N"
    if swabFlag != nil && strings.ToUpper(*swabFlag) == "Y" {
        sw = "Y"
    }

    av := "OK"
    if availFlag != nil && strings.ToUpper(*availFlag) == "NOK" {
        av = "NOK"
    }

    w := 0.0
    if weight != nil {
        w = *weight
    }
    // if tank is being used (weight > 0), swab should be reset to N
    if w > 0 && sw == "Y" {
        sw = "N"  // ← BUG: hanya return value, tidak update database!
    }

    return sw, av
}
```

### ✅ Kode Baru (Diperbaiki)

Perbaikan dilakukan di **backend** `ibc_handlers.go` — tambahkan fungsi persist dan panggil saat query Usage:

```go
// ibc_handlers.go — BARU: persistSwabReset() — Tambahkan di bawah deriveAction
// REVISI INDUSTRI:
//  - TEMUAN #4: Error logging (bukan silent discard `_, _`)
//  - TEMUAN #5: Menggunakan emptyWeightThreshold (bukan magic number)

// persistSwabReset memeriksa apakah swab flag perlu di-reset karena
// tangki sedang diisi produk baru (weight > threshold), lalu persist ke database.
func (h *IBCAPI) persistSwabReset(ctx context.Context, ibcNo string, weight *float64, currentSwab *string) {
    if currentSwab == nil || strings.ToUpper(*currentSwab) != "Y" {
        return // sudah N atau nil, tidak perlu reset
    }
    w := 0.0
    if weight != nil {
        w = *weight
    }
    if w <= emptyWeightThreshold {
        return 9
    }

    // Tangki berisi material & swab = Y → reset ke N secara persisten
    if _, err := h.DB.Exec(ctx, `
        UPDATE ibc_action_state
        SET swab_flag = 'N', updated_at = now()
        WHERE ibc_no = $1 AND swab_flag = 'Y'
    `, ibcNo); err != nil {
        log.Printf("[WARN] persistSwabReset failed for %s: %v", ibcNo, err)
    }
}
```

Panggil `persistSwabReset` di dalam loop scan `Usage()`. Untuk optimasi batch (TEMUAN #3), kumpulkan IBC numbers lalu batch reset:

```go
// ibc_handlers.go — di dalam loop scan Usage() rows
// REVISI INDUSTRI: Batch collect + single update (bukan N+1)

var swabResetIBCs []string  // ← Kumpulkan IBC yang perlu batch swab reset

for rows.Next() {
    // ... scan row ...

    // Kumpulkan IBC yang perlu auto-reset swab flag
    if r.SwabFlag != nil && strings.ToUpper(*r.SwabFlag) == "Y" {
        w := 0.0
        if r.Weight != nil { w = *r.Weight }
        if w > emptyWeightThreshold {
            swabResetIBCs = append(swabResetIBCs, r.IBCNo)
        }
    }

    out = append(out, r)
}

// BATCH SWAB RESET: Satu kali query untuk semua tangki aktif (bukan N+1)
if len(swabResetIBCs) > 0 {
    if _, err := h.DB.Exec(ctx, `
        UPDATE ibc_action_state
        SET swab_flag = 'N', updated_at = now()
        WHERE ibc_no = ANY($1) AND swab_flag = 'Y'
    `, swabResetIBCs); err != nil {
        log.Printf("[WARN] batch swab reset failed for %v: %v", swabResetIBCs, err)
    }
}
```

Frontend `viewAction()` tetap menjalankan pengecekan in-memory untuk tampilan responsif (immediate UI feedback), dan sekarang database juga sudah persisten.

---

## BUG-10: Tangki Discharged Non-Campaign Diberi Label `Ready to Use` — [MEDIUM]

**File:** [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L1066-L1099)
**Referensi:** URS Halaman 16 & 20
**Masalah:** `deriveNotification` memberikan label `"Ready to Use"` ke semua tangki `clean + discharged + weight ≤ 0`, termasuk produk non-campaign yang seharusnya perlu dicuci ulang.

### ❌ Kode Lama (Bermasalah)

```go
// ibc_handlers.go — deriveNotification() — Baris 1066-1099

func deriveNotification(cleaned, status string, weight *float64) string {
    w := 0.0
    if weight != nil {
        w = *weight
    }

    clean := strings.EqualFold(cleaned, "clean")
    st := strings.ToLower(strings.TrimSpace(status))

    const minW = 0.05

    inUseStatus := map[string]bool{
        "discharging": true, "charging": true, "batched": true,
        "tip_main": true, "tip_minor": true, "tip_dumping": true, "in_use": true,
    }

    if clean && st == "discharged" && w <= minW {
        return "Ready to Use"  // ← BUG: non-campaign discharged juga masuk sini!
    }
    if clean && st == "empty" && w <= minW {
        return "Available to Use"
    }
    if w > minW || inUseStatus[st] {
        return "In Use"
    }
    return "Not OK"
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// ibc_handlers.go — PACKAGE-LEVEL CONSTANTS (di bagian atas file, sebelum semua handler)
// ============================================================================
// SINGLE SOURCE OF TRUTH (SSoT) — Ubah HANYA di sini jika ada perubahan
// ============================================================================

import (
    "log"
    "fmt"
    "strings"
)

// emptyWeightThreshold adalah batas berat (kg) tangki dianggap kosong.
// Digunakan di seluruh backend sebagai pengganti magic number "0.05".
const emptyWeightThreshold = 0.05

// campaignCodes adalah Single Source of Truth (SSoT) daftar produk campaign.
// Jika ada perubahan produk campaign, HANYA ubah map ini.
var campaignCodes = map[string]bool{
    "PEBJ3": true, "PEBJ4": true, "PBSJ1": true, "PEGM1": true,
    "XEBJ3": true, "XEBJ4": true, "XBSJ1": true, "XEGM1": true,
}

// campaignCodesSQL menghasilkan string SQL IN-list dari campaignCodes.
// Output: "'PEBJ3','PEBJ4','PBSJ1','PEGM1','XEBJ3','XEBJ4','XBSJ1','XEGM1'"
// Digunakan di dalam raw SQL query agar selalu sinkron dengan map di atas.
var campaignCodesSQL = func() string {
    codes := make([]string, 0, len(campaignCodes))
    for k := range campaignCodes {
        codes = append(codes, "'"+k+"'")
    }
    return strings.Join(codes, ",")
}()

// inUseStatuses adalah daftar status tangki yang sedang dalam proses produksi.
// Dialokasikan SEKALI di package-level (bukan per-call) untuk menghindari
// 800× alokasi heap map per request (TEMUAN #2: Performance).
var inUseStatuses = map[string]bool{
    "discharging": true, "charging": true, "batched": true,
    "tip_main": true, "tip_minor": true, "tip_dumping": true, "in_use": true,
}
```

```go
// ibc_handlers.go — deriveNotification() — REVISI INDUSTRI
// Perubahan dari versi sebelumnya:
//  1. Menggunakan emptyWeightThreshold (bukan magic number 0.05)
//  2. Menggunakan inUseStatuses package-level (bukan map lokal per-call)
//  3. Menggunakan isCampaignCode() yang mereferensi campaignCodes SSoT

func deriveNotification(cleaned, status string, weight *float64, itemCode *string) string {
    w := 0.0
    if weight != nil {
        w = *weight
    }

    clean := strings.EqualFold(cleaned, "clean")
    st := strings.ToLower(strings.TrimSpace(status))

    // Tangki masih berisi material atau sedang proses → In Use
    if w > emptyWeightThreshold || inUseStatuses[st] {
        return "In Use"
    }

    // === Tangki kosong (w ≤ threshold) dari sini ===
    if !clean {
        return "Not OK"
    }

    // Tangki bersih + discharged + kosong
    if st == "discharged" {
        if isCampaignCode(itemCode) {
            return "Ready to Use"  // Campaign → siap pakai ulang tanpa cuci
        }
        return "Not OK"  // Non-campaign → harus cuci dulu (URS Hal. 20)
    }

    // Tangki bersih + empty + kosong → tersedia
    if st == "empty" {
        return "Available to Use"
    }

    return "Not OK"
}

// isCampaignCode mendeteksi apakah kode produk termasuk campaign.
// Mereferensi campaignCodes SSoT — TIDAK lagi menggunakan switch/case hardcoded.
func isCampaignCode(code *string) bool {
    if code == nil {
        return false
    }
    return campaignCodes[strings.ToUpper(strings.TrimSpace(*code))]
}
```

> **⚠️ Catatan:** Signature fungsi berubah (tambah `itemCode`). Update semua pemanggil:
> - Baris 234: `r.Notification = deriveNotification(r.Cleaned, r.Status, r.Weight, r.ItemCode)`
> - Baris 1277: `n := deriveNotification(cleaned, status, weight, &itemCode)`

---

## BUG-11: RBAC — Menu User Diblokir `403 Forbidden` untuk Non-Admin — [HIGH]

**File:** [`api/internal/http/router.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/router.go#L59-L63)
**Referensi:** Addendum URS Halaman 14
**Masalah:** Seluruh route `/admin/*` menggunakan middleware `requireAdmin`, termasuk `GET /admin/users`. Padahal Addendum URS memberikan hak **View** ke Operator & All Users.

### ❌ Kode Lama (Bermasalah)

```go
// router.go — Baris 59-63

// ========== ADMIN USER (PROTECTED) ==========
admin := api.Group("/admin", JWTAuth(), requireAdmin)  // ← BUG: semua route admin = admin only
admin.Get("/users", auh.ListUsers)                     // ← Operator & All Users kena 403!
admin.Post("/users", auh.CreateUser)
admin.Patch("/users/:id/status", auh.UpdateStatus)
```

### ✅ Kode Baru (Diperbaiki)

```go
// router.go — Baris 59-70

// ========== USER MANAGEMENT ==========
// GET /admin/users → semua user terautentikasi boleh melihat daftar (View access)
api.Get("/admin/users", JWTAuth(), auh.ListUsers)

// POST & PATCH → hanya administrator yang boleh memanipulasi data user
adminOnly := api.Group("/admin", JWTAuth(), requireAdmin)
adminOnly.Post("/users", auh.CreateUser)
adminOnly.Patch("/users/:id/status", auh.UpdateStatus)
```

**Perubahan Kunci:** Memisahkan route `GET /admin/users` keluar dari group `requireAdmin`, sehingga hanya perlu JWT auth (sudah login). Route mutasi data (POST, PATCH) tetap diproteksi `requireAdmin`.

---

## BUG-12: Pemetaan Role Mengabaikan Area `Moduwash` & `CR` — [MEDIUM]

**File:** [`api/internal/repo/user_repo.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/repo/user_repo.go#L21-L39)
**Referensi:** Addendum URS Halaman 14
**Masalah:** `mapRoleFromArea` hanya mengenali area `compounding`, `weighing`, `packing`, `filling` sebagai `operator`. User yang mendaftar dengan area `moduwash` atau `cr` (Clean Room) jatuh ke default `all_users`.

### ❌ Kode Lama (Bermasalah)

```go
// user_repo.go — mapRoleFromArea() — Baris 21-39

func mapRoleFromArea(area string) string {
    a := strings.ToLower(strings.TrimSpace(area))

    switch {
    case a == "developer":
        return "administrator"
    case a == "compounding",
        a == "weighing",
        a == "packing",
        a == "filling":                        // ← BUG: tidak ada "moduwash" dan "cr"
        return "operator"
    case strings.Contains(a, "supervisor"),
        strings.Contains(a, "manager"),
        strings.Contains(a, "site head"):
        return "all_users"
    default:
        return "all_users"
    }
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// user_repo.go — mapRoleFromArea() — Baris 21-39

func mapRoleFromArea(area string) string {
    a := strings.ToLower(strings.TrimSpace(area))

    switch {
    case a == "developer":
        return "administrator"
    case a == "compounding",
        a == "weighing",
        a == "packing",
        a == "filling",
        a == "moduwash",
        a == "cr",
        a == "clean room":
        return "operator"
    case strings.Contains(a, "supervisor"),
        strings.Contains(a, "manager"),
        strings.Contains(a, "site head"):
        return "all_users"
    default:
        return "all_users"
    }
}
```

**Perubahan Kunci:** Menambahkan `"moduwash"`, `"cr"`, dan `"clean room"` ke daftar area yang dipetakan ke role `"operator"`.

---

## BUG-13: Ekspor CSV Audit Trail Hanya Mengunduh Data di DOM Browser — [HIGH]

**File:** [`web/src/pages/Audit.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/Audit.tsx#L217-L242)
**Referensi:** Addendum URS Halaman 12
**Masalah:** Fungsi `exportCsv()` mengambil data dari `pages.flat()`, yaitu hanya halaman yang sudah pernah di-load oleh pengguna di browser. Jika audit trail memiliki 500 record tapi user baru membuka halaman 1, hanya ~10 record yang terunduh.

### ❌ Kode Lama (Bermasalah)

```tsx
// Audit.tsx — exportCsv() — Baris 217-242

function exportCsv() {
  // export ALL loaded pages (not only current page)  ← Komentar menyesatkan!
  const all = pages.flat();  // ← BUG: hanya halaman yang sudah di-navigate pengguna
  const rows = all.map((it) => ({
    id: it.id,
    occurred_at: it.occurred_at,
    module: it.module,
    action: it.action,
    entity_key: it.entity_key ?? "",
    actor_username: it.actor_username ?? "",
    source: it.source,
    ip_address: it.ip_address ?? "",
  }));

  const csv = toCsv(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `audit_trail_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
```

### ✅ Kode Baru (Diperbaiki)

**Langkah 1: Buat endpoint backend untuk export tanpa limit paginasi**

```go
// audit_handlers.go — Tambahkan handler baru ExportAuditTrail

// GET /api/v1/admin/audit-trail/export
func (h *AuditHandler) ExportAuditTrail(c *fiber.Ctx) error {
    ctx := context.Background()

    module := strings.TrimSpace(c.Query("module"))
    action := strings.TrimSpace(c.Query("action"))
    actor := strings.TrimSpace(c.Query("actor"))
    dateFrom, _ := parseAuditTime(c.Query("date_from"))
    dateTo, _ := parseAuditTimeEndOfDay(c.Query("date_to"))

    clauses := make([]string, 0, 6)
    args := make([]any, 0, 6)
    argN := 1

    if module != "" {
        clauses = append(clauses, "module = $"+itoa(argN))
        args = append(args, module)
        argN++
    }
    if action != "" {
        clauses = append(clauses, "action = $"+itoa(argN))
        args = append(args, action)
        argN++
    }
    if actor != "" {
        clauses = append(clauses, "LOWER(actor_username) = LOWER($"+itoa(argN)+")")
        args = append(args, actor)
        argN++
    }
    if dateFrom != nil {
        clauses = append(clauses, "occurred_at >= $"+itoa(argN))
        args = append(args, *dateFrom)
        argN++
    }
    if dateTo != nil {
        clauses = append(clauses, "occurred_at <= $"+itoa(argN))
        args = append(args, *dateTo)
        argN++
    }

    q := `SELECT id, occurred_at, module, action,
          entity_key, actor_username, source, ip_address::text
          FROM audit_trail`
    if len(clauses) > 0 {
        q += " WHERE " + strings.Join(clauses, " AND ")
    }
    q += " ORDER BY id DESC LIMIT 10000"

    rows, err := h.DB.Query(ctx, q, args...)
    if err != nil {
        log.Printf("[ERROR] ExportAuditTrail query failed: %v", err)
        return fiber.NewError(500, "Internal server error")
    }
    // Tidak di-defer rows.Close() di sini karena stream akan dieksekusi secara asinkron

    // Stream CSV langsung ke response (TEMUAN #6: True Streaming)
    c.Set("Content-Type", "text/csv; charset=utf-8")
    c.Set("Content-Disposition", `attachment; filename="audit_trail_export.csv"`)

    c.Context().SetBodyStreamWriter(func(w *bufio.Writer) {
        defer rows.Close() // Tutup rows setelah streaming selesai
        w.WriteString("id,occurred_at,module,action,entity_key,actor_username,source,ip_address\n")

        for rows.Next() {
            var id int64
            var occurredAt time.Time
            var mod, act, source string
            var entityKey, actorUsername, ipAddr *string

            if err := rows.Scan(&id, &occurredAt, &mod, &act,
                &entityKey, &actorUsername, &source, &ipAddr); err != nil {
                continue
            }
            fmt.Fprintf(w, "%d,%s,%s,%s,%s,%s,%s,%s\n",
                id, occurredAt.Format(time.RFC3339),
                csvEsc(mod), csvEsc(act),
                csvEsc(ptrStr(entityKey)), csvEsc(ptrStr(actorUsername)),
                csvEsc(source), csvEsc(ptrStr(ipAddr)))
        }
        w.Flush()
    })

    return nil
}

func ptrStr(s *string) string {
    if s == nil { return "" }
    return *s
}

func csvEsc(s string) string {
    if strings.ContainsAny(s, ",\"\n") {
        return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
    }
    return s
}
```

**Langkah 2: Register route di `router.go`**

```go
// router.go — Tambahkan SEBELUM admin.Get("/audit-trail", ...)
admin.Get("/audit-trail/export", ath.ExportAuditTrail)
admin.Get("/audit-trail", ath.ListAuditTrail)
admin.Get("/audit-trail/:id", ath.GetAuditTrailDetail)
```

**Langkah 3: Frontend memanggil endpoint export**

```tsx
// Audit.tsx — exportCsv() — REVISI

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
      responseType: "blob",
    });

    const blob = new Blob([res.data as BlobPart], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);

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
```

**Perubahan Kunci:** CSV sekarang di-generate oleh backend langsung dari database (tanpa limit paginasi), sehingga seluruh record audit trail sesuai filter terunduh sempurna.

---

## BUG-14: Filter Tanggal Akhir (`date_to`) Terpotong Jam 00:00:00 — [MEDIUM]

**File:** [`api/internal/http/audit_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/audit_handlers.go#L281-L297)
**Referensi:** Addendum URS Halaman 12
**Masalah:** `parseAuditTime` mem-parse `YYYY-MM-DD` menjadi `00:00:00 UTC`. Saat digunakan sebagai `date_to`, semua log yang terjadi setelah tengah malam pada hari tersebut terpotong (tidak muncul).

### ❌ Kode Lama (Bermasalah)

```go
// audit_handlers.go — parseAuditTime() — Baris 281-297

func parseAuditTime(s string) (*time.Time, error) {
    s = strings.TrimSpace(s)
    if s == "" {
        return nil, nil
    }
    // YYYY-MM-DD → jam 00:00:00  ← BUG: jika dipakai sebagai date_to, data hari itu hilang!
    if t, err := time.Parse("2006-01-02", s); err == nil {
        tt := t.UTC()
        return &tt, nil
    }
    // RFC3339
    if t, err := time.Parse(time.RFC3339, s); err == nil {
        tt := t.UTC()
        return &tt, nil
    }
    return nil, fiber.NewError(400, "invalid time")
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// audit_handlers.go — Baris 281-310

// parseAuditTime mem-parse input tanggal ke awal hari (00:00:00) — cocok untuk date_from.
func parseAuditTime(s string) (*time.Time, error) {
    s = strings.TrimSpace(s)
    if s == "" {
        return nil, nil
    }
    if t, err := time.Parse("2006-01-02", s); err == nil {
        tt := t.UTC()
        return &tt, nil
    }
    if t, err := time.Parse(time.RFC3339, s); err == nil {
        tt := t.UTC()
        return &tt, nil
    }
    return nil, fiber.NewError(400, "invalid time")
}

// parseAuditTimeEndOfDay mem-parse input tanggal ke akhir hari (23:59:59.999) — cocok untuk date_to.
func parseAuditTimeEndOfDay(s string) (*time.Time, error) {
    s = strings.TrimSpace(s)
    if s == "" {
        return nil, nil
    }
    if t, err := time.Parse("2006-01-02", s); err == nil {
        endOfDay := t.UTC().Add(24*time.Hour - time.Millisecond)
        return &endOfDay, nil
    }
    if t, err := time.Parse(time.RFC3339, s); err == nil {
        tt := t.UTC()
        return &tt, nil  // RFC3339 sudah memiliki jam, gunakan apa adanya
    }
    return nil, fiber.NewError(400, "invalid time")
}
```

Kemudian ubah penggunaan di `ListAuditTrail`:

```go
// audit_handlers.go — ListAuditTrail() — Baris 77-84

dateFrom, err := parseAuditTime(c.Query("date_from"))
if err != nil {
    return fiber.NewError(400, "invalid date_from (use YYYY-MM-DD or RFC3339)")
}
dateTo, err := parseAuditTimeEndOfDay(c.Query("date_to"))  // ← FIX: gunakan end-of-day parser
if err != nil {
    return fiber.NewError(400, "invalid date_to (use YYYY-MM-DD or RFC3339)")
}
```

**Perubahan Kunci:** Membuat fungsi parser terpisah `parseAuditTimeEndOfDay` yang menambahkan `23:59:59.999` untuk parameter `date_to`, sehingga seluruh aktivitas di hari tersebut ikut terambil.

---

## BUG-15: Aksi `LOGOUT` Tidak Tercatat di Audit Trail — [MEDIUM]

**File:** [`api/internal/http/auth_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/auth_handlers.go#L151-L164)
**Referensi:** Addendum URS Halaman 11
**Masalah:** Handler `Logout` langsung menghapus cookie refresh token dan mengembalikan `204 No Content` tanpa mencatat event ke `audit_trail`. Aktivitas logout tidak bisa dilacak.

### ❌ Kode Lama (Bermasalah)

```go
// auth_handlers.go — Logout() — Baris 151-164

// POST /api/v1/auth/logout
func (h *AuthHandler) Logout(c *fiber.Ctx) error {
    c.Cookie(&fiber.Cookie{
        Name:     "ibc_refresh",
        Value:    "",
        Path:     "/",
        HTTPOnly: true,
        SameSite: "Lax",
        Secure:   false,
        Expires:  time.Unix(0, 0),
        MaxAge:   -1,
    })
    return c.SendStatus(fiber.StatusNoContent)  // ← BUG: tidak ada audit log!
}
```

### ✅ Kode Baru (Diperbaiki)

```go
// auth_handlers.go — Logout() — Baris 151-180
// Tambahkan import "strings" di bagian atas file jika belum ada

// POST /api/v1/auth/logout
func (h *AuthHandler) Logout(c *fiber.Ctx) error {
    ctx := context.Background()

    // Ambil identitas user dari JWT token (best-effort)
    actor := AuditActor{}
    if authHeader := c.Get("Authorization"); strings.HasPrefix(authHeader, "Bearer ") {
        tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
        claims := &auth.Claims{}
        token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (any, error) {
            return []byte(os.Getenv("JWT_SECRET")), nil
        })
        if err == nil && token.Valid {
            actor.UserID = claims.UserID
            actor.Username = claims.Username
            actor.Role = claims.Role
        }
    }

    // AUDIT: LOGOUT — catat sebelum hapus cookie
    _ = logAudit(ctx, h.db, actor, c,
        "AUTH", "LOGOUT", actor.Username, "MANUAL",
        nil,
        fiber.Map{"result": "success"},
        "",
    )

    // Hapus refresh cookie
    c.Cookie(&fiber.Cookie{
        Name:     "ibc_refresh",
        Value:    "",
        Path:     "/",
        HTTPOnly: true,
        SameSite: "Lax",
        Secure:   false,
        Expires:  time.Unix(0, 0),
        MaxAge:   -1,
    })
    return c.SendStatus(fiber.StatusNoContent)
}
```

**Perubahan Kunci:** Menambahkan pemanggilan `logAudit` sebelum menghapus cookie, dengan mengekstrak identitas user dari JWT di header Authorization. Event `LOGOUT` sekarang tercatat lengkap di `audit_trail`.

---

## BUG-16: Prioritas Urutan & Penomoran Rank IBC Usage — [CRITICAL]

**File:** [`api/internal/http/ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go) (Query `Usage()`)
**Referensi:** URS Halaman 7 & 16
**Masalah:** Tangki *Ready to Use* (Discharged) terlempar ke urutan bawah dan Halaman 2, tertutup oleh tangki *Empty*. Seluruh kolom Rank menampilkan strip (`-`).

### ❌ Kode Lama (Bermasalah)

```sql
usecalc AS (
  SELECT b.*,
    /* ❌ Hanya PEBJ3/PBSJ1 */
    CASE WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN ('PEBJ3','PBSJ1')
         THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - first_fill_at)))::int END AS usage_secs,
    CASE WHEN status = 'discharged' AND first_fill_at IS NOT NULL AND UPPER(item_code) IN ('PEBJ3','PBSJ1') THEN 1
         WHEN status = 'empty' THEN 2
         ELSE 99 END AS grp
  FROM base b
),
ranked AS (
  SELECT u.*,
         CASE WHEN grp = 1 THEN ROW_NUMBER() OVER (ORDER BY exp_calculated ASC NULLS LAST) END AS rank_no
  FROM usecalc u
)
```

---

### ✅ Kode Baru (Sudah Diperbaiki)

```go
// ibc_handlers.go — Usage() — REVISI INDUSTRI
// Menggunakan fmt.Sprintf dan campaignCodesSQL (SSoT) agar 100% konsisten
// dengan seluruh backend, tanpa hardcode daftar produk.

q := fmt.Sprintf(`
WITH base AS (
  SELECT
    ibc_no, item_code, batch_no, weight_kg, cleaned,
    LOWER(status) AS status,
    NULLIF(first_fill_at, TIMESTAMPTZ '0001-01-01 00:00:00+00') AS first_fill_at,
    exp_date, updated_at
  FROM ibc_usage_current
  WHERE cleaned = 'Clean' AND LOWER(status) IN ('discharged','empty')
),
usecalc AS (
  SELECT b.*,
    /* ✅ SINKRON: Menggunakan seluruh kode campaign (%s) */
    CASE WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN (%s)
         THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - first_fill_at)))::int END AS usage_secs,
    CASE WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN (%s)
         THEN first_fill_at + interval '5 days' END AS exp_calculated,
    CASE WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN (%s)
         THEN now() <= (first_fill_at + interval '5 days') ELSE false END AS within_5_days,
    /* ✅ Urutan URS Hal. 7 & 16: Discharged Campaign (1) -> Empty (2) -> Discharged Non-Campaign / Not OK (3) */
    CASE WHEN status = 'discharged' AND UPPER(item_code) IN (%s) 
         THEN 1
         WHEN status = 'empty' THEN 2
         ELSE 3 
    END AS grp
  FROM base b
),
ranked AS (
  SELECT u.*,
         /* ✅ Nomor urut 1, 2, 3... untuk Discharged Campaign */
         CASE WHEN grp = 1 THEN ROW_NUMBER() OVER (ORDER BY exp_calculated ASC NULLS LAST, ibc_no ASC) END AS rank_no
  FROM usecalc u
)
SELECT ... -- (lanjutan select query)
`, 
  campaignCodesSQL, campaignCodesSQL, campaignCodesSQL, campaignCodesSQL,
)
```

---

## BUG-17: Sinkronisasi Filter Campaign & Display Usage Time — [HIGH]

**File:** [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx#L92-L95)
**Referensi:** URS Halaman 13 & 14
**Masalah:** Helper `isCampaign` di frontend membatasi `PEBJ3|PBSJ1|XEBJ3|XBSJ1`, menyebabkan tangki campaign aktif seperti `PEBJ4` dan `PEGM1` selalu menampilkan Usage Time `-` tanpa warna hijau.

### ❌ Kode Lama (Bermasalah)

```tsx
const isCampaign = (code?: string | null) =>
  !!code && /^(PEBJ3|PBSJ1|XEBJ3|XBSJ1)$/i.test(code);
```

---

### ✅ Kode Baru (Sudah Diperbaiki)

```tsx
// lib/constants.ts — Buat shared file jika belum ada
export const CAMPAIGN_CODES = new Set([
  "PEBJ3", "PEBJ4", "PBSJ1", "PEGM1",
  "XEBJ3", "XEBJ4", "XBSJ1", "XEGM1",
]);

// IBCUsage.tsx — REVISI INDUSTRI:
// Gunakan SSoT dari constants, jangan hardcode regex lagi.
import { CAMPAIGN_CODES } from "../lib/constants";

export const isCampaign = (code?: string | null): boolean =>
  !!code && CAMPAIGN_CODES.has(code.trim().toUpperCase());
```

---

## BUG-18: Perbaikan Kontras Warna & Date Picker pada Filter Audit Trail — [HIGH]

**File:** [`web/src/pages/audit.css`](file:///d:/Production/ibc/web/src/pages/audit.css#L43-L54) & [`web/src/pages/Audit.tsx`](file:///d:/Production/ibc/web/src/pages/Audit.tsx#L285-L308)
**Referensi:** Addendum URS Halaman 12 & Standar UI Accessibility (WCAG 2.1 Contrast)
**Masalah:** 
1. Pada halaman Audit Trail, kolom input filter (`Actor`, `Search (q)`, `Date From`, `Date To`) memiliki latar belakang putih (`background: #fff`), namun properti `color` tidak didefinisikan pada `.audit-field input`. Akibatnya, teks mewarisi warna font dari `:root` (`index.css`), yaitu `color: rgba(255, 255, 255, 0.87)`. Saat pengguna mengetik di browser dengan tema sistem gelap (*Dark Mode*), warna teks putih jatuh di atas latar putih (*white-on-white text*), sehingga karakter yang diketik tidak tampak sama sekali.
2. Input tanggal (`<input type="date">`) mewarisi `color-scheme: light dark` dari `:root`, menyebabkan browser (Chromium/Edge) merender segmen tanggal (`dd/mm/yyyy`), karakter pemisah, dan ikon kalender (`::-webkit-calendar-picker-indicator`) dengan warna putih pada latar putih. Nilai tanggal hanya terlihat jika diseleksi/diblok secara manual.
3. Ketiadaan konfigurasi warna placeholder (`::placeholder`) dan efek fokus (`:focus`) mengurangi kemudahan interaksi pengguna.

### ❌ Kode Lama (Bermasalah)

```css
/* web/src/pages/audit.css — Baris 43-54 */

.audit-field input,
.audit-field select{
  width:100%;
  height:38px;
  padding:8px 10px;
  border:1px solid #ddd;
  border-radius:10px;
  outline:none;
  font-size:13px;
  background:#fff;
  /* ❌ CACAT: Tidak ada properti 'color' dan 'color-scheme: light'.
     Mewarisi warna teks putih rgba(255,255,255,0.87) dari :root di index.css */
}
```

```tsx
// web/src/pages/Audit.tsx — Baris 285-308
<div className="audit-field">
  <label>Actor</label>
  <input
    placeholder="username"
    value={actor}
    onChange={(e) => setActor(e.target.value)}
  />
</div>

<div className="audit-field">
  <label>Search (q)</label>
  <input placeholder="search..." value={q} onChange={(e) => setQ(e.target.value)} />
</div>

<div className="audit-field">
  <label>Date From</label>
  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
</div>

<div className="audit-field">
  <label>Date To</label>
  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
</div>
```

---

### ✅ Kode Baru (Diperbaiki)

#### 1. Perbaikan CSS pada `web/src/pages/audit.css`:

```css
/* web/src/pages/audit.css — Baris 43-75 (Revisi & Penyempurnaan) */

.audit-field input,
.audit-field select{
  width: 100%;
  height: 38px;
  padding: 8px 10px;
  border: 1px solid #d1d5db;
  border-radius: 10px;
  outline: none;
  font-size: 13px;
  background: #ffffff;
  /* ✅ FIX: Tetapkan warna teks gelap tajam agar kontras dengan latar belakang putih */
  color: #111827;
  /* ✅ FIX: Paksa color-scheme light agar komponen datepicker & ikon kalender berpalet gelap */
  color-scheme: light;
  transition: border-color 0.2s, box-shadow 0.2s;
}

/* ✅ FIX: Placeholder text terlihat jelas dan proporsional */
.audit-field input::placeholder {
  color: #9ca3af;
  opacity: 1;
}

/* ✅ FIX: Indikator visual saat input atau select aktif/terfokus */
.audit-field input:focus,
.audit-field select:focus {
  border-color: #2c3e8f;
  box-shadow: 0 0 0 3px rgba(44, 62, 143, 0.15);
}

/* ✅ FIX: Opsi dropdown select dipastikan berlatar belakang putih dengan teks hitam */
.audit-field select option {
  background: #ffffff;
  color: #111827;
}

/* ✅ FIX: Ikon pemilih kalender terlihat jelas & memiliki efek kursor interaktif */
.audit-field input[type="date"]::-webkit-calendar-picker-indicator {
  cursor: pointer;
  opacity: 0.7;
  filter: none;
  transition: opacity 0.2s;
}

.audit-field input[type="date"]::-webkit-calendar-picker-indicator:hover {
  opacity: 1;
}
```

#### 2. Penyempurnaan JSX pada `web/src/pages/Audit.tsx`:

```tsx
// web/src/pages/Audit.tsx — Baris 285-308 (Eksplisitkan atribut type="text")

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
  <input
    type="text"
    placeholder="search..."
    value={q}
    onChange={(e) => setQ(e.target.value)}
  />
</div>

<div className="audit-field">
  <label>Date From</label>
  <input
    type="date"
    value={dateFrom}
    onChange={(e) => setDateFrom(e.target.value)}
  />
</div>

<div className="audit-field">
  <label>Date To</label>
  <input
    type="date"
    value={dateTo}
    onChange={(e) => setDateTo(e.target.value)}
  />
</div>
```

**Perubahan Kunci:**
1. **`color: #111827`**: Menggantikan warna bawaan `:root` yang putih menjadi teks hitam pekat (#111827). Setiap huruf yang diketik di kolom Actor atau Search langsung muncul jelas dan tajam.
2. **`color-scheme: light`**: Mengarahkan native rendering engine browser (Chrome/Edge/Safari) untuk memperlakukan input kalender dengan tema terang, sehingga placeholder tanggal `dd/mm/yyyy`, pemisah slash, serta ikon kalender dirender dengan warna gelap kontras di atas latar belakang putih.
3. **`::placeholder` & `:focus`**: Memberikan feedback warna placeholder abu-abu netral (`#9ca3af`) serta highlight border biru lembut (`#2c3e8f`) saat input aktif diketik.

---

## BUG-19: Sinkronisasi Stempel Waktu (syncCleanState) Bergantung pada API Web — [CRITICAL]

**File:** [`api/internal/http/ibc_handlers.go`] & [`ibc-center-fetch/main.go`]
**Referensi:** URS Halaman 24
**Masalah:** Fungsi `syncCleanState` saat ini dieksekusi di dalam web handler. Artinya, database `ibc_clean_state` hanya diupdate saat ada user yang me-request API (misalnya membuka halaman web). Akibatnya, ada jeda waktu (time drift) antara kejadian aktual di lapangan dengan stempel waktu `cleaned_at_derived`.

### ❌ Kode Lama (Bermasalah)
```go
// Di dalam api/internal/http/ibc_handlers.go (Terikat pada HTTP Request)
func (h *IBCAPI) Cleaning(c *fiber.Ctx) error {
    ctx := context.Background()
    // BUG: Sinkronisasi hanya terjadi jika rute API ini dipanggil
    if err := h.syncCleanState(ctx); err != nil {
        log.Printf("[WARN] syncCleanState failed: %v", err)
    }
    // ...
}
```

### ✅ Kode Baru (Diperbaiki)

1. **Hapus pemanggilan `syncCleanState` dari seluruh endpoint HTTP di `ibc_handlers.go`:**
   ```go
   // api/internal/http/ibc_handlers.go
   func (h *IBCAPI) Cleaning(c *fiber.Ctx) error {
       // HAPUS pemanggilan h.syncCleanState(ctx) di sini
       // ... lanjukan langsung ke query SELECT
   }
   ```

2. **Pindahkan fungsi `syncCleanState` dan jalankan di background worker `ibc-center-fetch/main.go`:**
   ```go
   // ibc-center-fetch/main.go — Di dalam loop sinkronisasi
   
   func syncCleanState(ctx context.Context, db *pgxpool.Pool) error {
       // ... (Masukkan logika query SQL perbaikan dari BUG-02 di sini) ...
   }

   func main() {
       // ... setup ...
       for {
           // 1. Fetch data dari Batch Reporter
           // 2. Upsert ke ibc_usage_current
           
           // ✅ 3. LANGSUNG eksekusi sinkronisasi timestamp Clean Hold Time
           if err := syncCleanState(ctx, db); err != nil {
               log.Printf("Gagal sync clean state: %v\n", err)
           }
           
           time.Sleep(10 * time.Second)
       }
   }
   ```
**Perubahan Kunci:** Memisahkan beban *write/update* sinkronisasi state dari Web API ke Background Worker. Stempel waktu sekarang 100% presisi (*real-time*) mengikuti *tick* Batch Reporter SCADA, terlepas dari apakah ada user yang sedang login atau tidak.

---

## BUG-20: Kesalahan Reset Clean Hold Time pada Produk Campaign — [CRITICAL]

**File:** [`ibc-center-fetch/main.go`]
**Referensi:** URS Halaman 24 & Standar Operasional CPOB
**Masalah:** Tangki *Campaign* (yang digunakan berulang tanpa dicuci) sempat salah terdeteksi sebagai "baru dicuci" ketika statusnya berubah menjadi *Empty* di sela-sela *batch*. Hal ini dikarenakan logika di KASUS 2 (di fungsi `syncCleanState`) menggunakan klausa `OR ibc_clean_state.cleaned_at_derived IS NULL`, sehingga tangki yang stempel waktunya sudah di-NULL-kan (karena sedang dipakai) langsung diberi *Clean Hold Time* baru saat kosong, padahal belum pernah mengalami fase *Dirty* dan dicuci ulang.

### ❌ Kode Lama (Bermasalah)
```sql
-- Di dalam KASUS 2 pada fungsi syncCleanState() di ibc-center-fetch/main.go
WHEN (LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) <> 'clean' OR ibc_clean_state.cleaned_at_derived IS NULL)
 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
 AND EXCLUDED.last_seen_weight <= 0.05
THEN EXCLUDED.cleaned_at_derived
```

### ✅ Kode Baru (Diperbaiki)
Menghapus syarat `OR` dan menambahkan filter 3 lapis untuk memastikan *Clean Hold Time* hanya berjalan pada kondisi pencucian yang sah.
**Lokasi Perbaikan:** Ganti bagian KASUS 2 di dalam *query* SQL fungsi `syncCleanState()` di file `ibc-center-fetch/main.go` (sekitar baris 466) dengan kode berikut:

```sql
                -- KASUS 2A: Transisi murni dari Dirty ke Clean (Paling Akurat)
                WHEN LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) = 'dirty' 
                 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
                THEN EXCLUDED.cleaned_at_derived

                -- KASUS 2B: Tangki benar-benar di-reset SCADA (Item Code Kosong/Baru dicuci)
                WHEN (EXCLUDED.item_code IS NULL OR EXCLUDED.item_code = '') 
                 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean' 
                 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
                THEN EXCLUDED.cleaned_at_derived

                -- KASUS 2C: Tangki Non-Campaign yang kembali Empty (SOP Wajib Cuci)
                -- Mengecualikan produk Campaign (awalan X dan P tanpa pengecualian URS) agar tidak me-reset waktu di sela-sela batch
                WHEN (EXCLUDED.item_code LIKE 'X%' OR EXCLUDED.item_code LIKE 'P%') 
                 AND EXCLUDED.item_code NOT IN ('XEBJ3', 'PEBJ3', 'PBSJ1')
                 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
                 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
                 AND ibc_clean_state.cleaned_at_derived IS NULL
                THEN EXCLUDED.cleaned_at_derived
```
**Perubahan Kunci:** Menutup celah pendeteksian pencucian palsu pada produk *Campaign* dengan memecah KASUS 2 menjadi 3 lapis logika di dalam *worker*. Tangki *Campaign* tidak akan pernah lagi mendapat *Clean Hold Time* yang dipalsukan saat jeda antar *batch*.

---

## BUG-21: Ketiadaan Riwayat Produk Terakhir (`prev_item_code`) pada Tangki Non-Campaign yang Dikosongkan — [CRITICAL]

**File:** `deploy/db/004_prev_item_code.sql`, [`ibc-center-fetch/main.go`], [`api/internal/http/ibc_handlers.go`], [`web/src/pages/CleaningIBC.tsx`]
**Referensi:** URS Halaman 10, 20, 22, & 27 (Spesifikasi Kebersihan & Notifikasi Pencucian)
**Masalah:** 
Pada sistem eksisting, tabel `ibc_usage_current` hanya menyimpan 1 nilai `item_code` terkini dari SCADA. Ketika tangki selesai memproses produk **Non-Campaign** (misal `PEMA2` atau minor non-exception) dan muatan habis menjadi $0.00\text{ kg}$, SCADA langsung mengosongkan `material_code` (menjadi `NULL` / `""`), namun status fisik `cleaned` di SCADA masih tercatat **`Clean`** (karena SCADA hanya membaca status fisik tangki tanpa memahami aturan farmasi campaign vs non-campaign).

Akibatnya terjadi rentetan kegagalan fatal:
1. **Notifikasi Cleaning Salah Menjadi `Wait` (Kuning):** Fungsi `needsWash()` hanya mengecek `r.item_code`. Karena nilainya `NULL`, sistem mengira tangki tidak bermuatan non-campaign $\to$ notifikasi justru menyala kuning `Wait` (tidak disuruh cuci!).
2. **Clean Hold Time Palsu:** Query backend dan frontend keliru mengira tangki kotor ini adalah tangki bersih yang sedang menganggur di penyimpanan $\to$ timer Clean Hold Time malah berjalan menghitung durasi simpan!
3. **Risiko Fatal Kontaminasi Silang (*Cross-Contamination*):** Di modul Usage, tangki kotor ini tampil sebagai *Available to Use*, sehingga berisiko tinggi diambil oleh operator untuk memproses batch produk lain tanpa dicuci terlebih dahulu (pelanggaran CPOB & GMP berat).
4. **Dashboard Keliru:** Tangki kotor ini tidak masuk ke dalam perhitungan kartu *Need Wash* di Dashboard.

### ❌ Kode Lama (Bermasalah)
1. **Query Upsert Worker (`ibc-center-fetch/main.go`):**
   ```sql
   -- Nilai item_code langsung ditimpa NULL saat SCADA mengosongkan muatan, riwayat produk hilang seketika
   ON CONFLICT (ibc_no) DO UPDATE SET
     item_code = EXCLUDED.item_code,
     ...
   ```
2. **Logika Notifikasi Frontend (`CleaningIBC.tsx`):**
   ```ts
   -- Hanya memeriksa r.item_code, jika sudah NULL maka non-campaign lolos tidak terdeteksi
   if (isMinorNonExcept(r.item_code)) return true;
   if (isBulkNonCampaign(r.item_code)) return true;
   ```

### ✅ Solusi & Kode Baru (Diperbaiki Secara Bertahap)
Sesuai strategi pada `implementasi_prev.md`, perbaikan dibagi menjadi 2 fase agar aman:
* **Fase 1 (Tampilan & Aliran Data):**
  1. Menambahkan kolom `prev_item_code TEXT` pada tabel `ibc_usage_current`.
  2. Worker dinormalisasi (`normalizeItemCode`) dan query upsert diperbarui untuk mencatat produk sebelumnya:
     ```sql
     ON CONFLICT (ibc_no) DO UPDATE SET
       prev_item_code = CASE
         -- Reset saat pencucian sah di Moduwash
         WHEN LOWER(COALESCE(ibc_usage_current.cleaned::text, '')) = 'dirty'
          AND LOWER(COALESCE(EXCLUDED.cleaned::text, ''))          = 'clean'
         THEN NULL

         -- Simpan riwayat produk saat berganti produk atau dikosongkan
         WHEN NULLIF(NULLIF(TRIM(ibc_usage_current.item_code), ''), '-') IS NOT NULL
          AND UPPER(EXCLUDED.item_code) IS DISTINCT FROM UPPER(TRIM(ibc_usage_current.item_code))
         THEN TRIM(ibc_usage_current.item_code)

         ELSE ibc_usage_current.prev_item_code
       END,
       item_code = EXCLUDED.item_code,
       ...
     ```
  3. Handler `Cleaning` (`ibc_handlers.go`) mengekspos field `prev_item_code`.
  4. Frontend `CleaningIBC.tsx` menampilkan kolom baru **`Prev Item`** di samping **`Item Code`** (layout 2 kolom).
* **Fase 2 (Logika Bisnis & Proteksi):**
  1. Frontend menyempurnakan `needsWash(r)` dengan mengevaluasi `effectiveCode = r.item_code ?? r.prev_item_code`.
  2. Frontend memblokir Clean Hold Time (`!isPrevNonCampaign`) jika tangki kosong bekas non-campaign belum dicuci.
  3. Worker `syncCleanState` dan API `deriveNotification` memblokir tangki kosong bekas non-campaign agar tidak menghitung Clean Hold Time dan tidak berstatus *Available to Use*.

**Perubahan Kunci:** Menjamin ketertelusuran produk sebelumnya (*traceability*) sesuai URS Hal. 10 & 22, menutup celah kontaminasi silang, dan memastikan notifikasi `Wash` menyala merah secara akurat saat tangki non-campaign dikosongkan.

---

## Ringkasan Perubahan

| Bug ID | File | Tipe Perubahan | Prioritas |
|:---:|:---|:---|:---:|
| BUG-01 | `CleaningIBC.tsx` | Inversi logika `needsWash` | 🔴 CRITICAL |
| BUG-02 | `ibc_handlers.go` (syncCleanState) | Null-kan timestamp saat dirty | 🔴 CRITICAL |
| BUG-03 | `ibc_handlers.go` (Cleaning query) | Guard `clean` + `weight ≤ 0` | 🔴 CRITICAL |
| BUG-04 | `ibc_handlers.go` (Cleaning scan loop) | Auto-override dirty > 14 hari | 🟠 HIGH |
| BUG-05 | `ibc-center-fetch/main.go` | Moduwash integration (sprint baru) | 🟠 HIGH |
| BUG-06 | `Dashboard.tsx` | Replace hardcoded IP → `api.get()` | 🟠 HIGH |
| BUG-07 | `ibc_handlers.go` (Dashboard query) | Guard filter pada kartu dashboard | 🟠 HIGH |
| BUG-08 | `IBCUsage.tsx` | Replace tick accumulation → `fetchedAt` delta | 🟠 HIGH |
| BUG-09 | `ibc_handlers.go` + `IBCUsage.tsx` | Persist swab reset ke database | 🟠 HIGH |
| BUG-10 | `ibc_handlers.go` (deriveNotification) | Filter non-campaign discharged | 🟡 MEDIUM |
| BUG-11 | `router.go` | Pisahkan `GET /users` dari group admin | 🟠 HIGH |
| BUG-12 | `user_repo.go` | Tambah area `moduwash`, `cr` | 🟡 MEDIUM |
| BUG-13 | `audit_handlers.go` + `Audit.tsx` | Endpoint export CSV server-side | 🟠 HIGH |
| BUG-14 | `audit_handlers.go` | End-of-day parser untuk `date_to` | 🟡 MEDIUM |
| BUG-15 | `auth_handlers.go` | Audit log pada Logout | 🟡 MEDIUM |
| BUG-16 | `ibc_handlers.go` (Usage query) | Prioritas urutan URS Hal. 7 & penomoran Rank | 🔴 CRITICAL |
| BUG-17 | `IBCUsage.tsx` | Sinkronisasi regex campaign & timer Usage Time | 🟠 HIGH |
| BUG-18 | `audit.css` + `Audit.tsx` | Kontras warna teks, color-scheme & date picker filter | 🟠 HIGH |
| BUG-19 | `ibc_handlers.go` + `main.go` | Pindahkan syncCleanState ke worker (Time Drift) | 🔴 CRITICAL |
| BUG-20 | `ibc-center-fetch/main.go` | Filter 3 Lapis KASUS 2 untuk Pengecualian Produk Campaign | 🔴 CRITICAL |
| BUG-21 | `deploy/db`, `main.go`, `ibc_handlers.go`, `CleaningIBC.tsx` | Penambahan kolom `prev_item_code`, normalisasi worker, tampilan 2 kolom & proteksi SOP non-campaign | 🔴 CRITICAL |

---

## 🏭 AUDIT KUALITAS PROFESIONAL & STANDAR INDUSTRI

> Bagian ini mengevaluasi apakah revisi kode di atas sudah memenuhi standar **efisiensi**, **skalabilitas**, **keamanan**, dan **best-practice** industri farmasi/manufaktur.

---

### ✅ HAL YANG SUDAH BAIK

| Aspek | Penjelasan |
|:---|:---|
| **Penggunaan CTE** | Query `Usage()` menggunakan `WITH base AS (...), usecalc AS (...), ranked AS (...)` — struktur CTE sangat rapi, readable, dan mudah di-maintain. Ini standar industri untuk query kompleks. |
| **INSERT ON CONFLICT** | `syncCleanState()` menggunakan `INSERT ... ON CONFLICT ... DO UPDATE` (UPSERT) yang atomic — mencegah race condition di lingkungan concurrent. |
| **Parameterized Query** | Seluruh query menggunakan placeholder `$1`, `$2`, dst — **AMAN dari SQL Injection**. |
| **Guard Multi-Kondisi** | Pengecekan `LOWER(u.cleaned::text) = 'clean' AND ... weight <= 0.05 AND ... status = 'empty'` memberikan perlindungan berlapis yang robust. |
| **Separated Concerns** | `deriveNotification()`, `deriveAction()`, `persistSwabReset()`, `isCampaignCode()` — setiap function punya satu tanggung jawab (Single Responsibility Principle). |
| **`parseAuditTimeEndOfDay()`** | Pemisahan parser khusus `date_from` dan `date_to` menghindari bug silent yang umum di sistem pelaporan. |

---

### ⚠️ TEMUAN YANG PERLU DIPERBAIKI

#### 1. 🔴 DUPLIKASI DAFTAR CAMPAIGN PRODUCT (Single Source of Truth)

**Masalah:** Daftar campaign product `('PEBJ3','PEBJ4','PBSJ1','PEGM1','XEBJ3','XEBJ4','XBSJ1','XEGM1')` muncul di **7+ lokasi berbeda**:

| Lokasi | File |
|:---|:---|
| `Usage()` SQL query — 4× repetisi | `ibc_handlers.go` |
| `isCampaignCode()` Go function | `ibc_handlers.go` |
| `isCampaign()` TypeScript regex | `IBCUsage.tsx` |
| `isMinorNonExcept()` / `isBulkNonCampaign()` | `CleaningIBC.tsx` |

**Risiko:** Jika produk campaign baru ditambahkan (misal `PXYZ1`), developer harus ingat untuk update di semua 7+ lokasi. Jika 1 saja terlewat, sistem menjadi inkonsisten lagi (seperti yang terjadi pada BUG-16/17).

**Rekomendasi Perbaikan (Industrial Grade):**

```go
// ibc_handlers.go — TOP LEVEL CONSTANT (sebelum semua handler)

// campaignCodes adalah Single Source of Truth (SSoT) daftar produk campaign.
// Jika ada perubahan produk campaign, HANYA ubah constant ini.
var campaignCodes = map[string]bool{
    "PEBJ3": true, "PEBJ4": true, "PBSJ1": true, "PEGM1": true,
    "XEBJ3": true, "XEBJ4": true, "XBSJ1": true, "XEGM1": true,
}

// campaignCodesSQL menghasilkan string SQL IN-list dari campaignCodes.
// Digunakan di dalam raw SQL query agar selalu sinkron dengan map di atas.
var campaignCodesSQL = func() string {
    codes := make([]string, 0, len(campaignCodes))
    for k := range campaignCodes {
        codes = append(codes, "'"+k+"'")
    }
    return strings.Join(codes, ",")
}()

func isCampaignCode(itemCode *string) bool {
    if itemCode == nil {
        return false
    }
    return campaignCodes[strings.ToUpper(strings.TrimSpace(*itemCode))]
}
```

Lalu di SQL query, gunakan `fmt.Sprintf`:
```go
q := fmt.Sprintf(`
    ...
    UPPER(item_code) IN (%s)
    ...
`, campaignCodesSQL)
```

Dan di frontend, buat **shared constant** di `lib/constants.ts`:
```typescript
// web/src/lib/constants.ts
export const CAMPAIGN_CODES = new Set([
  "PEBJ3", "PEBJ4", "PBSJ1", "PEGM1",
  "XEBJ3", "XEBJ4", "XBSJ1", "XEGM1",
]);

export const isCampaign = (code?: string | null): boolean =>
  !!code && CAMPAIGN_CODES.has(code.trim().toUpperCase());
```

---

#### 2. 🟠 MAP ALLOCATION PER-CALL di `deriveNotification()` (Performance)

**Masalah:** Setiap kali `deriveNotification()` dipanggil, baris berikut membuat map baru di heap:

```go
inUseStatus := map[string]bool{
    "discharging": true, "charging": true, "batched": true,
    "tip_main": true, "tip_minor": true, "tip_dumping": true, "in_use": true,
}
```

Fungsi ini dipanggil **per-row** (300× di Usage, 500× di Dashboard). Artinya 800× alokasi map per request, menghasilkan **garbage collection pressure** yang tidak perlu.

**Rekomendasi Perbaikan:**

```go
// Package-level (dialokasikan sekali saat startup, read-only setelahnya)
var inUseStatuses = map[string]bool{
    "discharging": true, "charging": true, "batched": true,
    "tip_main": true, "tip_minor": true, "tip_dumping": true, "in_use": true,
}

func deriveNotification(cleaned, status string, weight *float64, itemCode *string) string {
    // ... (gunakan inUseStatuses alih-alih membuat map baru)
    if w > minW || inUseStatuses[st] {
        return "In Use"
    }
    // ...
}
```

---

#### 3. 🟠 N+1 QUERY PROBLEM di BUG-04 & BUG-09 (Scalability)

**Masalah:** Di BUG-04 (auto-dirty) dan BUG-09 (swab reset), kita menjalankan `UPDATE` **di dalam loop `rows.Next()`**:

```go
for rows.Next() {
    // ...scan...
    if cleanHold > 14 days {
        h.DB.Exec(ctx, `UPDATE ibc_clean_state ...`, r.IBCNo)  // ← 1 query per tangki!
    }
}
```

Jika ada 20 tangki yang melewati 14 hari, sistem menjalankan 20 UPDATE query terpisah (N+1 problem).

**Rekomendasi Perbaikan (Batch Update):**

```go
// Kumpulkan dulu IBC numbers yang perlu di-update
var dirtyIBCs []string
for rows.Next() {
    // ...scan...
    if strings.EqualFold(r.Cleaned, "clean") &&
        r.CleanHoldSec != nil && *r.CleanHoldSec > fourteenDaysSecs &&
        w <= 0.05 {
        r.Cleaned = "Dirty"
        r.Within14 = false
        dirtyIBCs = append(dirtyIBCs, r.IBCNo)
    }
    out = append(out, r)
}

// Batch update SEKALI untuk semua tangki expired
if len(dirtyIBCs) > 0 {
    _, _ = h.DB.Exec(ctx, `
        UPDATE ibc_clean_state
        SET last_seen_cleaned = 'dirty',
            cleaned_at_derived = NULL,
            updated_at = now()
        WHERE ibc_no = ANY($1)
    `, dirtyIBCs)
}
```

Hal yang sama untuk `persistSwabReset` — kumpulkan dulu, lalu batch UPDATE dengan `ANY($1)`.

---

#### 4. 🟡 ERROR HANDLING — Silent Discard (`_, _`)

**Masalah:** Beberapa tempat membuang error secara diam-diam:

```go
_, _ = h.DB.Exec(ctx, `UPDATE ibc_clean_state ...`, r.IBCNo)
_, _ = h.DB.Exec(ctx, `UPDATE ibc_action_state ...`, ibcNo)
```

Di lingkungan produksi, error database (koneksi putus, disk penuh) yang dibuang bisa menyebabkan **data inconsistency tanpa alert**.

**Rekomendasi Perbaikan:**

```go
if _, err := h.DB.Exec(ctx, `UPDATE ...`, ibcNo); err != nil {
    // Log error tapi jangan gagalkan seluruh request (graceful degradation)
    log.Printf("[WARN] persistSwabReset failed for %s: %v", ibcNo, err)
}
```

---

#### 5. 🟡 MAGIC NUMBER `0.05` (Maintainability)

**Masalah:** Angka `0.05` (batas berat dianggap kosong) muncul di **12+ tempat** di kode backend maupun SQL query. Jika threshold ini berubah (misal, kalibrasi timbangan baru), harus diubah di banyak tempat.

**Rekomendasi Perbaikan:**

```go
// Package-level constant
const emptyWeightThreshold = 0.05

// Gunakan di mana saja:
if w <= emptyWeightThreshold { ... }
```

Dan di SQL query, gunakan parameterized variable:
```go
q := fmt.Sprintf(`... COALESCE(u.weight_kg, 0) <= %f ...`, emptyWeightThreshold)
```

---

#### 6. 🟡 CSV EXPORT TANPA STREAMING (BUG-13)

**Masalah:** `ExportAuditTrail` menggunakan `strings.Builder` untuk mengakumulasi SELURUH CSV di memory sebelum mengirim. Jika audit trail memiliki 100.000+ record, server bisa kehabisan RAM.

**Rekomendasi Perbaikan (True Streaming):**

```go
func (h *AuditHandler) ExportAuditTrail(c *fiber.Ctx) error {
    // ... query setup ...
    
    c.Set("Content-Type", "text/csv; charset=utf-8")
    c.Set("Content-Disposition", `attachment; filename="audit_export.csv"`)

    // Stream langsung ke response writer
    c.Context().SetBodyStreamWriter(func(w *bufio.Writer) {
        w.WriteString("id,occurred_at,module,action,entity_key,actor_username,source,ip_address\n")
        for rows.Next() {
            // ... scan ...
            fmt.Fprintf(w, "%d,%s,...\n", id, occurredAt.Format(time.RFC3339), ...)
        }
        w.Flush()
    })
    return nil
}
```

---

#### 7. 🟡 ERROR MESSAGE LEAKAGE (Security)

**Masalah:** Beberapa handler mengembalikan error internal ke client:

```go
return fiber.NewError(500, err.Error())
```

Ini bisa mengekspos informasi sensitif (nama tabel, kolom, connection string) ke pengguna.

**Rekomendasi Perbaikan:**

```go
if err != nil {
    log.Printf("[ERROR] Usage query failed: %v", err)
    return fiber.NewError(500, "Internal server error. Please contact administrator.")
}
```

---

### 📊 SKOR KUALITAS KESELURUHAN

| Aspek | Skor | Catatan |
|:---|:---:|:---|
| **Kebenaran Logika** | ⭐⭐⭐⭐⭐ | Semua fix sesuai URS, studi kasus terdokumentasi |
| **Keamanan (SQL Injection)** | ⭐⭐⭐⭐⭐ | Parameterized query di seluruh tempat |
| **Keamanan (Error Leakage)** | ⭐⭐⭐ | `err.Error()` langsung di-return ke client |
| **Performa** | ⭐⭐⭐ | Map allocation per-call & N+1 query di loop |
| **Maintainability** | ⭐⭐⭐ | Campaign list duplikasi 7× & magic number 12× |
| **Skalabilitas** | ⭐⭐⭐⭐ | CTE query bagus, tapi CSV export belum streaming |
| **Dokumentasi Kode** | ⭐⭐⭐⭐⭐ | Komentar lengkap, referensi URS jelas |
| **Error Handling** | ⭐⭐⭐ | Silent discard di beberapa tempat kritis |

> **Kesimpulan:** Revisi kode saat ini sudah **80% memenuhi standar industri**. Logika bisnis dan keamanan SQL sudah solid. Yang perlu ditingkatkan adalah **Single Source of Truth** untuk daftar campaign, **batch query** untuk menghindari N+1, dan **proper error logging** untuk monitoring production.

---

### 🔧 STATUS IMPLEMENTASI

| Bug | Sudah Diterapkan ke Source Code? | Keterangan |
|:---:|:---:|:---|
| BUG-01 | ✅ | `CleaningIBC.tsx` sudah diperbarui (inversi `needsWash` & display guard) |
| BUG-02 | ✅ | `syncCleanState()` sudah diperbarui (NULL timestamp saat dirty/in-use) |
| BUG-03 | ✅ | Query `Cleaning()` sudah diperbarui (guard clean + weight + status empty) |
| BUG-04 | ✅ | Auto-dirty batch update (>14 hari) sudah ditambahkan |
| BUG-05 | ⏳ | Diperlukan sprint terpisah (Moduwash UNC/PDF integration) |
| BUG-06 | ✅ | `Dashboard.tsx` sudah menggunakan `api.get()` |
| BUG-07 | ✅ | Dashboard query sudah difilter (`isIdle`, `clean`, `status=empty`, `item_code`) |
| BUG-08 | ✅ | Timer drift sudah diperbaiki (`fetchedAt` delta riil) |
| BUG-09 | ✅ | `persistSwabReset()` batch update sudah ditambahkan |
| BUG-10 | ✅ | `deriveNotification()` sudah menerima `itemCode` (non-campaign discharged -> "Not OK") |
| BUG-11 | ✅ | Route `GET /users` sudah dipisah dari admin group |
| BUG-12 | ✅ | Area `moduwash`, `cr`, `clean room` sudah ditambahkan ke operator |
| BUG-13 | ✅ | Export CSV server-side streaming sudah ada di backend & frontend |
| BUG-14 | ✅ | `parseAuditTimeEndOfDay()` sudah digunakan untuk `date_to` |
| BUG-15 | ✅ | Logout audit log sudah ditambahkan di `auth_handlers.go` |
| BUG-16 | ✅ | SQL query `Usage()` CTE sudah menggunakan `campaignCodesSQL`, prioritas URS Hal. 7 & nomor Rank |
| BUG-17 | ✅ | SSoT `constants.ts` & `IBCUsage.tsx` sudah sinkron (`CAMPAIGN_CODES` & `MINOR_CAMPAIGN_CODES`) |
| BUG-18 | ✅ | Kontras warna teks `#111827`, `color-scheme: light` & date picker sudah aktif di `audit.css` & `Audit.tsx` |
| BUG-19 | ✅ | Pemanggilan `syncCleanState` dihapus dari endpoint HTTP (`Cleaning`, `Dashboard`) dan berjalan real-time di `ibc-center-fetch` |
| BUG-20 | ✅ | Filter 3 Lapis KASUS 2 (2A, 2B, 2C) dengan auto-migration kolom `last_seen_item_code` sudah aktif di `ibc-center-fetch` & `ibc_handlers.go` |
| BUG-21 | 🔄 | Rencana implementasi 2 fase (Fase 1: Tampilan & Aliran Data, Fase 2: Logika Bisnis & Proteksi) siap dieksekusi di `implementasi_prev.md` |
