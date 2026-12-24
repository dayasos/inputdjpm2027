# Rencana: Tab "Lapor Kematian" di halaman Retur & Kematian

Disusun 2026-12-23. Status: **Tahap 1 selesai (lokal), lihat bagian 15.** Semua keputusan K1-K12 disetujui user 2026-12-23 ("semua setuju", lihat 13.1).

Permintaan user:
1. Konsep diambil dari Retur & Kematian yang lama.
2. Data yang dilaporkan **harus mengubah status aktif dan tanggal status** penerima di database.
3. Rencana detail dan menyeluruh.

---

## 1. Ringkasan singkat

Petugas mencari penerima dengan NIK, mengisi jenis laporan (mis. MENINGGAL DUNIA), tanggal kejadian, dan mengunggah dokumen pendukung (surat kematian / SK). Begitu dikirim:

- `data_detail.status` penerima berubah, dari `AKTIF` menjadi mis. `MENINGGAL DUNIA`;
- `data_detail.tgl_status` diisi tanggal kejadian;
- laporan dicatat di tabel riwayat `status_penerima_laporan`;
- dokumen disimpan privat di Google Drive.

Semua itu terjadi dalam **satu transaksi**. Akibatnya penerima itu **tidak ikut** daftar pembayaran yang dibuat sesudahnya, karena modul Pembayaran hanya mengambil penerima berstatus AKTIF.

Sebagian besar server sudah ada (`domains/statusPenerima.ts`, dipertahankan saat modul lama dihapus 31 Okt). Pekerjaannya:
- menyesuaikan server itu dengan pola Lapor Retur (unggah lewat server, bukan tautan dari browser);
- menambal satu celah data;
- membuat tab dan layarnya.

---

## 2. Yang dipelajari dari aplikasi Retur lama

Sumber: folder `Retur 2027`, yaitu `Kode.gs` (`processFormKematian`, `_simpanBarisKematian`, `_updateStatusDataDetailByNik`, `cekPembayaranBPJSKematian`) dan `web/src/pages/KematianPage.tsx` + `kematian/model.ts`.

| Hal | Aplikasi lama | Rencana baru |
|---|---|---|
| Judul | "Laporan Kematian & Tidak Aktif" | Tab "Lapor Kematian" (lihat K1) |
| Isian | Nama & Jabatan Pelapor, Kecamatan, Kelurahan, Nama Penerima, NIK, Layanan, Status Laporan, Tanggal Peristiwa/Efektif, Keterangan (opsional), Dokumen pendukung (wajib) | Sama. **Bedanya:** data penerima tidak diketik manual, tetapi terisi otomatis dari database lewat Cari NIK (mencegah salah ketik nama/NIK/layanan) |
| Pilihan status | Sheet `db_laporan` + 2 status khusus Admin Utama (perlu verifikasi sandi admin) | Tabel `ref_status_laporan` (sudah ada di Supabase, isinya sama, lihat 4.2). Status khusus langsung tampil untuk akun UTAMA, tanpa sandi tambahan |
| Dokumen | JPG/PNG/PDF, anjuran maks. 5 MB, ke folder Drive kematian lama | JPG/PNG/PDF, foto dikecilkan otomatis, maks. 2 MB (sama dengan Lapor Retur), folder privat (K5, K8) |
| Efek ke data | Tulis baris ke sheet "Data Laporan Kematian" lalu ubah kolom STATUS & TGL_STATUS di sheet Data Detail **berdasarkan NIK** (baris pertama yang cocok), **langsung**, tanpa persetujuan | Sama: **langsung**. Bedanya: satu transaksi, baris dikunci, hak akses diperiksa server, riwayat lengkap (status sebelum & sesudah) |
| Tanggal status | TGL_STATUS = tanggal peristiwa yang diisi pelapor | Sama (K4) |
| Info BPJS | Bila status mengandung "MENINGGAL" dan NIK ada di 2 berkas pembayaran BPJS TK terbaru, muncul jendela "Jaminan Kematian (JKM)" berisi syarat klaim ahli waris (Akta Kematian, Surat Pernyataan Ahli Waris, Surat Kuasa, Formulir Klaim) | Dipertahankan (K12). Sumber: tabel `pembayaran_batch` jenis BPJS |
| Rekap | Menu "Data Tidak Aktif / Meninggal Dunia" (disaring wilayah, Kecamatan tidak melihat layanan Kemenag) | Daftar laporan di tab yang sama + Unduh Excel (server `statusRekap` / `statusUnduhExcelRekap` sudah ada) |
| Pembatalan | Tidak ada (diperbaiki manual di sheet) | Admin Utama: "Aktifkan Kembali" dengan alasan, tercatat (K6) |
| Import massal Hasil Monev / Laporan Semester GMM | Ada (menu GAS) | **Di luar cakupan** (lihat bagian 12) |

---

## 3. Keadaan database sekarang (diperiksa 2026-12-23)

- `data_detail` tahun 2027: **13.044 penerima, semuanya `AKTIF`**. Tiap NIK hanya muncul **sekali** per tahun (0 NIK ganda), jadi "satu NIK = satu penerima" aman.
- `data_detail` tahun 2026: 12.030 baris (arsip, disinkron harian). **Tidak disentuh** oleh fitur ini; hanya tahun aktif 2027.
- `tgl_status` bertipe `timestamptz`, default waktu baris dibuat. Tampilan "Tgl Status" untuk penerima AKTIF mengikuti Tanggal SK Wali Kota (dihitung saat membaca). Untuk penerima non-aktif tampil tanggal yang tersimpan.
- `status_penerima_laporan`: tabel riwayat sudah ada, **0 baris**, RLS aktif, tanpa hak anon/authenticated, kolom `jenis` hanya `NONAKTIF` / `AKTIVASI`.
- `ref_status_laporan` (urutan, kode, khusus UTAMA):
  1. MENINGGAL DUNIA
  2. MENGUNDURKAN DIRI
  3. SUDAH TIDAK AKTIF
  4. PERGANTIAN PENGURUS
  5. ASN/P3K
  6. LAINNYA
  7. HASIL MONEV TAHUN 2027 (khusus Admin Utama)
  8. TIDAK MENYERAHKAN LAPORAN KEGIATAN SEMESTER (khusus Admin Utama)
- `pembayaran_batch`: **masih kosong** (belum ada daftar pembayaran 2027). Akibatnya info BPJS JKM baru bisa muncul setelah ada daftar pembayaran BPJS.

---

## 4. Siapa membaca status penerima (dampak perubahan status)

