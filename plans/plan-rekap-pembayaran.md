# Rencana: Tab "Rekap" di menu Pembayaran (Rekapitulasi 12 bulan)

Disusun 2026-12-25, **ditinjau ulang 2026-12-25** (permintaan user: rekap mudah dibaca dan profesional).
Status: **rencana, belum ada kode.** Arti rekening Dinsos terjawab user 2026-12-25 (3.1). Menunggu jawaban K1-K8 (bagian 9).

---

## 1. Tujuan

Satu halaman rekapitulasi tahunan yang bisa langsung dibaca pimpinan dan bendahara tanpa penjelasan lisan:
- berapa yang **diusulkan**, berapa yang **sudah tersalur**, berapa **sisanya**, dan **kenapa** ada sisa;
- iuran **BPJS TK** terpisah dari kompensasi DJPM (uangnya ke pihak berbeda);
- jelas mana bulan yang **datanya sudah lengkap** dan mana yang **belum**, agar angka nol tidak disalahartikan;
- bisa diunduh sebagai **Excel siap cetak** (berkop, format Rupiah, keterangan rumus).

Hanya **Admin Utama**. Membaca data yang sudah ada; **tidak ada tabel baru, tidak ada tulis**.

---

## 2. Yang ada di aplikasi lama (kartu "Akutansi")

Kolom: NO | BULAN | PEMBAYARAN DJPM (USULAN, REALISASI) | BPJS TK | RETUR | JUMLAH PEMBAYARAN DJPM | JUMLAH SILPA DJPM + JUMLAH TOTAL.
Sumbernya baris "JUMLAH TOTAL" di sheet ekspor tiap kartu; bulan yang belum diekspor = 0.
- JUMLAH PEMBAYARAN DJPM = REALISASI + RETUR (retur yang sudah dibayar ulang).
- JUMLAH SILPA DJPM = **hanya** sisa retur (total retur - retur dibayar ulang).

### 2.1 Kelemahan tampilan lama (tidak ditiru)

| # | Kelemahan | Akibat | Di rekap baru |
|---|---|---|---|
| T1 | Bulan belum diproses tampil **0** | 0 sungguhan dan "belum diimpor" tidak bisa dibedakan; total tahunan terlihat rendah tanpa sebab | "–" + kolom **Status data** (bagian 5.3) |
| T2 | Judul kolom singkat tanpa arti ("RETUR", "SILPA") | Pembaca harus bertanya retur yang mana, sisa dari apa | Judul lengkap + baris keterangan rumus di bawah tabel |
| T3 | BPJS TK satu kolom di tengah kompensasi DJPM | Mudah ikut terjumlah dengan DJPM, padahal uangnya ke BPJS | Bagian BPJS TK terpisah |
| T4 | Hanya rupiah | Tidak terlihat berapa **orang** | Rupiah + jumlah orang (kecil, abu-abu) |
| T5 | Tidak ada persentase | Serapan harus dihitung sendiri | Kolom **% tersalur** |
| T6 | Tidak ada waktu data | Tidak tahu angka per kapan | "Posisi data: 25 Desember 2027 14.05 WIB" di judul dan Excel |
| T7 | Sisa tidak dijelaskan | Sisa besar tanpa alasan | Rincian per bulan per layanan: berapa orang retur, berapa sudah dibayar ulang, berapa sisa (bagian 5.4) |
| T8 | Ekspor ke sheet tetap C4:H16, teks | Format bergantung sheet tujuan | Excel utuh dibuat di browser, berkop, siap cetak |

---

## 3. Sumber angka di sistem baru (sudah diperiksa di kode)

