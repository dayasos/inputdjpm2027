-- Proses Retur (2026-12-24). Rencana: plans/plan-proses-retur.md (Tahap 1, bagian 11).
--
-- Latar: tab "Proses Retur" (Admin Utama) menindaklanjuti laporan dari tab Lapor Retur: memproses laporan ke "Perbaikan ke-N" (gelombang),
-- menandainya SUDAH DIBAYARKAN atau KENDALA, dan menyusun daftar untuk bendahara. Migrasi ini hanya menyiapkan TABEL dan KOLOM-nya;
-- aturan alurnya dijaga server (domains/prosesRetur.ts, Tahap 2).
--
-- Keputusan desain:
--  * GELOMBANG ("Perbaikan ke-N") = tabel retur_perbaikan, satu baris per (tahun, bulan, ke). Nomor ke-N dibuat OTOMATIS oleh server
--    (K4); unique (tahun, bulan, ke) menjadi pagar bila dua admin memproses bersamaan.
--  * DAFTAR BEKU = retur_perbaikan_baris: salinan (snapshot) isian untuk bendahara saat laporan diproses (nama pada rekening, NIK, layanan,
--    rekening tujuan, JUMLAH, wilayah). Isinya tidak berubah walau data penerima diubah sesudahnya, sehingga Excel bendahara bisa
--    diunduh ulang dengan isi yang sama. Satu laporan boleh muncul di beberapa gelombang (KENDALA lalu diproses ulang): baris lama tetap
--    sebagai riwayat, ditandai kolom kendala_kemudian.
--  * Daftar beku TIDAK pernah ikut terhapus diam-diam: foreign key ke gelombang dan ke laporan memakai ON DELETE RESTRICT (bukti
--    penyerahan ke bendahara). Menghapus gelombang/laporan yang sudah punya baris harus lewat langkah yang disengaja.
--  * TIDAK ada foreign key ke retur_bulan / retur_bulan_baris: Import Excel menimpa (hapus lalu isi ulang) barisnya; penghubungnya tetap
--    (tahun, bulan, NIK), sama seperti lapor_retur. Larangan Ganti/Hapus Data Retur setelah ada laporan yang diproses dijaga server (K14).
--  * lapor_retur menerima kolom baru: perbaikan_id (gelombang terakhir), kendala, catatan_admin, nilai rekening SEBELUM diproses (untuk
--    Batalkan Proses, K12), serta siapa/kapan status terakhir diubah. perbaikan_ke (sudah ada) tetap dipakai sebagai salinan nomor ke-N.
--  * Batasan penjaga di database (jaring pengaman; aturan lengkapnya tetap di server dan diuji di sana):
--      - perbaikan_id dan perbaikan_ke selalu terisi BERSAMAAN atau kosong BERSAMAAN;
--      - laporan DIPROSES atau SUDAH DIBAYARKAN wajib terhubung ke gelombang;
--      - laporan KENDALA wajib punya alasan kendala (daftar jenis kendala dijaga server, tidak dikunci di database, sama seperti
--        jenis_perbaikan);
--      - gelombang berstatus terkunci wajib punya waktu kunci, dan sebaliknya.
--  * sebelum_nomor_rekening / sebelum_nama_rekening bernilai NULL bila bagian itu TIDAK diubah oleh Proses (mis. jenis NAMA PADA
--    REKENING SALAH tidak menyentuh nomor rekening); NULL berbeda dari teks kosong.
--  * lapor_retur_log.aksi diperluas (superset): LAPOR, UBAH, BATAL, STATUS (sudah ada) + PROSES, BAYAR, KENDALA, BATAL_PROSES, PERBARUI.
--    Semua baris lama tetap sah.
--  * Dua indeks tambahan di luar daftar rencana, karena foreign key tanpa indeks membuat pencarian lambat dan ditandai penasihat
--    Supabase: lapor_retur_perbaikan_idx dan retur_perbaikan_baris_laporan_idx. Indeks (perbaikan_id) pada daftar beku TIDAK dibuat
--    karena sudah tercakup indeks unik (perbaikan_id, laporan_id).
--
-- AMAN & IDEMPOTEN (boleh dijalankan ulang). Seluruh berkas dijalankan sebagai SATU transaksi: bila ada yang gagal, tidak ada yang
-- tersisa setengah jadi. Hanya MENAMBAH 2 tabel, 7 kolom, 3 batasan pada tabel laporan, 3 indeks, dan MEMPERLUAS satu batasan (aksi log); tidak ada tabel,
-- kolom, atau data yang dihapus/diubah. RLS aktif tanpa policy + hak anon/authenticated dicabut (pola tabel retur lain).
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang memakai tabel/kolom ini. Prasyarat: 20261222120000_lapor_retur.sql.
-- Membatalkan (hanya selama kolom/tabel baru belum berisi data):
--   alter table public.lapor_retur
--     drop constraint if exists lapor_retur_perbaikan_konsisten, drop constraint if exists lapor_retur_proses_perlu_gelombang,
--     drop constraint if exists lapor_retur_kendala_wajib,
--     drop column if exists perbaikan_id, drop column if exists kendala, drop column if exists catatan_admin,
--     drop column if exists sebelum_nomor_rekening, drop column if exists sebelum_nama_rekening,
--     drop column if exists status_oleh, drop column if exists status_at;
--   drop index if exists public.lapor_retur_bulan_status_idx;
--   drop table public.retur_perbaikan_baris, public.retur_perbaikan;
--   (batasan aksi log boleh dibiarkan: superset dari yang lama. Indeks lapor_retur_perbaikan_idx ikut terhapus bersama kolom
--   perbaikan_id, dan retur_perbaikan_baris_laporan_idx bersama tabelnya.)

