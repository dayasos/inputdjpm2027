# Rencana: Tab "Rekap" di menu Pembayaran (Rekapitulasi 12 bulan)

Disusun 2026-12-25, **ditinjau ulang 2026-12-25** (permintaan user: rekap mudah dibaca dan profesional).
Status: **K1-K8 TERJAWAB 2026-12-26; R0 (perbaikan Realisasi DJPM) sudah TAYANG. Rencana final = BAGIAN 11 (paling bawah).**
Bagian 1-9 adalah latar dan rancangan awal; bila ada beda, **bagian 11 yang berlaku** (sumber angka retur kini jelas = hasil RETUR, tersalur = COCOK + LAYANAN BERBEDA).
Belum ada kode untuk tab Rekap.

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

---

## 11. RENCANA FINAL (disetujui 2026-12-26)

### 11.1 Keputusan pengguna
| | Keputusan |
|---|---|
| K1 | Retur menurut **berkas bank** = angka utama; **Data Retur** = pembanding jumlah orang (⚠ bila beda) - **setuju** |
| K2 | Bulan yang berkas banknya belum diimpor: retur "–" (Data Retur hanya di rincian) - **setuju** |
| K3 | **Tanpa blok tanda tangan** di Excel (diputuskan user) |
| K4 | Judul "REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN" - **setuju** |
| K5 | BPJS TK sebagai Tabel B terpisah - **setuju** |
| K6 | Hanya tahun 2027 - **setuju** |
| K7 | Kartu Dashboard ditunda - **setuju** |
| K8 | Hanya Admin Utama - **setuju** |

### 11.2 Dasar yang sudah berdiri (hasil R0, tayang 2026-12-26)
- Baris rekening kas Dinsos tersimpan sebagai hasil **RETUR** di `realisasi_djpm_baris` (dikenali dari nomor di tabel `realisasi_rekening_kas`). Orang retur = rupiah / nominal layanan (`hitungRetur`).
- Jadi untuk Rekap: **Tersalur** = hasil COCOK + LAYANAN BERBEDA; **Retur** = hasil RETUR; baris **TIDAK DITEMUKAN** = "rekening tidak dikenal" (anomali, bukan retur).
- Tanpa perubahan basis data: Rekap hanya MEMBACA (tidak ada migrasi, tidak ada tabel baru, tidak ada tulis).
- Syarat data: Rekap baru bermakna bila Admin Utama sudah mengisi Rekening Kas Dinsos. Bila kas belum disetel dan ada baris TIDAK DITEMUKAN, Rekap menampilkan petunjuk yang sama dengan layar Realisasi.

### 11.3 Prinsip rancangan (agar cerdas dan profesional)
1. **Satu sumber kebenaran.** Angka Rekap harus sama persis dengan layar sumbernya untuk bulan yang sama (Realisasi DJPM, Proses Retur, Realisasi BPJS TK). Dijamin uji silang otomatis (11.8), bukan kebetulan.
2. **Jujur soal data kosong.** "–" berbeda dari 0. Setiap bulan punya **Status data** (● Lengkap / ◐ Sebagian + apa yang kurang / ○ Belum ada).
3. **Persen yang adil.** % tersalur dihitung terhadap usulan **layanan yang berkasnya sudah diimpor** saja (basis disebut di keterangan). Bulan dengan 12 dari 16 layanan tidak tampak "rendah" hanya karena 4 layanan belum diimpor. Tampil dengan penanda "sementara" bila bulannya Sebagian. Pembulatan: nilai di bawah 100% **dipotong** (99,996% tampil 99,99%, bukan 100,00%).
4. **Rekap yang memeriksa dirinya sendiri.** Bagian "Perlu perhatian" di atas tabel mengumpulkan semua tanda ⚠ lintas bulan (11.5) lengkap dengan alasan dan tautan ke tempat memperbaikinya. Angka yang tidak wajar tidak dibiarkan diam.
5. **Tidak ada data pribadi** di Rekap (hanya agregat; nama/NIK tetap hanya di layar sumber).
6. **Ringan bagi server.** Semua penjumlahan di SQL (tidak membaca baris satu per satu ke Edge Function), satu permintaan per tampilan; pelajaran HTTP 546 (batas CPU) dijaga dengan uji tolok ukur data besar.

