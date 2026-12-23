-- Lapor Kematian & Tidak Aktif (2026-12-23). Rencana: plans/plan-lapor-kematian.md (Tahap 1, bagian 7).
--
-- Latar: tab ke-3 di halaman Retur & Kematian. Petugas melaporkan penerima yang meninggal dunia / tidak aktif; laporan langsung mengubah
-- data_detail.status + tgl_status (satu transaksi, di server). Tabel riwayat `status_penerima_laporan` SUDAH ADA (dibuat oleh
-- 20261011100000_retur_terintegrasi.sql dan sengaja dipertahankan oleh 20261031120000_hapus_tabel_retur_terintegrasi.sql), 0 baris
-- per 2026-12-23. Migrasi ini hanya MENAMBAH kolom dan indeks:
--  * penerima_id      : pencocokan "laporan terakhir" per penerima (tambalan T-1: baris data_detail yang dibuat ulang tidak boleh kembali
--                       AKTIF diam-diam). Lebih tahan dari NIK (NIK bisa dikoreksi lewat Detail > Edit).
--  * pelapor_username, pelapor_role : siapa yang menekan Kirim (nama_pelapor diketik bebas).
--  * kode_berkas, folder_drive_id   : dokumen di Google Drive (pola Lapor Retur): berkas bernama DOKUMEN_<kode>, dibuang tepat bila simpan gagal.
--  * dibuat_oleh_akun_id: foreign key ke akun diubah menjadi ON DELETE SET NULL (sebelumnya tanpa aksi = akun yang pernah melapor tidak bisa
--                       dihapus). Username/peran tetap tersimpan sebagai teks.
--
-- AMAN & IDEMPOTEN: tabel kosong; tidak menyentuh tabel lain. RLS tetap aktif tanpa policy; hak anon/authenticated dicabut (hanya Edge Function).
-- URUTAN RILIS: terapkan SEBELUM men-deploy Edge Function yang memakai kolom ini.
-- Membatalkan (selama belum berisi data):
--   drop index if exists public.ix_status_laporan_penerima;
--   alter table public.status_penerima_laporan drop column if exists penerima_id, drop column if exists pelapor_username,
--     drop column if exists pelapor_role, drop column if exists kode_berkas, drop column if exists folder_drive_id;

alter table public.status_penerima_laporan
  add column if not exists penerima_id      bigint,
  add column if not exists pelapor_username text not null default '',
  add column if not exists pelapor_role     text not null default '',
  add column if not exists kode_berkas      text,
  add column if not exists folder_drive_id  text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'status_penerima_laporan_kode_berkas_check') then
    alter table public.status_penerima_laporan
      add constraint status_penerima_laporan_kode_berkas_check check (kode_berkas is null or kode_berkas ~ '^[A-Z0-9]{8,16}$');
  end if;

  -- FK akun: ganti ke ON DELETE SET NULL (hanya bila masih berbentuk lama).
  if exists (
    select 1 from pg_constraint
    where conname = 'status_penerima_laporan_dibuat_oleh_akun_id_fkey' and confdeltype <> 'n'
  ) then
    alter table public.status_penerima_laporan drop constraint status_penerima_laporan_dibuat_oleh_akun_id_fkey;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'status_penerima_laporan_dibuat_oleh_akun_id_fkey') then
    alter table public.status_penerima_laporan
      add constraint status_penerima_laporan_dibuat_oleh_akun_id_fkey
      foreign key (dibuat_oleh_akun_id) references public.akun(id) on delete set null;
  end if;
end $$;

-- "Laporan terakhir per penerima" (tambalan T-1 dan tombol Aktifkan Kembali). Terakhir = id terbesar (BUKAN dibuat_at: dibuat_at = now() = awal
-- transaksi; id diambil saat INSERT, sesudah baris data_detail penerima itu dikunci, jadi urutan id = urutan sebenarnya).
create index if not exists ix_status_laporan_penerima
  on public.status_penerima_laporan (tahun, penerima_id, id desc);

alter table public.status_penerima_laporan enable row level security;
alter table public.ref_status_laporan      enable row level security;
revoke all on table public.status_penerima_laporan, public.ref_status_laporan from anon, authenticated;
