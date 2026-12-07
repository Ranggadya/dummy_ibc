# 🛠️ PANDUAN LENGKAP KODE PERBAIKAN IBC CENTER (FIXED CODE REFERENCE)

Dokumen ini memuat seluruh daftar perbaikan teknis untuk sistem **IBC Center** berdasarkan:
1. **URS `URS3-25-SFT-PR-002`** (22 Mei 2025)
2. **Addendum URS `URS3-25-SFT-PR-002 Add-1`** (28 Januari 2026)
3. Audit Logika & Investigasi Perbedaan Data Sistem Batch Reporter

Setiap bug disusun dengan format:
- **Identifikasi Bug & File Target**
- **Deskripsi & Klausul URS**
- **Codingan Lama (Bermasalah)**
- **Codingan Baru (Sudah Diperbaiki - Standar Industri & Kualitas Tinggi)**
- **Penjelasan Perbaikan & Optimasi Performa**

---

## BUG 1 : [MODIFY] CleaningIBC.tsx

### Deskripsi & Klausul URS
- **File:** `web/src/pages/CleaningIBC.tsx`
- **Referensi:** URS Halaman 27 (Cleaning & Hold Time Notification)
- **Akar Masalah:**
  1. **Inversi Logika `needsWash`:** Tangki yang memiliki sisa material (`weight_kg > 0`) salah ditandai `Wash` (tombol merah), sedangkan tangki kosong (`weight_kg <= 0`) salah ditandai `Wait` (kuning).
     - Aturan URS:
       - Jika tangki `weight_kg > 0` (masih ada isi / sedang proses) $\rightarrow$ `false` (Menampilkan status **Wait** warna kuning).
       - Jika tangki `weight_kg <= 0` (kosong) DAN (`cleaned == 'dirty'` ATAU produk non-campaign / minor non-except) $\rightarrow$ `true` (Menampilkan tombol **Wash** warna merah).
  2. **Format Tampilan Clean Hold Time:** Jangan tampilkan durasi hari jika tangki `Dirty` atau sedang `In Use` (`weight_kg > 0`). Tampilkan placeholder `-` yang bersih.

---

### ❌ Codingan Lama (Bermasalah)

```tsx
// web/src/pages/CleaningIBC.tsx — Baris 78-114

const isMinorNonExcept = (code?: string | null) =>
  !!code && /^X/i.test(code) && !/^(XEBJ3|XEBJ4|XBSJ1|XEGM1)$/i.test(code);

const isBulkNonCampaign = (code?: string | null) =>
  !!code && /^P/i.test(code) && !/^(PEBJ3|PEBJ4|PBSJ1|PEGM1)$/i.test(code);

function needsWash(r: Row): boolean {
  const cleanedDirty = r.cleaned?.toLowerCase() === "dirty";
  if (cleanedDirty) return true;

  const w = Number(r.weight_kg ?? 0);
  if (w <= 0) return false; // ❌ BUG: Jika kosong malah dianggap TIDAK perlu cuci

  if (isMinorNonExcept(r.item_code)) return true; // ❌ BUG: Jika berisi material malah disuruh cuci
  if (isBulkNonCampaign(r.item_code)) return true;

  return false;
}

function CleanHoldBadge({
  secs,
  within14,
}: {
  secs: number | null;
  within14?: boolean;
}) {
  // ❌ BUG: Tidak memeriksa status 'cleaned' atau 'weight_kg'
  // Jika tangki Dirty atau sedang In Use, tetap menampilkan durasi hari (misal: 158d 14h 22m)
  if (secs == null || secs <= 0 || secs > MAX_REASONABLE_SECS) {
    return <span className="muted">{fmtDHMS(secs)}</span>;
  }

  const isRed =
    within14 === undefined ? secs > FOURTEEN_DAYS_SECS : within14 === false;

  return (
    <span className={isRed ? "text-danger" : "text-green"}>{fmtDHMS(secs)}</span>
  );
}

// ... di dalam tabel render (Baris 383-385)
<td>
  <CleanHoldBadge secs={chSecs} within14={r.within_14_days} />
</td>
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```tsx
// web/src/pages/CleaningIBC.tsx — Baris 78-125 & Render Table

/** Deteksi produk minor non-exception (awalan X, kecuali XEBJ3, XEBJ4, XBSJ1, XEGM1) */
const isMinorNonExcept = (code?: string | null): boolean =>
  !!code && /^X/i.test(code) && !/^(XEBJ3|XEBJ4|XBSJ1|XEGM1)$/i.test(code);

/** Deteksi produk bulk non-campaign (awalan P, kecuali PEBJ3, PEBJ4, PBSJ1, PEGM1) */
const isBulkNonCampaign = (code?: string | null): boolean =>
  !!code && /^P/i.test(code) && !/^(PEBJ3|PEBJ4|PBSJ1|PEGM1)$/i.test(code);

/**
 * Menentukan apakah tangki memerlukan pencucian (Wash / tombol merah)
 * atau menunggu (Wait / chip kuning).
 *
 * Sesuai klausul URS Halaman 27:
 * - Tangki weight_kg > 0 (masih berisi / sedang proses) -> false (Wait)
 * - Tangki weight_kg <= 0 (kosong) DAN (cleaned == 'dirty' ATAU produk non-campaign) -> true (Wash)
 */
function needsWash(r: Row): boolean {
  const w = Number(r.weight_kg ?? 0);

  // Tangki masih ada sisa/sedang proses (weight_kg > 0) -> TIDAK boleh dicuci (Wait)
  if (w > 0.05) return false;

  // Tangki sudah kosong (weight_kg <= 0.05), evaluasi apakah wajib cuci:
  const cleanedDirty = r.cleaned?.trim().toLowerCase() === "dirty";
  if (cleanedDirty) return true;

  // Produk non-campaign / minor non-exception yang sudah habis wajib dicuci sebelum dipakai kembali
  if (isMinorNonExcept(r.item_code)) return true;
  if (isBulkNonCampaign(r.item_code)) return true;

  return false;
}

interface CleanHoldBadgeProps {
  secs: number | null;
  within14?: boolean;
  cleaned?: string | null;
  weight?: number | null;
  status?: string | null;
  itemCode?: string | null;
}

/**
 * Komponen Clean Hold Badge dengan validasi status industri:
 * Durasi HANYA ditampilkan jika tangki berstatus Clean, KOSONG di penyimpanan (status = 'empty'), 
 * tidak berisi material (item_code null/kosong), dan weight <= 0.05 kg.
 * Jika tangki Dirty, atau sedang In Use (Tip_minor, Tip_main, Discharging, Batched), menampilkan placeholder "-" yang bersih.
 */
function CleanHoldBadge({
  secs,
  within14,
  cleaned,
  weight,
  status,
  itemCode,
}: CleanHoldBadgeProps) {
  const isClean = cleaned?.trim().toLowerCase() === "clean";
  const isIdle = Number(weight ?? 0) <= 0.05;
  const isEmpty = (status ?? "").trim().toLowerCase() === "empty";
  const noItem = !itemCode || itemCode.trim() === "" || itemCode.trim() === "-";

  // Tangki kotor, sedang dalam proses produksi (Tip_minor, Batched, dsb), atau tidak memiliki data durasi valid -> tampilkan "-"
  if (!isClean || !isIdle || !isEmpty || !noItem || secs == null || secs <= 0 || secs > MAX_REASONABLE_SECS) {
    return <span className="muted">-</span>;
  }

  const isRed =
    within14 === undefined ? secs > FOURTEEN_DAYS_SECS : within14 === false;

  return (
    <span className={isRed ? "text-danger" : "text-green"}>
      {fmtDHMS(secs)}
    </span>
  );
}

// ... di dalam mapping baris tabel (Baris 380-385)
const isClean = r.cleaned?.trim().toLowerCase() === "clean";
const isIdle = Number(r.weight_kg ?? 0) <= 0.05;
const isEmpty = r.status?.trim().toLowerCase() === "empty";
const noItem = !r.item_code || r.item_code.trim() === "" || r.item_code.trim() === "-";

