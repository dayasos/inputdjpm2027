# Rencana: Realisasi BPJS TK (Bagian B) — import invoice BPJS Ketenagakerjaan

Tanggal: 2026-12-25. Status: **BR1-BR14 DISETUJUI; P1-P6a DIJAWAB (2026-12-25). Tahap B0 TAYANG (b12cdb5, api v167). Tahap B1 (migrasi) TAYANG di produksi + push (777c347). Tahap B2-B4 (SheetJS+pembaca+server, layar, Excel) SELESAI + COMMIT LOKAL (054e490, b5e45e0, b6ef461), belum push/tayang; B5 tinjauan SELESAI 2026-12-25; berikutnya B6 (tayang, izin per langkah).**

Lanjutan `plans/plan-realisasi.md` (Bagian A = Realisasi DJPM, sudah tayang 2026-12-24). Tempatnya: menu **Pembayaran** > tab
**Realisasi** > sub-tab **Realisasi BPJS TK** (cyan, R9), yang sekarang masih berisi tulisan "menyusul".

Acuan:
- Aplikasi lama "DJPM Kota Medan 2026" (salinan di `Input 2027\Realisasi lama`, TIDAK masuk repo; berisi ID Drive/Sheet).
- Contoh invoice ASLI: `Input 2027\Realisasi lama\DETIL_IURAN_WADAH_<nomor wadah>_000 (2).xls` (data asli peserta: TIDAK masuk repo, tidak
  disalin ke uji; yang dicatat di rencana ini hanya bentuk dan angka).

---

## 1. Permintaan dan jawaban user

### 1.1 Alur (2026-12-24)
1. Dinas mengirim daftar Pembayaran jenis BPJS (usulan) ke kantor BPJS TK.
2. BPJS TK membuat **invoice** yang jumlah pesertanya **pasti berbeda** dari usulan.
3. Invoice berupa **Excel** dan harus **diimport**.

### 1.2 Jawaban user (2026-12-25)
| No | Pertanyaan | Jawaban |
|---|---|---|
| 1 | Cara membaca berkas `.xls` | **Pakai pembaca `.xls` di aplikasi** (bukan simpan ulang manual ke `.xlsx`) |
| 2 | 123 peserta usia ≥ 65 yang ditagih | **Import apa adanya.** Batas 65 tahun adalah batas PENDAFTARAN peserta; yang terdaftar saat < 65 dan masih penerima tetap dibayarkan |
| 3 | Label JKM/JKK | User bertanya maksudnya -> dijelaskan di P1 (bagian 10) |
| 4 | Tanggal invoice / total surat tagihan | **Tidak perlu, cukup bulan** |
| 5 | Sheet "BPJS TK Bayar" lama | Tahun lalu user mengimport Excel BPJS TK ini dengan aplikasi import buatan sendiri; hasilnya ditaruh di berkas BPJS TK yang sama, sheet **"BPJS TK Bayar"**; aplikasi realisasi lama membaca sheet itu. Ditanyakan penerapannya di aplikasi ini -> bagian 2.2 dan 4 |
| 6 | Rencana | Lengkap, detail, menyeluruh (berkas ini) |

### 1.3 Jawaban user atas P1-P5 dan BR (2026-12-25)
| No | Jawaban |
|---|---|
| P1 | Label JKM/JKK **diperbaiki** (Tahap B0, bagian 12) |
| P2 | BPJS **tidak pernah** mengirim lebih dari satu berkas per bulan (dukungan banyak berkas tetap ada sebagai pengaman, BR8) |
| P3 | **Peserta yang tidak ada di data 2027 TIDAK DIBAYARKAN**; aplikasi harus **memberi tahu** bahwa peserta itu tidak ada di 2027 -> BR7 diubah (bagian 5) |
| P4 | Kolom NAMA = **nama penerima** (BR11) |
| P5 | "Susunan kolom sama" -> lembar "BPJS TK Bayar" disamakan dengan sheet lama; judul kolom lama belum diketahui -> **P5a** |
| BR5-BR14 | **Setuju semua** (BR7 dan BR13 disesuaikan dengan jawaban P3) |
| P5a | Berkas lama diletakkan: `Realisasi lama\4. Pembayaran BPJS Ketenagakerjaan Bulan APRIL 2026.xlsx` -> susunan sheet lama diketahui (bagian 2.4) |
| P6 | Peserta yang ada di data 2027 tetapi **statusnya bukan AKTIF** -> **TIDAK DIBAYARKAN** (sama dengan TIDAK ADA DI 2027); P6a = (b): dinilai pada awal bulan invoice |

---

## 2. Aplikasi lama

### 2.1 Alur lama BPJS TK
```
Generator (Apps Script)  -> berkas "N. Pembayaran BPJS Ketenagakerjaan <BULAN> 2026", sheet "BPJS TK" (usulan, < 65 tahun)
Invoice BPJS (.xls)      -> aplikasi import buatan user -> sheet "BPJS TK Bayar" di berkas yang SAMA
Aplikasi realisasi lama  -> membaca sheet "BPJS TK Bayar"
```

### 2.2 Cara aplikasi lama membaca "BPJS TK Bayar" (Kode.gs)
| Fungsi lama | Yang dibaca | Hasil |
|---|---|---|
| `ambilDataBPJSTKServer(bulan)` | Baris 2 ke bawah, **kolom D = Layanan** | Orang per layanan (16 layanan baku) **× Rp16.800** + JUMLAH TOTAL |
| `hitungTotalOrangBPJSServer(bulan)` | Baris 2 ke bawah, kolom A tidak kosong | Total orang |
| `getBpjsTkByMonth(bulan)` (kartu Akutansi) | Jumlah baris − 1 | **Total orang × 16.800** |
| `getDataLayanan(..., 'BPJS TK Bayar')` | Baris 1 = judul kolom, baris 2 dst. = data | Tabel per halaman (50 baris) di layar |
| `simpanEksporBPJS(bulan, ...)` | Tabel rekap di layar | Sheet bulan di spreadsheet ekspor "LAPORAN PEMBAYARAN BPJS KETENAGAKERJAAN BULAN X TAHUN 2026" |

### 2.3 Celah lama dan penggantinya
| Celah lama | Akibat | Aplikasi baru |
|---|---|---|
| Import dengan aplikasi terpisah, hasil di sheet Drive | Dua aplikasi; hasil tersebar di banyak berkas | Import di menu Pembayaran, hasil di database (BR4) |
| Rupiah = orang × 16.800 (tarif tetap) | Iuran yang berbeda (mis. tunggakan 2 bulan, paket JHT) tidak terlihat | Rupiah = **Total Iuran per baris invoice** (BR5) |
| Layanan peserta dari kolom D hasil import manual | Cara pengisian layanan tidak terdokumentasi | Layanan diisi otomatis lewat NIK (BR6) |
| Peserta tak terdaftar di layanan baku diam-diam tidak dihitung | Tidak terlihat siapa saja yang ditagih tetapi bukan penerima | Kelompok TIDAK ADA DI 2027: tidak dibayarkan, tetapi DIBERITAHUKAN dan didaftar (BR7) |
| Tidak ada pembanding usulan | Siapa yang diusulkan tapi tidak ditagih (dan sebaliknya) tidak terlihat | Rekap + daftar dua arah lewat NIK (bagian 4.6) |

### 2.4 Sheet "BPJS TK Bayar" lama (berkas April 2026, diperiksa 2026-12-25; hanya bentuk & angka)
| Hal | Temuan |
|---|---|
| Lembar di berkas | "BPJS TK" (usulan; judul di baris 1-4, judul kolom baris 5: NO, NAMA, NIK, LAYANAN, KECAMATAN, KELURAHAN) dan **"BPJS TK Bayar"** |
| Susunan "BPJS TK Bayar" | **6 kolom: NO \| NAMA \| NIK \| LAYANAN \| KECAMATAN \| KELURAHAN**; judul kolom di **baris 1**, data mulai baris 2; **tanpa judul laporan, tanpa kolom iuran, tanpa baris total** |
| Isi | 10.142 peserta; NO berurutan 1..n; NIK 16 digit, tanpa ganda (97 sel NIK tersimpan sebagai angka, sisanya teks); 16 layanan |
| Urutan baris | **Tidak diurutkan** menurut layanan/kecamatan/nama -> mengikuti urutan invoice |
| Dibanding usulan "BPJS TK" (10.657) | 10.096 ada di usulan (layanan, kecamatan, kelurahan **sama persis** dengan usulan); **46 tidak ada di usulan** (tetap diberi layanan); **561 usulan tidak ditagih** |
| Nama | 8.507 sama dengan nama di usulan; **1.589 berbeda** -> kemungkinan besar nama dari invoice BPJS. Aplikasi baru memakai **nama penerima** (P4) |
| Rupiah | Tidak ada di sheet; aplikasi lama menghitung orang × 16.800 |
Kesimpulan: cara import buatan user = **NIK invoice dicocokkan ke usulan; layanan/kecamatan/kelurahan diambil dari usulan** — sama dengan
pencocokan urutan 1 di bagian 4.3. Bedanya, aplikasi baru juga memberi tahu yang tidak dibayarkan (P3, P6).

---

## 3. Berkas invoice BPJS TK (hasil pemeriksaan berkas asli, 2026-12-25)

