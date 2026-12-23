# Rencana: Tab "Lapor Retur" di halaman Retur & Kematian

Dibuat 2026-12-22. Status: **RENCANA, belum ada kode.** Keputusan K1-K10 SUDAH DIJAWAB user 2026-12-22 (bagian 12). Siap mulai Tahap 1 atas perintah user.

Rujukan:
- Formulir "Usul Perbaikan Retur" di aplikasi Retur lama (`Retur 2027/Kode.gs`: `processForm`; `web/src/pages/form/model.ts`).
- Tab Import Excel (`public/js/app-retur-bulanan.js`, `domains/returBulanan.ts`, tabel `retur_bulan` dan `retur_bulan_baris`).
- Sistem unggah berkas Input (`public/js/app-transaksi.js` lalu GAS `gas/Kode.gs`; berkas di Google Drive, tautannya di database).

---

## 1. Tujuan dan aturan dari user

1. **Akses.** Data yang bisa dilaporkan hanya data penerima yang masuk akses akun yang login. Aturannya sama dengan "Lihat Data".
2. **Harus ada di data retur.** NIK yang dilaporkan dibandingkan dengan hasil Import Excel. Kalau NIK ada, laporan boleh diproses. Kalau tidak ada, tampilkan:
   > **NIK xxxxxxxxxxxxxxxx Atas Nama ........ tidak termasuk sebagai Data Retur**
3. **Ada berkas yang diunggah.** Penyimpanannya mengikuti pola sistem Input: berkas di Google Drive (satu folder per penerima), dan tautannya disimpan di database.
4. Rencana ini ditulis lengkap sebelum ada kode.

---

## 2. Yang dipelajari dari aplikasi Retur lama

Formulir lama ("Usul Perbaikan Retur") punya isian:

| Isian lama | Keterangan |
|---|---|
| Nama Penerima, NIK (16 digit), Layanan, Bulan Retur, Kecamatan, Kelurahan | Diketik atau dipilih manual oleh pelapor |
| Jenis Perbaikan | Pilihan dari sheet `db_perbaikan` (contoh di uji: GANTI REKENING, PERBAIKI NAMA) |
| Rekening Lama, Rekening Baru, Nama pada Rekening, No. Kontak | Diketik |
| Nama Pelapor, Jabatan | Diisi dari tautan Dashboard |
| Foto KTP Penerima, Foto Buku Rekening | **Wajib**; JPG atau PDF, maks 5 MB; disimpan di 2 folder Drive terpisah (KTP dan BUKU) |

Kelemahan versi lama yang **tidak** akan diulang:
- Nama, layanan, dan wilayah diketik manual, jadi rawan salah ketik.
- Tidak ada pengecekan bahwa NIK benar-benar ada di data retur.
- Tidak ada pembatasan akses per wilayah: siapa pun bisa melaporkan NIK mana pun.
- Berkas masuk folder Drive tanpa pengelompokan per penerima. Laporan ganda untuk NIK yang sama juga tidak dicegah.

Alur status di versi lama (dikerjakan admin di spreadsheet): **PROSES PEMBAYARAN (perbaikan ke-N) → SUDAH DIBAYARKAN**, atau **KENDALA**. Alur ini akan menjadi tab berikutnya untuk Admin Utama (lihat bagian 11), **bukan** bagian dari tahap ini. Tabelnya tetap disiapkan agar bisa menampungnya.

---

## 3. Alur kerja di layar (usulan)

Tab **Lapor Retur** ada di halaman Retur & Kematian, di sebelah tab Import Excel.

1. **Pilih Bulan Retur.** Pilihannya hanya bulan yang sudah di-Import oleh Admin Utama.
2. **Daftar data retur di wilayah saya.** Tabel berisi baris retur bulan itu yang:
   - hasilnya COCOK,
   - masuk akses akun,
   - dan belum dilaporkan.

   Kolomnya: Nama, NIK (sebagian disamarkan), Layanan, Kelurahan, Rekening Lama, Status, dan tombol **Laporkan**.
3. **Jalan pintas "Cari NIK".** Pelapor bisa mengetik NIK 16 digit lalu klik **Periksa**. Hasilnya salah satu dari:

   | Keadaan | Pesan / tindakan |
   |---|---|
   | NIK bukan 16 digit | "NIK harus 16 digit angka." |
   | NIK **tidak ada** di data penerima 2027 **dalam akses akun** | "NIK xxxx tidak terdaftar sebagai penerima dalam wilayah/akses Anda." **Nama tidak ditampilkan** (lihat 8.2) |
   | NIK ada dalam akses, tetapi **tidak ada di data retur bulan itu** | **"NIK xxxx Atas Nama NAMA tidak termasuk sebagai Data Retur"** (aturan 2). Kalau NIK itu ada di data retur bulan lain, ditambah "(terdapat di Data Retur bulan MEI)" |
   | NIK ada di data retur, tetapi **sudah dilaporkan** | "NIK xxxx Atas Nama NAMA sudah dilaporkan pada [tanggal] oleh [pelapor]." Formulir tidak dibuka |
   | Lolos | Formulir laporan terbuka |

4. **Formulir laporan.** Isian otomatis bersifat baca-saja, diambil dari data retur dan Data Detail:
   - Nama, NIK, Layanan, Kecamatan, Kelurahan, Rekening Lama (dari Excel bank), Nama di Rekening Bank.

   Isian yang diisi pelapor:
   - Jenis Perbaikan (pilihan; daftar K3)
   - Rekening Baru (wajib untuk REKENING SALAH dan GANTI NOMOR REKENING; lihat K10)
   - Nama pada Rekening Baru
   - No. Kontak penerima (terisi dari data 2027, boleh diubah)
   - Nama Pelapor dan Jabatan (terisi dari profil akun, boleh diubah)
   - Keterangan (opsional)
   - **Foto KTP Penerima** (wajib)
   - **Foto Buku Rekening** (wajib)
5. **Konfirmasi**, lalu **Kirim**. Progres unggah tampil per berkas, mengikuti gaya progres Input. Sesudah sukses, baris di daftar bertanda **SUDAH DIUSULKAN**.
6. **Laporan saya / wilayah saya.** Di bawah formulir ada daftar laporan yang sudah dikirim (bulan terpilih):
   - status,
   - tanggal,
   - pelapor,
   - tautan berkas (lihat K6).

Untuk Admin Utama, layar ini sama tetapi aksesnya seluruh Kota Medan.

---

## 4. Penyimpanan berkas (aturan 3)

### 4.1 Bagaimana sistem Input menyimpan berkas sekarang

1. Browser mengompres gambar (`prosesFileTerkompresi`).
2. Browser mengirim berkas langsung ke GAS "Microservice Google Drive DJPM 2027" (`gas/Kode.gs`), memakai **token sesi**. GAS memeriksa token ke Edge Function.
3. Berkas disimpan di folder `INDUK/KECAMATAN/LAYANAN/NAMA (NIK)/`, dan file dibagikan "siapa pun yang punya tautan".
4. Tautan dan `idFolderBerkas` disimpan di database (`data_detail`).

Pembungkus `unggahBerkasDenganIzin` **mengikuti periode input** (sudah ditutup), jadi **tidak boleh** dipakai untuk Lapor Retur.