| Angka | Sumber | Catatan |
|---|---|---|
| **Usulan DJPM** (Rp, orang) | `pembayaran_baris` dari `pembayaran_batch` jenis **DJPM** bulan itu: `jumlah_diterima` | daftar terbaru bulan itu; waktunya disebut |
| **Total berkas bank** (Rp) | `realisasi_djpm.total_berkas` per layanan bulan itu | = tersalur + rekening Dinsos (lihat 3.1) |
| **Tersalur lewat bank** (Rp, orang) | `realisasi_djpm_baris` bulan itu, `hasil <> 'TIDAK DITEMUKAN'` (COCOK + LAYANAN BERBEDA) | hanya transfer yang berhasil; sama persis dengan rekap Realisasi DJPM yang sudah tayang |
| **Retur menurut bank** (Rp, orang) | `realisasi_djpm_baris` `hasil = 'TIDAK DITEMUKAN'` per layanan = baris **rekening Dinsos** | orang = Rp ÷ nominal layanan (Bilal 1.600.000 ÷ 400.000 = 4 orang) |
| Retur menurut Data Retur (pembanding) | `retur_bulan_baris` bulan itu (COCOK + NAMA BERBEDA) per layanan | jumlah orang per layanan; dibandingkan dengan retur menurut bank (cek ✓/⚠) |
| **Retur dibayar ulang** (orang, Rp) | `retur_perbaikan_baris.jumlah` yang laporannya **SUDAH DIBAYARKAN** | angka beku daftar bendahara; rumus yang sama dengan ringkasan Proses Retur yang sudah tayang |
| **BPJS TK: potongan diusulkan** | `pembayaran_baris` jenis **BPJS** bulan itu: `jkm + jkk` | |
| **BPJS TK: tagihan invoice** | `realisasi_bpjs.total_iuran` | |
| **BPJS TK: dibayar** | `realisasi_bpjs.total_dibayar` | sama dengan BR13 Realisasi BPJS TK |
| **Kelengkapan** | layanan di usulan DJPM vs layanan yang punya `realisasi_djpm` bulan itu; ada/tidaknya `realisasi_bpjs`, `retur_bulan` | untuk Status data |

Bulan retur = bulan pembayaran asal (sama dengan Data Retur dan Proses Retur), bukan bulan dibayar ulang.

### 3.1 Arti baris rekening Dinsos di berkas bank (dikonfirmasi user + dicek di berkas asli 2026-12-25)

User: angka di rekening Dinsos adalah **jumlah retur layanan itu** (Rp1.600.000 di berkas Bilal Jenazah = 4 penerima retur × 400.000).
Dicek di 16 berkas Bukti Salur Oktober 2026 (hanya angka, tanpa nama):
- Bilal Jenazah: baris penerima Rp1.056.400.000 + rekening Dinsos Rp1.600.000 = **total berkas Rp1.058.000.000** (tepat).
- Nazir Masjid: penerima Rp225.600.000 + rekening Dinsos Rp2.400.000 (8 × 300.000; di kolom Total Penghasilan) = total Rp228.000.000 (tepat).
- 14 berkas lain tanpa retur: baris penerima = total berkas.

Kesimpulan:
1. Penerima yang retur **tidak tercantum** sebagai baris penerima; uangnya tercantum sekali sebagai baris rekening Dinsos. Jadi **tidak ada hitung ganda**:
   Jumlah tersalur = tersalur lewat bank + retur dibayar ulang (rumus lama benar).
2. Total berkas bank = usulan bila semua lancar, sehingga **Usulan − Jumlah tersalur = retur belum dibayar ulang = SILPA lama**.
   Bila Usulan ≠ total berkas bank, itu tanda ada yang perlu diperiksa (daftar Pembayaran dibuat ulang, berkas bank kurang), ditampilkan sebagai ⚠.
3. Baris TIDAK DITEMUKAN selain rekening Dinsos (mis. rekening penerima yang diganti setelah berkas dibuat) ikut terbaca sebagai "retur menurut bank".
   Penandanya: Rp tidak habis dibagi nominal layanan, atau lebih dari satu baris TIDAK DITEMUKAN di satu layanan, atau beda dengan Data Retur → ⚠ dengan tautan ke Realisasi DJPM bulan itu.

---

## 4. Server

Satu aksi baca baru `rekapTahunan(token, bulan?)` di `domains/rekapPembayaran.ts`, `wajibUtama`, masuk `AKSI_BACA_AMAN_DIRETRY`.
- Tanpa `bulan`: 12 baris + JUMLAH TOTAL + `posisiData` (waktu server) + waktu daftar Pembayaran per bulan + status kelengkapan.
- Dengan `bulan`: rincian **per layanan** bulan itu (usulan, tersalur, retur, dibayar ulang, sisa; orang & Rp) untuk panel rincian dan Excel.
- Semua dihitung dengan `sum ... group by bulan` (tanpa membaca baris satu per satu ke Edge Function); tidak ada NIK/nama di jawaban.
- Galat ramah, log tanpa data pribadi (pola Realisasi).

