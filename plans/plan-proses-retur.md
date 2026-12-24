# Rencana: Tab "Proses Retur" di halaman Retur & Kematian

Disusun 2026-12-23. Status: **rencana, belum ada kode.** Semua keputusan K1-K18 disetujui user 2026-12-23 ("semua setuju", lihat 17.1).

Permintaan user:
1. Konsep diambil dari aplikasi Retur lama.
2. Rencana detail dan menyeluruh.

---

## 1. Ringkasan singkat

Tab ke-4 di Retur & Kematian, khusus **Admin Utama**. Tab ini menindaklanjuti laporan yang masuk lewat tab **Lapor Retur**.

1. Admin memilih **bulan retur**. Layar menampilkan semua laporan bulan itu beserta data penerima saat ini dan berkas KTP/Buku Rekening.
2. Admin memeriksa laporan. Laporan yang benar dicentang lalu diklik **Proses**, dan masuk ke **Perbaikan ke-N** (gelombang ke-1, ke-2, dst.).
3. Saat diproses:
   - nomor/nama rekening penerima **diperbarui di database** (tabel `penerima` dan `data_detail` sekaligus, plus catatan di Riwayat Edit);
   - laporan masuk **daftar beku untuk bendahara**, yang bisa diunduh sebagai Excel "Perbaikan Rekening Retur ke (N) BULAN X 2027".
4. Setelah bendahara/bank memberi kabar, admin menandai **SUDAH DIBAYARKAN** (final, terkunci) atau **KENDALA** (rekening tutup/dorman/nama berbeda/tidak ditemukan).
5. Petugas melihat hasilnya di tab Lapor Retur: status, perbaikan ke-N, alasan kendala. Kolom STATUS di Import Excel ikut berubah sendiri, karena dihitung saat dibaca.

Tab ini menggantikan seluruh pekerjaan admin lama di Google Sheets: Sinkron Data Retur, Proses Data Retur Bulanan, dropdown status per baris, Proses Massal, file Bendahara, Update Status Excel, otomatisasi harian 07.00, dan halaman web "Proses Pembayaran".

---

## 2. Yang dipelajari dari aplikasi Retur lama

Sumber yang dibaca:
- folder `Retur 2027`: `Kode.gs` dengan fungsi `_jalankanSyncBulanCore`, `prosesUpdateManual`, `prosesUpdateMasalahOtomatis`, `autoKirimKeBendahara`, `eksekusiProsesMassal`, `eksekusiUpdateStatusExcel`, `_refreshLaporanReturCore`, `responsDropdown`, `jalankanOtomatisHarianLengkap`, `getDaftarBendahara`;
- `web/src/pages/ProsesPage.tsx` dan `proses/model.ts`.

### 2.1 Alur lama

| Langkah lama (Google Sheets) | Isi | Pengganti di aplikasi Input |
|---|---|---|
| Import berkas bank | Excel bank, lalu berkas "Retur Pembayaran Bulan X 2027" | **Sudah ada**: tab Import Excel (`retur_bulan`, `retur_bulan_baris`) |
| Formulir usul perbaikan | Sheet "Data Laporan Retur" + foto KTP/buku | **Sudah ada**: tab Lapor Retur (`lapor_retur`) |
| Sinkron Data Retur | Salin laporan ke sheet LAPORAN RETUR, NIK+bulan ganda diambil yang terakhir | **Tidak perlu**: satu NIK hanya boleh satu laporan aktif per bulan (indeks unik) |
| Proses Data Retur Bulanan (bulan + nama petugas + "Perbaikan Ke") | Untuk laporan bulan itu yang NIK-nya ada di berkas retur **dan layanannya sama**: (a) **rekening & nama rekening di Data Detail master ditimpa**; (b) baris masuk sheet bulanan `2027/MM`; (c) bila baru/rekening berubah dan belum dibayar: log "PROSES PEMBAYARAN (Ke-N)", kirim ke berkas Bendahara | **Tombol Proses** di tab ini (bagian 8) |
| Dropdown status per baris | PROSES PEMBAYARAN (minta nama + ke-N, kirim ke bendahara), SUDAH DIBAYARKAN (final, baris **terkunci**), 4 kendala: REKENING DALAM STATUS TUTUP / DORMAN, NAMA DI REKENING BERBEDA, REKENING TIDAK DITEMUKAN | Tombol **Sudah Dibayarkan** / **Kendala** (bagian 6) |
| Proses Massal | Semua baris kecuali yang sudah dibayar diproses ke ke-N | Centang banyak lalu Proses |
| Berkas Bendahara | "Perbaikan Rekening Retur ke (N) BULAN 2027", satu sheet per layanan, judul "DAFTAR PERBAIKAN RETUR KE (N) BULAN X 2027", kolom **NO, NAMA PENERIMA (= nama pada rekening), NIK, LAYANAN, NO. REKENING (baru), JUMLAH DIBAYARKAN**; NIK sama ditimpa | **Excel bendahara** dibuat di browser dari daftar beku (bagian 10) |
| Update Status Excel | Kolom "STATUS SETELAH PERBAIKAN" ditulis balik ke berkas retur | **Sudah otomatis**: STATUS di Import Excel dihitung dari `lapor_retur` |
| Otomatisasi harian 07.00 | Sinkron, proses bulan yang ON, update status | **Tidak perlu**: database langsung terbaru |
| Halaman web "Proses Pembayaran" | Pilih bulan, saring status, cari, 4 kartu (Total Usulan, Sudah Dibayar, Dalam Proses, Kendala), Ekspor Excel | Ringkasan + saringan di tab ini (bagian 7) |
| Nominal | Per layanan: Bilal 400.000, GMM 600.000, Penggali Kubur 350.000, lainnya 300.000 | Sama (bagian 9) |
| Rekap Belum Diusulkan | Penerima retur yang belum diusulkan perbaikannya, per bulan | Rekap per kecamatan (K17) |

### 2.2 Kelemahan aplikasi lama (tidak ditiru)

- **L1. Rekening bisa terhapus.** Sinkron lama selalu menulis isian REK BARU ke Data Detail, termasuk saat REK BARU kosong (jenis DORMAN atau NAMA SALAH). Akibatnya nomor rekening penerima bisa menjadi kosong. Di sistem baru, rekening hanya diganti bila ada rekening baru 14 digit.
- **L2. Tidak ada cek rekening ganda.** Rekening baru bisa sama dengan milik penerima lain. Di sistem baru dicek (T-3).
- **L3. Data bocor tanpa login.** Halaman Proses lama memanggil `getDataRetur` lewat jalur **tanpa sesi**, sehingga NIK dan rekening bisa dibaca tanpa login. Di sistem baru hanya Admin Utama (K1).
- **L4. Nomor perbaikan diketik bebas.** Salah ketik membuat berkas bendahara baru atau menimpa yang lama. Di sistem baru nomornya otomatis (K4).
- **L5. Tidak ada jejak.** Berkas bendahara ditimpa per NIK, sehingga riwayat gelombang hilang. Data Detail juga diubah tanpa catatan. Di sistem baru ada daftar beku + Riwayat Edit + log laporan.
- **L6. Status dibaca dari tiga kolom berbeda.** Saringan, tampilan, dan statistik di halaman lama membaca kolom status yang berlainan, jadi angkanya bisa tidak sama. Di sistem baru ada satu kolom status.
- **L7. Kendala diproses ulang tanpa jejak.** Baris merah cukup diganti dropdown-nya, tanpa catatan apa yang berubah. Di sistem baru, kendala yang butuh data baru menunggu pelapor memperbarui laporan (K10). Proses ulang tanpa data baru (mis. rekening dorman sudah diaktifkan) wajib berisi catatan dan masuk gelombang baru.

---

## 3. Keadaan database sekarang (diperiksa 2026-12-23)