Proyek Apps Script unggah Input **tidak boleh diubah atau di-deploy ulang**: isi editornya usang (versi 2026-09-17), lihat catatan memori.

### 4.2 Pilihan

| | **A. Lewat Edge Function ke GAS "Cadangan Retur DJPM" (DIREKOMENDASIKAN)** | B. Browser langsung ke GAS baru (persis pola Input) | C. Supabase Storage |
|---|---|---|---|
| Cara | Browser mengompres berkas lalu mengirimnya bersama laporan ke Edge Function. Server memeriksa akses dan data retur **lebih dulu**, lalu meneruskan berkas ke GAS dengan secret. GAS menyimpan ke Drive, dan server mencatat tautannya | Browser mengirim ke GAS dengan token sesi. GAS memeriksa sesi ke Edge Function, lalu browser menyimpan tautan lewat aksi server | Unggah bertanda tangan ke bucket Supabase |
| Keamanan | **Terkuat.** Berkas hanya tersimpan bila server sudah memastikan pelapor berhak atas NIK itu dan NIK itu ada di data retur. GAS tidak bisa dipanggil browser (secret). Pola ini sudah dipakai cadangan Excel retur | GAS hanya tahu "sesi sah", tidak tahu NIK mana yang boleh. Akun sah bisa menaruh berkas di folder mana saja di bawah induk | Baik |
| Proyek GAS | Proyek **Cadangan Retur DJPM** (milik kita, sudah live) ditambah 2 aksi. User menempel kode baru lalu **Deploy > versi baru**; URL tetap | Perlu Script Properties `EDGE_URL`/`ANON_KEY` dan aksi berbasis sesi | Tidak perlu GAS |
| Kuota gratis | Drive: ±15 GB akun Google. Edge Function hanya meneruskan teks base64 (CPU kecil, **diukur dulu**, lihat 9) | Drive | **Storage gratis hanya 1 GB.** 2 foto × ±300 KB × ratusan laporan per bulan cepat penuh. Input dulu pindah dari sini ke Drive karena alasan serupa |
| Mirip sistem Input? | Ya, untuk hasil akhirnya: folder per penerima di Drive, tautan di database, kompresi gambar, progres, coba ulang | Ya, untuk jalurnya juga | Tidak |

**Rekomendasi: A.** Hasil penyimpanannya sama dengan Input (folder Drive per penerima, tautan di database), dan pemeriksaan hak aksesnya lebih ketat. Itu penting karena isinya **KTP dan buku rekening**.

### 4.3 Struktur folder (pilihan A)

```
<Folder Induk Lapor Retur 2027>            <- ID 1TwJFrOQeFG-gRiVczWahj66efoXcIj-5 (K5)
  └─ <BULAN> (mis. MEI)
       └─ <KECAMATAN>
            └─ <NAMA PENERIMA> (<NIK>)
                 ├─ KTP.jpg
                 └─ BUKU_REKENING.jpg
```

- Lapor ulang NIK yang sama di bulan yang sama (setelah dibatalkan) menimpa berkas bernama sama. Ini mengikuti perilaku `buangBerkasLama_` di GAS Input.
- GAS **menolak menulis** bila folder induk dibagikan ke publik (ANYONE / ANYONE_WITH_LINK). Pemeriksaan ini sudah ada di skrip cadangan.
- Berbagi berkas: lihat **K6**. Rekomendasi saya **tidak dibagikan** (privat untuk akun pemilik Drive). Admin Utama membukanya lewat akun Drive pemilik. Pelapor hanya melihat tanda "Berkas terunggah ✓".

### 4.4 Aksi GAS baru di proyek "Cadangan Retur DJPM"

| Aksi | Isi | Pengaman |
|---|---|---|
| `simpanBerkasLaporRetur` | `{bulan, kecamatan, nama, nik, kode, berkas: {KTP: {mime, dataBase64}, BUKU_REKENING: {...}}}` → `{folderId, link: {KTP, BUKU_REKENING}}` | Secret (`GAS_CADANGAN_SECRET`), MIME daftar-putih (JPG/PNG/WEBP/HEIC/PDF), ukuran maksimum, nama dibersihkan, harus di bawah folder induk |
| `buangBerkasLaporRetur` | `{folderId, kode}` → hanya berkas bertanda kode itu ke Sampah | Secret. Dipakai bila penyimpanan database gagal setelah unggah (mencegah berkas yatim), dan saat laporan dibatalkan |

ID folder induk ditulis sebagai konstanta `FOLDER_LAPOR_ID` di skrip (DIPUTUSKAN saat Tahap 2; tidak perlu Script Property baru). ID ini bukan rahasia selama foldernya privat; skrip menolak menulis bila folder dibuka untuk umum. Secret tetap `RAHASIA` yang sudah ada; saya tidak memegang secret apa pun.

---

## 5. Database (migrasi baru, hanya MENAMBAH)

### 5.1 Tabel `lapor_retur`

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint identity PK | |
| `tahun` | int, default 2027 | |
| `bulan` | text, cek 12 nama bulan | |
| `nik` | text, 16 digit | Kunci penghubung ke data retur |
| `data_detail_id` | bigint, null | Salinan rujukan, **tanpa FK** (data_detail dipartisi dan barisnya bisa diganti) |
| `nama_penerima`, `layanan`, `kecamatan`, `kelurahan` | text | **Salinan** saat lapor, dari data retur/Data Detail (bukan ketikan pelapor) |
| `rekening_lama`, `nama_rekening_bank` | text | Dari baris Excel bank |
| `jenis_perbaikan` | text | Dari daftar K3 (daftar dijaga server; database hanya menolak kosong) |
| `rekening_baru`, `no_kontak` | text | Isian pelapor |
| `nama_pada_rekening` | text, wajib | Isian pelapor (K10: wajib untuk semua jenis) |
| `keterangan` | text | Opsional |
| `nama_pelapor`, `jabatan_pelapor` | text | |
| `pelapor_akun_id` | uuid → akun(id) on delete set null | |
| `pelapor_username`, `pelapor_role` | text | Tetap terbaca walau akun dihapus |
| `folder_drive_id`, `berkas_ktp_url`, `berkas_buku_url` | text | Hasil GAS |
| `kode_berkas` | text, 8-16 huruf besar/angka | Kode acak yang menjadi bagian nama berkas di Drive; dipakai saat pembatalan agar hanya berkas laporan ini yang dibuang (ditambah di Tahap 3) |
| `status` | text, cek daftar | Awal `DIUSULKAN`. Disiapkan untuk tab admin: `DIPROSES`, `KENDALA`, `SUDAH DIBAYARKAN`, `DIBATALKAN` |
| `perbaikan_ke` | int, null | Untuk "Perbaikan Retur ke-N" di tab admin nanti |
| `dibuat_at`, `diubah_at` | timestamptz | |

**Pencegah laporan ganda:** indeks unik `(tahun, bulan, nik) WHERE status <> 'DIBATALKAN'`. Dua kiriman bersamaan untuk NIK yang sama akan membuat yang kedua ditolak database, bukan hanya oleh layar.

### 5.2 Tabel `lapor_retur_log` (jejak audit)

`id, laporan_id → lapor_retur(id) on delete cascade, waktu, akun_id, username, aksi (LAPOR / UBAH / BATAL / STATUS), keterangan`.