| Hal | Temuan |
|---|---|
| Format | **`.xls` biner (BIFF8 / OLE Compound File)**, dibuat sistem BPJS ("New Core System", PHP). Pustaka exceljs yang dipakai aplikasi **tidak bisa** membacanya |
| Nama berkas | `DETIL_IURAN_WADAH_<nomor wadah>_<000>.xls` (contoh: wadah <nomor wadah>, akhiran `_000`) |
| Lembar | **1 lembar** "Detail Iuran Wadah"; judul kolom di **baris 1**; data mulai baris 2; **tanpa baris total**; **tanpa tanggal/periode** di isi berkas |
| Kolom (18) | Jenis, NIK, Nama Lengkap, Jenis Pekerjaan, Bulan Program, Paket, Upah, Iuran JHT, Iuran JKK, Iuran JKM, Total Iuran, Autodebit, Aktif di NPW, Tagihan di NPW, Meninggal Dunia, Klaim JKK/JKM (Meninggal), Terdaftar KUR, Usia |
| Tipe sel | **Semua sel teks**, termasuk NIK dan angka iuran |
| Jumlah | **10.102 peserta** (tagihan 2026) |
| NIK | **Semua 16 digit, tanpa NIK ganda**, tidak ada yang kosong |
| Nama | Tidak ada yang kosong |
| Jenis | Semua `MUTASI_UPAH` |
| Jenis Pekerjaan | 12 kode (P031, P070, P035, P115, P027, P124, P051, P130, P094, P050, P028, P029). **Bukan** layanan DJPM (16 layanan); hanya informasi |
| Bulan Program | Semua `1` |
| Paket | `JKM, JKK` (10.101), `JKM, JKK, JHT` (1; iuran JHT tetap 0) |
| Upah | Semua 1.000.000 |
| Iuran | **JKK 10.000 + JKM 6.800 = Total 16.800** (semua baris); JHT 0 |
| Total invoice | 10.102 × 16.800 = **Rp169.713.600** (dihitung; tidak tertulis di berkas) |
| Kolom tanda | Autodebit, Aktif di NPW, Meninggal Dunia, Klaim, Terdaftar KUR: **kosong semua**; Tagihan di NPW: 1 baris berisi nomor wadah |
| Usia | Hanya terisi untuk **123 peserta usia ≥ 65** (teks "65 tahun 2 bulan 10 hari"); kosong untuk yang lain |
| Alasan tidak ditagih | **Tidak ada**: peserta yang tidak ditagih memang tidak tercantum |

### 3.1 Aturan pembaca berkas (di browser)
1. Terima **`.xls` dan `.xlsx`** (keduanya dibaca SheetJS; `.xlsx` berjaga-jaga bila BPJS mengganti format atau admin menyimpan
   ulang). Maks. 15 MB per berkas, maks. 25.000 baris data per bulan. Lembar tersembunyi dilewati.
2. **Lembar** = lembar yang memuat judul "NIK" + "Total Iuran" di 10 baris pertama. Tidak ada -> ditolak dengan pesan. Lebih dari satu
   lembar berisi data -> ditolak (tidak ada data yang terlewat diam-diam).
3. **Kolom dari judul** (bukan posisi tetap), huruf besar/kecil & spasi diabaikan:
   - **Wajib**: NIK, Nama Lengkap, Iuran JKK, Iuran JKM, Total Iuran.
   - **Opsional** (kosong bila tidak ada): Iuran JHT (0), Jenis Pekerjaan, Paket, Bulan Program, Meninggal Dunia, Klaim JKK/JKM
     (Meninggal), Aktif di NPW, Tagihan di NPW, Terdaftar KUR, Usia.
4. **Baris data** = baris yang sel NIK-nya tidak kosong. **Baris kosong** dilewati.
5. **Pembacaan GAGAL (BR9)** — dengan pesan yang menyebut nomor baris (maks. 10 contoh), TANPA isi NIK/nama di pesan:
   - NIK bukan tepat 16 digit setelah spasi/titik/petik dibuang; sel NIK berupa ANGKA Excel ≥ 2^53 (angka besar terpotong):
     "ubah kolom NIK menjadi Teks";
   - Total Iuran / Iuran JKK / Iuran JKM bukan bilangan bulat ≥ 0, atau Total Iuran = 0;
   - **Total Iuran ≠ Iuran JHT + Iuran JKK + Iuran JKM** (pemeriksa salah baca, pengganti R2 karena berkas tanpa baris total).
6. **Baris total** (berjaga-jaga bila format berubah): baris TANPA NIK sesudah data terakhir yang memuat kata "total"/"jumlah" dan angka
   -> bila ada, angkanya WAJIB sama dengan jumlah Total Iuran terbaca; bila tidak sama -> gagal. Sekarang tidak ada baris total.
7. Angka teks "16800", "16.800", "16,800", "16.800,00" dikenali (cara yang sama dengan `realisasi-baca-berkas.js`).
8. Dari nama berkas dibaca **nomor wadah** (`DETIL_IURAN_WADAH_(\d+)_`) bila ada; hanya informasi.
9. Hasil ke server hanya larik ringkas per baris: `[nik, nama, kodePekerjaan, paket, bulanProgram, jht, jkk, jkm, total, catatan]`
   (`catatan` = gabungan kolom tanda yang TERISI, mis. "Tagihan di NPW: <nomor wadah>; Usia: 65 tahun 2 bulan 10 hari"; maks. 300 karakter).
   ±80 byte/baris -> ±0,9 MB untuk 11 ribu baris.

### 3.2 Pustaka pembaca `.xls`: SheetJS (BR1)
- **SheetJS Community Edition 0.20.3** (lisensi Apache-2.0), diambil dari **cdn.sheetjs.com** (paket `xlsx` di registri npm berhenti
  di 0.18.5 yang punya celah keamanan CVE-2023-30533 (prototype pollution) dan CVE-2024-22363 (ReDoS); keduanya sudah diperbaiki di 0.20.x).
- Disimpan di repo sebagai `public/js/vendor/xlsx.*.min.js` + `xlsx.LICENSE.txt` (pola `exceljs.min.js`/`jspdf`), **tidak** dari CDN
  saat berjalan. Sidik SHA-256 dicatat di bagian 11 dan diuji (berkas tidak berubah diam-diam).
- **Build yang dipakai ditentukan di Tahap B2** dengan berkas asli: `xlsx.mini.min.js` (273 KB) **tidak bisa** membaca `.xls`
  (sudah dicoba: galat `parse_xlscfb`); `xlsx.full.min.js` (930 KB, ±300 KB terkompresi) **berhasil** membaca berkas asli
  (10.103 baris, 18 kolom); `xlsx.core.min.js` (495 KB) dicoba di browser Tahap B2, dipakai bila berhasil.
- **Dimuat malas**: hanya saat sub-tab Realisasi BPJS TK dibuka (Admin Utama). Pengguna lain tidak pernah mengunduhnya.
- Dipakai **hanya untuk MEMBACA** (opsi `cellFormula:false, cellHTML:false, cellStyles:false, sheetRows` dibatasi). Excel keluaran tetap
  disusun dengan exceljs (sama dengan fitur lain).

---

## 4. Cara kerja baru

### 4.1 Pengganti sheet "BPJS TK Bayar" (jawaban pertanyaan 5)
```
Dulu : Invoice .xls -> aplikasi import buatan user -> sheet "BPJS TK Bayar" (Drive) -> aplikasi realisasi lama membaca sheet itu
Baru : Invoice .xls -> sub-tab Realisasi BPJS TK (Import) -> tabel realisasi_bpjs (database)
                                                           -> layar: Realisasi Tersimpan, Rekap, daftar selisih
                                                           -> Unduh Excel "Realisasi BPJS TK <BULAN> 2027.xlsx",
                                                              lembar pertama bernama "BPJS TK Bayar" (kolom D = LAYANAN, seperti dulu)
                                                           -> nanti: tab Rekap (DJPM, BPJS TK, Retur) membaca tabel yang sama
```
- Tidak ada lagi sheet Drive yang harus dibuat tangan; isi "BPJS TK Bayar" = hasil import yang tersimpan, bisa diunduh kapan saja (BR12).
- Layanan tiap peserta diisi **otomatis lewat NIK** (BR6), bukan diketik.

### 4.2 Kartu "Import Invoice BPJS TK"
- **Bulan** (Januari-Desember 2027) | **Berkas invoice** (`.xls`/`.xlsx`, boleh **lebih dari satu** berkas untuk satu bulan, BR8) |
  tombol **Proses** dan **Reset**.
- Keterangan: "Satu bulan = satu invoice (boleh beberapa berkas bila BPJS memecahnya). Proses hanya menampilkan pratinjau, belum menyimpan."
- Proses: berkas dibaca di browser (3.1) -> bila gagal, pesan jelas dan tidak ada yang dikirim; bila berhasil -> `pratinjauRealisasiBpjs`.

### 4.3 Pencocokan (di SERVER, diulang saat Simpan; data kiriman browser hanya NIK + isi invoice)
Untuk tiap baris invoice, lewat **NIK** (BR6), berurutan:
| Urutan | Dicari di | Hasil | Layanan/kecamatan/kelurahan dari |
|---|---|---|---|
| 1 | **Daftar Pembayaran BPJS bulan itu** (`pembayaran_batch` jenis BPJS + `pembayaran_baris`, salinan beku yang dikirim ke BPJS) | **DIUSULKAN** | daftar itu |
| 2 | **Data penerima 2027** (`data_detail` tahun 2027, status apa pun) | **TIDAK DIUSULKAN** (ditagih tetapi tidak ada di daftar bulan itu) | data 2027 (+ umur dan status data sekarang) |
| 3 | Tidak ada di keduanya | **TIDAK ADA DI 2027** -> **TIDAK DIBAYARKAN** (P3, BR7) | — ; keterangan **"ada di data 2026"** bila NIK ada di `data_detail` 2026 (menjelaskan mengapa BPJS masih menagihnya) |