Ini penting karena butir 2 permintaan user. Saya telusuri semua pembaca `data_detail.status` / `tgl_status`:

| Pembaca | Dampak setelah penerima dilaporkan MENINGGAL DUNIA |
|---|---|
| **Pembayaran** (`pembayaran.ts` `hitungBarisAktif`) | Hanya mengambil status yang **mengandung "AKTIF" dan tidak mengandung "TIDAK"**. Kedelapan status di 3 tidak lolos, jadi penerima **tidak masuk daftar pembayaran yang dibuat sesudah laporan**. Daftar yang **sudah dibuat sebelumnya tidak berubah sendiri** (perlu "Buat Ulang"; lihat K9) |
| **Data Detail** (Lihat Data > Data Detail, Detail Lengkap) | Kolom Status menampilkan status baru, Tgl Status = tanggal kejadian |
| **Lapor Retur** | Penerima tidak aktif sudah ditolak (lencana "Tidak aktif" di daftar retur). Bila ada laporan retur DIUSULKAN yang terlanjur dibuat, akan diberi tanda (6.4) |
| **Cadangan spreadsheet harian** (tab Data Detail) | Status & Tgl Status ikut tercermin otomatis pada cadangan berikutnya |
| **Cek Status publik** (`/cek-status`) | Membaca **status verifikasi** (Memenuhi Syarat), **bukan** status aktif, jadi warga tetap melihat "Memenuhi Syarat" (K10) |
| **Dashboard / Progres / Kuota** | Menghitung status verifikasi, jadi **tidak berubah** (penerima meninggal tetap terhitung MS dan memakai kuota). Terkait keputusan kuota yang masih menunggu pimpinan; di luar cakupan |

---

## 5. Temuan penting sebelum membangun

### T-1. Status bisa kembali AKTIF tanpa sengaja (WAJIB ditambal)

`data_detail` dibuat dan dihapus otomatis mengikuti status verifikasi (`pastikanDataDetailTersinkron` di `dataDetail.ts`):
- Penerima yang tidak lagi Memenuhi Syarat **dihapus** dari `data_detail` (dicatat di `log_arsip_data_detail`).
- Penerima yang (kembali) Memenuhi Syarat **dibuat ulang** dengan `status` bawaan **`AKTIF`**.

**Skenario konkret:** WARGA X dilaporkan MENINGGAL DUNIA pada 10 Januari. Pada 15 Januari, Admin mengoreksi verifikasinya MS → BTL (barisnya terhapus dari `data_detail`), lalu 20 Januari dikembalikan BTL → MS. Baris dibuat ulang dengan status **AKTIF**, sehingga WARGA X **ikut lagi di pembayaran Februari** walau sudah meninggal. Hal yang sama terjadi bila data dihapus lalu diinput ulang.

**Tambalan:** setiap kali baris `data_detail` tahun aktif dibuat, server menerapkan ulang status dari **laporan terakhir** penerima itu di `status_penerima_laporan`, kecuali laporan terakhirnya "Aktifkan Kembali". Pencocokan memakai `penerima_id` (kolom baru), bukan NIK saja, supaya tetap tepat bila NIK sempat dikoreksi. Diuji dengan skenario di atas.

Jalur lain yang menulis `data_detail` sudah diperiksa **tidak menyentuh status**:
- edit penerima (`penerima.ts`, daftar kolom salinan tanpa `status`);
- Kelola Data (`kelolaData.ts`);
- ganti nama rumah ibadah (`master.ts`);
- sinkron 2026 (hanya tahun 2026).

### T-2. Aksi lama `statusSimpanLaporan` masih aktif di server produksi

Tampilannya sudah dihapus 31 Okt, tetapi aksinya masih terdaftar di router. Aksi ini:
- menerima **tautan Drive apa pun** dari browser, cukup bentuknya mirip tautan Drive, tanpa memeriksa berkas sungguhan ada;
- bisa dipanggil akun **MUI** (yang di Lapor Retur sengaja tidak diizinkan).

Akun VERIFIKATOR sudah tertolak oleh gerbang daftar-putih.

**Skenario:** seseorang yang memegang akun Kecamatan/Kemenag/MUI dan paham cara memanggil API bisa menandai penerima di wilayahnya MENINGGAL DUNIA dengan "dokumen" palsu. Penerima itu hilang dari pembayaran berikutnya.

**Penutupan:** diganti aksi baru `simpanLaporKematian` yang **menerima berkasnya sendiri lalu mengunggahnya lewat server** (pola Lapor Retur), serta memeriksa peran. Aksi lama dicabut dari router pada tahap tayang. Bisa dipercepat lebih dulu bila user mau (K11).

### T-3. Status non-aktif ke status non-aktif lain

Kode lama hanya menolak bila status **sama persis**, sehingga SUDAH TIDAK AKTIF masih bisa dilaporkan lagi menjadi MENINGGAL DUNIA (tanggal status tertimpa). Usul: penerima yang sudah tidak aktif **ditolak** untuk laporan baru (K7).

---

## 6. Alur kerja di layar

### 6.1 Siapa yang bisa membuka tab

Usul (sama dengan Lapor Retur, K2): **Admin Utama, Kecamatan, Kemenag**. MUI dan VERIFIKATOR tidak.
- Kecamatan hanya menemukan penerima di kecamatannya, tanpa layanan rumpun Kemenag.
- Kemenag hanya layanannya.
- Admin Utama semua.
- Aturan aksesnya fungsi bersama yang sama dengan "Lihat Data" (`buatPenyaringAkses`), jadi tidak ditulis ulang.

### 6.2 Susunan layar

```
[ Import Excel ] [ Lapor Retur ] [ Lapor Kematian & Tidak Aktif ]   <- tab ke-3, warna sendiri (oranye), bingkai isian oranye

 [Muat ulang] [Reset]

 ┌ Cari NIK ─────────────────────────────────────────────┐
 │ NIK 16 digit  [______________]  [Periksa]              │
 │ (pesan hasil periksa)                                   │
 └────────────────────────────────────────────────────────┘

 ┌ Formulir (muncul setelah NIK sah) ─────────────────────┐
 │ [biru]  Data Penerima (dari database, tidak bisa diubah)│
 │         Nama, NIK, Layanan, Kecamatan/Kelurahan,         │
 │         Tempat Tugas, Status saat ini                    │
 │ [kuning] Isian Laporan                                   │
 │         Status Laporan*  (pilihan dari 4.2)              │
 │         Tanggal Peristiwa / Efektif*  (tidak boleh       │
 │                                         masa depan)      │
 │         Keterangan (wajib bila LAINNYA)                  │
 │         Nama Pelapor*, Jabatan Pelapor* (terisi profil)  │
 │ [hijau]  Dokumen Pendukung* (surat kematian / SK)        │
 │         [ Pilih / Ambil Foto Dokumen ]                   │
 │ [Kirim Laporan] [Tutup Formulir]                         │
 └────────────────────────────────────────────────────────┘

 Laporan Status Penerima 2027   [cari nama/NIK] [Unduh Excel]
 ┌ Tanggal │ Penerima │ Status │ Tgl Kejadian │ Pelapor │ Aksi ┐
 │ ...     │ ...      │ MENINGGAL DUNIA │ ...  │ ...     │ [Aktifkan Kembali]* │
 └────────────────────────────────────────────────────────────┘
 * tombol hanya untuk Admin Utama; tautan dokumen Drive juga hanya untuk Admin Utama
```