---

## 5. Layar (tab "Rekap" di bilah Pembayaran | Realisasi | Rekap)

### 5.1 Kepala
```
REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN — TAHUN 2027
Posisi data: Sabtu, 25 Desember 2027 14.05 WIB                       [Muat ulang] [Unduh Excel]
```

### 5.2 Kartu ringkasan (4 kartu, satu baris; di HP menjadi 2×2)
| Total Usulan DJPM | Total Tersalur | SILPA (retur belum dibayar ulang) | Iuran BPJS TK Dibayar |
|---|---|---|---|
| Rp 3.174.000.000 · 7.935 org | Rp 3.172.800.000 · **99,96%** | Rp 1.200.000 · 3 org | Rp 133.000.000 |

Angka kartu = JUMLAH TOTAL tahunan dari bulan yang punya data; di bawahnya teks kecil "dari 3 bulan berdata".

### 5.3 Tabel A — Kompensasi DJPM per bulan
Contoh angka (rekaan, pola Bilal Jenazah Oktober 2026):
```
          |               |      BERKAS BANK           |  RETUR       |  JUMLAH       |        |  SILPA         |
 BULAN    |  USULAN       |  Tersalur   | Retur        |  DIBAYAR     |  TERSALUR     |   %    |  (retur belum  | STATUS DATA
          |               |             | (rek. Dinsos)|  ULANG       |               |        |  dibayar ulang)|
----------+---------------+-------------+--------------+--------------+---------------+--------+----------------+---------------------
 Januari  | 1.058.000.000 | 1.056.400.000 |  1.600.000 |    1.200.000 | 1.057.600.000 | 99,96% |        400.000 | ● Lengkap ✓
          |     2.645 org |     2.641 org |      4 org |        3 org |     2.644 org |        |          1 org |
 Februari | 1.058.000.000 |      –        |      –     |      –       |      –        |   –    |       –        | ◐ Bank 12 dari 16 layanan
 Maret    |      –        |      –        |      –     |      –       |      –        |   –    |       –        | ○ Belum ada daftar
----------+---------------+---------------+------------+--------------+---------------+--------+----------------+
 JUMLAH   |      ...      |      ...      |     ...    |     ...      |      ...      |  ...%  |      ...       |
```
Hubungan yang selalu berlaku (dan diuji): Usulan = Tersalur bank + Retur bank (cek ✓) · Jumlah tersalur = Tersalur bank + Retur dibayar ulang ·
SILPA = Retur bank − Retur dibayar ulang = Usulan − Jumlah tersalur.
- **Cek ✓/⚠** di kolom status, dengan penjelasan saat diarahkan/ketuk:
  - ⚠ "Usulan ≠ total berkas bank (selisih Rp X)": daftar Pembayaran dibuat ulang setelah realisasi, atau berkas bank kurang.
  - ⚠ "Retur bank 4 orang, Data Retur 5 orang (Bilal Jenazah)": berkas Data Retur bulan itu belum lengkap atau ada salah impor.
  - ⚠ "Baris tidak dikenal bukan kelipatan nominal": ada rekening tidak dikenal selain rekening Dinsos; telusuri di Realisasi DJPM.
- Rupiah rata kanan, angka tabular (lebar digit sama), pemisah ribuan titik, tanpa "Rp" di setiap sel (cukup di judul kolom).
- Jumlah orang di baris kedua sel, kecil dan abu-abu.
- Bulan tanpa data: "–" abu-abu; bulan berjalan diberi tanda tipis.
- **Status data**: ● Lengkap (hijau) · ◐ Sebagian, menyebut apa yang kurang (kuning) · ○ Belum ada (abu-abu).
- Baris JUMLAH tebal, garis atas tebal; % di baris JUMLAH = total tersalur / total usulan **bulan yang sudah ada realisasinya** (bulan tanpa realisasi tidak menurunkan persen; disebut di keterangan).
- Klik nama bulan → panel rincian per layanan bulan itu (5.4).