### 5.3 Keamanan tabel

Mengikuti pola `retur_bulan`: RLS aktif tanpa policy, dan hak `anon`/`authenticated` dicabut. Hanya Edge Function yang bisa membaca/menulis.

### 5.4 Hubungan dengan hasil Import Excel (hal penting)

Import Excel bulan yang sama **menimpa** baris `retur_bulan_baris` (hapus lalu isi ulang). Karena itu:
- Laporan **tidak** dihubungkan lewat `id` baris retur (id itu hilang saat ditimpa), melainkan lewat **(tahun, bulan, NIK)**.
- **STATUS** di Import Excel ("BELUM DIUSULKAN UNTUK PERBAIKAN RETUR") **dihitung saat dibaca**: bila ada laporan aktif untuk NIK dan bulan itu, tampil "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR". Status dari tab admin nanti ikut tampil. Hasil hitungan ini juga dipakai untuk unduhan Excel dan cadangan Drive. Dengan cara ini status tidak pernah tidak sinkron walau Excel di-import ulang.
- Konfirmasi "Timpa" dan "Hapus" di Import Excel ditambah keterangan: "Bulan ini sudah punya N laporan retur; laporan tetap tersimpan."
- Laporan yang NIK-nya hilang dari data retur setelah import ulang **tidak dihapus**. Di daftar admin ia diberi tanda "NIK tidak lagi ada di Data Retur bulan ini".

---

## 6. Server (Edge Function `api`, berkas baru `domains/laporRetur.ts`)

Semua aksi memakai `wajibSesi`. Peran yang diizinkan mengikuti **K1**. **VERIFIKATOR tidak diizinkan**: gerbang daftar-putih sudah menolak otomatis, dan saya menambahkan uji untuk memastikannya.

| Aksi | Fungsi | Catatan |
|---|---|---|
| `getKonteksLaporRetur(token)` | Bulan yang sudah di-import, daftar jenis perbaikan, profil pelapor (nama lengkap, jabatan, HP) | Hanya baca; masuk `AKSI_BACA_AMAN_DIRETRY` |
| `daftarReturWilayahSaya(token, bulan)` | Baris retur COCOK bulan itu yang **lolos akses akun**, plus status lapornya | Akses memakai `buatPenyaringAkses(sesi)`, **fungsi yang sama dengan Lihat Data** (kecamatan, kelurahan terkunci, layanan Kemenag, sub-filter GSM). `tempat_tugas` diambil dari `data_detail` 2027 untuk sub-filter GSM |
| `periksaNikLaporRetur(token, bulan, nik)` | Menjalankan tabel keputusan di bagian 3 langkah 3, lalu mengembalikan isian otomatis | Pesan aturan 2 dibuat di sini |
| `simpanLaporRetur(token, isian, berkas)` | Lihat 6.1 | Mutasi; tidak di-retry otomatis |
| `daftarLaporReturSaya(token, bulan)` | Laporan dalam akses akun | Admin Utama: semua |
| `batalkanLaporRetur(token, id, alasan)` | Hanya bila status masih `DIUSULKAN` dan pemanggil adalah pelapor atau Admin Utama (**K7**) | Berkas dibuang ke Sampah lewat GAS |

### 6.1 Urutan `simpanLaporRetur` (agar tidak ada data setengah jadi)

1. Validasi isian: NIK 16 digit, bulan sah, jenis perbaikan dari daftar, rekening baru angka (wajib bila jenisnya ganti rekening), panjang teks dibatasi.
2. Validasi berkas: tepat 2 berkas wajib, MIME daftar-putih, base64 sah, ukuran ≤ batas (bagian 9).
3. **Periksa ulang di server** (jangan percaya layar):
   - NIK ada di data 2027 **dan** lolos akses akun,
   - NIK ada di data retur bulan itu dengan hasil COCOK,
   - belum ada laporan aktif.
4. Isian otomatis (nama, layanan, wilayah, rekening lama) **diambil ulang dari database**, bukan dari kiriman browser.
5. Panggil GAS `simpanBerkasLaporRetur` dan terima tautannya.
6. Transaksi database: insert `lapor_retur` dan `lapor_retur_log`.
   - Bila insert gagal (misalnya bentrok unik karena kiriman ganda): panggil `buangBerkasLaporRetur` agar tidak ada berkas yatim, lalu kembalikan pesan "sudah dilaporkan".
7. Kirim sinyal realtime (pola yang sudah ada) supaya daftar di layar lain ikut segar.

### 6.2 Penulisan ke log

Setiap aksi tulis dicatat (`console.log` terstruktur, **tanpa** NIK lengkap atau isi berkas), seperti aksi lain.

---

## 7. Layar (frontend)

### 7.1 Tombol dan hak lihat

- Tombol **Retur & Kematian** sekarang `utama-show` (hanya Admin Utama).
  - Diganti menjadi terlihat untuk peran K1.
  - VERIFIKATOR tetap tersembunyi (`ID_SEMBUNYI` di `app-verifikator.js` sudah memuatnya).
  - Penjaga `role !== 'UTAMA'` di `app-retur-kematian.js` diganti menjadi daftar peran K1.
- `app-retur-kematian.js` dimuat untuk KECAMATAN dan peran Kemenag (K1). **Catatan:** `SKRIP_PETUGAS` di `app-pesan-periode.js` ikut dimuat untuk MUI (`peranTerbatas()` mencakup MUI), jadi skrip ini **tidak** dimasukkan ke sana. Dibuat daftar terpisah `SKRIP_LAPOR_RETUR` yang dimuat bila peran bukan MUI/VERIFIKATOR. Uji layar membuktikan akun MUI tidak memuat skrip dan tidak melihat tombol.
- Tab di dalam halaman:
  - **Import Excel**: hanya Admin Utama. Bagi peran lain tombolnya tidak dibuat sama sekali, dan servernya memang sudah menolak (`wajibUtama`).
  - **Lapor Retur**: semua peran K1. Ini menjadi tab bawaan untuk non-Admin Utama.

### 7.2 Berkas baru

`public/js/app-lapor-retur.js` dimuat malas saat tab Lapor Retur dibuka, dengan pola yang sama seperti Import Excel. `index.html` tidak bertambah baris (batas 3561).

### 7.3 Isi

- Pilih bulan, daftar data retur di wilayah, kotak Cari NIK, formulir, dialog konfirmasi, progres, daftar laporan.
- Semua teks dari server/berkas ditulis lewat `textContent` (anti-XSS).
- Kompresi gambar memakai `kompresGambar` yang sudah ada.
- **Tidak memakai** `unggahBerkasDenganIzin`, karena itu terikat periode input yang sudah ditutup.
- NIK disamarkan sebagian di tabel daftar (`1271********0001`) dan tampil penuh hanya di formulir.
- Ramah ponsel (lebar 375 px), karena petugas kecamatan banyak memakai HP.
- Kelas Tailwind baru (bila ada) → `npm run build:css`, naikkan `?v=` CSS, lalu commit `tailwind.css`.

### 7.4 Perubahan pada Import Excel

- Kolom STATUS menampilkan status hasil hitungan (5.4).
- Konfirmasi Timpa/Hapus menyebut jumlah laporan yang ada.

---

## 8. Keamanan dan privasi

