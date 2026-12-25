# Rencana: Menu "Pembayaran" bertab (Pembayaran | Realisasi) + Import Realisasi DJPM & BPJS TK

Tanggal: 2026-12-24. Status: **RENCANA DISETUJUI (R1-R10), belum ada kode.** Bagian A (menu + Realisasi DJPM) dikerjakan lebih dulu;
Bagian B (Import Realisasi BPJS TK) sesudahnya.

Acuan: aplikasi lama "DJPM Kota Medan 2026" (Apps Script). Salinan lokal di folder `Input 2027\Realisasi lama` (TIDAK masuk repo; CONFIG
berisi ID Drive/Sheet). Import lama = `prosesUploadPDF` (Kode.gs bagian B) + formulir di JS.html; rekap lama = kartu Akutansi/DJPM/BPJS di
Index.html.

---

## 1. Permintaan dan keputusan user

### 1.1 Permintaan (2026-12-24)
1. Menu **Tools** diganti nama menjadi **Pembayaran**; halamannya bertab: **Pembayaran** (isi sekarang) dan **Realisasi** (baru).
2. Tab Realisasi punya 2 sub-tab: **Realisasi DJPM** dan **Realisasi BPJS TK**.
3. Realisasi DJPM: **Import Data** Excel realisasi dari Bank Sumut, **1 berkas = 1 layanan**.
4. Realisasi BPJS TK (alur dari user):
   1. Dinas mengirim data pembayaran BPJS TK (daftar Pembayaran jenis BPJS) ke kantor BPJS TK.
   2. BPJS TK membuat **invoice** dengan jumlah peserta yang **pasti berbeda** dari usulan (mis. peserta meninggal dunia, atau sudah
      menjadi peserta dari instansi lain).
   3. Data dari BPJS TK berupa **Excel** yang harus **diimport** juga. Dibuat **sesudah** Realisasi DJPM.

### 1.2 Jawaban user
| Hal | Jawaban |
|---|---|
| Tahun data | **2027 saja** |
| Tanggal cair | **Diketik Admin** |
| Realisasi BPJS TK | **Diimport** dari Excel BPJS TK (invoice), dibuat sesudah Realisasi DJPM (Bagian B) |
| Rekap Akutansi (Usulan/Realisasi/BPJS/Retur/SILPA per bulan) | **Menyusul** sesudah Realisasi (rencana terpisah) |
| Baris retur ke Dinsos ("DINSOS MEDAN/RETUR 4 REK") | **Tidak selalu** ada dan polanya tidak tetap |
| R1-R10 | **Semua setuju**. Bila nanti ada yang tidak cocok dengan data nyata, user memutuskan ulang sesudah melihat data real |

---

## 2. Aplikasi lama: cara kerja dan celah

### 2.1 Import Bukti Salur (DJPM)
Admin memilih bulan, layanan, tanggal cair, mengunggah Excel. Server: (1) mengubah Excel jadi Google Sheets sementara lewat Drive;
(2) menyapu semua lembar, setiap angka **14 digit** di kolom A-C dianggap rekening, rekening ganda dibuang; (3) mencocokkan ke sheet
DB_APP (nama, NIK, kecamatan, kelurahan); (4) nominal = **tarif layanan** (Bilal 400.000, GMM 600.000, Penggali Kubur 350.000, lainnya
300.000), kolom I berkas hanya untuk rekening tak ditemukan; (5) menulis "Bukti Salur Bulan X" satu sheet per layanan, tidak ditemukan
di atas, baris "Jumlah Total" di bawah.

### 2.2 BPJS TK lama
Tidak ada import: angka BPJS = jumlah orang di sheet "BPJS TK Bayar" (buatan Generator = daftar usulan) × Rp16.800. Jadi realisasi lama
sebenarnya **sama dengan usulan**, padahal (menurut alur user) invoice BPJS selalu berbeda.

### 2.3 Celah lama dan perbaikannya
| Celah | Akibat | Aplikasi baru |
|---|---|---|
| Nominal = tarif, bukan jumlah di berkas | Transfer yang jumlahnya lain tidak ketahuan | Jumlah dari berkas; beda tarif ditandai (R1) |
| Rekening ganda dibuang diam-diam | Transfer ganda tidak ketahuan | Ditampilkan sebagai peringatan |
| Layanan penerima tidak dicek | Penerima layanan lain terhitung pada layanan berkas tanpa tanda | Ditandai LAYANAN BERBEDA (R4) |
| Semua angka 14 digit di A-C dianggap rekening | Angka lain bisa ikut terhitung | Hanya kolom "No Rekening" pada baris data |
| Tanpa pemeriksaan total | Baris terlewat/salah baca tidak ketahuan | Jumlah terbaca WAJIB = total di akhir berkas (R2) |
| Konversi lewat Drive di server | Lambat; berisiko batas CPU Supabase (pelajaran HTTP 546) | Excel dibaca di browser |
| Hasil di banyak spreadsheet Drive | Rekap harus membuka banyak berkas | Database; rekap & Excel langsung dari sana |
| Realisasi BPJS = usulan | Selisih peserta tidak pernah terlihat | Import invoice BPJS + pembanding usulan (Bagian B) |