**Dibayar atau tidak** (kolom `dibayar`), diputuskan sesudah hasil di atas:
| Keadaan | Dibayar? | Alasan yang ditampilkan |
|---|---|---|
| DIUSULKAN / TIDAK DIUSULKAN, status data 2027 **AKTIF** | **Ya** | — |
| DIUSULKAN / TIDAK DIUSULKAN, status data 2027 **bukan AKTIF** (status dari Lapor Kematian & Tidak Aktif: MENINGGAL DUNIA, MENGUNDURKAN DIRI, SUDAH TIDAK AKTIF, PERGANTIAN PENGURUS, ASN/P3K, LAINNYA, dan 2 status khusus Admin Utama) | **Tidak** (P6) | "Status di data 2027: MENINGGAL DUNIA sejak <tgl_status>" |
| TIDAK ADA DI 2027 | **Tidak** (P3) | "Tidak ada di data 2027" (+ "ada di data 2026, layanan ...") |
- Status dibaca dari `data_detail` SAAT import (P6). "AKTIF" memakai aturan yang sama dengan Tarik Data Pembayaran: status mengandung
  "AKTIF" dan tidak mengandung "TIDAK" (satu fungsi bersama, supaya dua fitur tidak berbeda tafsir). Lihat **P6a** (tanggal status).
- Untuk DIUSULKAN, status dibaca dari data 2027 lewat `data_detail_id`/NIK (daftar usulan hanya salinan; statusnya bisa berubah sesudah
  daftar dibuat, mis. dilaporkan meninggal). Bila datanya sudah tidak ada sama sekali di 2027 -> TIDAK ADA DI 2027.
- Yang tidak dibayarkan **tidak masuk realisasi**; disimpan dan ditampilkan terpisah supaya bisa disampaikan ke BPJS TK (pola R3
  Realisasi DJPM). Sekarang semua 13.044 data 2027 berstatus AKTIF.

- NIK yang muncul > 1 kali di invoice (atau di beberapa berkas bulan itu) -> tanda **ganda** (BR10); semua baris tetap dihitung
  (itulah yang ditagih).
- NIK yang muncul > 1 kali di data 2027 (sekarang 0 penerima aktif ganda): didahulukan status AKTIF, lalu id terkecil; diberi tanda
  "NIK ganda di data".
- Data yang tidak lengkap (layanan kosong) tidak dipakai -> turun ke urutan berikutnya (satu data rusak tidak menggagalkan seluruh
  impor; pola Realisasi DJPM).
- **nama_berbeda** = nama di invoice (dirapikan) ≠ nama penerima di data -> informasi saja (BPJS memakai nama penerima, keputusan final
  2026-12-24, jadi yang dibandingkan nama penerima, bukan nama rekening).
- **Usia ≥ 65 TIDAK ditandai sebagai masalah** (BR2); umur dari data hanya ditampilkan sebagai keterangan.

### 4.4 Pratinjau (belum disimpan)
- **Ringkasan**: jumlah berkas & baris; **total invoice**; **DIUSULKAN** n orang / Rp; **TIDAK DIUSULKAN** n / Rp; **DIBAYAR** n / Rp;
  **TIDAK DIBAYARKAN** n / Rp, dirinci: tidak ada di 2027 (berapa yang ada di data 2026) dan status bukan AKTIF; **diusulkan tetapi
  TIDAK DITAGIH** n orang / Rp (dari daftar usulan bulan itu, dihitung di server).
- **Pemberitahuan TIDAK DIBAYARKAN** (P3, P6; kotak merah muda, mencolok, bukan sekadar baris ringkasan): "n peserta di invoice tidak ada
  di data penerima 2027 dan m peserta berstatus bukan AKTIF di data 2027. Mereka TIDAK DIBAYARKAN (Rp ...). Daftarnya di bawah dan di
  lembar Excel 'Tidak Dibayarkan'." Tidak menghalangi Simpan.
- **Peringatan** (kuning; tidak menghalangi Simpan):
  - daftar Pembayaran BPJS bulan itu belum dibuat -> semua yang dikenal jatuh ke TIDAK DIUSULKAN; pembanding tidak tersedia;
  - **kecocokan rendah**: DIUSULKAN < 80% dari baris invoice -> "Periksa: mungkin bulan salah atau berkas bulan/tahun lain" (BR14);
  - realisasi bulan itu sudah ada -> akan diganti (BR8);
  - beberapa berkas dengan nomor wadah berbeda; NIK ganda; nama berbeda (n); baris bertanda BPJS (Meninggal Dunia/Klaim/NPW/KUR) n;
  - iuran per orang bukan 16.800 (n baris; mis. tunggakan atau paket lain) -> informasi.
- **Tabel "Perlu diperiksa"** (bukan seluruh 11 ribu baris, agar ringan): baris TIDAK DIBAYARKAN, TIDAK DIUSULKAN, ganda, nama berbeda,
  bertanda BPJS, iuran ≠ 16.800. Kolom: NO | NIK | NAMA DI INVOICE | NAMA DI DATA | LAYANAN | KECAMATAN | KELURAHAN | UMUR | TOTAL IURAN
  | HASIL | DIBAYAR | KETERANGAN. Maks. 3.000 baris ditampilkan (lebih dari itu: catatan "selengkapnya di Excel sesudah disimpan").
- Tombol **Simpan sebagai Realisasi BPJS TK <BULAN>** (dialog Ganti bila sudah ada).

### 4.5 Realisasi Tersimpan (12 bulan)
Tabel: Bulan | Total invoice (orang / Rp) | Dibayar (orang / Rp) | Diusulkan | Tidak diusulkan | Tidak dibayarkan (orang / Rp) |
Diusulkan tidak ditagih | Berkas (nama + nomor wadah) | Diunggah (siapa, kapan) | Aksi: **Lihat**, **Unduh Excel**, **Hapus** (konfirmasi). Bulan yang belum diimport: "belum diimport".
- **Lihat**: daftar lengkap per halaman (500 baris), saringan hasil + cari NIK/nama.

### 4.6 Rekap bulan + pembanding usulan
Per layanan (urut abjad; **TOTAL DIBAYAR**; di bawahnya baris terpisah **TIDAK DIBAYARKAN** (tidak ada di 2027; status bukan AKTIF) dan **TOTAL INVOICE**):
| Layanan | Usulan (orang / Rp) | Dibayar (orang / Rp) | Selisih orang / Rp | Diusulkan tidak ditagih | Ditagih tidak diusulkan |
- **Usulan** = daftar Pembayaran BPJS bulan itu (orang; Rp = jumlah potongan JKM+JKK di daftar itu).
- **Dibayar** = baris `dibayar` (DIUSULKAN + TIDAK DIUSULKAN yang AKTIF) menurut layanan (BR5: Rp = Total Iuran invoice).
- Pencocokan usulan-invoice **lewat NIK**.
- Baris ringkas di atas tabel (BR13): **Total invoice Rp T** | **Tidak dibayarkan Rp X** | **Dibayar ke BPJS TK
  Rp B = T − X** | **Potongan JKM+JKK dari penerima (usulan) Rp A** | **Selisih Rp B − A**. (Peserta ≥ 65 yang ditagih tidak dipotong
  dari DJPM-nya, jadi selisih B − A wajar ada; angka ini bahan bendahara.)
- **Daftar rinci** (per layanan, tombol Lihat): **diusulkan tetapi tidak ditagih** (+ status data SEKARANG, mis. sudah dilaporkan
  MENINGGAL / TIDAK AKTIF lewat Lapor Kematian, sebagai petunjuk alasan) dan **ditagih tetapi tidak diusulkan** (+ umur, status).
- Rekap selalu membaca daftar Pembayaran BPJS **terbaru** bulan itu dan menyebut waktunya ("usulan per <tanggal>"), sama dengan DJPM.

### 4.7 Unduh Excel (disusun di browser dengan exceljs; NIK teks; teks mirip rumus tetap teks)
**"Realisasi BPJS TK <BULAN> 2027.xlsx"**:
| Lembar | Isi |
|---|---|
| **BPJS TK Bayar** | **SAMA PERSIS dengan sheet lama** (P5, P5a; bagian 2.4): **NO \| NAMA \| NIK \| LAYANAN \| KECAMATAN \| KELURAHAN**; judul kolom di baris 1, data mulai baris 2; tanpa judul laporan, tanpa kolom iuran, **tanpa baris total**. **Hanya peserta yang DIBAYAR**, urutan **mengikuti invoice** (seperti sheet lama); NO 1..n; NIK teks |
| **Tidak Dibayarkan** | Peserta TIDAK ADA DI 2027 dan berstatus bukan AKTIF: NO, NIK, NAMA (nama penerima; nama invoice bila tidak ada di 2027), LAYANAN (bila ada), TOTAL IURAN, ALASAN ("Tidak ada di data 2027" / "ada di data 2026, layanan ..." / "Status di data 2027: MENINGGAL DUNIA sejak ...") + JUMLAH. Bahan untuk BPJS TK |
| Rekap per Layanan | Tabel 4.6 (orang & rupiah per layanan) + baris total invoice / tidak dibayarkan / dibayar / potongan / selisih. Rupiah ada di sini, bukan di "BPJS TK Bayar" |
| Ditagih Tidak Diusulkan | TIDAK DIUSULKAN (dibayar; umur, status data) |
| Diusulkan Tidak Ditagih | dari daftar usulan (status data sekarang) |
| Catatan BPJS | ganda, nama berbeda (nama invoice vs nama data), tanda BPJS, iuran ≠ 16.800, kode pekerjaan |
- Kolom NAMA = **nama penerima di data** (P4, BR11); peserta yang tidak ada di 2027 memakai nama di invoice (tidak ada data penerimanya).
- Lembar Catatan BPJS memuat kolom IURAN JKK lalu IURAN JKM (urutan invoice) untuk baris yang iurannya bukan 16.800.