- **`retur_bulan`**: hanya **JANUARI 2027**, berisi 142 baris:
  - 9 baris COCOK;
  - **13 baris NAMA BERBEDA**: rekeningnya ada di data 2027, tapi nama banknya berbeda;
  - **120 baris TIDAK DITEMUKAN**: 111 tidak ada di data 2026 maupun 2027, 9 ada di data 2026, 1 ada di `penerima` 2027 tapi belum Memenuhi Syarat.

  Pembayaran Januari 2027 belum terjadi, jadi berkas ini **hampir pasti berkas uji**, kemungkinan berkas bank tahun lalu (K18).
- **`lapor_retur`**: 2 laporan uji milik akun admin (JANUARI, DIUSULKAN, DORMAN ATAU AKTIVASI REKENING). Log berisi 2 baris LAPOR.
- **Tabel `lapor_retur` sudah disiapkan untuk tab ini:**
  - status `DIPROSES`, `KENDALA`, `SUDAH DIBAYARKAN` sudah ada di daftar yang diizinkan;
  - kolom `perbaikan_ke` sudah ada;
  - log sudah punya aksi `STATUS`.
- **Status di Import Excel** sudah dipetakan: DIPROSES → "PERBAIKAN RETUR SEDANG DIPROSES", KENDALA → "PERBAIKAN RETUR TERKENDALA", SUDAH DIBAYARKAN → "PERBAIKAN RETUR SUDAH DIBAYARKAN".
- **`pembayaran_batch`**: 0. Belum ada daftar pembayaran yang dibuat di aplikasi.
- **Pola ubah rekening yang aman sudah ada** di Kelola Data (`kelolaData.ts`): `penerima` dan `data_detail` diubah dalam satu transaksi, lalu `riwayat_edit` diisi. Aturan "rekening tidak boleh dipakai penerima lain tahun yang sama" sudah ada di `penerima.ts`.

---

## 4. Temuan penting sebelum membangun

### T-1. Baris NAMA BERBEDA tidak bisa dilaporkan
Contohnya 13 baris di Januari. Baris NAMA BERBEDA disimpan tanpa NIK, sehingga tab Lapor Retur menjawab "tidak termasuk sebagai Data Retur". Padahal rekeningnya milik penerima 2027, dan biasanya hanya ejaan nama di bank yang berbeda. Perlu keputusan **K15**.

### T-2. Rekening harus diubah di `penerima` DAN `data_detail`
`data_detail` dibuat ulang dari `penerima` bila status data berubah (MS → BTL → MS). Kalau hanya `data_detail` yang diubah, seperti di aplikasi lama, rekening lama bisa kembali. Jadi keduanya diubah dalam satu transaksi, mengikuti pola Kelola Data.

### T-3. Rekening baru harus unik di tahun 2027
Aturan yang sama dengan Input dan Edit. Bila rekening baru sudah dipakai penerima lain, baris itu **ditolak** saat Proses, dengan pesan yang menyebut alasannya. Nama penerima lain itu tidak disebut.

### T-4. Rekening penerima bisa berubah setelah laporan dibuat
Misalnya diubah lewat Kelola Data. Saat diproses, rekening sekarang dibandingkan dengan `rekening_lama` yang tercatat di laporan. Bila berbeda, layar memberi **peringatan** dan admin harus mencentang konfirmasi.

### T-5. Penerima bisa sudah tidak aktif saat diproses
Contohnya dilaporkan meninggal lewat Lapor Kematian. Perlu keputusan **K13**.

### T-6. Data Retur bisa ditimpa atau dihapus setelah laporan diproses
NIK laporan lalu hilang dari Data Retur. Saat ini hal ini tidak dicegah, hanya diberi catatan. Perlu keputusan **K14**.

### T-7. Laporan KENDALA tidak bisa diperbaiki pelapor
Pembatalan oleh pelapor hanya boleh saat DIUSULKAN. Laporan yang pernah diproses (diperbarui setelah kendala) tidak dapat dibatalkan (tinjauan Tahap 6). Perlu keputusan **K10**.

### T-8. Berkas besar tidak boleh bertambah baris
Ada uji penjaga untuk `index.html` dan `app-transaksi.js`. Layar dibuat sebagai modul baru `public/js/app-proses-retur.js`, dimuat saat tab dibuka (seperti 3 tab lain). `index.html` hanya berubah nomor versi.

### T-9. Batas CPU Edge Function
Pernah terjadi galat 546. Excel bendahara dan rekap **disusun di browser** (exceljs sudah ada), dan server hanya mengirim data.

---

## 5. Konsep "Perbaikan ke-N" (gelombang)

- **Gelombang per bulan.** Per bulan retur, gelombang diberi nomor urut otomatis: ke-1, ke-2, dst.
- **Saat Proses**, admin memilih **"Gelombang baru (ke-N)"** atau **"Tambahkan ke gelombang ke-N yang masih terbuka"**.
- **Isi gelombang adalah daftar beku** (snapshot), seperti daftar Pembayaran: nama pada rekening, NIK, layanan, rekening tujuan, jumlah, kecamatan, kelurahan. Isinya tidak berubah walaupun data penerima diubah sesudahnya. Inilah yang diserahkan ke bendahara.
- **Kunci gelombang.** Gelombang bisa **dikunci** (K5) setelah diserahkan ke bendahara. Gelombang terkunci tidak bisa ditambah baris; yang belum masuk dimasukkan ke gelombang berikutnya.
- **Riwayat gelombang lama tetap utuh.** Bila laporan KENDALA lalu diproses ulang, ia masuk ke gelombang baru. Baris lamanya tetap ada di gelombang lama, dengan tanda "Kendala: ...".
- **Kalau tidak ada laporan di gelombang**, gelombang itu boleh dihapus selama belum dikunci.

---

## 6. Status laporan dan perpindahannya

| Dari | Ke | Oleh | Syarat / akibat |
|---|---|---|---|
| DIUSULKAN | DIPROSES (ke-N) | Admin Utama, tombol Proses | Validasi bagian 8.3 lolos. Rekening penerima diperbarui, baris masuk daftar beku |
| DIUSULKAN | KENDALA | Admin Utama | Mis. "BERKAS TIDAK SESUAI" (K9), terlihat oleh pelapor |
| DIUSULKAN | DIBATALKAN | Pelapor / Admin Utama | Sudah ada (tab Lapor Retur) |
| DIPROSES | SUDAH DIBAYARKAN | Admin Utama | Final. Satu per satu, centang banyak, atau "seluruh gelombang ke-N" |
| DIPROSES | KENDALA | Admin Utama | Pilih jenis kendala bank (K9) |
| DIPROSES | DIUSULKAN | Admin Utama, **Batalkan Proses** (K12) | Rekening dikembalikan bila belum diubah pihak lain; baris dikeluarkan dari gelombang yang belum dikunci |
| KENDALA | DIUSULKAN | Pelapor, **Perbarui laporan** (K10) | Pelapor mengganti rekening baru/nama/berkas. Wajib untuk kendala yang butuh data baru (BERKAS TIDAK SESUAI, REKENING TIDAK DITEMUKAN, NAMA DI REKENING BERBEDA, REKENING DALAM STATUS TUTUP) |
| KENDALA | DIPROSES (ke-N baru) | Admin Utama, **Proses ulang** | Tanpa data baru, mis. rekening dorman sudah diaktifkan di bank. Ada dialog konfirmasi + catatan wajib di log, lalu masuk gelombang baru |
| SUDAH DIBAYARKAN | (tidak bisa berubah) | - | Terkunci (K11) |

Setiap perpindahan dicatat di `lapor_retur_log`: waktu, akun, aksi, keterangan (mis. "Proses ke-2", "Kendala: REKENING DALAM STATUS DORMAN").

---