### 5.4 Panel rincian bulan (dibuka dari Tabel A)
Per layanan, kolom sama dengan Tabel A (+ Data Retur sebagai pembanding), lalu kalimat penjelas:
"Januari: 4 penerima Bilal Jenazah retur (Rp1.600.000, rekening Dinsos); 3 sudah dibayar ulang (Rp1.200.000); SILPA Rp400.000 (1 orang)."
Tautan "Buka Realisasi DJPM Januari" / "Buka Proses Retur Januari" untuk menelusuri nama (tidak ditampilkan di Rekap).

### 5.5 Tabel B — Iuran BPJS Ketenagakerjaan per bulan
```
 BULAN   | Potongan diusulkan (JKM+JKK) | Tagihan invoice | Tidak dibayarkan | Dibayar ke BPJS TK | Selisih (dibayar - potongan) | STATUS
```
Selisih ≠ 0 diberi warna dan keterangan singkat (mis. peserta ≥ 65 tahun / tidak ada di 2027), sesuai Realisasi BPJS TK.

### 5.6 Keterangan (selalu tampil di bawah tabel, huruf kecil)
1. Usulan = daftar Pembayaran DJPM terakhir bulan itu (jumlah diterima, setelah potongan BPJS TK).
2. Tersalur (berkas bank) = transfer berhasil yang dicocokkan ke penerima.
3. Retur (rek. Dinsos) = transfer gagal yang dikembalikan bank ke rekening Dinsos; orang = rupiah ÷ nominal layanan.
4. Retur dibayar ulang = retur yang ditandai SUDAH DIBAYARKAN di Proses Retur, dicatat di bulan pembayaran asalnya.
5. Jumlah tersalur = tersalur bank + retur dibayar ulang.  6. SILPA = retur yang belum dibayar ulang.  7. "–" = data bulan itu belum diimpor.

---

## 6. Excel "Rekap Pembayaran DJPM 2027.xlsx" (disusun di browser dengan exceljs, dimuat malas)

| Lembar | Isi |
|---|---|
| **Rekap Tahunan** | Kop 3 baris (judul, tahun, posisi data) · Tabel A dengan judul kolom bergabung · baris JUMLAH · Tabel B · keterangan rumus · (opsional K3) blok tanda tangan |
| **Per Layanan** | 12 bulan × layanan: usulan, tersalur bank, retur, retur dibayar ulang, SILPA (orang & Rp) |
| **Sumber Data** | Per bulan: waktu daftar Pembayaran DJPM/BPJS, layanan yang sudah/ belum ada realisasi, waktu impor invoice BPJS & Data Retur, jumlah baris bank tidak dikenal |

Format: angka sungguhan (bukan teks) berformat `#.##0` / akuntansi Rupiah; persen `0,00%` (dua desimal: 99,96% tidak boleh terbulatkan menjadi 100,0%); kolom bulan dibekukan; garis tipis; JUMLAH tebal;
halaman **A4 landscape, muat 1 halaman lebar**, judul kolom berulang tiap halaman, nomor halaman di kaki. Bulan tanpa data dikosongkan (bukan 0).

---

## 7. Tahap

| Tahap | Isi |
|---|---|
| **R1** | Server `rekapTahunan` + uji PGlite data rekaan (cocok dengan rekap Realisasi DJPM, Proses Retur, Realisasi BPJS TK yang sudah ada) + mutasi |
| **R2** | Layar tab Rekap (kepala, kartu, Tabel A/B, status data, panel rincian, keterangan) + uji layar Chrome |
| **R3** | Excel 3 lembar + uji baca balik |
| **R4** | Tinjauan mendalam → tayang (api, push, Worker; masing-masing izin terpisah) |

Uji kunci: angka Rekap = angka layar sumbernya untuk bulan yang sama (satu sumber kebenaran); bulan tanpa data tidak dihitung 0;
satu NIK transfer ganda tidak dobel orang; retur dibayar ulang tidak dobel bila laporannya diproses ulang.

---

## 8. Risiko