### 4.8 Hubungan dengan fitur lain
| Fitur | Dampak |
|---|---|
| Pembayaran (daftar BPJS) | Hanya dibaca (pembanding). Tidak diubah |
| Realisasi DJPM | Tidak diubah (tabel & aksi terpisah) |
| Lapor Kematian (pop-up JKM, K12) | Tidak diubah. Kemungkinan nanti (di luar rencana ini): bukti "terdaftar BPJS" diambil dari invoice, bukan dari daftar usulan |
| Retur / Proses Retur | Tidak terpengaruh |
| Tab Rekap (DJPM, BPJS TK, Retur) | Rencana terpisah sesudah ini; membaca `realisasi_bpjs` |

---

## 5. Keputusan

| No | Isi | Status |
|---|---|---|
| **BR1** | Berkas `.xls` dibaca langsung di aplikasi (SheetJS, 3.2); `.xlsx` juga diterima | **User 2026-12-25** |
| **BR2** | Semua peserta invoice diimport apa adanya, **termasuk usia ≥ 65**; usia hanya keterangan | **User 2026-12-25** |
| **BR3** | Hanya **bulan** yang dicatat; tanpa tanggal invoice dan tanpa isian total surat tagihan | **User 2026-12-25** |
| **BR4** | Hasil import menggantikan sheet "BPJS TK Bayar": tersimpan di database; Excel lembar "BPJS TK Bayar" bisa diunduh | **User 2026-12-25** (arah) |
| **BR5** | Realisasi rupiah = jumlah **Total Iuran** di invoice untuk peserta yang dibayar, bukan orang × 16.800 | **Disetujui** |
| **BR6** | Pencocokan lewat **NIK**: daftar BPJS bulan itu -> data 2027 -> TIDAK ADA DI 2027 | **Disetujui** |
| **BR7** | (DIUBAH oleh P3 dan P6) Peserta **TIDAK ADA DI 2027** dan peserta yang **status data 2027-nya bukan AKTIF** **TIDAK DIBAYARKAN**: tidak masuk realisasi, disimpan & ditampilkan terpisah dengan **pemberitahuan mencolok** + lembar Excel "Tidak Dibayarkan"; keterangan "ada di data 2026" bila ada | **Disetujui (P3, P6)** |
| **BR8** | Satu realisasi per bulan; boleh beberapa berkas sekaligus (pengaman; P2: BPJS tidak pernah memecah); import ulang = **Ganti** dengan konfirmasi; **Hapus** per bulan (Admin Utama, konfirmasi) | **Disetujui** |
| **BR9** | Baris rusak (NIK bukan 16 digit, Total ≠ JHT+JKK+JKM, angka tak terbaca) = pembacaan **gagal**, bukan dibuang diam-diam | **Disetujui** |
| **BR10** | NIK ganda di invoice: ditandai, semua baris dihitung (itu yang ditagih) | **Disetujui** |
| **BR11** | Nama di Excel "BPJS TK Bayar" = **nama penerima di data**; nama invoice di lembar Catatan bila berbeda | **Disetujui (P4)** |
| **BR12** | Warna sub-tab cyan (R9); tanpa salinan otomatis ke Drive (seperti R8); tombol Muat ulang (tanpa sinyal realtime) | **Disetujui** |
| **BR13** | Rekap menampilkan total invoice, tidak dibayarkan, dibayar, potongan JKM+JKK dari usulan, dan selisih dibayar − potongan | **Disetujui** (disesuaikan P3) |
| **BR14** | Peringatan kecocokan rendah (< 80% DIUSULKAN) di pratinjau | **Disetujui** |

---

## 6. Rancangan teknis

### 6.1 Migrasi `realisasi_bpjs` (hanya menambah 2 tabel; aman & idempoten; satu transaksi)
Berkas: `supabase/migrations/20261225100000_realisasi_bpjs.sql` (dibuat dan diuji di Tahap B1; **belum diterapkan di produksi**).
```
realisasi_bpjs (kepala; satu per tahun+bulan)
  id bigint identity pk, tahun int not null default 2027, bulan text not null check (12 bulan),
  nama_berkas text not null default '' (gabungan nama berkas, maks. 500 dijaga server), nomor_wadah text not null default '',
  jumlah_baris int not null check (> 0), total_iuran bigint not null check (> 0),   -- total invoice (semua baris)
  total_dibayar bigint not null,   -- hanya baris dibayar (P3, P6)
  dibuat_oleh_akun_id uuid references akun(id) on delete set null, dibuat_oleh text not null default '',
  dibuat_at timestamptz not null default now(),
  unique (tahun, bulan),
  constraint realisasi_bpjs_total_dibayar_wajar check (total_dibayar >= 0 and total_dibayar <= total_iuran)

realisasi_bpjs_baris
  id bigint identity pk, realisasi_id bigint not null references realisasi_bpjs(id) on delete cascade,
  urutan int not null check (> 0),
  -- isi invoice
  nik text not null check (nik ~ '^[0-9]{16}$'), nama_bpjs text not null default '',
  kode_pekerjaan text not null default '', paket text not null default '', bulan_program int not null default 1 check (> 0),
  iuran_jht int not null default 0 check (>= 0), iuran_jkk int not null check (>= 0), iuran_jkm int not null check (>= 0),
  total_iuran int not null check (> 0), catatan_bpjs text not null default '',
  -- hasil pencocokan + keputusan bayar + salinan data saat disimpan
  hasil text not null check (hasil in ('DIUSULKAN', 'TIDAK DIUSULKAN', 'TIDAK ADA DI 2027')),
  dibayar boolean not null,   -- P3 + P6 + P6a: diputuskan SERVER
  tgl_status date,            -- tanggal kejadian status bukan AKTIF (keterangan; P6, P6a)
  data_detail_id bigint, nama text not null default '', layanan text not null default '', kecamatan text not null default '',
  kelurahan text not null default '', umur int, status_data text not null default '',
  ganda_di_berkas boolean not null default false, nama_berbeda boolean not null default false,
  ada_di_2026 boolean not null default false,
  unique (realisasi_id, urutan),
  constraint realisasi_bpjs_baris_total_sama check (total_iuran = iuran_jht + iuran_jkk + iuran_jkm),
  constraint realisasi_bpjs_baris_tak_ada_kosong check (hasil <> 'TIDAK ADA DI 2027' or (data_detail_id is null and nama = ''
    and layanan = '' and kecamatan = '' and kelurahan = '' and umur is null and status_data = '' and tgl_status is null and not nama_berbeda)),
  constraint realisasi_bpjs_baris_dikenali_lengkap check (hasil = 'TIDAK ADA DI 2027'
    or (data_detail_id is not null and nama <> '' and layanan <> '' and status_data <> '')),
  constraint realisasi_bpjs_baris_tak_ada_tidak_dibayar check (hasil <> 'TIDAK ADA DI 2027' or not dibayar),
  constraint realisasi_bpjs_baris_2026 check (not ada_di_2026 or hasil = 'TIDAK ADA DI 2027')
RLS aktif tanpa policy; revoke all from anon, authenticated (pola tabel realisasi_djpm).
Pembatalan (selama kosong): drop table public.realisasi_bpjs_baris, public.realisasi_bpjs;
```
- Penegasan saat B1 (bukan aturan baru): (1) baris dikenali **wajib** `data_detail_id` dan `status_data` (bagian 4.3: data yang tidak ada di 2027 =
  TIDAK ADA DI 2027); (2) baris TIDAK ADA DI 2027 juga tidak boleh membawa `tgl_status`; (3) batasan "dibayar" versi awal
  (`not dibayar or (hasil <> 'TIDAK ADA DI 2027' and status_data <> '')`) dipecah jadi dua batasan yang setara: `tak_ada_tidak_dibayar` +
  `dikenali_lengkap`.
- `total_dibayar` dihitung server = jumlah Total Iuran baris `dibayar`; kesamaannya dengan isi baris dijaga server dan diuji (database
  hanya menjaga 0 ≤ total_dibayar ≤ total_iuran).
- Tanpa foreign key ke data_detail (dipartisi per tahun, baris bisa diganti; pola realisasi_djpm).
- Indeks NIK: TIDAK ada di migrasi B1, tetapi ditambahkan oleh migrasi lanjutan `20261225110000_realisasi_bpjs_indeks_nik.sql` (Tahap B2): indeks
  `(realisasi_id, nik)` supaya anti-join "diusulkan tidak ditagih" di aksi daftar tidak bergantung pada statistik tabel (lihat catatan B2 bagian 11).
- **Volume**: ±11 ribu baris/bulan; uji B1 mengukur 11.400 baris dengan semua kolom terisi < 6 MB (tabel + indeks), jadi ±40-70 MB/tahun
  dalam skenario terburuk. Database sekarang 169 MB dari 500 MB paket gratis (`pembayaran_baris` 24 ribu baris = 12 MB). Aman, tetapi
  dicatat untuk pemantauan kuota.
- Migrasi diterapkan SEBELUM Edge Function baru (urutan rilis seperti Bagian A).

### 6.2 Modul murni `_shared/realisasiBpjsCocok.ts` (bisa diuji tanpa database)
- `periksaMasukanBpjs(daftar)` -> validasi ulang di server: larik 1-25.000; nik 16 digit; nama ≤ 150; kode ≤ 20; paket ≤ 60; bulanProgram
  1-24; jht/jkk/jkm bilangan bulat 0-10 juta; total 1-10 juta dan = jht+jkk+jkm; catatan ≤ 300. Galat menyebut nomor baris, tanpa NIK.