## 7. Alur kerja di layar

### 7.1 Siapa yang bisa membuka tab
**Admin Utama saja** (K1). Server juga menolak peran lain, bukan hanya tombolnya yang disembunyikan. Petugas Kecamatan dan Kemenag melihat perkembangan laporannya di tab **Lapor Retur** (7.4).

### 7.2 Susunan layar (warna tab: biru, K16; bingkai isian ikut biru)
1. **Pilih Bulan**, berisi hanya bulan yang punya Data Retur, ditambah tombol **Muat ulang** dan **Reset** (pola sama dengan Lapor Retur).
2. **Kartu ringkasan bulan:**
   - Data Retur dari bank: total, COCOK, NAMA BERBEDA, TIDAK DITEMUKAN;
   - Belum diusulkan;
   - Diusulkan;
   - Diproses;
   - Kendala;
   - Sudah dibayarkan;
   - total rupiah yang sudah dibayarkan.
3. **Saringan:** tombol status (Semua, Diusulkan, Diproses, Kendala, Sudah Dibayarkan, Dibatalkan), cari nama/NIK, saringan kecamatan.
4. **Tabel laporan** (di HP berupa kartu):
   - kolom centang;
   - penerima: nama, NIK, layanan, kecamatan/kelurahan;
   - jenis perbaikan;
   - **rekening sekarang → rekening baru**;
   - **nama rekening sekarang → nama pada rekening**; bagian yang berubah ditebalkan;
   - tautan **KTP** dan **Buku Rekening** (Drive privat, terbuka dengan akun Google admin);
   - pelapor dan tanggal lapor;
   - lencana status, ditambah "ke-N" dan alasan kendala;
   - **peringatan**: rekening sudah berubah sejak dilaporkan (T-4), penerima tidak aktif (T-5), NIK tidak lagi ada di Data Retur atau layanan berbeda, rekening baru dipakai penerima lain (T-3).
5. **Tombol per baris:** Proses, Proses ulang (untuk KENDALA), Kendala, Sudah Dibayarkan, Batalkan Proses. Yang tampil hanya yang sah untuk status baris itu.
6. **Bilah aksi massal** (muncul bila ada yang dicentang): Proses terpilih, Tandai Sudah Dibayarkan, Tandai Kendala.
7. **Bagian Gelombang bulan ini.** Tiap gelombang menampilkan nomor ke-N, jumlah penerima, total rupiah, dibuat oleh/pada, status Terbuka/Terkunci. Tombolnya:
   - **Unduh Excel Bendahara**;
   - **Tandai seluruh gelombang Sudah Dibayarkan**;
   - **Kunci**;
   - **Hapus** (hanya gelombang kosong yang belum dikunci).
8. **Unduh Rekap** (K17): semua laporan bulan ini dengan statusnya, dan "Belum diusulkan per kecamatan" untuk ditagih ke petugas.

### 7.3 Dialog Proses (contoh)
> **Proses 12 laporan ke Perbaikan ke-2 JANUARI 2027?**
> - 8 nomor rekening akan diganti, 3 nama rekening diperbaiki, 1 dorman (data tidak berubah).
> - Data penerima langsung diperbarui dan tercatat di Riwayat Edit. Daftar pembayaran yang dibuat **sesudah** ini memakai rekening baru; daftar yang sudah dibuat tidak berubah.
> - 2 laporan **tidak bisa** diproses: (1) rekening baru sudah dipakai penerima lain; (2) NIK tidak ada di Data Retur JANUARI.
>
> [Proses 12 laporan] [Batal]

Setelah selesai, muncul pemberitahuan "12 laporan diproses ke Perbaikan ke-2. Unduh Excel Bendahara?" dengan tombol unduh.

### 7.4 Tampilan di tab Lapor Retur (petugas)
Daftar laporan menampilkan:
- status;
- "Perbaikan ke-N";
- **alasan kendala** dan catatan admin;
- tanggal status.

Bila K10 disetujui, laporan berstatus KENDALA punya tombol **Perbarui laporan**. Formulirnya sama dengan formulir lapor, terisi data lama, dan berkas boleh diganti. Laporan yang sudah diperbarui kembali ke DIUSULKAN.

### 7.5 Import Excel
- Teks STATUS sudah berubah sendiri.
- Tambahan: alasan kendala ikut tampil di STATUS, mis. "PERBAIKAN RETUR TERKENDALA: REKENING DALAM STATUS DORMAN".
- Tombol Ganti/Hapus Data Retur mengikuti K14.

---

## 8. Pembaruan data penerima saat Proses (inti)

### 8.1 Apa yang diubah, per jenis perbaikan

| Jenis perbaikan | Nomor rekening | Nama rekening |
|---|---|---|
| REKENING SALAH | ← rekening baru (wajib 14 digit) | ← nama pada rekening, bila berbeda |
| GANTI NOMOR REKENING | ← rekening baru (wajib 14 digit) | ← nama pada rekening, bila berbeda |
| DORMAN ATAU AKTIVASI REKENING | **tidak berubah** | ← nama pada rekening, bila berbeda (K3) |
| NAMA PADA REKENING SALAH | **tidak berubah** | ← nama pada rekening |

- **Kolom lain tidak diubah**, termasuk kantor cabang dan nomor kontak.
- **Bila nilai baru sama dengan yang sekarang**, tidak ada perubahan dan tidak ada catatan Riwayat Edit. Contohnya laporan bulan lain yang sudah lebih dulu mengganti rekening yang sama.

### 8.2 Ditulis dalam SATU transaksi (semua atau tidak sama sekali)
1. Kunci baris laporan (`for update`), lalu pastikan statusnya masih sah (DIUSULKAN, atau KENDALA yang boleh diproses ulang).
2. Cari penerima lewat (tahun 2027, NIK) di `data_detail`, ambil `penerima_id`, lalu kunci baris `penerima`.
3. Simpan nilai lama (nomor dan nama rekening) di laporan, untuk Batalkan Proses.
4. Ubah `penerima` dan `data_detail`.
5. Tulis `riwayat_edit`: editor = akun admin, kolom "Nomor Rekening"/"Nama Rekening", sebelum → sesudah. Perubahan ini tampil di Riwayat Edit (Detail Lengkap).
6. Laporan: status DIPROSES, `perbaikan_ke` = N, tautan gelombang, waktu, oleh siapa.
7. Tambah baris ke daftar beku gelombang: nama pada rekening, NIK, layanan, rekening tujuan, jumlah (bagian 9), kecamatan, kelurahan.
8. Tulis log laporan.

Proses massal: semua laporan **divalidasi dulu**. Yang tidak lolos dikembalikan sebagai daftar "tidak bisa diproses" beserta alasannya. Yang lolos diproses dalam satu transaksi. Batas per kiriman: 500 laporan.

### 8.3 Validasi (diulang di server, tidak hanya di layar)
- Akun = Admin Utama, sesi masih berlaku.
- NIK **masih ada di Data Retur bulan itu** dengan hasil COCOK dan **layanan sama**, seperti aturan lama "layanan harus sama".
- Penerima masih ada di `data_detail` 2027 (masih Memenuhi Syarat).
- Rekening baru 14 digit dan **tidak dipakai penerima lain** tahun 2027 (T-3).
- Rekening sekarang sama dengan `rekening_lama` di laporan; bila beda, wajib ada centang konfirmasi (T-4).
- Status penerima mengikuti K13.
- Gelombang tujuan masih terbuka dan milik bulan yang sama.