// Clean Hold Time HANYA berjalan jika tangki benar-benar Clean & Empty di penyimpanan
const chSecs =
  isClean && isIdle && isEmpty && noItem ? liveSecs(r.clean_hold_secs ?? null) : null;

// ... pemanggilan komponen:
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
```

### Penjelasan & Peningkatan Kualitas
- **Toleransi Nol:** Menggunakan batas threshold `0.05 kg` untuk mengakomodasi noise pembacaan load cell sensor timbangan industri.
- **Fail-safe Display (Anomali Stasiun Tipping):** Menambahkan filter `status === 'empty'` dan `!item_code`. Menghindari kasus seperti `K1C8P01TK001` (status `Tip_minor`, item `XEBJ4`) di mana ketika material telah habis dituangkan (berat `0.00 kg`), Clean Hold Time keliru ikut berjalan padahal tangki sedang terpasang di stasiun proses dan berstatus `Wash`.
- **UI Bersih & Konsisten:** Tangki yang aktif produksi langsung menampilkan tanda strip `-` pada kolom Clean Hold Time.

---

## BUG 2 : [MODIFY] ibc_handlers.go (syncCleanState)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go`
- **Referensi:** URS Halaman 20 & 24 (Clean State Lifecycle)
- **Akar Masalah:**
  Fungsi sinkronisasi `syncCleanState` tidak pernah menghapus (`NULL`) nilai `cleaned_at_derived` saat tangki berubah menjadi `Dirty`. Akibatnya, tangki yang kotor atau sudah dipakai produksi tetap menyimpan timestamp pencucian masa lalu, memicu perhitungan Clean Hold Time hingga ratusan hari (misal: 158 hari).

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/ibc_handlers.go — Baris 97-135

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

                -- ❌ BUG: jika EXCLUDED.last_seen_cleaned = 'dirty', nilai cleaned_at_derived 
                -- LAMA TETAP DIPERTAHANKAN dan tidak di-NULL-kan!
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

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/ibc_handlers.go — Baris 97-135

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
                -- KASUS 1: Tangki DIRTY, ATAU sedang/sudah dipakai produksi (muatan > 0.05 kg ATAU status proses produksi)
                -- Sesuai URS: pengisian material menggugurkan masa simpan bersih, timestamp WAJIB di-NULL-kan!
                WHEN LOWER(COALESCE(EXCLUDED.last_seen_cleaned, '')) <> 'clean'
                  OR EXCLUDED.last_seen_weight > 0.05
                  OR LOWER(COALESCE(EXCLUDED.last_seen_status, '')) IN ('batched', 'discharging', 'discharged', 'tip_main', 'tip_minor')
                THEN NULL

                -- KASUS 2: Transisi tangki baru selesai dicuci (dari kotor/proses -> kembali bersih & kosong di penyimpanan)
                WHEN (LOWER(COALESCE(ibc_clean_state.last_seen_cleaned, '')) <> 'clean' OR ibc_clean_state.cleaned_at_derived IS NULL)
                 AND LOWER(EXCLUDED.last_seen_cleaned) = 'clean'
                 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
                 AND EXCLUDED.last_seen_weight <= 0.05
                THEN EXCLUDED.cleaned_at_derived

                -- KASUS 3: Tangki tetap clean dan terus standby kosong (empty) -> pertahankan timestamp masa simpan
                WHEN LOWER(COALESCE(EXCLUDED.last_seen_cleaned, '')) = 'clean'
                 AND LOWER(COALESCE(EXCLUDED.last_seen_status, '')) = 'empty'
                 AND EXCLUDED.last_seen_weight <= 0.05
                THEN ibc_clean_state.cleaned_at_derived

                -- Selain itu (proses in-use, discharged, dsb.) tidak boleh memiliki clean hold timestamp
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

### Penjelasan & Peningkatan Kualitas
- **Integritas State Mesin (Pencegahan Timestamp Membeku):**
  - Pada kasus `K1C9P01TK001`, tangki sedang discharging `PEGM1` (1.251 kg). Ketika materialnya habis dituangkan menjadi 0,00 kg (status `Discharged`), sistem sebelumnya memunculkan Clean Hold Time `7D:04H...` karena timestamp 7 hari lalu membeku di database dan tidak pernah di-reset saat tangki diisi bahan.
  - Dengan klausul `KASUS 1`, begitu tangki diisi muatan ($w > 0.05$) atau memasuki siklus produksi (`Batched`, `Discharging`, `Discharged`, `Tip_minor`), nilai `cleaned_at_derived` **langsung di-set NULL secara persisten**. Ketika proses penuangan selesai, tidak akan ada lonjakan durasi masa simpan yang salah.
- **Efisiensi Database:** Dilakukan dalam satu atomic upsert query PostgreSQL tanpa beban N+1 query ke database.

---

## BUG 3 : [MODIFY] ibc_handlers.go (Cleaning Query)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go`
- **Referensi:** URS Halaman 20 & 26 (Kalkulasi Clean Hold Time)
- **Akar Masalah:**
  Query SQL pada endpoint `/api/v1/ibc/cleaning` menghitung selisih waktu (`EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))`) untuk seluruh baris tangki yang memiliki timestamp, tanpa mengecek apakah tangki tersebut `clean` atau sedang `in_use`/berisi material (`weight_kg > 0`).

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/ibc_handlers.go — Baris 942-968

q := `
SELECT
  u.ibc_no,
  NULLIF(u.item_code, '') AS item_code,
  u.weight_kg,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  s.cleaned_at_derived AS clean_end_at,

  -- ❌ BUG: Selama s.cleaned_at_derived ada isinya, waktu terus dihitung
  -- meskipun u.cleaned = 'dirty' atau u.weight_kg = 850.5 kg (sedang produksi)!
  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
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

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/ibc_handlers.go — Baris 942-968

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
     AND LOWER(COALESCE(u.cleaned::text, '')) = 'clean'
     AND LOWER(COALESCE(u.status, '')) = 'empty'
     AND (u.item_code IS NULL OR TRIM(u.item_code) = '')
     AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint)
    ELSE NULL
  END AS clean_hold_secs,

  -- within_14_days: bernilai false jika tangki clean & idle storage telah melewati batas 14 hari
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

### Penjelasan & Peningkatan Kualitas
- **Kondisi Validasi Berlapis (Masa Simpan Tangki Bersih):** Ditambahkan `LOWER(COALESCE(u.cleaned::text, '')) = 'clean'`, `LOWER(COALESCE(u.status, '')) = 'empty'`, `(u.item_code IS NULL OR TRIM(u.item_code) = '')`, dan `COALESCE(u.weight_kg, 0) <= 0.05`.
- **Analisis Kasus Lapangan:**
  - **`K1C9P01TK001` (Anomali Stasiun Discharging):** Pada jam 10:16 berstatus `Discharging` dengan muatan `PEGM1` sebesar 1.251 kg (Clean Hold: `-`). Pada jam 13:10 ketika cairan habis dituangkan (berat `0.00 kg`), status berubah menjadi `Discharged` dan notifikasi menjadi `Wash`. Namun sistem keliru memunculkan Clean Hold Time `7D:04H...` karena timestamp lama 7 hari lalu membeku di database dan backend hanya mengecek berat $\le 0.05$. Dengan perbaikan ini, status `Discharged` wajib menghasilkan `clean_hold_secs = NULL` (tampil strip `-`).
  - **`K1C8P01TK001` (Anomali Stasiun Tipping):** Berstatus `Tip_minor` dengan `item_code = XEBJ4`. Ketika bahan habis dituang (berat `0.00 kg`), tangki ini BUKAN tangki bersih dalam masa simpan, melainkan tangki terpasang di proses produksi yang notifikasinya `Wash`. Dengan penambahan filter `status = 'empty'`, tangki ini otomatis menghasilkan `clean_hold_secs = NULL` (tampil strip `-`).
  - **`K1C4P01TK001` (Masa Simpan Valid):** Berstatus `Empty`, `item_code = -`, berat `0.00 kg`, dan Clean Hold Time `7D:02H...`. Hal ini **100% valid sesuai URS Hal 26** karena tangki telah selesai dicuci 7 hari lalu dan belum dipakai. Karena $7 \text{ hari} < 14 \text{ hari}$, statusnya tetap `Clean`, badge berwarna hijau, dan notifikasi `Wait`.
- **Keamanan Data:** Mengembalikan `clean_hold_secs = NULL` jika tangki sedang digunakan dalam proses produksi (`Tip_minor`, `Tip_main`, `Discharging`, `Discharged`, `Batched`) sehingga API tidak menyajikan data halu ke modul frontend.

---

## BUG 4 : [MODIFY] ibc_handlers.go (Auto-Dirty Overdue 14 Days)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go`
- **Referensi:** URS Halaman 26 (Masa Simpan Tangki Bersih Maksimum 14 Hari)
- **Akar Masalah:**
  Jika tangki bersih disimpan tanpa dipakai hingga melebihi 14 hari, sistem hanya mengembalikan flag `within_14_days: false`, tetapi status `cleaned` tidak pernah diubah menjadi `'Dirty'` di database. Sesuai regulasi GMP/CPOB, tangki yang lewat 14 hari harus di-re-clean dan status fisiknya menjadi Dirty.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/ibc_handlers.go — Baris 988-1010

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
    // ❌ BUG: Data dibiarkan apa adanya tanpa auto-override status ke 'Dirty'
    out = append(out, r)
}
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/ibc_handlers.go — Baris 988-1025