### 6.3 Pesan Cari NIK

| Keadaan | Pesan |
|---|---|
| Bukan 16 digit | "NIK harus 16 digit angka." (tanpa ke server) |
| Tidak ada / di luar akses | "NIK xxxx tidak terdaftar sebagai penerima 2027 atau berada di luar akses Anda." (tidak membocorkan keberadaan NIK di wilayah lain) |
| Sudah tidak aktif | "NIK xxxx Atas Nama ... sudah berstatus MENINGGAL DUNIA sejak 10-01-2027 (dilaporkan oleh ...). Hubungi Admin Utama bila keliru." |
| Bisa dilaporkan | "NIK xxxx Atas Nama ... berstatus AKTIF dan dapat dilaporkan.", lalu formulir terbuka |

### 6.4 Saat Kirim

1. Pemeriksaan di layar: isian wajib, tanggal, dokumen.
2. **Dialog konfirmasi yang tegas:** "Status WARGA X akan langsung berubah menjadi MENINGGAL DUNIA (tanggal 10-01-2027) dan tidak akan masuk daftar pembayaran yang dibuat sesudah ini. Perubahan hanya bisa dikembalikan oleh Admin Utama."
3. Berhasil: formulir tertutup, laporan muncul di daftar, pemberitahuan sukses.
   - Bila status mengandung MENINGGAL dan NIK tercatat di pembayaran BPJS TK terbaru: jendela **Jaminan Kematian (JKM)** dengan syarat klaim (teks persis dari aplikasi lama).
   - Bila penerima punya laporan **Lapor Retur DIUSULKAN** bulan ini: info "Penerima ini juga punya laporan retur yang belum diproses".
   - Bila daftar pembayaran bulan berjalan **sudah dibuat** sebelum laporan ini: info untuk Admin Utama "Daftar pembayaran BULAN X sudah dibuat sebelum laporan ini; buat ulang bila penerima ini harus dikeluarkan" (K9).

### 6.5 Aktifkan Kembali (Admin Utama)

Untuk laporan keliru atau penerima ternyata masih aktif:
1. Klik tombol, isi alasan (wajib, min. 10 karakter).
2. `status` kembali **AKTIF** dan `tgl_status` = saat itu.
3. Tercatat sebagai baris `AKTIVASI` di riwayat. Tidak ada yang dihapus.

Server `statusAktivasiKembali` sudah ada dan khusus UTAMA.

### 6.6 Tombol Muat ulang dan Reset

Perilaku disamakan dengan Lapor Retur:
- tombol berputar dan pemberitahuan "Data diperbarui";
- Reset mengosongkan isian dengan konfirmasi bila formulir terbuka;
- jawaban server yang terlambat diabaikan.

---

## 7. Database (migrasi baru, hanya MENAMBAH)

Tabel `status_penerima_laporan` **dipakai ulang** (riwayat; satu baris per kejadian, termasuk Aktifkan Kembali). Tidak perlu tabel log terpisah. Kolom baru:

| Kolom | Isi | Alasan |
|---|---|---|
| `penerima_id` | id penerima | Tambalan T-1 (cocok walau NIK dikoreksi) |
| `pelapor_username`, `pelapor_role` | akun pengirim | Jejak siapa yang menekan Kirim (nama pelapor diketik bebas) |
| `kode_berkas` | kode unik laporan | Nama berkas di Drive, pembuangan berkas bila simpan gagal (pola Lapor Retur) |
| `folder_drive_id` | folder dokumen | Pembuangan berkas yang tepat |

Tambahan lain:
- Indeks `(tahun, penerima_id, dibuat_at desc)` untuk "laporan terakhir".
- RLS tetap aktif, tetap tanpa hak anon/authenticated.
- Tabel kosong, jadi aman dan tanpa pengisian data lama.

Tidak ada perubahan pada `data_detail` (kolom `status`/`tgl_status` sudah ada).

---

## 8. Server (Edge Function `api`)

Berkas baru `domains/laporKematian.ts`. Bagian yang masih berguna dari `statusPenerima.ts` dipindah atau dipakai bersama:
- aturan tanggal;
- penanda aktif;
- pemeriksaan BPJS;
- rekap dan Excel.

| Aksi | Isi | Catatan |
|---|---|---|
| `getKonteksLaporKematian` | peran boleh?, profil pelapor (nama/jabatan), pilihan status (khusus UTAMA disaring) | baca |
| `periksaNikLaporKematian` | data penerima dalam akses + status sekarang + info BPJS + info laporan retur aktif | baca |
| `simpanLaporKematian` | isian + 1 berkas → unggah Drive → transaksi | tulis, **tidak** dicoba ulang otomatis |
| `daftarLaporKematian` | riwayat tahun aktif, disaring akses, pencarian | baca |
| `unduhExcelLaporKematian` | Excel riwayat (kolom mengikuti sheet "Data Laporan Kematian" lama + jenis + status sebelum) | baca |
| `aktifkanKembaliPenerima` | KHUSUS UTAMA, alasan wajib | tulis |

### 8.1 Urutan `simpanLaporKematian` (agar tidak ada data setengah jadi)

1. Sesi + peran (UTAMA / Kecamatan / Kemenag; MUI & VERIFIKATOR ditolak).
2. Periksa isian:
   - NIK 16 digit;
   - status ada di `ref_status_laporan` (status khusus hanya UTAMA);
   - tanggal `yyyy-mm-dd`, tidak di masa depan, tidak sebelum 2000;
   - nama/jabatan min. 2 huruf;
   - keterangan maks. 500 (wajib bila LAINNYA).
