# Rencana: Tools dibagi 2 halaman (Pembayaran & Retur) + olah data retur bulanan

Status: **v2 disetujui 2026-12-21** (termasuk aturan pencocokan §7.1). **T1 SELESAI LOKAL** di `wt-retur` (branch `feat/tools-pembayaran-retur`), belum commit/deploy: sub-halaman dibangun `public/js/app-tools-subhalaman.js` yang dimuat malas utk UTAMA (index.html tidak bertambah baris; app-pesan-periode & api-bridge ?v=20271225); uji layar `scripts/uji/layar/tools-subhalaman.mjs` lulus; 889 uji node: 3 gagal yang sama dgn origin/main. Layar Retur T4 diisi lewat skrip ini / app-retur-bulanan.js (bukan index.html).
**T2 SELESAI LOKAL:** `supabase/migrations/20261221230000_retur_bulanan.sql` (BELUM diterapkan ke produksi) + `scripts/uji/retur-bulanan-migrasi-pg.test.mjs` 6/6 lulus (PGlite via PGLITE_DIR). Beda dari §4.1: kolom jumlah_* dan diperbarui_at tidak disimpan (dihitung dari baris; timpa = hapus lalu tulis); tambah batasan: baris tak cocok tidak boleh berisi data penerima.
Akses: **khusus Admin Utama** (server menolak peran lain, bukan hanya tombol disembunyikan).

## 1. Tujuan

1. Halaman **Tools** dibagi dua: **Pembayaran** (isi yang sekarang, tidak berubah cara kerjanya) dan **Retur** (baru).
2. Di halaman Retur, admin mengunggah Excel retur dari bank (hanya **nomor rekening + nama**). Sistem melengkapinya menjadi
   **Data Retur bulan N** dengan kolom:

   `NO | NAMA PADA REKENING | NIK | JK | ALAMAT | LAYANAN | NOMOR REKENING | KECAMATAN | KELURAHAN | NO. KONTAK | STATUS`
3. Hasilnya **disimpan** sebagai data retur bulan N, bisa dibuka lagi dan diunduh sebagai Excel.

Di luar cakupan rencana ini: laporan kematian, usul perbaikan rekening, Dashboard, dan pemindahan aplikasi Retur lama.

## 2. Fakta dari pemeriksaan (2026-12-21)

| Hal | Temuan | Akibat |
|---|---|---|
| Sumber pelengkap | `data_detail` punya semua kolom yang dibutuhkan (nik, jenis_kelamin, alamat, layanan, kecamatan, kelurahan, no_kontak, nama_rekening, nomor_rekening, status) | Tidak perlu tabel sumber baru |
| Kunci pencocokan | Tahun 2027: 13.045 baris, **13.045 rekening unik**, 0 kosong. Tahun 2026: 1 rekening dipakai 2 baris | Pencocokan per rekening aman, asal **tahun ditentukan** |
| Cara lama | Aplikasi Retur lama (`prosesEksportData`, Kode.gs) mencocokkan nomor rekening persis ke Data Detail; yang tidak ketemu dibuat daftar "Tidak ditemukan di Data Detail" | Logika sama dipertahankan, tidak menebak |
| Format Excel bank (catatan lama) | A1 = nama bulan, baris 3 = judul `NO. REK | NAMA`, data mulai baris 4 | Perlu dikonfirmasi (R1) |
| Batas CPU Supabase | Excel besar di server pernah gagal (HTTP 546) | Excel **dibaca dan disusun di browser** (exceljs sudah ada di `/js/vendor/`); server hanya menerima daftar rekening |
| Tabel lama | 8 tabel `retur_*` sudah dihapus 31 Okt | Nama tabel baru dibuat berbeda supaya tidak tertukar riwayatnya |

## 3. Alur kerja admin (yang akan dibangun)