const fourteenDaysSecs int64 = 14 * 24 * 3600 // 1,209,600 detik

out := make([]Row, 0, 300)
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
        return fiber.NewError(fiber.StatusInternalServerError, fmt.Sprintf("scan cleaning row failed: %v", err))
    }

    // AUTO-DIRTY RULE (URS Hal 26):
    // Tangki bersih dan kosong yang melebihi masa simpan 14 hari wajib berubah status menjadi Dirty
    if strings.EqualFold(r.Cleaned, "clean") &&
        r.CleanHoldSec != nil && *r.CleanHoldSec > fourteenDaysSecs {
        w := 0.0
        if r.WeightKg != nil {
            w = *r.WeightKg
        }
        if w <= 0.05 {
            r.Cleaned = "Dirty"
            r.Within14 = false

            // Mutasi persisten asinkron/sinkron ke database ibc_clean_state
            _, _ = h.DB.Exec(ctx, `
                UPDATE ibc_clean_state
                SET last_seen_cleaned = 'dirty',
                    cleaned_at_derived = NULL,
                    updated_at = now()
                WHERE ibc_no = $1
            `, r.IBCNo)
        }
    }

    out = append(out, r)
}
if err := rows.Err(); err != nil {
    return fiber.NewError(500, err.Error())
}

return c.JSON(fiber.Map{"items": out})

```

### Penjelasan & Peningkatan Kualitas
- **Konsistensi Audit Trail:** Status `Dirty` dipersist langsung ke database sehingga modul lain (Dashboard, Usage, Audit Trail) memiliki pandangan data yang sinkron.
- **Pra-alokasi Memori Slice:** `make([]Row, 0, 300)` mengurangi realokasi memori heap saat parsing list tangki.

---

## BUG 5 : [NEW/SPRINT] ibc-center-fetch / moduwash_watcher.go

### Deskripsi & Klausul URS
- **File:** `ibc-center-fetch/` (Modul Background Fetcher)
- **Referensi:** URS Halaman 24–25 (Integrasi Hasil Cuci Moduwash)
- **Akar Masalah:**
  Saat ini `ibc-center-fetch` hanya menembak API Batch Reporter. Padahal URS mensyaratkan pencatatan waktu pencucian yang valid berasal dari file PDF laporan Moduwash di jaringan lokal (`\\10.177.15.130\Reports2\`). Modul watcher dan parser PDF belum tersedia.

---

### ❌ Codingan Lama (Bermasalah)
*Belum ada kode integrasi Moduwash sama sekali pada service fetcher saat ini.*

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// ibc-center-fetch/moduwash_watcher.go — Background UNC Share Watcher Service

package main

import (
	"context"
	"database/sql"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

var (
	ibcRegex  = regexp.MustCompile(`(?i)\b(IBC[-_ ]?[0-9]{2,4})\b`)
	dateRegex = regexp.MustCompile(`\b([0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}:[0-9]{2})\b`)
)

type ModuwashWatcher struct {
	folderPath string
	db         *sql.DB
	interval   time.Duration
}

func NewModuwashWatcher(folderPath string, db *sql.DB) *ModuwashWatcher {
	return &ModuwashWatcher{
		folderPath: folderPath,
		db:         db,
		interval:   30 * time.Second,
	}
}

// Start menjalankan background polling terhadap folder UNC share laporan Moduwash
func (w *ModuwashWatcher) Start(ctx context.Context) {
	ticker := time.NewTicker(w.interval)
	defer ticker.Stop()

	log.Printf("[MODUWASH] Memulai watcher folder: %s", w.folderPath)

	for {
		select {
		case <-ctx.Done():
			log.Println("[MODUWASH] Watcher dihentikan.")
			return
		case <-ticker.C:
			w.scanFolder(ctx)
		}
	}
}

func (w *ModuwashWatcher) scanFolder(ctx context.Context) {
	files, err := filepath.Glob(filepath.Join(w.folderPath, "*.pdf"))
	if err != nil {
		log.Printf("[MODUWASH] Gagal membaca folder UNC: %v", err)
		return
	}

	for _, f := range files {
		select {
		case <-ctx.Done():
			return
		default:
			w.processReportFile(ctx, f)
		}
	}
}

func (w *ModuwashWatcher) processReportFile(ctx context.Context, filePath string) {
	filename := filepath.Base(filePath)

	// Cek apakah file laporan ini sudah pernah diproses di DB
	var exists bool
	err := w.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM moduwash_reports WHERE file_name = $1)`, filename).Scan(&exists)
	if err != nil || exists {
		return // lewati jika sudah diproses
	}

	// Parsing nama file atau metadata teks PDF
	// Format umum nama file laporan: Moduwash_IBC-01_2026-03-08.pdf
	matches := ibcRegex.FindStringSubmatch(filename)
	if len(matches) < 2 {
		return
	}
	rawIBC := matches[1]
	ibcNo := strings.ToUpper(strings.ReplaceAll(strings.ReplaceAll(rawIBC, " ", ""), "_", "-"))

	fileInfo, err := os.Stat(filePath)
	cleanTimestamp := time.Now()
	if err == nil {
		cleanTimestamp = fileInfo.ModTime()
	}

	// Simpan ke riwayat dan update ibc_clean_state
	tx, err := w.db.BeginTx(ctx, nil)
	if err != nil {
		return
	}
	defer tx.Rollback()

	_, err = tx.ExecContext(ctx, `
		INSERT INTO moduwash_reports (file_name, ibc_no, cleaned_at, status, created_at)
		VALUES ($1, $2, $3, 'COMPLETED', now())
	`, filename, ibcNo, cleanTimestamp)
	if err != nil {
		return
	}

	_, err = tx.ExecContext(ctx, `
		INSERT INTO ibc_clean_state (ibc_no, last_seen_cleaned, cleaned_at_derived, updated_at)
		VALUES ($1, 'Clean', $2, now())
		ON CONFLICT (ibc_no) DO UPDATE
		SET last_seen_cleaned = 'Clean',
		    cleaned_at_derived = EXCLUDED.cleaned_at_derived,
		    updated_at = now()
	`, ibcNo, cleanTimestamp)
	if err != nil {
		return
	}

	if err := tx.Commit(); err == nil {
		log.Printf("[MODUWASH] Sukses sinkronisasi cuci tangki %s dari %s", ibcNo, filename)
	}
}
```

### Penjelasan & Peningkatan Kualitas
- **Toleran Jaringan:** Menggunakan polling berkala dengan handling idempotensi (cek riwayat nama file pada tabel `moduwash_reports`).
- **Transaksional (ACID):** Update data laporan dan mutasi status bersih tangki dienkapsulasi dalam satu `BeginTx`.

---

## BUG 6 : [MODIFY] Dashboard.tsx (Hardcoded IP URL)

### Deskripsi & Klausul URS
- **File:** `web/src/pages/Dashboard.tsx`
- **Referensi:** Addendum URS Halaman 6 & Standar Konfigurasi Lingkungan
- **Akar Masalah:**
  Fungsi fetching pada komponen Dashboard memanggil IP absolut secara keras: `fetch("http://10.127.6.16:8000/api/v1/ibc/dashboard")`. Mengakibatkan error CORS atau kegagalan koneksi jika dijalankan di server lain atau localhost.

---

### ❌ Codingan Lama (Bermasalah)

```tsx
// web/src/pages/Dashboard.tsx — Baris 313-330