### 11.4 Definisi angka (per bulan; orang dan rupiah)
| Kolom | Definisi |
|---|---|
| Usulan | Jumlah `jumlah_diterima` daftar Pembayaran DJPM bulan itu (`pembayaran_baris`; satu batch per bulan per jenis, dibuat ulang = ditimpa, waktunya disebut). Per layanan menurut `pembayaran_baris.layanan` |
| Tersalur (bank) | Baris COCOK + LAYANAN BERBEDA, dikelompokkan menurut **layanan berkas**; orang = NIK berbeda per layanan (NIK ganda dijumlahkan rupiahnya, dihitung 1 orang) - sama persis dengan rekap Realisasi DJPM |
| Retur (rek. Dinsos) | Baris RETUR; orang = rupiah / nominal layanan (per layanan, lalu dijumlahkan) |
| Retur dibayar ulang | `retur_perbaikan_baris.jumlah` untuk laporan **SUDAH DIBAYARKAN**, dicatat di **bulan pembayaran asal** (sama dengan ringkasan Proses Retur) |
| Jumlah tersalur | Tersalur (bank) + Retur dibayar ulang |
| SILPA | Retur (bank) - Retur dibayar ulang (= Usulan - Jumlah tersalur bila berkas lengkap). **Bila negatif** (dibayar ulang melebihi retur bank, mis. kas belum disetel) ditampilkan APA ADANYA dengan ⚠, tidak dibulatkan ke 0 |
| % | Jumlah tersalur / Usulan basis (layanan yang berkasnya sudah diimpor) |
| Usulan basis | Usulan hanya untuk layanan yang berkas banknya sudah diimpor bulan itu |
| Tidak dikenal | Baris TIDAK DITEMUKAN (rupiah + jumlah baris); idealnya 0, selain itu ⚠ |
**Bulan Sebagian** (sebagian layanan belum diimpor): Tersalur, Retur, Retur dibayar ulang, Jumlah tersalur, SILPA dan % dihitung **hanya untuk layanan yang berkasnya sudah diimpor** (sejalan K2). Kolom Usulan tetap penuh, dengan baris kecil "basis 12/16 layanan: Rp X". Retur dibayar ulang untuk layanan yang belum diimpor tampil di rincian saja (tidak mengubah SILPA, agar tidak muncul SILPA negatif palsu).
**Status data DJPM:** ○ Belum ada = daftar Pembayaran belum dibuat dan belum ada berkas bank · ◐ Sebagian = daftar ada, sebagian layanan sudah punya berkas bank (menyebut n/N dan layanan yang kurang) · ● Lengkap = semua layanan di daftar punya berkas bank. Status BPJS TK terpisah di Tabel B (daftar BPJS ada? invoice diimpor?).
BPJS TK (Tabel B): Potongan diusulkan = jumlah `jumlah_potongan` daftar Pembayaran jenis BPJS (sumber yang sama dengan Realisasi BPJS TK); Tagihan = `realisasi_bpjs.total_iuran`; Dibayar = `total_dibayar`; Tidak dibayarkan = Tagihan - Dibayar; Selisih = Dibayar - Potongan.
**Aturan tanda ⚠ (per bulan):**
| Kode | Syarat | Pesan |
|---|---|---|
| A1 | Per layanan berbasis: usulan != total berkas bank (`total_berkas`, atau `total_terbaca` bila berkas tanpa baris total) | Usulan berbeda dari total berkas (selisih Rp X): daftar Pembayaran dibuat ulang atau berkas kurang |
| A2 | Tidak dikenal > 0 | N baris rekening tidak dikenal (Rp X); lihat Realisasi DJPM bulan itu. Bila Rekening Kas Dinsos baru disetel SESUDAH berkas disimpan: impor ulang berkas itu |
| A3 | **Hanya bulan Lengkap**: total orang retur bank (semua layanan) != jumlah baris Data Retur bulan itu | Retur bank N orang, Data Retur M orang. (Data Retur = satu berkas per bulan untuk semua layanan; kolom layanan hanya terisi di baris COCOK, jadi perbandingan per layanan hanya informasi di rincian, bukan tanda ⚠) |
| A4 | Retur tidak kelipatan nominal | Jumlah retur bukan kelipatan nominal layanan |
| A5 | SILPA < 0 | Retur dibayar ulang melebihi retur menurut bank |
| A6 | Layanan di usulan tanpa berkas bank (hanya bulan Sebagian) | Berkas bank belum diimpor: layanan ... |
| A7 | Selisih BPJS != 0 | Selisih dibayar dan potongan Rp X |
| A8 | NIK yang tersalur di berkas bank bulan itu JUGA dibayar ulang (SUDAH DIBAYARKAN) lewat Proses Retur bulan yang sama | Kemungkinan dibayar dua kali: N orang (Rp X) tersalur di berkas bank dan juga dibayar ulang. Jumlah tersalur bisa terhitung ganda; periksa Proses Retur |
| A9 | Ada berkas bank tetapi daftar Pembayaran bulan itu belum dibuat | Usulan tidak diketahui; % dan SILPA "–" sampai daftar dibuat |
(Usulan - Jumlah tersalur - SILPA = Usulan - Tersalur - Retur = selisih A1 + Tidak dikenal; jadi pemeriksaan "rumus tertutup" sudah tercakup A1 dan A2, tidak perlu kode tersendiri.)