1. Buka **Tools > Retur**, pilih **tahun + bulan**.
2. Pilih berkas Excel dari bank. Browser membaca kolom rekening + nama.
3. Klik **Proses**. Server mencocokkan rekening ke `data_detail` tahun itu dan mengembalikan **pratinjau**:
   - **Ditemukan**: baris lengkap 11 kolom.
   - **Tidak ditemukan**: rekening + nama dari bank, ditandai merah, tetap ikut disimpan (R4).
   - **Ganda di berkas**: rekening yang muncul 2x di Excel bank, ditandai.
4. Admin memeriksa pratinjau lalu klik **Simpan sebagai Data Retur bulan N**.
5. Data tersimpan; tampil di daftar "Data retur tersimpan" (bulan, jumlah, ditemukan/tidak, diunggah oleh, waktu).
   Dari daftar itu bisa **Lihat**, **Unduh Excel**, dan **Hapus** (dengan konfirmasi).

## 4. Rancangan teknis

### 4.1 Database (1 migrasi, hanya menambah tabel)

- `retur_bulan`: id, tahun, bulan, nama_berkas, jumlah_baris, jumlah_ditemukan, dibuat_oleh_akun_id, dibuat_at, diperbarui_at.
  Unik (tahun, bulan) -> satu data retur per bulan (lihat R5).
- `retur_bulan_baris`: id, retur_bulan_id (FK, hapus berantai), no, nama_rekening_bank, nomor_rekening,
  data_detail_id (boleh kosong), nik, jenis_kelamin, alamat, layanan, kecamatan, kelurahan, no_kontak, status, ditemukan (bool).
- Isi kolom **disalin saat disimpan** (potret), supaya data retur bulan N tidak ikut berubah bila Data Detail diedit kemudian.
- RLS aktif, hak `anon`/`authenticated` dicabut (sama dengan tabel lain hasil audit 4 Nov).

### 4.2 Server (fungsi `api`, domain baru `returBulanan.ts`)

| Aksi | Guna |
|---|---|
| `pratinjauReturBulanan` | Terima tahun + daftar {rekening, nama}; 1 kueri `where tahun = ? and nomor_rekening = any(?)`; kembalikan baris lengkap. Tidak menulis |
| `simpanReturBulanan` | Cocokkan ulang di server (tidak percaya data dari browser), simpan dalam 1 transaksi |
| `daftarReturBulanan` | Daftar bulan tersimpan |
| `ambilReturBulanan` | Baris satu bulan (untuk lihat & unduh Excel) |
| `hapusReturBulanan` | Hapus satu bulan |

Semua: wajib sesi + `role = 'UTAMA'`, didaftarkan di gerbang aksi. Nomor rekening dirapikan sama di kedua sisi
(buang spasi, titik, tanda petik) sebelum dicocokkan.

### 4.3 Layar

- `index.html` panel Tools: dua sub-tab **Pembayaran | Retur**. Isi Pembayaran dipindah utuh ke sub-tab pertama.
- Berkas baru `public/js/app-retur-bulanan.js` (jangan menambah isi `app-transaksi.js` / `index.html` yang sudah >3.500 baris,
  lihat catatan pecah berkas): baca Excel, pratinjau, simpan, daftar, unduh Excel (disusun di browser).
- Kelas Tailwind baru -> `npm run build:css` + commit CSS.

## 5. Tahapan

| Tahap | Isi | Tayang? |
|---|---|---|
| T1 | Tools dibagi 2 sub-tab; halaman Retur masih berisi "segera hadir" | Bisa ditayangkan sendiri (hanya layar) |
| T2 | Migrasi 2 tabel (dijalankan lewat SQL Editor / izin Anda) | Tidak terlihat pengguna |
| T3 | Aksi server + uji (harness tiruan + uji Postgres) | Deploy fungsi `api` |
| T4 | Layar Retur lengkap + uji layar | Deploy Worker |
| T5 | Uji nyata oleh Anda dengan 1 berkas bank asli, cocokkan hasilnya dengan olahan manual Anda | - |