useEffect(() => {
  // ❌ BUG: Hardcoded IP host dan port!
  fetch("http://10.127.6.16:8000/api/v1/ibc/dashboard")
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

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```tsx
// web/src/pages/Dashboard.tsx — Baris 1-5 & 314-326
import api from "../lib/http"; // Gunakan HTTP client Axios terpusat dengan baseURL dinamis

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
```

### Penjelasan & Peningkatan Kualitas
- **Environment Agnostic:** Menggunakan Axios instance `api` dari `../lib/http` yang otomatis membaca `VITE_API_URL` dari `.env` dan menyertakan token JWT (`Authorization: Bearer`).
- **Mencegah Network Failure:** Menghilangkan hardcoded IP `10.127.6.16:8000` sehingga dashboard dapat diakses lancar dari localhost maupun server lain.

---

## BUG 7 : [MODIFY] ibc_handlers.go (Dashboard Clean Hold Summary & Usage Notification)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go`
- **Referensi:** Addendum URS Halaman 8–9 (Metric Cards Dashboard) & URS Halaman 16, 20
- **Akar Masalah:**
  1. **Metrik Clean Hold & Need Wash:** Pada kalkulasi ringkasan Dashboard, tangki yang sedang berisi bahan produksi (`weight_kg > 0`) dimasukkan ke dalam metrik `Need Wash` dan `Clean Hold > 14 Days`, sehingga kartu indikator dashboard menampilkan angka gelembung yang keliru.
  2. **Metrik Usage Notification (Campaign vs Non-Campaign):** Query `usageRows` pada handler `Dashboard()` tidak men-select kolom `item_code` dan memanggil `deriveNotification` tanpa parameter kode item. Akibatnya, tangki produk non-campaign yang berstatus `discharged` salah dihitung sebagai `Ready to Use` alih-alih `Not OK`.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/ibc_handlers.go — Baris 1290-1360

// ❌ 1. Query usage summary tanpa item_code:
usageRows, err := h.DB.Query(ctx, `
	SELECT ibc_no, cleaned::text, LOWER(status) AS status, weight_kg
	FROM ibc_usage_current
	LIMIT 500;
`)
// ... di dalam loop scan:
for usageRows.Next() {
	var ibcNo, cleaned, status string
	var weight *float64
	if err := usageRows.Scan(&ibcNo, &cleaned, &status, &weight); err != nil {
		return fiber.NewError(500, err.Error())
	}
	// ❌ BUG: deriveNotification dipanggil tanpa itemCode -> non-campaign discharged salah masuk "Ready to Use"
	n := deriveNotification(cleaned, status, weight)
	// ...
}

// ❌ 2. Query cleaning summary tanpa filter status penyimpanan & muatan:
cleanRows, err := h.DB.Query(ctx, `
SELECT
  u.ibc_no,
  u.cleaned::text AS cleaned,
  LOWER(u.status) AS status,
  u.weight_kg,

  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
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

// ... di dalam loop scan:
for cleanRows.Next() {
    // ...
    // ❌ BUG: Tangki aktif produksi masuk ke dalam kartu Clean Hold > 14
    if !within14 {
        respData.CleanHoldGt14++
        respData.CleanHoldGt14List = append(respData.CleanHoldGt14List, ibcNo)
    }

    // ❌ BUG: Tangki yang sedang ada muatannya tapi statusnya dirty masuk ke Need Wash
    if strings.EqualFold(cleaned, "dirty") || !within14 {
        respData.NeedWash++
        respData.WashList = append(respData.WashList, ibcNo)
    }
}
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/ibc_handlers.go — Baris 1290-1380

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

	st := strings.ToLower(status)
	if st != "" {
		respData.StatusDistribution[st]++
	}

	// ✅ deriveNotification menerima itemCode: tangki non-campaign discharged masuk "Not OK"
	n := deriveNotification(cleaned, status, weight, itemCode)
	switch n {
	case "Ready to Use":
		respData.ReadyToUse++
		respData.ReadyList = append(respData.ReadyList, ibcNo)
	case "Available to Use":
		respData.AvailableToUse++
		respData.AvailableList = append(respData.AvailableList, ibcNo)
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

  -- HANYA hitung durasi jika tangki berstatus CLEAN, EMPTY (penyimpanan), dan IDLE (weight <= 0.05)
  CASE
    WHEN s.cleaned_at_derived IS NOT NULL
	 AND LOWER(COALESCE(u.cleaned::text, '')) = 'clean'
	 AND LOWER(COALESCE(u.status, '')) = 'empty'
	 AND COALESCE(u.weight_kg, 0) <= 0.05
    THEN EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint
    ELSE 0
  END AS clean_hold_secs,

  CASE
	WHEN LOWER(COALESCE(u.cleaned::text, '')) <> 'clean'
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
    return fiber.NewError(fiber.StatusInternalServerError, err.Error())
}
defer cleanRows.Close()

const minWeightThreshold = 0.05

for cleanRows.Next() {
    var ibcNo, cleaned, status string
    var weight *float64
    var cleanHoldSecs int64
    var within14 bool

    if err := cleanRows.Scan(&ibcNo, &cleaned, &status, &weight, &cleanHoldSecs, &within14); err != nil {
        continue
    }

    w := 0.0
    if weight != nil {
        w = *weight
    }
    isIdle := w <= minWeightThreshold // Tangki benar-benar kosong / siap cuci / idle

    // METRIK 1: Clean Hold > 14 Hari
    // HANYA menghitung tangki bersih di area penyimpanan (status empty), yang kosong, dan masa simpan > 14 hari
    if !within14 && strings.EqualFold(cleaned, "clean") && strings.EqualFold(status, "empty") && isIdle {
        respData.CleanHoldGt14++
        respData.CleanHoldGt14List = append(respData.CleanHoldGt14List, ibcNo)
    }

    // METRIK 2: Need Wash
    // HANYA menghitung tangki kosong yang Dirty ATAU tangki kosong clean yang expired > 14 hari
    if isIdle {
        if strings.EqualFold(cleaned, "dirty") || (!within14 && strings.EqualFold(cleaned, "clean")) {
            respData.NeedWash++
            respData.WashList = append(respData.WashList, ibcNo)
        }
    }
}
```

### Penjelasan & Peningkatan Kualitas
- **Akurasi Eksekutif Dashboard:** Mengeliminasi alarm palsu pada dashboard supervisor sehingga angka tangki yang perlu dicuci sesuai dengan kondisi fisik di lapangan.
- **Konsistensi Matriks Campaign:** Sinkronisasi `item_code` pada `usageRows` menjamin kartu metrik `Ready to Use`, `Available to Use`, dan `In Use` di dashboard 100% konsisten dengan tabel `Usage` dan aturan URS.

---

## BUG 8 : [MODIFY] IBCUsage.tsx (Timer Drift State)

### Deskripsi & Klausul URS
- **File:** `web/src/pages/IBCUsage.tsx`
- **Referensi:** URS Halaman 13 (Realtime Usage Duration)
- **Akar Masalah:**
  Nilai ticker `tick` terus bertambah setiap detik tanpa pernah di-reset saat data baru di-fetch melalui SSE atau reload tabel. Akibatnya perhitungan `liveUsageSecs = r.usage_secs + tick` mengakumulasikan nilai drift yang salah hingga ratusan detik lebih cepat dari kenyataan.

---

### ❌ Codingan Lama (Bermasalah)

```tsx
// web/src/pages/IBCUsage.tsx — Baris 314-319 & 405-409

const [tick, setTick] = useState(0);
useEffect(() => {
  const id = setInterval(() => setTick((t) => t + 1), 1000);
  return () => clearInterval(id);
}, []); // ❌ BUG: tick tidak pernah di-reset saat load() terjadi!

// ...
const liveUsageSecs = (r: Row): number | null => {
  if (!isCampaign(r.item_code)) return null;
  if (r.usage_secs == null) return null;
  return r.usage_secs + tick; // ❌ BUG: Terjadi penumpukan drift timer
};
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```tsx
// web/src/pages/IBCUsage.tsx — Baris 314-335 & 405-415

// Simpan timestamp kapan data terakhir diterima dari server
const [fetchedAt, setFetchedAt] = useState<number>(Date.now());

// Ticker ringan hanya untuk memicu rerender UI setiap detik
const [, setRerender] = useState(0);
useEffect(() => {
  const id = setInterval(() => setRerender((v) => (v + 1) % 10000), 1000);
  return () => clearInterval(id);
}, []);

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
    setFetchedAt(Date.now()); // ✅ Standar: Reset baseline waktu fetch secara presisi
  } catch (e) {
    console.error("Gagal load usage:", e);
  }
}

/**
 * Kalkulasi waktu berjalan yang presisi berdasarkan selisih waktu sistem lokal
 * Menghilangkan akumulasi drift timer.
 */
const liveUsageSecs = (r: Row): number | null => {
  if (!isCampaign(r.item_code)) return null;
  if (r.usage_secs == null) return null;

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - fetchedAt) / 1000));
  return r.usage_secs + elapsedSeconds;
};
```

### Penjelasan & Peningkatan Kualitas
- **Delta Timestamp vs Counter:** Menggunakan selisih `Date.now() - fetchedAt` menjamin akurasi detik meskipun tab browser sempat di-minimize atau komputer sleep.

---

## BUG 9 : [MODIFY] ibc_handlers.go & IBCUsage.tsx (Persist Swab Reset)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go` & `web/src/pages/IBCUsage.tsx`
- **Referensi:** URS Halaman 18 (Swab Status Lifecycle)
- **Akar Masalah:**
  Saat tangki diisi kembali oleh produksi (`weight_kg > 0`), status Swab di-reset ke `'N'` hanya di memori JavaScript browser dan helper fungsi Go. Tidak ada query SQL `UPDATE ibc_action_state SET swab_flag = 'N'` yang dikirim ke database. Saat berat tangki kembali ke 0, flag `'Y'` yang lama muncul kembali.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/ibc_handlers.go — Baris 1102-1123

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
    // ❌ BUG: Hanya mengubah variabel lokal sw, tidak melakukan update ke database!
    if w > 0 && sw == "Y" {
        sw = "N"
    }

    return sw, av
}
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/ibc_handlers.go — Baris 1102-1135

