-- Data retur bulanan (2026-12-21). Rencana: plans/plan-tools-pembayaran-retur.md (T2).
--
-- Latar: Excel retur dari bank hanya berisi nomor rekening + nama. Tools > Retur (khusus Admin Utama) melengkapinya dari data_detail
-- tahun 2027 lalu menyimpannya sebagai data retur bulan N. Satu data retur per bulan; unggah ulang bulan yang sama MENIMPA.
--
-- Isi baris adalah SALINAN saat disimpan: tidak ada foreign key ke data_detail (tabel itu dipartisi per tahun dan barisnya bisa
-- diganti), sehingga data retur bulan N tidak ikut berubah bila Data Detail diedit kemudian.
--
-- Nama tabel sengaja berbeda dari 8 tabel retur_* lama yang dihapus 2026-10-31.
--
-- AMAN & IDEMPOTEN. Hanya MENAMBAH 2 tabel; tidak menyentuh tabel lain. RLS aktif tanpa policy + hak anon/authenticated dicabut
-- (pola tabel lain): hanya Edge Function yang boleh membaca/menulis.
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang memakai tabel ini.
-- Membatalkan (hanya selama belum berisi data):  drop table public.retur_bulan_baris, public.retur_bulan;

create table if not exists public.retur_bulan (
  id                  bigint      generated always as identity primary key,
  tahun               integer     not null default 2027,
  bulan               text        not null check (bulan in (
                        'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
                        'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER')),
  nama_berkas         text        not null default '',
  -- Akun boleh dihapus kemudian; data retur tetap ada.
  dibuat_oleh_akun_id uuid        references public.akun(id) on delete set null,
  dibuat_oleh         text        not null default '',
  dibuat_at           timestamptz not null default now(),
  unique (tahun, bulan)
);

create table if not exists public.retur_bulan_baris (
  id                    bigint  generated always as identity primary key,
  retur_bulan_id        bigint  not null references public.retur_bulan(id) on delete cascade,
  no                    integer not null check (no > 0),
  -- Dua nilai asli dari Excel bank.
  nama_rekening_bank    text    not null default '',
  nomor_rekening        text    not null check (nomor_rekening <> ''),
  hasil_cocok           text    not null check (hasil_cocok in ('COCOK', 'NAMA BERBEDA', 'TIDAK DITEMUKAN')),
  -- Petunjuk untuk baris NAMA BERBEDA: pemilik rekening itu menurut data 2027.
  nama_pemilik_rekening text    not null default '',
  -- Salinan data penerima; hanya terisi untuk baris COCOK.
  data_detail_id        bigint,
  nik                   text    not null default '',
  jenis_kelamin         text    not null default '',
  alamat                text    not null default '',
  layanan               text    not null default '',
  kecamatan             text    not null default '',
  kelurahan             text    not null default '',
  no_kontak             text    not null default '',
  status                text    not null default 'BELUM DIUSULKAN UNTUK PERBAIKAN RETUR',
  unique (retur_bulan_id, no),
  -- Data orang lain tidak boleh menempel pada baris yang tidak cocok.
  constraint retur_bulan_baris_tak_cocok_kosong check (
    hasil_cocok = 'COCOK'
    or (data_detail_id is null and nik = '' and jenis_kelamin = '' and alamat = '' and layanan = ''
        and kecamatan = '' and kelurahan = '' and no_kontak = ''))
);

alter table public.retur_bulan       enable row level security;
alter table public.retur_bulan_baris enable row level security;
revoke all on table public.retur_bulan, public.retur_bulan_baris from anon, authenticated;