1. **Hak akses dicek di server** pada setiap aksi (daftar, periksa, simpan, batal). Layar hanya kenyamanan.
2. **Tidak membocorkan nama di luar akses.** Kalau NIK ada di data penerima tetapi **di luar wilayah/akses** akun, pesannya **tanpa nama**. Kalau nama ditampilkan, akun Kecamatan A bisa mengetik NIK acak untuk mengetahui nama penerima di Kecamatan B. Nama hanya ditampilkan untuk NIK yang memang dalam aksesnya (sesuai aturan 2).
3. KTP dan buku rekening: folder Drive privat (K6), GAS hanya bisa dipanggil dengan secret, dan folder induk publik ditolak.
4. Batas ukuran dan jumlah berkas di server dan GAS.
5. Uji tidak memakai data asli: nama, NIK, dan rekening di uji semuanya rekaan (pola "WARGA SATU", 9990…).
6. VERIFIKATOR ditolak oleh gerbang daftar-putih, dan ada uji yang membuktikannya.

---

## 9. Batas paket gratis (perlu diukur)

| Hal | Rencana | Cara memastikan |
|---|---|---|
| CPU Edge Function (hari ini backup sempat 546) | Server hanya meneruskan base64 (tidak mengolah gambar). Target ≤ 2 berkas × ±1 MB setelah kompresi | Ukur CPU saat uji lokal (bundel + PGlite) dan di log setelah tayang |
| Ukuran kiriman | Gambar dikompres di browser. PDF tidak bisa dikompres, jadi batas PDF **2 MB** (usul; ikut K4) | Uji dengan berkas 2 MB dan 2,1 MB |
| Lama proses | Unggah ke GAS ±3-8 detik. Layar menampilkan progres, dan tombol Kirim terkunci selama proses | Uji nyata dengan akun uji |
| Database | Hanya 2 tabel kecil (ratusan baris per bulan) | — |

---

## 10. Tahapan kerja (setiap tahap: kerjakan, uji, tinjau, lalu minta izin sebelum tayang)

| Tahap | Isi | Siapa |
|---|---|---|
| **0** | Jawab K1-K10 (bagian 12). Siapkan folder Drive induk dan kirim tautannya | User |
| **1** | Migrasi `lapor_retur` + `lapor_retur_log`; uji migrasi di PGlite (unik, cek, RLS, cascade) | Saya |
| **2** | Tambah 2 aksi di GAS Cadangan Retur (`gas/cadangan-retur/Kode.gs`) + uji murni. User menempel kode, isi `FOLDER_LAPOR_RETUR`, lalu **Deploy > versi baru** (URL tetap) | Saya + user |
| **3** | Server `domains/laporRetur.ts` + daftar di `index.ts` + uji (akses tiap peran, tabel keputusan NIK, pesan aturan 2, laporan ganda bersamaan, berkas yatim dibuang, VERIFIKATOR ditolak, NIK luar akses tanpa nama) | Saya |
| **4** | Status hasil hitungan di Import Excel (5.4) + keterangan di konfirmasi Timpa/Hapus + uji | Saya |
| **5** | Layar: tombol untuk peran K1, tab Lapor Retur, `app-lapor-retur.js` + uji layar (Admin Utama, Kecamatan, Kemenag/GSM, MUI dan Verifikator ditolak, data Ustadz input MUI tampil di akun Kecamatan wilayah tugasnya, ponsel 375 px, tanpa galat JS) | Saya |
| **6** | Tinjauan menyeluruh + suite penuh + cek CSS + ukur CPU | Saya |
| **7** | Tayang (atas izin): migrasi → GAS versi baru → fungsi `api` → Worker. Uji nyata dengan **akun uji** kecamatan, lalu hapus data uji | Saya + user |
| **8** | Pantau log 1-2 hari; umumkan ke petugas lewat WA (opsional, teks saya siapkan) | Saya + user |

**Urutan tayang** penting: tabel dulu, lalu GAS, lalu server, lalu layar. Kalau layar tayang lebih dulu, tombol Kirim akan galat.

**Pembatalan:** sembunyikan tab (frontend) lalu deploy ulang Worker. Tabel dibiarkan (data laporan jangan dihapus). Migrasi bisa di-DROP hanya bila tabelnya masih kosong.

---

## 11. Di luar cakupan tahap ini (tab berikutnya)

- **Proses Retur (Admin Utama):** ubah status laporan (DIPROSES ke-N / KENDALA / SUDAH DIBAYARKAN), Excel "Daftar Perbaikan Retur ke-N" untuk bendahara (pengganti `autoKirimKeBendahara`), dan rekap.
- **Lapor Kematian / Tidak Aktif:** formulir terpisah (aplikasi lama: `processFormKematian`).
- Edit laporan oleh pelapor (tahap ini cukup batal lalu lapor ulang, bila K7 disetujui).

---

## 12. Keputusan user (2026-12-22)

| No | Keputusan |
|---|---|
| **K1** | Boleh lapor: **Admin Utama, Kecamatan, peran Kemenag**. **MUI TIDAK** (tombol tidak tampil, server menolak). Data yang diinput MUI (Ustadz/Ustadzah) **dikembalikan ke wilayah tugas**: dilaporkan oleh akun Kecamatan sesuai kolom `kecamatan` (wilayah tugas, bukan `kecamatan_domisili`). Aturan akses Kecamatan yang ada sudah mencakupnya (USTADZ/USTADZAH berkategori KECAMATAN di `layanan_master`), jadi tidak perlu aturan khusus; dibuktikan dengan uji: data Ustadz input MUI di Kecamatan X bisa dilapor akun Kecamatan X, tidak bisa oleh Kecamatan Y maupun MUI. Verifikator tetap tidak boleh |
| **K2** | Ya: NIK dicek terhadap data retur bulan yang dipilih (bila ada di bulan lain, pesan menyebut bulannya) |
| **K3** | Jenis Perbaikan (dari sheet `db_perbaikan`): **REKENING SALAH**, **GANTI NOMOR REKENING**, **DORMAN ATAU AKTIVASI REKENING**, **NAMA PADA REKENING SALAH**. Disimpan sebagai daftar tetap di server (satu sumber kebenaran, dipakai layar dan validasi) |
| **K4** | Ya: Foto KTP + Foto Buku Rekening wajib; gambar dikompres otomatis; PDF maks 2 MB |
| **K5** | Folder induk Drive: `1TwJFrOQeFG-gRiVczWahj66efoXcIj-5` (harus tidak dibagikan ke publik) |
| **K6** | Berkas **privat** (tidak di-share); dibuka Admin Utama lewat akun Drive pemilik |
| **K7** | Ya: satu laporan aktif per NIK per bulan; pelapor/Admin Utama boleh membatalkan selama status masih DIUSULKAN, lalu boleh lapor ulang |
| **K8** | Tidak ada batas waktu lapor |
| **K9** | Ya: nama & jabatan pelapor terisi dari profil akun, boleh diubah |
| **K10** | Rekening Baru wajib hanya untuk jenis yang mengganti rekening: **REKENING SALAH** dan **GANTI NOMOR REKENING**. Untuk **DORMAN ATAU AKTIVASI REKENING** dan **NAMA PADA REKENING SALAH** isian Rekening Baru disembunyikan (rekening tetap). **Nama pada Rekening** wajib untuk semua jenis (paling penting untuk NAMA PADA REKENING SALAH). *Tafsiran saya atas "ya" -- koreksi bila keliru.* |

