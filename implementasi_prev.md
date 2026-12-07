# 🛠️ Panduan Implementasi Bertahap: Fitur `prev_item_code`

> **Strategi Rilis 2 Tahap (Aman & Terkendali):**
> * **FASE 1 (Fokus Sekarang): Tampilan & Aliran Data Dahulu.** Menambahkan kolom `prev_item_code` dari Database $\to$ Worker $\to$ API $\to$ Frontend agar kolom **Prev Item** muncul di tabel. **Sama sekali tidak mengubah logika notifikasi (`needsWash`), Clean Hold Time, halaman Usage, maupun Dashboard.**
> * **FASE 2 (Dikerjakan Nanti): Penerapan Logika Bisnis & Notifikasi.** Diterapkan setelah Anda melihat dan memastikan bahwa data di kolom `Prev Item` sudah tampil dengan benar di layar.

---

# 📦 FASE 1: Tampilan & Aliran Data `prev_item_code` (Tanpa Ubah Logika)

Tujuan Fase 1:
1. Kolom `prev_item_code` ditambahkan ke database.
2. Worker mencatat riwayat produk saat tangki berganti produk atau saat muatan habis (`Empty`).
3. Endpoint `/ibc/cleaning` menyajikan field `prev_item_code`.
4. Tabel Cleaning IBC menampilkan kolom **`Prev Item`** di samping **`Item Code`**, serta mendukung pencarian item sebelumnya di toolbar.
5. **Logika `needsWash()`, Clean Hold Time, halaman Usage, dan Dashboard tetap 100% AS-IS (tidak disentuh sama sekali).**

---

## Tahap 1.1 — Database Migration (PostgreSQL)

Buat file migrasi baru: `deploy/db/004_prev_item_code.sql`

```sql
-- deploy/db/004_prev_item_code.sql
-- Fase 1: Penambahan kolom prev_item_code
-- Idempotent: aman dieksekusi berulang kali.

ALTER TABLE public.ibc_usage_current
  ADD COLUMN IF NOT EXISTS prev_item_code TEXT;
```

Eksekusi skrip di atas pada container Docker PostgreSQL:
```powershell
Get-Content deploy\db\004_prev_item_code.sql | docker exec -i ibc-postgres psql -U ibc -d ibc_center
```
*Atau jalankan perintah DDL langsung:*
```powershell
docker exec -it ibc-postgres psql -U ibc -d ibc_center -c "ALTER TABLE public.ibc_usage_current ADD COLUMN IF NOT EXISTS prev_item_code TEXT;"
```
*(Catatan: Anda juga bisa melewatkan langkah ini jika sudah menambahkan `ensureSchema` di worker Tahap 1.2, karena worker akan otomatis membuatnya saat start).*

---

## Tahap 1.2 — Worker `ibc-center-fetch/main.go`

Tugas worker di Fase 1 hanya menangkap dan menyimpan nilai `prev_item_code` ke database `ibc_usage_current`.