### 11.5 Layar (tab "Rekap", sesudah Pembayaran | Realisasi)
```
REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN - TAHUN 2027
Posisi data: 26 Desember 2027 14.05 WIB                                  [Muat ulang] [Unduh Excel]
┌ Perlu perhatian (2) ─────────────────────────────────────────────────────────────────────────┐
│ ⚠ Januari: 3 baris rekening tidak dikenal (Rp 900.000) → Buka Realisasi DJPM                  │
│ ⚠ Februari: Retur bank 4 orang, Data Retur 5 orang → Buka Retur                               │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
[ Total Usulan ]  [ Total Jumlah Tersalur · % ]  [ SILPA (retur belum dibayar ulang) ]  [ Iuran BPJS TK Dibayar ]
Tabel A  Kompensasi DJPM per bulan   (kolom: Bulan | Usulan | Tersalur bank | Retur rek. Dinsos | Retur dibayar ulang | Jumlah tersalur | % | SILPA | Status data)
Tabel B  Iuran BPJS TK per bulan     (Bulan | Potongan | Tagihan | Tidak dibayarkan | Dibayar | Selisih | Status)
Keterangan rumus (huruf kecil)
```
- Kartu = jumlah **bulan yang sudah berdata** + teks kecil "dari n bulan berdata".
- Rupiah rata kanan, angka tabular, ribuan titik, tanpa "Rp" per sel; orang di baris kedua kecil abu-abu; "–" abu-abu untuk belum ada data.
- Klik nama bulan → **panel rincian per layanan** bulan itu (kolom sama + Data Retur baris COCOK per layanan + jumlah baris Data Retur tanpa layanan + Tidak dikenal) + kalimat penjelas ("Januari: 4 penerima Bilal Jenazah retur (Rp1.600.000); 3 sudah dibayar ulang; SILPA Rp400.000 (1 orang)") + petunjuk penelusuran ke layar sumber (tombol langsung ke tab/bulan itu bila navigasi antar-tab cukup sederhana; bila tidak, teks petunjuk).
- Keadaan: memuat (kerangka abu-abu), kosong ("Belum ada data 2027"), galat (pesan ramah + Coba lagi); penjaga permintaan basi (pola `urutan`/`generasi` seperti Realisasi); kosong total saat keluar/ganti akun.
- HP: tabel bergulir horizontal, kolom Bulan menempel (sticky), kartu 2x2.
- **Warna tab**: tiap tab punya warna sendiri dan bingkai isian ikut warna tab (aturan proyek). Pembayaran = sky, Realisasi = emerald; pilih warna Rekap yang BELUM dipakai tab lain (cek saat R2; kandidat violet). Hanya kelas yang sudah ada di tailwind.css, atau `npm run build:css` + commit CSS bila terpaksa (`npm run check-css` harus OK).
- Kode di berkas baru `public/js/app-rekap-pembayaran.js` (+ `app-rekap-pembayaran-excel.js`), dimuat malas, hanya untuk Admin Utama; tidak menambah isi `index.html`/`app-transaksi.js` (aturan: berkas > 3.500 baris tidak dibesarkan).