### Pertanyaan semula (arsip)



| No | Pertanyaan | Usul saya |
|---|---|---|
| **K1** | Peran mana yang boleh Lapor Retur? | Admin Utama, **Kecamatan**, peran **Kemenag** (sesuai layanannya), **MUI** (Ustadz/Ustadzah). **Verifikator tidak** |
| **K2** | NIK dicek terhadap data retur **bulan yang dipilih** saja? | Ya. Bila NIK ada di bulan lain, pesannya menyebut bulan itu |
| **K3** | Daftar **Jenis Perbaikan**? (isi sheet `db_perbaikan` aplikasi lama) | Mohon dikirim daftarnya. Sementara: GANTI REKENING, PERBAIKI NAMA REKENING, REKENING TIDAK AKTIF/DIBLOKIR, LAINNYA |
| **K4** | Berkas wajib = Foto KTP + Foto Buku Rekening? Batas ukuran? | Ya, keduanya wajib. Gambar dikompres otomatis; PDF maks 2 MB |
| **K5** | Folder Drive: buat folder baru khusus "Berkas Lapor Retur 2027", atau pakai folder KTP/BUKU aplikasi lama? | **Folder baru** (kirim tautannya); jangan dibagikan ke publik |
| **K6** | Berkas KTP/buku rekening dibagikan "siapa pun yang punya tautan" (seperti Input) atau **privat**? | **Privat**; Admin Utama membuka lewat akun Drive pemilik |
| **K7** | Satu laporan per NIK per bulan. Pelapor boleh **membatalkan** sendiri selama belum diproses admin? | Ya (lalu boleh lapor ulang) |
| **K8** | Perlu batas waktu lapor per bulan (buka/tutup)? | Belum perlu di tahap ini |
| **K9** | Nama dan jabatan pelapor diambil dari profil akun, boleh diubah di formulir? | Ya, terisi otomatis dan boleh diubah |
| **K10** | Isian "Rekening Baru" wajib untuk semua jenis, atau hanya untuk jenis tertentu? | Wajib hanya untuk GANTI REKENING (ikut daftar K3) |

---

## 13. Catatan kemajuan

**Tahap 1 SELESAI secara lokal (2026-12-22), BELUM diterapkan ke produksi dan belum di-commit.**
- Migrasi: `supabase/migrations/20261222120000_lapor_retur.sql` (tabel `lapor_retur` dan `lapor_retur_log`, 3 indeks termasuk indeks unik parsial satu-laporan-aktif-per-NIK-per-bulan, RLS aktif, hak anon/authenticated dicabut). Skema produksi sudah dicek: `akun.id` uuid dan kedua nama tabel belum dipakai.
- Uji: `scripts/uji/lapor-retur-migrasi-pg.test.mjs` (11 uji di Postgres sungguhan/PGlite, data rekaan). Uji pembuktian: dengan migrasi sengaja dirusak (indeks tanpa filter batal, NIK tanpa cek 16 digit, tanpa pencabutan hak) uji gagal, sehingga uji ini benar-benar menjaga ketiganya.
- Suite penuh: 916 lulus, 2 gagal bawaan (sudah ada di `main`).
- Penyimpangan kecil dari tabel 5.1: kolom `nama_rekening_baru` diganti `nama_pada_rekening` (wajib untuk semua jenis, K10).
- Menerapkan migrasi ke produksi mengikuti Tahap 7 (atau lebih awal atas izin, karena hanya menambah 2 tabel kosong).

**Tinjauan ulang Tahap 1 (2026-12-22):**
- **Nama tabel diganti** `retur_laporan` → **`lapor_retur`** (log: `lapor_retur_log`, semua indeks berawalan `lapor_retur`). Alasan: `retur_laporan` adalah nama tabel modul Retur lama (dibuat 20261011100000, dihapus 20261031120000). Langkah "PEMULIHAN" di migrasi hapus itu (jalankan ulang 20261011...) akan melewati CREATE TABLE lalu menempelkan indeks/FK lama ke tabel baru. Uji baru menjaga agar nama lama tidak dipakai lagi. Berkas: `20261222120000_lapor_retur.sql`, uji `lapor-retur-migrasi-pg.test.mjs` (12 uji).
- Produksi dicek (hanya baca): nama `lapor_retur*` belum dipakai; publikasi Realtime tidak "semua tabel" (tabel baru tidak ikut tersiar); hak bawaan pemilik `postgres` tidak memberi anon/authenticated akses ke tabel maupun sequence (sama seperti `retur_bulan`).
- Data Detail 2027: kecamatan/layanan/nama tidak ada yang kosong (cocok dengan cek wajib). **1 baris NIK berisi 17 digit** (layanan Guru Maghrib Mengaji; SUDAH diperbaiki user 2026-12-22). Laporan untuk NIK itu akan ditolak cek 16 digit. **Tahap 3 wajib** memberi pesan jelas ("NIK pada data penerima tidak 16 digit; perbaiki data penerima lebih dulu"), bukan galat database. Cek 16 digit sengaja tidak dilonggarkan.
- `diubah_at` tidak punya trigger: server WAJIB mengisinya setiap UPDATE (Tahap 3).
- Panjang teks tidak dibatasi di database; server membatasi (Tahap 3).

**Perbaikan celah Edit NIK/rekening (2026-12-22, LOKAL, belum tayang):** satu NIK penerima menjadi 17 digit lewat Detail > Edit (2026-11-16) karena jalur Edit tidak memeriksa format. Kini server (`editDataPenerimaInti`) menolak NIK bukan 16 digit angka dan rekening bukan 14 digit angka **bila nilainya berubah** (data lama yang salah tidak menghalangi edit kolom lain dan tetap bisa diperbaiki), dan layar Edit memeriksa hal yang sama (+ `maxlength`). Uji: `server-edit-format-nik-rekening.test.mjs` (26), `layar/edit-format-nik-rekening.mjs` (23). Data penerima yang salah itu SUDAH diperbaiki user (2026-12-22; 0 dari 13.045 data 2027 kini bukan 16 digit). Tahap 3 tetap wajib memberi pesan jelas untuk NIK tidak 16 digit.