### 8.4 Batalkan Proses (K12)
- Hanya untuk status DIPROSES, atau KENDALA yang berasal dari DIPROSES.
- Gelombangnya harus belum dikunci. Bila sudah dikunci, Batalkan Proses ditolak; tandai KENDALA saja.
- Nomor/nama rekening dikembalikan ke nilai lama **hanya bila** data sekarang masih sama dengan hasil proses. Bila sudah diubah orang lain, rekening tidak disentuh dan ada pesan.
- Yang dikembalikan hanya perubahan dari proses yang sedang dibatalkan (nilai lama dicatat per proses; tinjauan Tahap 6). Perubahan dari proses sebelumnya tidak ikut dikembalikan.
- Baris daftar beku dihapus dari gelombang yang belum dikunci.
- Riwayat Edit mencatat pengembalian, dan log mencatat alasan (wajib, minimal 10 karakter).

### 8.5 Dampak ke modul lain
- **Pembayaran**: daftar yang dibuat **sesudah** proses memakai rekening baru. Daftar lama beku dan tidak berubah. Dialog Proses memberi tahu bila sudah ada daftar pembayaran bulan berjalan yang memuat rekening lama, seperti di Lapor Kematian.
- **Data Detail** (Lihat Data): yang sedang terbuka dimuat ulang lewat sinyal `data_detail` yang sudah ada.
- **Cadangan Google Sheet harian** (Data Detail = cermin MS): rekening baru ikut terbawa otomatis.
- **Cek Status publik**: tidak menampilkan rekening, jadi tidak terdampak.

---

## 9. Jumlah dibayarkan

- **Nominal tetap per layanan**, sama dengan "jumlah diterima" pada rumus Pembayaran dan sama dengan `NOMINAL_LAYANAN` aplikasi lama:
  - Bilal Jenazah 400.000;
  - Guru Maghrib Mengaji 600.000;
  - Penggali Kubur 350.000;
  - layanan lain 300.000.
- **Satu sumber angka.** Fungsi rumus di `pembayaran.ts` diekspor dan dipakai bersama, supaya angkanya tidak pernah berbeda.
- **Jumlah dibekukan** di daftar gelombang saat diproses.
- **Hanya DJPM.** Retur BPJS tidak termasuk (K6).

---

## 10. Excel untuk bendahara

- **Nama berkas:** `Perbaikan Rekening Retur ke (N) JANUARI 2027.xlsx`, sama dengan nama lama.
- **Isi berkas:**
  - satu sheet per layanan (seperti lama);
  - judul "DAFTAR PERBAIKAN RETUR KE (N) BULAN JANUARI 2027";
  - kolom **NO, NAMA PENERIMA (nama pada rekening), NIK, LAYANAN, NO. REKENING, JUMLAH DIBAYARKAN**;
  - baris total per sheet;
  - **sheet REKAP** di depan: jumlah orang dan rupiah per layanan, plus total (K7).
- **Format:** NIK dan rekening ditulis sebagai teks, sehingga angka nol di depan aman. Gaya mengikuti Excel Pembayaran: judul tebal, kepala berwarna, garis, angka ribuan.
- **Disusun di browser** dari daftar beku, memakai `exceljs` yang sudah ada.
- **Bisa diunduh ulang kapan saja** dengan isi sama, karena datanya beku.
- **Cadangan ke Google Drive** (K8): bila disetujui, lewat proyek Apps Script "Cadangan Retur DJPM" yang sudah ada. Untuk itu ada aksi baru dan user perlu menempel Kode.gs + New version sekali lagi.

---

## 11. Database (migrasi baru, hanya MENAMBAH)

Nama berkas usulan: `20261224120000_proses_retur.sql`.

1. **`retur_perbaikan`** (gelombang):
   - kolom `id`, `tahun`, `bulan` (cek 12 bulan), `ke` (> 0), `terkunci` (bool, bawaan false), `dikunci_at`, `dikunci_oleh`, `dibuat_oleh_akun_id`, `dibuat_oleh`, `dibuat_at`;
   - `unique (tahun, bulan, ke)`.
2. **`retur_perbaikan_baris`** (daftar beku):
   - kolom `id`, `perbaikan_id` (FK, `on delete restrict`), `laporan_id` (FK ke `lapor_retur`), `no`, `nik`, `nama_pada_rekening`, `layanan`, `nomor_rekening`, `jumlah` (bigint), `kecamatan`, `kelurahan`, `kendala_kemudian` (teks, diisi bila laporan kemudian berstatus KENDALA), `dibuat_at`;
   - `unique (perbaikan_id, laporan_id)`.
3. **`lapor_retur`**, kolom baru:
   - `perbaikan_id` (FK, null);
   - `kendala` (teks, cek daftar K9);
   - `catatan_admin`;
   - `sebelum_nomor_rekening`, `sebelum_nama_rekening` (untuk Batalkan Proses);
   - `status_oleh`, `status_at`;
   - kolom lama `perbaikan_ke` tetap dipakai (salinan nomor ke-N untuk tampilan cepat).
4. **`lapor_retur_log.aksi`**: daftar diperluas menjadi `LAPOR, UBAH, BATAL, STATUS, PROSES, BAYAR, KENDALA, BATAL_PROSES, PERBARUI`. Isi lama tetap sah.
5. **Indeks:** `lapor_retur (tahun, bulan, status)`, `retur_perbaikan_baris (perbaikan_id)`.
6. **RLS** menyala di tabel baru, semua hak `anon`/`authenticated` dicabut (sama dengan tabel retur lain).

Migrasi diterapkan lewat MCP `apply_migration` (bukan `supabase db push`) dan **harus lebih dulu** daripada deploy `api`.

**Hasil Tahap 1 (migrasi sebenarnya, berbeda sedikit dari daftar di atas; lihat 19):**
- Ditambah 3 batasan penjaga pada `lapor_retur` (jaring pengaman; aturan lengkap tetap di server):
  - `lapor_retur_perbaikan_konsisten`: `perbaikan_id` dan `perbaikan_ke` terisi bersamaan atau kosong bersamaan;
  - `lapor_retur_proses_perlu_gelombang`: status DIPROSES atau SUDAH DIBAYARKAN wajib terhubung ke gelombang;
  - `lapor_retur_kendala_wajib`: status KENDALA wajib punya alasan kendala.
- Gelombang: batasan `terkunci = (dikunci_at terisi)`.
- `retur_perbaikan_baris.laporan_id` juga `ON DELETE RESTRICT`, jadi daftar beku tidak bisa terhapus lewat penghapusan laporan.
- `sebelum_nomor_rekening` dan `sebelum_nama_rekening` boleh NULL (NULL = bagian itu tidak diubah oleh Proses).
- Indeks `(perbaikan_id)` pada daftar beku **tidak dibuat** karena sudah tercakup indeks unik `(perbaikan_id, laporan_id)`. Sebagai gantinya ada dua indeks untuk foreign key: `lapor_retur_perbaikan_idx` dan `retur_perbaikan_baris_laporan_idx`.

---

## 12. Server (Edge Function `api`)

Domain baru `domains/prosesRetur.ts`. Semua aksi memakai `wajibSesi` + **peran UTAMA**; peran lain mendapat "Akses ditolak".

| Aksi | Isi |
|---|---|
| `ringkasanProsesRetur` | Daftar bulan yang punya Data Retur, beserta angka ringkasan per bulan |
| `daftarProsesRetur(bulan)` | Laporan bulan itu + data penerima sekarang + peringatan (T-3/T-4/T-5) + daftar gelombang |
| `prosesLaporRetur(bulan, ids, tujuan, konfirmasi)` | Bagian 8. Hasil: jumlah diproses, gelombang ke-N, daftar ditolak + alasan |
| `tandaiKendalaLaporRetur(ids, kendala, catatan)` | DIUSULKAN/DIPROSES → KENDALA; tandai `kendala_kemudian` di daftar beku |
| `tandaiDibayarLaporRetur(ids atau perbaikanId)` | DIPROSES → SUDAH DIBAYARKAN |
| `batalkanProsesLaporRetur(id, alasan)` | Bagian 8.4 |
| `ambilPerbaikanRetur(perbaikanId)` | Isi daftar beku untuk Excel bendahara |
| `kunciPerbaikanRetur(perbaikanId)` / `hapusPerbaikanRetur(perbaikanId)` | Kunci gelombang / hapus gelombang kosong |
| `rekapProsesRetur(bulan)` | Data rekap untuk Excel (K17) |