Setiap tahap: kode + uji di salinan kerja terpisah, ditinjau, lalu tunggu izin "tayangkan".

## 6. Risiko

- **Nol di depan rekening hilang**: bila sel rekening di Excel bank berformat angka, `0123...` terbaca `123...` -> tidak ketemu.
  Mitigasi: baca sebagai teks; bila panjang tak wajar, tampilkan peringatan di pratinjau. Perlu contoh berkas (R1).
- **Tahun salah pilih**: rekening 2026 dan 2027 bisa beda. Tahun wajib dipilih dan tercetak di judul data.
- **Data retur ditimpa**: simpan ulang bulan yang sama hanya dengan konfirmasi jelas (R5).

## 7. Jawaban user (2026-12-21) -> keputusan

| No | Jawaban | Penerapan |
|---|---|---|
| R1 | Contoh dikirim: A1 = nama bulan, A3/B3 = `NO. REK` / `NAMA`, data mulai baris 4, rekening berformat teks | Pembaca Excel memakai tata letak ini; bulan di A1 dibandingkan dgn bulan yang dipilih (peringatan bila beda) |
| R2 | STATUS bawaan = **BELUM DIUSULKAN UNTUK PERBAIKAN RETUR**; perubahan status dibahas nanti | Kolom `status` diisi teks bawaan itu; belum ada tombol ubah status |
| R3 | Data **2027** | Pencocokan ke `data_detail` tahun 2027 saja; pilihan tahun tidak ditampilkan |
| R4 | Disimpan dengan tanda untuk diperbaiki | Baris tidak cocok ikut tersimpan dgn penanda |
| R5 | Timpa | Simpan ulang bulan yang sama menghapus baris lama lalu menulis baru dalam 1 transaksi, setelah konfirmasi |
| R6 | Tidak | Satu berkas per bulan |
| R7 | (belum paham) -> usulan bawaan | Excel unduhan: baris 1 judul "DATA RETUR BULAN <BULAN> 2027", lalu tabel 11 kolom |
| R8 | Ada, disiapkan nanti | Rencana terpisah |

### 7.1 Temuan dari contoh berkas: rekening sama, nama berbeda

Di contoh Februari, `99900000000001` muncul utk WARGA SATU dan WARGA DUA; di data 2027 rekening itu milik WARGA DUA.
`99900000000002` muncul utk WARGA TIGA dan WARGA EMPAT; milik WARGA TIGA. Bila dicocokkan hanya lewat rekening,
WARGA SATU dan WARGA EMPAT akan terisi NIK/alamat orang lain.

Aturan pencocokan (usulan, menunggu persetujuan user):
- **COCOK**: rekening ditemukan DAN nama bank = `nama_rekening` (atau `nama`) setelah dirapikan (huruf besar, spasi ganda, titik/koma dibuang) -> 11 kolom diisi.
- **NAMA BERBEDA**: rekening ditemukan, nama lain -> kolom data penerima TIDAK diisi; nama pemilik rekening di data 2027 ditampilkan sebagai petunjuk.
- **TIDAK DITEMUKAN**: rekening tidak ada di data 2027.
Kolom `ditemukan` (bool) di §4.1 diganti `hasil_cocok` (COCOK | NAMA BERBEDA | TIDAK DITEMUKAN) + `nama_pemilik_rekening` (petunjuk).

## 8. Pertanyaan awal (sudah dijawab, lihat §7)

- **R1.** Bisa kirim 1 contoh Excel dari bank (boleh disamarkan)? Apakah formatnya masih A1 = bulan, baris 3 judul, data mulai baris 4?
- **R2.** Kolom **STATUS** diisi apa? (a) status penerima dari Data Detail (mis. AKTIF), (b) status retur yang Anda tentukan
  (mis. RETUR / SUDAH DIPERBAIKI / SUDAH DIBAYAR), atau (c) lainnya.