**Tahap 2 SELESAI secara lokal (2026-12-22), BELUM di-commit dan BELUM dipasang di Apps Script:**
- `gas/cadangan-retur/Kode.gs` (proyek mandiri "Cadangan Retur DJPM", bukan proyek unggah lama) mendapat 2 aksi: `simpanBerkasLaporRetur` dan `buangBerkasLaporRetur`. Aksi lama `simpanCadanganRetur` tidak berubah. Folder akar Drive: `FOLDER_LAPOR_ID` (K5).
- Struktur Drive: AKAR/BULAN/KECAMATAN/"NAMA (NIK)"/ berisi `KTP_<kode>.<ext>` dan `BUKU_REKENING_<kode>.<ext>`. `kode` acak per laporan: percobaan ulang kode sama menggantikan berkasnya, laporan lain (kode beda) tidak pernah tertimpa. Berkas TIDAK dibagikan (K6); skrip menolak menulis bila folder akar terbuka untuk umum.
- Pemeriksaan di skrip SEBELUM menyentuh Drive: bulan, NIK 16 digit, kode, kecamatan/nama tak kosong, tepat 2 berkas (KTP + buku rekening), tipe (JPG/PNG/WEBP/HEIC/PDF), tanda tangan isi sesuai tipe, maks 2 MB. Kunci skrip hanya menjaga pembuatan folder (dilepas sebelum berkas ditulis). Bila berkas kedua gagal, yang pertama dibuang.
- `buangBerkasLaporRetur`: hanya membuang berkas bertanda kode itu, hanya di dalam folder turunan akar (maks 4 tingkat); folder sudah hilang dianggap beres.
- Sisi server: `_shared/gasDrive.ts` mendapat `panggilGasLaporRetur` (batas waktu 25 dtk; galat permanen termasuk "terbuka untuk siapa saja" tidak diulang).
- Uji: `scripts/uji/gas-lapor-retur.test.mjs` (41 uji, Drive tiruan, data rekaan). Uji mutasi (6 perusakan: cek akar terbuka, tanda tangan isi, batas ukuran, pembersihan berkas pertama, cek folder saat buang, regex permanen) semuanya terdeteksi.
- Memasang di produksi (Tahap 7): user menempel Kode.gs baru, menjalankan `siapkan()`, lalu Deploy > Manage deployments > New version (URL tetap).

**Tahap 3 SELESAI secara lokal (2026-12-22), BELUM di-commit/di-deploy:**
- `supabase/functions/api/domains/laporRetur.ts` (6 aksi, terdaftar di `index.ts`): `getKonteksLaporRetur`, `daftarReturWilayahSaya`, `periksaNikLaporRetur`, `simpanLaporRetur`, `daftarLaporReturSaya`, `batalkanLaporRetur`.
- K10 diterapkan: `JENIS_PERBAIKAN` di server (4 jenis, `rekeningBaru` true hanya untuk REKENING SALAH dan GANTI NOMOR REKENING). Rekening Baru wajib 14 digit angka (sama dengan aturan Edit) dan tidak boleh sama dengan rekening lama; untuk jenis lain isiannya diabaikan dan disimpan kosong. Nama pada Rekening wajib untuk semua jenis.
- Satu fungsi `periksaKelayakan` dipakai periksa NIK DAN simpan: NIK harus ada di data penerima 2027 dan lolos `buatPenyaringAkses` (di luar akses = pesan tanpa nama), harus COCOK di Data Retur bulan itu (pesan aturan 2, plus "(terdapat di Data Retur bulan X)"), dan belum punya laporan aktif.
- Daftar retur wilayah membaca penerima dari `data_detail` SAAT INI (bukan salinan import), jadi wilayah selalu mutakhir; baris yang NIK-nya sudah tidak ada di data_detail tidak tampil.
- Simpan: validasi -> berkas -> periksa ulang -> Drive -> transaksi (laporan + log). Insert gagal/bentrok unik -> berkas yang baru terkirim dibuang kembali (uji 2 kiriman berbarengan membuktikan tidak ada berkas yatim). Tidak ada sinyal realtime (sengaja: daftar dimuat saat layar dibuka, menghindari lonjakan permintaan seperti catatan koneksi DB).
- **Perubahan migrasi (belum diterapkan di produksi, jadi aman):** kolom baru `kode_berkas` (8-16 huruf besar/angka). Alasan: saat laporan dibatalkan server harus menyuruh Drive membuang HANYA berkas bertanda kode laporan itu; tanpa kolom ini kodenya hilang.
- Pembatalan: dijaga status di klausa WHERE (admin yang sempat memproses tidak tertimpa); `diubah_at` diisi; log BATAL; kegagalan membuang berkas di Drive tidak membatalkan pembatalan (user diberi tahu).
- Uji: `scripts/uji/server-lapor-retur.test.mjs` (38 uji di Postgres sungguhan + migrasi asli; data rekaan) dan `lapor-retur-migrasi-pg.test.mjs` (13 uji).
- Belum dikerjakan (Tahap 4/5): status Import Excel dihitung saat dibaca, catatan Timpa/Hapus, layar, `AKSI_BACA_AMAN_DIRETRY` di `api-bridge.js` untuk aksi baca.

**Tinjauan ulang Tahap 3 (2026-12-22), diperbaiki LOKAL:**
- Log galat dulu mencetak objek galat Postgres utuh; "detail"-nya ("Failing row contains ...") memuat NIK, nama, dan rekening. Kini hanya nama/kode/pesan galat yang dicatat (uji membuktikan log tanpa NIK/nama/rekening).
- NIK yang dikirim sebagai ANGKA JSON (bukan teks) kini ditolak. Angka 16 digit melebihi presisi JavaScript dan berubah diam-diam (9990000000000001 -> 9990000000000000), sehingga bug di layar bisa melaporkan penerima LAIN.
- Pesan gagal dari Drive: hanya pesan tentang ISI berkas (petugas bisa memperbaikinya) yang diteruskan, dengan nama "Foto KTP"/"Foto Buku Rekening". Pesan teknis (nama secret, folder terbuka untuk umum) diganti pesan umum dan dicatat di log.
- Galat database saat membaca peran tidak lagi diteruskan mentah ke layar.
- Dicek: tidak ada gerbang "periode input ditutup" global di index.ts, jadi Lapor Retur tetap jalan setelah input ditutup. Verifikator tetap ditolak gerbang.
- Catatan (tidak diubah): (a) bila Drive tidak menjawab pada kedua percobaan, berkas yang sempat tertulis tidak bisa dibuang otomatis (folderId tidak diketahui); berkas tetap privat dan jarang terjadi. (b) Bila NIK penerima DIPERBAIKI setelah Import Excel, baris Data Retur masih memuat NIK lama; Import ulang bulan itu. (c) Ukuran satu kiriman bisa ±5,6 MB (2 berkas base64); diukur di Tahap 5/7.

**Keputusan user 2026-12-22 (lanjutan):** Rekening Baru 14 digit DIKONFIRMASI. Penerima TIDAK AKTIF DITOLAK: aturan "aktif" sama dengan modul Pembayaran (status memuat AKTIF dan tidak memuat TIDAK; kosong = tidak aktif). Pesan: "NIK x Atas Nama Y berstatus <status> sehingga tidak dapat dilaporkan retur." Diperiksa sesudah "sudah dilaporkan" (laporan lama tetap terbaca). Daftar retur wilayah memberi `aktif`/`statusPenerima` agar layar mematikan tombol Laporkan. Saat dicek, 13.045 penerima 2027 semuanya AKTIF.

