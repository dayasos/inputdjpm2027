-- Realisasi DJPM (2026-12-24). Rencana: plans/plan-realisasi.md (Tahap A1, bagian 6.1).
--
-- Latar: menu "Pembayaran" > tab "Realisasi" > "Realisasi DJPM" (khusus Admin Utama) mengimpor Excel realisasi transfer dari Bank Sumut,
-- SATU BERKAS = SATU LAYANAN untuk satu bulan. Berkas dibaca di browser; server mencocokkan nomor rekening ke data_detail tahun aktif lalu
-- menyimpan hasilnya di sini. Migrasi ini hanya menyiapkan TABEL-nya; aturan alurnya dijaga server (domains/realisasi.ts, Tahap A2).
--
-- Keputusan desain:
--  * KEPALA (realisasi_djpm) = satu baris per (tahun, bulan, layanan). Import ulang bulan+layanan yang sama MENGGANTI (hapus lalu tulis
--    dalam satu transaksi, R5); unique (tahun, bulan, layanan) menjadi pagar bila dua admin menyimpan bersamaan.
--  * BARIS (realisasi_djpm_baris) = salinan isi berkas bank + hasil pencocokan SAAT DISIMPAN (nama, NIK, layanan, kecamatan, kelurahan
--    penerima). Realisasi bulan lalu tidak berubah bila data penerima diedit kemudian; sama dengan retur_bulan_baris / pembayaran_baris.
--    TIDAK ada foreign key ke data_detail / penerima (tabel dipartisi per tahun dan barisnya bisa diganti); jejaknya hanya informasi.
--  * Tiga hasil pencocokan: COCOK (rekening milik penerima 2027 berlayanan sama dengan berkas), LAYANAN BERBEDA (rekening milik penerima
--    2027 berlayanan lain; tetap dihitung pada layanan berkas, R4), TIDAK DITEMUKAN (rekening tidak ada di data 2027, termasuk baris retur
--    ke kas Dinsos; disimpan terpisah dan tidak dihitung sebagai realisasi penerima, R3).
--  * Pemeriksa total (R2): total_berkas (angka di akhir berkas bank) harus SAMA dengan total_terbaca (jumlah semua baris yang terbaca);
--    NULL = berkas tanpa baris total (server meminta konfirmasi). Dijaga juga di database oleh batasan realisasi_djpm_total_sama.
--  * Batasan penjaga di database (jaring pengaman; aturan lengkapnya tetap di server dan diuji di sana):
--      - baris TIDAK DITEMUKAN tidak boleh membawa data orang lain (pola retur_bulan_baris_tak_cocok_kosong);
--      - baris COCOK / LAYANAN BERBEDA wajib memuat penerima (data_detail_id, kecuali dari_usulan) dengan NIK 16 digit, nama, dan layanan penerima;
--      - tanda nama_berbeda hanya berarti untuk baris yang punya penerima;
--      - jumlah > 0, urutan > 0; nomor rekening tidak kosong.
--    Jenis tanda (ganda_di_berkas, beda_tarif, nama_berbeda) hanya informasi untuk layar dan Excel.
--  * dari_usulan (keputusan R11): rekening yang tidak dikenali di data penerima SEKARANG dicari juga di daftar Pembayaran DJPM bulan itu
--    (salinan beku yang dikirim ke bank); bila tepat satu ketemu, baris dikenali dari salinan itu dan ditandai dari_usulan. data_detail_id
--    baris seperti itu boleh kosong (penerimanya bisa sudah diarsip/dihapus), tetapi NIK 16 digit, nama, dan layanan tetap wajib.
--  * unique (realisasi_id, urutan) sekaligus menjadi indeks pencarian baris per realisasi, jadi indeks (realisasi_id) tersendiri tidak dibuat.
--    Satu-satunya indeks tambahan: NIK (sebagian, hanya baris bernik) untuk pembanding dengan daftar Pembayaran lewat NIK.
--
-- AMAN & IDEMPOTEN (boleh dijalankan ulang). Seluruh berkas dijalankan sebagai SATU transaksi. Hanya MENAMBAH 2 tabel dan 1 indeks;
-- tidak ada tabel, kolom, atau data yang diubah/dihapus. RLS aktif tanpa policy + hak anon/authenticated dicabut (pola tabel retur lain):
-- hanya Edge Function (kunci layanan) yang boleh membaca/menulis.
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang memakai tabel ini. Prasyarat: tabel akun.
-- Membatalkan (hanya selama tabel belum berisi data):
--   drop table public.realisasi_djpm_baris, public.realisasi_djpm;