- `cocokkanBpjs(daftar, usulan, data2027, nik2026)` -> baris berhasil (4.3) + tanda ganda/nama berbeda.
- `ringkasanBpjs(baris, usulan)` -> per hasil (orang, Rp), diusulkan-tidak-ditagih, persen cocok, jumlah iuran ≠ 16.800, bertanda BPJS.
- `rekapBpjs(baris, usulan)` -> tabel per layanan + daftar dua arah (dipakai rekap & Excel).

### 6.3 Server `domains/realisasiBpjs.ts` (berkas BARU; semua aksi `wajibUtama`; Verifikator otomatis ditolak gerbang daftar-putih)
| Aksi | Isi | Menulis? |
|---|---|---|
| `pratinjauRealisasiBpjs(token, bulan, daftar)` | validasi, cocokkan, ringkasan, baris perlu diperiksa (maks. 3.000), sudah ada?, daftar usulan ada? | tidak |
| `simpanRealisasiBpjs(token, bulan, namaBerkas, nomorWadah, daftar, ganti)` | cocokkan ULANG; sudah ada tanpa `ganti` -> `perluKonfirmasi`; ganti = hapus + tulis SATU transaksi; 23505 -> pesan "baru saja disimpan admin lain" | ya |
| `daftarRealisasiBpjs(token)` | ringkasan 12 bulan (satu kueri) | tidak |
| `ambilRealisasiBpjs(token, bulan, halaman)` | baris tersimpan per halaman (5.000/halaman untuk Excel; layar Lihat memotong 500) | tidak |
| `hapusRealisasiBpjs(token, bulan)` | hapus (cascade); log tanpa NIK | ya |
| `rekapRealisasiBpjs(token, bulan, layananRinci?)` | per layanan usulan vs ditagih + potongan vs invoice; dengan `layananRinci`: daftar dua arah layanan itu (`'*'` = semua, untuk Excel) | tidak |
- Kueri: usulan = baris daftar BPJS bulan itu (±11 ribu: nik, layanan, kecamatan, kelurahan, umur, data_detail_id, jumlah_potongan);
  data 2027 = `data_detail` tahun 2027 yang NIK-nya ada di invoice tetapi tidak di usulan (biasanya puluhan-ratusan; `nik in (jsonb)`);
  data 2026 = hanya NIK yang masih tidak ada di 2027. Simpan = `jsonb_to_recordset` satu pernyataan (pola Realisasi DJPM).
- **Batas CPU (pelajaran HTTP 546)**: kiriman ±0,9 MB, JSON.parse ±10-20 ms, pencocokan Map. Tolok ukur Tahap B2 (PGlite: 11,4 ribu usulan,
  13 ribu data 2027, 12 ribu data 2026, invoice 11 ribu baris); sasaran pratinjau & simpan < 1 dtk dan CPU fungsi jauh di bawah batas.
  Sesudah tayang: periksa `execution_time_ms` di log fungsi pada import nyata pertama.
- Galat: pesan ramah; log tanpa NIK/nama (pola `realisasi.ts`).
- Daftar di `index.ts`; aksi baca (`pratinjau`, `daftar`, `ambil`, `rekap`) masuk `AKSI_BACA_AMAN_DIRETRY` di api-bridge; aksi tulis tidak.

### 6.4 Layar
- `index.html`: **tidak diubah** (batas uji 3.561 baris; sekarang 3.560).
- `public/js/app-realisasi.js`: ganti isi "menyusul" dengan pemuat malas sub-tab BPJS (pola `bukaDjpm`): muat SheetJS ->
  `realisasi-bpjs-baca-berkas.js` -> `app-realisasi-bpjs.js`; kosongkan saat keluar/ganti akun; segarkan saat panel dibuka di sub-tab BPJS.
- `public/js/realisasi-bpjs-baca-berkas.js` (BARU, UMD murni): menerima larik baris (hasil SheetJS) + nama berkas -> hasil 3.1 atau
  Error berpesan Indonesia. Bisa diuji di Node.
- `public/js/app-realisasi-bpjs.js` (BARU): kartu import (pilih banyak berkas), pratinjau, tersimpan (12 bulan), Lihat (halaman), rekap +
  rincian, Hapus, Muat ulang. Isi berkas selalu lewat `textContent`; dialog di lapisan 460; bingkai isian cyan (warna sub-tab); jawaban
  basi diabaikan (nomor urut permintaan); keluar akun saat memproses -> hasil dibuang.
- `public/js/app-realisasi-bpjs-excel.js` (BARU, dimuat saat tombol unduh): susun Excel 4.7 dengan exceljs yang sudah ada.
- `app-transaksi.js` / `app-core.js` TIDAK diubah. Kelas Tailwind baru -> `npm run build:css` + commit `public/css/tailwind.css`.

---

## 7. Uji
- **Pembaca (Node)**: berkas KARANGAN dibuat saat uji dengan SheetJS (`bookType: 'biff8'` dan `'xlsx'`), meniru format asli: 18 kolom,
  semua sel teks, NIK rekaan (9990...), usia ≥ 65, tanda NPW; kolom bergeser urutan; judul huruf kecil; baris kosong; NIK 15/17 digit
  (gagal); NIK sel angka (aman/terlalu besar); Total ≠ JHT+JKK+JKM (gagal); baris total sama/beda; dua lembar berisi data (gagal); lembar
  tersembunyi; tanpa kolom wajib (gagal); angka "16.800,00"; nomor wadah dari nama berkas.
- **Berkas asli** (di komputer user; TIDAK masuk repo): skrip lokal membaca berkas asli -> 10.102 baris, total Rp169.713.600, 123 baris
  bercatatan usia, 1 bercatatan NPW, 0 ganda. Hanya angka yang dicatat di bagian 11.
- **Modul cocok**: DIUSULKAN / TIDAK DIUSULKAN / TIDAK ADA DI 2027 (+2026, TIDAK dibayarkan & tidak masuk realisasi); status bukan AKTIF
  (semua kode ref_status_laporan: MENINGGAL DUNIA, MENGUNDURKAN DIRI, SUDAH TIDAK AKTIF, PERGANTIAN PENGURUS, ASN/P3K, LAINNYA, HASIL MONEV TAHUN 2027, TIDAK MENYERAHKAN LAPORAN KEGIATAN SEMESTER) tidak dibayarkan baik DIUSULKAN maupun TIDAK DIUSULKAN; tafsir AKTIF sama dengan Tarik
  Data Pembayaran; urutan prioritas, NIK ganda di invoice & di data, data rusak
  dilewati, nama berbeda, usia ≥ 65 tidak ditandai, rupiah = Total Iuran, rekap dua arah, potongan vs invoice.
- **PGlite + migrasi asli**: pratinjau tidak menulis; simpan; ganti wajib konfirmasi; hapus; tolak bukan Admin Utama; masukan rusak
  ditolak server walau browser dilewati; batasan database (total, tak ada kosong, dikenali lengkap, 2026, total_dibayar ≤ total_iuran); simpan bersamaan (23505);
  pencocokan ulang di server mengabaikan data penerima kiriman browser; tanpa daftar usulan.
- **Migrasi**: struktur, batasan, unique, cascade, RLS, hak anon/authenticated, idempoten, pembatalan, urutan sesudah realisasi_djpm.
- **Layar Chrome** (server tiruan memakai aturan pencocokan ASLI): sub-tab BPJS memuat malas; SheetJS tidak dimuat untuk peran lain;
  import 1 dan 2 berkas -> pratinjau -> simpan; gagal baca menampilkan nomor baris; Ganti; Lihat (halaman, saringan, cari); rekap +
  rincian; Unduh Excel dibaca ulang dengan exceljs (lembar & kolom D = LAYANAN, lembar Tidak Dibayarkan, JUMLAH TOTAL = total dibayar); Hapus; 375 px; keluar akun saat memproses; tab
  Realisasi DJPM dan Pembayaran tetap lulus.
- **Excel**: membaca balik semua lembar; NIK teks; teks mirip rumus tetap teks; JUMLAH TOTAL lembar BPJS TK Bayar = total dibayar; Tidak Dibayarkan + dibayar = total invoice.
- **Mutasi** pada aturan penting (Total = JHT+JKK+JKM, prioritas pencocokan, TIDAK ADA DI 2027 tidak dibayarkan, status bukan AKTIF
  tidak dibayarkan, NIK 16 digit, ganti wajib
  konfirmasi, kolom D layanan); suite penuh; `check-css`; sidik SHA-256 SheetJS.
- **Tolok ukur**: baca berkas asli di browser (sasaran < 2 dtk), pratinjau & simpan 11 ribu baris di PGlite.

---

## 8. Tahapan (setiap tahap: kerjakan, uji, tinjau, lalu minta izin)
| Tahap | Isi |
|---|---|
| **B0** | Perbaikan label JKM/JKK (P1 = perbaiki), perubahan kecil TERPISAH, bisa tayang lebih dulu (bagian 12) |
| **B1** | Migrasi `realisasi_bpjs` + uji migrasi (lokal) |
| **B2** | SheetJS (pilih build, sidik SHA-256, lisensi) + pembaca berkas + `realisasiBpjsCocok` + server + uji + uji berkas asli + tolok ukur |
| **B3** | Layar: sub-tab Realisasi BPJS TK (import, pratinjau, tersimpan, Lihat, rekap) |
| **B4** | Excel (BPJS TK Bayar + 5 lembar pendukung; selesai) |
| **B5** | Tinjauan menyeluruh B1-B4 |
| **B6** | Tayang atas izin per langkah: migrasi -> `api` -> naikkan `?v=` (skrip + CSS) + push -> Worker. **Uji nyata aman**: Pratinjau saja dengan contoh invoice 2026 terhadap daftar BPJS Januari 2027 (tidak menyimpan apa pun). Import sungguhan menunggu invoice Januari 2027 |
| (sesudahnya) | Tab **Rekap** (DJPM, BPJS TK, Retur) di menu Pembayaran: rencana terpisah |

