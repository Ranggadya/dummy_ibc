# HASIL PERBAIKAN BUG 1-10 (Kecuali 5 & 6)

Dokumen ini merangkum perbaikan teknis yang telah diimplementasikan pada sistem IBC Center. Penjelasan dibagi per BUG, mencakup permasalahan utama, cara penyelesaiannya dari sisi teknis, serta ringkasan yang mudah dipahami oleh pengguna operasional.

---

## BUG 1: Inversi Logika `needsWash` & Format Tampilan Clean Hold Time
- **File Target**: `web/src/pages/CleaningIBC.tsx`
- **Masalah**: 
  1. Terjadi kesalahan logika di mana tangki yang bermuatan justru ditandai peringatan *Wash* (merah), sedangkan tangki yang kosong ditandai peringatan *Wait* (kuning).
  2. Durasi *Clean Hold Time* salah ditampilkan untuk tangki yang sedang berada dalam masa produksi/kotor.
- **Cara Memperbaiki**: 
  - Logika pada fungsi `needsWash` dibenahi dengan melakukan pengecekan `item_code` sesuai matriks produk campaign dan non-campaign. Tangki dengan sisa muatan (berat $>0$) kini tidak akan secara keliru menyuruh pencucian.
  - Tampilan `<CleanHoldBadge>` ditambahkan dengan validasi ekstra (`status === 'empty'` dan berat $\le 0.05$). Tangki yang sedang dalam proses tipping atau kotor akan selalu menampilkan indikator strip (`-`), tidak memunculkan durasi yang tidak relevan.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sebelumnya, sistem terbalik dalam memberikan peringatan: tangki yang masih ada isinya malah disuruh cuci, sedangkan yang kosong malah disuruh menunggu. Selain itu, tangki yang sedang dipakai produksi malah memunculkan waktu masa simpan bersih (Clean Hold Time) yang seharusnya tidak ada. Kini, sistem sudah pintar mengenali tangki mana yang benar-benar kosong dan butuh dicuci berdasarkan jenis produknya. Tampilan masa simpan juga hanya akan muncul untuk tangki yang benar-benar sudah bersih dan sedang disimpan, sehingga layar lebih rapi dan tidak membingungkan operator di lapangan.

---

## BUG 2: Timestamp Clean Hold Time Tidak Direset (`syncCleanState`)
- **File Target**: `api/internal/http/ibc_handlers.go`
- **Masalah**: Fungsi `syncCleanState` tidak menghapus (`NULL`) rekaman timestamp *clean hold time* di database ketika status tangki berubah dari bersih (`Clean`) menjadi kotor (`Dirty`) atau dipakai berproduksi. Akibatnya, durasi masa simpan seolah berjalan ratusan hari.
- **Cara Memperbaiki**: 
  - Query sinkronisasi (upsert) PostgreSQL dimodifikasi dengan penambahan *Guard Rules* (`KASUS 1`). Saat sebuah tangki bertransisi ke status kotor (`dirty`) ATAU muatan bertambah ($w > 0.05$ kg) ATAU memasuki status produksi (seperti `Batched`, `Discharging`), `cleaned_at_derived` akan secara eksplisit dipaksa menjadi `NULL`.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Dulu, ketika sebuah tangki selesai dicuci, sistem mencatat waktu cucinya. Namun anehnya, saat tangki itu dipakai lagi untuk produksi dan menjadi kotor, catatan waktu cuci tersebut tidak dihapus. Akibatnya, sistem mengira tangki itu sudah disimpan dalam keadaan bersih selama berhari-hari, padahal sedang dipakai. Sekarang, sistem otomatis menghapus catatan masa simpan tersebut begitu tangki mulai diisi bahan atau masuk ke area produksi. Jadi, perhitungan masa simpan tangki selalu akurat dan mulai dari nol lagi setelah dicuci.

---