-- 1. Kepala: satu baris per (tahun, bulan, layanan).
create table if not exists public.realisasi_djpm (
  id                  bigint      generated always as identity primary key,
  tahun               integer     not null default 2027,
  bulan               text        not null check (bulan in (
                        'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
                        'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER')),
  layanan             text        not null check (layanan <> ''),
  tanggal_cair        date        not null,
  nama_berkas         text        not null default '',
  total_berkas        bigint      check (total_berkas > 0),
  total_terbaca       bigint      not null check (total_terbaca > 0),
  jumlah_baris        integer     not null check (jumlah_baris > 0),
  -- Akun boleh dihapus kemudian; realisasi tetap ada.
  dibuat_oleh_akun_id uuid        references public.akun(id) on delete set null,
  dibuat_oleh         text        not null default '',
  dibuat_at           timestamptz not null default now(),
  unique (tahun, bulan, layanan),
  constraint realisasi_djpm_total_sama check (total_berkas is null or total_berkas = total_terbaca)
);

-- 2. Baris: salinan isi berkas bank + hasil pencocokan saat disimpan.
create table if not exists public.realisasi_djpm_baris (
  id                bigint      generated always as identity primary key,
  realisasi_id      bigint      not null references public.realisasi_djpm(id) on delete cascade,
  urutan            integer     not null check (urutan > 0),
  -- Dua nilai asli dari berkas bank + jumlah.
  nomor_rekening    text        not null check (nomor_rekening <> ''),
  nama_bank         text        not null default '',
  jumlah            bigint      not null check (jumlah > 0),
  hasil             text        not null check (hasil in ('COCOK', 'LAYANAN BERBEDA', 'TIDAK DITEMUKAN')),
  -- Salinan data penerima; hanya terisi untuk COCOK / LAYANAN BERBEDA.
  data_detail_id    bigint,
  penerima_id       bigint,
  nik               text        not null default '',
  nama              text        not null default '',
  layanan_penerima  text        not null default '',
  kecamatan         text        not null default '',
  kelurahan         text        not null default '',
  -- Tanda informasi untuk layar dan Excel.
  ganda_di_berkas   boolean     not null default false,
  beda_tarif        boolean     not null default false,
  nama_berbeda      boolean     not null default false,
  -- Dikenali dari daftar Pembayaran DJPM bulan itu, bukan dari data penerima sekarang (R11).
  dari_usulan       boolean     not null default false,
  unique (realisasi_id, urutan),
  -- Data orang lain tidak boleh menempel pada baris yang tidak ditemukan.
  constraint realisasi_djpm_baris_tak_ditemukan_kosong check (
    hasil <> 'TIDAK DITEMUKAN'
    or (data_detail_id is null and penerima_id is null and nik = '' and nama = '' and layanan_penerima = ''
        and kecamatan = '' and kelurahan = '' and not nama_berbeda and not dari_usulan)),
  -- Baris yang dikenali wajib memuat penerimanya secara lengkap.
  constraint realisasi_djpm_baris_dikenali_lengkap check (
    hasil = 'TIDAK DITEMUKAN'
    or ((data_detail_id is not null or dari_usulan) and nik ~ '^[0-9]{16}$' and nama <> '' and layanan_penerima <> ''))
);
create index if not exists realisasi_djpm_baris_nik_idx
  on public.realisasi_djpm_baris (nik) where nik <> '';

-- 3. Keamanan: hanya Edge Function (kunci layanan) yang boleh membaca/menulis.
alter table public.realisasi_djpm       enable row level security;
alter table public.realisasi_djpm_baris enable row level security;
revoke all on table public.realisasi_djpm, public.realisasi_djpm_baris from anon, authenticated;