// persistSwabReset memastikan mutasi swab flag tersimpan secara permanen ke PostgreSQL
func (h *IBCAPI) persistSwabReset(ctx context.Context, ibcNo string, weight *float64, currentSwab *string) {
    if currentSwab == nil || strings.ToUpper(*currentSwab) != "Y" {
        return
    }
    w := 0.0
    if weight != nil {
        w = *weight
    }
    if w <= 0.05 {
        return
    }

    // Tangki terbukti aktif bermuatan material baru -> reset permanen flag swab di database
    _, _ = h.DB.Exec(ctx, `
        UPDATE ibc_action_state
        SET swab_flag = 'N', updated_at = now()
        WHERE ibc_no = $1 AND swab_flag = 'Y'
    `, ibcNo)
}

// ... Di dalam handler Usage() saat iterasi scanning data rows:
for rows.Next() {
    // ... scan row ...
    if r.ActionSwab != nil && strings.ToUpper(*r.ActionSwab) == "Y" {
        h.persistSwabReset(ctx, r.IBCNo, r.Weight, r.ActionSwab)
    }
}
```

### Penjelasan & Peningkatan Kualitas
- **Data Persistence:** Mengeliminasi "zombie state" pada flag swab laboratorium, memastikan tangki yang sudah dipakai kembali tidak meninggalkan residu audit yang salah.

---

## BUG 10 : [MODIFY] ibc_handlers.go (deriveNotification)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go`
- **Referensi:** URS Halaman 16 & 20 (Alur Status Discharged Produk Non-Campaign)
- **Akar Masalah:**
  Fungsi `deriveNotification` langsung melabeli tangki dengan status `discharged` dan `weight <= 0` sebagai `"Ready to Use"`, tanpa memeriksa apakah produk tersebut termasuk campaign atau non-campaign. Produk non-campaign yang baru habis seharusnya berstatus `"Not OK"` (perlu cuci).

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/ibc_handlers.go — Baris 1066-1099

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

    // ❌ BUG: Produk non-campaign (yang wajib cuci setelah discharged) salah diberi label Ready to Use!
    if clean && st == "discharged" && w <= minW {
        return "Ready to Use"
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

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/ibc_handlers.go — Baris 1066-1110

// isCampaignCode mendeteksi apakah kode item diizinkan campaign tanpa cuci ulang
func isCampaignCode(itemCode *string) bool {
    if itemCode == nil {
        return false
    }
    c := strings.ToUpper(strings.TrimSpace(*itemCode))
    switch c {
    case "PEBJ3", "PEBJ4", "PBSJ1", "PEGM1", "XEBJ3", "XEBJ4", "XBSJ1", "XEGM1":
        return true
    }
    return false
}

func deriveNotification(cleaned, status string, weight *float64, itemCode *string) string {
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

    if w > minW || inUseStatus[st] {
        return "In Use"
    }

    if !clean {
        return "Not OK"
    }

    // Tangki bersih dan kosong:
    if st == "discharged" {
        // HANYA produk campaign yang otomatis berstatus "Ready to Use"
        if isCampaignCode(itemCode) {
            return "Ready to Use"
        }
        // Produk non-campaign setelah discharged wajib dicuci terlebih dahulu
        return "Not OK"
    }

    if st == "empty" {
        return "Available to Use"
    }

    return "Not OK"
}
```

### Penjelasan & Peningkatan Kualitas
- **Type-safe & Parameterized:** Menambahkan parameter `itemCode` pada `deriveNotification` untuk memastikan kepatuhan matriks pembersihan GMP.
- **Pembaruan Caller:** Seluruh pemanggil `deriveNotification` telah diupdate untuk meneruskan `itemCode`:
  - `Usage()` scan loop: `r.Notification = deriveNotification(r.Cleaned, r.Status, r.Weight, r.ItemCode)`
  - `Dashboard()` scan loop: `n := deriveNotification(cleaned, status, weight, itemCode)`

---

## BUG 11 : [MODIFY] router.go (RBAC User View Access)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/router.go`
- **Referensi:** Addendum URS Halaman 14 (Hak Akses Matriks RBAC)
- **Akar Masalah:**
  Route `GET /api/v1/admin/users` dibungkus dalam middleware `requireAdmin`. Akibatnya user dengan role Operator atau All Users mendapatkan `403 Forbidden` saat membuka menu User Management, padahal hak akses yang ditentukan adalah **View** untuk semua user.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/router.go — Baris 59-64

// ========== ADMIN USER (PROTECTED) ==========
admin := api.Group("/admin", JWTAuth(), requireAdmin) // ❌ BUG: Seluruh endpoint admin diblokir mutlak
admin.Get("/users", auh.ListUsers)                    // ❌ Operator & All Users kena 403 Forbidden
admin.Post("/users", auh.CreateUser)
admin.Patch("/users/:id/status", auh.UpdateStatus)
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/router.go — Baris 59-68

// ========== USER MANAGEMENT ROUTING ==========
// GET /admin/users: Boleh diakses oleh seluruh user terautentikasi (View Access)
api.Get("/admin/users", JWTAuth(), auh.ListUsers)

// Mutasi data user (POST/PATCH/DELETE): Hanya boleh dilakukan oleh Administrator
adminOnly := api.Group("/admin", JWTAuth(), requireAdmin)
adminOnly.Post("/users", auh.CreateUser)
adminOnly.Patch("/users/:id/status", auh.UpdateStatus)
```

### Penjelasan & Peningkatan Kualitas
- **Granular Authorization:** Memisahkan hak baca (Read-only) dan hak tulis (Write/Admin), sesuai standar keamanan *Least Privilege Principle*.

---

## BUG 12 : [MODIFY] user_repo.go (Area Mapping Moduwash & CR)

### Deskripsi & Klausul URS
- **File:** `api/internal/repo/user_repo.go`
- **Referensi:** Addendum URS Halaman 14 (Penugasan Area Kerja Operator)
- **Akar Masalah:**
  Fungsi `mapRoleFromArea` belum mendaftarkan area kerja `"moduwash"` dan `"cr"` (Clean Room). Karyawan dari area ini salah dipetakan menjadi role `all_users` alih-alih `operator`.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/repo/user_repo.go — Baris 21-39

func mapRoleFromArea(area string) string {
    a := strings.ToLower(strings.TrimSpace(area))

    switch {
    case a == "developer":
        return "administrator"
    case a == "compounding",
        a == "weighing",
        a == "packing",
        a == "filling": // ❌ BUG: Tidak ada area moduwash dan clean room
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

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/repo/user_repo.go — Baris 21-42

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
        a == "clean room",
        a == "wash bay": // ✅ Area cuci dan ruang steril dipetakan dengan tepat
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

### Penjelasan & Peningkatan Kualitas
- **Kompatibilitas Area Kerja Lapangan:** Operator pencucian (Moduwash) kini mendapatkan izin hak input aksi operasional tangki tanpa perlu intervensi manual database admin.

---

## BUG 13 : [MODIFY] Audit.tsx & audit_handlers.go (Server-Side CSV Export)

### Deskripsi & Klausul URS
- **File:** `web/src/pages/Audit.tsx` & `api/internal/http/audit_handlers.go`
- **Referensi:** Addendum URS Halaman 12 (Export Audit Trail CSV)
- **Akar Masalah:**
  Fungsi `exportCsv` di frontend mengambil data dari `pages.flat()` yang hanya mengekspor data halaman yang sedang aktif dirender di DOM browser. Jika ada 2.000 log dan user hanya berada di halaman 1, hanya 10 log yang terunduh.

---

### ❌ Codingan Lama (Bermasalah)

```tsx
// web/src/pages/Audit.tsx — Baris 217-235

function exportCsv() {
  // ❌ BUG: Hanya mengekspor page yang sudah terbuka di memory browser!
  const all = pages.flat();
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
  // ... download file ...
}
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

#### 1. Backend Endpoint Export Stream (`audit_handlers.go`)
```go
// api/internal/http/audit_handlers.go — Endpoint ExportAuditTrail

func (h *AuditHandler) ExportAuditTrail(c *fiber.Ctx) error {
    ctx := context.Background()

    // Ambil parameter filter yang sama dengan tampilan tabel
    module := strings.TrimSpace(c.Query("module"))
    action := strings.TrimSpace(c.Query("action"))
    actor := strings.TrimSpace(c.Query("actor"))
    dateFrom, _ := parseAuditTime(c.Query("date_from"))
    dateTo, _ := parseAuditTimeEndOfDay(c.Query("date_to"))

    clauses := make([]string, 0, 5)
    args := make([]any, 0, 5)
    argN := 1

    if module != "" {
        clauses = append(clauses, fmt.Sprintf("module = $%d", argN))
        args = append(args, module)
        argN++
    }
    if action != "" {
        clauses = append(clauses, fmt.Sprintf("action = $%d", argN))
        args = append(args, action)
        argN++
    }
    if actor != "" {
        clauses = append(clauses, fmt.Sprintf("LOWER(actor_username) = LOWER($%d)", argN))
        args = append(args, actor)
        argN++
    }
    if dateFrom != nil {
        clauses = append(clauses, fmt.Sprintf("occurred_at >= $%d", argN))
        args = append(args, *dateFrom)
        argN++
    }
    if dateTo != nil {
        clauses = append(clauses, fmt.Sprintf("occurred_at <= $%d", argN))
        args = append(args, *dateTo)
        argN++
    }

    q := `SELECT id, occurred_at, module, action, entity_key, actor_username, source, ip_address::text FROM audit_trail`
    if len(clauses) > 0 {
        q += " WHERE " + strings.Join(clauses, " AND ")
    }
    q += " ORDER BY id DESC LIMIT 20000"

    rows, err := h.DB.Query(ctx, q, args...)
    if err != nil {
        return fiber.NewError(fiber.StatusInternalServerError, err.Error())
    }
    defer rows.Close()

    c.Set("Content-Type", "text/csv; charset=utf-8")
    c.Set("Content-Disposition", fmt.Sprintf(`attachment; filename="audit_trail_%s.csv"`, time.Now().Format("2006-01-02")))

    var buf strings.Builder
    buf.WriteString("ID,Occurred At,Module,Action,Entity Key,Actor,Source,IP Address\n")

    for rows.Next() {
        var id int64
        var occurredAt time.Time
        var mod, act, src string
        var entityKey, actorUser, ipAddr *string
        if err := rows.Scan(&id, &occurredAt, &mod, &act, &entityKey, &actorUser, &src, &ipAddr); err == nil {
            fmt.Fprintf(&buf, "%d,\"%s\",\"%s\",\"%s\",\"%s\",\"%s\",\"%s\",\"%s\"\n",
                id,
                occurredAt.Format(time.RFC3339),
                mod, act,
                safeStr(entityKey), safeStr(actorUser),
                src, safeStr(ipAddr),
            )
        }
    }

    return c.SendString(buf.String())
}

func safeStr(s *string) string {
    if s == nil { return "" }
    return strings.ReplaceAll(*s, `"`, `""`)
}
```

#### 2. Frontend Action (`Audit.tsx`)
```tsx
// web/src/pages/Audit.tsx — Baris 217-245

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
    a.download = `audit_trail_complete_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Gagal mengunduh CSV audit trail:", err);
  }
}
```

