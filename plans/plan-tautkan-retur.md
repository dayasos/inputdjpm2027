# Rencana: Tombol "Tautkan" untuk baris NAMA BERBEDA (Import Excel)

Tanggal: 2026-12-24. Lanjutan K15 di `plans/plan-proses-retur.md` (Tahap 9). Status: **RENCANA, belum ada kode.**

## 1. Masalah

Import Excel mencocokkan setiap baris berkas bank (nomor rekening + nama) ke data penerima 2027:
- **COCOK**: rekening ditemukan DAN nama di bank sama dengan nama rekening/nama penerima, dan tepat satu penerima. Baris mendapat NIK.
- **NAMA BERBEDA**: rekening ditemukan, tetapi namanya tidak sama (atau ada dua penerima bernama sama pada rekening itu). Baris TANPA NIK.
- **TIDAK DITEMUKAN**: rekening tidak ada di data 2027.

Seluruh alur sesudahnya (Lapor Retur, Proses Retur, rekap "belum diusulkan", Excel) hanya memakai baris **COCOK** dan menghubungkan lewat
(tahun, bulan, NIK). Akibatnya penerima pada baris NAMA BERBEDA **tidak bisa dilaporkan petugas** dan tidak pernah sampai ke Proses Retur.

Data produksi (dibaca 2026-12-24): Data Retur JANUARI 142 baris = 9 COCOK, 13 NAMA BERBEDA, 120 TIDAK DITEMUKAN. Dari 13 NAMA BERBEDA:
semuanya satu pemilik rekening; 12 baris kata pertama namanya pun berbeda (bukan sekadar singkatan). Artinya Tautkan **harus** diputuskan
manusia dengan melihat kedua nama; sistem tidak boleh menebak.

## 2. Temuan penting yang menentukan rancangan

Import ulang bulan yang sama (Ganti) **dibolehkan** selama laporannya masih DIUSULKAN (K14). Import ulang menghapus semua baris lalu
mencocokkan ulang dari nol. Bila tautan hanya ditulis di baris:
1. Admin menautkan baris WARGA X (NAMA BERBEDA -> COCOK).
2. Petugas melaporkan WARGA X (laporan DIUSULKAN).
3. Admin mengimpor ulang berkas JANUARI (mis. berkas bank revisi). Tautan hilang, baris kembali NAMA BERBEDA tanpa NIK.
4. Laporan WARGA X kini yatim: Proses Retur menolaknya ("NIK tidak lagi tercantum sebagai COCOK di Data Retur JANUARI").

Maka tautan **disimpan terpisah** (tabel baru) dan **diterapkan ulang otomatis** setiap kali bulan itu dicocokkan (pratinjau maupun simpan).

## 3. Cara kerja (usulan)

1. Di Import Excel > Data Retur Tersimpan > **Lihat**, baris NAMA BERBEDA mendapat tombol **Tautkan** (hanya Admin Utama; tab ini memang khusus Admin Utama).
2. Dialog Tautkan menampilkan:
   - nama di berkas bank + nomor rekening;
   - daftar penerima 2027 yang memakai rekening itu SAAT INI (nama, nama rekening, NIK, layanan, kecamatan/kelurahan, status). Tidak bisa
     mengetik NIK bebas: pilihan hanya dari pemilik rekening itu;
   - alasan wajib (min. 10 karakter), mis. "Nama di bank nama lama sebelum menikah; dicek lewat buku tabungan";
   - centang "Saya sudah memastikan rekening ini milik penerima yang dipilih".
3. Simpan: baris itu (dan baris lain di bulan yang SAMA dengan rekening + nama bank yang sama) menjadi **COCOK**, data penerima terisi dari
   data 2027 saat itu, dan diberi tanda **DITAUTKAN** (siapa, kapan, alasan tercatat). Petugas langsung bisa melaporkannya.
4. Baris DITAUTKAN punya tombol **Lepas tautan** (alasan wajib). Ditolak bila NIK itu sudah punya laporan retur aktif di bulan itu
   (DIUSULKAN/DIPROSES/KENDALA/SUDAH DIBAYARKAN). Batalkan laporannya dulu bila memang salah tautan.
