-- Realisasi BPJS TK (2026-12-25), lanjutan Tahap B1: indeks pencarian per (realisasi, NIK). Rencana: plans/plan-realisasi-bpjs.md (bagian 6.1).
--
-- Latar: daftar 12 bulan (aksi daftarRealisasiBpjs) menghitung "diusulkan tetapi tidak ditagih" dengan anti-join daftar Pembayaran BPJS bulan itu
-- terhadap baris realisasi lewat NIK. Diukur di Postgres (PGlite) dengan 11.400 x 11.400 baris: TANPA indeks ini 34 detik bila statistik tabel
-- belum ada (keadaan tepat sesudah simpan, sebelum autovacuum menganalisis; Postgres memilih nested loop), 30 ms sesudah ANALYZE. Indeks ini membuat
-- kueri cepat TANPA bergantung pada statistik: pencarian (realisasi_id, nik) langsung ke satu baris.
--
-- AMAN & IDEMPOTEN (boleh dijalankan ulang). Hanya MENAMBAH satu indeks; tidak ada tabel, kolom, atau data yang diubah. Ukuran ±0,6 MB per bulan
-- yang diimport (±7 MB setahun penuh). Terapkan SEBELUM men-deploy Edge Function yang memakai aksi daftar (Tahap B6).
-- Membatalkan: drop index if exists public.realisasi_bpjs_baris_realisasi_nik_idx;

create index if not exists realisasi_bpjs_baris_realisasi_nik_idx on public.realisasi_bpjs_baris (realisasi_id, nik);