---

## 9. Risiko dan penanganan
| Risiko | Penanganan |
|---|---|
| Format berkas BPJS berubah (kolom bergeser/bertambah, `.xlsx`) | Kolom dari judul; `.xlsx` juga diterima; kolom wajib hilang -> gagal dengan pesan |
| Admin salah pilih bulan / berkas tahun lalu | Peringatan kecocokan rendah (BR14); nama berkas & nomor wadah tampil; Ganti/Hapus tersedia |
| BPJS memecah invoice jadi beberapa berkas (`_000`, `_001`) | Boleh pilih beberapa berkas sekaligus; NIK ganda antar-berkas ditandai (BR8, P2) |
| Salah baca angka | Pemeriksa per baris Total = JHT+JKK+JKM (BR9) + batasan database yang sama |
| NIK sebagai angka Excel kehilangan digit | Sel angka ≥ 2^53 ditolak dengan pesan "ubah kolom NIK menjadi Teks" |
| Berkas besar / batas CPU Edge Function | Dibaca di browser; kiriman ringkas; pratinjau hanya mengembalikan baris perlu diperiksa; tolok ukur B2; cek log sesudah tayang |
| Pustaka pihak ketiga baru (SheetJS) | Versi 0.20.3 (celah lama sudah diperbaiki), di-host sendiri, sidik SHA-256 diuji, dimuat malas hanya Admin Utama, hanya membaca |
| Daftar Pembayaran BPJS dibuat ulang sesudah realisasi | Rekap membaca daftar terbaru dan menyebut waktunya |
| Data penerima berubah sesudah import | Baris menyimpan salinan saat Simpan |
| Kuota database paket gratis | ±40-45 MB/tahun; dicatat untuk pemantauan kuota |
| Data asli bocor ke repo/uji | Uji hanya data rekaan; berkas asli tetap di `Realisasi lama`; log tanpa NIK/nama |

---

## 10. Pertanyaan: yang sudah dijawab dan yang masih terbuka

### 10.1 Sudah dijawab (2026-12-25)
| No | Pertanyaan | Jawaban |
|---|---|---|
| P1 | Label JKM/JKK di Excel Pembayaran tertukar (kita JKM 10.000 / JKK 6.800; invoice JKK 10.000 / JKM 6.800) | **Perbaiki** -> Tahap B0 (bagian 12) |
| P2 | Lebih dari satu berkas per bulan? | **Tidak pernah** (dukungan banyak berkas tetap sebagai pengaman) |
| P3 | Peserta yang tidak ada di data 2027 | **Tidak dibayarkan; beri tahu** bahwa tidak ada di 2027 (BR7 diubah) |
| P4 | Kolom NAMA di "BPJS TK Bayar" | **Nama penerima** |
| P5 | Susunan kolom sheet lama | **Sama** dengan sheet lama -> perlu P5a |

| P5a | Judul kolom sheet lama | Berkas April 2026 diletakkan -> **NO, NAMA, NIK, LAYANAN, KECAMATAN, KELURAHAN** (bagian 2.4) |
| P6 | Ada di data 2027 tetapi status bukan AKTIF | **Tidak dibayarkan** |

### 10.2 Sudah dijawab kemudian
| P6a | Status dibaca kapan? | **(b) status pada awal bulan invoice**: tidak dibayarkan hanya bila statusnya sudah bukan AKTIF **sebelum tanggal 1 bulan invoice** (`tgl_status` < tanggal 1; bukan AKTIF tanpa tanggal = tidak dibayarkan). Yang berubah status DALAM bulan invoice tetap dibayar untuk bulan itu, dengan keterangan statusnya |

---

## 11. Catatan kemajuan
- 2026-12-25: contoh invoice asli diperiksa (bagian 3); SheetJS 0.20.3 dicoba di folder sementara (full: terbaca; mini: tidak bisa .xls);
  kode lama "BPJS TK Bayar" dibaca (bagian 2.2); jawaban user 1-6 dicatat; rencana ini ditulis.
- 2026-12-25: user menjawab P1-P5 dan menyetujui BR5-BR14. Diubah: BR7 (TIDAK ADA DI 2027 tidak dibayarkan + pemberitahuan; nama hasil
  "TIDAK DIKENALI" -> "TIDAK ADA DI 2027"; kolom kepala total_dibayar; lembar Excel "Tidak Dibayarkan"), BR11 (nama penerima), BR13
  (total invoice / tidak dibayarkan / dibayar / potongan / selisih). Ditambah Tahap B0 (bagian 12). Menunggu P5a dan P6.

---

## 12. Tahap B0: perbaikan label JKM/JKK (P1)

### 12.1 Masalah
| Kolom | Aplikasi kita sekarang | Seharusnya (invoice BPJS; ketentuan peserta Bukan Penerima Upah) |
|---|---|---|
| JKM | 10.000 | **6.800** (tetap) |
| JKK | 6.800 | **10.000** (1% × upah 1.000.000) |
Jumlahnya tetap 16.800. Asal: `distribusiDataLayanan()` Kode.gs, dipindah 1:1 ke `_shared/nominalLayanan.ts`.

### 12.2 Dampak (diperiksa 2026-12-25)
| Tempat | Dampak |
|---|---|
| `_shared/nominalLayanan.ts` `hitungKompensasi` | **Satu-satunya sumber** nilai jkm/jkk; diubah: jkm 6.800, jkk 10.000 (usia < 65) |
| `domains/pembayaran.ts` | Menyimpan jkm/jkk ke `pembayaran_baris` saat Tarik Data; tidak perlu diubah |
| Excel Pembayaran DJPM (lembar per layanan: kolom JKM, JKK, JLH JKK + JKM) | Nilai kolom JKM/JKK ikut benar; judul & urutan kolom tetap |
| Excel BPJS TK (usulan) | Tidak memuat JKM/JKK (7 kolom); tidak berubah |
| Jumlah kotor, potongan, jumlah diterima, Realisasi DJPM, Proses Retur, Lapor Kematian | **Tidak berubah** (memakai jumlah, bukan pembagiannya) |
| Data tersimpan: `pembayaran_baris` (daftar Januari: DJPM 13.044 + BPJS 11.392 baris) | Nilai lama tertukar; diperbaiki lewat 12.3 |

### 12.3 Data yang sudah tersimpan (daftar Pembayaran Januari)
**Tidak diperbaiki** (keputusan user 2026-12-25): daftar Pembayaran Januari DJPM (13.044) dan BPJS (11.392) adalah **data uji coba** dan
akan dihapus user. Daftar yang ditarik SESUDAH `api` baru tayang otomatis memakai nilai benar. Selama daftar uji itu belum dihapus,
Excel-nya masih menampilkan nilai lama (tertukar); tidak ada batasan/trigger/view/fungsi database yang membaca kolom jkm/jkk (diperiksa).

### 12.4 Uji
- Uji baru: `hitungKompensasi` usia < 65 -> jkm 6.800, jkk 10.000, potongan 16.800, diterima tetap per layanan; usia ≥ 65 -> 0/0.
- Data uji yang meniru nilai lama disesuaikan: `pembayaran-excel-browser.test.mjs`, `server-pembayaran-pg.test.mjs`,
  `server-realisasi.test.mjs` (hanya fixture; tidak mengubah aturan yang diuji).
- Excel Pembayaran (penyusun browser, ExcelJS tiruan): di lembar layanan, kolom berjudul JKM = 6.800, JKK = 10.000, JLH JKK + JKM = 16.800
  untuk usia < 65, 0 untuk usia ≥ 65, dan baris JUMLAH TOTAL sesuai (uji `Tahap B0` di `pembayaran-excel-browser.test.mjs`).
- Mutasi: nilai ditukar balik -> uji gagal. Suite penuh.

### 12.5 Tayang (izin per langkah)
1. Commit lokal.
2. Deploy `api` (hanya server yang berubah; tidak ada perubahan layar, jadi tanpa `?v=` dan tanpa Worker). Pembatalan: deploy ulang
   kode commit sebelumnya (619ecdb).
3. Push ke main.
Tidak ada perbaikan data (12.3).
- 2026-12-25: tinjauan B0: user menyatakan daftar Januari = data uji coba (akan dihapus) -> tidak ada perbaikan data. Diperiksa: pemakai
  nilai jkm/jkk hanya `pembayaran.ts` (simpan) dan dua penyusun Excel (meneruskan nilai tersimpan); produksi tanpa batasan/trigger/view/
  fungsi pada jkm/jkk. Ditambah uji kolom Excel (mutasi: kolom ditukar di penyusun browser dan data uji nilai lama -> tertangkap). Suite
  1275 (1271 lulus, 2 gagal lama tanggal, 2 dilewati). Nomor wadah BPJS disamarkan di rencana (tidak masuk repo).
