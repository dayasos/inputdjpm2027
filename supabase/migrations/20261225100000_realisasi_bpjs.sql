-- Realisasi BPJS TK (2026-12-25). Rencana: plans/plan-realisasi-bpjs.md (Tahap B1, bagian 6.1).
--
-- Latar: menu "Pembayaran" > tab "Realisasi" > "Realisasi BPJS TK" (khusus Admin Utama) mengimpor invoice BPJS Ketenagakerjaan
-- (Excel .xls "Detail Iuran Wadah", SATU berkas = SATU bulan). Berkas dibaca di browser; server mencocokkan NIK peserta ke daftar
-- Pembayaran BPJS bulan itu dan ke data penerima tahun aktif, lalu menyimpan hasilnya di sini. Migrasi ini hanya menyiapkan TABEL-nya;
-- aturan alurnya dijaga server (domains/realisasiBpjs.ts, Tahap B2).
--
-- Keputusan desain:
--  * KEPALA (realisasi_bpjs) = satu baris per (tahun, bulan). Import ulang bulan yang sama MENGGANTI (hapus lalu tulis dalam satu
--    transaksi, BR8); unique (tahun, bulan) menjadi pagar bila dua admin menyimpan bersamaan.
--  * BARIS (realisasi_bpjs_baris) = salinan isi invoice + hasil pencocokan SAAT DISIMPAN (nama, layanan, wilayah, umur, status data
--    penerima). Realisasi bulan lalu tidak berubah bila data penerima diedit kemudian; sama dengan realisasi_djpm_baris.
--    TIDAK ada foreign key ke data_detail (tabel dipartisi per tahun dan barisnya bisa diganti); jejaknya hanya informasi.
--  * Tiga hasil pencocokan (lewat NIK, BR6): DIUSULKAN (NIK ada di daftar Pembayaran BPJS bulan itu), TIDAK DIUSULKAN (tidak ada di
--    daftar itu, tetapi ada di data penerima tahun aktif), TIDAK ADA DI 2027 (tidak ada di keduanya).
--  * dibayar (P3, P6, P6a): hanya baris DIUSULKAN / TIDAK DIUSULKAN yang penerimanya tidak berstatus nonaktif sejak sebelum tanggal 1 bulan
--    invoice. TIDAK ADA DI 2027 selalu TIDAK dibayarkan (dan tidak masuk realisasi). Yang tidak dibayarkan tetap disimpan supaya bisa
--    diberitahukan ke BPJS TK. Penilaian status dilakukan SERVER; database hanya menjaga kewajaran isinya:
--      - total_iuran baris = iuran_jht + iuran_jkk + iuran_jkm (pemeriksa salah baca, BR9; invoice tidak punya baris total);
--      - baris TIDAK ADA DI 2027 tidak boleh membawa data orang lain sedikit pun dan tidak boleh dibayar;
--      - baris DIUSULKAN / TIDAK DIUSULKAN wajib memuat penerimanya (data_detail_id, nama, layanan, status data);
--      - tanda ada_di_2026 hanya berarti untuk baris TIDAK ADA DI 2027;
--      - total_dibayar (kepala) tidak boleh melebihi total_iuran (kepala). Kesamaannya dengan isi baris dijaga server dan diuji.
--    Jenis tanda (ganda_di_berkas, nama_berbeda, ada_di_2026) hanya informasi untuk layar dan Excel.
--  * Usia >= 65 TIDAK dipersoalkan (BR2): umur hanya keterangan, tanpa batasan.
--  * unique (realisasi_id, urutan) sekaligus menjadi indeks pencarian baris per realisasi, jadi indeks (realisasi_id) tersendiri tidak
--    dibuat. Indeks NIK belum dibuat (rekap memakai Map di server); ditambah nanti bila fitur lain memerlukannya.
--
-- AMAN & IDEMPOTEN (boleh dijalankan ulang). Seluruh berkas dijalankan sebagai SATU transaksi. Hanya MENAMBAH 2 tabel; tidak ada
-- tabel, kolom, atau data yang diubah/dihapus. RLS aktif tanpa policy + hak anon/authenticated dicabut (pola tabel realisasi_djpm):
-- hanya Edge Function (kunci layanan) yang boleh membaca/menulis.
-- URUTAN RILIS: terapkan migrasi ini SEBELUM men-deploy Edge Function yang memakai tabel ini. Prasyarat: tabel akun.
-- Membatalkan (hanya selama tabel belum berisi data):
--   drop table public.realisasi_bpjs_baris, public.realisasi_bpjs;