## BUG 3: Kalkulasi Clean Hold Time Mengabaikan Status Kebersihan
- **File Target**: `api/internal/http/ibc_handlers.go`
- **Masalah**: Di endpoint API `/api/v1/ibc/cleaning`, query untuk menghitung `clean_hold_secs` dikalkulasikan secara mentah (raw diff time) bagi seluruh tangki yang memiliki record *timestamp*. Query ini mengabaikan fakta apakah tangki sedang dipakai, kosong, atau sudah kotor.
- **Cara Memperbaiki**: 
  - Query SQL pada handler *Cleaning* diperbarui dengan penambahan *constraint filter* berlapis di blok `CASE`. Durasi Clean Hold kini HANYA dikalkulasikan jika seluruh syarat ini terpenuhi: tangki berstatus `clean`, berstatus `empty` (di penyimpanan), `item_code` kosong, dan berat $\le 0.05$ kg. Kondisi lainnya otomatis mengembalikan timer `NULL`.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Mirip dengan permasalahan sebelumnya, halaman Cleaning dulu sering menampilkan angka durasi masa simpan yang aneh (bisa ratusan hari) untuk tangki yang jelas-jelas kotor atau sedang dipakai beroperasi. Ini karena sistem hanya menghitung selisih waktu secara buta. Dengan perbaikan ini, sistem memastikan durasi masa simpan HANYA dihitung dan ditampilkan jika tangki benar-benar dalam keadaan bersih (Clean), diletakkan di ruang penyimpanan (Empty), dan benar-benar kosong dari muatan. Jika tidak memenuhi syarat tersebut, durasi tidak akan ditampilkan (muncul tanda strip), mencegah kebingungan pengguna.

---

## BUG 4: Auto-Dirty untuk Tangki yang Melewati Batas 14 Hari
- **File Target**: `api/internal/http/ibc_handlers.go`
- **Masalah**: Tangki bersih yang belum sempat dipakai dan disimpan lebih dari 14 hari tidak diubah wujud status kebersihannya menjadi `'Dirty'`. Meskipun flag `within_14_days` menampilkan `false`, regulasi CPOB mewajibkan status di-reset sehingga tangki dicuci ulang.
- **Cara Memperbaiki**: 
  - Menambahkan pengecekan *Auto-Dirty Rule* di endpoint list *Cleaning*. Jika hasil ekstrak durasi `CleanHoldSec` melebihi $14 \times 24 \times 3600$ detik (14 hari), maka handler Go secara langsung meng-override status `Cleaned` menjadi `Dirty` ke interface, dan memicu query asinkron/sinkron `UPDATE ibc_clean_state` yang menjadikan perubahan ini persisten di database.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sesuai aturan industri kebersihan produksi (GMP/CPOB), tangki yang sudah dicuci bersih namun didiamkan di gudang selama lebih dari 14 hari tanpa dipakai, otomatis dianggap kotor (kadaluarsa kebersihannya) dan wajib dicuci ulang. Sebelumnya, sistem hanya memberi peringatan batas waktu terlewati, tapi tidak mengubah status fisiknya di sistem. Kini, sistem sudah pintar: begitu lewat 14 hari, status tangki otomatis berubah paksa menjadi "Kotor" (Dirty) di seluruh bagian aplikasi. Ini memastikan kepatuhan kualitas pabrik tetap terjaga tanpa campur tangan manual.

---

## BUG 7: Kartu Dashboard Clean Hold Summary & Usage Notification Menggelembung
- **File Target**: `api/internal/http/ibc_handlers.go`
- **Masalah**: 
  1. Kartu ringkasan *Need Wash* dan *Clean Hold > 14* pada halaman Dashboard memasukkan tangki yang sebenarnya sedang dipakai berproduksi ke dalam jumlah hitungannya (menggelembung/alarm palsu).
  2. Status *Ready to Use* untuk daftar tangki salah mengklasifikasikan produk non-campaign karena *usageRows* tidak menarik atribut `item_code`.