### 11.6 Excel "Rekap Pembayaran DJPM 2027.xlsx" (dibuat di browser, exceljs, dimuat malas)
| Lembar | Isi |
|---|---|
| **Rekap Tahunan** | Kop 3 baris (judul, tahun, posisi data) · Tabel A (judul kolom bertingkat) · baris JUMLAH · Tabel B · keterangan rumus. **Tanpa blok tanda tangan (K3).** |
| **Per Layanan** | 12 bulan x layanan: usulan, tersalur, retur, dibayar ulang, SILPA (orang dan Rp), tidak dikenal |
| **Pemeriksaan & Sumber Data** | Daftar "Perlu perhatian" (kode A1-A8 + pesan), waktu daftar Pembayaran/BPJS tiap bulan, layanan yang sudah/belum ada berkas bank, waktu impor invoice BPJS & Data Retur |
- Angka sungguhan (bukan teks); Rupiah `#,##0`; persen dua desimal (aturan potong 11.3 butir 3); NIK/nama tidak ada.
- **Total dan kolom turunan memakai rumus Excel** (SUM, jumlah tersalur, SILPA, %; persen memakai `TRUNC(x*10000/y)/10000` (kalikan dulu, lihat 11.14) agar aturan potong 11.3 butir 3 juga berlaku di Excel), disimpan bersama nilai hasilnya, supaya pemeriksa bisa menelusuri hitungannya dan berkas tetap benar bila dibuka di penampil tanpa kalkulasi. Hanya angka dari sistem yang masuk rumus (teks pengguna tidak pernah jadi rumus). Diuji baca balik: rumus dan nilai cocok.
- Cetak: A4 landscape, muat 1 halaman lebar, judul kolom berulang, nomor halaman di kaki, kolom Bulan dibekukan, JUMLAH tebal bergaris atas tebal, teks panjang dibungkus (pelajaran R0-c).
- Bulan tanpa data dikosongkan (bukan 0); bulan Sebagian ditandai teks "SEBAGIAN" di kolom Status.

### 11.7 Server (R1)
- Aksi baca baru `rekapTahunan(token, bulan?, tag?)` di `domains/rekapPembayaran.ts`, `wajibUtama`, ditambahkan ke `AKSI_BACA_AMAN_DIRETRY` (api-bridge) dan tabel aksi `index.ts`.
- Tanpa `bulan`: 12 baris + JUMLAH + `posisiData` + status data + daftar "perlu perhatian". Dengan `bulan`: rincian per layanan bulan itu.
- Kueri agregat (`sum ... group by bulan`/`bulan, layanan`): usulan DJPM, usulan BPJS (`jumlah_potongan`), realisasi DJPM (per hasil; orang = NIK berbeda per layanan berkas), `realisasi_djpm` (total berkas/terbaca), `realisasi_bpjs`, `retur_bulan_baris` (jumlah baris per bulan; per layanan hanya COCOK), `retur_perbaikan_baris` + `lapor_retur` SUDAH DIBAYARKAN (dibayar ulang per bulan asal dan layanan; juga untuk A8). Tidak ada NIK/nama di jawaban; log tanpa data pribadi; galat ramah.
- Tidak ada migrasi. Rilis server = deploy api saja.