### 1. Tambah Helper `normalizeItemCode`
Letakkan tepat di atas `func runOnce(...)` ([main.go:L337](file:///d:/Production/ibc/ibc-center-fetch/main.go#L337)):

```go
// normalizeItemCode membersihkan nilai material_code dari API SCADA.
// Whitespace di-trim; nilai kosong atau placeholder "-" diubah menjadi nil (NULL di DB).
func normalizeItemCode(s *string) *string {
	if s == nil {
		return nil
	}
	v := strings.TrimSpace(*s)
	if v == "" || v == "-" {
		return nil
	}
	return &v
}
```

### 2. Terapkan Normalisasi di `runOnce`
Ubah baris pembacaan `itemCode` di dalam `runOnce` ([main.go:L373](file:///d:/Production/ibc/ibc-center-fetch/main.go#L373)):

```diff
-		itemCode := asString(m, "material_code")
+		itemCode := normalizeItemCode(asString(m, "material_code"))
```

### 3. Update Query Upsert di `runOnce`
Modifikasi query `INSERT INTO ibc_usage_current ... ON CONFLICT (ibc_no) DO UPDATE SET` ([main.go:L404-L421](file:///d:/Production/ibc/ibc-center-fetch/main.go#L404-L421)) agar mencatat `prev_item_code`:

```go
		_, err := pool.Exec(ctx, `
INSERT INTO ibc_usage_current
  (ibc_no, item_code, batch_no, weight_kg, status, cleaned,
   first_fill_at, exp_date, updated_at, raw)
VALUES
  ($1,$2,$3,$4,$5,$6,
   $7,$8,$9,$10)
ON CONFLICT (ibc_no) DO UPDATE SET
  prev_item_code = CASE
    -- 1. Saat tangki selesai dicuci di Moduwash (transisi Dirty -> Clean), riwayat produk direset
    WHEN LOWER(COALESCE(ibc_usage_current.cleaned::text, '')) = 'dirty'
     AND LOWER(COALESCE(EXCLUDED.cleaned::text, ''))          = 'clean'
    THEN NULL

    -- 2. Ada produk lama yang valid, dan terjadi perubahan material atau tangki dikosongkan (Empty)
    WHEN NULLIF(NULLIF(TRIM(ibc_usage_current.item_code), ''), '-') IS NOT NULL
     AND UPPER(EXCLUDED.item_code) IS DISTINCT FROM UPPER(TRIM(ibc_usage_current.item_code))
    THEN TRIM(ibc_usage_current.item_code)

    -- 3. Selain itu (polling 15s rutin pada produk yang sama / tangki standby / pengisian kembali dari kosong),
    --    pertahankan nilai prev_item_code sebelumnya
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
`,
			ibcNo,
			itemCode,
			batchNo,
			weight,
			status,
			cleanedText,
			firstFillAt,
			expDate,
			updatedAt,
			rawRow,
		)
```

> [!TIP]
> **Bagaimana Evaluasi Kelima Kasus Transisi Berjalan Tanpa Memeriksa `batch_no`?**
> 1. **Kosong $\to$ Isi:** `item_code` lama di DB adalah NULL $\to$ Aturan 2 FALSE $\to$ masuk `ELSE` (nilai `prev` dipertahankan aman).
> 2. **Isi $\to$ Isi (Produk Sama: `PEOM1` $\to$ `PEOM1`):**
>    * Alur di pabrik selalu melalui fase muatan habis dituangkan (*Isi $\to$ Kosong $\to$ Isi*).
>    * Saat tangki kosong (`NULL`), Aturan 2 terpenuhi karena `NULL != 'PEOM1'` $\to$ `prev_item_code` **otomatis bergeser mengambil `'PEOM1'`**!
>    * Saat diisi `PEOM1` lagi, sistem mempertahankan `prev_item_code` tetap `'PEOM1'`.
> 3. **Isi $\to$ Isi (Beda Produk: `PEOM1` $\to$ `PEBJ4`):**
>    * `PEBJ4 != PEOM1` $\to$ Aturan 2 terpenuhi $\to$ `prev_item_code` langsung bergeser mengambil `'PEOM1'`.
> 4. **Isi $\to$ Kosong (`PEOM1` $\to$ `NULL`):**
>    * `NULL != PEOM1` $\to$ Aturan 2 terpenuhi $\to$ `prev_item_code` mengambil `'PEOM1'`. Tangki kosong tetap mengingat produk terakhirnya.
> 5. **Kosong $\to$ Kosong (`NULL` $\to$ `NULL`):**
>    * `item_code` lama NULL $\to$ masuk `ELSE` $\to$ riwayat tetap aman tidak hilang berhari-hari.
> 6. **Polling Rutin 15 Detik (Produk Sama):**
>    * Karena produk lama dan baru sama-sama `PEOM1`, Aturan 2 FALSE $\to$ masuk `ELSE` $\to$ data aman dan tidak saling menimpa.

### 4. Tambah `ensureSchema` saat Startup Worker
Tambahkan fungsi di atas `func main()` ([main.go:L546](file:///d:/Production/ibc/ibc-center-fetch/main.go#L546)):

```go
// ensureSchema memastikan kolom prev_item_code tersedia saat worker menyala.
func ensureSchema(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `ALTER TABLE ibc_usage_current ADD COLUMN IF NOT EXISTS prev_item_code TEXT;`)
	return err
}
```

Panggil di dalam `main()` setelah pool dibuat ([main.go:L557](file:///d:/Production/ibc/ibc-center-fetch/main.go#L557)):

```diff
 	pool, err := pgxpool.New(ctx, dbURL)
 	if err != nil {
 		log.Fatal(err)
 	}
 	defer pool.Close()
 
+	if err := ensureSchema(ctx, pool); err != nil {
+		log.Fatalf("ensureSchema error: %v", err)
+	}
+
 	c := NewClient(ctx, pool)
```

> [!NOTE]
> **Fungsi `syncCleanState()` di worker TIDAK DIUBAH pada Fase 1** agar tidak memengaruhi perhitungan Clean Hold Time yang sedang berjalan saat ini.

---

## Tahap 1.3 — Backend API `api/internal/http/ibc_handlers.go`

Hanya modifikasi handler `Cleaning` agar field `prev_item_code` dikirimkan ke frontend:

**1. Query SQL `Cleaning` ([L1029-L1035](file:///d:/Production/ibc/api/internal/http/ibc_handlers.go#L1029-L1035)):**
```diff
 SELECT
   u.ibc_no,
   NULLIF(u.item_code, '') AS item_code,
+  NULLIF(TRIM(u.prev_item_code), '') AS prev_item_code,
   u.weight_kg,
   u.cleaned::text AS cleaned,
```

**2. Struct `Row` di `Cleaning` ([L1072-L1082](file:///d:/Production/ibc/api/internal/http/ibc_handlers.go#L1072-L1082)):**
```diff
 	type Row struct {
 		IBCNo        string     `json:"ibc_no"`
 		ItemCode     *string    `json:"item_code"`
+		PrevItemCode *string    `json:"prev_item_code"`
 		WeightKg     *float64   `json:"weight_kg"`
 		Cleaned      string     `json:"cleaned"`
 		Status       string     `json:"status"`
```

**3. Scan Row di `Cleaning` ([L1090-L1100](file:///d:/Production/ibc/api/internal/http/ibc_handlers.go#L1090-L1100)):**
```diff
 		if err := rows.Scan(
 			&r.IBCNo,
 			&r.ItemCode,
+			&r.PrevItemCode,
 			&r.WeightKg,
 			&r.Cleaned,
 			&r.Status,
```

> [!NOTE]
> **Handler `Usage`, `Dashboard`, dan fungsi `deriveNotification` TIDAK DIUBAH pada Fase 1.**

---

## Tahap 1.4 — Web Frontend `web/src/pages/CleaningIBC.tsx`

Hanya menambahkan kolom `Prev Item` pada tabel dan memperluas pencarian toolbar.

### 1. Perbarui Type `Row` ([L12-L24](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L12-L24)):
```diff
 type Row = {
   ibc_no: string;
   item_code?: string | null;
+  prev_item_code?: string | null;
   weight_kg?: number | null;
   cleaned: string;
   status: string;
```

### 2. Tampilkan Kolom `Prev Item` di Tabel
**Header (`<thead>`) ([L374-L384](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L374-L384)):**
```diff
           <thead>
             <tr>
               <th>IBC Tank</th>
               <th>Item Code</th>
+              <th>Prev Item</th>
               <th>Weight</th>
               <th>Clean Hold Time</th>
               <th>Cleaned</th>
               <th>Status</th>
               <th>Notification</th>
             </tr>
           </thead>
```

**Isi Baris (`<tbody>`) ([L401-L405](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L401-L405)):**
```diff
                   <td>{r.ibc_no}</td>
                   <td>
                     <ItemChip code={r.item_code ?? undefined} />
                   </td>
+                  <td>
+                    <ItemChip code={r.prev_item_code ?? undefined} />
+                  </td>
                   <td>{(r.weight_kg ?? 0).toFixed(2)}</td>
```

**Empty State Colspan ([L433](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L433)):**
```diff
-                <td colSpan={7} className="empty">
+                <td colSpan={8} className="empty">
                   No data
                 </td>
```

### 3. Dukung Pencarian Item Sekarang & Sebelumnya di Toolbar
Modifikasi filter `qItem` pada `filtered` ([L286-L290](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L286-L290)):

```diff
         .filter((r) =>
           !qItem
             ? true
-            : (r.item_code ?? "").toLowerCase().includes(qItem.toLowerCase())
+            : (r.item_code ?? "").toLowerCase().includes(qItem.toLowerCase()) ||
+              (r.prev_item_code ?? "").toLowerCase().includes(qItem.toLowerCase())
         )
```

> [!IMPORTANT]
> **Fungsi `needsWash(r)` dan komponen `CleanHoldBadge` DIBIARKAN AS-IS pada Fase 1.**
> Tidak ada perubahan logika notifikasi, warna chip, maupun timer clean hold time. Semua berjalan seperti biasa, Anda hanya akan melihat kolom baru **Prev Item** terisi data.

---

## Verifikasi Hasil Fase 1
Setelah Anda menjalankan Fase 1:
1. Buka halaman **Cleaning IBC** di browser.
2. Kolom **Prev Item** akan muncul berdampingan dengan **Item Code**.
3. Jika tangki berganti produk atau dikosongkan oleh SCADA, kode produk sebelumnya akan muncul sebagai chip di kolom **Prev Item**.
4. Notifikasi (`Wait` / `Wash`) dan Clean Hold Time tetap berperilaku sama persis seperti sistem Anda saat ini.

---

# 🚀 FASE 2: Penerapan Logika Bisnis & Notifikasi (Diterapkan Nanti)

> **JANGAN DIKERJAKAN DULU.**
> Bagian ini dieksekusi setelah Anda melihat dan memastikan bahwa data di kolom **Prev Item** (Fase 1) sudah tampil dengan benar di layar.

Setelah Fase 1 siap dan Anda ingin mengaktifkan aturan bisnis farmasi (URS Halaman 20 & 27), berikut langkah-langkahnya:

### 2.1 Sempurnakan Logika Notifikasi `needsWash(r)` di Frontend
Ganti fungsi `needsWash` di [CleaningIBC.tsx:L94-L105](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L94-L105):

```typescript
function needsWash(r: Row): boolean {
  const w = Number(r.weight_kg ?? 0);
  // Tangki masih bermuatan material (> 0.05 kg) -> sedang dalam proses produksi (Wait)
  if (w > 0.05) return false;

  // Jika status SCADA sudah Dirty -> WAJIB cuci (Wash)
  if (r.cleaned?.trim().toLowerCase() === "dirty") return true;

  // Evaluasi produk: gunakan item aktif; jika kosong (Empty), gunakan prev_item_code!
  const effectiveCode = (r.item_code && r.item_code.trim() !== "" && r.item_code !== "-")
    ? r.item_code
    : r.prev_item_code;

  // Produk minor non-exception (selesai dipakai) -> WAJIB cuci (Wash)
  if (isMinorNonExcept(effectiveCode)) return true;

  // Produk bulk non-campaign (selesai dipakai) -> WAJIB cuci (Wash)
  if (isBulkNonCampaign(effectiveCode)) return true;

  return false;
}
```

### 2.2 Proteksi Clean Hold Time di Frontend (`CleaningIBC.tsx`)
Tambahkan proteksi agar tangki kosong bekas non-campaign tidak menghitung waktu simpan palsu ([CleaningIBC.tsx:L386-L394](file:///d:/Production/ibc/web/src/pages/CleaningIBC.tsx#L386-L394)):

```typescript
const isClean = r.cleaned?.trim().toLowerCase() === "clean";
const isIdle = Number(r.weight_kg ?? 0) <= 0.05;
const isEmpty = r.status?.trim().toLowerCase() === "empty";
const noItem = !r.item_code || r.item_code.trim() === "" || r.item_code.trim() === "-";

// Deteksi apakah tangki bekas produk non-campaign yang belum dicuci
const isPrevNonCampaign = isMinorNonExcept(r.prev_item_code) || isBulkNonCampaign(r.prev_item_code);

// Clean Hold Time HANYA aktif jika tangki benar-benar bersih idle di gudang,
// dan BUKAN bekas proses non-campaign yang belum dicuci
const chSecs =
  isClean && isIdle && isEmpty && noItem && !isPrevNonCampaign
    ? liveSecs(r.clean_hold_secs ?? null)
    : null;
```

### 2.3 Proteksi di Worker `syncCleanState` (`ibc-center-fetch/main.go`)
Tambahkan evaluasi `last_seen_prev_item_code` pada fungsi `syncCleanState` agar Clean Hold Time di database (`cleaned_at_derived`) tetap `NULL` jika tangki bekas produk non-campaign belum dicuci murni di Moduwash.

### 2.4 Proteksi Halaman Usage & Dashboard (`api/internal/http/ibc_handlers.go`)
Perbarui fungsi `deriveNotification` agar tangki kosong bekas non-campaign yang belum dicuci ditandai sebagai `"Not OK"` (bukan *"Available to Use"*), dan masuk ke bucket *"Need Wash"* di Dashboard.

---

## Ringkasan Checklist untuk Anda (Mulai dari FASE 1):

- [ ] **Fase 1 - DB:** Jalankan `ALTER TABLE ibc_usage_current ADD COLUMN IF NOT EXISTS prev_item_code TEXT;`
- [ ] **Fase 1 - Worker:** Tambah `normalizeItemCode` di `main.go`.
- [ ] **Fase 1 - Worker:** Terapkan `normalizeItemCode` pada pembacaan `material_code` di `runOnce`.
- [ ] **Fase 1 - Worker:** Tambahkan kolom `prev_item_code` pada query upsert `runOnce`.
- [ ] **Fase 1 - Worker:** Tambah `ensureSchema` dan panggil di `main()`.
- [ ] **Fase 1 - API:** Tambah `prev_item_code` pada query SQL, struct `Row`, dan `scan` di handler `Cleaning`.
- [ ] **Fase 1 - Web:** Tambah `prev_item_code` pada type `Row` di `CleaningIBC.tsx`.
- [ ] **Fase 1 - Web:** Tambah kolom `<th>Prev Item</th>` di `<thead>` dan `<td><ItemChip code={r.prev_item_code} /></td>` di `<tbody>`.
- [ ] **Fase 1 - Web:** Update `colSpan={8}` dan filter search item.
- [ ] **Verifikasi Fase 1:** Pastikan tampilan kolom Prev Item sudah muncul di browser dengan aman.
- [ ] *(Setelah terverifikasi)* **Fase 2:** Terapkan logika `needsWash(effectiveCode)` dan proteksi Clean Hold Time.