- **Cara Memperbaiki**: 
  - Menambahkan pembatasan variabel `isIdle` ($w \le 0.05$ kg) dan *filter status 'empty'* di logic loop `cleanRows` fungsi `Dashboard()`. Hitungan *Need Wash* dan *Clean Hold > 14* tidak lagi bocor.
  - Memodifikasi query `usageRows` di `Dashboard()` agar mengambil parameter `item_code`, serta meneruskan value tersebut saat memanggil helper `deriveNotification(cleaned, status, weight, itemCode)` sehingga konsisten dengan Matriks Campaign.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sebelumnya, angka di halaman utama (Dashboard) seringkali kurang tepat. Misalnya, indikator "Perlu Dicuci" menampilkan jumlah yang terlalu banyak karena tangki yang sedang aktif beroperasi di pabrik ikut dihitung. Selain itu, beberapa tangki yang baru selesai memproses produk yang wajib cuci (non-campaign) malah berstatus "Siap Pakai" (Ready to Use). Sekarang, kartu Dashboard jauh lebih akurat karena sudah memisahkan tangki yang sedang bekerja dan tangki yang sedang menganggur. Dashboard juga sudah patuh terhadap aturan produk mana yang boleh langsung dipakai ulang (campaign) dan mana yang wajib dicuci dulu.

---

## BUG 8: Drift Timer pada Durasi Usage (Live Clock)
- **File Target**: `web/src/pages/IBCUsage.tsx`
- **Masalah**: Nilai penambahan interval untuk memajukan detik secara live (durasi usage) ditumpuk menggunakan increment state `tick` yang tidak pernah di-reset ketika sistem me-refresh data (SSE reload). Hal ini menyebabkan *Drift Timer* ekstrem (durasi berjalan terlalu cepat dari aslinya).
- **Cara Memperbaiki**: 
  - Mengubah cara berjalannya timer menjadi standar penyesuaian delta. Menambahkan baseline waktu presisi `fetchedAt` (menggunakan `Date.now()`). Saat fungsi render menghitung *live secs*, yang ditambah adalah *offset* `(Date.now() - fetchedAt) / 1000` dari database aslinya, sehingga bebas *drift timer* walaupun layar di-refresh terus-menerus.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Di halaman pemantauan (Usage), terdapat jam berjalan (live clock) yang menunjukkan sudah berapa lama sebuah tangki digunakan secara terus-menerus. Sebelumnya, jam ini sering "berjalan lebih cepat" dari kenyataan. Semakin lama halaman dibuka atau sistem menyegarkan data, detiknya makin melompat tak beraturan. Kami telah memperbaiki mesin penggerak jam ini sehingga sekarang jam berjalan sangat presisi dan akurat layaknya stopwatch asli, tidak peduli seberapa sering halaman diperbarui.

---

## BUG 9: Persistensi Update Reset Swab Flag
- **File Target**: `api/internal/http/ibc_handlers.go` & `web/src/pages/IBCUsage.tsx`
- **Masalah**: Saat tangki selesai diverifikasi swab oleh QC dan masuk kembali ke lantai produksi (diisi material, $w > 0$), flag Swab Lab diubah kembali ke status `'N'` **hanya** dalam memori virtual response JSON browser, tetapi status aslinya di tabel PostgreSQL tetap `'Y'`. 
- **Cara Memperbaiki**: 
  - Menulis dan mengimplementasikan fungsi baru `persistSwabReset`. Di saat iterasi endpoint `Usage()`, jika tangki terdeteksi ada flag Swab `Y` padahal tangki tersebut sudah bermuatan lebih dari 0.05 kg, maka backend secara tegas menjalankan SQL `UPDATE ibc_action_state SET swab_flag = 'N'` untuk menghilangkan *zombie state* tersebut dari database.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Tangki yang sudah melewati pengujian laboratorium (Swab QC) memiliki tanda khusus. Harusnya, tanda khusus ini otomatis hilang ketika tangki tersebut kembali digunakan untuk produksi. Sebelumnya, sistem hanya "berpura-pura" menghilangkan tanda tersebut di layar sementara, tetapi di dalam catatan utama (database) tanda tersebut masih ada. Begitu tangki kosong lagi, tandanya muncul kembali layaknya status "zombie". Perbaikan ini memastikan bahwa tanda pengujian laboratorium benar-benar dihapus bersih dari sistem hingga ke akarnya saat tangki digunakan kembali untuk proses produksi.