**Tahap 4 SELESAI secara lokal (2026-12-22), BELUM di-commit/di-deploy:**
- `domains/returBulanan.ts`: STATUS baris dihitung saat dibaca dari laporan aktif (`statusLaporanBulan` + `statusTampil`) di `ambilReturBulanan` (dipakai juga Unduh Excel dan Cadangkan ke Drive yang disusun di browser) dan `pratinjauReturBulanan`. Teks: DIUSULKAN = "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR", DIPROSES = "PERBAIKAN RETUR SEDANG DIPROSES", KENDALA = "PERBAIKAN RETUR TERKENDALA", SUDAH DIBAYARKAN = "PERBAIKAN RETUR SUDAH DIBAYARKAN"; DIBATALKAN/tanpa laporan = status tersimpan. Kolom status di tabel retur TIDAK ditulis.
- `sudahAda.laporan` (pratinjau/simpan) dan `daftar[].laporan` = jumlah laporan aktif bulan itu. Layar `app-retur-bulanan.js`: konfirmasi Ganti dan Hapus menambah "Bulan ini sudah punya N laporan retur; laporan tetap tersimpan." (hanya bila N > 0).
- Versi skrip inti naik 20271230 -> 20271231 (index.html, app-transaksi.js, 2 uji).
- **URUTAN RILIS WAJIB:** migrasi `lapor_retur` diterapkan SEBELUM fungsi `api` baru di-deploy, karena `returBulanan.ts` kini membaca tabel itu (tanpa tabel, Import Excel ikut gagal).
- Uji: `server-retur-bulanan.test.mjs` (+3 uji, 16 total), layar `retur-bulanan.mjs` (+5 pemeriksaan, SEMUA LULUS), `retur-kematian.mjs` SEMUA LULUS. Mutasi terdeteksi.
- Belum: penanda "NIK tidak lagi ada di Data Retur" untuk laporan setelah import ulang (masuk tab admin berikutnya).

**Tinjauan ulang Tahap 4 + TIDAK AKTIF (2026-12-22):** tidak ada temuan kode. Dicek: aturan aktif identik dengan `hitungBarisAktif` di pembayaran.ts; tidak ada logika layar/server yang bergantung pada teks status lama; Excel/cadangan disusun dari `ambilReturBulanan` (status terhitung ikut); status hasil pratinjau tidak ikut tersimpan (simpan mencocokkan ulang); layar tahan bila server lama belum mengirim `laporan` (catatan tidak tampil), jadi Worker boleh tayang sebelum fungsi `api`; batas ukuran index.html (3560) dan app-transaksi.js (3714) tetap; `dist/` tidak dilacak git; tidak ada NIK/rekening asli di berkas yang akan di-commit. Teks bagian 4.4 diselaraskan dengan kode (aksi memakai `kode`, ID folder berupa konstanta).

**Tahap 5 SELESAI secara lokal (2026-12-22), BELUM di-commit/di-deploy:**
- Berkas baru `public/js/app-lapor-retur.js` (layar Lapor Retur: pilih bulan, Cari NIK, daftar retur dalam akses dengan NIK disamarkan, formulir, foto dikompres di browser via `kompresGambar`, konfirmasi sebelum kirim, daftar "Laporan yang sudah dikirim" + Batalkan). Teks dari server hanya lewat textContent; tautan Drive hanya tampil untuk Admin Utama (Kecamatan/Kemenag tidak bisa membuka berkas privat).
- `app-retur-kematian.js`: dua tab dalam (Import Excel hanya Admin Utama; Lapor Retur untuk Admin Utama/Kecamatan/Kemenag). Tombol utama bawaan `utama-show` dicabut kelasnya untuk peran yang diizinkan (tanpa membangun ulang CSS), dipasang lagi saat keluar/ganti ke peran yang tidak diizinkan; ganti akun menutup panel dan mengosongkan layar Lapor.
- `app-pesan-periode.js`: `SKRIP_LAPOR_RETUR` memuat `app-retur-kematian.js` untuk Kecamatan/Kemenag; MUI dan VERIFIKATOR TIDAK memuatnya (sabuk kedua: `PERAN_DITOLAK` di layar; server tetap penentu).
- `api-bridge.js`: 4 aksi baca masuk `AKSI_BACA_AMAN_DIRETRY`; `simpanLaporRetur` dan `batalkanLaporRetur` sengaja TIDAK (mutasi tidak diulang otomatis). Setelah gagal di jalan, formulir menyuruh memeriksa daftar laporan dulu sebelum mengirim ulang.
- CSS: `npm run build:css` menambah 4 aturan (`!w-auto`, `!py-1`, `!min-h-[32px]`, `space-y-5`); `tailwind.css?v=` 20271069 -> 20271070. Versi skrip tetap 20271231.
- Uji layar: `retur-kematian.mjs` diperluas (Kecamatan + GMM masuk ke Lapor Retur tanpa tab Import; MUI + Verifikator ditolak), baru `layar/lapor-retur.mjs` (alur penuh: bulan, NIK bukan retur / sudah dilaporkan, validasi, berkas .txt & PDF >2 MB ditolak, konfirmasi, gagal server, sukses, batalkan, ponsel 375px, tautan Drive hanya Utama), `verifikator.mjs` diperbaiki (pemeriksaan Retur dipindah ke saat benar-benar masuk sebagai VERIFIKATOR). Mutasi terdeteksi (hapus pembatas MUI di pemuat skrip, hapus validasi 16 digit). Satu mutasi (hapus 'MUI' dari `PERAN_DITOLAK`) tak terdeteksi karena MUI memang tak pernah memuat skripnya: sabuk kedua saja.

**Tinjauan ulang Tahap 5 (2026-12-22): 4 temuan, semua diperbaiki lokal + diuji + mutasi terdeteksi:**
1. Pembaruan aplikasi (service worker `controllerchange`) memuat ulang halaman otomatis bila `formSedangDiisi()` salah; fungsi itu hanya melihat formulir Input -> formulir Lapor Retur yang sedang diisi (dengan foto) bisa hilang. Perbaikan: `app-lapor-retur.js` membungkus `formSedangDiisi` (benar selama formulir Lapor terbuka; modal pembaruan juga memakai fungsi ini).
2. Foto dari galeri Android TANPA tipe berkas (`file.type` kosong) dilewati `kompresGambar` -> foto > 2 MB langsung ditolak. Perbaikan: tipe dari ekstensi dipasang dulu (`new File`), lalu dikecilkan. Uji: foto 17,5 MB tanpa tipe -> JPEG < 2 MB.
3. Tombol Keluar tidak memuat ulang halaman -> nama/NIK/isi formulir akun sebelumnya tertinggal di DOM panel tersembunyi. Perbaikan: `djpmLaporRetur.kosongkan()` dipanggil panel saat akun/peran/status masuk berubah; kiriman/pembatalan lama yang selesai sesudahnya tidak menyentuh layar kosong.
4. `getKonteksLaporRetur` tanpa penanda urutan: jawaban lama (tab dibuka berulang / akun sebelumnya) bisa menimpa profil pelapor. Perbaikan: `urutanKonteks`.
- Diperiksa tanpa temuan: tidak ada gerbang periode input di server/Worker untuk aksi ini (Lapor tetap jalan setelah input ditutup); klik Rekap otomatis hanya terjadi saat status buka/tutup BERUBAH (formulir tetap di DOM); `konfirmasiAksi` menerima tipe info/danger; noKontak dibersihkan server; Worker tidak punya daftar aksi; SW tidak memotong skrip baru.
- Catatan lama (tidak diubah): modul Import Excel (khusus Admin Utama) juga meninggalkan isi di DOM setelah Keluar tanpa muat ulang.
- Uji layar lain yang masuk sebagai Kecamatan/GMM tetap lulus (pengingat-koordinat-gmm, penanda-koordinat, form-input-tanpa-pemeriksa, salin-wa); `banner-tutup-input.mjs` gagal karena tanggal (banner hanya sampai 4 Des), bukan perubahan ini.