Penyesuaian aksi yang sudah ada:
- **`daftarLaporReturSaya`** (Lapor Retur): ikut mengirim `perbaikanKe`, `kendala`, `catatanAdmin`, `statusAt`. Ada aksi baru `perbaruiLaporRetur` bila K10 disetujui; berkas lama dibuang ke Sampah setelah berkas baru tersimpan, dengan pola sama seperti simpan.
- **`returBulanan`**: teks STATUS + alasan kendala; aturan Ganti/Hapus sesuai K14.

Hal lain:
- **Aksi baca** didaftarkan di `AKSI_BACA_AMAN_DIRETRY`.
- **Aksi tulis** memicu pembaruan domain `data_detail` (bagian 8.5).
- **Log** tanpa NIK/nama, mis. `prosesRetur.proses: bulan=JANUARI ke=2 n=12 tolak=2 oleh admin`.
- **Tanpa sinyal realtime baru**, sama dengan Lapor Retur.

---

## 13. Keamanan dan privasi

- **Akses:** hanya Admin Utama. Server menolak peran lain, dan uji akses dibuat untuk setiap peran.
- **NIK dan rekening lengkap** hanya dikirim ke Admin Utama. Petugas hanya melihat laporannya sendiri/wilayahnya (aturan Lapor Retur yang sudah ada).
- **Excel dibuat di browser** dan tidak disimpan di server. Cadangan Drive hanya bila K8 disetujui, ke folder privat.
- **Tidak ada data penerima asli** di repo atau berkas uji; uji memakai data karangan (WARGA SATU, NIK 9990…).
- **Setiap perubahan rekening tercatat** di Riwayat Edit, dan setiap perubahan status tercatat di log laporan.

---

## 14. Batas paket gratis

- **Kueri:** per bulan paling banyak ratusan laporan, jadi kuerinya kecil dan berindeks.
- **Proses massal:** dibatasi 500 laporan per kiriman, dalam satu transaksi pendek.
- **Beban server:** tidak ada pekerjaan terjadwal, tidak ada realtime baru, dan Excel dibuat di browser.

---

## 15. Uji

1. **Migrasi** (PGlite):
   - kolom dan cek baru;
   - indeks unik gelombang;
   - FK restrict;
   - isi lama tetap sah;
   - RLS.
2. **Server** (PGlite):
   - akses tiap peran;
   - semua perpindahan status (sah dan tidak sah);
   - tabel per jenis perbaikan (8.1);
   - `penerima` + `data_detail` + `riwayat_edit` berubah bersama;
   - rekening ganda ditolak;
   - NIK hilang dari Data Retur atau layanan beda ditolak;
   - T-4 butuh konfirmasi;
   - Batalkan Proses (data diubah orang lain → rekening tidak disentuh);
   - gelombang terkunci;
   - proses bersamaan dua tab (hanya satu yang berhasil);
   - jumlah sesuai rumus Pembayaran;
   - log tanpa NIK.
3. **Layar** (Chrome headless):
   - Admin Utama: bulan, saringan, centang massal, dialog, gelombang, unduh Excel (isi berkas diperiksa);
   - peran lain tidak melihat tab;
   - HP 375 px;
   - Keluar saat memuat;
   - tanpa galat JS;
   - tab Lapor Retur menampilkan ke-N dan kendala.
4. **Mutasi:** setiap aturan penting dirusak sengaja dan ujinya harus gagal.
5. **Suite penuh + `check-css`** sebelum minta izin tayang.

---

## 16. Di luar cakupan tab ini

- **Tab Dashboard Retur & Kematian** (rekap lintas bulan, grafik): tab berikutnya bila diminta.
- **Pemberitahuan WhatsApp otomatis ke petugas** saat ada kendala.
- **Retur pembayaran BPJS.**
- **Penyelesaian baris NAMA BERBEDA**, bila K15 memilih ditunda.

---

## 17. Keputusan yang perlu dijawab user

| No | Pertanyaan | Usul saya |
|---|---|---|
| **K1** | Siapa yang boleh membuka tab Proses Retur? | **Admin Utama saja.** Petugas melihat status di tab Lapor Retur |
| **K2** | Kapan rekening penerima diperbarui di database? | **Saat Proses** (seperti aplikasi lama), supaya pembayaran bulan berikutnya langsung memakai rekening baru |
| **K3** | Jenis DORMAN: bila "nama pada rekening" berbeda dari data, apakah nama rekening ikut diperbarui? | **Ya**, ditampilkan dulu di layar sebelum Proses; nomor rekening tidak berubah |
| **K4** | Nomor "Perbaikan ke-N" | **Otomatis** (gelombang + daftar beku), bukan diketik bebas |
| **K5** | Gelombang bisa dikunci setelah diserahkan ke bendahara? | **Ya**, tombol Kunci manual |
| **K6** | Jumlah dibayarkan | **Nominal per layanan menurut rumus Pembayaran** (300/350/400/600 ribu); hanya DJPM |
| **K7** | Format Excel bendahara | **Sama dengan lama** (sheet per layanan, 6 kolom) **+ sheet REKAP** di depan |
| **K8** | Simpan cadangan Excel bendahara ke Google Drive? | **Belum sekarang** (unduh saja). Bisa ditambah nanti; butuh tempel Kode.gs |
| **K9** | Daftar jenis kendala | 4 kendala bank lama (REKENING DALAM STATUS TUTUP, REKENING DALAM STATUS DORMAN, NAMA DI REKENING BERBEDA, REKENING TIDAK DITEMUKAN) **+ BERKAS TIDAK SESUAI** (sebelum proses) **+ LAINNYA** (catatan wajib) |
| **K10** | Laporan KENDALA diperbaiki oleh siapa? | **Pelapor**: tombol "Perbarui laporan" (rekening/nama/berkas baru), status kembali DIUSULKAN, lalu admin memproses ulang ke gelombang baru |
| **K11** | SUDAH DIBAYARKAN boleh diubah lagi? | **Tidak** (final, seperti aplikasi lama) |
| **K12** | Ada tombol "Batalkan Proses" (salah centang)? | **Ya**, hanya sebelum dibayar dan sebelum gelombangnya dikunci; alasan wajib; rekening dikembalikan bila belum diubah pihak lain |
| **K13** | Penerima sudah tidak aktif (mis. meninggal) saat laporan returnya diproses | **Tetap boleh** (hak bulan itu) dengan peringatan dan centang konfirmasi |
| **K14** | Ganti/Hapus Data Retur bila bulan itu sudah punya laporan yang diproses/kendala/dibayar | **Tolak keduanya** dengan pesan jelas; bulan yang laporannya masih DIUSULKAN tetap boleh seperti sekarang |
| **K15** | Baris NAMA BERBEDA (13 baris di Januari) tidak bisa dilaporkan petugas | **Tombol "Tautkan" khusus Admin Utama** di tab Import Excel: admin memastikan rekening itu milik penerima 2027 yang sama, lalu baris menjadi COCOK dengan NIK (tercatat), sehingga bisa dilaporkan. Dikerjakan sebagai tahap terpisah |
| **K16** | Warna tab Proses Retur | **Biru** (belum dipakai; violet, teal, oranye sudah dipakai) |
| **K17** | Rekap "Belum diusulkan per kecamatan" + Excel rekap bulan | **Ya** (pengganti rekap lama) |
| **K18** | Data Retur JANUARI (142 baris, kemungkinan berkas uji) dan 2 laporan uji admin | **Dipakai untuk uji nyata** tab ini, lalu **dibersihkan atas izin** sebelum data bank asli diimpor. Mohon konfirmasi apakah berkas JANUARI itu memang berkas uji |