---

## BUG 10: Status deriveNotification Mengabaikan Aturan Non-Campaign
- **File Target**: `api/internal/http/ibc_handlers.go`
- **Masalah**: Helper utama perubah wujud status yakni `deriveNotification`, memberikan label *Ready to Use* pada seluruh tangki berstatus `Discharged` selama wujudnya bersih. Aturan ini sangat salah karena produk berlabel Non-Campaign diwajibkan untuk di-*Wash* sesudah `Discharged`.
- **Cara Memperbaiki**: 
  - Mewajibkan penyertaan parameter `itemCode *string` dalam fungsi `deriveNotification`. Kemudian menambahkan helper boolean `isCampaignCode()`. Saat `status == "discharged"`, program akan memeriksa apakah produk termasuk kelompok Campaign (`PEBJ3`, `PEBJ4`, dll.). Jika True maka diberikan *Ready to Use*, tapi jika False dipaksa menjadi *Not OK* (perlu cuci).
  - Melakukan *upgrade* seluruh call stack pemanggil (di endpoint `Usage()` dan `Dashboard()`) untuk memasukkan iterasi `itemCode`.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sistem memiliki penentu status otomatis. Sebelumnya, modul ini menganggap *semua* tangki yang isinya sudah habis dituangkan (Discharged) sebagai "Siap Pakai" (Ready to Use), asalkan sebelum dipakai ia berstatus bersih. Padahal, hanya produk khusus (Campaign) yang boleh langsung dipakai ulang tanpa cuci. Produk biasa (Non-Campaign) *wajib* dicuci terlebih dahulu sebelum bisa dipakai untuk produk lain. Sistem kini sudah dilatih untuk mengenali nama produknya; ia akan meloloskan produk Campaign sebagai "Siap Pakai", dan langsung memerintahkan produk biasa ke status "Tidak OK" (Not OK) agar dicuci.

---

## BUG 6: Hardcode URL API di Dashboard
- **File Target**: `web/src/pages/Dashboard.tsx`
- **Masalah**: Pengambilan data grafik di halaman Dashboard gagal dimuat saat aplikasi diakses dari perangkat lain karena URL API masih dikunci (hardcode) ke satu alamat IP lokal spesifik.
- **Cara Memperbaiki**: 
  - Mengubah fungsi `fetch()` mentah yang berisi string hardcode IP menjadi pemanggilan dari *instance HTTP client* (`api.get`) terpusat yang secara dinamis menyesuaikan tujuan permintaan (request) berdasarkan environment (`VITE_API_URL`).

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sebelumnya, jika Anda membuka Dashboard dari komputer selain server utama atau dari jaringan berbeda, data grafik tidak mau muncul karena aplikasi memaksakan diri mencari data ke alamat spesifik. Sekarang, aplikasi sudah otomatis mengenali alamat server secara fleksibel, sehingga Dashboard dapat diakses dari perangkat manapun dengan lancar.

---