5. Saat bulan itu diimpor ulang, tautan diterapkan lagi otomatis **hanya bila** rekening itu masih tercatat milik penerima yang sama dan nama
   di berkas bank sama persis (setelah dirapikan: huruf besar, spasi, titik/koma). Bila tidak lagi berlaku (mis. rekening penerima sudah
   diperbaiki lewat Proses Retur), baris tetap NAMA BERBEDA/TIDAK DITEMUKAN dan pratinjau memberi tahu "N tautan lama tidak berlaku lagi".
6. Pencocokan otomatis tetap menang: bila nama sudah sama (COCOK biasa), tautan tidak dipakai.

## 4. Keputusan yang perlu dijawab user

| No | Pertanyaan | Usul saya |
|---|---|---|
| **T1** | Tautan berlaku untuk bulan itu saja, atau otomatis juga untuk bulan lain 2027 yang memuat rekening + nama bank yang sama? | **Bulan itu saja** (tetap diingat saat bulan itu diimpor ulang). Setiap bulan diperiksa manusia; jumlahnya kecil (13 di JANUARI). Bila nanti terasa berulang, bisa diperluas |
| **T2** | Siapa yang boleh Tautkan / Lepas? | **Admin Utama saja** (sesuai K15) |
| **T3** | Alasan wajib? | **Ya**, min. 10 karakter, untuk Tautkan dan Lepas; tercatat siapa/kapan |
| **T4** | Lepas tautan bila sudah ada laporan aktif | **Ditolak**; batalkan laporannya dulu |
| **T5** | Baris TIDAK DITEMUKAN ikut bisa ditautkan? | **Tidak** (tidak ada calon dari data; rekening di bank memang tidak tercatat). Di luar cakupan |
| **T6** | Sesudah Tautkan/Lepas, salinan Excel di Drive diperbarui otomatis? | **Ya**, seperti sesudah Simpan (berjalan di belakang; gagal tidak membatalkan tautan) |
| **T7** | Penanda di Excel Data Retur | Baris DITAUTKAN diberi warna biru muda dan kolom tambahan KETERANGAN "DITAUTKAN ADMIN: <alasan>" (kolom hanya muncul bila ada) |

## 5. Rancangan teknis

### 5.1 Migrasi (aman, hanya menambah)
- Tabel baru `retur_tautan`: `id`, `tahun`, `bulan`, `nomor_rekening` (sudah dirapikan), `nama_bank_rapi` (kunci pembanding),
  `nama_rekening_bank` (asli, untuk tampilan), `nik` (16 digit), `alasan`, `dibuat_oleh_akun_id` (FK akun, set null), `dibuat_oleh`, `dibuat_at`,
  `dilepas_at`, `dilepas_oleh`, `alasan_lepas`. Lepas = ditandai, TIDAK dihapus (riwayat). Indeks unik sebagian
  (tahun, bulan, nomor_rekening, nama_bank_rapi) `where dilepas_at is null`: satu tautan aktif per kunci.
- `retur_bulan_baris`: kolom `ditautkan boolean not null default false` + batasan `not ditautkan or hasil_cocok = 'COCOK'`.
- RLS aktif tanpa policy + cabut hak anon/authenticated (pola tabel retur lain).

### 5.2 Server
- `_shared/returCocok.ts` `cocokkan()`: parameter tambahan daftar tautan aktif bulan itu. Urutan: COCOK biasa > tautan (NIK harus salah satu
  pemilik rekening itu SAAT INI, tepat satu baris data) > NAMA BERBEDA/TIDAK DITEMUKAN. Keluaran baris + `ditautkan`; ringkasan +
  `ditautkan` dan `tautanTakBerlaku`.
- `returBulanan.ts`: pratinjau & simpan membaca tautan aktif. Pada simpan (Ganti), pembacaan tautan + pencocokan dipindah ke DALAM transaksi
  sesudah mengunci baris kepala bulan (`for update`), agar Tautkan yang berbarengan tidak terlewat.