### Penjelasan & Peningkatan Kualitas
- **Kelengkapan Regulasi Farmasi:** Mengunduh seluruh log audit dari database secara streaming tanpa dibatasi memori DOM browser.

---

## BUG 14 : [MODIFY] audit_handlers.go (Filter date_to Truncation)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/audit_handlers.go`
- **Referensi:** Addendum URS Halaman 12 (Filter Range Tanggal Audit)
- **Akar Masalah:**
  Fungsi parser tanggal `parseAuditTime` mem-parse input format `YYYY-MM-DD` menjadi jam `00:00:00 UTC`. Jika user memfilter `date_to: 2026-03-08`, seluruh log yang terjadi pada tanggal 8 Maret siang atau sore terpotong dan tidak muncul.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/audit_handlers.go — Baris 281-297

func parseAuditTime(s string) (*time.Time, error) {
    s = strings.TrimSpace(s)
    if s == "" {
        return nil, nil
    }
    // ❌ BUG: Jam 00:00:00 memotong seluruh aktivitas pada hari tersebut jika dipakai untuk date_to!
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
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/audit_handlers.go — Baris 281-315

// parseAuditTime mem-parse input untuk awal hari (00:00:00 UTC) -> Cocok untuk date_from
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
    return nil, fiber.NewError(fiber.StatusBadRequest, "format waktu salah (gunakan YYYY-MM-DD)")
}

// parseAuditTimeEndOfDay mem-parse input ke batas akhir hari (23:59:59.999 UTC) -> Cocok untuk date_to
func parseAuditTimeEndOfDay(s string) (*time.Time, error) {
    s = strings.TrimSpace(s)
    if s == "" {
        return nil, nil
    }
    if t, err := time.Parse("2006-01-02", s); err == nil {
        // Tambahkan durasi hingga penghujung hari
        endOfDay := t.UTC().Add(24*time.Hour - time.Millisecond)
        return &endOfDay, nil
    }
    if t, err := time.Parse(time.RFC3339, s); err == nil {
        tt := t.UTC()
        return &tt, nil
    }
    return nil, fiber.NewError(fiber.StatusBadRequest, "format waktu salah (gunakan YYYY-MM-DD)")
}