- **R3.** Dicocokkan ke Data Detail **tahun berapa**? Selalu tahun dari bulan yang dipilih, atau boleh pilih?
- **R4.** Rekening yang **tidak ditemukan**: ikut disimpan (ditandai) atau hanya ditampilkan lalu dibuang?
- **R5.** Bila bulan N **diunggah lagi**: timpa data lama, tambahkan ke data lama, atau ditolak?
- **R6.** Apakah satu bulan bisa menerima **lebih dari satu berkas** retur dari bank (mis. dua bank / dua tahap)?
- **R7.** Excel hasil unduhan perlu **judul/kop** tertentu, atau cukup tabel 11 kolom?
- **R8.** Apakah ada **tindak lanjut** setelah tersimpan (mis. ubah status jadi sudah diperbaiki, atau masuk pembayaran ulang)?
  Kalau ada, dibuat di rencana terpisah setelah ini.

**T3 SELESAI LOKAL (2026-12-21):** aksi pratinjau/simpan/daftar/ambil/hapusReturBulanan (khusus UTAMA) di `domains/returBulanan.ts` + aturan murni `_shared/returCocok.ts`; 11 uji server + 6 uji migrasi lulus (PGlite). Kueri pencocokan diukur di produksi (hanya baca): 58 ms (regexp 1.360 ms, tidak dipakai). Belum commit/deploy. T4: aksi baca (pratinjau/daftar/ambil) tambahkan ke AKSI_BACA_AMAN_DIRETRY di api-bridge.js; kirim rekening sebagai TEKS; simpan balas perluKonfirmasi bila bulan sudah ada.

**T4 SELESAI LOKAL (2026-12-21):** layar di `public/js/app-retur-bulanan.js` (dimuat saat sub-halaman Retur dibuka); uji layar `scripts/uji/layar/retur-bulanan.mjs` + `tools-subhalaman.mjs` lulus; CSS ?v=20271068. Belum commit/deploy. Urutan rilis: (1) terapkan migrasi 20261221230000, (2) commit + push main, (3) deploy fungsi api, (4) npm run deploy (Worker), (5) T5 user uji berkas bank asli. Belum ada: ubah/perbaiki baris bertanda di dalam aplikasi (sementara: perbaiki data/berkas lalu unggah ulang = timpa).

## Review menyeluruh T1-T4 (2026-12-21)

Diperiksa: data produksi (hanya baca), driver postgres.js asli, seluruh `index.ts` lewat HTTP (penolakan peran), layar di Chrome.

Ditemukan dan diperbaiki (tiap temuan punya uji yang gagal dulu):
- Tombol Proses macet bila "Lihat" diklik saat proses berjalan dan gagal.
- Berkas yang dipilih saat penyimpanan berjalan ikut terhapus.
- Pilihan bulan tertinggal sesudah simpan (risiko bulan berikutnya tersimpan di bulan lama).
- Konfirmasi ganti tidak menyebut bulan di A1 yang berbeda.
- Berkas berlembar banyak: hanya lembar pertama dibaca, sisanya diabaikan diam-diam.
- Rekening bukan 14 digit kini diperingatkan.
- Daftar tersimpan bisa basi (api-bridge menggabungkan permintaan berargumen sama).
- Karakter tak terlihat dan tanda kutip kiri kini diabaikan saat mencocokkan.

Belum ditangani (diketahui):
- Tabel retur tidak punya cadangan otomatis (paket gratis).
- Timpa mengganti seluruh baris, termasuk perubahan status nanti (bahas saat tahap status).
- Pencocokan memakai Data Detail saat ini; `.xls` tidak didukung; belum ada edit baris bertanda.
- Perlu uji dengan berkas bank asli.

Uji: 907, lulus 901, gagal 4 (sama di origin/main), dilewati 2.

