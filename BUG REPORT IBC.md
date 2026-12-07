=# LAPORAN LENGKAP AUDIT SISTEM & DAFTAR DEFECT (FULL BUG REPORT)
## IBC CENTER WEB APPLICATION
**Berdasarkan Dokumen Acuan:**
1. **Spesifikasi Kebutuhan Pengguna (URS)**: `URS3-25-SFT-PR-002` (Tanggal: 22 Mei 2025)
2. **Addendum URS IBC Center**: `URS3-25-SFT-PR-002 Add-1` (Tanggal: 28 Januari 2026)

---

```
====================================================================================================
                                      METADATA LAPORAN AUDIT
====================================================================================================
Nomor Dokumen    : REP-BUG-IBC-2026-09-01
Tanggal Audit    : 08 September 2026
Sistem Target    : IBC Center (Web Frontend React, Backend Go Fiber, PostgreSQL, Fetch Worker)
Sistem Integrasi : Batch Reporter (SCADA) & Mesin Pencuci Moduwash
Kategori Audit   : Fungsional, Logika Bisnis, Integritas Data, dan Kepatuhan Regulasi CSV / GMP
Status Audit     : SELESAI (Audit Menyeluruh)
====================================================================================================
```

---

## DAFTAR ISI
1. [Ringkasan Eksekutif](#1-ringkasan-eksekutif)
2. [Matriks Temuan Defect & Tingkat Keparahan](#2-matriks-temuan-defect--tingkat-keparahan)
3. [Rincian Defect Berdasarkan Modul Sistem](#3-rincian-defect-berdasarkan-modul-sistem)
   - [A. Modul Monitoring: Cleaning IBC](#a-modul-monitoring-cleaning-ibc)
   - [B. Modul Dashboard IBC Center](#b-modul-dashboard-ibc-center)
   - [C. Modul Monitoring: IBC Usage](#c-modul-monitoring-ibc-usage)
   - [D. Modul User & Role Based Access Control (RBAC)](#d-modul-user--role-based-access-control-rbac)
   - [E. Modul Audit Trail & Kepatuhan ALCOA](#e-modul-audit-trail--kepatuhan-alcoa)
4. [Bukti Data Riil (Komparasi Batch Reporter vs IBC Center)](#4-bukti-data-riil-komparasi-batch-reporter-vs-ibc-center)
5. [Analisis Dampak Operasional & Kepatuhan Regulasi (GxP / CSV)](#5-analisis-dampak-operasional--kepatuhan-regulasi-gxp--csv)
6. [Rencana Aksi Perbaikan Teknis (Technical Remediation Plan)](#6-rencana-aksi-perbaikan-teknis-technical-remediation-plan)
7. [Target Hasil Setelah Perbaikan (Before vs After)](#7-target-hasil-setelah-perbaikan-before-vs-after)

---

## 1. Ringkasan Eksekutif

Audit menyeluruh terhadap aplikasi **IBC Center** dilakukan untuk menguji kepatuhan fungsional dan logika sistem terhadap dokumen **URS** dan **Addendum URS**.

Hasil audit menunjukkan bahwa sistem saat ini **mengalami sejumlah cacat logika (logic bugs) yang berdampak berantai ke seluruh modul utama**:
1. **Anomali Clean Hold Time & Alarm Palsu:** Kolom *Clean Hold Time* menampilkan durasi hingga **91, 158, bahkan 237 hari** pada tangki yang **sedang aktif memuat 1,5 ton bahan produksi hari ini**. Hal ini disebabkan oleh kesalahan query yang tetap menghitung masa *Clean Hold* pada tangki yang sedang dipakai atau kotor, serta ketergantungan pada transisi status SCADA yang tidak pernah terjadi.
2. **Inversi Logika Notifikasi Wash/Wait:** Terdapat kebalikan logika fatal pada penentuan tombol notifikasi di *Cleaning IBC*. Tangki penuh yang sedang dipakai proses justru disuruh **`Wash`** (merah), sedangkan tangki kosong yang harusnya dicuci justru berstatus **`Wait`**.
3. **Penyimpangan Data Dashboard:** Panel Dashboard menampilkan angka `Need Wash` dan `Clean Hold >14` yang menggelembung berisi puluhan tangki produksi aktif akibat efek domino dari bug Clean Hold Time. Selain itu, pemanggilan API Dashboard di-hardcode ke IP tertentu.
4. **Time Drift pada IBC Usage:** Timer waktu pemakaian (*Usage Time*) mengalami percepatan waktu ganda (*drift*) karena akumulasi ticker frontend yang tidak di-reset saat data baru masuk.
5. **Pelanggaran Matriks Hak Akses (RBAC):** Menu User terkunci (*403 Forbidden*) untuk pengguna non-admin, bertentangan dengan Addendum URS yang memberikan hak *View* kepada Operator Moduwash/CR dan All Users.
6. **Cacat Integritas Audit Trail:** Fitur ekspor CSV Audit Trail hanya mengunduh data halaman yang terbuka di DOM browser (bukan seluruh data filter), dan filter tanggal memotong pencarian pada jam 00:00:00.

---

## 2. Matriks Temuan Defect & Tingkat Keparahan

| ID Defect | Modul Terkait | Deskripsi Singkat Cacat Logika | Referensi URS | Severity |
|:---:|:---|:---|:---:|:---:|
| **BUG-01** | Cleaning IBC | Logika notifikasi `Wash` vs `Wait` terbalik & daftar produk campaign belum lengkap | URS Hal. 27 | 🔴 **CRITICAL** |
| **BUG-02** | Cleaning IBC | Clean Hold Time menghitung durasi ratusan hari pada tangki yang aktif produksi | URS Hal. 20 & 24 | 🔴 **CRITICAL** |
| **BUG-03** | Cleaning IBC | Tangki berstatus `Dirty` & tangki in-process kosong (`Tip_minor`) tetap menghitung Clean Hold Time | URS Hal. 20 & 26 | 🔴 **CRITICAL** |
| **BUG-04** | Cleaning IBC | Status kebersihan tidak otomatis berubah jadi `Dirty` jika Clean Hold > 14 hari | URS Hal. 26 | 🟠 **HIGH** |
| **BUG-05** | Cleaning IBC | Sumber data pencucian riil Moduwash (`\\10.177.15.130\Reports2\`) belum diintegrasikan | URS Hal. 24–25 | 🟠 **HIGH** |
| **BUG-06** | Dashboard | Alamat URL API di-hardcode ke `http://10.127.6.16:8000/api/v1/ibc/dashboard` | Addendum Hal. 6 | 🟠 **HIGH** |
| **BUG-07** | Dashboard | Nilai kartu `Clean hold >14`, `Need Wash`, dan `IBC Wash Needed` menggelembung | Addendum Hal. 8–9 | 🟠 **HIGH** |
| **BUG-08** | IBC Usage | State ticker `tick` tidak di-reset saat `load()`, menyebabkan percepatan *Usage Time* | URS Hal. 13 | 🟠 **HIGH** |
| **BUG-09** | IBC Usage | Auto-reset Swab ke `'N'` saat isi bahan baru hanya in-memory (tidak disimpan ke DB) | URS Hal. 18 | 🟠 **HIGH** |
| **BUG-10** | IBC Usage | Tangki Discharged non-campaign diberi label notifikasi "Ready to Use" | URS Hal. 16 & 20 | 🟡 **MEDIUM** |
| **BUG-11** | User (RBAC) | Role Operator & All Users diblokir mengakses daftar user (`403 Forbidden`) | Addendum Hal. 14 | 🟠 **HIGH** |
| **BUG-12** | User (RBAC) | Registrasi user mengabaikan pemetaan role resmi `Operator Moduwash & CR` | Addendum Hal. 14 | 🟡 **MEDIUM** |
| **BUG-13** | Audit Trail | Ekspor CSV hanya mengunduh data halaman yang aktif di DOM browser | Addendum Hal. 12 | 🟠 **HIGH** |
| **BUG-14** | Audit Trail | Filter `Date To` terpotong jam 00:00:00 sehingga data hari terakhir tidak muncul | Addendum Hal. 12 | 🟡 **MEDIUM** |
| **BUG-15** | Audit Trail | Aksi `LOGOUT` dan modul `CLEANING` tidak memiliki pencatatan audit log | Addendum Hal. 11 | 🟡 **MEDIUM** |
| **BUG-16** | IBC Usage | Inversi prioritas urutan (Empty di atas, Discharged di bawah) & Rank selalu strip (`-`) | URS Hal. 7 & 16 | 🔴 **CRITICAL** |
| **BUG-17** | IBC Usage | Kolom Usage Time selalu strip (`-`) akibat inkonsistensi filter produk campaign (`PEBJ4`, `PEGM1`) | URS Hal. 13 & 14 | 🟠 **HIGH** |
| **BUG-18** | Audit Trail | Teks input filter dan date picker tidak terlihat (font putih pada latar putih) | Addendum Hal. 12 | 🟠 **HIGH** |
| **BUG-19** | Cleaning IBC | Sinkronisasi stempel waktu Clean Hold Time (syncCleanState) bergantung pada hit API web (tidak realtime 24/7) | URS Hal. 24 | 🔴 **CRITICAL** |
| **BUG-20** | Cleaning IBC | Kesalahan reset Clean Hold Time pada produk Campaign saat tangki kosong di sela-sela batch | URS Hal. 24 | 🔴 **CRITICAL** |
| **BUG-21** | Cleaning IBC | Ketiadaan riwayat produk terakhir (`prev_item_code`) menyebabkan notifikasi salah (`Wait`), Clean Hold Time palsu, dan risiko kontaminasi silang pada tangki non-campaign | URS Hal. 10, 20, 22 & 27 | 🔴 **CRITICAL** |

---

## 3. Rincian Defect Berdasarkan Modul Sistem

### A. Modul Monitoring: Cleaning IBC

#### 🔴 BUG-01: Inversi Logika Notifikasi `Wash` vs `Wait`
* **File Terdampak:** [`web/src/pages/CleaningIBC.tsx` baris 84–95](file:///d:/KCH/IBC/IBC_Center/web/src/pages/CleaningIBC.tsx#L84-L95)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Tombol peringatan warna untuk status cuci tangki terbalik logikanya. 
* **Kenapa ini penting?** Sesuai URS Halaman 27, tangki yang masih terisi bahan dan sedang dalam proses seharusnya menampilkan peringatan kuning (`Wait`). Sedangkan tangki yang sudah kosong dan kotor harus dicuci, sehingga tombolnya merah (`Wash`).
* **Apa dampaknya saat ini?** Operator di lapangan disuruh mencuci tangki yang sedang terisi penuh 1,5 ton bahan baku (muncul tombol merah `Wash`), sementara tangki yang benar-benar kosong dan siap dicuci malah disuruh menunggu (tombol kuning `Wait`). Ini sangat membingungkan.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Di dalam fungsi `needsWash()`, validasi pengecekan berat material terbalik. Jika tangki kosong (`w <= 0`), kode justru me-return `false` (Wait). Sebaliknya, jika tangki berisi produk non-campaign, kode me-return `true` (Wash) tanpa mempedulikan apakah tangki itu masih berisi penuh atau tidak.
* **Kode Bermasalah Saat Ini:**
  ```ts
  function needsWash(r: Row): boolean {
    const cleanedDirty = r.cleaned?.toLowerCase() === "dirty";
    if (cleanedDirty) return true;

    const w = Number(r.weight_kg ?? 0);
    if (w <= 0) return false; // <-- CACAT: Kosong malah tidak butuh cuci

    if (isMinorNonExcept(r.item_code)) return true; // <-- CACAT: Masih ada isi malah disuruh cuci
    if (isBulkNonCampaign(r.item_code)) return true;

    return false;
  }
  ```

---

#### 🔴 BUG-02: Clean Hold Time Menghitung Ratusan Hari pada Tangki Produksi
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 59–96 & 951–955](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L59-L96)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Masa simpan bersih (*Clean Hold Time*) tangki berputar terus menerus tak terkendali hingga berbulan-bulan, padahal tangki tersebut sedang aktif digunakan hari ini.
* **Kenapa ini penting?** URS Halaman 20 & 24 menegaskan bahwa *Clean Hold Time* murni adalah masa tunggu sebuah tangki di gudang penyimpanan *setelah* dicuci bersih dan kosong. Jika tangki sudah dipakai untuk mengisi bahan, argometernya harus berhenti.
* **Apa dampaknya saat ini?** Tangki `K1C2`, `K1C3`, dan `K1C5` yang baru selesai proses pencampuran bahan (*blending*) pagi ini justru menampilkan angka masa simpan bersih **91 hari**, **158 hari**, hingga **237 hari**. Data ini menyesatkan auditor.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** 
  1. Fungsi `syncCleanState` di backend hanya me-reset waktu jika mendeteksi perubahan status tulisan kebersihan dari `dirty` ke `clean`.
  2. Saat tangki diisi bahan baru di SCADA, mesin Batch Reporter tetap melabelinya `Clean` (tidak mengubah tulisan jadi `Dirty`).
  3. Karena tidak ada perubahan tulisan, backend tidak pernah mereset tanggal pencucian. Sistem terus menghitung selisih waktu dari pertama kali database diinisialisasi ratusan hari lalu.

---

#### 🔴 BUG-03: Tangki `Dirty` & Tangki In-Process Kosong (`Tip_minor`) Tetap Menghitung Clean Hold Time
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 89 & 942–970](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L89) & [`web/src/pages/CleaningIBC.tsx` baris 380–385](file:///d:/KCH/IBC/IBC_Center/web/src/pages/CleaningIBC.tsx#L380-L385)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Tangki yang jelas-jelas masih menempel di stasiun produksi (seperti sedang menuang bahan / *Tipping*) dan tangki yang jelas-jelas kotor (*Dirty*) malah dihitung seolah-olah sedang menganggur rapi di gudang bersih.
* **Kenapa ini penting?** URS Halaman 20 & 26 menetapkan bahwa masa tunggu bersih hanya berlaku untuk tangki berlabel `Clean` DAN sedang berada di penyimpanan `Empty`. 
* **Apa dampaknya saat ini?** 
  - Kasus stasiun penuangan: Tangki `K1C9` selesai menuang bahan habis sampai 0 kg. Logikanya tangki ini kotor dan minta dicuci (muncul tombol merah `Wash`). Tapi anehnya argometer *Clean Hold Time* hijau mendadak hidup menunjuk angka **7 Hari**. Sangat kontradiktif (disuruh cuci tapi dianggap sudah bersih 7 hari).
  - Tangki yang di Batch Reporter jelas tertulis `Dirty`, timer-nya tetap berjalan hingga 175 hari.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:**
  1. Dalam query SQL untuk `Cleaning()` di backend, validasi penghitungan *Clean Hold* hanya memeriksa dua syarat: `cleaned == 'clean'` DAN `weight_kg <= 0.05`. 
  2. Kode SQL gagal melakukan pengecekan berlapis untuk memastikan tangki berstatus idle (`status == 'empty'`) dan sedang tidak berelasi dengan produk (`item_code IS NULL`).
  3. Hal ini membuat tangki di stasiun `Discharging` atau `Tip_minor` yang isinya kebetulan habis menetes sampai $0.00$ kg langsung "dikira" sebagai tangki kosong yang idle.

---

#### 🟠 BUG-04: Status Kebersihan Tidak Otomatis Berubah Jadi `Dirty` saat Clean Hold > 14 Hari
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 947–961](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L947-L961)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Tangki bersih yang sudah menganggur kelamaan di gudang (lebih dari 14 hari) statusnya tidak otomatis kedaluwarsa menjadi kotor.
* **Kenapa ini penting?** URS Halaman 26 memiliki aturan ketat standar kebersihan: jika tangki bersih dibiarkan menganggur > 14 hari, debu atau bakteri mungkin sudah masuk. Sistem harus otomatis mengubah cap-nya menjadi `Dirty` agar dicuci ulang, terlepas dari mesin SCADA mengatakan apa.
* **Apa dampaknya saat ini?** Sistem hanya menyalakan alarm saja, tapi tidak berani mengubah label cap tangkinya menjadi `"Dirty"`. Hal ini berisiko membuat operator keliru memakai tangki kedaluwarsa tersebut.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Kode backend memang mengevaluasi waktu lewat 14 hari dan mengembalikan *boolean* `within_14_days = false` ke frontend, namun backend sama sekali tidak menembakkan eksekusi SQL `UPDATE ibc_clean_state` atau memodifikasi atribut `r.Cleaned` pada JSON yang di-return untuk menimpa nilai aslinya.

---

#### 🟠 BUG-05: Belum Ada Integrasi Sumber Data Moduwash
* **Klausul URS:** URS Halaman 24–25 mewajibkan pembacaan file report PDF di folder network `\\10.177.15.130\Reports2\` dengan format nama file `[Item Code ruah]__[No Batch]__[IBC Tank]__Report1_NEW_[Tanggal]_[Waktu].pdf`.

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Aplikasi IBC Center saat ini seperti orang yang hanya punya satu telinga. Ia mendengar laporan pemakaian tangki dari mesin **Batch Reporter**, tapi buta dan tuli terhadap laporan mesin pencuci **Moduwash**.
* **Kenapa ini penting?** Sesuai URS, bukti paling sah kapan sebuah tangki selesai dicuci berasal dari lembar laporan (PDF) yang dicetak mesin Moduwash.
* **Apa dampaknya saat ini?** Karena aplikasi belum bisa membaca file PDF dari Moduwash, ia terpaksa "menebak-nebak" kapan tangki selesai dicuci berdasarkan pergerakan dari mesin Batch Reporter. Tebakan ini rentan tidak presisi dan membuat perhitungan masa simpan (*Clean Hold*) tidak sesuai jam aktual di lapangan.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Sistem saat ini (`ibc-center-fetch`) baru diprogram sekadar menarik data via HTTP API (Batch Reporter). Kita **belum memiliki modul kode** yang ditugaskan untuk membaca *file system* UNC network (`\\10.177.15.130\Reports2\`), mengekstrak string dari nama file/konten PDF, dan melakukan injeksi *timestamp* pencucian langsung ke kolom `cleaned_at_derived` di PostgreSQL. Fitur Moduwash ini murni absen dari codebase (belum dikembangkan).

---

#### 🔴 BUG-19: Sinkronisasi Stempel Waktu Clean Hold Time (syncCleanState) Bergantung pada Hit API Web
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` (Endpoint Dashboard & Cleaning)] & [`ibc-center-fetch/main.go`]

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Stempel waktu tangki (kapan tangki mulai menganggur/dicuci) baru dicatat oleh sistem saat ada orang yang membuka web IBC Center. Jika web tidak dibuka semalaman, sistem tertidur dan terlambat mencatat jam.
* **Kenapa ini penting?** Mesin pabrik (Batch Reporter) berjalan dan mencatat data 24 jam nonstop. Pencatatan waktu kebersihan tangki juga harus presisi mengikuti mesin (real-time).
* **Apa dampaknya saat ini?** Jika tangki dicuci jam 22.00 malam, tapi operator baru membuka web jam 07.00 pagi, timer Clean Hold Time akan mengira tangki baru dicuci jam 07.00 pagi. Waktu perhitungannya "drift" (bergeser) dan merugikan pabrik karena masa simpan berkurang.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Logika `syncCleanState()` yang berfungsi mencatat waktu awal Clean Hold Time saat ini ditempelkan ke dalam rute HTTP (seperti `/api/v1/ibc/cleaning`). Ini adalah kesalahan arsitektur (anti-pattern). Logika ini seharusnya diletakkan di dalam `ibc-fetch` (background worker) yang berjalan 24/7 terus menerus, sehingga stempel waktu langsung tercatat tepat pada detik data masuk dari SCADA.

---

#### 🔴 BUG-20: Kesalahan Reset Clean Hold Time pada Produk Campaign di Sela Jeda Antar Batch
* **File Terdampak:** [`ibc-center-fetch/main.go`] & [`api/internal/http/ibc_handlers.go`]

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Tangki *Campaign* (seperti PEBJ3, PEOM1) yang diizinkan digunakan berulang kali selama 6 hari tanpa dicuci, sempat salah terdeteksi sebagai "baru dicuci murni" setiap kali tangki tersebut kosong di sela jeda antar batch.
* **Kenapa ini penting?** Tangki campaign tidak dicuci di sela-sela batch; timer masa simpannya tidak boleh di-reset menjadi nol seolah-olah baru keluar dari Moduwash.
* **Apa dampaknya saat ini?** *Clean Hold Time* ter-reset berulang kali, mengaburkan durasi simpan riil dan melanggar batas waktu toleransi penggunaan campaign.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Di dalam `syncCleanState`, KASUS 2 menggunakan kondisi `OR ibc_clean_state.cleaned_at_derived IS NULL`. Ketika tangki sedang aktif dipakai, timestamp di-NULL-kan. Begitu muatan habis ($0.00$ kg), sistem melihat timestamp NULL dan langsung menganggapnya sebagai tangki baru dicuci. Solusinya adalah memecah KASUS 2 menjadi 3 lapis logika (2A: transisi Dirty->Clean, 2B: tangki baru dicuci tanpa item, 2C: tangki non-campaign).

---

#### 🔴 BUG-21: Ketiadaan Riwayat Produk Terakhir (`prev_item_code`) pada Tangki Non-Campaign yang Dikosongkan
* **File Terdampak:** Database (`ibc_usage_current`), [`ibc-center-fetch/main.go`], [`api/internal/http/ibc_handlers.go`], [`web/src/pages/CleaningIBC.tsx`]
* **Referensi Acuan:** URS Halaman 10, 20, 22, & 27

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Ketika tangki selesai memproses produk **Non-Campaign** (produk yang wajib dicuci setiap kali selesai dipakai, misal PEMA2 atau minor non-exception) dan muatan habis menjadi $0.00$ kg, sistem Batch Reporter/SCADA menghapus nama produk sehingga menjadi kosong (`-` atau `NULL`). Namun, status kebersihan fisik di SCADA masih tercatat `Clean`.
* **Kenapa ini penting?** Berdasarkan URS Halaman 20 & 27, pengisian material non-campaign dianggap sebagai pemakaian yang menyebabkan tangki kotor dan **wajib dicuci ulang sebelum digunakan kembali**.
* **Apa dampaknya saat ini?** 
  1. **Notifikasi Salah Menjadi `Wait` (Kuning):** Karena nama produk sudah kosong (`NULL`), sistem mengira tangki tidak bermuatan non-campaign $\to$ notifikasi keliru menjadi `Wait` (dianggap tidak perlu dicuci).
  2. **Clean Hold Time Palsu:** Sistem keliru mengira tangki kotor ini adalah tangki bersih yang sedang menganggur di penyimpanan $\to$ timer Clean Hold Time malah berjalan menghitung durasi simpan!
  3. **Risiko Fatal Kontaminasi Silang (*Cross-Contamination*):** Di modul Usage, tangki kotor ini tampil sebagai *Available to Use*, sehingga berisiko tinggi diambil oleh operator untuk memproses batch produk lain tanpa dicuci terlebih dahulu (pelanggaran CPOB & GMP berat).
  4. **Dashboard Keliru:** Tangki kotor ini tidak masuk ke dalam perhitungan kartu *Need Wash* di Dashboard.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Tabel `ibc_usage_current` hanya menyimpan 1 nilai `item_code` terkini. Ketika SCADA mengirimkan `material_code = NULL` saat muatan kosong, nilai lama langsung tertimpa dan hilang. Fungsi `needsWash()` dan query `clean_hold_secs` hanya memeriksa `r.item_code`. Karena `r.item_code` bernilai `NULL`, seluruh guard non-campaign menjadi tidak aktif.
* **Solusi Perbaikan:** Menambahkan kolom `prev_item_code` pada tabel `ibc_usage_current`. Worker menangkap produk sebelumnya saat terjadi perubahan material atau pengosongan tangki. Logika `needsWash()`, Clean Hold Time, dan status Usage memeriksa `effectiveCode = item_code ?? prev_item_code`. Ketika tangki selesai dicuci di Moduwash (transisi `Dirty -> Clean`), riwayat `prev_item_code` otomatis di-reset menjadi `NULL`.

---

### B. Modul Dashboard IBC Center

#### 🟠 BUG-06: URL API Di-hardcode ke Host Tertentu
* **File Terdampak:** [`web/src/pages/Dashboard.tsx` baris 314](file:///d:/KCH/IBC/IBC_Center/web/src/pages/Dashboard.tsx#L314)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Halaman Dashboard akan macet dan gagal mengambil data jika aplikasi diakses menggunakan alamat WiFi atau jaringan yang berbeda dari programmernya.
* **Kenapa ini penting?** Aplikasi web modern harus fleksibel menembak _backend_-nya sendiri terlepas di mana pun ia di-_hosting_.
* **Apa dampaknya saat ini?** Dashboard gagal muat 100% jika diakses lewat _localhost_ di komputer lain karena URL *backend* tertanam mati ke `10.127.6.16`.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Bukannya menggunakan objek `api.get("/ibc/dashboard")` yang secara dinamis mengambil Base URL dari konfigurasi lingkungan (Environment), baris kode ini malah memanggil Fetch API mentah secara hardcode: `fetch("http://10.127.6.16:8000/api/v1/ibc/dashboard")`.

---

#### 🟠 BUG-07: Efek Domino Clean Hold Time ke Data Dashboard
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 1342–1351](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L1342-L1351)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Jumlah tangki pada kartu peringatan di Dashboard menggelembung tak masuk akal. Tangki yang sedang sehat memproduksi barang masuk ke dalam daftar "Tangki Kedaluwarsa > 14 Hari" dan "Tangki Minta Dicuci".
* **Kenapa ini penting?** Addendum URS Hal 8-9 menegaskan ringkasan Dashboard harus menjadi acuan cepat pimpinan pabrik. Jika datanya menipu, Dashboard kehilangan fungsinya.
* **Apa dampaknya saat ini?** Efek bola salju dari BUG-02. Karena perhitungan masa simpannya kacau di level tangki (mencapai ratusan hari), data agregat (total ringkasan) di Dashboard pun ikut menggelembung dan dipenuhi peringatan palsu.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Endpoint `/dashboard` membaca jumlah dari kalkulasi tabel `ibc_clean_state` yang tidak kunjung mendapat _reset_ (efek langsung dari BUG-02 dan BUG-03). Segera setelah query dasar logika _Clean Hold_ diperbaiki, angka-angka ringkasan Dashboard ini akan otomatis sehat kembali.

---

### C. Modul Monitoring: IBC Usage

#### 🟠 BUG-08: Time Drift Akumulasi Waktu Pemakaian (*Usage Time*)
* **File Terdampak:** [`web/src/pages/IBCUsage.tsx` baris 315–319 & 408](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx#L315-L319)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Jam hitung mundur (*Usage Time*) berputar lebih cepat dari waktu di dunia nyata. 
* **Kenapa ini penting?** URS Halaman 13 mengharuskan aplikasi menampilkan waktu pemakaian tangki yang sangat presisi (maksimal 5 hari). Jika waktu di aplikasi berputar lebih cepat, tangki akan diklaim kedaluwarsa sebelum waktunya.
* **Apa dampaknya saat ini?** Operator akan kebingungan melihat angka detik melompat-lompat 2 atau 3 detik sekaligus setiap kali halaman me-*refresh* data.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Di dalam *frontend* React, *programmer* menggunakan fungsi `setInterval` (`tick`) untuk menambah detik secara visual. Namun, `tick` ini tidak pernah di-reset kembali ke 0 setiap kali data baru dari *backend* masuk. Akibatnya, angka detik asli dari server malah dijumlahkan dengan *tick* lokal yang terus membesar.
* **Kode Bermasalah:**
  ```ts
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000); // <-- Terus bertambah
    return () => clearInterval(id);
  }, []);
  // ...
  return r.usage_secs + tick; // <-- Menambahkan data server dengan tick yang tak pernah reset
  ```

---

#### 🟠 BUG-09: Auto-Reset Action Swab `N` Tidak Tersimpan ke Database
* **File Terdampak:** [`web/src/pages/IBCUsage.tsx` baris 396–399](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx#L396-L399) & [`api/internal/http/ibc_handlers.go` baris 1118](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L1118)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Status *Swab* tangki terlihat sudah berubah otomatis menjadi "N" (Not Swabbed) saat diisi bahan baru, tapi keesokan harinya atau saat di-refresh, ia kembali menjadi "Y".
* **Kenapa ini penting?** URS Halaman 18 mewajibkan sistem mereset status *Swab* jika tangki dipakai untuk produk baru, agar QA/QC bisa melakukan tes *Swab* ulang secara akurat.
* **Apa dampaknya saat ini?** Karena perubahannya tidak tersimpan, riwayat tes *Swab* menjadi rancu dan menyesatkan QA. Tangki seolah-olah sudah di-swab, padahal itu riwayat *batch* sebelumnya.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Reset nilai `Swab` ke `"N"` hanya dilakukan secara visual (memanipulasi memori *rendering* tampilan HTML/React saja). _Frontend_ maupun _backend_ sama sekali tidak mengirim perintah SQL untuk memperbarui tabel `ibc_action_state` di _database_ secara permanen.

---

#### 🟡 BUG-10: Tangki Discharged Non-Campaign Diberi Label "Ready to Use"
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 1087](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L1087)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Tangki bekas produk biasa (non-campaign) yang isinya sudah habis, keliru dilabeli siap pakai (`Ready to Use`) berwarna hijau.
* **Kenapa ini penting?** URS Halaman 16 & 20 menetapkan aturan mutlak: hanya produk _Campaign_ yang boleh diisi ulang tanpa dicuci. Produk biasa wajib dicuci ulang setelah selesai digunakan.
* **Apa dampaknya saat ini?** Operator bisa saja langsung memasukkan material baru ke tangki kotor bekas produk non-campaign karena percaya pada label hijau "Ready to Use" dari sistem, memicu risiko kontaminasi silang (kritis CPOB).

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Fungsi `deriveNotification` langsung memukul rata memberi `return "Ready to Use"` pada semua tangki kosong yang berstatus `Discharged`, tanpa membuat percabangan validasi (`if isCampaign(itemCode)`) terlebih dahulu.

---

#### 🔴 BUG-16: Inversi Prioritas Urutan Tampilan & Kegagalan Penomoran Rank
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 156–170](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go#L156-L170) & [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Tangki yang seharusnya paling disarankan untuk dipakai (Tangki _Discharged_ / Ready to Use) malah tenggelam di halaman kedua, sementara tangki kosong gudang mendominasi halaman pertama. Nomor peringkat (Rank) juga hilang jadi tanda strip semua.
* **Kenapa ini penting?** URS Hal. 7 & 16 merancang IBC Usage sebagai "pemberi rekomendasi" bagi operator. Tangki siap pakai harus muncul di urutan 1, 2, 3 di halaman pertama agar operator memprioritaskannya, baru setelah itu mengambil dari gudang kosong.
* **Apa dampaknya saat ini?** Karena urutannya terbalik, operator mengabaikan tangki _Ready to Use_ dan mengambil tangki bersih baru dari gudang. Akibatnya, tangki siap pakai telanjur kedaluwarsa dan produktivitas pencucian menjadi tidak efisien.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Kode SQL pada _backend_ membuat pengelompokan secara paksa (_hardcoded_). Tangki _Discharged_ yang diurutkan di Peringkat 1 hanyalah yang berisi produk `PEBJ3` dan `PBSJ1`. Produk _campaign_ lainnya (`PEBJ4`, `PEGM1`) tidak dikenali dan langsung dilempar (di-_fallback_) ke kelompok buangan (`grp = 99`), membuat nilainya kehilangan fungsi `ROW_NUMBER()` dan menempati halaman terbawah.
* **Kode Bermasalah:**
  ```sql
  /* ranking groups */
  CASE
    WHEN status = 'discharged'
         AND first_fill_at IS NOT NULL
         AND UPPER(item_code) IN ('PEBJ3','PBSJ1') THEN 1 -- <-- Kurang lengkap!
    WHEN status = 'empty' THEN 2
    ELSE 99 -- <-- Dibuang ke bawah tanpa Rank
  END AS grp
  ```

---

#### 🟠 BUG-17: Kolom Usage Time Selalu Strip (`-`) & Inkonsistensi Filter Campaign
* **File Terdampak:** [`api/internal/http/ibc_handlers.go` baris 136, 1120](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go) & [`web/src/pages/IBCUsage.tsx` baris 93, 786](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Waktu pemakaian (_Usage Time_) untuk produk _campaign_ tertentu (seperti `PEGM1` dan `PEBJ4`) tidak pernah muncul, hanya berupa tanda strip (`-`).
* **Kenapa ini penting?** Operator harus memantau waktu 5 hari secara ketat. Jika waktunya tidak muncul, operator tidak tahu kapan tangki itu akan kedaluwarsa pemakaiannya.
* **Apa dampaknya saat ini?** Ada kontradiksi lucu di sistem: tangki `PEBJ4` mendapat label hijau "Ready to Use" (artinya sistem tahu itu _campaign_), tapi waktu Usage Time-nya disembunyikan.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Terjadi inkonsistensi referensi (_Single Source of Truth_) daftar produk _campaign_. Kode di fungsi notifikasi sudah cukup pintar, tetapi kode SQL pembangun `Usage Time` dan kode Regex (pencocokan kata) di _frontend_ _React_ masih membatasi diri hanya pada 4 produk lama: `/^(PEBJ3|PBSJ1|XEBJ3|XBSJ1)$/i`. Akibatnya _frontend_ menolak memunculkan angka waktu untuk produk di luar Regex tersebut.

---

### D. Modul User & Role Based Access Control (RBAC)

#### 🟠 BUG-11: Pengguna Non-Admin Terblokir Mengakses Menu User (`403 Forbidden`)
* **File Terdampak:** [`api/internal/http/router.go` baris 60–61](file:///d:/KCH/IBC/IBC_Center/api/internal/http/router.go#L60-L61)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Pegawai biasa atau operator tidak bisa membuka halaman daftar pengguna (Menu User). Mereka langsung ditendang dan mendapat pesan error `403 Forbidden` (Dilarang Masuk).
* **Kenapa ini penting?** Dokumen panduan resmi (Addendum URS Halaman 14) secara spesifik meminta agar **semua** tipe pengguna diizinkan masuk ke halaman User sekadar untuk melihat (View) nama-nama rekan kerjanya, walau tidak bisa mengedit.
* **Apa dampaknya saat ini?** Operator Moduwash kebingungan karena mereka tidak bisa melihat daftar pengguna sama sekali, sehingga mereka merasa aplikasi ini rusak (error).

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Di dalam sistem *Routing* (pengatur jalur jalan) API di *backend*, _programmer_ terlalu kaku memasang "gembok" fungsi bernama `requireAdmin` (Syarat: Wajib Admin) pada rute API `/users`. Hal ini melanggar tabel perizinan matriks akses (RBAC).

---

#### 🟡 BUG-12: Pemetaan Role Mengabaikan "Operator Moduwash & CR"
* **File Terdampak:** [`api/internal/repo/user_repo.go` baris 21–38](file:///d:/KCH/IBC/IBC_Center/api/internal/repo/user_repo.go#L21-L38)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Jika seorang pekerja mendaftar dengan menyebutkan posisinya sebagai "Moduwash" atau "CR (Control Room)", aplikasi meremehkan statusnya dan menurunkannya menjadi pengguna level terendah ("All Users").
* **Kenapa ini penting?** Posisi "Operator Moduwash & CR" adalah jabatan resmi yang tertulis di Addendum URS Halaman 14, dan posisi ini berhak melakukan beberapa aksi penting seperti mereset *Swab* tangki.
* **Apa dampaknya saat ini?** Operator pencuci tangki kehilangan tombol sakti mereka untuk mengubah status, karena sistem gagal mengenali area kerja mereka dan menganggap mereka hanyalah pengunjung biasa.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Fungsi `mapRoleFromArea` di _backend_ hanya diprogram mencari kata kunci `"compounding"`, `"weighing"`, `"packing"`, dan `"filling"`. Karena ia tidak diajari untuk mengenali string `"moduwash"` atau `"cr"`, sistem menggunakan fungsi *fallback* (_default_) yang memberikan profil jabatan `all_users`.

---

### E. Modul Audit Trail & Kepatuhan ALCOA

#### 🟠 BUG-13: Ekspor CSV Hanya Mengunduh Data di DOM Layar Terbuka
* **File Terdampak:** [`web/src/pages/Audit.tsx` baris 217–220](file:///d:/KCH/IBC/IBC_Center/web/src/pages/Audit.tsx#L217-L220)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Ketika auditor menekan tombol "Download CSV" untuk mengambil riwayat aktivitas 1 bulan, *file* Excel (*.csv*) yang terunduh isinya kosong atau hanya berisi 20 baris saja (sebatas yang terlihat di layar saat itu).
* **Kenapa ini penting?** Dalam aturan CPOB (Cara Pembuatan Obat yang Baik), *Audit Trail* adalah "kotak hitam" pesawat. Jika ada masalah pada obat, seluruh riwayat data harus utuh 100% (*Complete & Traceable*).
* **Apa dampaknya saat ini?** Laporan tidak valid. Sistem gagal menyediakan data historis penuh kepada regulator/QA. 

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Tombol Ekspor CSV tidak pernah mengirim _request_ (permintaan data) ke _backend server_. _Frontend_ hanya menyalin (_scraping_) memori sementara (_DOM/Pages_) yang sudah dibuka oleh _user_ menggunakan fungsi `pages.flat()`. Fitur _backend streaming_ data (yang sesungguhnya) tidak pernah dibuat.

---

#### 🟡 BUG-14: Filter `Date To` Memotong Data Jam 00:00:00
* **File Terdampak:** [`api/internal/http/audit_handlers.go` baris 137 & 287](file:///d:/KCH/IBC/IBC_Center/api/internal/http/audit_handlers.go#L137)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Jika Anda menyaring pencarian riwayat dari tanggal 1 hingga tanggal 10, semua aktivitas yang terjadi pada tanggal 10 tersebut anehnya akan hilang dan tidak muncul.
* **Kenapa ini penting?** Pencarian hari harus bersifat inklusif (termasuk hari akhirnya hingga pukul 23:59 malam).
* **Apa dampaknya saat ini?** Fitur pencarian tidak akurat dan operator terpaksa menambahkan filter tanggal 1 hari lebih maju agar tanggal tujuannya mau muncul.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** Parameter batas kalender `Date To` (_Date End_) diparsing oleh Go menggunakan konversi _default_ ke format awal waktu, yakni pukul `00:00:00 UTC`. Akibatnya pencarian berakhir tepat di detik pertama pada tanggal 10. Sistem tidak secara otomatis menyetel ujung jam kalender menjadi `23:59:59.999`.

---

#### 🟡 BUG-15: Ketiadaan Pencatatan Audit Trail untuk Aksi `LOGOUT` dan Modul `CLEANING`
* **File Terdampak:** [`api/internal/http/auth_handlers.go` baris 152](file:///d:/KCH/IBC/IBC_Center/api/internal/http/auth_handlers.go#L152) & [`ibc_handlers.go`](file:///d:/KCH/IBC/IBC_Center/api/internal/http/ibc_handlers.go)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Ketika seseorang *Login* (masuk aplikasi), sistem mencatatnya. Tapi saat orang itu *Logout* (keluar), sistem tutup mata dan tidak mencatat apa-apa. Begitu pula, pergerakan tangki di menu Cleaning tidak ada catatan riwayatnya (diam-diam).
* **Kenapa ini penting?** Kepatuhan keamanan digital (ALCOA+) mengharuskan setiap klik masuk dan keluar serta perubahan apa pun di sistem terdokumentasi (siapa yang klik, jam berapa).
* **Apa dampaknya saat ini?** Ada celah _blind spot_ (kebutaan data) di buku harian sistem kita.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:** _Programmer_ sebelumnya lupa menempelkan pemanggilan fungsi penyelamatan log (`logAudit`) pada _handler_ *Endpoint* `Logout` serta di rute-rute _Update_ milik layanan *Cleaning*.

---

#### 🟠 BUG-18: Cacat Kontras Tampilan Input Filter & Date Picker pada Audit Trail (Font Putih di Latar Belakang Putih)
* **File Terdampak:** [`web/src/pages/audit.css` baris 43–53](file:///d:/Production/ibc/web/src/pages/audit.css#L43-L53) & [`web/src/pages/Audit.tsx` baris 262–308](file:///d:/Production/ibc/web/src/pages/Audit.tsx#L262-L308)

**1. Penjelasan Mudah Dipahami (Sudut Pandang Operasional)**
* **Apa masalahnya?** Pada halaman Audit Trail, ketika pengguna mengetikkan kata kunci di kolom pencarian teks (seperti filter `Actor` dan `Search (q)`) atau hendak memilih tanggal di `Date From` dan `Date To`, huruf dan angka yang diketik tidak muncul/tidak terbaca sama sekali (seolah-olah kolom input tidak merespons atau macet). Teks hanya tampak samar jika diblok/diseleksi menggunakan kursor mouse.
* **Kenapa ini penting?** Auditor, Supervisor, dan IT Administrator memerlukan kemudahan memfilter rekaman audit berdasarkan username pengguna atau rentang waktu spesifik. Jika apa yang diketik tidak tampak, operator tidak dapat memverifikasi kriteria filter yang mereka masukkan.
* **Apa dampaknya saat ini?** Menimbulkan kebingungan operasional (*usability defect*). Pengguna merasa formulir pencarian audit rusak atau tidak berfungsi. Pada input tanggal, ketiadaan format placeholder (`dd/mm/yyyy`) dan hilangnya ikon kalender membuat pemilihan rentang tanggal sangat sulit dilakukan.

**2. Penjelasan Teknis (Sudut Pandang Developer/Code)**
* **Akar Masalah Teknis:**
  1. Pada stylesheet `audit.css`, blok styling `.audit-field input` dan `.audit-field select` menyetel latar belakang putih (`background: #fff;`), namun **tidak mendefinisikan properti warna teks (`color`)**.
  2. Karena pewarisan CSS (*CSS cascade*), elemen-elemen input ini mewarisi warna font dari selector `:root` di `index.css`, yaitu `color: rgba(255, 255, 255, 0.87)` serta `color-scheme: light dark`.
  3. Saat aplikasi dijalankan pada browser dengan preferensi sistem gelap (*Dark Mode*), browser menerapkan warna teks putih pada input yang memiliki latar belakang putih. Akibatnya terjadi fenomena teks tak kasat mata (*white text on white background*).
  4. Untuk elemen `<input type="date">`, browser berbasis Chromium/WebKit merender sub-elemen tanggal (`dd`, `mm`, `yyyy`), pemisah strip/garis miring, dan glyph ikon kalender (`::-webkit-calendar-picker-indicator`) dengan warna putih karena `color-scheme: light dark` mengadopsi palet gelap. Seluruh komponen penanggalan menjadi transparan/putih di atas latar putih.
* **Kode Bermasalah Saat Ini:**
  ```css
  /* web/src/pages/audit.css — Baris 43-53 */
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
    /* ❌ CACAT: Tidak ada color: #111827 dan tidak ada color-scheme: light */
  }
  ```

---

## 4. Bukti Data Riil (Komparasi Batch Reporter vs IBC Center)

Berdasarkan komparasi data langsung per **07 September 2026**:

| IBC Tank | Item Code | Data Sumber Batch Reporter (Real-Time) | Berat (kg) | Status Batch Reporter | Status IBC Center | Clean Hold Time di IBC Center | Anomali / Cacat Terkonfirmasi |
|:---|:---|:---|:---:|:---:|:---:|:---:|:---|
| **`K1C1`** | PEBJ4 | Blended: `2026-09-03 14:01` (4 hari lalu) | 1502.92 | Clean / Discharging | Clean / Discharging | **`4D:01H:08M`** | Sedang discharging muatan penuh, tetap dihitung Clean Hold & diberi notifikasi `Wash`. |
| **`K1C2`** | PEBJ4 | **Blended: `2026-09-07 09:58` (Hari ini jam 09:58!)** | 1505.18 | Clean / **Batch** | Clean / **Batched** | **`91D:01H:14M`** | **KRITIKAL**: Baru selesai blending 15 menit lalu, tapi Clean Hold tertulis 91 hari! |
| **`K1C3`** | PEBJ4 | **Blended: `2026-09-07 09:07` (Hari ini jam 09:07!)** | 1500.96 | Clean / **Batch** | Clean / **Batched** | **`158D:19H:09M`** | **KRITIKAL**: Baru selesai blending 1 jam lalu, Clean Hold tertulis 158 hari! |
| **`K1C4`** | XEMA3 | Blended: `2026-09-01 05:46` (6 hari lalu) | 11.79 | **Dirty** / Tipping Minor | **Dirty** / Tip_minor | **`175D:01H:41M`** | **KRITIKAL**: Di Batch Reporter jelas **Dirty**, tapi Clean Hold berjalan 175 hari! |
| **`K1C5`** | PEBK1 | **Blended: `2026-09-07 01:33` (Hari ini dini hari!)** | 1153.03 | Clean / **Batch** | Clean / **Batched** | **`237D:12H:57M`** | **KRITIKAL**: Blending dini hari tadi, Clean Hold tertulis 237 hari (~8 bulan)! |
| **`K1C6`** | PEBJ4 | Blended: `2026-09-03 11:06` (4 hari lalu) | 1503.12 | **Dirty** / Discharging | **Dirty** / Discharging | **`4D:01H:08M`** | Status **Dirty**, tetapi waktu Clean Hold tetap berjalan. |
| **`K1C7`** | 2AC006000J | Tipping, Weight 506.35 kg | 506.35 | Clean / Tipping | Clean / Tip_main | **`0D:03H:08M`** | *Bukti reset bekerja: Baru ter-reset 3 jam lalu saat status Clean.* |
| **`K1C8`** | PEBJ4 | Blended: `2026-09-03 16:27` (4 hari lalu) | 1501.66 | Clean / Discharging | Clean / Discharging | **`3D:21H:00M`** | Ter-reset 3 hari lalu mengikuti waktu proses. |
| **`K1C10`**| PEBJ4 | Blended: `2026-09-04 02:01` (3 hari lalu) | 1503.84 | Clean / **Batch** | Clean / **Batched** | **`96D:00H:20M`** | Batch dibuat 3 hari lalu, Clean Hold tertulis 96 hari. |

### Bukti Verifikasi Operasional Lapangan Terbaru (10 September 2026):

| IBC Tank | Item Code | Berat (kg) | Cleaned | Status | Clean Hold Time | Notifikasi | Analisis Kepatuhan & Status Anomali |
|:---|:---|:---:|:---:|:---:|:---:|:---:|:---|
| **`K1C1P01TK001`** | `-` | `0.00` | Clean | Empty | `0D:00H:01M:58S` | `Wait` | ✅ **VALID**: Tangki bersih baru selesai dicuci dan standby di area penyimpanan. |
| **`K1C2P01TK001`** | `PEBJ4` | `1504.15` | Clean | Batched | `-` | `Wait` | ✅ **VALID**: Tangki bermuatan material campaign, Clean Hold tidak aktif. |
| **`K1C4P01TK001`** | `-` | `0.00` | Clean | Empty | `7D:02H:01M:31S` | `Wait` | ✅ **VALID (Patuh URS Hal. 26)**: Tangki bersih menganggur di penyimpanan selama 7 hari. Karena $< 14\text{ hari}$, badge hijau dan notifikasi `Wait`. |
| **`K1C8P01TK001`** | `XEBJ4` | `0.00` | Clean | Tip_minor | **`1D:02H:58M:08S`** | **`Wash`** | 🔴 **ANOMALI KRITIKAL**: Material minor telah habis dituangkan di stasiun Tipping minor. Notifikasi menyala merah `Wash`, namun timer Clean Hold Time malah aktif berjalan karena query hanya mengecek bobot $\le 0.05$ tanpa memeriksa `status = 'empty'`. |
| **`K1C9P01TK001`** | `PEGM1` | `0.00` | Clean | Discharged | **`7D:04H:55M:29S`** | **`Wash`** | 🔴 **ANOMALI KRITIKAL (13:10)**: Sebelumnya jam 10:16 berbobot 1.251 kg (`Discharging`, Clean Hold `-`). Setelah muatan habis ($0.00$ kg), status menjadi `Discharged` dan notifikasi `Wash`, namun Clean Hold mendadak muncul `7 Hari` akibat timestamp lama membeku di database. |

### Bukti Verifikasi Operasional Lapangan: IBC Usage (11 September 2026):

| IBC Tank | Item Code | Berat (kg) | Cleaned | Status | Notification | Usage Time | Rank | Analisis Kepatuhan & Status Anomali |
|:---|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---|
| **`K1C29` s/d `K1C60` (8 tangki)** | `-` | `0.00` | Clean | **Empty** | `Available to Use` | `-` | `-` | 🔴 **ANOMALI PRIORITAS (URS Hal. 7 & 16)**: 8 tangki kosong gudang menduduki Halaman 1 baris teratas (1–8), menggeser tangki siap pakai. |
| **`K1C23P01TK001`** | `PEBJ4` | `0.00` | Clean | **Discharged** | `Ready to Use` | **`-`** | **`-`** | 🔴 **ANOMALI RANK & USAGE (URS Hal. 7 & 13)**: Padahal `first_fill_at` terisi `2026-09-11 06:06:28`, tapi Rank dan Usage Time `-`. |
| **`K1C24P01TK001`** | `PEGA2` | `0.00` | Clean | **Discharged** | `Not OK` | `-` | `-` | ✅ **VALID (Perbaikan BUG-10)**: Non-campaign selesai discharge wajib dicuci ulang (merah Not OK). |
| **`K1C26P01TK001`** | `PEGM1` | `0.00` | Clean | **Discharged** | `Ready to Use` | **`-`** | **`-`** | 🔴 **ANOMALI RANK & HALAMAN**: Terlempar ke Halaman 2, Rank `-`, Usage Time `-` (padahal ada `first_fill_at`). |
| **`K1C3P01TK001`** | `PEBJ4` | `0.00` | Clean | **Discharged** | `Ready to Use` | **`-`** | **`-`** | 🔴 **ANOMALI RANK & HALAMAN**: Terlempar ke Halaman 2, Rank `-`, Usage Time `-` (padahal ada `first_fill_at`). |
| **`K1C45P01TK001`** | `PEGM1` | `0.00` | Clean | **Discharged** | `Ready to Use` | **`-`** | **`-`** | 🔴 **ANOMALI RANK & HALAMAN**: Terlempar ke Halaman 2, Rank `-`, Usage Time `-` (padahal ada `first_fill_at`). |

---

## 5. Analisis Dampak Operasional & Kepatuhan Regulasi (GxP / CSV)

1. **Kejenuhan Alarm Lapangan (*Alarm Fatigue*):**
   Karena tombol merah `Wash` menyala pada 90% tangki yang sedang digunakan, operator mengabaikan peringatan sistem dan kembali mengandalkan pengecekan manual di HMI, menggagalkan tujuan awal pengembangan sistem IBC Center (URS Hal. 3).
2. **Kepatuhan ALCOA+ & Validasi Sistem Komputerisasi (CSV):**
   * **Accuracy & Contemporaneous:** Menampilkan data tangki aktif dengan status Clean Hold 237 hari atau tangki kotor dengan Clean Hold 175 hari merupakan temuan ketidaksesuaian kritis (*critical deviation*) dalam audit CPOB 2024 Aneks 7.
   * **Complete Data:** Ekspor CSV Audit Trail yang terpotong hanya 20 baris melanggar prinsip *Complete & Traceable Data*.

---

## 6. Rencana Aksi Perbaikan Teknis (Technical Remediation Plan)

### Tahap 1: Perbaikan Modul Cleaning IBC & Clean Hold Time
1. **Perbaiki Logika Notifikasi & Regex Produk Campaign di `CleaningIBC.tsx`:**
   ```ts
   // REVISI: Regex Produk Campaign (Ruah & Minor)
   const isMinorNonExcept = (code?: string | null): boolean =>
     !!code && /^X/i.test(code) && !/^(XEBJ3|XEBJ4|XBSJ1|XEGM1)$/i.test(code);

   const isBulkNonCampaign = (code?: string | null): boolean =>
     !!code && /^P/i.test(code) && !/^(PEBJ3|PEBJ4|PBSJ1|PEGM1)$/i.test(code);

   // Sesuai URS Hal. 27:
   function needsWash(r: Row): boolean {
     const w = Number(r.weight_kg ?? 0);
     const cleanedDirty = r.cleaned?.toLowerCase() === "dirty";

     // Jika tangki masih ada isi (> 0.05 kg) dan sedang proses -> WAIT (kuning)
     if (w > 0.05) return false;

     // Jika tangki sudah kosong (w <= 0.05), butuh dicuci jika Dirty atau produk non-campaign
     if (cleanedDirty) return true;
     if (isMinorNonExcept(r.item_code) || isBulkNonCampaign(r.item_code)) return true;

     return false;
   }
   ```
2. **Perbaiki Query Backend Clean Hold Time di `ibc_handlers.go`:**
   ```sql
   -- REVISI: Clean Hold Time hanya berlaku jika Clean, Empty di penyimpanan, item kosong, dan berat <= 0.05
   CASE
     WHEN LOWER(u.cleaned::text) = 'clean'
          AND LOWER(u.status) = 'empty'
          AND (u.item_code IS NULL OR TRIM(u.item_code) = '')
          AND COALESCE(u.weight_kg, 0) <= 0.05
          AND s.cleaned_at_derived IS NOT NULL
     THEN GREATEST(0, EXTRACT(EPOCH FROM (now() - s.cleaned_at_derived))::bigint)
     ELSE NULL
   END AS clean_hold_secs,
   ```
3. **Display Guard di Frontend (`CleaningIBC.tsx`):**
   Tambahkan validasi `status === 'empty'` dan `!item_code` pada variabel `chSecs` dan komponen `CleanHoldBadge` agar tangki proses kosong (`Tip_minor`, `Tip_main`, `Discharging`, `Batched`) otomatis menampilkan tanda strip `-`.
4. **Reset State saat Tangki Dirty atau Terlibat Siklus Produksi:**
   Pada fungsi `syncCleanState`, ubah `cleaned_at_derived` menjadi `NULL` secara persisten jika tangki berstatus `dirty`, atau terdeteksi muatan ($w > 0.05$ kg), atau berstatus siklus proses (`batched`, `discharging`, `discharged`, `tip_main`, `tip_minor`). Hal ini mencegah timestamp lama membeku di database yang menyebabkan tangki selesai discharging (seperti `K1C9P01TK001`) mendadak memunculkan durasi 7 hari saat bobotnya menjadi $0.00$ kg.

5. **Migrasi `syncCleanState` ke Background Worker (BUG-19):**
   Pindahkan seluruh logika eksekusi query SQL `syncCleanState` dari `ibc_handlers.go` (Web API) ke dalam `ibc-center-fetch/main.go` (Background Worker). Eksekusi `syncCleanState` langsung setelah worker berhasil melakukan `upsert` data `ibc_usage_current`. Ini memastikan stempel waktu (timestamp) tercatat secara realtime 24/7 tanpa perlu menunggu user membuka aplikasi web.

---

### Tahap 2: Perbaikan Modul Dashboard
1. Ubah URL fetch di `Dashboard.tsx` dari string statis `"http://10.127.6.16:8000/api/v1/ibc/dashboard"` menjadi dinamis menggunakan `api.get("/ibc/dashboard")`.

---

### Tahap 3: Perbaikan Modul IBC Usage
1. Ganti akumulasi ticker `r.usage_secs + tick` di `IBCUsage.tsx` dengan menghitung selisih waktu dari timestamp pemuatan (`Date.now() - fetchedAt`).
2. Buat endpoint backend untuk mengeksekusi update SQL `UPDATE ibc_action_state SET swab_flag = 'N' WHERE ibc_no = $1` secara persisten saat terdeteksi pengisian bahan baru ($w > 0$).
3. **Perbaiki Formula Sorting Prioritas & Penomoran Rank di Backend SQL (`ibc_handlers.go`):**
   * Masukkan seluruh produk campaign (`PEBJ3`, `PEBJ4`, `PBSJ1`, `PEGM1`) ke dalam kriteria `grp = 1` pada tangki `discharged`.
   * Urutkan `grp = 1` (Discharged Ready to Use) di urutan paling atas dengan nomor ranking otomatis `ROW_NUMBER() OVER (ORDER BY exp_calculated ASC NULLS LAST) AS rank_no`.
   * Tetapkan tangki `empty` bersih sebagai `grp = 2` (Available to Use) dengan `rank_no = NULL` (tampil strip `-`).
   * Tetapkan tangki `discharged` non-campaign (Not OK) sebagai `grp = 3` di paling bawah tabel antrean cuci.
4. **Sinkronisasi Filter Campaign untuk Usage Time:**
   * Perluas klausa `UPPER(item_code) IN ('PEBJ3','PEBJ4','PBSJ1','PEGM1')` pada kalkulasi `usage_secs`, `exp_calculated`, dan `within_5_days`.
   * Perbarui helper `isCampaign` di `IBCUsage.tsx` agar konsisten menyertakan `PEBJ4`, `PEGM1`, `XEBJ4`, dan `XEGM1`.

---

### Tahap 4: Perbaikan Modul User & Audit Trail
1. Buka akses `GET /admin/users` agar dapat diakses oleh role `operator` dan `all_users` (hanya disable tombol Add User & toggle status untuk non-admin).
2. Perluas pemetaan role di `user_repo.go` agar mengenali area `"moduwash"` dan `"cr"` sebagai role `operator`.
3. Buat endpoint khusus ekspor CSV Audit Trail di backend (`/admin/audit-trail/export`) yang melakukan streaming seluruh baris hasil filter tanggal tanpa batasan paginasi DOM.
4. Perbaiki fungsi `parseAuditTime` agar parameter `date_to` berakhir pada pukul `23:59:59.999`.
5. Perbaiki styling filter Audit Trail pada `audit.css` dengan menetapkan `color: #111827;`, memaksakan `color-scheme: light;`, mengatur kontras `::placeholder`, warna dropdown `select option`, indikator interaktif ikon kalender datepicker, dan visual fokus border.

---

## 7. Target Hasil Setelah Perbaikan (Before vs After)

| Fitur / Parameter | Kondisi Saat Ini (Bermasalah) | Kondisi Setelah Perbaikan | Status Kepatuhan URS |
|:---|:---|:---|:---:|
| **Clean Hold Tangki Produksi** | Menghitung maju `91D`, `158D`, `237D` | Tampil tanda strip netral (`-`) / In-Use | ✅ Patuh URS Hal. 20 |
| **Clean Hold Tangki Selesai Proses Kosong (`K1C9`, `K1C8`)** | Menghitung maju `7D:04H...` / `1D:02H...` (kontradiksi notif `Wash`) | Tampil tanda strip netral (`-`) karena bukan di area penyimpanan | ✅ Patuh URS Hal. 20 & 26 |
| **Clean Hold Tangki Kotor** | Menghitung waktu hingga `175D` | Tampil tanda strip netral (`-`) / Dirty | ✅ Patuh URS Hal. 20 |
| **Notifikasi Tangki 1,5 Ton** | Tombol merah **`Wash`** (Salah) | Tombol kuning **`Wait`** (Tepat) | ✅ Patuh URS Hal. 27 |
| **Notifikasi Tangki Kosong Non-Campaign** | Tombol kuning **`Wait`** (Salah) | Tombol merah **`Wash`** (Tepat) | ✅ Patuh URS Hal. 27 |
| **Prioritas Urutan IBC Usage** | Tangki Empty di atas, Discharged di Halaman 2 | Tangki Discharged (Ready to Use) di Halaman 1 teratas, diikuti Empty | ✅ Patuh URS Hal. 7 & 16 |
| **Kolom Rank IBC Usage** | Semua tangki tampil strip `-` | Tangki Discharged campaign bernomor `1, 2, 3...` sesuai Expired Date | ✅ Patuh URS Hal. 7 |
| **Usage Time IBC Usage** | Strip `-` untuk PEBJ4 dan PEGM1 | Format `DD:HH:MM:SS` (hijau jika $\le 5$ hari) dari `first_fill_at` | ✅ Patuh URS Hal. 13 |
| **Angka Kartu Dashboard** | Kartu Wash membengkak puluhan | Menampilkan jumlah tangki riil yang perlu dicuci | ✅ Patuh Addendum Hal. 8 |
| **Akses Menu User** | Non-admin diblokir `403 Forbidden` | Non-admin dapat melihat daftar user | ✅ Patuh Addendum Hal. 14 |
| **Ekspor CSV Audit Trail** | Terpotong hanya 20 baris | Mengunduh 100% data riwayat sesuai filter | ✅ Patuh ALCOA (Complete) |
| **Tampilan Filter Audit Trail** | Huruf & tanggal tidak tampak (putih di atas putih) | Teks hitam tajam (#111827), format tanggal & ikon kalender terlihat jelas | ✅ Patuh Standar UI & Addendum Hal. 12 |
| **Clean Hold Tangki Jeda Campaign (BUG-20)** | Ter-reset stempel waktu baru saat kosong di sela batch | Mempertahankan stempel waktu asli (tidak ter-reset murni) | ✅ Patuh URS Hal. 24 |
| **Riwayat Produk Sebelumnya (BUG-21)** | Hilang seketika saat tangki kosong (`NULL`) sehingga notif keliru `Wait` | Tersimpan di `prev_item_code`, notif menyala `Wash`, Clean Hold diblokir | ✅ Patuh URS Hal. 10, 20 & 27 |
