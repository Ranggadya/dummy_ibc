# 📦 DOKUMEN SPESIFIKASI, ARSITEKTUR, WORKFLOW & TEKNOLOGI PRODUK: IBC CENTER

> **PT. Bintang Toedjoe (A Kalbe Company)**  
> **Departemen:** Manufacturing Development (MD) / Operational Technology (OT) & Production  
> **Dokumen Acuan:**
> 1. *User Requirement Specification (URS) IBC Center* — No: `URS3-25-SFT-PR-002` (22 Mei 2025)
> 2. *Addendum User Requirement Specification (URS) IBC Center* — No: `URS3-25-SFT-PR-002 Add-1` (28 Januari 2026)
> 3. *Technical Implementation Guide & Asset Allocation Engine* (2026)

---

## DAFTAR ISI
1. [Ringkasan Eksekutif (Executive Summary)](#1-ringkasan-eksekutif-executive-summary)
2. [Latar Belakang & Identifikasi Masalah](#2-latar-belakang--identifikasi-masalah)
3. [Landasan Standar & Kepatuhan Regulasi (GxP / CSV)](#3-landasan-standar--kepatuhan-regulasi-gxp--csv)
4. [Tujuan dan Manfaat Sistem](#4-tujuan-dan-manfaat-sistem)
5. [Ruang Lingkup Sistem](#5-ruang-lingkup-sistem)
6. [Workflow Operasional & Alur Data Proyek](#6-workflow-operasional--alur-data-proyek)
   - [6.1 Workflow Siklus Hidup Fisik Tangki (IBC Lifecycle)](#61-workflow-siklus-hidup-fisik-tangki-ibc-lifecycle)
   - [6.2 Workflow Operasional Lintas Divisi (Cross-Functional Operations)](#62-workflow-operasional-lintas-divisi-cross-functional-operations)
   - [6.3 Workflow Aliran Data Telemetri & Real-Time Sync Pipeline](#63-workflow-aliran-data-telemetri--real-time-sync-pipeline)
   - [6.4 Workflow Alokasi Penugasan Tangki oleh Supervisor & Sinergi Operator](#64-workflow-alokasi-penugasan-tangki-oleh-supervisor--sinergi-operator)
7. [Fungsi & Fitur Utama Modul Aplikasi](#7-fungsi--fitur-utama-modul-aplikasi)
   - [7.1 Modul Dashboard IBC Center](#71-modul-dashboard-ibc-center)
   - [7.2 Modul Monitoring: IBC Usage](#72-modul-monitoring-ibc-usage)
   - [7.3 Modul Monitoring: Cleaning IBC](#73-modul-monitoring-cleaning-ibc)
   - [7.4 Modul CRUD Master Produk & Parameter Campaign](#74-modul-crud-master-produk--parameter-campaign)
   - [7.5 Modul Penugasan / Alokasi Tangki oleh Supervisor (Supervisor IBC Allocation Engine)](#75-modul-penugasan--alokasi-tangki-oleh-supervisor-supervisor-ibc-allocation-engine)
   - [7.6 Modul Manajemen Pengguna & Hak Akses (RBAC)](#76-modul-manajemen-pengguna--hak-akses-rbac)
   - [7.7 Modul Audit Trail & Integritas Data](#77-modul-audit-trail--integritas-data)
8. [Arsitektur Teknis Sistem](#8-arsitektur-teknis-sistem)
   - [8.1 Topologi Jaringan & Arsitektur N-Tier](#81-topologi-jaringan--arsitektur-n-tier)
   - [8.2 Arsitektur Backend API Service (Golang Fiber v2)](#82-arsitektur-backend-api-service-golang-fiber-v2)
   - [8.3 Arsitektur Worker Daemon (`ibc-center-fetch`)](#83-arsitektur-worker-daemon-ibc-center-fetch)
   - [8.4 Arsitektur Frontend Web (React + Vite)](#84-arsitektur-frontend-web-react--vite)
   - [8.5 Arsitektur Basis Data (PostgreSQL)](#85-arsitektur-basis-data-postgresql)
9. [Spesifikasi Rinci Teknologi (Comprehensive Tech Stack Matrix)](#9-spesifikasi-rinci-teknologi-comprehensive-tech-stack-matrix)
   - [9.1 Matriks Teknologi per Layer](#91-matriks-teknologi-per-layer)
   - [9.2 Rationale / Alasan Pemilihan Teknologi](#92-rationale--alasan-pemilihan-teknologi)
10. [Katalog Material, Aturan Campaign, dan Standar Pewarnaan](#10-katalog-material-aturan-campaign-dan-standar-pewarnaan)
    - [10.1 Katalog Material Dinamis & Aturan Campaign](#101-katalog-material-dinamis--aturan-campaign)
    - [10.2 Standar Pewarnaan Visual (Color Coding)](#102-standar-pewarnaan-visual-color-coding)
    - [10.3 Roadmap Masa Depan: Pelacakan Posisi Lantai Produksi (Floor Level Staging)](#103-roadmap-masa-depan-pelacakan-posisi-lantai-produksi-floor-level-staging)
11. [Prinsip Integritas Data (ALCOA+) & Kelangsungan Bisnis (BCP)](#11-prinsip-integritas-data-alcoa--kelangsungan-bisnis-bcp)
12. [Struktur Repositori & Komponen Kode Sumber](#12-struktur-repositori--komponen-kode-sumber)
13. [Glosarium & Definisi Istilah](#13-glosarium--definisi-istilah)

---

## 1. Ringkasan Eksekutif (Executive Summary)

**IBC Center** adalah sistem informasi berbasis *web* terpusat, mandiri (*standalone*), dan *real-time* yang dikembangkan untuk memantau, mengelola, serta melacak seluruh siklus penggunaan dan kebersihan wadah penyimpanan **Intermediate Bulk Container (IBC)** di fasilitas manufaktur PT. Bintang Toedjoe (Cikarang Site).

Di industri farmasi, IBC merupakan aset bergerak (*mobile assets*) vital berstandar GMP/CPOB yang digunakan secara berulang untuk menampung, memindahkan, dan mencampur material ruah (*bulk*) maupun bahan tambahan (*minor*) antar-tahapan produksi (penimbangan/weighing, pencampuran/compounding, pengisian/filling, hingga pengemasan/packing). 

Sistem IBC Center mengintegrasikan aliran telemetri data operasional dari **Batch Reporter (SCADA)** di lini produksi dan **Mesin Pencuci Otomatis Moduwash**, menyajikan *single source of truth* mengenai:
* Tangki yang siap pakai (*Ready to Use* / *Available to Use*).
* Tangki yang sedang dalam proses produksi (*In Use*).
* Tangki yang membutuhkan pencucian (*Need Wash* / *Wash Needed*).
* Tangki yang telah melampaui batas waktu penyimpanan bersih (*Clean Hold Time* > 14 hari).
* Alokasi penugasan tangki oleh Supervisor (*Supervisor IBC Allocation*).
* Riwayat pencatatan uji usap (*Swab Record*), status kesiapan fisik (*Unavailable Record*), dan rekam jejak aktivitas pengguna (*Audit Trail*).

Penerapan IBC Center mengeliminasi proses manual, memangkas *tack time*, mencegah risiko kontaminasi silang (*cross-contamination*), serta memastikan kepatuhan penuh terhadap standar regulasi farmasi terkini.

---

## 2. Latar Belakang & Identifikasi Masalah

### 2.1 Konteks Operasional Manufaktur Farmasi
Proses produksi obat memerlukan perputaran tangki IBC dalam frekuensi tinggi. Setiap tangki memiliki identitas unik (misal: `K1C8P01TK001`, `K1C8P01TK012`) dan dapat diisi berbagai jenis formula produk ruah (kode awalan `P`) dan bahan minor (kode awalan `X`). Pabrik terdiri dari 4 lantai produksi bertingkat, di mana Lantai 3 merupakan area penuangan (*tipping*) material ruah ke dalam tangki pencampuran.

### 2.2 Permasalahan yang Dihadapi Sebelum Sistem Dibangun
Sebelum adanya IBC Center, pelacakan ketersediaan dan status kebersihan IBC menghadapi kendala operasional yang signifikan:
1. **Penyebaran Informasi yang Terfragmentasi:** Operator di lantai produksi harus berpindah-pindah memeriksa layar *Human-Machine Interface* (HMI) di masing-masing stasiun kerja (timbang, blending, filling) atau membuka laporan proses (*batch report*) sebelumnya secara manual.
2. **Peningkatan Tack Time & Waktu Tunggu (Downtime):** Waktu kerja operator terbuang hanya untuk mencari fisik tangki IBC yang siap digunakan atau mencari tahu apakah suatu tangki di gudang bersih atau kotor.
3. **Risiko Tinggi Kesalahan Manusia (*Human Error*):** Pengambilan keputusan berbasis ingatan atau catatan kertas rentan menyebabkan kesalahan pengambilan tangki, berpotensi memicu **kontaminasi silang (cross-contamination)** antar-produk non-kompatibel.
4. **Kesulitan Pemantauan Batas Waktu Kritis:** 
   - **Masa Kedaluwarsa Penggunaan Tangki (*Usage Time*):** Tangki produk *campaign* memiliki toleransi pemakaian maksimal 5 hari (120 jam) sejak pengisian awal.
   - **Batas Waktu Simpan Bersih (*Clean Hold Time*):** Tangki yang telah dicuci memiliki batas simpan maksimal 14 hari; jika belum digunakan melebihi 14 hari, tangki dianggap kotor dan harus dicuci ulang.
5. **Ketiadaan Sistem Penugasan Mandiri:** Supervisor sebelumnya tidak memiliki media digital untuk menugaskan tangki mana yang harus diisi produk apa, sehingga operator di lapangan tidak memiliki kepastian peruntukan tangki kosong.

---

## 3. Landasan Standar & Kepatuhan Regulasi (GxP / CSV)

Pengembangan dan pengoperasian sistem IBC Center dirancang untuk memenuhi standar mutu industri farmasi dan regulasi validasi sistem terkomputerisasi:

| Standar Regulasi | Fokus & Persyaratan Kepatuhan |
| :--- | :--- |
| **CPOB 2024 Aneks 7** | Sistem Komputerisasi: Validasi siklus hidup sistem, kontrol akses, keandalan transfer data, dan mitigasi risiko operasional. |
| **CPOTB 2021 Aneks 1** | Penerapan sistem komputerisasi pada Cara Pembuatan Obat Tradisional yang Baik. |
| **WHO TRS 996 Annex 5 (2016)** | *Guidance on Good Data and Record Management Practices* (Data Integrity). |
| **WHO Technical Report Series, Appendix 5 (2016)** | *Validation of Computerized Systems*. |
| **GAMP 5 (ISPE)** | *A Risk-Based Approach to Compliant GxP Computerized Systems*. |
| **ISO 9001:2015 Klausul 7.1.3** | Pengendalian dan pemeliharaan infrastruktur operasional. |
| **KCQM 11.01 & KCQG.FM.11.01.01** | Kebijakan Internal Kalbe Corporate Quality Management untuk Validasi Sistem Komputerisasi (CSV). |
| **Prinsip ALCOA+** | Jaminan integritas data: *Attributable, Legible, Contemporaneous, Original, Accurate*. |

---

## 4. Tujuan dan Manfaat Sistem

### 4.1 Tujuan Proyek
* **Menyediakan Sistem Monitoring Terpusat:** Menampilkan status seluruh IBC secara *real-time*, akurat, dan terintegrasi langsung dengan SCADA dan Moduwash.
* **Otomasi Penentuan Status & Prioritas:** Menentukan secara otomatis kelayakan pakai (*Ready to Use*, *Available to Use*, *Need Wash*, *Clean Hold Expired*) tanpa kalkulasi manual oleh operator.
* **Menyediakan Sistem Alokasi Tangki Mandiri:** Memfasilitasi Supervisor untuk menugaskan peruntukan produk pada tangki kosong langsung di dalam aplikasi.
* **Meningkatkan Traceability:** Merekam jejak riwayat penggunaan, riwayat uji usap (*swab*), dan status kesiapan fisik per unit IBC.
* **Memenuhi Kepatuhan Audit Farmasi:** Menjamin integritas data melalui mekanisme *Audit Trail* yang tidak dapat diubah (*immutable*).

### 4.2 Manfaat Berdasarkan Peran Pemangku Kepentingan (*Stakeholders*)

```mermaid
mindmap
  root((Manfaat IBC Center))
    Operator Produksi & Moduwash
      Pencarian IBC instan tanpa keliling pabrik
      Instruksi alokasi produk jelas dari Supervisor
      Peringatan visual cuci Wash vs Wait
      Pelaporan Swab dan Tangki Rusak via web
    Control Room & Supervisor
      Alokasi tangki langsung via sistem web
      Monitoring pergerakan tangki 24/7
      Pencegahan botleneck proses batching
      Manajemen rotasi tangki optimal
    Quality Assurance QA & CSV
      Jaminan zero cross-contamination
      Kepatuhan Clean Hold Time 14 hari
      Audit trail lengkap untuk investigasi deviasi
      Kepatuhan regulasi CPOB & WHO
    Management & IT / OT
      Visibilitas utilisasi aset pabrik
      Otomasi sinkronisasi data SCADA
      Standarisasi operasional terukur
```

---

## 5. Ruang Lingkup Sistem

Sistem IBC Center mencakup:
1. Pemantauan seluruh tangki IBC aktif di area produksi Cikarang Site.
2. Pengambilan data berkala (setiap 10–15 detik) dari Batch Reporter (SCADA) via REST API.
3. Pembacaan laporan hasil pencucian mesin Moduwash melalui jaringan internal (`\\10.177.15.130\Reports2\`).
4. Penyediaan antarmuka pengguna berbasis web (*desktop & tablet responsive*) di jaringan intranet Kalbe.
5. Manajemen otorisasi pengguna (*Role-Based Access Control*) dan pencatatan riwayat audit (*Audit Trail*).
6. Pengelolaan katalog produk (*Master Product CRUD*) dan alokasi penugasan tangki (*IBC Allocation Engine*).

---

## 6. Workflow Operasional & Alur Data Proyek

Berikut adalah alur kerja operasional dan pipa data (*pipeline*) menyeluruh yang menggerakkan sistem IBC Center:

### 6.1 Workflow Siklus Hidup Fisik Tangki (IBC Lifecycle)

```mermaid
flowchart TD
    MW[Pencucian di Mesin Moduwash] -->|Report Terbentuk| CLEAN[Status: Clean / Empty]
    CLEAN -->|Clean Hold Time Berjalan| CH_CHECK{Clean Hold <= 14 Hari?}
    
    CH_CHECK -->|Ya: Clean & Valid| AVAIL[Tersedia: Available to Use]
    CH_CHECK -->|Tidak: > 14 Hari| DIRTY_CH[Status: Dirty - Expired Hold]
    DIRTY_CH -->|Kirim ke Cuci| MW
    
    AVAIL -->|Diisi Bahan / Blending| IN_USE[Status: In Use / Batching]
    IN_USE -->|Proses Discharging Selesai| DISCHARGED[Status: Discharged - Muatan Habis]
    
    DISCHARGED --> PROD_CHECK{Produk Campaign atau Non-Campaign?}
    
    PROD_CHECK -->|Campaign & Usage <= 5 Hari| READY[Status: Ready to Use]
    READY -->|Dipakai Batching Berikutnya| IN_USE
    
    PROD_CHECK -->|Campaign & Usage > 5 Hari| NEED_WASH[Status: Need Wash]
    PROD_CHECK -->|Non-Campaign Wajib Cuci| NEED_WASH
    
    NEED_WASH -->|Pencucian Ulang| MW
```

---

### 6.2 Workflow Operasional Lintas Divisi (Cross-Functional Operations)

Alur kerja harian melibatkan koordinasi terpadu antar-bagian di lantai produksi:

```mermaid
sequenceDiagram
    autonumber
    actor WASH as Operator Moduwash
    actor SPV as Supervisor Produksi
    actor OP as Operator Blending / Tipping
    actor QA as Tim QA / Mikrobiologi
    participant SYS as Web IBC Center
    participant SCADA as SCADA / Batch Reporter

    WASH->>SYS: Selesai cuci tangki di Moduwash (Report otomatis terbaca)
    SYS-->>SYS: Status tangki beralih jadi "Available to Use" (Clean Hold Timer aktif)
    
    QA->>SYS: Lakukan Swab Test berkala -> Input hasil swab (Action: Y|OK)
    
    SPV->>SYS: Buka Layar Monitoring -> Pilih tangki kosong (Available)
    SPV->>SYS: Set Alokasi: Target Produk PEOM1, Batch 26B01 -> Simpan
    SYS-->>SYS: Tangki diberi label "Allocated: PEOM1"
    
    OP->>SYS: Cek Layar IBC Usage -> Lihat tangki yang dialokasikan
    OP->>OP: Ambil fisik tangki sesuai arahan sistem -> Bawa ke stasiun pengisian
    
    OP->>SCADA: Tuang bahan ke dalam tangki (Tipping / Blending)
    SCADA->>SYS: Bobot naik (weight > 0 kg) -> Status berubah jadi "In Use"
    SYS-->>SYS: Alokasi otomatis selesai (COMPLETED) & Reset Swab ke 'N'
    
    OP->>SCADA: Selesai proses discharging muatan ke proses kemas (weight kembali 0 kg)
    SCADA->>SYS: Muatan habis (weight = 0 kg, status: Discharged)
    
    alt Jika Produk Campaign & Usage Time < 5 Hari
        SYS-->>SYS: Ditandai "Ready to Use" (Boleh langsung dipakai batch berikutnya)
    else Jika Non-Campaign atau Usage Time > 5 Hari
        SYS-->>SYS: Ditandai "Wash" (Merah) -> Operator kirim tangki ke Moduwash
    end
```

---

### 6.3 Workflow Aliran Data Telemetri & Real-Time Sync Pipeline

Sistem menggunakan arsitektur aliran data otomatis dari perangkat keras ke antarmuka pengguna:

```mermaid
flowchart LR
    subgraph Data Generation
        S1[Sensor Timbangan SCADA]
        S2[PLC Mesin Moduwash]
    end

    subgraph Collection Layer
        BR[Batch Reporter REST API]
        SMB[SMB Shared Folder 10.177.15.130]
        WORKER[ibc-center-fetch Worker<br/>Golang Daemon]
    end

    subgraph Persistence Layer
        PG[(PostgreSQL DB<br/>ibc_usage_current<br/>ibc_clean_state)]
    end

    subgraph Service & Presentation
        API[Go Fiber Backend API]
        SSE[SSE Realtime Stream Hub]
        WEB[React Frontend UI]
    end

    S1 -->|Sensor Telemetry| BR
    S2 -->|Export Log TXT/CSV| SMB
    BR -->|Polling tiap 10-15s| WORKER
    SMB -->|File Parser| WORKER
    WORKER -->|Upsert SQL + Derived State| PG
    PG <-->|High Performance SQL Pool| API
    API -->|Broadcast SSE Events| SSE
    SSE -->|Live Push| WEB
    API <-->|REST API JSON + JWT| WEB
```

---

### 6.4 Workflow Alokasi Penugasan Tangki oleh Supervisor & Sinergi Operator

Sistem IBC Center tidak hanya bertindak sebagai *dashboard monitoring* pasif, melainkan bertransformasi menjadi **Sistem Manajemen Aset & Alokasi Terpadu**. Fitur ini menyelesaikan permasalahan *missing link* di lini produksi, di mana sebelumnya belum ada mekanisme digital bagi Supervisor untuk menugaskan tangki kosong mana yang harus diisi produk apa, sehingga operator di lapangan masih bergantung pada koordinasi lisan atau rentan melakukan kesalahan pengambilan tangki fisik.

#### Diagram Interaksi Lapangan Lintas Peran (4 Fase Sinergi)
```mermaid
sequenceDiagram
    autonumber
    actor SPV as Supervisor Produksi
    participant SYS as Web IBC Center
    actor OP as Operator Blending / Tipping
    participant SCADA as SCADA / Batch Reporter

    Note over SPV,SYS: FASE 1: Master Formula & Perencanaan
    opt Ada Produk / Formula Baru dari R&D atau MD
        SPV->>SYS: Input Master Produk Baru (Kode Ruah, Minor, Campaign, Warna)
        SYS-->>SYS: Data produk tersimpan & dynamic campaign cache diperbarui
    end
    
    Note over SPV,SYS: FASE 2: Penugasan Tangki (Alokasi oleh Supervisor)
    SPV->>SYS: Buka Menu IBC Usage (Lihat IBC Kosong / Available to Use)
    SPV->>SYS: Klik Tombol Edit [✏️] pada baris tangki (misal TK001)
    SPV->>SYS: Set Target Produk: PEOM1, Batch: 26B012, Catatan: "Siapkan di Staging"
    SYS-->>SYS: Simpan Alokasi ke ibc_allocations & Catat Audit Trail (Status: ALLOCATED)

    Note over OP,SYS: FASE 3: Eksekusi Lapangan oleh Operator
    OP->>SYS: Buka Layar IBC Usage di Stasiun Kerja
    SYS-->>OP: Tampil Badge Khusus di Item Code: "🎯 Alokasi: PEOM1 (26B012)"
    OP->>OP: Ambil Tangki Fisik TK001 di gudang bersih sesuai instruksi sistem
    OP->>SCADA: Bawa tangki ke stasiun penuangan (Lantai 3) & mulai pengisian material
    
    Note over SCADA,SYS: FASE 4: Deteksi Otomatis & Pelepasan Alokasi
    SCADA->>SYS: Telemetri Bobot Naik (weight > 0.05 kg) & Status berubah jadi In Use
    SYS-->>SYS: Alokasi otomatis beralih ke status COMPLETED & Reset Swab ke 'N'
```

#### Diagram Alur Status Transaksi Alokasi
```mermaid
flowchart TD
    START([Supervisor Login]) --> VIEW[Buka Modul IBC Usage]
    VIEW --> SELECT[Pilih Tangki Berstatus 'Available to Use' atau 'Ready to Use']
    SELECT --> BTN[Klik Tombol Edit Alokasi ✏️ di Kolom Action]
    
    BTN --> MODAL[Buka Modal 'ALOKASI TANGKI IBC']
    MODAL --> FORM[1. Pilih Target Produk dari Dropdown Master Data<br/>2. Input Rencana Batch No - Opsional<br/>3. Tulis Instruksi Khusus untuk Operator]
    FORM --> SUBMIT[Klik Konfirmasi Alokasi]
    
    SUBMIT --> DB_SAVE[(Simpan ke ibc_allocations & Update ibc_usage_current)]
    DB_SAVE --> AUDIT[(Catat Aksi ASSIGN_ALLOCATION di Audit Trail)]
    
    AUDIT --> BROADCAST[Broadcast update realtime ke layar Operator]
    BROADCAST --> OP_SEE[Operator melihat Badge '🎯 Alokasi: [Kode Produk]']
    
    OP_SEE --> OP_ACTION{Operator mengisi tangki?}
    OP_ACTION -->|Ya: SCADA Weight > 0.05 kg| COMPLETE[Alokasi otomatis COMPLETED]
    OP_ACTION -->|Tidak: Jadwal Produksi Berubah| CANCEL_CHECK{Supervisor Batalkan?}
    
    CANCEL_CHECK -->|Ya: Supervisor klik Hapus Alokasi| CANCEL_MODAL[Buka Modal Batalkan Alokasi]
    CANCEL_MODAL --> CANCEL_REASON[Input Alasan Pembatalan Wajib / Mandatory Reason]
    CANCEL_REASON --> CANCEL_SAVE[(Update status CANCELLED & Catat CANCEL_ALLOCATION)]
    CANCEL_SAVE --> RELEASE[Label Alokasi Tangki Dihapus / Kembali Unassigned]
```

---

## 7. Fungsi & Fitur Utama Modul Aplikasi

Sistem IBC Center terdiri dari modul-modul fungsional yang saling terintegrasi:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                  APLIKASI IBC CENTER                                   │
├──────────────┬──────────────┬──────────────┬──────────────┬──────────────┬─────────────┤
│  Dashboard   │  IBC Usage   │ Cleaning IBC │ Master Prod  │     User     │ Audit Trail │
│  Executive   │  Monitoring  │  Monitoring  │  & Alokasi   │  Management  │  (IT & QA)  │
└──────────────┴──────────────┴──────────────┴──────────────┴──────────────┴─────────────┘
```

---

### 7.1 Modul Dashboard IBC Center
* **Komponen Kode:** [`web/src/pages/Dashboard.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/Dashboard.tsx) | Backend: `GET /api/v1/ibc/dashboard`
* **Fitur Utama:**
  * **6 Kartu Metrik Real-Time:** *Ready to Use*, *Available to Use*, *Need Wash*, *In Use*, *Clean Hold >14*, *Total IBC Tank*.
  * **Interactive Modal View List:** Menampilkan daftar rincian nomor IBC per kategori metrik.
  * **IBC Status Distribution:** Donut chart interaktif rasio kebersihan tangki (*Clean vs Dirty vs Empty*).
  * **IBC Wash Needed Table:** Daftar prioritas tangki yang mendesak untuk dicuci di Moduwash.

---

### 7.2 Modul Monitoring: IBC Usage
* **Komponen Kode:** [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx) | Backend: `GET /api/v1/ibc/usage`
* **Fitur Utama:**
  * **Algoritma Antrian Prioritas (Rank):** Tangki *discharged campaign* diurutkan berdasarkan *Expired Date* terdekat (Rank 1, 2, 3..); tangki kosong (*empty*) ditempatkan sebagai cadangan (Rank `-`).
  * **Usage Time Counter (5 Hari / Dinamis per Produk):** Menghitung masa pakai bahan campaign secara presisi sejak pengisian pertama (`first_fill_at`).
  * **Visualisasi Alokasi Produk Terpadu:** Label alokasi `🎯 Alokasi: [Kode] ([Batch])` tampil langsung di bawah nama Item Code tangki, menggantikan kolom terpisah agar tata letak tabel tetap ramping dan fokus.
  * **Baris 3 Tombol Aksi Terintegrasi (*3 Action Buttons*):** Kolom Action memuat 3 tombol kompak rata tengah:
    * Tombol Swab Action `[N / Y]`: Membuka modal pencatatan uji usap.
    * Tombol Availability Action `[OK / NOK]`: Membuka modal status kesiapan fisik tangki.
    * Tombol Edit Alokasi `[✏️]`: Membuka modal penugasan / alokasi produk oleh Supervisor.
  * **Penyelarasan Kolom Action Rata Tengah:** Judul kolom dan baris tombol diformat rata tengah (*centered alignment*), diposisikan rapat mendekati kolom Notification tanpa jeda kosong berlebih.

---

### 7.3 Modul Monitoring: Cleaning IBC
* **Komponen Kode:** [`web/src/pages/CleaningIBC.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/CleaningIBC.tsx) | Backend: `GET /api/v1/ibc/cleaning`
* **Fitur Utama:**
  * **Logika Notifikasi Cuci Tegas:**
    * 🔴 **Wash:** Tangki kosong (`weight <= 0 kg`) dan kotor / bekas non-campaign / Clean Hold > 14 hari.
    * 🟡 **Wait:** Tangki masih memuat bahan (`weight > 0 kg`) atau sedang dalam proses penuangan.
  * **Clean Hold Time (14 Hari):** Timer masa simpan bersih berdasarkan log mesin Moduwash.
  * **Riwayat Produk Sebelumnya (`prev_item_code`):** Mencegah celah kontaminasi silang saat SCADA mengosongkan item code pada tangki kosong.

---

### 7.4 Modul CRUD Master Produk & Parameter Campaign
* **Komponen Kode:** [`web/src/pages/MasterProducts.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/MasterProducts.tsx), [`web/src/pages/master-products.css`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/master-products.css), [`web/src/lib/productApi.ts`](file:///d:/KCH/IBC/IBC_Center/web/src/lib/productApi.ts)
* **Backend Endpoint:** `GET /api/v1/products` (Authenticated User), `POST|PUT|DELETE /api/v1/admin/products` (Admin / Supervisor)
* **Latar Belakang & Nilai Tambah:**
  Sebelumnya, daftar kode produk formula (`PEBJ3`, `PBSJ1`, `XEGM1`, dll.) dan warna badge identifikasi di-*hardcode* di dalam source code frontend dan backend. Setiap kali R&D meluncurkan formula baru, developer harus mengubah kode dan melakukan *redeploy*. Dengan modul ini, tim produksi/R&D memiliki kemandirian penuh untuk mengelola katalog produk.
* **Fitur Utama Modul Master Produk:**
  * **CREATE (Pendaftaran Produk Baru):**
    * Input Kode Ruah (misal `PEOM2`).
    * Input Kode Minor Pasangan (misal `XEOM2`).
    * Input Nama Produk / Formula Dagang resmi.
    * Toggle Kategori Campaign (`Ya` / `Tidak`).
    * Input Toleransi Durasi Campaign (default 5 hari = 120 jam; dapat disesuaikan 1–30 hari).
    * Pilihan Warna Badge UI: 12 tombol palet warna solid (*Color Presets*) + input kode HEX native untuk warna kustom.
    * Kolom Catatan / Deskripsi formulasi R&D.
  * **READ (Katalog Interaktif & Visualisasi):**
    * Kartu metrik: *Total Formula Terdaftar*, *Formula Campaign*, *Formula Non-Campaign*, *Formula Discontinue*.
    * Pencarian instan (*live search*) berdasarkan kode ruah, kode minor, atau nama produk.
    * Filter kategori: *All Status*, *Active Only*, *Campaign Only*, *Discontinued*.
    * Visualisasi badge warna solid tanpa ikon centang agar konsisten dengan desain tabel operasional.
  * **UPDATE (Pembaruan Formula):**
    * Memperbarui nama formula dagang, durasi toleransi masa campaign, atau penyesuaian warna identifikasi visual.
  * **DELETE (Soft Delete / Discontinue):**
    * Mengubah status produk menjadi non-aktif (`is_active = false`). Data formula historis tetap tersimpan utuh di basis data demi menjamin integritas catatan batch masa lalu (*data integrity compliance*).
  * **Perlindungan Tampilan Mode Terang (*Enterprise Theme Assurance*):**
    * Komponen input, textarea, dan dropdown secara eksplisit diisolasi dengan `color-scheme: light` dan latar putih bersih `#ffffff` untuk mencegah artefak tampilan gelap (*black background inputs*) pada peramban pengguna yang mengaktifkan OS Dark Mode.

---

### 7.5 Modul Penugasan / Alokasi Tangki oleh Supervisor (Supervisor IBC Allocation Engine)
* **Komponen Kode:** [`web/src/pages/IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx), [`web/src/lib/productApi.ts`](file:///d:/KCH/IBC/IBC_Center/web/src/lib/productApi.ts)
* **Backend Endpoint:** `POST /api/v1/ibc/allocate`, `POST /api/v1/ibc/unallocate`, `GET /api/v1/ibc/allocations/:ibc_no`
* **Otoritas Pengguna:** Supervisor Produksi & Administrator IT.
* **Kriteria Tangki yang Dapat Dialokasikan (*Eligible IBC*):**
  * Tangki kosong bersih dengan status **Available to Use** (Clean & Valid).
  * Tangki discharged campaign dengan status **Ready to Use** (Masih dalam masa berlaku campaign).
* **Fitur Utama Sistem Alokasi:**
  * **Modal Form Alokasi Terpadu:**
    * Deteksi otomatis nomor tangki yang dipilih (misal `K1C10P01TK001`).
    * Dropdown pilihan Target Produk yang terhubung langsung ke Master Data Produk aktif, dengan placeholder default `-- Pilih Produk --` yang terbaca kontras dan jelas.
    * Input Target Batch No produksi yang direncanakan (misal `B2600123`).
    * Kolom Instruksi / Catatan khusus untuk operator lantai produksi (misal: *"Siapkan untuk penimbangan shift 2"*).
  * **Pemberitahuan Visual ke Operator:**
    * Operator yang memantau layar stasiun kerja langsung melihat label mencolok `🎯 Alokasi: [Kode] ([Batch])` di kolom Item Code.
    * Operator tidak perlu lagi menebak atau bertanya manual mengenai peruntukan tangki kosong.
  * **Pelepasan Alokasi Otomatis (*Auto-Complete via SCADA*):**
    * Ketika operator membawa tangki ke stasiun pengisian dan SCADA mendeteksi bobot tangki bertambah (`weight > 0.05 kg`), status alokasi secara otomatis diubah menjadi `COMPLETED`.
  * **Fitur Pembatalan Alokasi Manual (*Unassign / Release*):**
    * Jika terjadi perubahan jadwal produksi, Supervisor dapat membatalkan alokasi melalui modal khusus dengan **kewajiban mengisi alasan pembatalan (*mandatory cancellation reason*)**. Aksi ini langsung terekam pada Audit Trail sistem.

---

### 7.6 Modul Manajemen Pengguna & Hak Akses (RBAC)
* **Komponen Kode:** [`web/src/pages/User.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/User.tsx) | Backend: `/api/v1/admin/users`
* **Matriks Hak Akses (URS Addendum Hal. 14):**
  * **IT / Administrator:** Akses penuh (View & Edit Dashboard, Usage, Cleaning, Master Produk, User Management, Audit Trail).
  * **Supervisor Produksi:** Akses View Dashboard, Usage, Cleaning; Hak Edit Alokasi Tangki; Hak Kelola Master Produk; View User; Tanpa akses Audit Trail.
  * **Operator Moduwash & Control Room:** View & Edit Dashboard, Usage (Swab/Unavail), Cleaning; View User; Tanpa akses Audit Trail.
  * **All Users (Manager / QA / Auditor):** View Only seluruh modul; Tanpa akses Audit Trail.
* **Integrasi HRIS:** Deaktivasi user mutasi/keluar tanpa menghapus riwayat audit identitas pengguna.

---

### 7.7 Modul Audit Trail & Integritas Data
* **Komponen Kode:** [`web/src/pages/Audit.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/Audit.tsx) | Backend: `GET /api/v1/admin/audit-trail`
* **Fitur Utama:**
  * Rekam jejak *immutable* mencatat: Timestamp, Module, Action, Actor, Source, IP Address, Before vs After Diff JSON, dan Reason.
  * **Daftar Aksi Sistem yang Tercatat:**
    * Manajemen Pengguna: `CREATE_USER`, `UPDATE_USER`, `TOGGLE_USER_STATUS`
    * Operasional IBC: `UPDATE_SWAB`, `CREATE_UNAVAIL`, `UPDATE_UNAVAIL`
    * Master Data Produk: `CREATE_MASTER_PRODUCT`, `UPDATE_MASTER_PRODUCT`, `DISCONTINUE_MASTER_PRODUCT`
    * Alokasi Tangki Supervisor: `ASSIGN_ALLOCATION`, `CANCEL_ALLOCATION`
  * Pencarian instan kata kunci dan filter rentang tanggal (*Date From - Date To*).
  * Ekspor data log komprehensif ke format CSV.

---

## 8. Arsitektur Teknis Sistem

Sistem IBC Center dibangun dengan arsitektur berjenjang (*N-Tier Architecture*) yang memisahkan tanggung jawab presentasi, logika bisnis, dan persistensi data:

### 8.1 Topologi Jaringan & Arsitektur N-Tier

```mermaid
flowchart TD
    subgraph Jaringan Eksternal Pabrik [OT / SCADA VLAN - 10.177.x.x]
        SCADA_API[Batch Reporter SCADA API Server<br/>Endpoint: /api/v1/batch-data]
        MW_SHARE[Moduwash Network Share<br/>\\10.177.15.130\Reports2\]
    end

    subgraph Kalbe Intranet Server [App Server VLAN - 10.127.6.16]
        subgraph Docker Environment
            PG_DB[(PostgreSQL 15 Container<br/>Port: 5432)]
        end
        
        subgraph Backend Services
            WORKER_PROC[ibc-center-fetch Daemon<br/>Polling Engine 10-15s]
            API_PROC[IBC API Server - Go Fiber<br/>Port: 8000]
            SSE_HUB[SSE Event Hub / PubSub]
        end

        subgraph Static Web Server
            VITE_APP[React SPA Web Assets<br/>Port: 5173]
        end
    end

    subgraph Client Workstations [User VLAN - 10.127.x.x]
        CR_PC[Control Room Wallboard PC]
        OP_TAB[Tablet Operator Produksi]
        QA_PC[PC Tim Quality Assurance]
    end

    SCADA_API -->|REST HTTP Polling| WORKER_PROC
    MW_SHARE -->|SMB Protocol Read| WORKER_PROC
    WORKER_PROC -->|TCP Connection Pool| PG_DB
    
    PG_DB <-->|pgxpool SQL Pool| API_PROC
    API_PROC -->|In-Memory Broadcast| SSE_HUB
    
    VITE_APP -->|HTTP GET Bundle| CR_PC
    VITE_APP -->|HTTP GET Bundle| OP_TAB
    VITE_APP -->|HTTP GET Bundle| QA_PC
    
    CR_PC <-->|REST API + SSE Stream| API_PROC
    OP_TAB <-->|REST API + SSE Stream| API_PROC
    QA_PC <-->|REST API + SSE Stream| API_PROC
```

---

### 8.2 Arsitektur Backend API Service (Golang Fiber v2)
Backend dibangun menggunakan pola arsitektur **Clean / Repository Pattern**:
* **HTTP Transport Layer (`api/internal/http/`):** Handler menerima request HTTP, memvalidasi body request, menerapkan middleware otorisasi (JWT Auth, requireAdmin, requireEditor), dan merespon JSON:
  * `ibc_handlers.go`: Perhitungan realtime status tangki (Usage, Cleaning, Dashboard, Swab, Unavail).
  * `product_handlers.go`: Handler CRUD Master Produk (List, Create, Update, Discontinue).
  * `allocation_handlers.go`: Handler penugasan alokasi produk ke tangki oleh Supervisor dan pembatalan alokasi.
  * `admin_user.go` & `audit_handlers.go`: Handler manajemen pengguna dan audit trail.
* **In-Memory Dynamic Campaign Engine & Cache (`api/internal/http/ibc_handlers.go`):**
  Untuk mencegah overhead kueri *JOIN* SQL yang berat pada setiap siklus kalkulasi telemetri 10 detik, backend mengimplementasikan *thread-safe in-memory cache* menggunakan `sync.RWMutex`. Cache ini menyimpan daftar kode ruah campaign aktif, kode minor pasangan, durasi toleransi masa pakai, dan kode warna badge. Cache secara otomatis di-invalidasi dan di-reload saat terjadi operasi mutasi pada Master Produk (`CreateProduct`, `UpdateProduct`, `DeleteProduct`).
* **Domain Repository Layer (`api/internal/repo/`):** Menangani kueri SQL murni menggunakan *pgxpool* (tanpa ORM berat) untuk memastikan latensi kueri di bawah 10ms:
  * `product_repo.go`: Operasi SQL katalog produk, verifikasi keunikan kode ruah, dan soft-delete.
  * `allocation_repo.go`: Transaksi SQL ACID untuk *assign* tangki, pelepasan alokasi aktif, sinkronisasi kolom realtime `ibc_usage_current`, dan pencatatan audit trail.
* **SSE Hub (`api/internal/http/hub.go`):** Mengelola koneksi *Server-Sent Events* klien secara non-blocking menggunakan Go *channels* dan *goroutines*.
* **Daftar Endpoint REST API Utama:**
  | Endpoint | HTTP Method | Hak Akses | Deskripsi Fungsi |
  | :--- | :---: | :---: | :--- |
  | `/api/v1/auth/login` | `POST` | Public | Otentikasi username & password, return JWT token |
  | `/api/v1/auth/me` | `GET` | Authenticated | Profil pengguna yang sedang login & hak akses |
  | `/api/v1/ibc/usage` | `GET` | Authenticated | Data tabel monitoring IBC Usage & antrian rank |
  | `/api/v1/ibc/cleaning` | `GET` | Authenticated | Data tabel monitoring Cleaning IBC & status cuci |
  | `/api/v1/ibc/dashboard` | `GET` | Authenticated | Metrik kartu ringkasan & donut chart distribusi |
  | `/api/v1/ibc/allocate` | `POST` | Supervisor / Admin | Menugaskan produk target ke tangki IBC kosong |
  | `/api/v1/ibc/unallocate`| `POST` | Supervisor / Admin | Membatalkan alokasi tangki dengan alasan wajib |
  | `/api/v1/ibc/allocations/:ibc_no` | `GET` | Authenticated | Riwayat alokasi aktif pada nomor tangki tertentu |
  | `/api/v1/products` | `GET` | Authenticated | Daftar seluruh produk aktif untuk dropdown & katalog |
  | `/api/v1/admin/products` | `POST` | Supervisor / Admin | Mendaftarkan formula produk baru ke sistem |
  | `/api/v1/admin/products/:id` | `PUT` | Supervisor / Admin | Mengubah toleransi campaign, nama, atau warna |
  | `/api/v1/admin/products/:id` | `DELETE` | Supervisor / Admin | Soft delete / discontinue produk lama |
  | `/api/v1/admin/audit-trail` | `GET` | Admin Only | Log audit trail terfilter dengan diff before/after |

---

### 8.3 Arsitektur Worker Daemon (`ibc-center-fetch`)
Worker adalah proses latar belakang mandiri yang berjalan terus-menerus:
* **Token Rotation Engine:** Otomatis memperbarui *access token* dan *refresh token* ke Batch Reporter SCADA dan menyimpannya ke tabel `integration_tokens`.
* **State Evaluator:** Mengevaluasi perubahan bobot tangki dan status mesin, lalu melakukan *upsert* ke tabel `ibc_usage_current`.
* **Auto-Complete Allocation:** Saat worker mendeteksi tangki yang sebelumnya berstatus `ALLOCATED` mengalami kenaikan bobot (`weight > 0.05 kg`) dan status operasional berubah menjadi `In Use`, status alokasi secara otomatis ditandai `COMPLETED`.
* **Clean State Synchronizer:** Menghitung transisi kebersihan tangki dan mengkalkulasi derived timestamp untuk *Clean Hold Time*.

---

### 8.4 Arsitektur Frontend Web (React + Vite)
Frontend mengadopsi arsitektur Single Page Application (SPA):
* **Component Tree:** Terpusat di dalam [`Shell.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/components/Shell.tsx) yang membungkus header, jam realtime WIB, profil pengguna, dan sidebar navigasi.
* **Modul Master Produk & Dynamic Theming:**
  * [`MasterProducts.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/MasterProducts.tsx) & [`master-products.css`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/master-products.css): Menggunakan desain solid pill badges dan form modal modern yang terisolasi dengan `color-scheme: light`.
  * [`productApi.ts`](file:///d:/KCH/IBC/IBC_Center/web/src/lib/productApi.ts): Modul API client Axios terdedikasi untuk operasi produk dan alokasi tangki.
  * Reaktif Dynamic Styling di [`IBCUsage.tsx`](file:///d:/KCH/IBC/IBC_Center/web/src/pages/IBCUsage.tsx): `colorMap` dan `dynamicCampaignCodes` dibangun secara dinamis dari API produk dan digabungkan secara mulus dengan konstanta fallback.
* **Baris 3 Tombol Aksi & Center Alignment:** Kolom Action pada tabel monitoring menampilkan 3 tombol (`[N/Y]`, `[OK/NOK]`, dan `[✏️]`) yang disejajarkan rata tengah secara simetris menggunakan CSS flexbox centering.
* **State & Data Fetching:** Menggunakan custom React hooks (`useAuth`, `useWIBClock`) dan polling interval sinkron yang berpadu dengan SSE listener untuk pembaharuan data instan.
* **Styling System:** Menggunakan Vanilla CSS modular modern dengan CSS custom properties (variabel tema) tanpa dependensi library CSS yang memperberat bundle.

---

### 8.5 Arsitektur Basis Data (PostgreSQL)
Skema basis data dirancang untuk integritas relasional tinggi:
* **`master_products`:** Tabel katalog formula produk dan parameter campaign:
  ```sql
  CREATE TABLE public.master_products (
      id SERIAL PRIMARY KEY,
      bulk_code VARCHAR(50) NOT NULL UNIQUE,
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
      updated_by VARCHAR(50) DEFAULT 'system'
  );
  ```
* **`ibc_allocations`:** Tabel transaksi penugasan tangki oleh Supervisor:
  ```sql
  CREATE TABLE public.ibc_allocations (
      id SERIAL PRIMARY KEY,
      ibc_no VARCHAR(50) NOT NULL,
      target_product_code VARCHAR(50) NOT NULL,
      target_batch_no VARCHAR(50),
      assigned_by VARCHAR(50) NOT NULL,
      assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      notes TEXT,
      status VARCHAR(20) NOT NULL DEFAULT 'ALLOCATED', -- 'ALLOCATED', 'COMPLETED', 'CANCELLED'
      cancelled_by VARCHAR(50),
      cancelled_at TIMESTAMPTZ,
      cancellation_reason TEXT,
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ```
* **`ibc_usage_current`:** Tabel status tangki terkini yang diperbarui oleh worker, diperkaya dengan atribut alokasi:
  ```sql
  ALTER TABLE public.ibc_usage_current
      ADD COLUMN allocated_product_code VARCHAR(50),
      ADD COLUMN allocated_batch_no VARCHAR(50),
      ADD COLUMN allocated_by VARCHAR(50),
      ADD COLUMN allocated_at TIMESTAMPTZ,
      ADD COLUMN allocation_notes TEXT;
  ```
* **`ibc_clean_state`:** Tabel pelacak stempel waktu kebersihan tangki (*Clean Hold*).
* **`ibc_swab_history` & `ibc_unavail_history`:** Tabel riwayat catatan swab dan kerusakan fisik tangki.
* **`audit_trail`:** Tabel log aktivitas pengguna berbasis tipe data JSONB untuk rekaman snapshot *before vs after*.

---

## 9. Spesifikasi Rinci Teknologi (Comprehensive Tech Stack Matrix)

Sistem IBC Center dibangun dengan kombinasi teknologi modern berperforma tinggi:

### 9.1 Matriks Teknologi per Layer

| Kategori / Layer | Teknologi / Library | Versi | Peran & Tanggung Jawab dalam Sistem |
| :--- | :--- | :---: | :--- |
| **Frontend Framework** | **React** | `18.3.x` | Library antarmuka berbasis komponen reaktif. |
| **Bahasa Frontend** | **TypeScript** | `5.6.x` | Menjamin *type safety* pada data telemetri dan objek tangki. |
| **Build Tool & Bundler** | **Vite** | `6.0.x` | Perkakas kompilasi kilat (*Hot Module Replacement*) dan bundler produksi. |
| **Routing Web** | **React Router DOM** | `6.28.x` | Manajemen navigasi halaman SPA dan *Protected Routes*. |
| **Visualisasi Data** | **Recharts** | `2.15.x` | Rendering grafik donut chart distribusi status kebersihan berbasis SVG responsif. |
| **Ikonografi UI** | **Bootstrap Icons & Lucide** | Latest | Koleksi ikon vektor modern untuk tombol aksi, status, dan navigasi. |
| **HTTP Client Web** | **Axios** | `1.7.x` | Client HTTP terkonfigurasi dengan *interceptor* token JWT otomatis. |
| **Styling Engine** | **Vanilla CSS Modern** | CSS3 | Desain sistem berbasis CSS Variables, flexbox, CSS grid, dan glassmorphism halus. |
| **Backend Language** | **Golang** | `1.22+` | Bahasa pemrograman sistem berkinerja tinggi, hemat memori, dan konkurensi native. |
| **Web API Framework** | **Fiber v2** | `2.52.x` | Framework HTTP berbasis *Fasthttp* dengan latensi ultra-rendah dan *zero-allocation*. |
| **Database Driver** | **PGX v5 (`pgxpool`)** | `5.7.x` | Driver PostgreSQL native dengan manajemen *connection pooling* otomatis dan cepat. |
| **Keamanan & Auth** | **golang-jwt/jwt/v5** | `5.2.x` | Implementasi stateless authentication berbasis JSON Web Tokens. |
| **Enkripsi Kata Sandi** | **Bcrypt (`golang.org/x/crypto`)**| Latest | Hashing password terstandar industri dengan salt dinamis. |
| **Ekspor Data** | **Excelize v2** | `2.9.x` | Library manipulasi dan generator file spreadsheet XLSX dan CSV secara native. |
| **Streaming Real-Time** | **Server-Sent Events (SSE)**| Native | Pipa data satu arah (*unidirectional push*) berbasis Go channels dari backend ke browser. |
| **Basis Data Relasional**| **PostgreSQL** | `15+` | RDBMS utama mendukung integritas transaksi ACID, pengindeksan B-Tree, dan tipe data JSONB. |
| **Kontainerisasi** | **Docker & Docker Compose** | Latest | Isolasi lingkungan database PostgreSQL dan konsistensi deployment antar-server. |
| **Orkestrasi Script** | **Windows Batch Script (`.bat`)**| Windows | Automasi start/stop 4 komponen sistem secara paralel dalam satu klik. |
| **Protokol Jaringan** | **REST HTTP/1.1 & SMB** | Standard | Protokol komunikasi data dengan Batch Reporter SCADA dan folder mesin Moduwash. |

---

### 9.2 Rationale / Alasan Pemilihan Teknologi

1. **Mengapa Golang & Fiber v2 di Backend?**  
   Aplikasi pabrik farmasi menuntut keandalan operasional 24/7 tanpa kebocoran memori (*memory leak*). Go mengompilasi kode menjadi berkas *single binary executable* tanpa dependensi runtime besar. Fiber v2 yang dibangun di atas mesin *Fasthttp* mampu memproses puluhan ribu *request* per detik dengan penggunaan RAM kurang dari 30 MB.
2. **Mengapa PostgreSQL & PGX Pool?**  
   PostgreSQL adalah basis data kelas *enterprise* yang memiliki keandalan teruji dalam integritas data ACID (krusial untuk kepatuhan CPOB/GMP). Kolom `JSONB` pada tabel `audit_trail` memungkinkan penyimpanan snapshot objek *before vs after* secara dinamis tanpa mengubah skema tabel.
3. **Mengapa Server-Sent Events (SSE) dibandingkan WebSocket?**  
   Kebutuhan sistem IBC Center adalah *monitoring satu arah* (server mendistribusikan data telemetri tangki ke browser klien). SSE berjalan murni di atas protokol standar HTTP/1.1, secara otomatis menangani *reconnection* jika jaringan terputus, dan ramah terhadap *firewall* intranet perusahaan Kalbe tanpa memerlukan konfigurasi proxy WebSocket yang rumit.
4. **Mengapa React + TypeScript dengan Vite?**  
   TypeScript mengeliminasi risiko kesalahan *undefined / null reference* pada atribut tangki (misal bobot, tanggal kedaluwarsa). Vite menghasilkan ukuran bundel frontend yang sangat ringkas sehingga halaman terbuka instan saat diakses melalui tablet operator atau PC wallboard Control Room.

---

## 10. Katalog Material, Aturan Campaign, dan Standar Pewarnaan

### 10.1 Katalog Material Dinamis & Aturan Campaign
Sistem IBC Center telah beralih sepenuhnya dari daftar formula hardcoded menjadi **Katalog Produk Dinamis** yang dikelola langsung melalui database `master_products`:
* **Fleksibilitas Formula Baru:** Tim R&D dan MD dapat menambahkan produk ruah dan minor baru tanpa memerlukan deployment atau kompilasi ulang software.
* **Parameter Toleransi Campaign:** Masa simpan pemakaian (*usage hold time*) produk campaign dapat ditentukan secara spesifik per produk (default: 5 hari / 120 jam; dapat diatur 1–30 hari).
* **Aturan Kepatuhan Pemakaian:**
  * **Produk Campaign:** Tangki boleh digunakan kembali (*Ready to Use*) untuk batch berikutnya dari formula yang sama tanpa pencucian ulang, selama total durasi sejak pengisian pertama (`first_fill_at`) belum melampaui batas toleransi jam.
  * **Produk Non-Campaign:** Tangki wajib langsung dicuci di Moduwash (*Wash Needed*) begitu muatan selesai dikeluarkan (*discharged*).

### 10.2 Standar Pewarnaan Visual (Color Coding)
Untuk mempercepat identifikasi visual operator di lantai produksi dan mencegah kontaminasi silang, sistem menerapkan visualisasi badge warna solid (*Solid Pill Badges*):

| Kategori Material | Kode Minor (X) | Kode Ruah (P / Campuran) | Kode Warna Hex | Representasi Warna | Status Formula |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Produk 1** | `XEBJ3` | `PEBJ3` / `PEBJ4` | `#ffed00` | 🟨 Kuning Terang | Aktif (Campaign) |
| **Produk 2** | `XBSJ1` | `PBSJ1` | `#62bcc8` | 🟦 Biru Muda Cyan | Aktif (Campaign) |
| **Produk 3** | `XEGA2` | `PEGA2` | `#cb6ce6` | 🟪 Ungu Lilac | Aktif (Campaign) |
| **Produk 4** | `XEMA2` | `PEMA2` / `PEMA3` | `#87cb28` | 🟩 Hijau Daun | Aktif (Campaign) |
| **Produk 5** | `XENT1` | `PENT1` | `#ffff93` | 🟨 Kuning Muda | Aktif (Campaign) |
| **Produk 6** | `XEOM1` | `PEOM1` | `#ff9900` | 🟧 Jingga Oranye | Aktif (Campaign) |
| **Produk 7** | `XEGM1` | `PEGM1` | `#ff08c9` | 🟪 Magenta Pink | Aktif (Campaign) |
| **Produk 8** | `XEBK1` | `PEBK1` | `#ff5400` | 🟥 Oranye Kemerahan | Aktif (Campaign) |
| **Material Pendukung** | - | `2AS006000J` | `#dadee0` | ⬜ Abu-abu Netral | Aktif (Non-Campaign) |
| **Material Pendukung** | - | `2AC006000J` | `#dadee0` | ⬜ Abu-abu Netral | Aktif (Non-Campaign) |
| **Material Pendukung** | - | `2AS012000` | `#dadee0` | ⬜ Abu-abu Netral | Aktif (Non-Campaign) |

### 10.3 Roadmap Masa Depan: Pelacakan Posisi Lantai Produksi (Floor Level Staging)
* **Konteks Operasional:** Fasilitas produksi Cikarang Site terdiri dari **4 lantai bertingkat** (Lantai 1, Lantai 2, Lantai 3, dan Lantai 4), dengan **Lantai 3** berfungsi sebagai area sentral proses penuangan (*tipping*) bahan ke dalam tangki pencampuran / blending.
* **Sasaran Pengembangan Lanjutan:**
  * Penambahan atribut `floor_level` pada data status fisik tangki (Lantai 1: Staging Gudang Bersih, Lantai 2: Intermediate, Lantai 3: Area Pengisian/Penuangan, Lantai 4: Gudang Bahan).
  * Menampilkan indikator lantai pada daftar tangki kosong sehingga Supervisor dapat memprioritaskan penugasan tangki yang sudah standby di Lantai 3 untuk menghemat waktu dan beban transfer lift barang pabrik.
  * *Status Saat Ini:* Arsitektur konseptual telah diselaraskan; implementasi sistem saat ini difokuskan pada penyelesaian tuntas CRUD Master Produk dan Engine Alokasi Tangki.

---

## 11. Prinsip Integritas Data (ALCOA+) & Kelangsungan Bisnis (BCP)

### 11.1 Penerapan Prinsip ALCOA+
* **Attributable (Dapat Ditelusuri):** Setiap aktivitas tercatat dengan nama pengguna (*actor*), alamat IP, modul, dan cap waktu. Akses dilindungi kata sandi unik dan otorisasi bertingkat.
* **Legible (Dapat Dibaca):** Antarmuka pengguna menyajikan data dengan tata letak bersih, tabel responsif, badge status yang kontras, serta fasilitas ekspor CSV/Excel yang rapi.
* **Contemporaneous (Tepat Waktu / Real-Time):** Data diperbarui secara otomatis setiap 10–15 detik langsung dari stasiun kerja pabrik tanpa penundaan manual. Cap waktu sistem (*server timestamp*) terproteksi dan tidak dapat diubah oleh pengguna.
* **Original (Asli):** Data bersumber langsung dari sistem primer (*primary sources*) yaitu SCADA dan laporan mesin Moduwash tanpa rekayasa perantara.
* **Accurate (Akurat):** Sistem memvalidasi batasan nilai (misal: validasi angka bobot, format tanggal, pemetaan role resmi) untuk mencegah distorsi data.

### 11.2 Rencana Kelangsungan Bisnis (*Business Continuity Plan - BCP*)
1. **Rencana Kontinjensi (*Contingency Plan*):**
   * Jika sistem IBC Center atau jaringan internal mengalami gangguan tidak terduga, operator segera beralih ke **Prosedur Manual Terstandar (WI/SOP)**.
   * Pemantauan status IBC dilakukan langsung melalui layar HMI fisik mesin dan arsip laporan proses *batch*.
   * Setiap gangguan wajib dilaporkan kepada PIC Manufacturing Development / IT, dinilai tingkat risikonya, dan ditindaklanjuti melalui mekanisme **CAPA (Corrective and Preventive Action)**.
2. **Pemulihan Bencana (*Disaster Recovery & Recovery Time Objective - RTO*):**
   * Target pemulihan sistem (*RTO*) ditetapkan maksimal **2 × 24 jam**, mencakup restorasi container, database, konektivitas jaringan, dan fungsi visualisasi web.
3. **Kebijakan Cadangan Data (*Backup & Restore*):**
   * IBC Center bertindak sebagai agregator visualisasi data *real-time*.
   * Sistem sumber primer (Batch Reporter & Moduwash) bertanggung jawab atas retensi data historis jangka panjang sesuai kebijakan tim OT Kalbe.
   * Basis data lokal IBC Center (tabel pengguna, riwayat swab, riwayat unavailable, alokasi, dan audit trail) dicadangkan secara periodik oleh administrator IT.

---

## 12. Struktur Repositori & Komponen Kode Sumber

Navigasi lengkap seluruh berkas dan modul pada repositori proyek **IBC Center**:

```
IBC_Center/
│
├── 📄 DOKUMEN SPESIFIKASI, DESAIN & AUDIT (ROOT)
│   ├── Project.md                             <-- Dokumen Spesifikasi, Arsitektur, Workflow & Tech Stack Utama ini
│   ├── implementasi_CRUD.md                   <-- Panduan teknis implementasi Master Produk & Alokasi Tangki
│   ├── implementasi_prev.md                   <-- Panduan bertahap fitur riwayat produk sebelumnya (prev_item_code)
│   ├── PLANNING_PREV.md                       <-- Dokumen proposal & investigasi teknis SCADA untuk prev_item_code
│   ├── FIXED_IBC.md                           <-- Panduan referensi teknis perbaikan bug kode (Before vs After)
│   ├── FIXED_.md                              <-- Catatan perbaikan tambahan sistem
│   ├── BUG REPORT IBC.md                      <-- Laporan komprehensif audit sistem & 21 temuan defect (CSV/GxP)
│   ├── HASIL.md                               <-- Catatan hasil pengujian dan verifikasi lapangan
│   ├── README.md                              <-- Dokumentasi ringkas pengenalan repositori
│   ├── URS - IBC Center.pdf                   <-- Dokumen resmi URS No: URS3-25-SFT-PR-002 (22 Mei 2025)
│   ├── 6_Addendum URS_IBC CENTER.pdf          <-- Dokumen resmi Addendum URS No: URS3-25-SFT-PR-002 Add-1 (28 Jan 2026)
│   ├── urs_rank_pages.txt                     <-- Ekstraksi teks halaman referensi URS untuk ranking antrian
│   ├── urs_usage_pages.txt                    <-- Ekstraksi teks halaman referensi URS untuk usage & cleaning
│   ├── ibc_center_backup.sql                  <-- Backup database komprehensif Postgres (991 MB)
│   ├── users_backup.sql                       <-- Backup data tabel users & role permissions
│   ├── start-ibc-center.bat                   <-- Script batch Windows untuk menjalankan 4 service sekaligus
│   ├── go.mod                                 <-- Go module definition level root
│   ├── go.work                                <-- Go workspace menghubungkan api & ibc-center-fetch
│   ├── go.work.sum                            <-- Checksum dependensi Go workspace
│   └── .gitignore                             <-- Aturan pengabaian file Git
│
├── 📂 api/                                    <-- Backend API Service (Golang Fiber v2 - Port: 8000)
│   ├── .env                                   <-- Konfigurasi environment (DB URL, Port, JWT Secret)
│   ├── Dockerfile                             <-- Konfigurasi build container image backend API
│   ├── go.mod                                 <-- Daftar dependensi library Go (Fiber, PGX, JWT, Excelize)
│   ├── go.sum                                 <-- Checksum verifikasi integritas dependensi library Go
│   │
│   ├── cmd/                                   <-- Executable Entry Points
│   │   ├── server/
│   │   │   └── main.go                        <-- Titik masuk utama (entry point) backend server API
│   │   └── hash/
│   │       └── main.go                        <-- Perkakas CLI untuk generate hash password Bcrypt manual
│   │
│   ├── internal/                              <-- Private Application Code
│   │   ├── auth/                              <-- Komponen Autentikasi & Keamanan Kredensial
│   │   │   ├── bcrypt.go                      <-- Hashing password dan verifikasi hash Bcrypt
│   │   │   └── jwt.go                         <-- Pembangkitan token JWT, verifikasi klaim, & refresh token
│   │   │
│   │   ├── config/                            <-- Manajemen Konfigurasi
│   │   │   └── config.go                      <-- Loader variabel environment (.env) ke Go struct
│   │   │
│   │   ├── db/                                <-- Konektivitas Basis Data
│   │   │   └── pool.go                        <-- Pengelola koneksi PostgreSQL connection pool (pgxpool)
│   │   │
│   │   ├── http/                              <-- HTTP Handlers, Routers & Middleware (Lengkap)
│   │   │   ├── router.go                      <-- Inisialisasi rute API v1, CORS, group routes & error handler
│   │   │   ├── middleware.go                  <-- Middleware global (CORS config, context logger, error catcher)
│   │   │   ├── role.go                        <-- Guard middleware RBAC (requireAdmin, requireEditor)
│   │   │   ├── authz.go                       <-- Middleware validasi klaim JWT dan autentikasi token
│   │   │   ├── auth_handlers.go               <-- Handler login, refresh token, logout, dan endpoint /auth/me
│   │   │   ├── admin_user.go                  <-- Handler manajemen pengguna (ListUsers, CreateUser, UpdateStatus)
│   │   │   ├── ibc_handlers.go                <-- Handler utama (Usage, Cleaning, Dashboard, Swab, Unavail, Clean State)
│   │   │   ├── ibc_total_manufacture.go       <-- Handler endpoint GET /ibc/ibc-total untuk total tangki terdaftar
│   │   │   ├── audit_handlers.go              <-- Handler audit trail (ListAuditTrail, GetDetail, ExportAuditTrail CSV)
│   │   │   ├── audit_helpers.go               <-- Helper logAudit untuk mencatat aktivitas pengguna secara otomatis
│   │   │   ├── hub.go                         <-- SSE (Server-Sent Events) PubSub Hub & background heartbeat ticker
│   │   │   ├── product_handlers.go            <-- Handler CRUD Master Data Produk & parameter campaign (List, Create, Update, Discontinue)
│   │   │   └── allocation_handlers.go         <-- Handler penugasan alokasi produk ke tangki oleh supervisor & unallocate
│   │   │
│   │   ├── ibc/                               <-- Domain Service & In-Memory Store IBC
│   │   │   ├── parser.go                      <-- Parser data telemetri tangki dan normalisasi tipe data
│   │   │   ├── store.go                       <-- Penyimpanan in-memory state tangki dan caching
│   │   │   └── watcher.go                     <-- Background watcher pendeteksi perubahan status tangki
│   │   │
│   │   ├── model/                             <-- Data Transfer Objects & Domain Models
│   │   │   ├── dashboard.go                   <-- Model struct metrik kartu Dashboard & visualisasi distribusi
│   │   │   ├── user.go                        <-- Model struct User, JWT Claims, dan atribut profil
│   │   │   ├── product.go                     <-- Model struct Master Produk, request DTO, & parameter campaign
│   │   │   └── allocation.go                  <-- Model struct penugasan alokasi tangki oleh supervisor & request DTO
│   │   │
│   │   └── repo/                              <-- Data Access Layer (Direct SQL via PGX)
│   │       ├── user_repo.go                   <-- Repository kueri SQL pengguna, verifikasi login, & pemetaan role
│   │       ├── product_repo.go                <-- Repository kueri SQL master produk & formula
│   │       └── allocation_repo.go             <-- Repository kueri SQL alokasi penugasan tangki & sinkronisasi realtime
│   │
│   └── tools/                                 <-- Script Utilitas Tambahan
│       ├── import_users.go                    <-- Script batch import akun pengguna dari file data ke PostgreSQL
│       └── test_db.go                         <-- Script verifikasi dan pengujian konektivitas pgxpool ke database
│
├── 📂 ibc-center-fetch/                       <-- Background Worker Daemon (Penarik Data SCADA)
│   ├── .env                                   <-- Konfigurasi koneksi SCADA Batch Reporter & Database
│   ├── go.mod                                 <-- Dependensi Go untuk worker fetcher
│   ├── go.sum                                 <-- Checksum dependensi worker
│   ├── main.go                                <-- Loop daemon scheduler (10-15s), token rotation, & upsert DB
│   └── parser.go                              <-- Parser payload JSON respons API SCADA Batch Reporter
│
├── 📂 web/                                    <-- Frontend Web Application (React 18 + Vite - Port: 5173)
│   ├── .env                                   <-- Konfigurasi endpoint API backend (VITE_API_URL)
│   ├── .gitignore                             <-- Aturan pengabaian file Git frontend (node_modules, dist)
│   ├── README.md                              <-- Panduan ringkas setup frontend React
│   ├── index.html                             <-- Template HTML utama tempat mounting React root
│   ├── package.json                           <-- Definisi dependensi npm (React, Recharts, Lucide, Axios)
│   ├── package-lock.json                      <-- Kunci versi pohon dependensi npm
│   ├── vite.config.ts                         <-- Konfigurasi bundler Vite, proxy API, & HMR
│   ├── tsconfig.json                          <-- Konfigurasi compiler TypeScript root
│   ├── tsconfig.app.json                      <-- Konfigurasi TypeScript untuk bundle aplikasi
│   ├── tsconfig.node.json                     <-- Konfigurasi TypeScript untuk lingkungan Node/Vite
│   ├── eslint.config.js                       <-- Konfigurasi linter kode JavaScript/TypeScript
│   │
│   ├── public/                                <-- Static Web Assets
│   │   ├── bg.jpg                             <-- Gambar latar belakang halaman login
│   │   ├── logo-btj.jpg                       <-- Logo resmi PT. Bintang Toedjoe (header shell)
│   │   ├── logo-btj1.jpg                      <-- Logo alternatif PT. Bintang Toedjoe
│   │   └── vite.svg                           <-- Ikon default Vite
│   │
│   └── src/                                   <-- Application Source Code
│       ├── main.tsx                           <-- Titik masuk mounting React DOM ke index.html
│       ├── App.tsx                            <-- Router utama aplikasi (React Router DOM) & private routes
│       ├── App.css                            <-- Styling layout dasar aplikasi
│       ├── index.css                          <-- Global stylesheet, font, reset, & variabel CSS design system
│       ├── vite-env.d.ts                      <-- Deklarasi tipe lingkungan Vite
│       │
│       ├── assets/                            <-- Komponen asset grafis
│       │   └── react.svg                      <-- Asset logo React
│       │
│       ├── auth/                              <-- Manajemen State Autentikasi Pengguna
│       │   └── AuthContext.tsx                <-- React Context untuk login, logout, user info & token session
│       │
│       ├── components/                        <-- Komponen UI Bersama (Reusable Components)
│       │   ├── Shell.tsx                      <-- Layout Shell induk (Navbar, Sidebar, Header, Realtime WIB Clock)
│       │   ├── shell.css                      <-- Styling khusus untuk Shell layout dan navigasi
│       │   └── AdminRoute.tsx                 <-- Route guard pelindung halaman khusus role administrator
│       │
│       ├── hooks/                             <-- Custom React Hooks
│       │   └── useWIBClock.ts                 <-- Hook timer jam & tanggal real-time zona waktu WIB (UTC+7)
│       │
│       ├── lib/                               <-- Utility Libraries & API Clients
│       │   ├── http.ts                        <-- Axios instance terkonfigurasi dengan interceptor JWT token
│       │   ├── api.ts                         <-- Kumpulan helper fungsi pemanggilan API
│       │   ├── adminApi.ts                    <-- API client khusus modul Admin (User Management & Audit Trail)
│       │   ├── constants.ts                   <-- Konstanta fallback produk campaign & minor exceptions
│       │   └── productApi.ts                  <-- API client Axios untuk CRUD Master Data Produk & Alokasi Tangki
│       │
│       └── pages/                             <-- Halaman Utama Aplikasi & Styling Terkait
│           ├── Dashboard.tsx                  <-- Halaman Dashboard Eksekutif (Status cards, Donut chart, Wash list)
│           ├── IBCUsage.tsx                   <-- Halaman Monitoring IBC Usage (Rank, Usage time, Swab, Unavail, 3-action buttons, Alokasi)
│           ├── ibc-usage.css                  <-- Styling untuk tabel, badge warna, 3 tombol aksi, dan modal di Usage & Cleaning
│           ├── CleaningIBC.tsx                <-- Halaman Monitoring Cleaning IBC (Wash/Wait, Clean hold, Prev item)
│           ├── User.tsx                       <-- Halaman Manajemen Pengguna (Add user, list, enable/disable access)
│           ├── Audit.tsx                      <-- Halaman Audit Trail (Pencarian, filter tanggal, detail diff, ekspor CSV)
│           ├── audit.css                      <-- Styling khusus untuk tabel log audit trail dan filter tanggal
│           ├── Login.tsx                      <-- Halaman Login pengguna dengan animasi dan validasi kredensial
│           ├── login.css                      <-- Styling form login dan background card
│           ├── MasterProducts.tsx             <-- Halaman CRUD Master Data Produk & Parameter Campaign (List, Create, Edit, Discontinue)
│           └── master-products.css            <-- Styling khusus katalog master produk, status cards, color picker, dan modal form
│
├── 📂 data/                                   <-- Data Referensi Pabrik & Sampel Telemetri
│   ├── API Batch Reporter.csv                 <-- Sampel dump data riil payload SCADA Batch Reporter
│   ├── User Login.xlsx                        <-- Data acuan daftar nama pengguna dan kredensial pabrik
│   └── ibc/
│       └── IBC Tank List - 2025-09-11 08_44_53.xlsx <-- Master data inventaris seluruh nomor fisik tangki IBC
│
└── 📂 deploy/                                 <-- Deployment, Docker & Migrasi Basis Data
    ├── docker-compose.yml                     <-- Konfigurasi container Docker PostgreSQL (Port: 5432)
    └── db/                                    <-- Skrip Migrasi SQL DDL Terurut
        ├── 001_users.sql                      <-- DDL tabel users & inisialisasi akun administrator default
        ├── 002_integrations_tokens.sql        <-- DDL tabel integration_tokens untuk OAuth2 token SCADA
        ├── 003_audit_trail.sql                <-- DDL tabel audit_trail (ALCOA compliant dengan tipe data JSONB)
        ├── 004_prev_item_code.sql             <-- DDL alter table penambahan kolom prev_item_code
        └── 005_master_products.sql            <-- DDL master_products, seeding 13 produk, tabel ibc_allocations & alter ibc_usage_current
```

---

## 13. Glosarium & Definisi Istilah

| Istilah / Akronim | Kepanjangan / Definisi Resmi |
| :--- | :--- |
| **IBC** | *Intermediate Bulk Container*: Wadah berstandar industri farmasi berkapasitas besar untuk menampung dan memindahkan material ruah. |
| **SCADA** | *Supervisory Control and Data Acquisition*: Sistem kontrol industri pengawas proses otomatisasi mesin pabrik. |
| **HMI** | *Human-Machine Interface*: Panel layar interaksi fisik antara operator dengan mesin di area produksi. |
| **Moduwash** | Mesin pencucian tangki IBC otomatis berbasis resep dan siklus pembilasan tervalidasi. |
| **CPOB** | Cara Pembuatan Obat yang Baik (standar regulasi BPOM RI untuk manufaktur farmasi / GMP). |
| **CSV** | *Computerized System Validation*: Proses pembuktian terوثiq bahwa sistem komputer bekerja sesuai spesifikasi pengguna dan aturan mutu. |
| **GAMP 5** | *Good Automated Manufacturing Practice*: Panduan internasional berbasis risiko untuk validasi sistem otomasi farmasi. |
| **ALCOA** | Prinsip integritas data mutu: *Attributable, Legible, Contemporaneous, Original, Accurate*. |
| **Clean Hold Time** | Batas maksimal waktu tangki yang telah dicuci bersih diperbolehkan disimpan di gudang sebelum harus dicuci kembali (maks. 14 hari). |
| **Usage Time** | Durasi pemakaian tangki sejak pertama kali diisi material hingga proses batching selesai (maks. 5 hari untuk produk campaign). |
| **Tack Time** | Waktu yang dibutuhkan untuk menyelesaikan siklus proses operasional tertentu. |
| **Cross-Contamination**| Kontaminasi silang: Pencemaran bahan obat oleh formula atau partikel material lain dari proses sebelumnya. |
| **Swab Test** | Pengujian usap mikrobiologi atau residu kimia pada permukaan tangki IBC untuk verifikasi kebersihan. |
| **RBAC** | *Role-Based Access Control*: Pembatasan hak akses sistem berdasarkan fungsi jabatan pengguna. |
| **SSE** | *Server-Sent Events*: Teknologi streaming data satu arah dari server ke browser secara real-time via HTTP. |

---

*Dokumen ini disusun dan distandarisasi untuk menjadi acuan resmi pengembangan, pengujian validasi (CSV), operasional, dan pemeliharaan produk perangkat lunak **IBC Center** di PT. Bintang Toedjoe.*
