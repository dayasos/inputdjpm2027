-- Lapor Retur: simpan NAMA PADA REKENING (2026-12-24). Rencana: plans/plan-retur-nama-rekening.md (Tahap 1).
--
-- Latar: pedoman user 2026-12-24 -- Pembayaran, Realisasi dan Retur memakai NAMA PADA REKENING (data_detail.nama_rekening) sebagai nama
-- acuan. Laporan Retur selama ini hanya menyimpan salinan NAMA PENERIMA (nama_penerima) saat lapor. Kolom baru ini menyimpan salinan
-- nama pada rekening saat lapor (potret, sama seperti kolom salinan lainnya: tidak ikut berubah bila data penerima diubah kemudian).
-- nama_penerima TETAP disimpan (dipakai nama folder Drive berisi KTP dan keterangan di formulir).
--
-- Keputusan desain:
--  * NOT NULL + harus memuat minimal satu karakter bukan-spasi (spasi/tab/baris baru saja ditolak), TANPA nilai bawaan: penyimpanan yang lupa mengisi ditolak database, bukan diam-diam kosong.
--    Isinya ditentukan server (nama rekening bila berisi huruf, selain itu nama penerima -- jadi tidak pernah kosong).
--  * TIDAK ada pengisian otomatis untuk baris lama: saat migrasi ini disusun tabel lapor_retur di produksi KOSONG (0 baris). Bila
--    saat diterapkan ternyata sudah ada baris, perintah ini GAGAL seluruhnya (atomik, tidak mengubah apa pun) -- berhenti dan putuskan
--    pengisian baris lama secara sadar; jangan memaksa dengan nilai bawaan.
--
-- AMAN & IDEMPOTEN. Hanya MENAMBAH 1 kolom pada 1 tabel; tidak menyentuh tabel/indeks/kebijakan lain (RLS dan pencabutan hak
-- anon/authenticated pada tabel ini tetap berlaku untuk kolom baru).
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang menulis/membaca kolom ini. Prasyarat: 20261224120000_proses_retur.sql.
-- PERHATIAN: Edge Function LAMA (sebelum kolom ini) menyimpan laporan TANPA nama_rekening -> selama kolom ini ada, simpan laporan dari
-- fungsi lama DITOLAK database. Jadi: (a) deploy fungsi baru segera sesudah migrasi; (b) bila fungsi dikembalikan ke versi lama, kolom
-- ini juga harus dibatalkan (perintah di bawah; isi kolom ikut hilang, nama_penerima tetap ada).
-- Membatalkan (aman selama Edge Function yang memakai kolom ini belum tayang atau sudah dikembalikan):
--   alter table public.lapor_retur drop column if exists nama_rekening;

alter table public.lapor_retur
  add column if not exists nama_rekening text not null
  constraint lapor_retur_nama_rekening_isi check (nama_rekening ~ '[^[:space:]]');