## Cadangan ke Drive (2026-12-21)

Permintaan user: cadangan data tiap bulan di folder Drive 1GdzJJtuIoVnWH9f0MLMV5mcDVur6IBQb.
- Satu berkas `Data_Retur_<BULAN>_2027.xlsx` per bulan (Excel sama dengan tombol Unduh), dikirim otomatis sesudah Simpan; bisa diulang lewat tombol "Cadangkan ke Drive".
- Jalur: browser -> aksi `cadangkanReturBulanan` (UTAMA) -> Apps Script (proyek TERSENDIRI `gas/cadangan-retur/Kode.gs`, kata sandi sendiri) -> DriveApp. Tanpa izin Google baru.
- Simpan ulang: berkas baru dibuat, yang lama ke Sampah. Hapus di aplikasi TIDAK menghapus cadangan.
- Rancangan awal (tab di spreadsheet cadangan) dibatalkan; `backup-spreadsheet` tidak berubah.

Rilis (tambahan, oleh user): buat proyek Apps Script BARU dari `gas/cadangan-retur/Kode.gs`, jalankan `siapkan()`, deploy Web app (Execute as Me, Anyone), isi secret `GAS_CADANGAN_URL` + `GAS_CADANGAN_SECRET` di Supabase. Proyek unggah berkas tidak disentuh.

Catatan: editor proyek lama "Sistem Input DJPM 2027" berisi kode versi 2026-09-17 (tertinggal dari yang ter-deploy) -- jangan dibuat versi baru darinya.

## Format berkas bank (2026-12-22)
User mengirim format baru: tanpa nama bulan di A1, judul `NO. REK | NAMA` di baris 1, data mulai baris 2. Sudah terbaca tanpa ubah kode (judul dicari di 10 baris pertama); bulan dipilih manual. Keterangan di layar diperbarui; uji layar ditambah.

## Tombol baru "Retur & Kematian" (2026-12-22, LOKAL, belum tayang)
- Tombol lama (`btn-retur-kematian`, SSO ke aplikasi Retur terpisah) DIHAPUS: tombol, handler klik di app-core.js, aksi server `buatTokenSSORetur` (domains/sso.ts dihapus), uji lama `retur-dalam-pengembangan`.
- Tombol baru `tab-retur-kematian` (khusus Admin Utama) membuka panel `panel-retur-kematian` dari modul malas `public/js/app-retur-kematian.js` (hanya dimuat untuk UTAMA). Isi masih kosong ("sedang disiapkan") + pintasan ke Tools > Retur. Kode baru untuk modul Retur & Kematian ditulis di berkas ini.
- Versi skrip inti disamakan ke 20271228 (api-bridge, app-core, app-transaksi, app-admin, app-kelola-data, alamat-tugas, app-pesan-periode) dan CSS ?v=20271069 (kelas amber tombol lama tak dipakai lagi).
- Uji: `scripts/uji/layar/retur-kematian.mjs` (22 cek). Suite penuh: 905 lulus, 2 gagal bawaan (tanggal-sensitif, sudah ada di origin/main).
- Aplikasi Retur lama (retur.djpmkotamedan.web.id) tetap hidup tapi tak ditautkan lagi. Secret `SSO_SECRET_KEY` / `SSO_URL_RETUR` di Supabase boleh dihapus kemudian.

## Retur dipindah ke Retur & Kematian > Import Excel (2026-12-22, LOKAL)
- Sub-navigasi Tools (Pembayaran | Retur) dihapus: Tools kembali satu halaman Pembayaran (app-tools-subhalaman.js dihapus).
- Halaman Retur & Kematian kini bertab; tab pertama 'Import Excel' memuat app-retur-bulanan.js (tab lain dibuat satu per satu: tambah di TAB_DALAM + BUKA_TAB pada app-retur-kematian.js).
- Versi skrip inti disamakan 20271229.
