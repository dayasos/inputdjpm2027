# Rencana: Retur memakai NAMA PADA REKENING

Keputusan user 2026-12-24: "Pembayaran, Realisasi dan Retur pedoman adalah nama pada rekening"; BPJS TETAP nama penerima (final).
Pembayaran DJPM + Realisasi sudah TAYANG (api v165, 7dd0951, Worker 0ef1da5a). Dokumen ini khusus Retur.

## Keputusan (2026-12-24)
- N1 = saran: formulir Lapor Retur menampilkan nama rekening sebagai nama utama, nama penerima (KTP) sebagai keterangan kecil.
- N2 = saran: kolom BARU `lapor_retur.nama_rekening` (potret saat lapor); `nama_penerima` tetap disimpan.
- N3 = saran: nama folder Drive TETAP "<nama penerima> (<NIK>)" (folder berisi KTP).
- N4: judul kolom Excel bendahara "NAMA PENERIMA" -> "NAMA PADA REKENING".

## Keadaan sekarang (dipetakan 2026-12-24)
Tabel Retur di produksi KOSONG (lapor_retur 0, retur_bulan 0, retur_perbaikan 0): tidak ada data lama yang perlu dipindah/diisi.

Sudah nama rekening (tidak diubah): import Retur Bulanan; kolom "Nama Rekening" Proses Retur; isi Excel bendahara;
Excel rekap sheet "Belum Dilaporkan".

Masih nama penerima -> diubah:
| # | Tempat | Sumber sekarang |
|---|---|---|
| T1 | Lapor Retur: tabel "Data Retur di wilayah saya" kolom Nama (+ pencarian) | laporRetur.ts daftarReturWilayahSaya: d.nama |
| T2 | Lapor Retur: pesan Cari NIK "NIK ... Atas Nama ..." (4 pesan server + 1 pesan layar) | periksaKelayakan: p.nama |
| T3 | Formulir Lapor Retur: kotak baca "Nama" | isianDari: penerima.nama |
| T4 | Formulir: isian awal "Nama pada Rekening *" laporan BARU | app-lapor-retur.js:494 sumber.nama |
| T5 | Nama tersimpan di laporan -> daftar laporan, kartu laporan, dialog batal/konfirmasi, pesan sukses, Proses Retur kolom Penerima + daftar tolak, Excel rekap "NAMA PENERIMA" | lapor_retur.nama_penerima |
| T6 | Judul Excel bendahara | app-proses-retur-excel.js:123 |

Sengaja TIDAK diubah: folder Drive (N3), riwayat_edit.nama_penerima (log audit), Lapor Kematian, BPJS.

## Aturan nama (satu sumber)
`namaPadaRekening(nama_rekening) ?? nama` dari `_shared/namaRekening.ts` (sudah tayang): dipakai bila berisi huruf, spasi
dirapikan; selain itu nama penerima. Server yang memilih; layar hanya menampilkan.

## Tahap

### Tahap 1 - Migrasi `20261225xxxxxx_lapor_retur_nama_rekening.sql`
```sql
alter table public.lapor_retur add column nama_rekening text not null check (btrim(nama_rekening) <> '');
```
- Aman karena tabel kosong (bila saat diterapkan ternyata sudah ada baris -> BERHENTI, lapor user; jangan isi otomatis).
- Tanpa default: setiap penyimpanan wajib mengisinya (kalau lupa, database menolak, tidak diam-diam kosong).
- Rollback (selama Edge Function lama/baru belum bergantung): `alter table public.lapor_retur drop column nama_rekening;`
- Tes: lapor-retur-migrasi-pg (kolom ada, kosong/spasi ditolak, null ditolak). Sesuaikan fixture yang menulis langsung ke
  lapor_retur (11 insert di 5 berkas: lapor-retur-migrasi-pg, proses-retur-migrasi-pg, server-lapor-kematian, server-proses-retur,
  server-retur-bulanan).