## BUG 13: Ekspor CSV Audit Trail Hanya Mengunduh Sebagian Data
- **File Target**: `web/src/pages/Audit.tsx` & `api/internal/http/audit_handlers.go`
- **Masalah**: Fitur *Export CSV* di halaman Audit Trail di frontend hanya mengambil isi tabel dari halaman yang saat ini sedang aktif dilihat, tidak secara utuh mengunduh semua data riwayat dari server.
- **Cara Memperbaiki**: 
  - Backend membuat endpoint khusus (`ExportAuditTrail`) yang merangkai hasil *query* (tanpa batas limit halaman) langsung ke dalam format stream CSV murni (`SetBodyStreamWriter`). Frontend diubah agar memanggil endpoint baru ini dengan mengembalikan tipe *blob*.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Di halaman Audit Trail (Riwayat Aktivitas), saat Anda menekan tombol "Export CSV", sebelumnya file Excel yang terunduh hanya berisi segelintir baris aktivitas (hanya apa yang terlihat di layar saat itu). Setelah perbaikan ini, tombol ekspor akan secara otomatis memerintahkan server pusat untuk menarik dan mengemas *semua* riwayat aktivitas yang Anda saring tanpa ada yang terlewat.

---

## BUG 14: Filter Rentang Waktu (Akhir Tanggal) Terpotong di Tengah Malam
- **File Target**: `api/internal/http/audit_handlers.go`
- **Masalah**: Ketika memfilter *Audit Trail* dengan batas *Date To* (Tanggal Akhir), sistem mengonversi input hari (`YYYY-MM-DD`) menjadi jam `00:00:00`. Akibatnya, kejadian yang terekam pada hari tersebut (dari pagi hingga malam) terlewat.
- **Cara Memperbaiki**: 
  - Menuliskan parser waktu tambahan `parseAuditTimeEndOfDay` yang secara otomatis menambahkan durasi `23:59:59.999` kepada parameter `date_to`, memastikan bahwa *query SQL <= date_to* memasukkan seluruh kejadian hingga satu milidetik sebelum hari berganti.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Saat Anda mencari riwayat aktivitas hingga tanggal 15, dulu sistem hanya akan mencari data sampai tanggal 15 tepat jam 12 malam teng (00:00). Sistem kini telah diajarkan bahwa "hingga tanggal 15" berarti sampai pukul 23:59 malam. Jadi seluruh kejadian di hari pencarian tersebut pasti akan muncul dengan lengkap.

---

## BUG 16: Kesalahan Urutan & Penomoran Prioritas IBC Tank
- **File Target**: `api/internal/http/ibc_handlers.go`
- **Masalah**: Pengelompokan (Rank) dan urutan tabel tidak sesuai kaidah dokumen URS di mana tangki berwujud *Discharged Campaign* seharusnya menempati prioritas No.1 teratas, disusul tangki *Empty* (No.2), dsb. Selain itu, angka Rank tidak keluar dengan semestinya.
- **Cara Memperbaiki**: 
  - Merombak total SQL *Common Table Expression (CTE)* endpoint `Usage()`. Menyisipkan grup hierarki (`grp 1, 2, 3`) menggunakan *Single Source of Truth* `campaignCodesSQL`. *Rank number* kemudian dieksekusi dengan fungsi agregasi jendela `ROW_NUMBER() OVER (...)` secara elegan.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Tabel pemantauan tangki IBC (Usage) memiliki aturan ketat mengenai siapa yang harus tampil paling atas: Tangki produk khusus (Campaign) yang baru dikosongkan (Discharged) harus berada di barisan teratas dengan nomor urut, agar segera dipakai lagi tanpa perlu cuci. Sayangnya, sebelumnya urutan ini mengacak dan nomor peringatannya tidak keluar. Kini, tabel telah ditata rapi secara otomatis dan memprioritaskan tangki-tangki penting di deretan teratas sesuai panduan resmi pabrik.

---

## BUG 17: Sinkronisasi Aturan Campaign (Timer Usage Time)
- **File Target**: `web/src/pages/IBCUsage.tsx`
- **Masalah**: Deteksi tipe produk *Campaign* di tampilan depan (Frontend) dikunci hanya pada sebagian produk (`PEBJ3`, `PBSJ1`). Tangki dengan produk campaign baru lainnya tidak memperoleh indikator waktu pemakaian berwarna hijau.
- **Cara Memperbaiki**: 
  - Mencabut aturan *Regex* usang dan menggantinya dengan memanggil *Set Object* terpusat `CAMPAIGN_CODES` dan `MINOR_CAMPAIGN_CODES` yang didaftarkan dalam `lib/constants.ts`.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Produk khusus (Campaign) memiliki jam digital berwarna hijau pada tabel yang menandakan batas kedaluwarsa 5 hari berturut-turut. Sebelumnya, beberapa produk khusus jenis baru tidak memunculkan jam ini karena sistem layar lupa mengenali kodenya. Sekarang, pusat identitas kode telah diseragamkan dengan server utama, sehingga setiap tipe produk khusus otomatis menyala jam hijau-nya secara akurat.