### 17.1 Keputusan user (2026-12-23: "semua setuju" = semua usul di tabel di atas berlaku)

Yang paling menentukan:
- **Akses:** hanya Admin Utama (K1).
- **Pembaruan rekening:** rekening penerima diperbarui **saat Proses** (K2). Untuk DORMAN, nama rekening ikut diperbarui bila berbeda (K3).
- **Gelombang:** nomor otomatis, isi dibekukan, bisa dikunci (K4, K5).
- **Pembayaran:** nominal per layanan menurut rumus Pembayaran, hanya DJPM (K6).
- **Excel bendahara:** format lama + sheet REKAP, belum disimpan ke Drive (K7, K8).
- **Kendala:** 4 kendala bank + BERKAS TIDAK SESUAI + LAINNYA (K9). Pelapor memperbaiki lewat "Perbarui laporan" (K10).
- **SUDAH DIBAYARKAN:** final (K11).
- **Batalkan Proses:** ada, dengan alasan wajib (K12).
- **Penerima tidak aktif:** tetap boleh diproses, dengan konfirmasi (K13).
- **Data Retur:** Ganti/Hapus ditolak bila bulan itu sudah punya laporan yang diproses, terkendala, atau dibayar (K14).
- **NAMA BERBEDA:** tombol "Tautkan" di Import Excel, sebagai Tahap 9 terpisah (K15).
- **Tampilan dan rekap:** tab biru (K16); rekap belum diusulkan per kecamatan + Excel rekap (K17).
- **Data uji:** Data Retur JANUARI + 2 laporan uji admin dipakai untuk uji nyata, lalu dibersihkan atas izin sebelum data bank asli diimpor (K18). User menyetujui usul ini; status berkas JANUARI sebagai berkas uji ditanyakan lagi sebelum pembersihan.

---

## 18. Tahapan kerja (setiap tahap: kerjakan, uji, tinjau, lalu minta izin sebelum tayang)

| Tahap | Isi | Oleh |
|---|---|---|
| **1** | Migrasi `proses_retur` + uji migrasi PGlite | Saya |
| **2** | Server `domains/prosesRetur.ts` + rumus nominal dipakai bersama + uji server (bagian 15.2) + mutasi | Saya |
| **3** | Penyesuaian Lapor Retur (ke-N, kendala, Perbarui laporan bila K10) dan Import Excel (teks kendala, aturan K14) + uji | Saya |
| **4** | Layar `app-proses-retur.js` + tab biru + uji layar (komputer & HP) | Saya |
| **5** | Excel bendahara + Excel rekap di browser + uji isi berkas | Saya |
| **6** | Tinjauan menyeluruh + suite penuh + `check-css` + ukur CPU proses massal | Saya |
| **7** | Tayang (atas izin): migrasi → fungsi `api` → Worker (GAS hanya bila K8). Uji nyata dengan laporan uji, lalu kembalikan rekening & bersihkan data uji (atas izin) | Saya + user |
| **8** | Pantau log 1-2 hari | Saya |
| **9** (opsional, K15) | Tombol "Tautkan" untuk NAMA BERBEDA di Import Excel | Saya |

**Urutan tayang:** migrasi dulu (server membaca kolom/tabel baru), lalu `api`, lalu Worker. Bila layar tayang lebih dulu, tombol Proses akan galat.

**Pembatalan:**
- sembunyikan tab (frontend) lalu deploy ulang Worker;
- tabel dan data dibiarkan;
- rekening yang sudah diubah tetap tercatat di Riwayat Edit, sehingga bisa dikembalikan satu per satu bila perlu.

---

## 19. Catatan kemajuan

**Tahap 1 SELESAI LOKAL (2026-12-23, izin user "ya, mulai tahap 1"); belum di-commit, belum diterapkan ke produksi.**
- Berkas: `supabase/migrations/20261224120000_proses_retur.sql` dan uji `scripts/uji/proses-retur-migrasi-pg.test.mjs` (22 uji PGlite).
- Isi migrasi: 2 tabel (`retur_perbaikan`, `retur_perbaikan_baris`), 7 kolom baru di `lapor_retur`, 3 batasan penjaga, 3 indeks, aksi log diperluas dari 4 menjadi 9, RLS + hak anon/authenticated dicabut. Rincian dan penyimpangan kecil dari daftar bagian 11 ada di akhir bagian itu.
- Diperiksa terhadap produksi (hanya membaca, 2026-12-23): nama batasan `lapor_retur_log_aksi_check` benar; `lapor_retur` berisi 2 laporan DIUSULKAN dan `lapor_retur_log` 4 baris; tabel/kolom baru belum ada. Semua baris lama memenuhi batasan baru.
- Uji mencakup: **jalur peningkatan dari keadaan produksi** (data lama utuh, cara tulis server v162 yang sudah tayang tetap berjalan), nilai bawaan, semua batasan (satu per satu, dengan nama batasannya), RESTRICT/SET NULL, siklus status lengkap (DIUSULKAN → DIPROSES → KENDALA → DIUSULKAN → DIPROSES gelombang baru → SUDAH DIBAYARKAN), 9 aksi log, indeks, RLS/hak akses, idempotensi (dijalankan ulang tidak mengubah apa pun), "hanya menambah", nama tidak bentrok dengan tabel Retur lama yang dihapus, dan petunjuk pembatalan di kepala migrasi benar-benar bisa dijalankan.
- **Mutasi: 22 dari 22 terdeteksi** (batasan dibuang, RESTRICT diganti CASCADE, aksi log dibuang, hak anon tidak dicabut, RLS mati, indeks dibuang, dst.); berkas migrasi dipulihkan persis (`cmp`).
- Suite penuh: 1140 tes, 1136 lulus, 2 gagal bawaan (bergantung tanggal), 2 dilewati bawaan.
- **Catatan untuk Tahap 2-3:** dua uji lama mengubah status langsung lewat SQL (`server-lapor-retur.test.mjs` baris ±425 dan `server-retur-bulanan.test.mjs` baris ±228). Keduanya sekarang hanya memuat migrasi lama sehingga tidak terpengaruh. Saat dimuatkan migrasi ini (Tahap 2-3), setelan status DIPROSES/KENDALA/SUDAH DIBAYARKAN di uji itu harus ikut menyertakan `perbaikan_id`/`perbaikan_ke` (atau `kendala`), sesuai batasan baru.
- Urutan tayang tetap: migrasi → `api` → Worker. Tidak ada kode server/layar yang berubah di Tahap 1, jadi menerapkan migrasi ini sendirian aman bagi server v162 yang berjalan.