- 2026-12-25: **Tahap B1 SELESAI LOKAL (belum commit/produksi)**: `supabase/migrations/20261225100000_realisasi_bpjs.sql` (2 tabel, 6 batasan bernama, RLS, hak dicabut, idempoten, petunjuk pembatalan) + `scripts/uji/realisasi-bpjs-migrasi-pg.test.mjs` (24 uji PGlite: struktur, kunci unik, batasan tiap kolom, TIDAK ADA DI 2027 kosong & tak dibayar, dikenali lengkap, P6/P6a, usia >= 65 tak dipersoalkan, cascade, ganti atomik, akun dihapus, FK, indeks, volume 11.400 baris < 6 MB, hak & RLS, idempoten, hanya menambah (realisasi_djpm utuh), tanpa bentrok nama & berurutan, pembatalan, SINKRON dengan plan 6.1). Mutasi: 41 kerusakan unik pada migrasi, semua tertangkap (3 yang semula lolos ternyata kelemahan uji: bulan DESEMBER tak diuji positif, iuran negatif tertutup oleh batasan total, pola mutasi salah; uji diperkuat). Plan 6.1 disesuaikan dengan migrasi final (3 penegasan). Produksi (SELECT saja): tak ada objek realisasi_bpjs*, tabel akun ada, migrasi terakhir lapor_retur_nama_rekening (20261224152530). Suite 1299 (1295 lulus, 2 gagal lama tanggal, 2 dilewati). Berikutnya (izin terpisah per langkah): commit lokal B1 -> terapkan migrasi di produksi (tabel kosong, tanpa dampak ke pengguna) -> push. Lalu B2 (SheetJS + pembaca + modul cocok + server).
- 2026-12-25 (tinjauan ulang B1, SELECT produksi): **catatan wajib untuk B2** -- `data_detail.tgl_status` bertipe **timestamptz** dan TERISI di semua 13.044 baris 2027 (untuk yang AKTIF isinya waktu dibuat/diaktifkan, bukan tanggal kejadian); Lapor Kematian mengisinya dengan tanggal kejadian pukul 00.00 **WIB** (= 17.00 UTC hari sebelumnya). Maka server B2 WAJIB: (1) menilai P6a hanya untuk status NONAKTIF (status mengandung "AKTIF" tanpa "TIDAK" = dibayar, tgl_status diabaikan); (2) mengubah tgl_status ke tanggal dengan `(tgl_status at time zone 'Asia/Jakarta')::date` sebelum dibandingkan dengan tanggal 1 bulan invoice dan sebelum disimpan ke kolom `date` baris; (3) diuji dengan kasus tepi 00.00 WIB tanggal 1 (harus dihitung tanggal 1, bukan 31 bulan sebelumnya). Kolom `realisasi_bpjs_baris.tgl_status date` sudah tepat; migrasi tidak perlu diubah. Semua 13.044 baris 2027 punya nama, layanan, status, dan NIK 16 digit (batasan "dikenali lengkap" aman untuk data nyata).

- 2026-12-25: **Tahap B2 SELESAI LOKAL (belum commit/produksi)**.
  - **SheetJS 0.20.3 build `full`** (930 KB) disalin ke `public/js/vendor/xlsx.full.min.js` + `xlsx.LICENSE.txt` (Apache-2.0). SHA-256 =
    `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41` (diuji; berkas tidak berubah diam-diam). Dicoba lagi pada berkas asli:
    `mini` GAGAL membaca .xls (`parse_xlscfb is not defined`), `core` GAGAL (galat di dalam pembacaan), `full` BERHASIL (10.103 baris x 18 kolom).
    Maka build **`full`** dipakai (keputusan 3.2 final). Dibaca dengan opsi aman (tanpa rumus/HTML/gaya/tanggal), diuji dengan pemalsu. `sheetRows` sengaja TIDAK dipakai (lihat tinjauan B2).
  - **Pembaca** `public/js/realisasi-bpjs-baca-berkas.js` (UMD murni): kolom dari judul, BR9 (nomor baris tanpa isi NIK/nama, maks. 10 contoh), NIK 16 digit /
    angka besar -> "ubah ke Teks", Total = JHT+JKK+JKM, baris total berjaga-jaga, lembar tersembunyi dilewati, dua lembar berisi data ditolak, batas 25.000 baris
    dan 15 MB, nomor wadah dari nama berkas, `gabungkan` beberapa berkas. **Berkas asli** (lokal, hanya angka): 10.102 baris, total Rp169.713.600, 123 baris usia >= 65,
    1 baris NPW, 0 NIK ganda, **772 ms** di Node.
  - **Modul murni** `_shared/realisasiBpjsCocok.ts`: periksa masukan, pencocokan (DIUSULKAN -> TIDAK DIUSULKAN -> TIDAK ADA DI 2027), P6/P6a (status dinilai pada awal
    bulan invoice, tanggal WIB), ringkasan, rekap per layanan. Keputusan kecil yang diambil: nama pada baris DIUSULKAN = nama di daftar usulan (yang dikirim ke BPJS),
    TIDAK DIUSULKAN = nama di data 2027; umur dari data 2027 sekarang (cadangan: usulan); NIK ganda di data: yang id-nya = data_detail_id usulan, lalu AKTIF, lalu id terkecil;
    data tidak lengkap turun ke urutan berikutnya (tidak menggagalkan impor).
  - **Server** `domains/realisasiBpjs.ts` (6 aksi, semua `wajibUtama`): pratinjau, simpan (pencocokan DIULANG; ganti = hapus+tulis SATU transaksi; total_dibayar dihitung server),
    daftar, ambil (5.000/halaman), hapus, rekap. Terdaftar di `index.ts`; 4 aksi baca di `AKSI_BACA_AMAN_DIRETRY` (`api-bridge.js`); Verifikator ditolak (daftar-putih, default tolak).
    `tgl_status` dikonversi `at time zone 'Asia/Jakarta'` di SQL (diuji: 00.00 WIB tanggal 1 = dibayar; 23.59 WIB 31 Desember = tidak).
  - **TEMUAN KINERJA**: kueri daftar ("diusulkan tidak ditagih", anti-join lewat NIK) memakan **34 detik** pada 11.400 x 11.400 baris selama statistik tabel belum ada (Postgres memilih
    nested loop; **30 ms** sesudah ANALYZE). Diperbaiki dengan **migrasi lanjutan** `20261225110000_realisasi_bpjs_indeks_nik.sql` (indeks `(realisasi_id, nik)`, hanya menambah):
    kini 62 ms tanpa statistik. Migrasi ini WAJIB diterapkan di produksi SEBELUM api baru (Tahap B6).
  - **Uji**: pembaca 19 (1 berkas asli opsional via `BERKAS_BPJS_ASLI`), pencocokan 21 (+ tolok ukur CPU murni 11.400 baris: 230 ms), server PGlite 18 (pratinjau, zona waktu, simpan, ganti/konfirmasi,
    simpan bersamaan, keamanan, peran, masukan rusak, tanpa usulan, daftar, ambil/paging, hapus, rekap, salinan beku, nomor wadah, tolok ukur 11.400 baris: pratinjau 0,7 dtk, simpan 1,3 dtk, rekap 0,6 dtk, tabel 3,4 MB),
    indeks 5. **Mutasi: 51 kerusakan aturan semuanya tertangkap** (3 yang semula lolos = kelemahan uji: preferensi AKTIF pada NIK ganda, opsi aman SheetJS, pembersihan nomor wadah; uji diperkuat).
    Periksa tipe TypeScript (tsc strict) pada 2 berkas baru: bersih (hanya galat lingkungan Deno yang sama dengan modul DJPM).
  - Berikutnya: B3 layar, B4 Excel, B5 tinjauan, B6 tayang (migrasi indeks -> api -> `?v=` + CSS + push -> Worker; izin per langkah).

- 2026-12-25: **Tinjauan mendalam B2** (sebelum commit). Produksi (SELECT/EXPLAIN saja): NIK 2026 (12.030) dan daftar BPJS semuanya 16 digit, 0 NIK ganda di 2027, indeks NIK per partisi ada;
  kueri data 11.400 NIK = ±1 dtk waktu DATABASE lewat indeks (bukan CPU fungsi). api-bridge: batas waktu 58 dtk, tanpa batas ukuran kiriman tambahan, tanpa cache untuk aksi ini. Perbaikan:
  1. **`sheetRows` dihapus** dari pembaca: opsi itu memotong baris DIAM-DIAM (berkas dengan banyak baris kosong di sela data bisa kehilangan baris akhir) -> melanggar BR9. Pengaman ukuran
     tetap: 15 MB + 25.000 baris data. Diuji (600 baris kosong di sela data, semua baris terbaca).
  2. **Cadangan lewat `data_detail_id`** (plan 4.3 "lewat data_detail_id/NIK" yang semula hanya NIK): NIK invoice ada di daftar usulan tetapi NIK penerima di data 2027 sudah dikoreksi -> dikenali
     lewat id usulan (DIUSULKAN, status & tanggal WIB dari data itu, keterangan "NIK di data 2027 sudah berbeda"); NIK langsung tetap didahulukan. Bila orang yang sama JUGA ditagih dengan NIK
     barunya -> keduanya dihitung (itu yang ditagih) + peringatan "periksa tagihan ganda".
  3. **Baris hitungan** di bawah data ("Jumlah peserta: n") diterima; baris total yang angkanya bukan total maupun jumlah peserta tetap gagal.
  4. Respons pratinjau/konfirmasi tidak lagi memuat id internal kepala.
  Uji Realisasi BPJS menjadi 94 (1 dilewati = berkas asli opsional); **mutasi: 61 dijalankan (3 pola usang diganti), 59 tertangkap, 2 lolos = mutan SETARA** (saringan NIK 2026 untuk baris yang dikenali lewat id; saringan tahun pada pencarian id --
  id data_detail unik lintas tahun) yang tidak mengubah perilaku. tsc strict bersih. Suite 1.369 (2 gagal lama tanggal). Berkas asli tetap 10.102 baris / Rp169.713.600 (786 ms).