---

## BUG 18: Teks Form Filter Audit Tidak Kelihatan (Kontras Warna & Kalender)
- **File Target**: `web/src/pages/audit.css` & `web/src/pages/Audit.tsx`
- **Masalah**: Kotak isian pencarian dan pemilihan tanggal di halaman Audit mewarisi warna *font* putih terang dari gaya dasar situs (Dark Mode), yang menimpa latar belakang kotak isian yang putih murni. Teks pencarian lenyap ditelan warna putih. *Icon* kalender pun ikut menghilang.
- **Cara Memperbaiki**: 
  - Menetapkan gaya eksplisit `color: #111827` (hitam tajam) dan memaksa sifat tema terang (`color-scheme: light`) pada elemen input kalender `type="date"` di berkas `.audit-field`.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Di halaman Audit, ketika Anda mengetikkan nama pegawai di kotak pencarian, tulisannya seolah-olah lenyap karena hurufnya berwarna putih berbaur dengan kotak yang juga putih. Lambang kalender tanggalan pun ikutan sirna. Setelah perbaikan visual ini, tulisan Anda akan muncul dengan warna hitam tegas yang enak dibaca dan pemilih kalender tampil sempurna, sehingga pemakaian sistem menjadi jauh lebih nyaman.

---

## BUG 11: Menu Akses Pengguna Diblokir untuk Operator (RBAC)
- **File Target**: `api/internal/http/router.go`
- **Masalah**: Hak akses untuk melihat daftar akun pengguna (User List) terkunci sepenuhnya hanya untuk level Administrator. Akibatnya, saat pengguna level Operator atau "All Users" mencoba membuka menu tersebut, mereka mendapatkan *error* `403 Forbidden` (akses ditolak).
- **Cara Memperbaiki**: 
  - Memisahkan rute (endpoint) `GET /admin/users` agar keluar dari grup *middleware* `requireAdmin` (yang sekarang dinamakan `adminOnly`). Kini, endpoint tersebut hanya mensyaratkan autentikasi standar (sudah *login*), sehingga seluruh pengguna terdaftar dapat melihat daftar list (*View access*). Hak manipulasi data seperti tambah pengguna (POST) dan ubah status (PATCH) tetap dikunci secara eksklusif untuk grup admin.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Berdasarkan aturan sistem terbaru, pegawai biasa (Operator) diizinkan untuk *melihat* daftar akun siapa saja yang terdaftar di aplikasi (tanpa bisa mengubah atau menghapusnya). Sebelumnya, aplikasi terlalu ketat dan langsung memblokir pegawai biasa yang mencoba melihat daftar tersebut. Sekarang gembok akses sudah dibuka khusus untuk mode "melihat" saja, sementara tombol penambahan akun tetap dijaga ketat untuk level Administrator.

---