### 11.8 Pengujian
- **Uji silang satu-sumber:** untuk bulan yang sama, Usulan/Tersalur/Retur Rekap = `rekapRealisasiDjpm` (termasuk NIK ganda dan LAYANAN BERBEDA); retur dibayar ulang = ringkasan Proses Retur; potongan/tagihan/dibayar BPJS = Realisasi BPJS TK.
- Bulan Sebagian: angka hanya dari layanan yang diimpor; retur dibayar ulang layanan belum diimpor tidak membuat SILPA negatif.
- Bulan tanpa data = "–" (bukan 0); status Lengkap/Sebagian/Belum benar; % berbasis layanan yang diimpor; pemotongan 99,996% -> 99,99%.
- SILPA negatif tampil dengan ⚠ (kas belum disetel + sudah dibayar ulang); kas belum disetel + ada tidak dikenal = petunjuk.
- Setiap kode ⚠ A1-A8 punya satu uji pemicu dan satu uji "tidak memicu".
- Retur tidak dihitung ganda (NIK transfer ganda, laporan diproses ulang); retur dibayar ulang tercatat di bulan asal.
- Keamanan: bukan Admin Utama ditolak; tidak ada NIK/nama/nomor rekening di jawaban.
- Tolok ukur CPU data besar (13.000 penerima, 16 layanan x 12 bulan) di bawah anggaran; uji layar Chrome (kosong, memuat, galat, penjaga basi, HP 375px); Excel dibaca balik (rumus + nilai + cetak); mutasi pada logika baru; `check-css`; suite penuh.

### 11.9 Tahap dan izin
| Tahap | Isi | Keluaran |
|---|---|---|
| **R1** | Server `rekapTahunan` + uji PGlite (data karangan) + uji silang + mutasi | commit lokal |
| **R2** | Layar tab Rekap + uji layar | commit lokal |
| **R3** | Excel 3 lembar (rumus + nilai) + uji baca balik | commit lokal |
| **R4** | Tinjauan mendalam, lalu rilis: deploy api, naikkan `?v=`, push, deploy Worker | tayang |
Tiap tahap: tinjauan mendalam sebelum commit; **setiap commit, push, deploy butuh izin eksplisit yang menyebut tindakannya**. Tanpa tulis ke produksi (hanya baca); tidak ada data uji di produksi.
Pengujian dengan data nyata baru bisa dilakukan setelah berkas bank 2027 diimpor; sampai itu uji memakai data karangan di PGlite. Berkas asli (Realisasi lama) tidak masuk repo.

### 11.10 Risiko
| Risiko | Penanganan |
|---|---|
| Rekening kas belum disetel | Petunjuk di Rekap + A2; baris tidak dikenal tidak diam-diam dianggap retur |
| Daftar Pembayaran dibuat ulang sesudah realisasi | A1 + waktu daftar disebut |
| Berkas bank sebagian | Status Sebagian + A6 + % berbasis layanan yang diimpor |
| Beda angka dengan layar lain | Uji silang otomatis; satu-satunya rumus "milik Rekap" = penjumlahan dan %, diuji |
| Beban kueri | Agregat SQL, satu permintaan, tolok ukur CPU |

### 11.11 Tinjauan mendalam rencana (2026-12-26), dicocokkan ke skema dan kode
1. Usulan: `pembayaran_batch` unik per (tahun, bulan, jenis), jadi "terbaru" diganti "satu batch per bulan per jenis".
2. Potongan BPJS: Realisasi BPJS TK memakai `jumlah_potongan`, bukan jkm+jkk; Rekap disamakan (satu sumber).
3. Data Retur satu berkas per bulan untuk semua layanan; kolom layanan hanya terisi di baris COCOK. A3 dipindah ke tingkat bulan (hanya bulan Lengkap); per layanan hanya informasi.
4. Bulan Sebagian: semua angka hasil dihitung untuk layanan yang sudah diimpor; tanpa itu retur dibayar ulang layanan yang belum diimpor membuat SILPA negatif palsu dan % terlalu tinggi.
5. A8 lama ("rumus tidak tertutup") secara aljabar sama dengan A1 + A2, jadi dibuang. Diganti pemeriksaan yang lebih berguna: penerima yang tersalur di berkas bank tetapi juga dibayar ulang lewat Proses Retur (risiko dibayar dua kali dan hitung ganda).
6. A9 baru: berkas bank ada tetapi daftar Pembayaran belum dibuat.
7. Persen di Excel memakai TRUNC agar 99,996% tidak tampil 100,00% (format sel Excel membulatkan).
Juga dipastikan: `realisasi_djpm.total_berkas` boleh kosong (dipakai `total_terbaca`); orang tersalur = NIK berbeda per layanan berkas (sama dengan rekap Realisasi); `retur_perbaikan_baris` punya kolom layanan dan jumlah, `lapor_retur` punya NIK.