3. Periksa berkas: tipe daftar-putih (JPG/PNG/WEBP/HEIC/PDF) dicocokkan dengan **isi** berkas (bukan nama), maksimal 2 MB.
4. Baca penerima (dalam akses, masih AKTIF). Bila tidak, tolak **sebelum** mengunggah apa pun.
5. Unggah dokumen ke Drive lewat GAS (di luar transaksi, karena bisa beberapa detik).
6. **Satu transaksi:**
   - kunci baris `data_detail` (`for update`);
   - periksa ulang masih AKTIF (mungkin baru saja dilaporkan petugas lain);
   - catat riwayat;
   - ubah `status` + `tgl_status` (tanggal kejadian 00.00 WIB) + `diperbarui_at`.
7. Bila langkah 6 gagal atau ditolak: berkas yang baru diunggah **dibuang** ke Sampah Drive (tidak ada berkas yatim).
8. Log server hanya id/status/username, **tanpa** NIK/nama.

Hal lain:
- Klik ganda aman: kiriman kedua ditolak "sudah berstatus ...".
- Tampilan lain ikut segar lewat cache `data_detail` (`api-bridge.js` sudah memetakan aksi status ke domain `data_detail`).

### 8.2 Tambalan T-1 di `dataDetail.ts`

Sesudah `insert ... on conflict do nothing` di `pastikanDataDetailTersinkron` (tahun aktif), satu `update` menerapkan status laporan terakhir (bila jenis terakhirnya NONAKTIF) ke baris yang baru dibuat. Biaya: satu kueri berindeks, hanya saat ada baris baru.

### 8.3 Pencabutan aksi lama

`statusSimpanLaporan`, `statusAktivasiKembali`, `statusPilihan`, `statusCariPenerima`, `statusRekap` dan `statusUnduhExcelRekap` dilepas dari router setelah aksi baru tayang. Saat ini tidak ada tampilan yang memakainya. Daftar `api-bridge.js` disesuaikan.

---

## 9. Penyimpanan dokumen (Google Drive)

Usul (K8): di **folder induk Lapor Retur** yang sudah ada dan privat (`1TwJ...`, K5 Lapor Retur), subfolder terpisah:

```
<Folder Induk Lapor Retur>
  ├─ JANUARI / ...                        <- Lapor Retur (sudah ada)
  └─ LAPOR KEMATIAN
       └─ <KECAMATAN>
            └─ <NAMA PENERIMA> (<NIK>)
                 └─ DOKUMEN_<KODE>.pdf|jpg
```

- Proyek GAS yang sama ("Cadangan Retur DJPM"), dengan 2 aksi baru `simpanBerkasLaporKematian` / `buangBerkasLaporKematian`. Pengamannya sama dengan Lapor Retur:
  - secret;
  - daftar-putih tipe;
  - ukuran maksimum;
  - nama dibersihkan;
  - menolak menulis bila folder induk dibuka untuk umum;
  - hanya membuang berkas bertanda kode laporan itu.
- **User perlu menempel ulang `Kode.gs` dan membuat versi baru** saat tahap tayang (seperti Lapor Retur). Saya tidak memegang secret apa pun.
- Pilihan lain: folder induk baru khusus kematian (user membuat folder privat lalu memberi tautannya).

---

## 10. Keamanan dan privasi

- **Dokumen kematian = data pribadi sensitif:** folder privat, berkas tidak dibagikan, tautan hanya untuk Admin Utama.
- **Hak akses diperiksa di server:** ketika Cari NIK, ketika Kirim, dan sekali lagi di dalam transaksi.
- NIK di luar akses dijawab sama dengan "tidak ditemukan".
- Tidak ada data penerima asli di berkas uji (memakai "WARGA SATU", NIK `9990…`).
- Tabel tetap tertutup untuk anon/authenticated (hanya server).

---

## 11. Batas paket gratis

Satu dokumen ≤ 2 MB per kiriman (Lapor Retur mengirim 2 berkas). Lapor Retur sudah terukur: 2 × 2 MB ±30-95 ms CPU (batas 2 dtk); kiriman nyata ±640 KB selesai 6-9 dtk, sebagian besar waktu unggah ke Drive. Tidak ada kueri berat. Excel rekap dibuat di server dari maksimal 2.000 baris; kalau ternyata berat, dipindah ke browser seperti Pembayaran.

---

## 12. Di luar cakupan

- Import massal Hasil Monev / Laporan Semester GMM (menu GAS lama). Status khususnya tetap bisa dilaporkan satu per satu oleh Admin Utama.
- Perubahan Cek Status publik (K10), kuota, dan dashboard.
- Penyesuaian otomatis daftar pembayaran yang sudah dibuat (hanya pemberitahuan, K9).
- Edit laporan. Koreksi lewat Aktifkan Kembali lalu lapor ulang.

---

## 13. Keputusan yang perlu dijawab user

| No | Pertanyaan | Usul saya |
|---|---|---|
| **K1** | Nama tab: "Lapor Kematian" saja, atau "Lapor Kematian & Tidak Aktif" (karena pilihannya juga mencakup Mengundurkan Diri, Pergantian Pengurus, ASN/P3K, dll.)? | "Lapor Kematian & Tidak Aktif" agar petugas tahu bisa dipakai untuk semua jenis |
| **K2** | Peran yang boleh melapor: Admin Utama, Kecamatan, Kemenag (MUI & VERIFIKATOR tidak, data MUI dilaporkan Kecamatan wilayah tugas, sama dengan Lapor Retur)? | Ya |
| **K3** | Pilihan status memakai 8 status lama (bagian 3; 2 terakhir khusus Admin Utama)? Ada yang ditambah/dihapus? | Ya, apa adanya |
| **K4** | Tanggal status = **tanggal kejadian** yang diisi pelapor (seperti aplikasi lama), bukan tanggal laporan dikirim? | Tanggal kejadian; tanggal kirim tetap tercatat di riwayat |
| **K5** | Dokumen pendukung wajib, 1 berkas JPG/PNG/PDF, maks. 2 MB (foto dikecilkan otomatis), berlaku juga untuk status khusus Admin Utama? | Ya |
| **K6** | Pembatalan: hanya **Admin Utama** lewat "Aktifkan Kembali" (dengan alasan), atau pelapor juga boleh membatalkan laporannya sendiri pada hari yang sama? | Hanya Admin Utama, karena status langsung memengaruhi pembayaran |
| **K7** | Penerima yang sudah tidak aktif **ditolak** untuk laporan baru (mengganti status harus lewat Admin Utama: Aktifkan Kembali lalu lapor ulang)? | Ya |
| **K8** | Folder dokumen: subfolder "LAPOR KEMATIAN" di folder induk Lapor Retur yang sudah ada, atau folder induk baru? | Subfolder di folder yang sudah ada (tanpa persiapan Drive baru) |
| **K9** | Pembayaran: penerima dikeluarkan dari **daftar yang dibuat sesudah laporan**, apa pun tanggal kejadiannya. Benar begitu aturannya, atau bulan pembayaran harus mengikuti tanggal kejadian (mis. meninggal 20 Januari → Januari masih dibayar)? | Perlu jawaban user/pimpinan. Tahap ini: ikut aturan sekarang + pemberitahuan bila daftar bulan berjalan sudah dibuat |
| **K10** | Cek Status publik: tetap seperti sekarang (menampilkan status verifikasi), atau ikut menampilkan "Tidak aktif"? | Tetap dulu; dibahas terpisah |
| **K11** | Tutup celah T-2 (aksi lama masih aktif) **lebih dulu** sebagai perbaikan kecil terpisah, atau bersamaan dengan tayang fitur? | Bersamaan dengan tahap tayang, kecuali user ingin segera |
| **K12** | Jendela info BPJS JKM (syarat klaim ahli waris) dipertahankan? | Ya |