### Tahap 2 - Server
laporRetur.ts:
- periksaKelayakan + daftarReturWilayahSaya: ikut `select nama_rekening`; nama tampil = aturan nama (T1, T2).
- isianDari: `nama` = nama rekening, tambah `namaPenerima` = nama penerima (T3, N1).
- simpan: insert `nama_rekening` = isian.nama; `nama_penerima` tetap; GAS folder TETAP `isian.namaPenerima` (N3); pesan sukses pakai nama rekening.
- ubah/perbarui laporan: nama_rekening TIDAK diubah (sama seperti nama_penerima sekarang = potret saat lapor); folder Drive tetap lama.nama_penerima.
- daftarLaporReturSaya: `nama` = l.nama_rekening, tambah `namaPenerima` = l.nama_penerima.
prosesRetur.ts:
- daftar proses, rekap, daftar tolak (ditolak.push nama): `l.nama_rekening`; urutan rekap `order by l.kecamatan, l.nama_rekening, l.id`.
- riwayat_edit.nama_penerima TETAP nama penerima (audit).
Tes server (server-lapor-retur, server-proses-retur): nama rekening beda dari nama -> semua tampilan memakai nama rekening;
nama rekening angka/kosong -> nama penerima; folder GAS tetap nama penerima; riwayat_edit tetap nama penerima.

### Tahap 3 - Layar
- app-lapor-retur.js: kotak baca "Nama pada Rekening" + keterangan kecil "Nama penerima (KTP): ..." bila berbeda (N1);
  isian awal "Nama pada Rekening *" = sumber.nama (kini nama rekening) (T4); judul kolom tabel T1 "Nama pada Rekening".
- app-proses-retur.js: kolom "Penerima" tetap, isi nama rekening (dari server); tidak ada perubahan lain.
- app-proses-retur-excel.js: rekap "NAMA PENERIMA" -> "NAMA PADA REKENING"; bendahara "NAMA PENERIMA" -> "NAMA PADA REKENING" (N4).
- Tes: proses-retur-excel (judul), layar lapor-retur.mjs + proses-retur.mjs (nama rekening tampil, keterangan KTP muncul bila beda).
- Bila ada kelas Tailwind baru -> npm run build:css + naikkan ?v= CSS.

### Tahap 4 - Tinjau & uji
- Uji mutasi (balik ke nama penerima di tiap titik T1-T6; folder GAS ikut nama rekening; riwayat ikut nama rekening) -> harus tertangkap.
- Suite penuh + tes layar terkait (lapor-retur, proses-retur, retur-bulanan, retur-kematian).
- index.html tetap <= 3.561 baris; app-transaksi.js / app-core.js tidak disentuh selain penanda ?v=.

### Tahap 5 - Tayang (izin TERPISAH per langkah)
1. commit lokal
2. terapkan migrasi ke produksi (cek dulu lapor_retur masih 0 baris) - HARUS SEBELUM api
3. deploy api v165 -> v166
4. naikkan ?v= skrip (dan CSS bila berubah), commit, push main
5. deploy Worker
6. cek situs + log; memori diperbarui

## Catatan tinjauan menyeluruh (2026-12-24, sebelum commit)
- Regresi ditemukan & diperbaiki: pencarian layar Proses Retur dulu memakai nama penerima; sesudah nama tampil = nama rekening, nama KTP
  tak bisa dicari. daftarProsesRetur kini juga mengirim `namaPenerima`, dan pencarian memuat nama rekening ATAU nama KTP (sama dgn Lapor Retur).
- Kopling rilis: api LAMA (v165) menyimpan laporan TANPA nama_rekening -> setelah migrasi, simpan dari api lama ditolak database.
  Aman saat ini karena retur_bulan = 0 (belum ada bulan diimpor -> simpan ditolak lebih awal), tetap: deploy api SEGERA setelah migrasi.
  Bila api dikembalikan ke v165, kolom harus di-drop juga (dicatat di kepala migrasi).
- Tidak diubah (di luar keputusan): returCocok (import Retur Bulanan) mencocokkan nama bank dgn nama rekening ATAU nama penerima (longgar,
  benar), dan "pemilik rekening" memakai `namaRekening || nama` tanpa cek huruf; produksi 0 nama rekening tanpa huruf -> tidak berdampak.