-- 1. Gelombang "Perbaikan ke-N".
create table if not exists public.retur_perbaikan (
  id                  bigint      generated always as identity primary key,
  tahun               integer     not null default 2027,
  bulan               text        not null check (bulan in (
                        'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
                        'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER')),
  ke                  integer     not null check (ke > 0),
  terkunci            boolean     not null default false,
  dikunci_at          timestamptz,
  dikunci_oleh        text        not null default '',
  dibuat_oleh_akun_id uuid        references public.akun(id) on delete set null,
  dibuat_oleh         text        not null default '',
  dibuat_at           timestamptz not null default now(),
  unique (tahun, bulan, ke),
  constraint retur_perbaikan_kunci_konsisten check (terkunci = (dikunci_at is not null))
);

-- 2. Daftar beku untuk bendahara (satu baris per laporan per gelombang).
create table if not exists public.retur_perbaikan_baris (
  id                  bigint      generated always as identity primary key,
  perbaikan_id        bigint      not null references public.retur_perbaikan(id) on delete restrict,
  laporan_id          bigint      not null references public.lapor_retur(id) on delete restrict,
  no                  integer     not null check (no > 0),
  nik                 text        not null check (nik ~ '^[0-9]{16}$'),
  nama_pada_rekening  text        not null check (nama_pada_rekening <> ''),
  layanan             text        not null check (layanan <> ''),
  nomor_rekening      text        not null check (nomor_rekening <> ''),
  jumlah              bigint      not null check (jumlah > 0),
  kecamatan           text        not null check (kecamatan <> ''),
  kelurahan           text        not null default '',
  kendala_kemudian    text        not null default '',
  dibuat_at           timestamptz not null default now(),
  unique (perbaikan_id, laporan_id)
);
create index if not exists retur_perbaikan_baris_laporan_idx
  on public.retur_perbaikan_baris (laporan_id);

-- 3. Kolom baru pada laporan.
alter table public.lapor_retur
  add column if not exists perbaikan_id           bigint references public.retur_perbaikan(id) on delete restrict,
  add column if not exists kendala                text   not null default '',
  add column if not exists catatan_admin          text   not null default '',
  add column if not exists sebelum_nomor_rekening text,
  add column if not exists sebelum_nama_rekening  text,
  add column if not exists status_oleh            text   not null default '',
  add column if not exists status_at              timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'lapor_retur_perbaikan_konsisten' and conrelid = 'public.lapor_retur'::regclass) then
    alter table public.lapor_retur
      add constraint lapor_retur_perbaikan_konsisten check ((perbaikan_id is null) = (perbaikan_ke is null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lapor_retur_proses_perlu_gelombang' and conrelid = 'public.lapor_retur'::regclass) then
    alter table public.lapor_retur
      add constraint lapor_retur_proses_perlu_gelombang check (status not in ('DIPROSES', 'SUDAH DIBAYARKAN') or perbaikan_id is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'lapor_retur_kendala_wajib' and conrelid = 'public.lapor_retur'::regclass) then
    alter table public.lapor_retur
      add constraint lapor_retur_kendala_wajib check (status <> 'KENDALA' or kendala <> '');
  end if;
end $$;

create index if not exists lapor_retur_bulan_status_idx
  on public.lapor_retur (tahun, bulan, status);
create index if not exists lapor_retur_perbaikan_idx
  on public.lapor_retur (perbaikan_id) where perbaikan_id is not null;

-- 4. Aksi log diperluas (superset; semua baris lama tetap sah). Satu transaksi: tidak ada celah tanpa batasan di antara drop dan add.
alter table public.lapor_retur_log drop constraint if exists lapor_retur_log_aksi_check;
alter table public.lapor_retur_log add constraint lapor_retur_log_aksi_check check (aksi in (
  'LAPOR', 'UBAH', 'BATAL', 'STATUS', 'PROSES', 'BAYAR', 'KENDALA', 'BATAL_PROSES', 'PERBARUI'));

-- 5. Keamanan: hanya Edge Function (kunci layanan) yang boleh membaca/menulis.
alter table public.retur_perbaikan       enable row level security;
alter table public.retur_perbaikan_baris enable row level security;
revoke all on table public.retur_perbaikan, public.retur_perbaikan_baris from anon, authenticated;