- Aksi baru (Admin Utama, `wajibUtama`):
  - `calonTautanRetur(token, bulan, no)` (baca saja): baris + calon pemilik rekening saat ini.
  - `tautkanReturBulanan(token, bulan, no, nik, alasan)`: dalam satu transaksi: kunci kepala bulan, periksa baris masih NAMA BERBEDA dengan
    rekening + nama yang sama, NIK masih pemilik rekening itu, simpan tautan, ubah baris (semua baris bulan itu dengan kunci sama) menjadi COCOK
    + isi data + `ditautkan`.
  - `lepasTautanRetur(token, bulan, no, alasan)`: kunci kepala bulan + baris, tolak bila ada laporan aktif NIK itu di bulan itu, tandai tautan
    dilepas, kembalikan baris ke NAMA BERBEDA (data penerima dikosongkan, nama pemilik diisi ulang).
  - `ambilReturBulanan` ikut mengirim `ditautkan` + siapa/kapan/alasan.
- Router `index.ts`, `api-bridge.js` (aksi tulis tidak diulang otomatis), daftar peran (verifikator tidak boleh) diperbarui.
- Lapor Retur & Proses Retur **tidak perlu diubah**: baris DITAUTKAN adalah baris COCOK biasa bagi mereka.
- Celah balapan yang diterima (sama dengan Ganti Data Retur yang sudah ada): petugas memeriksa NIK tepat sebelum admin melepas tautan, lalu
  laporan tersimpan sesudahnya. Akibatnya terlihat (Proses Retur menolak laporan itu dengan alasan jelas), tidak diam-diam.

### 5.3 Layar (`app-retur-bulanan.js`)
- Tabel Data Tersimpan: baris NAMA BERBEDA + tombol Tautkan; baris DITAUTKAN berlatar biru muda, label "DITAUTKAN oleh X, tanggal" +
  tombol Lepas. Ringkasan: "Cocok 10 (1 ditautkan)".
- Pratinjau (belum disimpan): tautan yang berlaku tampil sebagai label saja (tanpa tombol); peringatan bila ada tautan lama yang tak berlaku.
- Dialog di lapisan `z-[460]` (sama dengan Proses Retur), galat tampil di dalam dialog, ESC/fokus lewat `modal-a11y.js`.
- Excel Data Retur/cadangan Drive: warna + KETERANGAN (T7).

## 6. Uji
- Murni: `cocokkan` dengan tautan (berlaku, NIK bukan pemilik lagi, dua pemilik, COCOK biasa menang, nama dirapikan, ganda di berkas).
- PGlite + migrasi asli: tautkan/lepas, tolak bukan Admin Utama, tolak NIK bukan pemilik, tolak baris bukan NAMA BERBEDA, tolak lepas saat
  ada laporan, Ganti bulan menerapkan ulang tautan (laporan tidak yatim), tautan tak berlaku sesudah rekening berubah, Hapus bulan lalu impor
  ulang, alur penuh: Tautkan -> Lapor Retur -> Proses Retur.
- Migrasi: batasan `ditautkan`, indeks unik sebagian, RLS, idempoten, petunjuk pembatalan dijalankan.
- Layar Chrome (`scripts/uji/layar/retur-bulanan.mjs`): tombol, dialog, alasan, centang, galat, Lepas, ESC, 375 px, keluar akun saat dialog terbuka.
- Mutasi pada aturan penting; suite penuh; `check-css`.

## 7. Tahapan (izin per tahap)
1. Migrasi + uji migrasi (lokal).
2. Server + uji (lokal).
3. Layar + Excel + uji layar (lokal).
4. Tinjauan menyeluruh.
5. Tayang atas izin per langkah: migrasi -> `api` -> naikkan `?v=` + push -> Worker. Uji nyata pada 1 baris NAMA BERBEDA JANUARI, lalu
   Lepas lagi bila diminta.

## 8. Catatan kemajuan
- 2026-12-24: rencana ditulis; menunggu jawaban T1-T7.
- 2026-12-24: DITUNDA oleh user sampai data retur sebenarnya dari bank tersedia (lalu lihat ulang jumlah/jenis baris NAMA BERBEDA dan tanyakan T1-T7).