| Risiko | Penanganan |
|---|---|
| Daftar Pembayaran dibuat ulang sesudah realisasi | Rekap membaca daftar terbaru dan menyebut waktunya (seperti Realisasi) |
| Realisasi bank sebagian layanan saja | Status "Sebagian n/16" dan % hanya dari layanan yang sudah ada |
| Penghitungan ganda retur | **Tidak terjadi**: penerima retur tidak tercantum sebagai baris penerima di berkas bank (3.1, dicek di berkas asli) |
| Rekening tidak dikenal lain tercampur dengan rekening Dinsos | Cek kelipatan nominal + pembanding Data Retur → ⚠ (3.1 butir 3) |
| Berkas `index.html`/`app-transaksi.js` sudah > 3.500 baris | Kode di berkas baru `app-rekap-pembayaran.js` (+ `-excel.js`), dimuat malas |

---

## 9. Pertanyaan

- ~~K1/K2 lama~~ **Terjawab 2026-12-25**: baris rekening Dinsos = jumlah retur layanan itu (user), terbukti di berkas asli (3.1).
  SILPA = retur belum dibayar ulang (sama dengan lama) dan sama dengan Usulan − Jumlah tersalur bila berkas bank lengkap.
- **K1. Sumber angka retur.** Usul: **berkas bank (rekening Dinsos)** sebagai angka utama (pasti per layanan, sama dengan uang yang kembali ke kas),
  **Data Retur** sebagai pembanding jumlah orang (⚠ bila beda). Setuju? Atau sebaliknya Data Retur sebagai angka utama?
- **K2. Bulan yang belum diimpor berkas banknya, tetapi Data Retur sudah ada.** Usul: retur tetap "–" sampai berkas bank diimpor (agar satu sumber), Data Retur tampil di rincian saja. Setuju?
- **K3. Kop & tanda tangan Excel.** Perlu blok tanda tangan (mis. "Mengetahui, Kepala Dinas Sosial" dan "Bendahara Pengeluaran") dengan nama/NIP kosong untuk diisi tangan? Atau tanpa tanda tangan?
- **K4. Nama resmi di judul.** "REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN" sudah tepat? Mohon koreksi kepanjangan DJPM / nama dinas yang dipakai di laporan resmi.
- **K5. BPJS TK** sebagai Tabel B terpisah (bukan kolom di tengah tabel DJPM). Setuju?
- **K6. Tahun:** hanya 2027. Setuju?
- **K7. Kartu ringkasan Dashboard** (Total DJPM / BPJS seperti lama): tidak sekarang, menyusul bila diminta. Setuju?
- **K8. Siapa yang melihat:** hanya Admin Utama (seperti Pembayaran/Realisasi). Setuju?

---

## 10. Tinjauan Realisasi DJPM (sudah tayang) terhadap konsep rekening Dinsos (2026-12-25)

Pertanyaan user: apakah Realisasi DJPM sudah memakai konsep yang sama? **Belum sepenuhnya.**

### 10.1 Yang sudah benar
- Baris rekening Dinsos **tidak** dihitung sebagai penerima (jatuh ke TIDAK DITEMUKAN), jadi realisasi penerima = transfer berhasil; tidak ada hitung ganda.
- Jumlah terbaca harus sama dengan total berkas (termasuk baris Dinsos); pencocokan usulan lewat NIK.
- Lembar Bukti Salur hanya berisi penerima yang berhasil (sama dengan lama).

### 10.2 Yang belum sesuai (contoh Bilal Jenazah: usulan 2.645 org, bank 2.641 penerima + rek. Dinsos Rp1.600.000)
| # | Di layar/Excel sekarang | Seharusnya |
|---|---|---|
| D1 | Pratinjau: kotak merah muda "Tidak ditemukan 1 baris · Rp1.600.000" + pesan "rekeningnya tidak ada di data 2027" (terkesan salah data) | Kotak sendiri "Retur (rekening Dinsos): 4 orang · Rp1.600.000" |
| D2 | Rekap & Excel Rekap: "TIDAK DITEMUKAN (ORANG) = 1" | 4 orang (Rp ÷ nominal layanan); satuan baris ≠ orang |
| D3 | Rekap: "Selisih −4 orang / −Rp1.600.000" tanpa penjelasan | "−4 = 4 retur ✓" (usulan = tersalur + retur) |
| D4 | Daftar "Diusulkan, belum terealisasi" 4 nama tanpa keterangan | Tiap nama diberi status retur: ada di Data Retur? sudah dilaporkan/diproses/SUDAH DIBAYARKAN ULANG? Yang bukan retur → "periksa" |
| D5 | Lembar Perlu Diperiksa memuat baris Dinsos berlatar merah "TIDAK DITEMUKAN DI DATA 2027" | Baris Dinsos dicatat sebagai retur, bukan masalah |
| D6 | Rekap tidak menyebut retur dibayar ulang / SILPA | Kolom Retur, Retur dibayar ulang, SILPA (sama dengan tab Rekap) |