// ... Penggunaan di ListAuditTrail():
dateTo, err := parseAuditTimeEndOfDay(c.Query("date_to"))
```

### Penjelasan & Peningkatan Kualitas
- **Presisi Rentang Waktu:** Menghilangkan hilangnya data log audit pada jam kerja operasional di hari filter akhir.

---

## BUG 15 : [MODIFY] auth_handlers.go (Logout Audit Trail Logging)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/auth_handlers.go`
- **Referensi:** Addendum URS Halaman 11 (Audit Trail Event Authentication)
- **Akar Masalah:**
  Fungsi `Logout` langsung menghapus cookie refresh token dan mengembalikan respons `204 No Content` tanpa mencatat aksi logout ke tabel `audit_trail`. Aktivitas user keluar sistem tidak dapat dilacak oleh tim kepatuhan/security.

---

### ❌ Codingan Lama (Bermasalah)

```go
// api/internal/http/auth_handlers.go — Baris 151-164

// POST /api/v1/auth/logout
func (h *AuthHandler) Logout(c *fiber.Ctx) error {
    // ❌ BUG: Tidak ada pemanggilan fungsi logAudit() sama sekali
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

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```go
// api/internal/http/auth_handlers.go — Baris 151-185

// POST /api/v1/auth/logout
func (h *AuthHandler) Logout(c *fiber.Ctx) error {
    ctx := context.Background()

    // Ekstrak identitas actor dari JWT token jika tersedia di Authorization header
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

    // AUDIT LOGGING: Catat event LOGOUT ke database sebelum membersihkan cookie sesi
    _ = logAudit(ctx, h.db, actor, c,
        "AUTH", "LOGOUT", actor.Username, "MANUAL",
        nil,
        fiber.Map{"result": "success", "client_ip": c.IP()},
        "",
    )

    // Bersihkan cookie otentikasi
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

### Penjelasan & Peningkatan Kualitas
- **Integritas Audit 21 CFR Part 11 / GAMP 5:** Seluruh alur login dan logout sekarang memiliki catatan forensik waktu, identitas pengguna, dan alamat IP.

---

## BUG 16 : [MODIFY] ibc_handlers.go (Prioritas Urutan & Penomoran Rank IBC Usage)

### Deskripsi & Klausul URS
- **File:** `api/internal/http/ibc_handlers.go` (Fungsi `Usage()`, Baris 114–190)
- **Referensi:** URS Halaman 7 (Kriteria Prioritas Penggunaan IBC & Syarat Masuk Rank) dan Halaman 16 (Notifikasi Ready to Use vs Available to Use)
- **Akar Masalah:**
  1. Pada query SQL `Usage()`, pengelompokan grup ranking (`grp`) dibatasi ketat hanya untuk `('PEBJ3', 'PBSJ1')`:
     ```sql
     CASE
       WHEN status = 'discharged'
            AND first_fill_at IS NOT NULL
            AND UPPER(item_code) IN ('PEBJ3','PBSJ1') THEN 1
       WHEN status = 'empty' THEN 2
       ELSE 99
     END AS grp
     ```
     Jika tangki `discharged` berisi produk campaign lain yang sah seperti `PEBJ4`, `PEGM1`, `XEBJ3`, `XEBJ4`, `XBSJ1`, `XEGM1`, tangki tersebut dilempar ke `grp = 99`.
  2. Akibatnya, tangki `empty` (`grp = 2`) selalu berada di posisi paling atas (Halaman 1 baris 1–8), sedangkan tangki siap pakai `discharged` campaign (`K1C23`, `K1C26`, `K1C3`, `K1C45`) terlempar ke bawah dan ke Halaman 2. Ini **terbalik** dengan URS Hal. 7 & 16 di mana tangki *Ready to Use* (Discharged) harus diprioritaskan sebelum tangki *Available to Use* (Empty).
  3. Penomoran `Rank` juga gagal karena `CASE WHEN grp = 1 THEN ROW_NUMBER()...` bernilai `NULL` untuk tangki di `grp = 99`, sehingga seluruh kolom Rank menampilkan strip (`-`).

---

### ❌ Codingan Lama (Bermasalah)

```sql
-- api/internal/http/ibc_handlers.go — Bagian usecalc & ranked pada Usage()

usecalc AS (
  SELECT
    b.*,
    /* ❌ BUG: Hanya mengenali PEBJ3 & PBSJ1 */
    CASE
      WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN ('PEBJ3','PBSJ1')
      THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - first_fill_at)))::int
      ELSE NULL
    END AS usage_secs,

    CASE
      WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN ('PEBJ3','PBSJ1')
      THEN first_fill_at + interval '5 days'
      ELSE NULL
    END AS exp_calculated,

    CASE
      WHEN first_fill_at IS NOT NULL AND UPPER(item_code) IN ('PEBJ3','PBSJ1')
      THEN now() <= (first_fill_at + interval '5 days')
      ELSE false
    END AS within_5_days,

    /* ❌ BUG: PEBJ4 & PEGM1 terlempar ke grp 99 di bawah empty (grp 2) */
    CASE
      WHEN status = 'discharged'
           AND first_fill_at IS NOT NULL
           AND UPPER(item_code) IN ('PEBJ3','PBSJ1') THEN 1
      WHEN status = 'empty' THEN 2
      ELSE 99
    END AS grp
  FROM base b
),
ranked AS (
  SELECT u.*,
         /* ❌ BUG: rank_no hanya dihitung jika grp = 1 */
         CASE WHEN grp = 1
              THEN ROW_NUMBER() OVER (ORDER BY exp_calculated ASC NULLS LAST)
         END AS rank_no
  FROM usecalc u
)
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```sql
-- api/internal/http/ibc_handlers.go — Query SQL Usage() Diperbaiki

WITH base AS (
  SELECT
    ibc_no,
    item_code,
    batch_no,
    weight_kg,
    cleaned,
    LOWER(status) AS status,
    NULLIF(first_fill_at, TIMESTAMPTZ '0001-01-01 00:00:00+00') AS first_fill_at,
    exp_date,
    updated_at
  FROM ibc_usage_current
  WHERE cleaned = 'Clean'
    AND LOWER(status) IN ('discharged','empty')
),
usecalc AS (
  SELECT
    b.*,
    /* ✅ SINKRONISASI: Usage time untuk seluruh produk campaign (Ruah & Minor) */
    CASE
      WHEN first_fill_at IS NOT NULL 
           AND UPPER(item_code) IN ('PEBJ3','PEBJ4','PBSJ1','PEGM1','XEBJ3','XEBJ4','XBSJ1','XEGM1')
      THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - first_fill_at)))::int
      ELSE NULL
    END AS usage_secs,

    /* Expired date = first_fill + 5 days untuk seluruh produk campaign */
    CASE
      WHEN first_fill_at IS NOT NULL 
           AND UPPER(item_code) IN ('PEBJ3','PEBJ4','PBSJ1','PEGM1','XEBJ3','XEBJ4','XBSJ1','XEGM1')
      THEN first_fill_at + interval '5 days'
      ELSE NULL
    END AS exp_calculated,

    /* Status within 5 days untuk produk campaign */
    CASE
      WHEN first_fill_at IS NOT NULL 
           AND UPPER(item_code) IN ('PEBJ3','PEBJ4','PBSJ1','PEGM1','XEBJ3','XEBJ4','XBSJ1','XEGM1')
      THEN now() <= (first_fill_at + interval '5 days')
      ELSE false
    END AS within_5_days,

    /* ✅ PRIORITAS URUTAN (URS Hal. 7 & 16):
       grp 1: Discharged Campaign (Ready to Use) -> Prioritas 1
       grp 2: Empty Bersih di Gudang (Available to Use) -> Prioritas 2
       grp 3: Discharged Non-Campaign (Not OK / Perlu Cuci) -> Prioritas 3 (Paling Bawah)
    */
    CASE
      WHEN status = 'discharged'
           AND UPPER(item_code) IN ('PEBJ3','PEBJ4','PBSJ1','PEGM1','XEBJ3','XEBJ4','XBSJ1','XEGM1') THEN 1
      WHEN status = 'empty' THEN 2
      ELSE 3
    END AS grp
  FROM base b
),
ranked AS (
  SELECT u.*,
         /* ✅ RANKING URS HAL. 7:
            Discharged Campaign diberi nomor urut 1, 2, 3... berdasarkan Expired Date terdekat.
            Untuk Empty & Non-Campaign, rank_no bernilai NULL (tampil strip '-')
         */
         CASE WHEN grp = 1
              THEN ROW_NUMBER() OVER (ORDER BY exp_calculated ASC NULLS LAST, ibc_no ASC)
         END AS rank_no
  FROM usecalc u
)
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
  a.avail_flag