Warna tab: **oranye**, sesuai aturan tiap tab berwarna sendiri (Import Excel ungu, Lapor Retur hijau toska).

### 13.1 Keputusan user (2026-12-23: "semua setuju" = semua usul di tabel di atas)

- **K1:** nama tab **"Lapor Kematian & Tidak Aktif"**.
- **K2:** Admin Utama, Kecamatan, Kemenag. MUI & VERIFIKATOR tidak.
- **K3:** 8 status `ref_status_laporan` apa adanya (2 khusus Admin Utama).
- **K4:** `tgl_status` = tanggal kejadian (00.00 WIB); waktu kirim tercatat di riwayat.
- **K5:** dokumen wajib, 1 berkas JPG/PNG/PDF maks. 2 MB (foto dikecilkan), juga untuk status khusus.
- **K6:** pembatalan hanya Admin Utama lewat "Aktifkan Kembali" + alasan.
- **K7:** penerima yang sudah tidak aktif ditolak untuk laporan baru.
- **K8:** subfolder "LAPOR KEMATIAN" di folder induk Lapor Retur.
- **K9:** tahap ini ikut aturan sekarang (keluar dari daftar pembayaran yang dibuat SESUDAH laporan, apa pun tanggal kejadiannya) + pemberitahuan bila daftar bulan berjalan sudah dibuat. Aturan berdasarkan tanggal kejadian bisa dibahas lagi bersama pimpinan.
- **K10:** Cek Status publik tidak diubah; dibahas terpisah (penegasan user 2026-12-23).
- **K11:** celah T-2 ditutup bersamaan dengan tahap tayang.
- **K12:** jendela info BPJS JKM dipertahankan.

---

## 14. Tahapan kerja (setiap tahap: kerjakan, uji, tinjau, lalu minta izin sebelum tayang)

| Tahap | Isi | Uji |
|---|---|---|
| **0** | User menjawab K1-K12 | - |
| **1** | Migrasi (kolom baru + indeks) + server `laporKematian.ts` (6 aksi) + pendaftaran di router/daftar baca-aman | Uji server PGlite: peran, akses wilayah/Kemenag, NIK di luar akses, status khusus, tanggal masa depan, berkas palsu (nama .pdf isi lain), sudah tidak aktif, dua kiriman bersamaan, gagal Drive, gagal DB → berkas dibuang, Aktifkan Kembali, Excel |
| **2** | Tambalan T-1 di `dataDetail.ts` | Uji skenario MS → BTL → MS tetap MENINGGAL DUNIA; Aktifkan Kembali lalu dibuat ulang → AKTIF |
| **3** | Aksi GAS `simpanBerkasLaporKematian` / `buangBerkasLaporKematian` | Uji GAS (folder terbuka ditolak, tipe/ukuran, hanya kode yang sama dibuang) |
| **4** | Tab ke-3 + `app-lapor-kematian.js` + warna oranye | Uji layar: alur penuh, pesan Cari NIK, dialog konfirmasi, JKM, Aktifkan Kembali (UTAMA), Kecamatan tidak melihat tautan/tombol, Reset/Muat ulang, keluar akun di tengah, ponsel 375px, uji Import Excel & Lapor Retur tetap lulus |
| **5** | Tinjauan menyeluruh + seluruh rangkaian uji | - |
| **6 (tayang)** | Urutan: migrasi → user tempel `Kode.gs` + versi baru → deploy `api` (aksi lama dicabut) → deploy Worker → **uji nyata** | Uji nyata dengan 1 penerima yang dipilih user. Sebelum uji saya catat `status`/`tgl_status` aslinya. Sesudah uji: Aktifkan Kembali, kembalikan `tgl_status` asli, dan hapus baris riwayat uji + berkas Drive uji (atas izin) |
| **7** | Pantau log 1-2 hari; pengumuman WA opsional | - |

Catatan teknis:
- `index.html` tidak perlu diubah (tab dibangun oleh `app-retur-kematian.js`; batas 3.561 baris aman).
- Kelas warna baru, jadi `npm run build:css` + naikkan `tailwind.css?v=`.

---

## 15. Catatan kemajuan

**2026-12-23:** rencana disetujui seluruhnya (K1-K12). Belum ada kode; tunggu perintah "mulai tahap 1".

**2026-12-23 — Tahap 1 SELESAI (lokal, belum commit/deploy):**
- Migrasi `20261223120000_lapor_kematian.sql` (kolom penerima_id/pelapor/kode_berkas/folder_drive_id, FK akun `on delete set null`, indeks, RLS + cabut hak anon).
- `domains/laporKematian.ts`: 5 aksi (konteks, periksa NIK, simpan, daftar, aktifkan kembali). Excel dibuat di browser (Tahap 4).
- Router: 5 aksi baru terdaftar; 6 aksi lama `status*` + `statusPenerima.ts` DIHAPUS (celah T-2 tertutup saat api dideploy di Tahap 6).
- `gasDrive.ts`: `panggilGasLaporKematian`; `api-bridge.js`: retry baca + invalidasi data_detail.
- Uji `scripts/uji/server-lapor-kematian.test.mjs`: 21 uji lulus (PGlite + migrasi asli); 7 dari 7 mutasi perilaku tertangkap (cek ulang dalam transaksi x2, status khusus Utama, buang berkas saat gagal, zona WIB, saring daftar, "laporan lebih baru"). `for update` dijaga lewat pemeriksaan kode sumber karena PGlite satu koneksi.