### 11.12 Catatan pelaksanaan R1 (server, 2026-12-26)
- Aksi `rekapTahunan(token, bulan?, tag?)` di `domains/rekapPembayaran.ts` + rumus murni `_shared/rekapPembayaran.ts` (`susunRekap`, `persenPotong`). Khusus Admin Utama; baca saja; tanpa migrasi; tanpa data pribadi di hasil dan log.
- Sebelas agregat SQL dijalankan **berurutan** (bukan paralel) karena kueri paralel lewat pooler pernah menggantung.
- **Kode status bulan** (menyempurnakan 11.x): `BELUM` (tanpa daftar dan tanpa berkas) / `MENUNGGU_BANK` (ada daftar, belum ada berkas) / `SEBAGIAN` (ada berkas tetapi sebagian layanan belum, atau berkas tanpa daftar) / `LENGKAP` (daftar ada dan semua layanannya punya berkas).
- A3 membandingkan **semua** baris Data Retur bulan itu dengan total orang retur dari bank, hanya untuk bulan LENGKAP.
- Hasil per bulan memuat `usulan` (semua layanan) dan `usulanBasis` (hanya layanan yang berkasnya ada); persen = jumlah tersalur / `usulanBasis`; JUMLAH memakai total, bukan rata-rata persen. `rincian` per layanan hanya untuk bulan yang diminta.
- Uji: `scripts/uji/server-rekap-pembayaran.test.mjs` (data karangan; silang dengan `rekapRealisasiDjpm` dan hitungan Proses Retur; tolok ukur CPU). Mutasi: 49 mutan (43 + 6 untuk perbaikan tinjauan), semua tertangkap kecuali satu yang setara (filter `hasil <> 'RETUR'` hanya optimasi, diabaikan rumus murni).
- Tinjauan mendalam R1: (1) `array_agg` diganti pengelompokan per nilai agar tidak bergantung cara pustaka koneksi membaca larik; (2) 11 kueri kini `await` satu per satu secara eksplisit; (3) `tag` dibatasi teks maksimal 64 karakter; (4) A2 memberi petunjuk simpan ulang bila Rekening Kas diisi sesudah berkas disimpan; `posisiData` memuat `kasAt`.