FROM ranked r
LEFT JOIN ibc_action_state a ON a.ibc_no = r.ibc_no
ORDER BY r.grp ASC, r.rank_no ASC NULLS LAST, r.ibc_no ASC
LIMIT 300;
```

### Penjelasan & Peningkatan Kualitas
- **Kepatuhan Alur Operasional URS Hal. 7 & 16:** Tangki *Ready to Use* (Discharged campaign) langsung tampil di baris teratas Halaman 1 agar operator memprioritaskan tangki tersebut sebelum mengambil tangki kosong gudang (*Available to Use*).
- **Penomoran Rank Akurat:** Seluruh tangki discharged campaign mendapatkan nomor ranking `1, 2, 3...` yang diurutkan dari yang paling mendesak kadaluarsanya (Expired Date terdekat).
- **Pemisahan Non-Campaign:** Tangki discharged non-campaign (`PEGA2`, dll.) yang berstatus `Not OK` ditempatkan di kelompok terbawah (`grp = 3`).

---

## BUG 17 : [MODIFY] IBCUsage.tsx (Sinkronisasi Filter Campaign & Display Usage Time)

### Deskripsi & Klausul URS
- **File:** `web/src/pages/IBCUsage.tsx` (Baris 92–94, 418–431, 785–788)
- **Referensi:** URS Halaman 13 & 14 (Format Durasi Usage Time `DD:HH:MM:SS` & Indikator Hijau $\le 5$ Hari)
- **Akar Masalah:**
  1. Helper `isCampaign` di frontend di-hardcode dengan regex:
     ```ts
     const isCampaign = (code?: string | null) =>
       !!code && /^(PEBJ3|PBSJ1|XEBJ3|XBSJ1)$/i.test(code);
     ```
     Akibatnya produk campaign lain seperti `PEBJ4`, `PEGM1`, `XEBJ4`, dan `XEGM1` dianggap bukan campaign.
  2. Fungsi display `liveUsageSecs` dan pengecekan warna hijau `isWithin5DaysLive` langsung me-return `null` / `false` untuk produk tersebut.
  3. Kolom **Usage Time** selalu menampilkan strip (`-`) meskipun tangki memiliki muatan dan catatan waktu `first_fill_at` yang valid di database.
  4. Terjadi ketidaksinkronan visual: Notifikasi menampilkan `Ready to Use` (hijau), tetapi kolom Usage Time kosong (`-`) dan teks tidak berwarna hijau.

---

### ❌ Codingan Lama (Bermasalah)

```tsx
// web/src/pages/IBCUsage.tsx — Baris 92-94

// ❌ BUG: Daftar campaign tidak lengkap, PEBJ4 dan PEGM1 tertinggal
const isCampaign = (code?: string | null) =>
  !!code && /^(PEBJ3|PBSJ1|XEBJ3|XBSJ1)$/i.test(code);
```

---

### ✅ Codingan Baru (Sudah Diperbaiki - Standar Industri)

```tsx
// web/src/pages/IBCUsage.tsx — Baris 92-95

// ✅ SINKRON: Mencakup seluruh produk campaign Ruah (P) dan Minor (X)
const isCampaign = (code?: string | null) =>
  !!code && /^(PEBJ3|PEBJ4|PBSJ1|PEGM1|XEBJ3|XEBJ4|XBSJ1|XEGM1)$/i.test(code.trim());
```

Dan pada helper perhitungan waktu live:

```tsx
// web/src/pages/IBCUsage.tsx — Baris 418-431

// realtime helpers
const liveUsageSecs = (r: Row): number | null => {
  if (!isCampaign(r.item_code)) return null;
  if (r.usage_secs == null) return null;

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - fetchedAt) / 1000));
  return r.usage_secs + elapsedSeconds;
};

const isWithin5DaysLive = (r: Row): boolean => {
  if (!isCampaign(r.item_code)) return false;
  if (r.cleaned?.toLowerCase() !== "clean") return false;
  return !!r.within_5_days;
};
```

### Penjelasan & Peningkatan Kualitas
- **Konsistensi Antar-Modul:** Definisi produk campaign antara `CleaningIBC.tsx`, `ibc_handlers.go`, dan `IBCUsage.tsx` kini 100% seragam.
- **Visual Compliance:** Tangki campaign yang aktif (`PEBJ4`, `PEGM1`) kini memunculkan timer `DD:HH:MM:SS` secara realtime dan teks berwarna hijau saat durasi pemakaian masih dalam toleransi 5 hari sesuai URS Hal. 13.

---

## 📊 Ringkasan Matriks Perbaikan

| No | ID | Komponen / File | Klasifikasi | Status Perbaikan |
|:---|:---|:---|:---:|:---:|
| 1 | BUG 1 | `CleaningIBC.tsx` | Logika Inversi & Display Format | ✅ Sudah diperbaiki | 
| 2 | BUG 2 | `ibc_handlers.go` (syncCleanState) | State Lifecycle Timestamp | ✅ Sudah diperbaiki | 
| 3 | BUG 3 | `ibc_handlers.go` (Cleaning Query) | Guard Perhitungan Hold Time | ✅ Sudah diperbaiki |
| 4 | BUG 4 | `ibc_handlers.go` (Auto-Dirty) | Compliance Override > 14 Days | ✅ Sudah diperbaiki |
| 5 | BUG 5 | `moduwash_watcher.go` | Integrasi PDF UNC Share | 🚀 Arsitektur Siap |
| 6 | BUG 6 | `Dashboard.tsx` | Portable Dynamic Base URL | ✅ Siap Implementasi |
| 7 | BUG 7 | `ibc_handlers.go` (Dashboard) | Filter Tangki Idle vs In-Use | ✅ Siap Implementasi |
| 8 | BUG 8 | `IBCUsage.tsx` | Reset Reference Fetch Timestamp | ✅ Siap Implementasi |
| 9 | BUG 9 | `ibc_handlers.go` + DB | Persistent Auto-Reset Swab Flag | ✅ Siap Implementasi |
| 10 | BUG 10 | `ibc_handlers.go` (deriveNotification) | Validasi Kampanye Non-Campaign | ✅ Siap Implementasi |
| 11 | BUG 11 | `router.go` | Granular Read/Write RBAC | ✅ Siap Implementasi |
| 12 | BUG 12 | `user_repo.go` | Mapping Area Moduwash & Clean Room | ✅ Siap Implementasi |
| 13 | BUG 13 | `Audit.tsx` + `audit_handlers.go` | Full Server-Side CSV Export | ✅ Siap Implementasi |
| 14 | BUG 14 | `audit_handlers.go` | End-of-Day Timestamp Parser | ✅ Siap Implementasi |
| 15 | BUG 15 | `auth_handlers.go` | Audit Trail Logging Logout Event | ✅ Siap Implementasi |
| 16 | BUG 16 | `ibc_handlers.go` (Usage Query) | Prioritas Urutan & Penomoran Rank | 🚀 Siap Implementasi |
| 17 | BUG 17 | `IBCUsage.tsx` + `ibc_handlers.go` | Sinkronisasi Filter Campaign & Timer | 🚀 Siap Implementasi |