**2026-12-23 — Tinjauan ulang Tahap 1:**
- Dicocokkan dengan PRODUKSI (hanya baca): kolom data_detail/status_penerima_laporan/ref_status_laporan/pembayaran_* sama dengan yang dipakai kode;
  data_detail.penerima_id NOT NULL; FK akun masih bentuk lama (akan diganti migrasi); RLS sudah aktif & tanpa hak anon (revoke = penegasan);
  ref 8 baris, laporan 0 baris; jenis batch BPJS = 'BPJS'. Tidak ada pemanggil aksi lama status* di layar/Worker. Router meneruskan fn(token, isian, berkas).
- Tgl Status: baris AKTIF tahun aktif ditampilkan = Tanggal SK (tentukanTglStatusDataDetail), jadi tgl_status = now() saat Aktifkan Kembali tidak terlihat.
- DIPERBAIKI: (a) tipe dokumen dipersempit ke JPG/PNG/PDF sesuai K5 (sebelumnya ikut Lapor Retur: + WEBP/HEIC);
  (b) dokumen tidak lagi bisa dibuang bila galat terjadi SESUDAH transaksi tersimpan. Uji jadi 22, mutasi (b) tertangkap.
- Diterima (sangat jarang): bila jaringan putus tepat saat COMMIT padahal commit berhasil, dokumen ikut dibuang -> tautan dokumen laporan itu mati
  (laporan & status tetap benar). Sama dengan pola Lapor Retur.
- Catatan untuk tahap berikutnya:
  * Tahap 2 (T-1): LIHAT entri "Tahap 2 SELESAI" di bawah.
  * Tahap 3 (GAS): pesan galat GAS dicatat ke log server -> jangan memuat NIK/nama; daftar MIME kematian = JPG/PNG/PDF.
  * Tahap 4 (layar): buang awalan "data:...;base64,", foto dikonversi/dikecilkan ke JPG sebelum dikirim, batas tanggal = konteks.hariIni.

**2026-12-23 — Tahap 2 SELESAI (lokal, belum commit/deploy): tambalan T-1**
- `domains/dataDetail.ts` (`pastikanDataDetailTersinkron`): INSERT baris data_detail kini menetapkan `status` dan `tgl_status` dari LAPORAN TERAKHIR penerima
  itu (kunci `tahun` + `penerima_id`) bila jenisnya NONAKTIF; laporan terakhir AKTIVASI atau tanpa laporan = AKTIF dan `tgl_status = now()` seperti dulu.
  Dihitung DI DALAM perintah INSERT yang sama (left join lateral), bukan UPDATE sesudahnya, sehingga tidak ada jeda ketika baris sempat tampil AKTIF
  bagi Pembayaran. Baris yang SUDAH ada tidak disentuh (ON CONFLICT DO NOTHING tetap). Urutan "terakhir" = `dibuat_at` lalu `id` (sama dengan Lapor Kematian).
- KEPUTUSAN: pencocokan HANYA lewat `penerima_id` (bukan NIK). Menutup Memenuhi Syarat -> BTL -> Memenuhi Syarat dan koreksi NIK (Detail > Edit).
  TIDAK menutup "hapus permanen (Kelola Data) lalu input ulang": itu tindakan Admin yang disengaja (konfirmasi NIK), dan pencocokan NIK berisiko
  menandai orang lain bila NIK pernah dikoreksi. Bila nanti dibutuhkan, bisa ditambah (butuh keputusan user).
- Harness uji `_harness-pg.mjs`: mendukung bantuan `sql(daftar)` (klausa IN) agar modul asli dataDetail.ts bisa diuji di PGlite.
- Uji `scripts/uji/server-data-detail-status-lapor.test.mjs`: 8 uji (memakai fungsi arsip + sinkron ASLI); 6 dari 6 mutasi tertangkap
  (urutan terbalik, cocok via NIK, tahun diabaikan, status tak diterapkan, zona waktu, tanpa saring jenis).
- URUTAN RILIS (penting): migrasi `20261223120000_lapor_kematian.sql` HARUS diterapkan SEBELUM api dideploy. Kolom `penerima_id` belum ada di produksi
  (diperiksa 2026-12-23); tanpa migrasi, sinkron Data Detail (dipanggil dari banyak jalur) akan galat.

**2026-12-23 — Tinjauan ulang Tahap 2 (3 perbaikan, lokal):**
- "Laporan terakhir" kini = **id terbesar** per (tahun, penerima_id), BUKAN `dibuat_at`, di SEMUA tempat: tambalan T-1 (dataDetail.ts), pesan periksa NIK,
  daftar (`bolehAktifkan`), dan Aktifkan Kembali (laporKematian.ts). Alasan: `dibuat_at` = now() = waktu MULAI transaksi; transaksi yang mulai lebih awal
  tetapi menunggu kunci baris bisa tercatat SESUDAH transaksi lain dengan dibuat_at lebih kecil (mis. Lapor vs Aktifkan Kembali hampir bersamaan) ->
  status di Data Detail dan "laporan terakhir" tidak selaras. `id` diambil saat INSERT, sesudah baris data_detail dikunci -> urutan sebenarnya.
  Indeks migrasi disesuaikan: `ix_status_laporan_penerima (tahun, penerima_id, id desc)` (migrasi belum diterapkan, aman diubah).
- INSERT sinkron hanya memproses penerima yang BELUM punya baris (anti-join, sama dengan pemeriksaan adaYangKurang); dulu ±13 ribu baris diproses lalu
  dibuang ON CONFLICT -- dengan lateral laporan, itu beban sia-sia di paket gratis. Perilaku sama; ON CONFLICT tetap.
- Harness: `sql(...)` selain template/larik kini galat (tidak lagi diam-diam jadi daftar huruf).
- Validasi produksi (EXPLAIN saja, tanpa menulis; tabel laporan diganti tabel bayangan karena kolom barunya belum ada): semua kolom dikenal,
  arbiter ON CONFLICT = uq_data_detail_penerima, saringan berjalan sebagai Hash Anti Join.
- Uji: 9 (T-1) + 23 (Lapor Kematian) lulus; mutasi kembali-ke-dibuat_at di 4 tempat semuanya tertangkap. Uji penuh 1066: hanya 2 kegagalan lama
  (bergantung tanggal) + uji kecepatan sandi saat mesin sibuk (lulus bila dijalankan sendiri).