**Tahap 2 SELESAI LOKAL (2026-12-24, izin user "ya, lanjut tahap 2"); belum di-commit, belum tayang.**
- Berkas baru: `supabase/functions/api/domains/prosesRetur.ts` (11 aksi, hanya Admin Utama), `supabase/functions/api/_shared/nominalLayanan.ts` (`hitungKompensasi` dipindah apa adanya dari `pembayaran.ts` + `nominalDiterimaPerLayanan`), uji `scripts/uji/server-proses-retur.test.mjs` (22 uji PGlite). `index.ts`: 11 aksi didaftarkan; `api-bridge.js`: 5 aksi baca masuk `AKSI_BACA_AMAN_DIRETRY`, `prosesLaporRetur` dan `batalkanProsesLaporRetur` memicu sinyal `data_detail`.
- **Penyimpangan dari rencana (catat):** `BATAS_MASSAL` = **200** laporan per proses (rencana 500). Alasan: tiap laporan ±7 pernyataan SQL di dalam satu transaksi; 200 menjaga waktu CPU fungsi jauh di bawah batas paket gratis. Bila perlu lebih, proses dilakukan beberapa kali ("Tambahkan ke gelombang yang ada").
- Aturan pemeriksaan ada di satu tempat (`periksaLaporan`): penghalang (PENERIMA_HILANG, RETUR_HILANG, LAYANAN_BEDA, REKENING_BARU_TIDAK_SAH, REKENING_DIPAKAI_LAIN, REKENING_KOSONG) dan yang perlu konfirmasi (REKENING_BERUBAH, TIDAK_AKTIF). Pratinjau dan Proses memakai fungsi yang sama (`jalankanProses`), pratinjau tanpa tulis. Urutan kunci: gelombang -> laporan (urut id) -> penerima (urut id) -> data_detail.
- **Mutasi: 38 dari 39 terdeteksi.** Yang lolos (#39: membuang `if (u.length === 0) throw ...` setelah UPDATE laporan di jalur Proses) adalah penjaga pertahanan yang tak dapat dicapai (baris sudah dikunci dan statusnya sudah diperiksa), jadi setara dan dibiarkan. Berkas dipulihkan persis (`cmp`).

**Tahap 3 SELESAI LOKAL (2026-12-24, izin user "lanjut tahap 3"); belum di-commit, belum tayang.**
- `returBulanan.ts`: status Lapor Retur menampilkan "PERBAIKAN RETUR TERKENDALA: <kendala>"; `jumlahLaporanTerproses`; **K14**: Import Excel dengan "timpa" dan Hapus bulan DITOLAK bila bulan itu punya laporan DIPROSES/KENDALA/SUDAH DIBAYARKAN atau sudah punya baris di daftar beku gelombang (diperiksa awal dan diperiksa lagi di dalam transaksi). `daftarReturBulanan` dan `dataTersimpan` membawa `terproses`.
- `laporRetur.ts`: `validasiIsian` dipakai bersama; `daftarLaporReturSaya` mengembalikan `namaRekeningBank, perbaikanKe, kendala, catatanAdmin, statusAt, bolehPerbarui`; aksi baru **`perbaruiLaporRetur`** (K10): hanya status KENDALA; hanya pelapor asal atau Admin Utama; akses wilayah dan NIK masih COCOK diperiksa ulang; berkas **opsional tetapi harus keduanya atau tidak sama sekali** (berkas lama dibuang dari Drive SESUDAH basis data berhasil diubah; bila gagal, berkas baru yang dibuang); UPDATE dijaga `status='KENDALA'` di WHERE; status kembali DIUSULKAN, `perbaikan_id/perbaikan_ke` dan `sebelum_*` DIPERTAHANKAN; log 'PERBARUI' tanpa data pribadi.
- Layar: `app-lapor-retur.js` (sel Status memuat "Perbaikan ke-N", kendala, catatan, tanggal; tombol "Perbarui laporan" memakai formulir yang sama dalam mode perbarui), `app-retur-bulanan.js` (peringatan di pratinjau + toast sebelum dialog pada Simpan-timpa dan Hapus).
- Uji: `server-lapor-retur.test.mjs`, `server-retur-bulanan.test.mjs` (memuat migrasi baru, +14 uji); layar Chrome manual `scripts/uji/layar/lapor-retur.mjs` (+skenario KENDALA/Perbarui: satu berkas ditolak, dua berkas terkirim, tanpa berkas = null, server menolak) dan `retur-bulanan.mjs` (+K14) LULUS SEMUA. **Mutasi: 22 dari 22 terdeteksi**; berkas dipulihkan persis.
- CSS: kelas baru `space-y-0.5` -> `npm run build:css` sudah dijalankan (berkas CSS berubah).
- **Pengingat saat tayang (Tahap 7):** naikkan SEMUA penanda `?v=` (8 penanda skrip: 7 di `index.html` + `app-pembayaran-excel.js?v=` di `app-transaksi.js`) karena `api-bridge.js`, `app-lapor-retur.js`, `app-retur-bulanan.js` berubah, DAN nomor `?v=` berkas CSS di `index.html` (sekarang 20271073) karena `tailwind.css` berubah; lalu `npm run check-css`.

**Tahap 4 SELESAI LOKAL (2026-12-24, izin user "lanjut tahap 4"); belum di-commit, belum tayang.**
- Berkas baru: `public/js/app-proses-retur.js` (layar, dimuat malas saat tab dibuka). `app-retur-kematian.js`: tab ke-4 "Proses Retur" (biru, `ADMIN_SAJA`, dimuat lewat `bukaProses`, dikosongkan saat keluar/ganti akun).
- Isi layar: pilih bulan (hanya bulan yang punya Data Retur) + Muat ulang + Reset; 7 kartu ringkasan; saringan status/cari/kecamatan; tabel (centang, penerima + jenis perbaikan, rekening sekarang -> baru, nama rekening sekarang -> baru, pelapor + tautan Drive, status + "Perbaikan ke-N" + kendala + peringatan, tombol per status); bilah aksi massal; bagian Gelombang (Tandai seluruh gelombang Sudah Dibayarkan, Kunci, Hapus bila kosong).
- Dialog Proses: pratinjau SAMA dengan Proses (server); pilihan gelombang tujuan (baru / yang masih terbuka); yang terhalang tercantum merah; yang bisa dikonfirmasi (rekening berubah, tidak aktif, proses ulang KENDALA) memakai kotak centang, mencentang menjalankan pratinjau ulang; catatan proses ulang wajib >=5 karakter (pratinjau diulang setelah berhenti mengetik agar klik tombol tidak hilang); jawaban pratinjau basi diabaikan; dialog yang terbuka dihitung `formSedangDiisi()`.
- Dialog Kendala memilih daftar sesuai status (DIUSULKAN: 2 kendala berkas; DIPROSES: 5 kendala bank), status campuran ditolak di layar. Batalkan Proses: alasan >=10 karakter; tombol mati bila gelombangnya sudah terkunci.
- (Tombol unduh Excel ditambahkan di Tahap 5, lihat di bawah.)
- Uji: layar Chrome manual baru `scripts/uji/layar/proses-retur.mjs` (server tiruan hidup; ~60 pemeriksaan, SEMUA LULUS, termasuk keluar akun saat dialog terbuka, XSS pada nama, 375px); layar lama `lapor-retur`, `retur-bulanan`, `lapor-kematian`, `retur-kematian` tetap lulus (`retur-kematian` sekali gagal karena waktu tunggu muat malas, lulus saat diulang). Suite penuh 1171 tes: 2 gagal bawaan (tanggal), 2 dilewati.
- CSS: `npm run build:css` dijalankan lagi (kelas biru baru). Nomor `?v=` CSS di `index.html` tetap harus dinaikkan saat tayang.

**Tahap 5 SELESAI LOKAL (2026-12-24, izin user "lanjut tahap 5"); belum di-commit, belum tayang.**
- Berkas baru: `public/js/app-proses-retur-excel.js` (penyusun Excel di browser dengan exceljs; dimuat saat tombol unduh pertama diklik) dan uji `scripts/uji/proses-retur-excel.test.mjs` (10 uji: berkas disusun dengan exceljs ASLI lalu DIBACA BALIK). `app-proses-retur.js`: tombol **Unduh Rekap** (di samping Reset), **Unduh Excel Bendahara** di tiap kartu gelombang, dan pemberitahuan tetap sesudah Proses berhasil ("N laporan diproses ke Perbaikan ke-K. Unduh Excel untuk bendahara?").
- **Excel bendahara** `Perbaikan Rekening Retur ke (N) BULAN 2027.xlsx`: sheet REKAP di depan (orang + rupiah per layanan + total), lalu satu sheet per layanan (NO, NAMA PENERIMA = nama pada rekening, NIK, LAYANAN, NO. REKENING, JUMLAH DIBAYARKAN) + baris total; dari daftar beku, urutan sesuai nomor beku; NIK & rekening berformat TEKS (nol di depan utuh); teks mirip rumus tetap teks; nama sheet disaring (maks 31, tanpa karakter terlarang, unik). Tambahan kecil di luar plan: kolom KETERANGAN (+ warna merah muda) hanya muncul bila ada baris yang kemudian terkendala.
- **Excel rekap** `Rekap Proses Retur BULAN 2027.xlsx`: sheet Laporan (semua laporan + status, perbaikan ke, kendala), Belum Diusulkan (COCOK yang belum dilaporkan, urut kecamatan, untuk ditagih), Per Kecamatan (belum diusulkan + jumlah per status + total).
- Mutasi pada penyusun Excel: 10 dari 10 terdeteksi (satu, format teks `@`, mula-mula lolos; uji ditambah pemeriksaan `numFmt`, lalu tertangkap). Berkas dipulihkan persis.
- Uji layar `proses-retur.mjs` ditambah skenario unduh (nama berkas, sheet, tombol pulih, pemberitahuan sesudah Proses): SEMUA LULUS. Suite penuh 1181 tes: 2 gagal bawaan (tanggal), 2 dilewati.
- Saat tayang: nomor `?v=` CSS (`index.html`) dan penanda skrip dinaikkan; `app-proses-retur-excel.js` ikut versi skrip induknya.

**Tahap 6 (tinjauan menyeluruh) SELESAI LOKAL (2026-12-24, permintaan user "review semua tahap secara komprehensif"); belum di-commit, belum tayang.**
Temuan dan perbaikannya:
1. **(Penting) Laporan yang pernah diproses bisa dibatalkan pelapor.** Skenario: Proses ke-1 mengganti rekening -> kendala bank -> pelapor Perbarui (status kembali DIUSULKAN, tautan gelombang tetap) -> pelapor/Admin menekan Batalkan. Akibatnya laporan hilang dari proses, berkas dibuang, K14 tak lagi menghitungnya, padahal rekening penerima sudah diubah Proses ke-1. Perbaikan: `batalkanLaporRetur` menolak laporan yang masih tertaut gelombang ATAU masih punya baris di daftar beku (dicek di awal dan dijaga lagi di klausa WHERE); `bolehBatal` di daftar ikut false; Lapor Retur menampilkan "Diperbarui setelah kendala Perbaikan ke-N; menunggu proses ulang." Laporan yang prosesnya sudah dibatalkan seluruhnya (tanpa tautan & tanpa baris beku) tetap boleh dibatalkan.
2. **(Penting) Batalkan Proses bisa mengembalikan perubahan dari proses SEBELUMNYA.** Penyebab: Proses menulis `sebelum_*` dengan `coalesce` (nilai lama dipertahankan). Skenario: ke-1 ganti NOMOR (R0 -> R1) -> kendala -> pelapor memperbarui jadi NAMA SALAH -> ke-2 ganti NAMA -> Batalkan ke-2 ikut mengembalikan nomor ke R0. Perbaikan: `sebelum_*` = keadaan sebelum proses INI saja (NULL bila bagian itu tak diubah proses ini). Konsekuensi yang disengaja: Batalkan proses ulang (yang tidak mengubah apa pun) tidak mengembalikan rekening hasil proses sebelumnya.
3. **(Sedang) Dialog Proses Retur di lapisan z-[10000]** menutupi toast (500) dan modal login (500, saat sesi berakhir); galat Proses hanya muncul di toast. Perbaikan: lapisan z-[460]; galat tampil di dalam dialog (`#proses-dialog-galat`, role=alert) selain toast.
4. **(Bukan masalah) Fokus dialog**: `modal-a11y.js` sudah memindahkan fokus, mengunci gulir, dan menjebak Tab untuk overlay `fixed inset-0` ber-id; Escape (tombol sungguhan lewat CDP) terbukti menutup dialog.
5. (Catatan, dibiarkan) Pilihan massal tetap memuat baris yang tersembunyi oleh saringan (jumlah terpilih ditampilkan di bilah massal). Batalkan Proses untuk KENDALA dari bank tidak ditawarkan di layar walau server mengizinkan (pakai Proses ulang).
6. (Komentar) Kepala migrasi: kata ganda dihapus; keterangan indeks yang ikut terhapus saat pembatalan ditambahkan (uji pembatalan tetap menjalankan petunjuk apa adanya).
- Tolok ukur Proses massal 200 laporan (PGlite, batas atas karena mesin DB ikut terhitung): 1.410 kueri (+-7 per laporan), +-1,1 dtk; pratinjau 9 kueri; 201 laporan ditolak. Di produksi waktu didominasi bolak-balik ke DB (Tokyo-Tokyo), perkiraan 2-5 dtk; pantau `execution_time_ms` pada Proses nyata pertama (Tahap 7).
- Mutasi: coalesce dikembalikan, cek awal batal dihapus, bolehBatal lama, cek awal tanpa baris beku: semua tertangkap. Penjaga di WHERE saja yang dihapus lolos (penjaga balapan, setara cek awal dalam alur tunggal). Berkas dipulihkan persis.
- Uji: server lapor-retur/proses-retur/retur-bulanan 91/91 + migrasi 22/22; layar proses-retur 63, lapor-retur 63, retur-bulanan 78, retur-kematian 33, lapor-kematian 66, semua LULUS. Suite penuh 1183 tes: 2 gagal bawaan (tanggal), 2 dilewati. `npm run build:css` dijalankan (z-[460]); `check-css` minta `?v=` CSS dinaikkan saat tayang.

**Tahap 6 di-commit (2026-12-24, izin user "ya, commit"):** 0d0f0dc (23 berkas; angka panjang di perubahan diperiksa = data karangan 999/099).

**Tahap 7 TAYANG (2026-12-24, izin user per langkah):**
1. Migrasi diterapkan lewat MCP (`proses_retur`, versi produksi 20261224004935). Cek awal: hanya 2 laporan DIBATALKAN, tanpa `perbaikan_ke`, aksi log LAPOR/BATAL,
   jadi batasan baru tidak bentrok. Verifikasi: 2 tabel (RLS aktif, tanpa hak anon/authenticated), 7 kolom, 3 batasan, 3 indeks, aksi log 9 nilai; data lama utuh.
2. Fungsi `api` v163 (dari 0d0f0dc; `origin/main` 2958050 sudah termuat). Uji asap: permintaan tanpa kredensial ditolak normal; log sesudah deploy hanya HTTP 200.
3. Penanda versi skrip 20271233 -> 20271234 (8 penanda + 2 berkas uji yang memeriksanya), CSS `tailwind.css?v=` 20271073 -> 20271074; commit 5d5b58d di-push ke `main`;
   Worker c22880ce. Suite penuh 1183: hanya 2 kegagalan lama (tanggal). Berkas yang tayang dibandingkan dengan berkas lokal: SAMA.
4. Uji lihat oleh user (akun Admin Utama, tab Proses Retur): tanpa galat. Log sesudah tayang: semua HTTP 200. Permintaan 40 dtk yang terlihat berasal dari
   fungsi `backup-spreadsheet` (terpisah); permintaan 3-8 dtk tiap 5 menit sudah ada sebelum tayang.
- Uji Proses sungguhan sengaja menunggu laporan nyata pertama (Proses benar-benar mengubah rekening penerima). Data Retur JANUARI dan 2 laporan uji admin (K18)
  belum dibersihkan; tanyakan dulu ke user sebelum data bank asli diimpor.
- Sisa: Tahap 8 pantau `execution_time_ms` dan hasil pada Proses nyata pertama; Tahap 9 (tombol Tautkan, K15) menunggu keputusan user.