---

## 3. Berkas Realisasi DJPM dari Bank Sumut

Dari 2 tangkapan layar (Bilal Jenazah, Oktober 2026, ±2.747 baris):

| Baris | Isi |
|---|---|
| 1 | "Halaman 1" |
| 2 | "BANK SUMUT 100 - ..." ; "Detail Infor..." ; "RepId Tanggal" ; ": rpt-UM020600 : 11/23/26 12:00 AM Hal 1 dari 98" |
| 3 | Judul: No \| NIP \| No Rekening \| Nama Penerima Gaji \| Kode Instansi \| Kode Bendahara \| Total Potongan \| (kosong) \| Total Gaji |
| data | A No (RUSAK: 263, 263, 26, ...) \| B NIP (= rekening) \| C No Rekening \| D Nama \| E <kode instansi> \| F <kode bendahara> \| G 400,000.00 \| H 0.00 \| I 400,000.00 |
| antar halaman | "Halaman 9" (kolom A, sisa kosong) |
| akhir | baris total (mis. 1,058,000,000 di kolom F/G, 0.00 dan 1,0... di H/I), lalu "Printed By b1398" |

Contoh baris bukan penerima: "DINSOS MEDAN/RETUR 4 REK", rekening <rekening kas Dinsos, 14 digit>, Rp1.600.000 (4 transfer gagal × 400.000 kembali ke
kas). Tidak selalu ada, polanya tidak tetap, jadi **tidak dikenali dari nama**: jatuh ke kelompok TIDAK DITEMUKAN (R3).

### 3.1 Aturan pembaca berkas (di browser)
1. Hanya `.xlsx` (sama dengan Import Excel Retur); maks. 5.000 baris data; lembar tersembunyi dilewati.
2. **Lembar**: dipakai lembar yang memuat judul "No Rekening" (± "Nama", "Total Gaji") di 15 baris pertama. Lebih dari satu lembar
   berisi data = ditolak dengan pesan (tidak ada data yang terlewat diam-diam).
3. **Kolom** ditentukan dari judul (bukan posisi tetap): "No Rekening", "Nama Penerima ...", "Total Gaji"; cadangan bila judul geser
   (hasil konversi PDF): C, D, I. Letak sebenarnya dipastikan dengan berkas asli (Tahap A2).
4. **Baris data** = sel No Rekening berisi 10-20 digit setelah spasi/titik/strip dibuang DAN sel jumlah berisi angka > 0. Angka boleh teks
   ("1,600,000.00") atau angka Excel; format Indonesia ("1.600.000,00") juga dikenali. Rekening wajib dibaca sebagai teks; sel angka di
   atas 2^53 ditolak ("ubah kolom menjadi Teks").
5. **Baris lain dilewati**: kosong, "Halaman N", judul berulang, "Printed By", baris kepala.
6. **Total berkas** = baris tanpa rekening sesudah baris data terakhir yang memuat angka; yang dipakai = angka yang SAMA dengan jumlah
   terbaca bila ada, jika tidak angka terbesar (untuk pesan selisih).
7. Hasil ke server hanya `{rekening, nama, jumlah}` per baris + totalBerkas + jumlah baris dilewati (untuk informasi).

---

## 4. Cara kerja baru

### 4.1 Menu dan tab
- Tombol menu **Tools** -> **Pembayaran** (id `tab-tools`, hak akses dan perilakunya tetap; khusus Admin Utama).
- Di bawah judul halaman ada bilah tab: **Pembayaran** (sky) | **Realisasi** (emerald) (R9).
  - Tab Pembayaran = isi panel sekarang, dipindah utuh ke wadah tab (Buat Data, Review Data, Pejabat, SK) tanpa mengubah fungsinya.
  - Tab Realisasi: sub-tab **Realisasi DJPM** (emerald) | **Realisasi BPJS TK** (cyan) (R9).
- Membuka menu Pembayaran selalu menampilkan tab terakhir yang dibuka (dalam sesi yang sama); bawaan = Pembayaran.
- Pembaruan otomatis (realtime) bagian Pembayaran tetap berjalan seperti sekarang; Realisasi dimuat saat tabnya dibuka + tombol Muat ulang.

### 4.2 Realisasi DJPM

**Kartu "Import Data Realisasi"**: Bulan (Januari-Desember 2027) | Layanan (16 layanan) | Tanggal Cair (wajib, R10) | Berkas `.xlsx` |
tombol **Proses** dan **Reset**. Keterangan: "1 berkas = 1 layanan. Proses hanya menampilkan pratinjau, belum menyimpan."

**Pratinjau** (belum disimpan):
- Ringkasan: jumlah baris; COCOK n orang / Rp; LAYANAN BERBEDA n / Rp; TIDAK DITEMUKAN n / Rp; **Total terbaca vs Total di berkas**
  (hijau = sama; merah = berbeda -> tombol Simpan mati, R2).