## BUG 12: Pemetaan Role Mengabaikan Area Khusus (Moduwash & Clean Room)
- **File Target**: `api/internal/repo/user_repo.go`
- **Masalah**: Sistem pendaftaran pengguna memiliki logika penentuan hak akses (*role*) otomatis berdasarkan divisi/area. Namun, divisi `moduwash`, `cr`, dan `clean room` belum terdaftar di kamus sistem, sehingga pegawai dari area tersebut justru dimasukkan ke level standar (`all_users`) alih-alih level `operator`.
- **Cara Memperbaiki**: 
  - Memperbarui percabangan logika (*switch-case*) pada fungsi `mapRoleFromArea` untuk menyertakan string `"moduwash"`, `"cr"`, dan `"clean room"` agar mengembalikan *role* sebagai `"operator"`.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Saat mendaftarkan akun baru, tingkat hak akses pegawai ditentukan otomatis dari asal wilayah kerjanya. Sayangnya, sistem sebelumnya belum mengenali nama area seperti "Moduwash" dan "CR (Clean Room)", sehingga pegawai dari sana tidak mendapatkan tombol dan menu kerja selayaknya operator mesin. Kamus nama area sistem kini sudah diperbarui, sehingga mesin dapat mengenali dan memberikan hak akses operator kepada pegawai Moduwash & Clean Room secara otomatis.

---

## BUG 15: Aksi Keluar (Logout) Tidak Tercatat di Riwayat Audit
- **File Target**: `api/internal/http/auth_handlers.go`
- **Masalah**: Fungsi `Logout` di server hanya sekadar menghapus sesi keamanan (*cookie*) dan menyuruh layar untuk memutus koneksi, namun sistem tidak meninggalkan jejak Logout ini di catatan riwayat aktivitas (Audit Trail).
- **Cara Memperbaiki**: 
  - Merekonstruksi handler `Logout` dengan logika ekstraksi token. Sebelum *cookie* dihapus, sistem akan mengurai token *Bearer* dari *Header HTTP*, mengekstrak identitas pengguna di dalamnya, dan memanggil fungsi `logAudit()` secara manual untuk merekam event `LOGOUT` ke dalam database PostgreSQL.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sistem memiliki fitur "kotak hitam" (Audit Trail) yang mencatat semua pergerakan pegawai. Selama ini, saat Anda keluar dari aplikasi dengan menekan tombol Logout, sistem tutup mata dan tidak mencatat perpisahan tersebut ke dalam buku riwayat. Dengan pembaruan ini, tindakan Logout Anda akan dicatat dengan rapi di daftar Riwayat Aktivitas, yang mana sangat penting untuk keamanan pelacakan jika suatu saat terjadi pemakaian akun oleh orang yang tidak bertanggung jawab.

---

## BUG 5: Sinkronisasi dengan Mesin Moduwash (Tertunda Karena Kendala Jaringan)
- **File Target**: Terkait Modul Integrasi Network (contoh: `ibc-center-fetch/main.go`).
- **Masalah**: Data pencucian otomatis dari mesin Moduwash (`\\10.177.15.130\Reports2\`) tidak dapat ditarik oleh sistem ini.
- **Kendala Teknis**: 
  - Server yang meng-hosting IBC Center saat ini secara fisik tidak terhubung (terisolasi) dari jaringan/IP target `10.177.15.130`. Pengujian langsung ke alamat tersebut via terminal (`Test-Path` dan `Ping`) menghasilkan `Request timed out` dan `Destination port unreachable` (Port tujuan tidak terjangkau dari *gateway*).
- **Cara Memperbaiki**:
  - Pengerjaan kode integrasi terpaksa dibekukan/ditunda sementara. Hal ini tidak bisa diselesaikan murni dengan penulisan kode, melainkan harus menunggu tim IT / Infrastruktur Jaringan Pabrik untuk menyambungkan kembali (*routing / allow VLAN*) antara ruang server utama dengan mesin Moduwash.

> **💡 Penjelasan Singkat untuk Pengguna:**
> Sistem seharusnya secara otomatis menarik data pencucian langsung dari Mesin Cuci (Moduwash). Namun, ibarat jalan raya yang terputus, komputer pusat saat ini sama sekali tidak bisa "melihat" mesin cuci tersebut di dalam jaringan pabrik. Pekerjaan integrasi otomatis ini untuk sementara ditunda sampai tim teknisi IT menyambungkan kembali kabel atau jalur jaringan antara ruang server dengan ruang mesin cuci.