### 11.13 Catatan pelaksanaan R2 (layar, 2026-12-26)
- Berkas baru `public/js/app-rekap-pembayaran.js` (dimuat malas oleh `app-realisasi.js` saat tab Rekap dibuka; hanya Admin Utama). `app-realisasi.js` hanya ditambah tab ke-3 "Rekap" (violet; Pembayaran = sky, Realisasi = emerald, sub-tab BPJS = cyan), wadah `rekap-isi`, `bukaRekap()`, pengosongan saat keluar/ganti akun. `index.html` dan `app-transaksi.js` tidak diisi (hanya nomor `?v=` CSS di index.html naik 20271076 -> 20271077 karena CSS dibangun ulang).
- Isi layar: judul resmi + posisi data + Muat ulang; panel "Perlu perhatian" (merah dulu, 6 teratas + "Tampilkan semua", tombol pintas ke Realisasi DJPM / BPJS TK / Pembayaran, A3/A5/A8 berupa petunjuk teks ke menu Retur & Kematian); 4 kartu; Tabel A (12 bulan + JUMLAH; "–" untuk data yang belum ada, "sementara" untuk bulan Sebagian, SILPA negatif merah dengan ⚠); Tabel B BPJS TK; Keterangan rumus; panel rincian per layanan (klik nama bulan) dengan kalimat penjelas.
- Keadaan: memuat (kerangka), kosong, galat + Coba lagi, jawaban basi diabaikan (urutan/generasi + tag), kosong saat keluar akun. HP: tabel bergulir, kolom Bulan menempel, kartu 2x2.
- Penyimpangan dari 11.5 yang disengaja: (1) tombol Unduh Excel baru hadir di R3; (2) Data Retur ditampilkan per bulan (satu baris keterangan di rincian), bukan per layanan, karena server hanya menyediakan hitungan per bulan (kolom layanan Data Retur hanya terisi pada baris COCOK dan A3 memang tingkat bulan).
- Uji: `scripts/uji/layar/rekap-pembayaran.mjs` (server tiruan memakai `susunRekap` ASLI; 38 pemeriksaan, termasuk XSS, jawaban basi, HP 375px, peran lain tanpa tab). Layar Realisasi DJPM dan BPJS TK tetap lulus. `check-css` OK setelah `build:css`.
- Tinjauan mendalam R2 (2026-12-26): (1) server: A1 tidak dimunculkan bila daftar Pembayaran belum ada (cukup A9; sebelumnya muncul "usulan Rp 0 tidak sama" yang menyesatkan); (2) rupiah di pesan peringatan ditulis seperti layar ("Rp 1.200.000"), selisih A1 berupa "berkas lebih/kurang Rp X" (sebelumnya bisa "Rp-300.000"); (3) SILPA bulan A9 tetap tampil (hanya bergantung berkas bank + dibayar ulang) agar sama dengan baris JUMLAH; (4) Muat ulang saat rincian terbuka = satu permintaan (bulan rincian ikut dikirim) dan rincian ikut diperbarui; (5) teks kartu bila persen belum dapat dihitung. Uji layar ditambah (A9, Tampilkan semua, rincian basi, tutup rincian, rincian diperbarui). Mutasi layar: 24 mutan, semua tertangkap kecuali 2 setara (penanda generasi berlapis dengan nomor urut; syarat persen yang sudah dijamin server).