### 10.3 Fakta berkas asli (Oktober 2026, hanya angka/pola, tanpa nama/nomor)
- 8 dari 16 berkas punya tepat **1 baris rekening Dinsos**; **satu nomor rekening yang sama** di semua berkas (14 digit), tidak pernah dipakai penerima.
- Nama baris **tidak tetap** (hanya 1 dari 8 memuat kata "DINSOS"/"RETUR"), tetapi selalu memuat angka "/n" = jumlah rekening retur (cocok dengan Rp ÷ nominal).
- Jadi pengenal yang andal = **nomor rekening kas Dinsos**, bukan nama.

### 10.4 Usulan perbaikan (Tahap R0, sebelum tab Rekap)
1. Setelan **rekening kas Dinsos (retur)** disimpan di database (diisi Admin Utama sekali di layar Realisasi; nomor asli tidak masuk repo).
2. Server mengenali baris berekening itu sebagai hasil baru **RETUR** (bukan TIDAK DITEMUKAN) saat pratinjau/simpan; orang = Rp ÷ nominal layanan; ⚠ bila tidak habis dibagi.
   Butuh migrasi kecil: izinkan nilai `hasil = 'RETUR'` pada `realisasi_djpm_baris`. **Produksi belum punya realisasi tersimpan** (dicek 2026-12-25: 0 baris), jadi tidak ada data lama yang perlu diubah.
3. Layar pratinjau, rekap bulan, Excel Bukti Salur / Rekap: D1-D6 di atas.
4. Daftar "diusulkan belum terealisasi" diberi status retur dari Data Retur + Proses Retur (D4).
5. Tab Rekap (bagian 3-6) memakai fungsi yang sama, jadi angkanya pasti sama dengan Realisasi DJPM.

### 10.5 Keputusan user 2026-12-25
**R0-1, R0-2, R0-3 disetujui sesuai usul** ("setuju semua usul R0"): pengenalan lewat setelan rekening kas Dinsos (diisi Admin Utama), disimpan sebagai hasil `RETUR` saat Simpan (migrasi kecil),
dan status retur per nama (D4) ikut dikerjakan di R0. K1-K8 tab Rekap belum dijawab. Urutan: **R0 (perbaiki Realisasi DJPM) dulu, baru tab Rekap.**

### 10.6 Catatan pengerjaan R0-a (2026-12-26, lokal, belum commit)
- Migrasi `20261225170000_realisasi_djpm_retur.sql`: tabel `realisasi_rekening_kas` + hasil `RETUR` (3 batasan baris diganti dengan versi lebih longgar). Produksi belum disentuh.
- `realisasiCocok.ts`: `HASIL_RETUR`, `hitungRetur`, `cocokkanRealisasi(..., rekeningKas)` (kas didahulukan atas data penerima), `ringkasanRealisasi(..., layanan)` (retur ikut total terbaca).
- `domains/realisasi.ts`: 3 aksi baru `daftar/simpan/hapusRekeningKasRealisasi` (Admin Utama; simpan menolak nomor milik penerima 2027, maks 5; nomor tidak masuk log);
  `daftar` dan `rekap` memberi `retur {baris, orang, rupiah, bulat}`, `sisaTanpaPenjelasan`, dan D4 `retur {dataRetur, laporan}` pada daftar "diusulkan, belum terealisasi".
  Penerima realisasi dihitung hanya COCOK + LAYANAN BERBEDA (RETUR tidak ikut).