-- 1. Kepala: satu baris per (tahun, bulan).
create table if not exists public.realisasi_bpjs (
  id                  bigint      generated always as identity primary key,
  tahun               integer     not null default 2027,
  bulan               text        not null check (bulan in (
                        'JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI',
                        'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER')),
  -- Nama berkas invoice (digabung bila lebih dari satu) dan nomor wadah BPJS dari nama berkas; hanya informasi.
  nama_berkas         text        not null default '',
  nomor_wadah         text        not null default '',
  jumlah_baris        integer     not null check (jumlah_baris > 0),
  -- Total invoice (semua baris) dan bagian yang DIBAYAR (BR5: rupiah = Total Iuran invoice; P3, P6: tanpa yang tidak dibayarkan).
  total_iuran         bigint      not null check (total_iuran > 0),
  total_dibayar       bigint      not null,
  -- Akun boleh dihapus kemudian; realisasi tetap ada.
  dibuat_oleh_akun_id uuid        references public.akun(id) on delete set null,
  dibuat_oleh         text        not null default '',
  dibuat_at           timestamptz not null default now(),
  unique (tahun, bulan),
  constraint realisasi_bpjs_total_dibayar_wajar check (total_dibayar >= 0 and total_dibayar <= total_iuran)
);

-- 2. Baris: salinan isi invoice + hasil pencocokan saat disimpan.
create table if not exists public.realisasi_bpjs_baris (
  id                bigint      generated always as identity primary key,
  realisasi_id      bigint      not null references public.realisasi_bpjs(id) on delete cascade,
  urutan            integer     not null check (urutan > 0),
  -- Isi invoice BPJS TK. NIK selalu 16 digit (pembacaan berkas GAGAL bila tidak, BR9).
  nik               text        not null check (nik ~ '^[0-9]{16}$'),
  nama_bpjs         text        not null default '',
  kode_pekerjaan    text        not null default '',
  paket             text        not null default '',
  bulan_program     integer     not null default 1 check (bulan_program > 0),
  iuran_jht         integer     not null default 0 check (iuran_jht >= 0),
  iuran_jkk         integer     not null check (iuran_jkk >= 0),
  iuran_jkm         integer     not null check (iuran_jkm >= 0),
  total_iuran       integer     not null check (total_iuran > 0),
  -- Gabungan kolom tanda invoice yang terisi (Meninggal Dunia, Klaim, NPW, KUR, Usia); hanya informasi.
  catatan_bpjs      text        not null default '',
  -- Hasil pencocokan + keputusan bayar.
  hasil             text        not null check (hasil in ('DIUSULKAN', 'TIDAK DIUSULKAN', 'TIDAK ADA DI 2027')),
  dibayar           boolean     not null,
  -- Tanggal kejadian status penerima (tgl_status) bila statusnya bukan AKTIF; untuk keterangan (P6, P6a).
  tgl_status        date,
  -- Salinan data penerima tahun aktif; kosong untuk TIDAK ADA DI 2027.
  data_detail_id    bigint,
  nama              text        not null default '',
  layanan           text        not null default '',
  kecamatan         text        not null default '',
  kelurahan         text        not null default '',
  umur              integer,
  status_data       text        not null default '',
  -- Tanda informasi untuk layar dan Excel.
  ganda_di_berkas   boolean     not null default false,
  nama_berbeda      boolean     not null default false,
  ada_di_2026       boolean     not null default false,
  unique (realisasi_id, urutan),
  -- Pemeriksa salah baca per baris (invoice tidak punya baris total).
  constraint realisasi_bpjs_baris_total_sama check (total_iuran = iuran_jht + iuran_jkk + iuran_jkm),
  -- Data orang lain tidak boleh menempel pada baris yang tidak ada di data 2027.
  constraint realisasi_bpjs_baris_tak_ada_kosong check (
    hasil <> 'TIDAK ADA DI 2027'
    or (data_detail_id is null and nama = '' and layanan = '' and kecamatan = '' and kelurahan = ''
        and umur is null and status_data = '' and tgl_status is null and not nama_berbeda)),
  -- Baris yang dikenali wajib memuat penerimanya (termasuk statusnya, yang menentukan dibayar atau tidak).
  constraint realisasi_bpjs_baris_dikenali_lengkap check (
    hasil = 'TIDAK ADA DI 2027'
    or (data_detail_id is not null and nama <> '' and layanan <> '' and status_data <> '')),
  -- Peserta yang tidak ada di data 2027 tidak pernah dibayar; tanda "ada di data 2026" hanya berarti untuk mereka.
  constraint realisasi_bpjs_baris_tak_ada_tidak_dibayar check (hasil <> 'TIDAK ADA DI 2027' or not dibayar),
  constraint realisasi_bpjs_baris_2026 check (not ada_di_2026 or hasil = 'TIDAK ADA DI 2027')
);

-- 3. Keamanan: hanya Edge Function (kunci layanan) yang boleh membaca/menulis.
alter table public.realisasi_bpjs       enable row level security;
alter table public.realisasi_bpjs_baris enable row level security;
revoke all on table public.realisasi_bpjs, public.realisasi_bpjs_baris from anon, authenticated;
