-- Realisasi DJPM: baris retur ke rekening kas Dinsos (2026-12-25). Rencana: plans/plan-rekap-pembayaran.md (bagian 10, Tahap R0-a).
--
-- Latar: di berkas Bukti Salur Bank Sumut, transfer yang gagal kembali ke kas Dinsos sebagai SATU baris ("DINSOS MEDAN/RETUR n REK") yang jumlahnya
-- = jumlah retur layanan itu (Rp1.600.000 di Bilal Jenazah = 4 penerima x 400.000). Penerima yang retur TIDAK tercantum sebagai baris penerima
-- (dicek di 16 berkas asli: baris penerima + baris kas = total berkas). Namanya tidak tetap, jadi baris dikenali dari NOMOR REKENING KAS.
--
-- Perubahan:
--  1. Tabel baru realisasi_rekening_kas: nomor rekening kas yang diisi Admin Utama (nomor ASLI tidak ada di repo).
--  2. realisasi_djpm_baris.hasil boleh bernilai 'RETUR' (di samping COCOK / LAYANAN BERBEDA / TIDAK DITEMUKAN). Baris RETUR diperlakukan
--     seperti TIDAK DITEMUKAN pada batasan: tidak boleh membawa data orang, dan tidak wajib memuat penerima.
--     Tiga batasan diganti dengan versi yang LEBIH LONGGAR (tidak ada baris lama yang bisa melanggar): hasil_check,
--     realisasi_djpm_baris_tak_ditemukan_kosong, realisasi_djpm_baris_dikenali_lengkap.
--
-- AMAN & IDEMPOTEN (boleh dijalankan ulang). SATU transaksi. Tidak ada data yang diubah/dihapus (saat disusun: realisasi_djpm_baris = 0 baris).
-- RLS aktif tanpa policy + hak anon/authenticated dicabut (pola tabel realisasi lain). Tidak memakai tabel setelan (supaya tidak memicu sinyal realtime).
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang memakainya.
-- Membatalkan (hanya selama belum ada baris RETUR tersimpan):
--   alter table public.realisasi_djpm_baris drop constraint realisasi_djpm_baris_hasil_check,
--     drop constraint realisasi_djpm_baris_tak_ditemukan_kosong, drop constraint realisasi_djpm_baris_dikenali_lengkap;
--   (lalu pasang kembali tiga batasan semula dari 20261224140000_realisasi_djpm.sql) dan drop table public.realisasi_rekening_kas;

-- 1. Rekening kas Dinsos (tujuan transfer gagal / retur).
create table if not exists public.realisasi_rekening_kas (
  id                 bigint      generated always as identity primary key,
  nomor_rekening     text        not null unique check (nomor_rekening ~ '^[0-9]{10,20}$'),
  keterangan         text        not null default '' check (char_length(keterangan) <= 100),
  -- Akun boleh dihapus kemudian; catatan tetap ada.
  dibuat_oleh_akun_id uuid       references public.akun(id) on delete set null,
  dibuat_oleh        text        not null default '',
  dibuat_at          timestamptz not null default now()
);
alter table public.realisasi_rekening_kas enable row level security;
revoke all on table public.realisasi_rekening_kas from anon, authenticated;

-- 2. Hasil RETUR pada baris realisasi.
alter table public.realisasi_djpm_baris drop constraint if exists realisasi_djpm_baris_hasil_check;
alter table public.realisasi_djpm_baris add constraint realisasi_djpm_baris_hasil_check
  check (hasil in ('COCOK', 'LAYANAN BERBEDA', 'TIDAK DITEMUKAN', 'RETUR'));

alter table public.realisasi_djpm_baris drop constraint if exists realisasi_djpm_baris_tak_ditemukan_kosong;
alter table public.realisasi_djpm_baris add constraint realisasi_djpm_baris_tak_ditemukan_kosong check (
  hasil not in ('TIDAK DITEMUKAN', 'RETUR')
  or (data_detail_id is null and penerima_id is null and nik = '' and nama = '' and layanan_penerima = ''
      and kecamatan = '' and kelurahan = '' and not nama_berbeda and not dari_usulan));

alter table public.realisasi_djpm_baris drop constraint if exists realisasi_djpm_baris_dikenali_lengkap;
alter table public.realisasi_djpm_baris add constraint realisasi_djpm_baris_dikenali_lengkap check (
  hasil in ('TIDAK DITEMUKAN', 'RETUR')
  or ((data_detail_id is not null or dari_usulan) and nik ~ '^[0-9]{16}$' and nama <> '' and layanan_penerima <> ''));