- Uji: `server-realisasi.test.mjs` (+13 uji R0), `realisasi-djpm-retur-migrasi-pg.test.mjs` (9 uji baru); mutasi 30 -> 28 tertangkap, 2 setara (nilai kas dari database selalu sudah bersih; layanan berbaris RETUR pasti sudah punya berkas diimpor).
- Tinjauan mendalam (2026-12-26) menambah dua pengaman: (1) simpan rekening kas juga menolak nomor yang ada di daftar Pembayaran tahun aktif
  (penerima yang sudah diarsip/diganti rekeningnya masih dikenali dari sana, R11); (2) bila nomor kas ternyata juga tercatat sebagai rekening penerima
  atau di daftar Pembayaran (data berubah sesudah kas disetel), baris tetap RETUR tetapi keterangannya memuat "PERIKSA". Mutasi tambahan 3/3 tertangkap.
- URUTAN RILIS: layar/Excel yang tayang sekarang menghitung baris selain TIDAK DITEMUKAN sebagai penerima (baris RETUR akan masuk lembar Bukti Salur
  tanpa nama, dan total di layar tidak menghitungnya). Baris RETUR HANYA muncul setelah rekening kas disetel, dan rekening kas hanya bisa disetel
  lewat layar R0-b. Jadi: migrasi + api R0-a aman tayang lebih dulu selama tabel realisasi_rekening_kas kosong; JANGAN menyetel rekening kas
  (lewat SQL atau cara lain) sebelum R0-b/R0-c tayang.

### 10.7 R0-b (layar Realisasi DJPM) - selesai lokal 2026-12-26
- `app-realisasi-djpm.js`: baris RETUR berlatar sky (bukan merah), kotak "Retur (rek. Dinsos) N orang · Rp", total terbaca ikut retur, peringatan retur (+ "BUKAN kelipatan nominal" dan PERIKSA bila kas = rekening penerima), petunjuk "isi Rekening Kas Dinsos" bila ada TIDAK DITEMUKAN dan kas kosong.
- Daftar tersimpan: kolom Retur. Rekap: kolom Retur + Pemeriksaan (✓ sesuai / ✓ selisih = retur / ⚠ belum terjelaskan, "-" bila belum diimport atau daftar Pembayaran belum ada). Rincian: kolom Status Retur (D4).
- Kartu baru "Rekening Kas Dinsos": daftar, tambah (10-20 digit), hapus (dengan konfirmasi), maksimal 5; mengubah kas membuang pratinjau yang sedang tampil.
- Server: `keteranganRetur` + `ambilRealisasiDjpm` mengembalikan `retur` dan keterangan baris RETUR.
- Uji: layar 95+ cek lulus; mutasi layar 19 mutan (5 lolos awal -> 4 ditutup dengan uji baru; 1 setara karena penjaga `generasi`); server 38/38; suite penuh hanya 2 gagal lama (bergantung tanggal) + 1 uji waktu sandi yang lulus bila dijalankan sendiri.
- Tinjauan mendalam 2026-12-26 (perbaikan):
  - Pemeriksaan rekap: jumlah bisa pas padahal orangnya berbeda (1 diusulkan tidak cair + 1 cair tanpa usulan). Kini ✓ hanya bila orangnya juga cocok; selain itu "◐ jumlah sesuai, tetapi orangnya berbeda: lihat Rincian" (atau "retur bukan kelipatan nominal").
  - Status Retur (D4): penerima yang dibayar di berkas layanan lain kini "Bukan retur: dibayar di berkas layanan lain", bukan "periksa".
  - Rekening kas: satu ubahan pada satu waktu (jawaban server tidak bisa tertukar urutannya); "Muat ulang" ikut memuat ulang daftar kas.
  - Server `ambilRealisasiDjpm`: keterangan RETUR dipasang di objek baris (tipe TS benar). Lihat tersimpan tidak menampilkan tanda PERIKSA (hanya diketahui saat dicocokkan).
- Berikutnya: R0-c (Excel Bukti Salur + Rekap harus mengenal RETUR). JANGAN rilis R0-b tanpa R0-c, dan kas jangan disetel sebelum frontend tayang.