**2026-12-23 — Tahap 3 SELESAI (lokal, belum commit/deploy): Apps Script**
- `gas/cadangan-retur/Kode.gs`: dua aksi baru `simpanBerkasLaporKematian` / `buangBerkasLaporKematian` (+ `periksaLaporKematian_`, `dalamFolderKematian_`),
  didaftarkan di `doPost`. Fungsi Lapor Retur/cadangan TIDAK diubah (hanya satu baris komentar kepala berkas); pembantu Retur dipakai ulang.
- Letak: ROOT (folder Lapor Retur yang sama) / `LAPOR KEMATIAN` / `<KECAMATAN>` / `<NAMA (NIK)>` / `DOKUMEN_<kode>.<ext>`; privat (akar terbuka ditolak), tidak dibagikan.
- Hanya JPG/PNG/PDF (K5), tanda tangan isi berkas dicek, maks. 2 MB, tepat satu berkas bernama DOKUMEN. Kode sama diulang = menggantikan; kode lain = tidak menimpa.
- Buang: hanya `DOKUMEN_<kode>` persis, hanya di folder ROOT/LAPOR KEMATIAN/kecamatan/penerima (folder Retur, akar, tingkat lain, folder di luar akar ditolak).
- Pesan galat isi berkas diawali "Berkas DOKUMEN " / "Isi berkas DOKUMEN " (satu-satunya yang diteruskan server ke petugas); semua mengandung "tidak valid" -> server tidak mengulang.
- Uji `scripts/uji/gas-lapor-kematian.test.mjs` (40) + 2 uji penghubung di `server-lapor-kematian.test.mjs` (server <-> Apps Script ASLI dengan Drive tiruan: tersimpan,
  pesan isi-berkas sampai ke petugas, dokumen yatim benar-benar dibuang). Mutasi 9/9 tertangkap (1 celah — akar tak diperiksa — ditambal dengan uji baru).
- TAHAP 6: user menempel Kode.gs baru ke proyek Apps Script CADANGAN (bukan proyek unggah berkas), lalu Deploy > Manage deployments > Version: New version.
  URL & `GAS_CADANGAN_*` tidak berubah; `siapkan()` tidak wajib. Aksi lama tetap berfungsi, jadi aman dipasang SEBELUM deploy api.

**2026-12-23 — Tinjauan ulang Tahap 3 (3 perbaikan di bagian Kematian Kode.gs, lokal):**
- SAMPAH: pencarian DriveApp (getFoldersByName / getFiles) dapat ikut mengembalikan item di Sampah. Dulu folder TERTUA dipilih -> bila folder
  "LAPOR KEMATIAN"/kecamatan/penerima pernah dibuang ke Sampah, dokumen baru masuk ke Sampah (terhapus permanen ±30 hari). Kini `folderAnakAktif_`
  dan `berkasAktifBernamaDasar_` melewati item di Sampah.
- TAUTAN MATI: dulu kode sama = buang berkas lama lalu buat baru. Bila percobaan pertama (>25 dtk, server sudah berhenti menunggu) masih berjalan di Google
  saat percobaan kedua selesai, percobaan pertama bisa membuang berkas yang tautannya sudah disimpan server. Kini kode sama = berkas yang ada DIPAKAI ULANG,
  tidak pernah dibuang di jalur simpan (kembar akibat balapan tetap tidak berbahaya dan ikut dibuang oleh aksi buang).
- PRIVASI RANTAI: dulu hanya folder akar yang dicek. Berkas mewarisi akses semua folder di atasnya -> kini LAPOR KEMATIAN, kecamatan, dan folder penerima
  juga dicek; salah satu terbuka "siapa saja yang punya tautan" = ditolak (pesan "terbuka untuk siapa saja" -> server tidak mengulang).
- Drive tiruan di uji dibuat PESIMISTIS (pencarian ikut mengembalikan isi Sampah). Uji 44 (GAS) + 25 (server, termasuk penghubung ke Kode.gs asli); mutasi 6/6 tertangkap.
- TEMUAN DI LAPOR RETUR (LIVE, TIDAK diubah, tunggu keputusan user): ketiga pola di atas juga ada di simpanBerkasLaporRetur_/folderAnak_ (folder di Sampah bisa
  terpilih, kode sama dibuang-lalu-dibuat, hanya akar yang dicek privasinya).

**2026-12-23 — Lapor Retur ikut diperbaiki (atas permintaan user, lokal, belum commit/deploy):**
- `gas/cadangan-retur/Kode.gs`: pembantu kini DIPAKAI BERSAMA Retur + Kematian (`terbukaUntukUmum_`, `folderAnakAktif_`, `namaTanpaEkstensi_`,
  `berkasAktifBernamaDasar_`); `folderTertua_`, `folderAnak_`, `buangBerkasBernamaDasar_` dihapus (tak ada pemanggil lain).
- `simpanBerkasLaporRetur_`: folder bulan/kecamatan/penerima di Sampah dilewati; seluruh rantai folder dicek privasinya (pesan sama dengan akar terbuka);
  berkas `<JENIS>_<kode>` yang sudah ada (bukan Sampah) DIPAKAI ULANG, tidak dibuang-lalu-dibuat. Bila sebagian gagal, yang dibuang hanya berkas yang
  dibuat oleh permintaan itu sendiri (berkas yang dipakai ulang tidak disentuh).
- `buangBerkasLaporRetur_`: berkas di Sampah tidak dihitung lagi. Aturan lain (nama persis, folder harus di bawah akar, DOKUMEN Kematian tak tersentuh) tetap.
- Server `laporRetur.ts` TIDAK berubah: pengulangan kode sama + buang saat gagal tetap cocok dengan perilaku baru.
- Uji `gas-lapor-retur.test.mjs`: Drive tiruan dibuat pesimistis + 5 uji baru (pakai ulang, sebagian ada lalu gagal, Sampah 3 tingkat + berkas,
  privasi rantai 3 tingkat x 2 jenis akses, buang lewati Sampah). Mutasi 7/7 tertangkap. Uji penuh 1117: hanya 2 kegagalan lama (bergantung tanggal).
- Risiko sisa (sangat jarang, diterima): percobaan 1 gagal SESUDAH percobaan 2 memakai ulang berkas yang sama -> berkas itu ikut dibuang percobaan 1.
- TAHAP 6: Kode.gs yang ditempel user sekaligus membawa perbaikan Retur ini (satu kali tempel + New version).

