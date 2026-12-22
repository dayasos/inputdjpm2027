-- Laporan Retur (2026-12-22). Rencana: plans/plan-lapor-retur.md (Tahap 1).
--
-- Latar: tab "Lapor Retur" (halaman Retur & Kematian) memungkinkan petugas melaporkan penerima yang masuk Data Retur bulan N agar
-- rekeningnya diperbaiki, lengkap dengan Foto KTP dan Foto Buku Rekening. Berkas disimpan di Google Drive (folder privat); tabel ini
-- hanya menyimpan data laporan dan TAUTAN berkasnya.
--
-- Keputusan desain:
--  * Laporan ditautkan ke Data Retur lewat (tahun, bulan, NIK), BUKAN lewat id baris retur_bulan_baris: Import Excel bulan yang sama
--    menimpa (hapus lalu isi ulang) barisnya, sehingga id lama hilang. Karena itu tidak ada foreign key ke retur_bulan_baris.
--  * Tidak ada foreign key ke data_detail (tabel itu dipartisi per tahun dan barisnya bisa diganti); isi penerima adalah SALINAN saat lapor.
--  * Satu laporan AKTIF per (tahun, bulan, NIK): dipaksa indeks unik parsial, supaya dua kiriman bersamaan untuk NIK yang sama
--    tidak mungkin lolos dua-duanya. Laporan berstatus DIBATALKAN tidak dihitung, jadi NIK itu boleh dilaporkan ulang.
--  * Daftar "jenis perbaikan" TIDAK dikunci di database (daftarnya dijaga server, satu sumber kebenaran); database hanya menolak kosong.
--  * Akun boleh dihapus kemudian: pelapor_akun_id menjadi NULL, tetapi username/peran pelapor tetap tersimpan sebagai teks.
--  * Nama SENGAJA "lapor_retur", BUKAN "retur_laporan": nama itu milik tabel modul Retur lama (20261011100000_retur_terintegrasi.sql,
--    dihapus oleh 20261031120000_hapus_tabel_retur_terintegrasi.sql). Memakai nama yang sama berbahaya: langkah "PEMULIHAN" di migrasi
--    hapus itu (menjalankan ulang 20261011...) akan melewati CREATE TABLE lalu menempelkan indeks/FK lama ke tabel baru ini.
--
-- AMAN & IDEMPOTEN. Hanya MENAMBAH 2 tabel dan 3 indeks; tidak menyentuh tabel lain. RLS aktif tanpa policy + hak anon/authenticated
-- dicabut (pola tabel lain): hanya Edge Function yang boleh membaca/menulis.
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang memakai tabel ini.
-- Membatalkan (hanya selama belum berisi data):  drop table public.lapor_retur_log, public.lapor_retur;

create table if not exists public.lapor_retur (
  id                  bigint      generated always as identity primary key,
  tahun               integer     not null default 2027,
  bulan               text        not null check (bulan in (
                        'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
                        'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER')),
  nik                 text        not null check (nik ~ '^[0-9]{16}$'),

  -- Salinan data penerima saat dilaporkan (diambil server dari database, bukan dari kiriman browser).
  data_detail_id      bigint,
  nama_penerima       text        not null check (nama_penerima <> ''),
  layanan             text        not null check (layanan <> ''),
  kecamatan           text        not null check (kecamatan <> ''),
  kelurahan           text        not null default '',
  rekening_lama       text        not null default '',
  nama_rekening_bank  text        not null default '',

  -- Isian pelapor.
  jenis_perbaikan     text        not null check (jenis_perbaikan <> ''),
  rekening_baru       text        not null default '',
  nama_pada_rekening  text        not null check (nama_pada_rekening <> ''),
  no_kontak           text        not null default '',
  keterangan          text        not null default '',
  nama_pelapor        text        not null check (nama_pelapor <> ''),
  jabatan_pelapor     text        not null default '',

  -- Siapa yang melapor. Akun boleh dihapus kemudian; laporan tetap ada.
  pelapor_akun_id     uuid        references public.akun(id) on delete set null,
  pelapor_username    text        not null default '',
  pelapor_role        text        not null default '',

  -- Berkas di Google Drive (tautan/ID dari layanan Drive). Kedua berkas wajib.
  folder_drive_id     text        not null check (folder_drive_id <> ''),
  -- Kode acak per laporan yang menjadi bagian nama berkas di Drive (KTP_<kode>.jpg). Dibutuhkan saat laporan dibatalkan: hanya berkas
  -- bertanda kode ini yang dibuang, berkas laporan lain untuk NIK yang sama tidak tersentuh.
  kode_berkas         text        not null check (kode_berkas ~ '^[A-Z0-9]{8,16}$'),
  berkas_ktp_url      text        not null check (berkas_ktp_url <> ''),
  berkas_buku_url     text        not null check (berkas_buku_url <> ''),

  -- Alur status disiapkan untuk tab admin berikutnya; tahap ini hanya memakai DIUSULKAN dan DIBATALKAN.
  status              text        not null default 'DIUSULKAN' check (status in (
                        'DIUSULKAN', 'DIPROSES', 'KENDALA', 'SUDAH DIBAYARKAN', 'DIBATALKAN')),
  perbaikan_ke        integer     check (perbaikan_ke > 0),

  dibuat_at           timestamptz not null default now(),
  diubah_at           timestamptz not null default now()
);

-- Satu laporan aktif per NIK per bulan (laporan DIBATALKAN tidak dihitung).
create unique index if not exists lapor_retur_aktif_uniq
  on public.lapor_retur (tahun, bulan, nik) where status <> 'DIBATALKAN';
-- Daftar laporan per bulan dan wilayah (dipakai penyaring akses).
create index if not exists lapor_retur_bulan_kec_idx
  on public.lapor_retur (tahun, bulan, kecamatan);
create index if not exists lapor_retur_pelapor_idx
  on public.lapor_retur (pelapor_akun_id);

-- Jejak audit: siapa melakukan apa pada sebuah laporan.
create table if not exists public.lapor_retur_log (
  id          bigint      generated always as identity primary key,
  laporan_id  bigint      not null references public.lapor_retur(id) on delete cascade,
  waktu       timestamptz not null default now(),
  akun_id     uuid        references public.akun(id) on delete set null,
  username    text        not null default '',
  aksi        text        not null check (aksi in ('LAPOR', 'UBAH', 'BATAL', 'STATUS')),
  keterangan  text        not null default ''
);
create index if not exists lapor_retur_log_laporan_idx
  on public.lapor_retur_log (laporan_id);

alter table public.lapor_retur     enable row level security;
alter table public.lapor_retur_log enable row level security;
revoke all on table public.lapor_retur, public.lapor_retur_log from anon, authenticated;