### 11.14 Catatan pelaksanaan R3 (Excel, 2026-12-26)
- Berkas baru `public/js/app-rekap-pembayaran-excel.js` (`djpmRekapExcel.susun/namaBerkas/simpanBerkas`), dimuat malas saat tombol **Unduh Excel** (di kepala layar Rekap) diklik; disusun di browser dengan exceljs. Tombol meminta `rekapTahunan("SEMUA")` (satu permintaan, rincian 12 bulan) sehingga isi Excel = data saat unduh; nonaktif sebelum data termuat; klik ganda diabaikan.
- Perubahan server kecil yang kompatibel: `rekapTahunan` menerima `"SEMUA"` sebagai bulan rincian; jawaban memuat `waktu.dataRetur` dan `bpjs.dibuatAt` (untuk lembar Pemeriksaan & Sumber Data).
- Lembar: **Rekap Tahunan** (kop resmi, Tabel A bertingkat + JUMLAH, Tabel B BPJS + JUMLAH, keterangan rumus; tanpa tanda tangan), **Per Layanan**, **Pemeriksaan & Sumber Data**. Kolom turunan dan JUMLAH = rumus Excel (+, -, SUM, `IF(L>0,TRUNC(K*10000/L)/10000,"")`); bulan tanpa data dikosongkan; bulan Sebagian berwarna kuning dengan status "SEBAGIAN (berkas belum ada: ...)"; A4 landscape, muat 1 halaman lebar, nomor halaman di kaki, judul kolom berulang (Per Layanan, Pemeriksaan), kolom Bulan dibekukan.
- Temuan: exceljs TIDAK menyimpan hasil tersimpan bernilai 0 atau kosong pada rumus (penampil tanpa kalkulasi menampilkan sel kosong). Penanganan: berkas ditandai `fullCalcOnLoad` supaya Excel menghitung ulang saat dibuka; hasil non-nol tetap tersimpan.
- Uji: `scripts/uji/rekap-excel.test.mjs` (14 uji: baca balik isi, rumus + penghitung mini yang memverifikasi nilai tersimpan, TRUNC 84,61%, bulan kosong, cetak, tanpa data pribadi, teks berawalan "=" tetap teks, fullCalcOnLoad dibaca dari zip) + uji layar tombol Unduh (klik ganda, nama berkas, isi berkas diunduh, galat). Mutasi: 34 mutan Excel + 7 mutan tombol, semua tertangkap kecuali yang setara (penjaga klik ganda yang sudah dijaga tombol nonaktif; pengecekan tag yang selalu dipantulkan server).
- Tinjauan mendalam R3 (2026-12-26):
  1. **Persen di Excel bisa terpotong 0,01% terlalu rendah.** `TRUNC(K/L,4)` membagi dulu. Contoh: tersalur Rp 81.300.000 dari usulan Rp 100.000.000 = 0,81299999... dalam pecahan biner, lalu terpotong 81,29%, padahal layar menampilkan 81,30%. Diperiksa dengan kelipatan Rp 100.000: 7 dari 26.691 pasangan terkena. Rumus diganti `TRUNC(K*10000/L)/10000` (kalikan dulu, sama dengan `persenPotong` di server), di Tabel A, JUMLAH, dan Per Layanan. Penghitung mini di uji kini menghitung rumus persis menurut urutannya, dan ada uji regresi 81,30%.
  2. Lembar Pemeriksaan menulis beku panel tanpa baris/kolom beku (`<pane>` kosong, tidak wajar bagi Excel); dibuang.
  3. "Posisi data" kini ada di kop **ketiga** lembar, karena tiap lembar bisa dicetak terpisah.
  4. Dua fungsi bantu yang tidak terpakai dibuang.
  - XML mentah diperiksa: `&` di nama lembar, judul cetak berulang, dan kaki halaman ter-escape benar; margin, tengah halaman, dan beku panel lembar 1-2 sesuai.
  - Mutasi tambahan: 9 mutan, semua tertangkap. 16 uji Excel lulus.
  - Dicatat, tidak diubah: (a) bulan A9 (berkas bank tanpa daftar) ikut pembilang persen tahunan tanpa ikut dasarnya. Ini rumus R1 yang sama dengan layar, dan bulan itu sudah ditandai TINGGI. (b) Potongan BPJS tampil 0 bila invoice ada tetapi daftar BPJS belum dibuat. Ini sama dengan layar.

### 11.15 Tinjauan akhir lintas R1-R3 sebelum rilis (2026-12-26)
- Skema produksi dicocokkan (hanya baca): semua tabel/kolom yang dipakai 11 kueri ada dengan tipe yang diharapkan; nilai teks (`jenis` DJPM/BPJS, `hasil` COCOK/LAYANAN BERBEDA/TIDAK DITEMUKAN/RETUR, `status` SUDAH DIBAYARKAN) sama dengan constraint tabel. Data produksi saat ini: 2 daftar Pembayaran (DJPM, BPJS), 24.436 baris; Realisasi/Retur masih kosong, jadi Rekap awalnya hanya menampilkan usulan. Contoh cocok: Januari Bilal Jenazah 2.685 orang = Rp 1.074.000.000 = 2.685 x 400.000.
- Rantai nomor versi aman: `app-pesan-periode.js?v=` -> `app-realisasi.js?v=` -> `app-rekap-pembayaran.js?v=` -> `app-rekap-pembayaran-excel.js?v=`; menaikkan `?v=` di index.html sudah cukup.
- Temuan baru: judul layar, kop Excel, kaki halaman, dan nama berkas menulis tahun 2027 tetap, padahal server memakai `TAHUN_AKTIF` (env, bisa 2028). Diperbaiki: tahun mengikuti `tahun` dari jawaban server (default 2027). Uji Excel + uji layar (tahun 2028) ditambah; 4 mutan tertangkap.
- Dicatat untuk keputusan user (tidak diubah): bila ada bulan A9 (berkas bank ada, daftar Pembayaran belum ada), jumlah tersalurnya ikut pembilang persen tahunan tetapi tidak punya usulan di penyebut, sehingga persen JUMLAH bisa terlalu tinggi. Bulan itu ditandai merah (A9) dan baris bulannya sendiri menampilkan "-" untuk persen.