- Peringatan: layanan pada judul berkas tidak sama dengan layanan dipilih (bila terbaca); jumlah tidak sama dengan tarif layanan (n baris);
  rekening ganda di berkas (n); nama di bank berbeda dengan nama rekening di data (n, informasi saja); realisasi bulan+layanan sudah ada
  (akan diganti, R5); daftar Pembayaran DJPM bulan itu belum dibuat (pembanding tidak tersedia).
- Tabel: NO | NAMA DI BANK | NO. REKENING | JUMLAH | HASIL | NAMA DI DATA 2027 | NIK | LAYANAN | KECAMATAN | KELURAHAN; saringan
  "Hanya yang perlu diperiksa"; baris diwarnai per hasil.
- Tombol **Simpan sebagai Realisasi <LAYANAN> <BULAN>** (konfirmasi Ganti bila sudah ada).

**Realisasi Tersimpan** (pilih bulan): tabel per layanan: Layanan | Orang | Rupiah | Tidak ditemukan (n / Rp) | Total berkas | Tanggal
cair | Diunggah (siapa, kapan) | Aksi: Lihat, Unduh Excel, Hapus (R7). Layanan yang belum diimport tampil "belum diimport".

**Rekap bulan + pembanding usulan** (R6), per layanan:
| Layanan | Usulan (orang / Rp, dari daftar Pembayaran DJPM) | Realisasi (orang / Rp) | Selisih orang / Rp | Tidak ditemukan (Rp) |
- Pencocokan usulan-realisasi lewat **NIK** (bukan rekening: rekening bisa diperbaiki lewat Proses Retur di antara keduanya).
- Daftar rinci (Lihat/Excel): **diusulkan tetapi tidak terealisasi** dan **terealisasi tetapi tidak diusulkan**.
- Usulan dibaca dari daftar Pembayaran (snapshot beku) apa adanya: bila daftar itu dibuat ulang sesudah realisasi, rekap ikut daftar terbaru.

**Unduh Excel** (disusun di browser):
- "Bukti Salur <LAYANAN> <BULAN> 2027.xlsx": sheet Bukti Salur (NO, NAMA, NIK, LAYANAN, KECAMATAN, KELURAHAN, NO. REKENING, NOMINAL,
  TANGGAL CAIR + JUMLAH TOTAL; urut kecamatan, kelurahan, nama), sheet Perlu Diperiksa (LAYANAN BERBEDA + TIDAK DITEMUKAN + beda tarif +
  ganda), sheet Pembanding Usulan.
- "Rekap Realisasi DJPM <BULAN> 2027.xlsx": rekap per layanan + daftar selisih semua layanan.
- NIK/rekening sebagai teks; teks yang mirip rumus tetap teks.

### 4.3 Realisasi BPJS TK (Bagian B, sesudah Realisasi DJPM tayang)
> **2026-12-25: rencana rinci Bagian B dipindah ke `plans/plan-realisasi-bpjs.md`** (sesudah contoh invoice asli diperiksa). Isi bagian
> ini hanya riwayat kerangka awal; B1-B6 di bawah sudah terjawab di rencana baru (bagian 3), dan catatan 2.2 di atas ("BPJS TK Bayar"
> buatan Generator) DIKOREKSI user: sheet itu hasil import invoice dengan aplikasi buatan user sendiri.

Alur: daftar Pembayaran jenis BPJS (usulan, penerima < 65 tahun, Rp16.800/orang = JKM 10.000 + JKK 6.800 [KOREKSI 2026-12-25: tertukar; yang benar JKK 10.000 + JKM 6.800, lihat plan-realisasi-bpjs.md bagian 12]) dikirim ke BPJS TK ->
BPJS TK mengirim **invoice Excel** -> Admin mengimport -> aplikasi membandingkan invoice dengan usulan.
- Kerangka yang SUDAH bisa direncanakan: import per bulan (bukan per layanan, kecuali berkasnya memang per layanan); pencocokan peserta
  ke usulan (NIK bila ada; bila tidak ada, kartu/nama + tanggal lahir); hasil: ADA DI USULAN & INVOICE / DIUSULKAN TIDAK DITAGIH /
  DITAGIH TIDAK DIUSULKAN; rekap per layanan (usulan vs realisasi: orang & rupiah) + keterangan alasan bila tercantum (meninggal, peserta
  instansi lain); unduh Excel.
- Yang BELUM bisa ditetapkan sampai ada **contoh berkas invoice BPJS TK** (B1-B6, ditanyakan saat Bagian B dimulai):
  - B1 kolom yang ada (NIK? nomor kartu? nama, tanggal lahir, iuran JKM/JKK?), satu lembar atau banyak;
  - B2 satu berkas per bulan atau per layanan; ada tidaknya kolom layanan;
  - B3 apakah invoice memuat alasan peserta tidak ditagih;
  - B4 iuran per orang selalu 16.800 atau bisa berbeda;
  - B5 apakah ada total invoice untuk pemeriksa (seperti R2);
  - B6 tanggal invoice/pembayaran yang perlu dicatat.
- Sampai Bagian B tayang, sub-tab BPJS TK menampilkan keterangan "Import invoice BPJS TK sedang disiapkan" (tanpa angka, supaya tidak
  dianggap realisasi).