**Permintaan user 2026-12-22: Import Excel ikut dikosongkan saat Keluar (SELESAI lokal):** `app-retur-bulanan.js` punya `kosongkan()` + penanda `generasi`; panel memanggilnya bersama Lapor Retur saat akun/peran berubah. Pekerjaan yang telanjur jalan (simpan, hapus, Lihat/Unduh Excel, cadangan) tidak lagi memberi pesan, mengunduh data bank, atau membuat cadangan susulan setelah Keluar; data yang telanjur tersimpan tetap tersimpan (cadangan bisa diulang lewat tombol). Uji layar `retur-bulanan.mjs` +3 pemeriksaan; 2 mutasi terdeteksi.

**Tahap 6 SELESAI (2026-12-22):**
- CPU `simpanLaporRetur` (harness PGlite, Node): total ±60-95 ms per kiriman termasuk kerja PGlite (di produksi dikerjakan database); bagian yang bergantung ukuran (JSON.parse + validasi base64 + stringify ke GAS) ±30 ms pada 2 × 2 MB. Batas resmi Edge Function: CPU 2 dtk/permintaan, memori 256 MB, idle 150 dtk; tidak ada batas ukuran kiriman yang disebut. Kiriman terbesar ±5,3 MB teks (±25 MB memori).
- Suite penuh 1030 lulus / 2 gagal bawaan bertanggal; `check-css` OK (CSS ?v=20271070); index.html 3560 baris, app-transaksi.js 3714; skrip inti 7 × 20271231; tidak ada NIK/nama asli baru di berkas yang akan di-commit.
- Syarat Tahap 5 "Ustadz input MUI tampil di akun Kecamatan wilayah tugasnya" sudah diuji di server-lapor-retur.test.mjs.
- Sisa catatan (tidak diubah): pesan galat Drive mentah dari GAS dicatat di log Edge (≤300 karakter, hanya dasbor Supabase); galat DriveApp biasanya tanpa nama folder.

**Tinjauan ulang setelah Tahap 6 (2026-12-23): 2 temuan, diperbaiki lokal + diuji:**
1. Keluar tepat saat skrip modul (Lapor Retur / Import Excel) masih dimuat: saat skrip tiba, layar tetap dibangun dan permintaan dikirim untuk pengguna yang sudah keluar (terbukti di uji: getKonteksLaporRetur dkk terkirim). Perbaikan: `masihDibuka(nama)` di `app-retur-kematian.js`: layar hanya dibangun bila tab itu masih dibuka oleh akun yang berhak. Uji layar memperlambat skrip (cache + service worker di-bypass agar balapan benar-benar terjadi); mutasi terdeteksi.
2. Batalkan laporan / Kirim / Hapus Data Retur / Simpan Data Retur tidak memeriksa ulang sesi setelah dialog konfirmasi ditutup. Perbaikan: berhenti bila token/generasi berubah selama dialog terbuka (sabuk pengaman; dialog menutupi layar sehingga jarang terjadi).
- Diperiksa tanpa temuan: token sesi tidak berganti saat halaman dibuka (pulihkanSesi mengembalikan token yang sama), jadi tidak ada pengosongan palsu; teks peringatan modal pembaruan bersifat umum ("Selesaikan input Anda ... sebelum refresh"); index.html hanya berubah versi; modul baru ikut ?v=20271231 dari pemuatnya.

**Perbaikan tampilan formulir (permintaan user 2026-12-23, lokal, belum tayang):** (1) formulir dibagi tiga bingkai berwarna berjudul: Data Penerima (biru), Isian Perbaikan (kuning), Berkas Pendukung (hijau); (2) unggah KTP/Buku Rekening kini kotak garis-putus dengan tombol besar berikon kamera "Pilih / Ambil Foto ..." (input berkas di dalam label; sr-only), berubah hijau + tombol "Ganti ..." + pratinjau gambar setelah dipilih, merah bila ditolak; (3) CSS dibangun ulang (?v=20271071). Uji layar +4 pemeriksaan.
**Pertanyaan user: apakah perubahan nama/nomor rekening langsung memperbarui database pembayaran?** TIDAK. Lapor Retur hanya MENYIMPAN laporan (tabel lapor_retur) dan berkas; data_detail (sumber Pembayaran) tidak disentuh. Pembaruan data penerima dari laporan dijadwalkan di tab admin berikutnya "Proses Retur" (bagian 11) setelah Admin Utama memeriksa foto.

**Laporan user 2026-12-23: tombol "Muat ulang" terasa tidak berbuat apa-apa (lokal, belum tayang).** Penyebab: tombol memang memanggil server dan menggambar ulang, tetapi datanya sama dan tidak ada tanda apa pun. Perbaikan: tombol berputar "Memuat..." dan terkunci, tabel laporan "Memuat...", lalu pemberitahuan "Data diperbarui: N data retur, M laporan bulan X." (atau pesan gagal). Uji layar +3 pemeriksaan, 2 mutasi terdeteksi. Catatan: situs menyajikan /js/ dengan `max-age=0, must-revalidate`, jadi perubahan JS tanpa menaikkan ?v= tetap sampai ke browser.

**Tinjauan ulang 2026-12-23 (Muat ulang):** saat sinyal putus satu klik memunculkan 3 pemberitahuan merah bertumpuk (2 pemuat tabel + "Sebagian data gagal") -> kini 1: pesan "Sebagian" dihapus (teks di tabel sudah menjelaskan) dan pesan galat kembar dalam 2 detik diredam. Bulan diganti selagi memuat -> pemberitahuan tidak menampilkan angka bulan lama. Uji layar +1 (sinyal putus = tepat 1 merah), 2 mutasi terdeteksi.

**Warna tab & bingkai isian (permintaan user 2026-12-23, lokal):** tiap tab di halaman Retur & Kematian punya warna SENDIRI, dan kolom isian di halamannya ikut warna itu: Import Excel = violet, Lapor Retur = teal (border-2, CSS ?v=20271072). Tab baru nanti WAJIB warna lain yang belum dipakai (mis. orange, fuchsia, cyan) lewat `TAB_DALAM` + `WARNA_TAB` di app-retur-kematian.js (kelas ditulis lengkap agar terbaca Tailwind). Uji layar retur-kematian memeriksa rona warna (2 mutasi terdeteksi).

**Tombol Reset (permintaan user 2026-12-23, lokal):** di samping "Muat ulang" (`lapor-reset`). Mengosongkan kolom Cari NIK, pesan hasil periksa, pencarian, centang "Tampilkan yang sudah dilaporkan", dan menutup formulir. Pilihan bulan SENGAJA tidak diubah (menentukan data yang tampil, bukan isian). Bila formulir terbuka: dialog konfirmasi dulu (foto terbuang); ditolak saat sedang mengirim. Jawaban Cari NIK yang masih ditunggu dibuat basi (`urutanPeriksa++`) agar tidak membuka formulir sesudah Reset. Uji layar +8 pemeriksaan, 4 mutasi terdeteksi. Tanpa kelas CSS baru. Tinjauan ulang: + pemberitahuan "Halaman Lapor Retur dikosongkan. Bulan X tetap dipilih." (tanpa itu, klik saat kolom sudah kosong terasa tidak bekerja).