### 10.8 R0-c (Excel Realisasi DJPM) - selesai lokal 2026-12-26
- Bukti Salur: baris RETUR bukan penerima (tidak di daftar/JUMLAH TOTAL), catatan "Retur ke rekening kas Dinsos ... N orang, Rp"; Perlu Diperiksa hanya memuat RETUR yang bukan kelipatan nominal; Pembanding Usulan + baris Retur dan Sisa selisih belum terjelaskan, catatan status retur per orang.
- Rekap Excel: kolom RETUR REK. DINSOS (orang, Rp), PEMERIKSAAN (aturan sama dengan layar lewat `djpmRealisasiDjpm.cekRekap`), TOTAL ikut retur; Daftar Selisih: catatan status retur.
- Uji: layar 108 cek lulus, unit Excel 20/20, mutasi Excel 10 mutan semua tertangkap (2 awalnya lolos -> uji ditambah). Suite penuh: hanya 3 gagal lama + 1 uji waktu sandi (lulus bila sendiri); uji Excel lama diperbarui untuk kolom baru.
- Tinjauan mendalam 2026-12-26 (perbaikan):
  - Bukti Salur: baris "Rincian total: penerima + retur ke kas Dinsos + tidak ditemukan = total terbaca (sama/TIDAK sama dengan total berkas bank)", agar pembaca melihat mengapa JUMLAH TOTAL penerima lebih kecil dari total bank. Catatan retur menyebut bila jumlahnya bukan kelipatan nominal.
  - Perlu Diperiksa: retur tak bulat tidak lagi diulang sebagai "NOMINAL BEDA DARI TARIF"; berlatar merah muda.
  - Pembanding Usulan: baris "Pemeriksaan: ..." (aturan sama dengan layar).
  - Cetak A4: teks Pemeriksaan/Catatan di kolom paling kanan kini dibungkus (sebelumnya bisa terpotong di luar area cetak); lebar kolom Rekap dirampingkan.
  - Data karangan uji Excel lama tidak konsisten (total berkas 1.250.000 vs baris 1.300.000), tersingkap oleh baris rincian total; diperbaiki.
  - Mutasi: 10 mutan tinjauan + 10 mutan R0-c diulang, semua tertangkap.
- Berikutnya: R0-d tinjauan mendalam + rilis (migrasi 20261225170000, api v169, push + naikkan ?v=, Worker; masing-masing izin sendiri). Kas Dinsos baru diisi user SETELAH frontend tayang.

### 10.9 R0-d: pemeriksaan akhir + urutan rilis (2026-12-26)
Dicek hanya-baca di produksi: realisasi_djpm 0 baris, realisasi_djpm_baris 0 baris, tabel realisasi_rekening_kas BELUM ada, 3 batasan lama ada (hasil_check, tak_ditemukan_kosong, dikenali_lengkap), akun.id = uuid, kolom yang dipakai D4 (retur_bulan_baris.nik, lapor_retur.status, pembayaran_baris.nomor_rekening/tahun) ada, api = v168. origin/main = 743a72d (leluhur HEAD; hanya 4 commit lokal di atasnya).
Urutan rilis (tiap langkah minta izin sendiri):
1. Migrasi 20261225170000 (hanya MELONGGARKAN batasan + tabel baru; api v168 tetap jalan).
2. Deploy api -> v169 (aksi kas baru + retur di daftar/rekap/ambil; frontend lama mengabaikan bidang baru; tanpa rekening kas tidak ada baris RETUR).
3. Naikkan ?v= 20271239 -> 20271240 (index.html, app-transaksi.js, 2 uji penanda/pengingat koordinat), CSS TIDAK berubah (?v=20271076); commit + push cepat-maju ke main.
4. Deploy Worker; cek situs langsung (skrip ?v=20271240, app-realisasi-djpm/excel 200).
5. BARU SESUDAH itu user mengisi Rekening Kas Dinsos di layar Realisasi DJPM (nomor asli TIDAK boleh masuk repo/obrolan tertulis ke layanan luar), lalu import berkas bank asli.
Pembatalan: sebelum ada baris RETUR tersimpan, migrasi bisa dibalik (lihat kepala berkasnya); api/frontend bisa dikembalikan ke commit 743a72d.