---

## 5. Keputusan (DISETUJUI 2026-12-24; dapat ditinjau ulang sesudah data nyata)

| No | Keputusan |
|---|---|
| **R1** | Nominal realisasi = **jumlah di berkas bank**; yang berbeda dari tarif layanan ditandai |
| **R2** | Total terbaca ≠ total di berkas: **tidak bisa disimpan**. Berkas tanpa baris total: boleh disimpan dengan konfirmasi |
| **R3** | Rekening TIDAK DITEMUKAN (termasuk retur ke Dinsos): disimpan & ditampilkan terpisah; **tidak dihitung** realisasi penerima; ikut total berkas |
| **R4** | LAYANAN BERBEDA: dihitung pada **layanan berkas** (mengikuti uang), dengan peringatan |
| **R5** | Import ulang bulan + layanan yang sama: **Ganti** seluruhnya dengan konfirmasi |
| **R6** | Pembanding dengan daftar Pembayaran DJPM: selisih per layanan + daftar dua arah |
| **R7** | Hapus realisasi satu layanan: boleh, Admin Utama, konfirmasi |
| **R8** | Tanpa salinan otomatis ke Google Drive (unduh Excel kapan saja) |
| **R9** | Warna: Pembayaran sky, Realisasi emerald; sub-tab DJPM emerald, BPJS TK cyan |
| **R10** | Satu tanggal cair per berkas (bulan + layanan) |
| **R11** | (2026-12-24, sesudah tinjauan A5) Rekening yang tidak dikenali di data penerima SEKARANG dicari juga di **daftar Pembayaran DJPM bulan itu** (salinan beku yang dikirim ke bank). Tepat satu ketemu -> dikenali (COCOK / LAYANAN BERBEDA menurut layanan di daftar itu) dengan tanda **"dikenali dari daftar Pembayaran"**; tidak ketemu atau lebih dari satu -> TIDAK DITEMUKAN. Alasan: data penerima bisa diarsip/dihapus/diganti rekeningnya di antara pembayaran dan import |

---

## 6. Rancangan teknis Bagian A

### 6.1 Migrasi `realisasi_djpm` (hanya menambah; aman & idempoten)
```
realisasi_djpm (kepala; satu per tahun+bulan+layanan)
  id bigint identity pk, tahun int default 2027, bulan text check (12 bulan), layanan text not null <> '',
  tanggal_cair date not null, nama_berkas text default '', total_berkas bigint null (null = berkas tanpa baris total),
  total_terbaca bigint not null, jumlah_baris int not null,
  dibuat_oleh_akun_id uuid fk akun on delete set null, dibuat_oleh text default '', dibuat_at timestamptz default now(),
  unique (tahun, bulan, layanan),
  check (total_berkas is null or total_berkas = total_terbaca)            -- R2 dijaga juga di database
realisasi_djpm_baris
  id bigint identity pk, realisasi_id bigint not null fk realisasi_djpm on delete cascade,
  urutan int > 0, nomor_rekening text <> '', nama_bank text default '', jumlah bigint > 0,
  hasil text check in ('COCOK','LAYANAN BERBEDA','TIDAK DITEMUKAN'),
  data_detail_id bigint, penerima_id bigint, nik text default '', nama text default '', layanan_penerima text default '',
  kecamatan text default '', kelurahan text default '',
  ganda_di_berkas boolean default false, beda_tarif boolean default false, nama_berbeda boolean default false,
  dari_usulan boolean default false,                                        -- R11: dikenali dari daftar Pembayaran bulan itu
  unique (realisasi_id, urutan),
  check (hasil <> 'TIDAK DITEMUKAN' or (data_detail_id is null and nik = '' ...)),   -- pola retur_bulan_baris
  check (hasil = 'TIDAK DITEMUKAN' or ((data_detail_id is not null or dari_usulan) and nik ~ '^[0-9]{16}$' ...))
indeks: realisasi_djpm_baris (realisasi_id), (nik) where nik <> ''
RLS aktif tanpa policy; revoke all from anon, authenticated.
```
- Salinan data penerima disimpan saat Simpan (seperti Data Retur): realisasi bulan lalu tidak berubah bila data penerima diedit kemudian.
- Volume: ±13 ribu baris/bulan bila semua layanan diimport, ±160 ribu/tahun (±30 MB): aman untuk paket gratis.
- Pembatalan (selama kosong): `drop table realisasi_djpm_baris, realisasi_djpm;`.