- **B3 (layar) selesai LOKAL, belum commit** (2026-12-25): `public/js/app-realisasi-bpjs.js` (baru), `app-realisasi.js` (pemuat `bukaBpjs`: SheetJS -> pembaca -> layar,
  hanya saat sub-tab dibuka; Admin Utama saja), `public/css/tailwind.css` dibangun ulang (kelas cyan), uji layar `scripts/uji/layar/realisasi-bpjs.mjs` (Chrome,
  server tiruan memakai aturan pencocokan ASLI, berkas .xls/.xlsx sungguhan dari SheetJS; 60+ pemeriksaan lulus; mutasi: 11 dari 13 tertangkap, 2 setara).
  Belum dikerjakan (sengaja): tombol Unduh Excel (B4) dan kenaikan `?v=` skrip/CSS (B6; `npm run check-css` akan menegur bila lupa). `index.html` tidak berubah.
  Catatan: Lihat mengambil semua halaman server (5.000 baris) berurutan lalu menyaring/mencari di browser; tampilan 500 baris per halaman.
- **Tinjauan mendalam B3** (2026-12-25, lokal): (1) Lihat semula memakai nomor permintaan yang sama dengan Proses -> membuka Lihat MEMBUANG pratinjau
  yang sedang tampil; kini Lihat punya nomor sendiri (`urutanLihat`), pratinjau tetap; Simpan/Hapus hanya mengosongkan Lihat bila bulannya sama.
  (2) Lihat menolak isi campuran bila bulan itu diganti admin lain di sela halaman server (cek `dibuatAt` tiap halaman). (3) Pemindai Tailwind ikut
  membaca `vendor/xlsx.full.min.js` (masuk di B2) sehingga kata acak SheetJS jadi aturan CSS sampah -> dikecualikan di `tailwind.input.css`; CSS kini
  hanya bertambah 6 aturan cyan. (4) Subjudul halaman Realisasi kini menyebut invoice BPJS TK. (5) Uji layar DJPM lama disesuaikan (sub-tab BPJS tidak
  lagi "menyusul"). Uji layar BPJS + DJPM lulus; mutasi layar 14/16 tertangkap (2 setara); suite unit 1369 (2 gagal lama yang bergantung tanggal).
- **B4 (Excel) selesai LOKAL, belum commit** (2026-12-25): `public/js/app-realisasi-bpjs-excel.js` (baru; dimuat saat Unduh Excel pertama) menyusun
  "Realisasi BPJS TK <BULAN> 2027.xlsx" di browser: BPJS TK Bayar (6 kolom lama, baris 1 judul kolom, hanya DIBAYAR, urutan invoice, tanpa total),
  Tidak Dibayarkan (alasan + jumlah), Rekap per Layanan (+ tidak dibayarkan, total invoice, ringkas BR13), Ditagih Tidak Diusulkan, Diusulkan Tidak
  Ditagih, Catatan BPJS (IURAN JKK lalu JKM). Tombol Unduh Excel di daftar tersimpan: ambil semua halaman + rekap '*', menolak bila rekap dan baris
  berasal dari isi bulan berbeda (jumlah orang/rupiah tidak sama). Uji unit `realisasi-bpjs-excel.test.mjs` (10; 11.000 baris ±0,7 dtk, 0,35 MB),
  uji layar diperluas; mutasi 20/20 tertangkap. CSS tidak berubah.
- **Tinjauan mendalam B4** (2026-12-25, lokal): (1) P6a "tetap dibayar, dengan keterangan statusnya" belum tampak di Excel -> lembar Catatan BPJS kini
  mencatat peserta yang statusnya berubah dalam/sesudah awal bulan invoice (masih dibayar bulan ini; bulan berikutnya tidak); (2) baris TIDAK
  DIBAYARKAN/TOTAL INVOICE di Rekap per Layanan diberi judul kecil PESERTA INVOICE | ORANG | RUPIAH (angkanya semula tampak di bawah judul kolom
  DIBAYAR); (3) catatan panjang di sel gabungan diberi tinggi baris (Excel tidak menyesuaikan sendiri). Diketahui, tidak diubah: alasan "ada di data
  2026" tanpa layanan 2026 (tidak disimpan sejak B2). Uji unit 12, uji layar lulus, mutasi 25/25, suite 1381 (2 gagal lama bergantung tanggal).

## 13. Tahap B5: tinjauan menyeluruh B1-B4 (2026-12-25) dan daftar langkah B6

### 13.1 Hasil tinjauan (semua dibandingkan dengan bagian 3-6 dan BR1-BR14, P1-P6a)
| Bagian | Hasil |
|---|---|
| Migrasi (B1 + indeks B2) | Sesuai 6.1: 2 tabel, 4+13 batasan, RLS aktif tanpa policy, hak anon/authenticated dicabut, unique (tahun, bulan), indeks (realisasi_id, nik). Hanya MENAMBAH objek. Migrasi inti SUDAH di produksi; migrasi indeks BELUM |
| Pembaca (3.1) | Sesuai, kecuali satu penyimpangan SENGAJA yang dicatat: opsi sheetRows tidak dipakai (memotong baris diam-diam, melanggar BR9). Pengaman ukuran = 15 MB + 25.000 baris. Berkas asli (10.102 baris) lulus uji; tanpa isi NIK/nama di pesan galat |
| Server | 6 aksi, semuanya wajibUtama (hanya UTAMA; VERIFIKATOR ditolak gerbang daftar-putih bawaan); data kiriman browser hanya NIK+isi invoice, penerima dicocokkan ulang server; simpan = hapus+tulis satu transaksi, ganti wajib konfirmasi, unique(tahun,bulan) jadi pagar; log tanpa NIK/nama; total_dibayar dihitung server |
| Aturan bayar (P3, P6, P6a) | Sesuai: tidak ada di 2027 = tidak dibayar; bukan AKTIF sebelum tanggal 1 bulan invoice (atau tanpa tanggal) = tidak dibayar; berubah dalam/sesudah bulan itu = dibayar dengan keterangan (kini juga di Catatan BPJS); status memakai tafsir AKTIF yang sama dengan Tarik Data Pembayaran; tanggal status dibaca dalam WIB |
| Layar (4.2-4.6) | Sesuai; tambahan yang tidak ada di rencana: Lihat memuat semua halaman dan menyaring di browser; peringatan "diganti admin lain di sela" |
| Excel (4.7) | Sesuai: "BPJS TK Bayar" = 6 kolom lama, hanya yang dibayar, urutan invoice, NAMA = nama penerima. Lembar pendukung 5 (rencana: 4 + Catatan) |
| Keamanan | Isi invoice selalu textContent; teks mirip rumus tetap teks di Excel; CSP script-src self cukup (SheetJS tanpa eval/Function, dimuat dari origin sendiri); SheetJS dimuat hanya untuk Admin Utama dan hanya saat sub-tab dibuka; sidik SHA-256 diuji |
| Kinerja (paket free) | Pratinjau/simpan 11.400 baris di PGlite 0,6-3,5 dtk (batas Worker 30 dtk); daftar 52-120 ms dengan indeks; Excel 11.000 baris tersusun ±0,7 dtk di browser; tabel ±3,4 MB per bulan; kiriman ±2 MB |
| Uji | Suite 1381 (2 gagal lama bergantung tanggal); uji berkas asli 22/22; uji layar BPJS + DJPM lulus; mutasi layar 16/16 (+2 setara), Excel 25/25, server 61 (+2 setara) |
| Tidak diubah (diketahui) | Alasan "ada di data 2026" tanpa nama layanan 2026 (tidak disimpan sejak B2); 3 keterangan pratinjau (NIK ganda di data, dikenali lewat usulan, data tidak lengkap) tidak tampil di Lihat/Excel karena tidak disimpan |

### 13.2 Daftar langkah B6 (SETIAP langkah menunggu izin terpisah)
1. **Migrasi indeks** `20261225110000_realisasi_bpjs_indeks_nik.sql` di produksi (MCP apply_migration; tabel masih kosong, `create index if not exists`, tanpa risiko). WAJIB sebelum api baru (anti-join daftar 34 dtk tanpa statistik).
2. **Deploy api** (`supabase functions deploy api ... --use-api`; v167 -> v168). Hanya menambah 6 aksi; aksi lama tidak berubah. Cek log 10 menit sesudahnya.
3. **Naikkan nomor versi + push** (commit terpisah): skrip 20271238 -> 20271239 di index.html (7 tempat), app-transaksi.js baris 2294, 2 uji yang mengunci nomor (penanda-koordinat-murni, pengingat-koordinat-gmm); CSS 20271075 -> 20271076; `npm run check-css` harus OK; push ke main (fetch + merge-base dulu) membawa B2, B3, B4.
4. **Deploy Worker** (`npm run deploy`; butuh node_modules junction).
5. **Uji nyata aman** (oleh user): sub-tab Realisasi BPJS TK -> pilih bulan JANUARI -> Proses dengan invoice 2026 -> LIHAT PRATINJAU SAJA, jangan Simpan (hasil akan berupa banyak TIDAK DIUSULKAN/kecocokan rendah; itu wajar). Simpan sungguhan menunggu invoice Januari 2027. Bila ingin mencoba Simpan/Unduh: simpan lalu Hapus (tabel baru, tidak ada fitur lain yang membacanya).
6. Pembatalan: frontend = revert commit + deploy ulang Worker; api = deploy ulang v167; migrasi tabel = `drop table public.realisasi_bpjs_baris, public.realisasi_bpjs;` (selama kosong), indeks ikut terhapus.