**2026-12-23 — Tahap 4 SELESAI (lokal, belum commit/deploy): layar tab ke-3**
- `public/js/app-lapor-kematian.js` (BARU, dimuat malas): Cari NIK, formulir 3 bingkai (biru data penerima / kuning isian / hijau dokumen; kolom isian oranye),
  daftar laporan + pencarian (server, min. 3 huruf, jeda 450 ms) + Unduh Excel DI BROWSER (exceljs; 14 kolom, + DOKUMEN khusus Admin Utama, NIK sebagai teks),
  dialog konfirmasi tegas ("status akan LANGSUNG berubah ... hanya bisa dikembalikan oleh Admin Utama"), pop-up JKM BPJS (teks dari Retur lama, K12),
  kotak "Perlu diperhatikan" (laporan retur DIUSULKAN; info daftar pembayaran sudah dibuat = hanya Admin Utama, K9), kartu Aktifkan Kembali
  (Admin Utama; alasan min. 10 karakter + dialog), Muat ulang, Reset, pelindung `formSedangDiisi`, `kosongkan()` saat keluar/ganti akun.
- Dokumen: hanya JPG/PNG/PDF (K5). JPG/PNG <= 400 KB dikirim apa adanya; foto lebih besar dan format lain (WEBP/HEIC, tanpa tipe dari galeri Android)
  diubah ke JPG (latar putih) 1600 px lalu 1200 px; hasil > 2 MB ditolak. Awalan `data:...;base64,` dibuang. HEIC yang tak terbaca peramban ditolak dengan pesan jelas.
- `app-retur-kematian.js`: tab ke-3 'Lapor Kematian & Tidak Aktif' (oranye), `bukaKematian`, pembersihan `djpmLaporKematian`, subjudul diperbarui.
  `index.html` TIDAK diubah selain `tailwind.css?v=20271073`; CSS dibangun ulang (check-css OK).
- Uji layar `scripts/uji/layar/lapor-kematian.mjs` (Chrome sungguhan, server tiruan): 56 pemeriksaan lulus (Kecamatan & Admin Utama, validasi, dokumen,
  dialog, JKM, info pembayaran, Aktifkan Kembali, pencarian, Excel dibaca ulang dengan exceljs, Reset, ponsel 375px, keluar akun, keluar saat skrip dimuat).
  Mutasi 7/7 tertangkap (tanggal depan, WEBP apa adanya, awalan data:, jabatan, alasan, kolom Aksi semua peran, pencarian < 3 huruf).
  Uji layar lama (retur-kematian, lapor-retur, retur-bulanan, verifikator) tetap lulus. Uji penuh 1117: hanya 2 kegagalan lama (bergantung tanggal).

**2026-12-23 — Tinjauan ulang Tahap 4 (5 perbaikan, lokal):**
- GANTI AKUN SELAGI MENGIRIM: Keluar lalu masuk akun lain TANPA memuat ulang halaman selagi laporan/Aktifkan Kembali masih menunggu jawaban ->
  dulu jawaban lama menampilkan nama penerima (pemberitahuan), pop-up JKM, dan kotak info kepada akun BARU. Kini jawaban diabaikan bila akunnya berganti.
- ISI BERKAS DIPERIKSA DI LAYAR (sama dengan bytesCocokMime_ Apps Script): foto JPG bernama .png (mis. disimpan ulang dari WhatsApp) diubah ke JPG
  sungguhan; berkas bernama .pdf yang isinya bukan PDF langsung ditolak. Dulu keduanya baru ditolak server sesudah menunggu unggah.
- DAFTAR > 2.000: server kini juga memberi `terpotong=true` bila laporan yang terlihat melebihi 2.000 (dulu hanya pada 20.000 baris mentah, sehingga
  daftar & Excel bisa terpotong diam-diam); layar menampilkan PERHATIAN. Ringkasan memakai kata pencarian yang benar-benar dimuat.
- ESC menutup pop-up JKM (data-modal-close); kunci gulir halaman dilepas (diuji). Tombol Unduh Excel tidak terbuka lagi oleh pemuatan daftar selagi menyusun.
- Diperiksa, AMAN: invalidasi `data_detail` hanya memuat ulang modal Data Detail yang sedang terbuka (sama dengan verifikasi, jauh lebih jarang);
  modal-a11y melepas kunci gulir saat pop-up dibuang; jenis pemberitahuan dikenal; Excel tidak membuat rumus dari teks (aman dari "=...").
- Uji: server +1 (dipotong 2.000; mutasi tertangkap), layar 65 pemeriksaan lulus (dua kali), mutasi 5/5 tertangkap. Uji penuh 1118: 2 kegagalan lama saja.

**2026-12-23 — Tahap 6 TAYANG (atas izin user per langkah):**
- Migrasi `lapor_kematian` diterapkan ke produksi lewat MCP dan diverifikasi (kolom, FK `on delete set null`, indeks, RLS, tanpa hak anon).
- User menempel `gas/cadangan-retur/Kode.gs` ke Apps Script CADANGAN + New version (sekaligus membawa perbaikan Drive Lapor Retur).
- Commit ebd84b0 di-push ke `main`; fungsi `api` v162 (percobaan pertama galat internal 500 Supabase, v161 tetap aktif; percobaan kedua berhasil);
  Worker fd10700e. Aksi lama `status*` tercabut dari router (T-2 tertutup).
- Uji nyata pada 1 penerima pilihan user: lapor MENGUNDURKAN DIRI (data_detail berubah tidak aktif) lalu Aktifkan Kembali (kembali AKTIF), BERHASIL.
  Pembersihan atas izin: `tgl_status`/`diperbarui_at` dikembalikan ke nilai asli, 2 laporan uji dihapus, folder Drive uji dibuang user.
- Permintaan tambahan user (LIVE): lencana Status di Lihat Data > Data Detail berwarna sama dengan tab ini (hijau aktif / merah muda tidak aktif / abu-abu kosong;
  80ce752, versi skrip 20271232) dan kotak Aktifkan Kembali dipindah ke bawah daftar laporan (2958050, Worker ed4bcbbb, versi skrip 20271233).

**2026-12-24 — Pemantauan (Tahap 7):**
- Log fungsi `api` 24 jam sejak tayang (2026-12-23 12:40 s.d. 2026-12-24 12:39 UTC): 599 permintaan, semuanya HTTP 200; tidak ada 5xx.
- Produksi: `status_penerima_laporan` 0 baris; data_detail 2027 = 13.044 baris, semuanya aktif (belum ada laporan sungguhan).
- Catatan terbuka (tidak mendesak): dialog tab ini memakai lapisan `z-[9999]`, di atas toast dan layar login (`z-[500]`). Saat sesi berakhir ketika dialog
  terbuka, layar login bisa tertutup dialog. Di tab Proses Retur hal yang sama sudah diperbaiki (`z-[460]`); tab ini bisa disamakan atas izin.