### 6.2 Server `domains/realisasi.ts` (semua aksi `wajibUtama`; verifikator otomatis ditolak gerbang daftar-putih)
| Aksi | Isi | Menulis? |
|---|---|---|
| `pratinjauRealisasiDjpm(token, bulan, layanan, daftar, totalBerkas)` | validasi; cocokkan; ringkasan; info sudah ada; info daftar Pembayaran | tidak |
| `simpanRealisasiDjpm(token, bulan, layanan, tanggalCair, namaBerkas, daftar, totalBerkas, ganti)` | cocokkan ULANG di server; R2; ganti = hapus+tulis satu transaksi; bila sudah ada tanpa `ganti` -> `perluKonfirmasi` | ya |
| `daftarRealisasiDjpm(token, bulan)` | ringkasan per layanan bulan itu | tidak |
| `ambilRealisasiDjpm(token, bulan, layanan)` | baris tersimpan (untuk Lihat/Excel) | tidak |
| `hapusRealisasiDjpm(token, bulan, layanan)` | hapus (cascade) | ya |
| `rekapRealisasiDjpm(token, bulan)` | per layanan: usulan (pembayaran_baris DJPM) vs realisasi (COCOK + LAYANAN BERBEDA), lewat NIK; daftar dua arah | tidak |
- Validasi masukan: bulan sah; layanan salah satu dari daftar layanan data 2027 (dibaca dari database, bukan daftar keras); tanggal cair
  `YYYY-MM-DD` sah, tahun 2027 (boleh awal 2028 untuk pembayaran Desember: diperiksa rentang 2027-01-01 s.d. 2028-03-31); daftar 1-5.000
  baris; rekening 10-20 digit; jumlah bilangan bulat 1 s.d. 100 juta; nama maks. 150 karakter; totalBerkas null atau bilangan bulat.
- Pencocokan (modul murni `_shared/realisasiCocok.ts`, bisa diuji tanpa database):
  - calon = data_detail 2027 yang rekeningnya (dirapikan, cara `returBulanan.calonPenerima`) ada di berkas;
  - tepat 1 calon -> COCOK bila layanannya = layanan berkas, selain itu LAYANAN BERBEDA; >1 calon (dua penerima satu rekening) -> pilih
    yang layanannya = layanan berkas bila tepat satu, selain itu TIDAK DITEMUKAN dengan keterangan "rekening dipakai >1 penerima";
  - `beda_tarif` = jumlah ≠ `nominalDiterimaPerLayanan(layanan berkas)` (sumber tunggal `_shared/nominalLayanan.ts`);
  - R11: rekening yang tidak terpilih dari data penerima sekarang (tidak ada / dipakai >1 tanpa pemenang) dicari di daftar Pembayaran DJPM
    bulan itu (pembayaran_baris, rekening dirapikan sama); tepat satu baris lengkap -> dikenali (dari_usulan), selain itu TIDAK DITEMUKAN;
  - calon yang tidak lengkap (NIK bukan 16 digit, nama/layanan kosong) tidak dipakai (TIDAK DITEMUKAN + keterangan) supaya satu data rusak
    tidak menggagalkan seluruh berkas;
  - `ganda_di_berkas` = rekening muncul >1 kali; `nama_berbeda` = nama bank (dirapikan) ≠ nama rekening & ≠ nama penerima.
- Galat: pesan ramah tanpa NIK/nama/rekening di log server (pola Retur). Perubahan memicu sinyal `tools_realisasi` (opsional, bila mudah).
- Daftarkan di `index.ts`; aksi baca (`pratinjau`, `daftar`, `ambil`, `rekap`) masuk `AKSI_BACA_AMAN_DIRETRY` api-bridge (sudah
  diperiksa tanpa insert/update/delete); aksi tulis tidak diulang otomatis.
- CPU: pencocokan 2.700 baris di Edge Function = Map sederhana (ms); kueri calon ±60 ms; tolok ukur di Tahap A2.

### 6.3 Layar
- `index.html`: hanya kata "Tools" -> "Pembayaran" (uji membatasi 3.561 baris; sekarang 3.560).
- `public/js/app-realisasi.js` (BARU, dimuat malas untuk Admin Utama lewat `SKRIP_PER_PERAN` di app-pesan-periode.js):
  - membangun bilah tab di `#panel-tools` (sesudah judul) dan MEMINDAHKAN anak panel yang ada ke wadah tab Pembayaran tanpa mengubah
    id/fungsinya (id `tools-*` tetap, sehingga app-transaksi.js dan pembaruan realtime app-admin.js tetap bekerja);
  - wadah tab Realisasi + sub-tab; kosongkan isi Realisasi saat keluar/ganti akun; jawaban basi diabaikan (nomor urut permintaan).
- `public/js/app-realisasi-djpm.js` (BARU, dimuat saat sub-tab dibuka): kartu import, pembaca berkas, pratinjau, tersimpan, rekap.
- `public/js/app-realisasi-excel.js` (BARU, dimuat saat tombol unduh diklik): susun Excel (exceljs yang sudah ada).
- `app-transaksi.js` (3.700+ baris, dibekukan) dan `app-core.js` TIDAK diubah.
- Isi berkas bank selalu lewat textContent; dialog di lapisan 460; galat tampil di layar + toast; kelas Tailwind baru -> `npm run build:css`.

---

## 7. Uji
- **Murni (Node)**: pembaca berkas memakai berkas KARANGAN yang meniru format asli (kepala, "Halaman N", judul berulang, total, "Printed
  By", angka teks "1,600,000.00" & "1.600.000,00", rekening berspasi/bertitik, rekening ganda, sel rekening berupa angka, tanpa baris total,
  dua lembar berisi data); `realisasiCocok` (COCOK, LAYANAN BERBEDA, TIDAK DITEMUKAN, dua penerima satu rekening, beda tarif, nama berbeda).
- **Berkas asli** (Bilal Oktober 2026, di komputer user; TIDAK masuk repo): skrip uji lokal membaca berkas asli -> jumlah baris data,
  total terbaca = total berkas (1.058.000.000), baris DINSOS terbaca sebagai baris data. Hasil (angka saja) dicatat di bagian 10.
- **PGlite + migrasi asli**: pratinjau tidak menulis; simpan; ganti (wajib konfirmasi); hapus; tolak bukan Admin Utama; R2 (server &
  batasan database); tanggal cair tidak sah; layanan tidak sah; rekap vs pembayaran_baris DJPM lewat NIK (termasuk rekening berubah);
  pencocokan ulang di server mengabaikan data penerima kiriman browser.
- **Migrasi**: batasan, unique, cascade, RLS, idempoten, petunjuk pembatalan dijalankan.
- **Layar Chrome**: menu bernama Pembayaran; tab Pembayaran tetap berfungsi (Buat Data, Review, Pejabat, SK; uji layar yang ada tetap
  lulus); tab & sub-tab; import -> pratinjau -> simpan; total berbeda = Simpan mati; dialog Ganti; Lihat; Unduh Excel dibaca ulang
  dengan exceljs; Hapus; 375 px; keluar akun saat memproses; jawaban basi.
- Mutasi pada aturan penting (R2, LAYANAN BERBEDA, tidak ditemukan tidak dihitung, pencocokan lewat NIK); suite penuh; `check-css`;
  tolok ukur pratinjau & simpan 2.700 baris.

---

## 8. Tahapan (setiap tahap: kerjakan, uji, tinjau, lalu minta izin)
| Tahap | Isi |
|---|---|
| **A1** | Migrasi `realisasi_djpm` + uji migrasi (lokal) |
| **A2** | Pembaca berkas + `realisasiCocok` + server + uji. **Perlu 1 berkas asli** (Bilal Oktober) di folder `Input 2027\Realisasi lama` |
| **A3** | Layar: ganti nama menu, bilah tab Pembayaran/Realisasi, sub-tab, Realisasi DJPM (import, pratinjau, tersimpan, rekap) |
| **A4** | Excel (Bukti Salur, Rekap) |
| **A5** | Tinjauan menyeluruh |
| **A6** | Tayang atas izin per langkah: migrasi -> `api` -> naikkan `?v=` (skrip + CSS) + push -> Worker. Uji nyata: import 1 berkas, periksa, hapus bila diminta |
| **B1-B6** | Realisasi BPJS TK: minta contoh invoice, jawab B1-B6, rencana rinci, lalu tahapan serupa |
| (sesudahnya) | Rekap Akutansi per bulan: rencana terpisah |

---

## 9. Risiko dan penanganan
| Risiko | Penanganan |
|---|---|
| Format berkas bank berubah (kolom geser) | Kolom dari judul + cadangan; pemeriksa total (R2) menolak hasil salah baca |
| Admin salah pilih layanan | Peringatan bila judul berkas menyebut layanan lain; mayoritas LAYANAN BERBEDA mencolok di ringkasan |
| Admin salah pilih bulan | Info tanggal di kepala berkas ditampilkan di pratinjau |
| Daftar Pembayaran dibuat ulang sesudah realisasi | Rekap selalu membaca daftar terbaru; dicatat di layar ("usulan per <tanggal daftar>") |
| Berkas sangat besar | Batas 5.000 baris; dibaca di browser; server hanya Map |
| Data penerima berubah sesudah import | Baris menyimpan salinan saat Simpan |
| `index.html` dibatasi uji | Tab dibangun JS; hanya ganti 1 kata |

## 10. Catatan kemajuan
- 2026-12-24: rencana pertama (sesudah membaca kode lama + 2 tangkapan layar berkas).
- 2026-12-24: alur BPJS TK dari user (invoice BPJS berbeda dari usulan; diimport; sesudah DJPM); R1-R10 disetujui; rencana diperinci.
  Menunggu izin mulai Tahap A1.
- 2026-12-24: **Tahap A1 selesai (lokal)**: migrasi `20261224140000_realisasi_djpm.sql` + uji 19/19; 19 mutasi tertangkap semua. Commit lokal 70f3a82.
- 2026-12-24: **Tahap A2 dikerjakan (lokal)**. Temuan dari 16 berkas Bank Sumut ASLI (semua layanan, Oktober 2026; hanya bentuk & angka yang dicatat):
  - Semua berkas satu lembar, judul di baris 3, baris data = rekening 14 digit (teks) di kolom C, TANPA rekening ganda dalam satu berkas.
  - **Judul kolom BERGESER**: "Kode Bendahara Total Penghasilan" satu sel gabungan; jumlah (Total Penghasilan) ada SATU kolom di kanannya.
    Pada berkas Guru Sekolah Hindu judulnya benar dan kolom "Total Gaji" ada di kolom J, bukan I. Karena itu kolom dicari dari judul,
    bukan posisi tetap.
  - **Baris retur "DINSOS MEDAN/RETUR n REK"** ikut sebagai baris data (rekening 14 digit); kolom Total Gaji-nya KOSONG dan kolom
    Potongan berisi teks gabungan ("0.00 2,400,000.00"). Jumlahnya hanya ada di Total Penghasilan -> pembaca memakai Total Gaji bila
    ada, kalau tidak Total Penghasilan. Ditemukan di 7 dari 16 berkas (1 baris per berkas).
  - Baris total: sel berisi uang di kolom F (bukan G) pada baris tanpa rekening sesudah data terakhir; pada berkas Hindu di G/J.
    Pemindaian semua kolom pada baris-baris sesudah data terakhir menangani kedua bentuk.
  - **Hasil**: jumlah terbaca = total di berkas pada **16 dari 16 berkas** (mis. Bilal 2.642 baris Rp1.058.000.000; Guru Maghrib Mengaji 2.536 baris
    Rp1.522.200.000). Membaca 2.700 baris ±0,5 dtk di browser.
  - Penyimpangan dari rancangan 3.1: tidak ada kolom cadangan C/D/I bila judul tak ditemukan (berkas ditolak dengan pesan jelas; lebih ketat);
    baris yang rekeningnya angka tetapi bukan 10-20 digit, atau rekening tanpa jumlah, membuat pembacaan GAGAL (tidak dibuang diam-diam).
  - `rekapRealisasiDjpm(token, bulan, layanan?)`: parameter `layanan` opsional menambahkan daftar rinci dua arah (rinci hanya untuk satu layanan agar jawaban kecil).
  - Berkas: `public/js/realisasi-baca-berkas.js` (UMD murni), `_shared/realisasiCocok.ts`, `domains/realisasi.ts`, 6 aksi di `index.ts`,
    4 aksi baca di `AKSI_BACA_AMAN_DIRETRY`. Uji: `realisasi-baca-berkas.test.mjs` (12), `server-realisasi.test.mjs` (20).
  - Tolok ukur (PGlite, 13.000 penerima, berkas 2.700 baris): pratinjau 0,2 dtk, simpan 0,4 dtk, ganti 0,4 dtk, ambil 0,1 dtk, rekap 0,1 dtk.
- 2026-12-24: **Tahap A2 di-commit lokal (d8f822c)**. **Tahap A3 dikerjakan (lokal)**: layar.
  - `index.html`: hanya kata "Tools" -> "Pembayaran" pada tombol menu (3.560 baris, tidak bertambah).
  - `public/js/app-realisasi.js` (BARU, dimuat malas untuk Admin Utama lewat `SKRIP_PER_PERAN`): bilah tab Pembayaran (sky) | Realisasi (emerald) dan
    sub-tab Realisasi DJPM (emerald) | Realisasi BPJS TK (cyan; sementara pesan "menyusul"). Anak `#panel-tools` DIPINDAH (bukan disalin) ke
    `#tools-halaman-pembayaran`, jadi id `tools-*`, onclick, dan pembaruan realtime tetap bekerja; `app-transaksi.js`/`app-core.js` tidak diubah.
    Keluar/ganti akun: layar Realisasi dikosongkan dan kembali ke tab Pembayaran. Layar Realisasi DJPM TIDAK dimuat saat login, hanya saat tabnya dibuka.
  - `public/js/app-realisasi-djpm.js` (BARU): kartu import (bulan, layanan dari server, tanggal cair, berkas), pratinjau (ringkasan, peringatan, tabel, saringan),
    simpan (tanggal wajib; konfirmasi bila total berkas tak ada; dialog Ganti bila sudah ada; Simpan mati bila total tak sama), daftar tersimpan
    (Lihat, Hapus), rekap bulan + rincian dua arah. Tombol Unduh Excel menyusul di Tahap A4.
  - CSS Tailwind dibangun ulang (kelas emerald/cyan/sky baru) -> `public/css/tailwind.css` ikut di-commit; nomor `?v=` CSS dinaikkan SAAT TAYANG (A6),
    bersama nomor versi skrip (`npm run check-css` mengingatkannya).
  - Uji layar `scripts/uji/layar/realisasi.mjs` (server tiruan memakai aturan pencocokan ASLI): lulus semua; uji layar Retur & Kematian, Import Retur,
    Proses Retur, Lapor Retur, Lapor Kematian tetap lulus.
- 2026-12-24: **Tahap A3 di-commit lokal (836b14c)**. **Tahap A4 dikerjakan (lokal)**: Excel.
  - `public/js/app-realisasi-excel.js` (BARU, dimuat malas saat tombol unduh pertama diklik; disusun DI BROWSER dengan exceljs, seperti Proses Retur):
    `susunBuktiSalur` = "Bukti Salur <LAYANAN> <BULAN> 2027.xlsx" (lembar Bukti Salur: penerima COCOK + LAYANAN BERBEDA urut kecamatan, kelurahan, nama + JUMLAH TOTAL
    + catatan tidak ditemukan & total berkas bank; lembar Perlu Diperiksa; lembar Pembanding Usulan) dan `susunRekap` = "Rekap Realisasi DJPM <BULAN> 2027.xlsx"
    (lembar Rekap per Layanan + TOTAL, lembar Daftar Selisih semua layanan). NIK/rekening teks; teks mirip rumus tetap teks; garis miring di nama layanan diganti '-'.
  - Layar: tombol "Unduh Excel" per layanan di Realisasi Tersimpan dan "Unduh Excel Rekap" di rekap bulan. Bukti Salur meminta ambil + rekap layanan itu saja;
    Rekap meminta rekap bulan lalu rincian HANYA untuk layanan yang punya selisih, berurutan. Tidak ada aksi server baru.
  - Uji: `realisasi-excel.test.mjs` (15; membaca balik .xlsx), uji layar diperluas (unduh Bukti Salur, Rekap, tanpa daftar Pembayaran, pemuatan malas).
- 2026-12-24: **Tahap A4 di-commit lokal (ad4f444)**. **Tahap A5 (tinjauan menyeluruh A1-A4) dikerjakan (lokal)**:
  - Diperbaiki: rekap menjumlah rupiah bila satu NIK muncul dua kali di satu berkas (transfer ganda): dulu orang dihitung 1 tetapi rupiahnya
    hanya baris terakhir, sehingga rupiah rekap tidak sama dengan daftar tersimpan. Sekarang orang tetap 1, rupiah dijumlah (uji baru).
  - Dilengkapi sesuai bagian 9: (a) pratinjau menampilkan tanggal CETAK di kepala berkas bank apa adanya (mis. "11/23/26"; kepala berkas
    asli tidak memuat bulan pembayaran, jadi tidak ditafsirkan) sebagai bahan periksa bulan; terbaca di 16/16 berkas asli. (b) rekap, Excel
    Rekap, dan lembar Pembanding Usulan menyebut waktu daftar Pembayaran DJPM yang dipakai (`daftarPembayaranPer` = pembayaran_batch.diperbarui_at).
  - Diperiksa tanpa perubahan: migrasi (batasan, RLS, revoke, pembatalan), gerbang `wajibUtama` + daftar-putih Verifikator, 4 aksi baca di
    AKSI_BACA_AMAN_DIRETRY (simpan/hapus tidak), tanpa innerHTML di berkas Realisasi, log tanpa NIK/rekening, isi #panel-tools dipindah utuh
    (realtime Pembayaran tetap memakai #panel-tools), ukuran kiriman ±190 KB untuk 2.700 baris.
  - Produksi (SELECT saja): 13.044 data 2027, NIK/nama/layanan/rekening sah semua, 0 rekening dipakai bersama, 16 layanan, tabel realisasi
    belum ada, migrasi terakhir proses_retur, daftar Pembayaran DJPM 2027 BELUM ada (rekap akan menulis "belum dibuat" sampai dibuat).
  - Uji: suite 1253 (2 gagal lama tergantung tanggal), layar Realisasi + Retur & Kematian + Import Retur + Proses Retur lulus;
    mutasi ulang A2 33/33, A4 21/21 + layar 7/7, A5 6/6 tertangkap.
  - Catatan A6: `tailwind.css` sudah berbeda dari produksi sejak A3 -> nomor `?v=` CSS WAJIB naik saat tayang (check-css hanya membandingkan
    dengan HEAD, jadi tidak mengingatkan lagi). Sinyal realtime antar-admin untuk Realisasi tidak dibuat (opsional di 6.2; ada tombol Muat ulang).
- 2026-12-24: **Tahap A5 di-commit lokal (8a292a6)**. Tinjauan ulang sebelum migrasi -> **keputusan R11** (user memilih B): rekening yang tidak dikenali di
  data penerima sekarang dicari di daftar Pembayaran DJPM bulan itu. Dikerjakan SEBELUM migrasi diterapkan, jadi migrasi A1 diubah langsung
  (kolom `dari_usulan`; batasan dikenali_lengkap: data_detail_id wajib KECUALI dari_usulan; tak_ditemukan_kosong: not dari_usulan).
  - Server: `calonUsulan(bulan, daftar)` (pembayaran_batch tahun+bulan+DJPM); simpan/ambil/daftar membawa dari_usulan; ringkasan `dariUsulan`.
  - Pengaman baru: calon tidak lengkap tidak dipakai (dulu: seluruh simpan gagal oleh batasan database).
  - Perbaikan kecil: catatan "dibayar di" tidak lagi menyebut layanan yang sama dua kali.
  - Layar: tanda "dikenali dari daftar Pembayaran", ikut saringan perlu diperiksa, peringatan jumlahnya; Excel: alasan di Perlu Diperiksa.
  - Uji: migrasi 19, server 24 (R11: data sekarang didahulukan, bulan lain/BPJS tidak dipakai, dua orang satu rekening, data rusak, rekening
    ganda di data sekarang diputus oleh daftar), Excel 17, layar (skenario R11) lulus.
