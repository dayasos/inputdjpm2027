// Proses Retur, Tahap 2: aksi server (domains/prosesRetur.ts) di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI. Rencana: plans/plan-proses-retur.md.
// Uji database dilewati bila PGlite tidak tersedia (set PGLITE_DIR). Semua data REKAAN (WARGA SATU..., NIK/rekening berpola 9990...);
// jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/server-proses-retur.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const AKSI = [
  "ringkasanProsesRetur", "daftarProsesRetur", "pratinjauProsesRetur", "prosesLaporRetur", "tandaiKendalaLaporRetur", "tandaiDibayarLaporRetur",
  "batalkanProsesLaporRetur", "ambilPerbaikanRetur", "kunciPerbaikanRetur", "hapusPerbaikanRetur", "rekapProsesRetur",
];
const AKSI_BACA = ["ringkasanProsesRetur", "daftarProsesRetur", "pratinjauProsesRetur", "ambilPerbaikanRetur", "rekapProsesRetur"];

test("kabel: 11 aksi terdaftar di server; Verifikator ditolak gerbang; aksi baca boleh diulang otomatis; hanya Proses/Batalkan Proses menyegarkan data_detail", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  for (const a of AKSI) {
    assert.match(peta, new RegExp("\\b" + a + ","), a);
    assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", a), true, a);
  }
  const jembatan = baca("public/js/api-bridge.js");
  const daftarBaca = jembatan.slice(jembatan.indexOf("const AKSI_BACA_AMAN_DIRETRY"));
  for (const a of AKSI_BACA) assert.match(daftarBaca, new RegExp("'" + a + "'"), a);
  for (const a of AKSI.filter((x) => !AKSI_BACA.includes(x))) assert.doesNotMatch(daftarBaca.slice(0, daftarBaca.indexOf("]);")), new RegExp("'" + a + "'"), a + " tidak boleh diulang otomatis");
  const inval = jembatan.slice(jembatan.indexOf("const MUTATION_INVALIDATIONS"), jembatan.indexOf("const AKSI_BACA_AMAN_DIRETRY"));
  assert.match(inval, /prosesLaporRetur: \['data_detail'\]/);
  assert.match(inval, /batalkanProsesLaporRetur: \['data_detail'\]/);
});

test("satu sumber rumus: Pembayaran dan Proses Retur memakai _shared/nominalLayanan.ts (tidak ada salinan)", async () => {
  const pem = baca("supabase/functions/api/domains/pembayaran.ts");
  const pro = baca("supabase/functions/api/domains/prosesRetur.ts");
  assert.match(pem, /import \{ hitungKompensasi \} from "\.\.\/_shared\/nominalLayanan\.ts"/);
  assert.doesNotMatch(pem, /function hitungKompensasi/);
  assert.match(pro, /import \{ nominalDiterimaPerLayanan \} from "\.\.\/_shared\/nominalLayanan\.ts"/);
  assert.doesNotMatch(pro, /416800|316800|616800|366800/);
  const m = await muatServer("supabase/functions/api/_shared/nominalLayanan.ts");
  const harapan = { "BILAL JENAZAH": 400000, "GURU MAGHRIB MENGAJI": 600000, "PENGGALI KUBUR": 350000, "IMAM MASJID": 300000, "USTADZ": 300000, "": 300000 };
  for (const [lay, nilai] of Object.entries(harapan)) {
    assert.equal(m.nominalDiterimaPerLayanan(lay), nilai, lay);
    assert.equal(m.nominalDiterimaPerLayanan(" " + lay.toLowerCase() + " "), nilai, lay + " (huruf kecil/spasi)");
    // sama dengan "jumlah diterima" rumus Pembayaran untuk SEMUA umur
    for (const umur of [18, 40, 64, 65, 66, 90]) assert.equal(m.hitungKompensasi(lay, umur).diterima, nilai, `${lay} umur ${umur}`);
  }
});

const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/prosesRetur.ts") : null;

const U = "00000000-0000-0000-0000-0000000000a1";   // Admin Utama
const K1 = "00000000-0000-0000-0000-0000000000a2";  // Kecamatan
const KM = "00000000-0000-0000-0000-0000000000a4";  // Kemenag
const MU = "00000000-0000-0000-0000-0000000000a5";  // MUI
const [A, B, C, D, E, F, G] = ["01", "02", "03", "04", "05", "06", "07"].map((x) => "99900000000000" + x);
const REK = (n) => "999000000000" + String(n).padStart(2, "0");   // 14 digit: 99900000000001 dst.
const SEMUA_NIK = [A, B, C, D, E, F, G];

/**
 * Penerima (nama rekening = nama di bank kecuali dicatat):
 *  A WARGA SATU  BILAL JENAZAH         umur 40  rek 01     B WARGA DUA   IMAM MASJID   umur 70  rek 02 (nama rek "WARGA DUA")
 *  C WARGA TIGA  GURU MAGHRIB MENGAJI  umur 45  rek 03     D WARGA EMPAT PENGGALI KUBUR umur 66 rek 04
 *  E WARGA LIMA  BILAL JENAZAH         umur 50  rek 05     F WARGA ENAM  IMAM (hanya MARET) rek 06
 *  G WARGA TUJUH IMAM MASJID           umur 30  rek 07
 * Data Retur FEBRUARI: A..E dan G (COCOK) + satu NAMA BERBEDA. MARET: F.
 * Laporan (id berurutan): 1 A REKENING SALAH ->91 | 2 B GANTI NOMOR ->92 | 3 C DORMAN (nama koreksi) | 4 D NAMA SALAH (nama koreksi)
 *  5 E REKENING SALAH ->06 (rekening milik F: ganda) | 6 G GANTI NOMOR ->91 (sama dengan laporan 1)
 */
async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null, nama_lengkap text, jabatan text, nomor_hp text);
    insert into akun values ('${U}','utama','ADMIN UJI','KEPALA','0811'), ('${K1}','kec1','PETUGAS SATU','OPERATOR','0812'),
      ('${KM}','kem','PETUGAS KEMENAG','STAF','0814'), ('${MU}','mui','PETUGAS MUI','STAF','0815');
    create table penerima (
      id bigint not null, tahun int not null, nama text not null, nik text not null, layanan text not null, kecamatan text not null, kelurahan text,
      nama_rekening text, nomor_rekening text not null, umur int, diperbarui_at timestamptz not null default now(), primary key (id, tahun));
    create unique index uq_penerima_rekening on penerima (tahun, nomor_rekening);
    create table data_detail (
      id bigint not null, tahun int not null, penerima_id bigint not null, nama text not null, nik text not null, layanan text not null, kecamatan text not null,
      kelurahan text, tempat_tugas text, no_kontak text, nama_rekening text, nomor_rekening text, umur int, status text not null default 'AKTIF',
      diperbarui_at timestamptz not null default now(), primary key (id, tahun));
    create table riwayat_edit (id bigserial primary key, waktu timestamptz not null default now(), editor_username text not null, editor_role text not null,
      penerima_id bigint, tahun int, nomor_baris_sheet int, nama_penerima text, kolom_diubah text not null, sebelum text, sesudah text);
    create table pembayaran_batch (id bigserial primary key, tahun int not null, bulan text not null, jenis text not null);
    insert into penerima (id, tahun, nama, nik, layanan, kecamatan, kelurahan, nama_rekening, nomor_rekening, umur) values
      (1, 2027, 'WARGA SATU',  '${A}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU', 'WARGA SATU',  '${REK(1)}', 40),
      (2, 2027, 'WARGA DUA',   '${B}', 'IMAM MASJID',          'MEDAN AREA',  'KEL SATU', 'WARGA DUA',   '${REK(2)}', 70),
      (3, 2027, 'WARGA TIGA',  '${C}', 'GURU MAGHRIB MENGAJI', 'MEDAN DENAI', 'KEL DUA',  'WARGA TIGA',  '${REK(3)}', 45),
      (4, 2027, 'WARGA EMPAT', '${D}', 'PENGGALI KUBUR',       'MEDAN AREA',  'KEL SATU', 'WARGA EMPAT', '${REK(4)}', 66),
      (5, 2027, 'WARGA LIMA',  '${E}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU', 'WARGA LIMA',  '${REK(5)}', 50),
      (6, 2027, 'WARGA ENAM',  '${F}', 'IMAM MASJID',          'MEDAN AREA',  'KEL SATU', 'WARGA ENAM',  '${REK(6)}', 35),
      (7, 2027, 'WARGA TUJUH', '${G}', 'IMAM MASJID',          'MEDAN DENAI', 'KEL DUA',  'WARGA TUJUH', '${REK(7)}', 30),
      (8, 2026, 'WARGA LAMA',  '${A}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU', 'LAMA',        '99900000000099', 40);
    insert into data_detail (id, tahun, penerima_id, nama, nik, layanan, kecamatan, kelurahan, tempat_tugas, no_kontak, nama_rekening, nomor_rekening, umur)
      select id, tahun, id, nama, nik, layanan, kecamatan, kelurahan, 'MASJID ' || id, '0811', nama_rekening, nomor_rekening, umur from penerima where tahun = 2027;
  `);
  await pg.exec(baca("supabase/migrations/20261221230000_retur_bulanan.sql"));
  await pg.exec(baca("supabase/migrations/20261222120000_lapor_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261224120000_proses_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261224150000_lapor_retur_nama_rekening.sql"));   // nama pada rekening (potret saat lapor)
  await pg.exec(`
    insert into retur_bulan (tahun, bulan, nama_berkas) values (2027, 'FEBRUARI', 'f.xlsx'), (2027, 'MARET', 'm.xlsx');
    insert into retur_bulan_baris (retur_bulan_id, no, nama_rekening_bank, nomor_rekening, hasil_cocok, nik, layanan, kecamatan, kelurahan) values
      (1, 1, 'WARGA SATU BANK',  '${REK(1)}', 'COCOK', '${A}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU'),
      (1, 2, 'WARGA DUA BANK',   '${REK(2)}', 'COCOK', '${B}', 'IMAM MASJID',          'MEDAN AREA',  'KEL SATU'),
      (1, 3, 'WARGA TIGA BANK',  '${REK(3)}', 'COCOK', '${C}', 'GURU MAGHRIB MENGAJI', 'MEDAN DENAI', 'KEL DUA'),
      (1, 4, 'WARGA EMPAT BANK', '${REK(4)}', 'COCOK', '${D}', 'PENGGALI KUBUR',       'MEDAN AREA',  'KEL SATU'),
      (1, 5, 'WARGA LIMA BANK',  '${REK(5)}', 'COCOK', '${E}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU'),
      (1, 6, 'ORANG LAIN',       '99900000000088', 'NAMA BERBEDA', '', '', '', ''),
      (1, 7, 'WARGA TUJUH BANK', '${REK(7)}', 'COCOK', '${G}', 'IMAM MASJID',          'MEDAN DENAI', 'KEL DUA'),
      (2, 1, 'WARGA ENAM BANK',  '${REK(6)}', 'COCOK', '${F}', 'IMAM MASJID',          'MEDAN AREA',  'KEL SATU');
  `);
  let urut = 0;
  const tambah = async (nik, jenis, rb, namaPada, bulan = "FEBRUARI") => {
    const d = (await pg.query("select * from data_detail where tahun = 2027 and nik = $1", [nik])).rows[0];
    await pg.query(
      `insert into lapor_retur (tahun, bulan, nik, data_detail_id, nama_penerima, nama_rekening, layanan, kecamatan, kelurahan, rekening_lama, nama_rekening_bank,
         jenis_perbaikan, rekening_baru, nama_pada_rekening, no_kontak, keterangan, nama_pelapor, jabatan_pelapor, pelapor_akun_id, pelapor_username,
         pelapor_role, folder_drive_id, kode_berkas, berkas_ktp_url, berkas_buku_url, status)
       values (2027, $1, $2, $3, $4, $15, $5, $6, $7, $8, $9, $10, $11, $12, '0811', 'uji', 'PETUGAS UJI', 'OPERATOR', $13, 'kec1', 'KECAMATAN', 'FOLDER-X',
         $14, 'https://drive.example/ktp', 'https://drive.example/buku', 'DIUSULKAN')`,
      [bulan, nik, d.id, d.nama, d.layanan, d.kecamatan, d.kelurahan, d.nomor_rekening, d.nama + " BANK", jenis, rb, namaPada, K1, "KODE" + String(++urut).padStart(8, "0"), d.nama_rekening || d.nama],
    );
  };
  await tambah(A, "REKENING SALAH", REK(91), "WARGA SATU");
  await tambah(B, "GANTI NOMOR REKENING", REK(92), "WARGA DUA");
  await tambah(C, "DORMAN ATAU AKTIVASI REKENING", "", "WARGA TIGA KOREKSI");
  await tambah(D, "NAMA PADA REKENING SALAH", "", "WARGA EMPAT BENAR");
  await tambah(E, "REKENING SALAH", REK(6), "WARGA LIMA");
  await tambah(G, "GANTI NOMOR REKENING", REK(91), "WARGA TUJUH");
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = {
    utama: { akunId: U, username: "utama", role: "UTAMA", kecamatan: "", userId: "ADMIN UTAMA" },
    kec1: { akunId: K1, username: "kec1", role: "KECAMATAN", kecamatan: "MEDAN AREA", userId: "KEC MEDAN AREA" },
    kem: { akunId: KM, username: "kem", role: "GURU MAGHRIB MENGAJI", kecamatan: "", userId: "GMM" },
    mui: { akunId: MU, username: "mui", role: "MUI", kecamatan: "", userId: "MUI" },
    verif: { akunId: U, username: "v", role: "VERIFIKATOR", kecamatan: "", userId: "V" },
    asing: { akunId: U, username: "x", role: "PERAN ASING", kecamatan: "", userId: "X" },
  };
  return { pg, tambah };
}

const proses = (ids, tujuan = { mode: "BARU" }, kf = {}, bulan = "FEBRUARI", tk = "utama") => S.prosesLaporRetur(tk, bulan, ids, tujuan, kf);
const baris = async (pg, sql, p = []) => (await pg.query(sql, p)).rows;
const satu = async (pg, sql, p = []) => (await pg.query(sql, p)).rows[0];
const pen = (pg, nik) => satu(pg, "select * from penerima where tahun = 2027 and nik = $1", [nik]);
const det = (pg, nik) => satu(pg, "select * from data_detail where tahun = 2027 and nik = $1", [nik]);
const lap = (pg, id) => satu(pg, "select * from lapor_retur where id = $1", [id]);
const jumlah = async (pg, t) => Number((await satu(pg, `select count(*)::int n from ${t}`)).n);
const SEMUA_TABEL = ["penerima", "data_detail", "riwayat_edit", "lapor_retur", "lapor_retur_log", "retur_perbaikan", "retur_perbaikan_baris"];
async function foto(pg) {
  const hasil = {};
  for (const t of SEMUA_TABEL) hasil[t] = JSON.stringify(await baris(pg, `select * from ${t} order by 1, 2`));
  return hasil;
}
/** Tangkap console.log/error selama fn berjalan; dipakai memastikan log server tidak memuat NIK/nama/rekening. */
async function tangkapLog(fn) {
  const asli = { log: console.log, error: console.error };
  const baris = [];
  console.log = (...a) => baris.push(a.join(" "));
  console.error = (...a) => baris.push(a.join(" "));
  try { await fn(); } finally { console.log = asli.log; console.error = asli.error; }
  return baris;
}
const tanpaDataPribadi = (log) => {
  const gabung = log.join("\n");
  assert.doesNotMatch(gabung, /9990000000/, "NIK/rekening bocor ke log: " + gabung);
  assert.doesNotMatch(gabung, /WARGA/i, "nama bocor ke log: " + gabung);
};

test("peran: Kecamatan, Kemenag, MUI, Verifikator, peran asing, dan tanpa sesi ditolak di SEMUA aksi tanpa menulis apa pun", opsi, async () => {
  const { pg } = await siapkan();
  const sebelum = await foto(pg);
  for (const tk of ["kec1", "kem", "mui", "verif", "asing", "tidak-ada", ""]) {
    const hasil = [
      await S.ringkasanProsesRetur(tk), await S.daftarProsesRetur(tk, "FEBRUARI"), await S.pratinjauProsesRetur(tk, "FEBRUARI", [1], { mode: "BARU" }, {}),
      await S.prosesLaporRetur(tk, "FEBRUARI", [1], { mode: "BARU" }, {}), await S.tandaiKendalaLaporRetur(tk, "FEBRUARI", [1], "BERKAS TIDAK SESUAI", ""),
      await S.tandaiDibayarLaporRetur(tk, "FEBRUARI", [1], null), await S.batalkanProsesLaporRetur(tk, 1, "alasan cukup panjang"),
      await S.ambilPerbaikanRetur(tk, 1), await S.kunciPerbaikanRetur(tk, 1), await S.hapusPerbaikanRetur(tk, 1), await S.rekapProsesRetur(tk, "FEBRUARI"),
    ];
    assert.equal(hasil.length, AKSI.length);
    for (const r of hasil) {
      assert.equal(r.sukses, false, tk);
      for (const k of ["laporan", "gelombang", "bulan", "baris", "ditolak", "diproses", "belumDiusulkan"]) assert.equal(r[k], undefined, `${tk}: ${k}`);
    }
  }
  assert.match((await S.ringkasanProsesRetur("kec1")).pesan, /hanya untuk Admin Utama/);
  assert.deepEqual(await foto(pg), sebelum);
});

test("ringkasan + daftar (hanya baca): angka per bulan, peringatan nol untuk keadaan normal, semua laporan terlihat Admin Utama", opsi, async () => {
  const { pg } = await siapkan();
  const sebelum = await foto(pg);
  const r = await S.ringkasanProsesRetur("utama");
  assert.equal(r.sukses, true);
  assert.deepEqual(r.bulan.map((x) => x.bulan), ["FEBRUARI", "MARET"]);
  const feb = r.bulan[0];
  assert.deepEqual(
    { total: feb.total, cocok: feb.cocok, namaBerbeda: feb.namaBerbeda, tidakDitemukan: feb.tidakDitemukan, belumDiusulkan: feb.belumDiusulkan, diusulkan: feb.diusulkan, diproses: feb.diproses, gel: feb.jumlahGelombang, bayar: feb.totalDibayarkan },
    { total: 7, cocok: 6, namaBerbeda: 1, tidakDitemukan: 0, belumDiusulkan: 0, diusulkan: 6, diproses: 0, gel: 0, bayar: 0 },
  );
  assert.equal(r.bulan[1].belumDiusulkan, 1);
  assert.deepEqual(r.kendala.sebelumProses, ["BERKAS TIDAK SESUAI", "LAINNYA"]);
  assert.deepEqual(r.kendala.sesudahProses, ["REKENING DALAM STATUS TUTUP", "REKENING DALAM STATUS DORMAN", "NAMA DI REKENING BERBEDA", "REKENING TIDAK DITEMUKAN", "LAINNYA"]);

  const d = await S.daftarProsesRetur("utama", "februari");
  assert.equal(d.sukses, true);
  assert.equal(d.laporan.length, 6);
  const l5 = d.laporan.find((x) => x.id === 5);
  assert.deepEqual(l5.peringatan.map((x) => x.kode), ["REKENING_DIPAKAI_LAIN"]);          // rekening baru milik F
  assert.equal(l5.bolehProses, false);
  const l1 = d.laporan.find((x) => x.id === 1);
  assert.deepEqual(l1.peringatan, []);
  assert.equal(l1.bolehProses, true);
  assert.deepEqual([l1.rekeningLama, l1.rekeningSekarang, l1.rekeningBaru, l1.namaRekeningSekarang, l1.status], [REK(1), REK(1), REK(91), "WARGA SATU", "DIUSULKAN"]);
  assert.equal(d.daftarPembayaranBulanIni, 0);
  assert.deepEqual(d.gelombang, []);
  assert.match((await S.daftarProsesRetur("utama", "APRIL")).pesan, /belum diimpor/);
  assert.match((await S.daftarProsesRetur("utama", "BUKAN")).pesan, /tidak valid/);
  assert.deepEqual(await foto(pg), sebelum);
});

test("proses per jenis perbaikan (8.1): rekening/nama berubah sesuai tabel; penerima + data_detail + riwayat_edit konsisten; daftar beku; log", opsi, async () => {
  const { pg } = await siapkan();
  const r = await proses([1, 2, 3, 4]);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual([r.ke, r.diproses, r.ditolak.length], [1, 4, 0]);
  assert.deepEqual(r.ringkasan, { nomorDiganti: 2, namaDiperbaiki: 2, tanpaPerubahan: 0 });

  // 1 REKENING SALAH: nomor diganti, nama sama -> hanya nomor
  assert.deepEqual([(await pen(pg, A)).nomor_rekening, (await pen(pg, A)).nama_rekening], [REK(91), "WARGA SATU"]);
  // 2 GANTI NOMOR REKENING
  assert.deepEqual([(await pen(pg, B)).nomor_rekening, (await pen(pg, B)).nama_rekening], [REK(92), "WARGA DUA"]);
  // 3 DORMAN: nomor TIDAK berubah, nama rekening ikut (K3)
  assert.deepEqual([(await pen(pg, C)).nomor_rekening, (await pen(pg, C)).nama_rekening], [REK(3), "WARGA TIGA KOREKSI"]);
  // 4 NAMA PADA REKENING SALAH: nomor tetap, nama diganti
  assert.deepEqual([(await pen(pg, D)).nomor_rekening, (await pen(pg, D)).nama_rekening], [REK(4), "WARGA EMPAT BENAR"]);
  // penerima, data_detail identik untuk rekening; baris tahun 2026 (NIK sama) tidak tersentuh; penerima lain tidak tersentuh
  for (const nik of [A, B, C, D]) {
    const p = await pen(pg, nik), d = await det(pg, nik);
    assert.deepEqual([d.nomor_rekening, d.nama_rekening], [p.nomor_rekening, p.nama_rekening], nik);
  }
  assert.equal((await satu(pg, "select nomor_rekening from penerima where tahun = 2026")).nomor_rekening, "99900000000099");
  assert.equal((await pen(pg, E)).nomor_rekening, REK(5));
  // Riwayat Edit: tepat 4 catatan (2 nomor + 2 nama), editor = admin
  const rw = await baris(pg, "select penerima_id::int pid, kolom_diubah, sebelum, sesudah, editor_username, editor_role, nama_penerima from riwayat_edit order by id");
  assert.deepEqual(rw.map((x) => [x.pid, x.kolom_diubah, x.sebelum, x.sesudah]), [
    [1, "Nomor Rekening", REK(1), REK(91)], [2, "Nomor Rekening", REK(2), REK(92)],
    [3, "Nama Rekening", "WARGA TIGA", "WARGA TIGA KOREKSI"], [4, "Nama Rekening", "WARGA EMPAT", "WARGA EMPAT BENAR"],
  ]);
  assert.ok(rw.every((x) => x.editor_username === "utama" && x.editor_role === "UTAMA"));
  assert.equal(rw[0].nama_penerima, "WARGA SATU");
  // Laporan
  for (const id of [1, 2, 3, 4]) {
    const l = await lap(pg, id);
    assert.deepEqual([l.status, Number(l.perbaikan_ke), l.status_oleh, l.kendala], ["DIPROSES", 1, "utama", ""], String(id));
    assert.ok(l.perbaikan_id != null && l.status_at != null);
  }
  const l1 = await lap(pg, 1), l3 = await lap(pg, 3), l4 = await lap(pg, 4);
  assert.deepEqual([l1.sebelum_nomor_rekening, l1.sebelum_nama_rekening], [REK(1), null]);
  assert.deepEqual([l3.sebelum_nomor_rekening, l3.sebelum_nama_rekening], [null, "WARGA TIGA"]);
  assert.deepEqual([l4.sebelum_nomor_rekening, l4.sebelum_nama_rekening], [null, "WARGA EMPAT"]);
  // Daftar beku: nominal sesuai rumus, rekening = rekening HASIL proses, nama = nama pada rekening
  const bk = await baris(pg, "select no, laporan_id::int lid, nik, nama_pada_rekening, layanan, nomor_rekening, jumlah::int jumlah, kecamatan, kelurahan from retur_perbaikan_baris order by no");
  assert.deepEqual(bk.map((x) => [x.no, x.lid, x.layanan, x.nomor_rekening, x.jumlah]), [
    [1, 1, "BILAL JENAZAH", REK(91), 400000], [2, 2, "IMAM MASJID", REK(92), 300000],
    [3, 3, "GURU MAGHRIB MENGAJI", REK(3), 600000], [4, 4, "PENGGALI KUBUR", REK(4), 350000],
  ]);
  assert.deepEqual([bk[2].nama_pada_rekening, bk[2].kecamatan, bk[2].kelurahan, bk[0].nik], ["WARGA TIGA KOREKSI", "MEDAN DENAI", "KEL DUA", A]);
  // Gelombang + log
  const g = await satu(pg, "select * from retur_perbaikan");
  assert.deepEqual([Number(g.ke), g.bulan, g.terkunci, g.dibuat_oleh, String(g.dibuat_oleh_akun_id)], [1, "FEBRUARI", false, "utama", U]);
  const lg = await baris(pg, "select laporan_id::int lid, aksi, keterangan, username from lapor_retur_log where aksi = 'PROSES' order by id");
  assert.deepEqual(lg.map((x) => x.lid), [1, 2, 3, 4]);
  assert.match(lg[0].keterangan, /Perbaikan ke-1; nomor rekening diganti$/);
  assert.match(lg[2].keterangan, /nomor rekening tetap, nama rekening diperbaiki/);
});

test("pratinjau = hasil yang SAMA dengan Proses, tetapi TIDAK menulis apa pun (termasuk gelombang)", opsi, async () => {
  const { pg } = await siapkan();
  const sebelum = await foto(pg);
  const p = await S.pratinjauProsesRetur("utama", "FEBRUARI", [1, 2, 3, 4, 5, 6], { mode: "BARU" }, {});
  assert.equal(p.sukses, true);
  assert.equal(p.pratinjau, true);
  assert.deepEqual([p.ke, p.akanDiproses], [1, 4]);
  assert.deepEqual(p.ringkasan, { nomorDiganti: 2, namaDiperbaiki: 2, tanpaPerubahan: 0 });
  assert.deepEqual(p.ditolak.map((x) => [x.id, x.kode]), [[5, "REKENING_DIPAKAI_LAIN"], [6, "REKENING_DIPAKAI_LAIN"]]);   // 6: rekening 91 direbut laporan 1 dalam kiriman yang sama
  assert.deepEqual(await foto(pg), sebelum);
  const nyata = await proses([1, 2, 3, 4, 5, 6]);
  assert.deepEqual([nyata.ke, nyata.diproses, nyata.ringkasan], [p.ke, p.akanDiproses, p.ringkasan]);
  assert.deepEqual(nyata.ditolak, p.ditolak);
});

test("rekening ganda: ditolak (milik penerima lain / direbut laporan lain dalam kiriman yang sama); yang lain tetap diproses", opsi, async () => {
  const { pg } = await siapkan();
  const r = await proses([5, 1, 6]);
  assert.equal(r.sukses, true);
  assert.deepEqual(r.ditolak.map((x) => [x.id, x.kode]), [[5, "REKENING_DIPAKAI_LAIN"], [6, "REKENING_DIPAKAI_LAIN"]]);
  assert.match(r.ditolak[0].alasan, /sudah dipakai penerima lain/);
  assert.equal(r.ditolak[0].bisaDikonfirmasi, false);
  assert.equal((await lap(pg, 1)).status, "DIPROSES");
  for (const id of [5, 6]) assert.equal((await lap(pg, id)).status, "DIUSULKAN", String(id));
  assert.equal((await pen(pg, E)).nomor_rekening, REK(5));
  assert.equal((await pen(pg, G)).nomor_rekening, REK(7));
  // Rekening 91 kini milik A: laporan 6 tetap ditolak walau diproses sendirian.
  assert.equal((await proses([6])).sukses, false);
  // Rekening A DIKEMBALIKAN dahulu (Batalkan Proses) -> rekening 91 bebas -> laporan 6 sah.
  assert.equal((await S.batalkanProsesLaporRetur("utama", 1, "salah proses, dibatalkan")).sukses, true);
  const ok = await proses([6], { mode: "BARU" });
  assert.equal(ok.sukses, true, ok.pesan);
  assert.equal((await pen(pg, G)).nomor_rekening, REK(91));
});

test("syarat Data Retur (8.3): NIK hilang dari Data Retur / layanan berbeda / penerima sudah tidak ada -> ditolak (tidak bisa dikonfirmasi) tanpa menulis", opsi, async () => {
  const { pg } = await siapkan();
  await pg.query("delete from retur_bulan_baris where nik = $1", [A]);                                                       // 1: NIK hilang dari Data Retur
  await pg.query("update retur_bulan_baris set layanan = 'USTADZ' where nik = $1", [B]);                                    // 2: layanan Data Retur berbeda
  await pg.query("delete from data_detail where nik = $1 and tahun = 2027", [D]);                                           // 4: penerima tidak ada lagi di data_detail
  const sebelum = await foto(pg);
  const r = await proses([1, 2, 4]);
  assert.equal(r.sukses, false);
  assert.match(r.pesan, /Tidak ada laporan yang dapat diproses/);
  assert.deepEqual(r.ditolak.map((x) => [x.id, x.kode, x.bisaDikonfirmasi]), [[1, "RETUR_HILANG", false], [2, "LAYANAN_BEDA", false], [4, "PENERIMA_HILANG", false]]);
  assert.match(r.ditolak[0].alasan, /tidak lagi tercantum sebagai COCOK di Data Retur FEBRUARI/);
  assert.match(r.ditolak[1].alasan, /Layanan penerima \(IMAM MASJID\) berbeda dengan Data Retur \(USTADZ\)/);
  assert.deepEqual(await foto(pg), sebelum);
  // Konfirmasi apa pun TIDAK membuka syarat yang memblokir.
  const lagi = await proses([1, 2, 4], { mode: "BARU" }, { rekeningBerubah: true, tidakAktif: true, prosesUlang: true, catatan: "paksa saja ya" });
  assert.equal(lagi.sukses, false);
  assert.deepEqual(await foto(pg), sebelum);
});

test("T-4: rekening penerima berubah sejak dilaporkan -> ditolak sampai dikonfirmasi; rekening hasil proses sebelumnya & rekening baru sendiri TIDAK dianggap berubah", opsi, async () => {
  const { pg } = await siapkan();
  await pg.query("update penerima set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(55), A]);
  await pg.query("update data_detail set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(55), A]);
  const d = await S.daftarProsesRetur("utama", "FEBRUARI");
  assert.deepEqual(d.laporan.find((x) => x.id === 1).peringatan.map((x) => [x.kode, x.bisaDikonfirmasi]), [["REKENING_BERUBAH", true]]);
  const r = await proses([1]);
  assert.equal(r.sukses, false);
  assert.deepEqual(r.ditolak.map((x) => [x.id, x.kode, x.bisaDikonfirmasi]), [[1, "REKENING_BERUBAH", true]]);
  assert.equal((await pen(pg, A)).nomor_rekening, REK(55));
  const ok = await proses([1], { mode: "BARU" }, { rekeningBerubah: true });
  assert.equal(ok.sukses, true, ok.pesan);
  assert.equal((await pen(pg, A)).nomor_rekening, REK(91));
  assert.equal((await lap(pg, 1)).sebelum_nomor_rekening, REK(55));                  // yang dikembalikan kelak = keadaan sebelum diproses, bukan rekening Data Retur
  // Rekening di data penerima SUDAH sama dengan rekening baru laporan (admin memperbaiki manual): bukan peringatan, hasilnya "tanpa perubahan".
  await pg.query("update penerima set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(92), B]);
  await pg.query("update data_detail set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(92), B]);
  const b = await proses([2], { mode: "TAMBAH", perbaikanId: Number((await satu(pg, "select id from retur_perbaikan")).id) });
  assert.equal(b.sukses, true, b.pesan);
  assert.deepEqual(b.ringkasan, { nomorDiganti: 0, namaDiperbaiki: 0, tanpaPerubahan: 1 });
  assert.equal(await jumlah(pg, "riwayat_edit"), 1);                                  // hanya catatan untuk A; B tidak diubah lagi
});

test("T-5 / K13: penerima TIDAK AKTIF -> ditolak sampai dikonfirmasi", opsi, async () => {
  const { pg } = await siapkan();
  await pg.query("update data_detail set status = 'TIDAK AKTIF MENINGGAL DUNIA' where tahun = 2027 and nik = $1", [A]);
  const d = await S.daftarProsesRetur("utama", "FEBRUARI");
  assert.deepEqual(d.laporan.find((x) => x.id === 1).peringatan.map((x) => [x.kode, x.bisaDikonfirmasi]), [["TIDAK_AKTIF", true]]);
  assert.match(d.laporan.find((x) => x.id === 1).peringatan[0].pesan, /berstatus TIDAK AKTIF MENINGGAL DUNIA/);
  const r = await proses([1, 2]);
  assert.equal(r.sukses, true);
  assert.deepEqual(r.ditolak.map((x) => [x.id, x.kode, x.bisaDikonfirmasi]), [[1, "TIDAK_AKTIF", true]]);
  assert.equal((await lap(pg, 1)).status, "DIUSULKAN");
  const ok = await proses([1], { mode: "TAMBAH", perbaikanId: Number(r.perbaikanId) }, { tidakAktif: true });
  assert.equal(ok.sukses, true, ok.pesan);
  assert.equal((await lap(pg, 1)).status, "DIPROSES");
});

test("gelombang: baru ke-1, ke-2; tambah ke gelombang terbuka; terkunci/bulan lain/tidak ada ditolak; kunci & hapus", opsi, async () => {
  const { pg } = await siapkan();
  const a = await proses([1]);
  const b = await proses([2]);
  assert.deepEqual([a.ke, b.ke], [1, 2]);
  assert.notEqual(a.perbaikanId, b.perbaikanId);
  const c = await proses([3], { mode: "TAMBAH", perbaikanId: a.perbaikanId });
  assert.deepEqual([c.ke, c.perbaikanId], [1, a.perbaikanId]);
  assert.deepEqual((await baris(pg, "select no from retur_perbaikan_baris where perbaikan_id = $1 order by no", [a.perbaikanId])).map((x) => x.no), [1, 2]);
  // kunci
  assert.equal((await S.kunciPerbaikanRetur("utama", a.perbaikanId)).sukses, true);
  assert.equal((await satu(pg, "select terkunci, dikunci_oleh, dikunci_at is not null as ada from retur_perbaikan where id = $1", [a.perbaikanId])).dikunci_oleh, "utama");
  assert.match((await S.kunciPerbaikanRetur("utama", a.perbaikanId)).pesan, /sudah dikunci/);
  const awalKunci = await foto(pg);
  const t1 = await proses([4], { mode: "TAMBAH", perbaikanId: a.perbaikanId });
  assert.equal(t1.sukses, false);
  assert.match(t1.pesan, /Gelombang ke-1 sudah dikunci/);
  assert.match((await proses([4], { mode: "TAMBAH", perbaikanId: 9999 })).pesan, /tidak ditemukan/);
  assert.match((await proses([4], { mode: "TAMBAH", perbaikanId: 0 })).pesan, /tidak valid/);
  assert.match((await proses([4], { mode: "LAIN" })).pesan, /Pilih gelombang tujuan/);
  assert.match((await S.prosesLaporRetur("utama", "FEBRUARI", [4], null, {})).pesan, /Pilih gelombang tujuan/);
  assert.deepEqual(await foto(pg), awalKunci);
  // gelombang bulan lain tidak boleh dipakai
  await pg.query("insert into retur_perbaikan (tahun, bulan, ke) values (2027, 'MARET', 1)");
  const idMaret = Number((await satu(pg, "select id from retur_perbaikan where bulan = 'MARET'")).id);
  const sebelum = await foto(pg);
  assert.match((await proses([4], { mode: "TAMBAH", perbaikanId: idMaret })).pesan, /tidak ditemukan pada bulan ini/);
  assert.deepEqual(await foto(pg), sebelum);
  // hapus: terkunci / berisi ditolak; kosong boleh; gelombang kosong tak bisa dikunci
  assert.match((await S.hapusPerbaikanRetur("utama", a.perbaikanId)).pesan, /sudah dikunci/);
  assert.match((await S.hapusPerbaikanRetur("utama", b.perbaikanId)).pesan, /masih berisi laporan/);
  assert.match((await S.kunciPerbaikanRetur("utama", idMaret)).pesan, /masih kosong/);
  assert.equal((await S.hapusPerbaikanRetur("utama", idMaret)).sukses, true);
  assert.equal(await jumlah(pg, "retur_perbaikan"), 2);
  assert.match((await S.hapusPerbaikanRetur("utama", 99999)).pesan, /tidak ditemukan/);
  assert.equal((await S.kunciPerbaikanRetur("utama", "x")).sukses, false);
  // setelah batalkan proses di gelombang ke-2, gelombang kosong dan boleh dihapus; nomor berikutnya = max+1 (tidak bentrok)
  assert.equal((await S.batalkanProsesLaporRetur("utama", 2, "salah pilih laporan")).sukses, true);
  assert.equal((await S.hapusPerbaikanRetur("utama", b.perbaikanId)).sukses, true);
  const baru = await proses([2], { mode: "BARU" });
  assert.equal(baru.ke, 2);
});

test("kendala (K9): sebelum diproses hanya BERKAS TIDAK SESUAI/LAINNYA; sesudah diproses kendala bank; LAINNYA wajib catatan; daftar beku ditandai", opsi, async () => {
  const { pg } = await siapkan();
  const g = await proses([1, 2]);
  // belum diproses
  assert.equal((await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [3], "REKENING TIDAK DITEMUKAN", "")).sukses, false);
  assert.equal((await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [3], "TIDAK ADA", "")).sukses, false);
  assert.match((await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [3], "LAINNYA", "")).pesan, /wajib disertai catatan/);
  const k1 = await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [3], "berkas tidak sesuai", "foto buram");
  assert.equal(k1.sukses, true, k1.pesan);
  const l3 = await lap(pg, 3);
  assert.deepEqual([l3.status, l3.kendala, l3.catatan_admin, l3.status_oleh, l3.perbaikan_id], ["KENDALA", "BERKAS TIDAK SESUAI", "foto buram", "utama", null]);
  // sudah diproses: kendala dari bank; BERKAS TIDAK SESUAI ditolak
  const salah = await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [1], "BERKAS TIDAK SESUAI", "");
  assert.equal(salah.sukses, false);
  assert.equal(salah.ditolak[0].kode, "KENDALA_TIDAK_COCOK");
  const k2 = await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [1, 2, 3], "REKENING DALAM STATUS DORMAN", "");
  assert.equal(k2.sukses, true);
  assert.equal(k2.ditandai, 2);
  assert.deepEqual(k2.ditolak.map((x) => [x.id, x.kode]), [[3, "STATUS"]]);              // 3 sudah KENDALA
  assert.deepEqual((await baris(pg, "select laporan_id::int lid, kendala_kemudian from retur_perbaikan_baris order by no")).map((x) => [x.lid, x.kendala_kemudian]),
    [[1, "REKENING DALAM STATUS DORMAN"], [2, "REKENING DALAM STATUS DORMAN"]]);
  // rekening penerima TIDAK dikembalikan otomatis oleh kendala
  assert.equal((await pen(pg, A)).nomor_rekening, REK(91));
  const lg = await baris(pg, "select laporan_id::int lid, keterangan from lapor_retur_log where aksi = 'KENDALA' order by id");
  assert.deepEqual(lg.map((x) => [x.lid, x.keterangan]), [[3, "BERKAS TIDAK SESUAI: foto buram"], [1, "REKENING DALAM STATUS DORMAN"], [2, "REKENING DALAM STATUS DORMAN"]]);
  // di luar bulan / tidak ada
  const luar = await S.tandaiKendalaLaporRetur("utama", "MARET", [4], "BERKAS TIDAK SESUAI", "");
  assert.equal(luar.sukses, false);
  assert.equal(luar.ditolak[0].kode, "TIDAK_DITEMUKAN");
  assert.equal((await lap(pg, 4)).status, "DIUSULKAN");
  void g;
});

test("proses ulang laporan KENDALA: wajib konfirmasi + catatan; masuk gelombang BARU; baris lama tetap dengan tanda kendala; tidak boleh ke gelombang yang sama", opsi, async () => {
  const { pg } = await siapkan();
  const g1 = await proses([1]);
  await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [1], "REKENING DALAM STATUS DORMAN", "");
  const sebelum = await foto(pg);
  const tanpa = await proses([1]);
  assert.deepEqual(tanpa.ditolak.map((x) => [x.kode, x.bisaDikonfirmasi]), [["PROSES_ULANG", true]]);
  const tanpaCatatan = await proses([1], { mode: "BARU" }, { prosesUlang: true, catatan: "ok" });
  assert.deepEqual(tanpaCatatan.ditolak.map((x) => x.kode), ["CATATAN_WAJIB"]);
  assert.deepEqual(await foto(pg), sebelum);
  // ke gelombang yang sama (masih terbuka): ditolak, baris unik per (gelombang, laporan)
  const sama = await proses([1], { mode: "TAMBAH", perbaikanId: g1.perbaikanId }, { prosesUlang: true, catatan: "sudah diaktifkan di bank" });
  assert.deepEqual(sama.ditolak.map((x) => x.kode), ["SUDAH_DI_GELOMBANG"]);
  assert.deepEqual(await foto(pg), sebelum);
  const ok = await proses([1], { mode: "BARU" }, { prosesUlang: true, catatan: "sudah diaktifkan di bank" });
  assert.equal(ok.sukses, true, ok.pesan);
  assert.equal(ok.ke, 2);
  const l = await lap(pg, 1);
  assert.deepEqual([l.status, Number(l.perbaikan_ke), l.kendala, l.catatan_admin], ["DIPROSES", 2, "", "sudah diaktifkan di bank"]);
  assert.equal(l.sebelum_nomor_rekening, null);                                      // sebelum_* = keadaan sebelum proses INI; proses ulang tidak mengubah nomor
  assert.equal((await pen(pg, A)).nomor_rekening, REK(91));                          // rekening hasil proses pertama diakui, tidak dianggap "berubah"
  const bk = await baris(pg, "select perbaikan_id::int pid, kendala_kemudian from retur_perbaikan_baris order by perbaikan_id");
  assert.deepEqual(bk.map((x) => x.kendala_kemudian), ["REKENING DALAM STATUS DORMAN", ""]);
  assert.equal(await jumlah(pg, "riwayat_edit"), 1);                                 // proses ulang tidak mengubah rekening lagi
  const lg = await baris(pg, "select keterangan from lapor_retur_log where aksi = 'PROSES' order by id");
  assert.match(lg[1].keterangan, /Perbaikan ke-2; nomor rekening tetap; proses ulang: sudah diaktifkan di bank/);
  // Batalkan Proses ke-2 tidak mengembalikan nomor hasil ke-1 (yang diubah ke-1 tetap; ke-2 tidak mengubah apa pun).
  const b = await S.batalkanProsesLaporRetur("utama", 1, "salah gelombang tujuan");
  assert.deepEqual([b.sukses, b.rekeningDikembalikan, b.namaDikembalikan], [true, false, false], b.pesan);
  assert.deepEqual([(await pen(pg, A)).nomor_rekening, (await det(pg, A)).nomor_rekening], [REK(91), REK(91)]);
  assert.equal(await jumlah(pg, "riwayat_edit"), 1);
  assert.deepEqual((await baris(pg, "select perbaikan_id::int pid from retur_perbaikan_baris")).map((x) => x.pid), [g1.perbaikanId]);   // baris ke-1 (beku) tetap
});

test("siklus ganda: ke-1 ganti NOMOR -> kendala bank -> pelapor memperbarui jadi NAMA SALAH -> ke-2 ganti NAMA -> Batalkan ke-2 hanya mengembalikan NAMA (nomor hasil ke-1 tetap)", opsi, async () => {
  const { pg } = await siapkan();
  const g1 = await proses([1]);                                                       // A: REK(1) -> REK(91)
  assert.equal(g1.sukses, true, g1.pesan);
  assert.equal((await lap(pg, 1)).sebelum_nomor_rekening, REK(1));
  await S.kunciPerbaikanRetur("utama", g1.perbaikanId);
  await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [1], "NAMA DI REKENING BERBEDA", "");
  // Pelapor memperbarui (keadaan sesudah perbaruiLaporRetur): jenis NAMA PADA REKENING SALAH, status DIUSULKAN, tautan gelombang ke-1 tetap.
  await pg.query(`update lapor_retur set status = 'DIUSULKAN', kendala = '', catatan_admin = '', jenis_perbaikan = 'NAMA PADA REKENING SALAH',
    rekening_baru = '', nama_pada_rekening = 'WARGA SATU BENAR' where id = 1`);
  const g2 = await proses([1]);
  assert.equal(g2.sukses, true, g2.pesan);
  assert.equal(g2.ke, 2);
  const l = await lap(pg, 1);
  assert.deepEqual([l.sebelum_nomor_rekening, l.sebelum_nama_rekening], [null, "WARGA SATU"]);   // ke-2 hanya mengubah nama
  assert.deepEqual([(await pen(pg, A)).nomor_rekening, (await pen(pg, A)).nama_rekening], [REK(91), "WARGA SATU BENAR"]);
  const b = await S.batalkanProsesLaporRetur("utama", 1, "nama ternyata sudah benar");
  assert.equal(b.sukses, true, b.pesan);
  assert.deepEqual([b.rekeningDikembalikan, b.namaDikembalikan, b.catatan], [false, true, []]);
  const p = await pen(pg, A);
  const d = await det(pg, A);
  assert.deepEqual([p.nomor_rekening, p.nama_rekening, d.nomor_rekening, d.nama_rekening], [REK(91), "WARGA SATU", REK(91), "WARGA SATU"]);
  const rw = await baris(pg, "select kolom_diubah, sebelum, sesudah from riwayat_edit where penerima_id = 1 order by id");
  assert.deepEqual(rw.map((x) => [x.kolom_diubah, x.sebelum, x.sesudah]),
    [["Nomor Rekening", REK(1), REK(91)], ["Nama Rekening", "WARGA SATU", "WARGA SATU BENAR"], ["Nama Rekening", "WARGA SATU BENAR", "WARGA SATU"]]);
  // Baris beku ke-1 (bertanda kendala) tetap ada; baris ke-2 terhapus.
  assert.deepEqual((await baris(pg, "select perbaikan_id::int pid, kendala_kemudian from retur_perbaikan_baris")).map((x) => [x.pid, x.kendala_kemudian]),
    [[g1.perbaikanId, "NAMA DI REKENING BERBEDA"]]);
});

test("sudah dibayarkan: per laporan atau seluruh gelombang; hanya DIPROSES; FINAL (tak bisa diproses/kendala/dibatalkan lagi)", opsi, async () => {
  const { pg } = await siapkan();
  const g = await proses([1, 2, 3]);
  await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [3], "REKENING TIDAK DITEMUKAN", "");
  assert.equal((await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [4], null)).sukses, false);          // DIUSULKAN
  const ph = await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [1, 3, 4], null);                        // 1 sah; 3 KENDALA; 4 DIUSULKAN
  assert.equal(ph.sukses, true);
  assert.deepEqual([ph.ditandai, ph.ditolak.map((x) => [x.id, x.kode])], [1, [[3, "STATUS"], [4, "STATUS"]]]);
  assert.equal((await lap(pg, 1)).status, "SUDAH DIBAYARKAN");
  // seluruh gelombang: hanya yang masih DIPROSES
  const gel = await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [], g.perbaikanId);
  assert.equal(gel.sukses, true, gel.pesan);
  assert.equal(gel.ditandai, 1);                                                                           // hanya laporan 2
  assert.deepEqual((await baris(pg, "select id::int, status from lapor_retur where id <= 3 order by id")).map((x) => x.status), ["SUDAH DIBAYARKAN", "SUDAH DIBAYARKAN", "KENDALA"]);
  assert.match((await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [], g.perbaikanId)).pesan, /Tidak ada laporan berstatus DIPROSES/);
  assert.match((await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [], 9999)).pesan, /tidak ditemukan/);
  assert.match((await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [], "x")).pesan, /tidak valid/);
  // final
  const sebelum = await foto(pg);
  assert.equal((await proses([1])).sukses, false);
  assert.equal((await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [1], "REKENING TIDAK DITEMUKAN", "")).sukses, false);
  assert.match((await S.batalkanProsesLaporRetur("utama", 1, "ingin membatalkan lagi")).pesan, /final/);
  assert.equal((await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [1], null)).sukses, false);
  assert.deepEqual(await foto(pg), sebelum);
  // ringkasan: total rupiah dibayarkan (400.000 + 300.000)
  assert.equal((await S.ringkasanProsesRetur("utama")).bulan[0].totalDibayarkan, 700000);
});

test("Batalkan Proses (K12): rekening/nama dikembalikan + Riwayat Edit; baris daftar beku dihapus; wajib alasan; gelombang terkunci menolak", opsi, async () => {
  const { pg } = await siapkan();
  const g = await proses([1, 3]);
  assert.match((await S.batalkanProsesLaporRetur("utama", 1, "pendek")).pesan, /minimal 10 karakter/);
  assert.match((await S.batalkanProsesLaporRetur("utama", 1, "")).pesan, /minimal 10 karakter/);
  assert.match((await S.batalkanProsesLaporRetur("utama", 5, "alasan yang cukup")).pesan, /Hanya laporan yang sudah diproses/);        // DIUSULKAN
  assert.match((await S.batalkanProsesLaporRetur("utama", 999, "alasan yang cukup")).pesan, /tidak ditemukan/);
  assert.equal((await S.batalkanProsesLaporRetur("utama", "x", "alasan yang cukup")).sukses, false);

  const b = await S.batalkanProsesLaporRetur("utama", 1, "salah memilih laporan");
  assert.equal(b.sukses, true, b.pesan);
  assert.deepEqual([b.rekeningDikembalikan, b.namaDikembalikan, b.catatan], [true, false, []]);
  assert.deepEqual([(await pen(pg, A)).nomor_rekening, (await det(pg, A)).nomor_rekening], [REK(1), REK(1)]);
  const l = await lap(pg, 1);
  assert.deepEqual([l.status, l.perbaikan_id, l.perbaikan_ke, l.kendala, l.sebelum_nomor_rekening, l.sebelum_nama_rekening, l.status_oleh], ["DIUSULKAN", null, null, "", null, null, "utama"]);
  assert.deepEqual((await baris(pg, "select laporan_id::int lid from retur_perbaikan_baris")).map((x) => x.lid), [3]);
  const rw = await baris(pg, "select kolom_diubah, sebelum, sesudah from riwayat_edit where penerima_id = 1 order by id");
  assert.deepEqual(rw.map((x) => [x.kolom_diubah, x.sebelum, x.sesudah]), [["Nomor Rekening", REK(1), REK(91)], ["Nomor Rekening", REK(91), REK(1)]]);
  const lg = await satu(pg, "select keterangan from lapor_retur_log where aksi = 'BATAL_PROSES'");
  assert.match(lg.keterangan, /^Batal proses ke-1: salah memilih laporan; dikembalikan nomor$/);
  // DORMAN dengan nama: nama dikembalikan
  const b3 = await S.batalkanProsesLaporRetur("utama", 3, "ternyata nama sudah benar");
  assert.deepEqual([b3.sukses, b3.rekeningDikembalikan, b3.namaDikembalikan], [true, false, true]);
  assert.equal((await pen(pg, C)).nama_rekening, "WARGA TIGA");
  assert.equal(await jumlah(pg, "retur_perbaikan_baris"), 0);
  // laporan yang dibatalkan bisa diproses lagi
  assert.equal((await proses([1], { mode: "TAMBAH", perbaikanId: g.perbaikanId })).sukses, true);
  // gelombang terkunci -> ditolak (pakai Tandai Kendala)
  await S.kunciPerbaikanRetur("utama", g.perbaikanId);
  const sebelum = await foto(pg);
  const ditolak = await S.batalkanProsesLaporRetur("utama", 1, "setelah gelombang dikunci");
  assert.equal(ditolak.sukses, false);
  assert.match(ditolak.pesan, /sudah dikunci.*Tandai Kendala/);
  assert.deepEqual(await foto(pg), sebelum);
  // KENDALA yang berasal dari proses juga bisa dibatalkan (bila belum dikunci): proses baru di gelombang baru, tandai kendala, batalkan
  const g2 = await proses([2], { mode: "BARU" });
  await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [2], "REKENING DALAM STATUS TUTUP", "");
  const bk = await S.batalkanProsesLaporRetur("utama", 2, "kendala tak bisa diselesaikan");
  assert.equal(bk.sukses, true, bk.pesan);
  assert.equal((await pen(pg, B)).nomor_rekening, REK(2));
  assert.equal((await lap(pg, 2)).status, "DIUSULKAN");
  void g2;
});

test("Batalkan Proses: data yang sudah diubah pihak lain TIDAK disentuh (nomor/nama), disertai catatan; rekening lama yang kini dipakai orang lain tidak dikembalikan", opsi, async () => {
  const { pg } = await siapkan();
  await proses([1, 3]);
  // A: nomor diubah lewat Edit Data setelah diproses. C: nama rekening diubah lewat Edit Data.
  await pg.query("update penerima set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(77), A]);
  await pg.query("update data_detail set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(77), A]);
  await pg.query("update penerima set nama_rekening = 'DIUBAH ORANG LAIN' where tahun = 2027 and nik = $1", [C]);
  await pg.query("update data_detail set nama_rekening = 'DIUBAH ORANG LAIN' where tahun = 2027 and nik = $1", [C]);
  const riwayatSebelum = await jumlah(pg, "riwayat_edit");
  const a = await S.batalkanProsesLaporRetur("utama", 1, "pembatalan oleh admin");
  assert.deepEqual([a.sukses, a.rekeningDikembalikan], [true, false]);
  assert.match(a.pesan, /nomor rekening sudah diubah pihak lain, tidak dikembalikan/);
  assert.equal((await pen(pg, A)).nomor_rekening, REK(77));
  const c = await S.batalkanProsesLaporRetur("utama", 3, "pembatalan oleh admin");
  assert.deepEqual([c.sukses, c.namaDikembalikan], [true, false]);
  assert.match(c.pesan, /nama rekening sudah diubah pihak lain/);
  assert.equal((await pen(pg, C)).nama_rekening, "DIUBAH ORANG LAIN");
  assert.equal(await jumlah(pg, "riwayat_edit"), riwayatSebelum);                    // tidak ada catatan pengembalian
  assert.equal((await lap(pg, 1)).status, "DIUSULKAN");                              // laporan tetap kembali ke DIUSULKAN
  assert.match((await satu(pg, "select keterangan from lapor_retur_log where aksi = 'BATAL_PROSES' order by id limit 1")).keterangan, /nomor rekening sudah diubah pihak lain/);
  // rekening lama kini dipakai penerima lain -> tidak dikembalikan (menghindari bentrok): A dikembalikan ke keadaan awal lalu diproses ulang,
  // kemudian E mengambil rekening lama A (REK 1) lewat Edit Data.
  await pg.query("update penerima set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(1), A]);
  await pg.query("update data_detail set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(1), A]);
  const lagi = await proses([1], { mode: "BARU" });
  assert.equal(lagi.sukses, true, lagi.pesan);
  assert.equal((await pen(pg, A)).nomor_rekening, REK(91));
  await pg.query("update penerima set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(1), E]);
  await pg.query("update data_detail set nomor_rekening = $1 where tahun = 2027 and nik = $2", [REK(1), E]);
  const bentrok = await S.batalkanProsesLaporRetur("utama", 1, "uji rekening lama dipakai lain");
  assert.equal(bentrok.sukses, true, bentrok.pesan);
  assert.equal(bentrok.rekeningDikembalikan, false);
  assert.match(bentrok.pesan, /kini dipakai penerima lain/);
  assert.equal((await pen(pg, A)).nomor_rekening, REK(91));
});

test("atomik: gagal di tengah (mis. Riwayat Edit gagal ditulis) -> SEMUA dibatalkan (penerima, data_detail, laporan, gelombang, daftar beku, log)", opsi, async () => {
  const { pg } = await siapkan();
  await pg.exec(`
    create function gagal_uji() returns trigger language plpgsql as $$ begin if new.sesudah = '${REK(92)}' then raise exception 'gagal sengaja'; end if; return new; end $$;
    create trigger gagal_uji before insert on riwayat_edit for each row execute function gagal_uji();
  `);
  const sebelum = await foto(pg);
  let hasil;
  const log = await tangkapLog(async () => { hasil = await proses([1, 2, 3]); });          // laporan 2 (REK 92) gagal setelah laporan 1 sudah tertulis di transaksi
  assert.equal(hasil.sukses, false);
  assert.match(hasil.pesan, /Terjadi kesalahan saat memproses Retur/);
  assert.doesNotMatch(hasil.pesan, /gagal sengaja/);                                       // detail teknis tidak bocor ke layar
  assert.deepEqual(await foto(pg), sebelum);
  tanpaDataPribadi(log);
  assert.ok(log.some((x) => /prosesRetur\.proses/.test(x)));                              // galat tercatat di log server
});

test("dua pemrosesan BERBARENGAN untuk laporan yang sama: hanya satu berhasil; tidak ada baris ganda", opsi, async () => {
  const { pg } = await siapkan();
  const [x, y] = await Promise.all([proses([1, 2]), proses([1, 2])]);
  const berhasil = [x, y].filter((r) => r.sukses);
  assert.equal(berhasil.length, 1);
  assert.equal(berhasil[0].diproses, 2);
  assert.equal(await jumlah(pg, "retur_perbaikan_baris"), 2);
  assert.equal(await jumlah(pg, "retur_perbaikan"), 1);
  assert.equal(await jumlah(pg, "riwayat_edit"), 2);
  const gagal = [x, y].find((r) => !r.sukses);
  assert.match(gagal.pesan, /Tidak ada laporan yang dapat diproses/);
  assert.deepEqual(gagal.ditolak.map((d) => d.kode), ["STATUS", "STATUS"]);
  // Pembatalan dan pembayaran berbarengan: salah satunya menang, status akhir tunggal & konsisten.
  const [p, q] = await Promise.all([S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [1], null), S.batalkanProsesLaporRetur("utama", 1, "berbarengan dengan pembayaran")]);
  assert.equal([p, q].filter((r) => r.sukses).length, 1);
  const st = (await lap(pg, 1)).status;
  assert.ok(st === "SUDAH DIBAYARKAN" || st === "DIUSULKAN", st);
  if (st === "SUDAH DIBAYARKAN") assert.equal(await jumlah(pg, "retur_perbaikan_baris"), 2);
  else assert.equal(await jumlah(pg, "retur_perbaikan_baris"), 1);
});

test("masukan: batas per kiriman, id tidak sah, duplikat, bulan/tujuan/kendala tidak sah ditolak tanpa menulis", opsi, async () => {
  const { pg } = await siapkan();
  const sebelum = await foto(pg);
  const banyak = Array.from({ length: 201 }, (_, i) => i + 1);
  assert.match((await proses(banyak)).pesan, /Maksimal 200 laporan/);
  for (const ids of [[], null, undefined, "1", {}, [0], [-1], ["abc"], [1.5], ["1; drop table lapor_retur"], [null]]) {
    assert.equal((await proses(ids)).sukses, false, JSON.stringify(ids));
  }
  assert.match((await proses([1], { mode: "BARU" }, {}, "BUKAN")).pesan, /tidak valid/);
  assert.match((await proses([1], { mode: "BARU" }, {}, "APRIL")).pesan, /belum diimpor/);
  assert.match((await proses([1], { mode: "BARU" }, {}, "MARET")).pesan, /Tidak ada laporan yang dapat diproses/);     // laporan 1 milik FEBRUARI
  assert.deepEqual(await foto(pg), sebelum);
  // id berulang dihitung sekali; huruf kecil pada bulan diterima
  const r = await proses(["1", 1, 1], { mode: "BARU" }, {}, "februari");
  assert.deepEqual([r.sukses, r.diproses], [true, 1]);
  // kiriman konfirmasi aneh diabaikan (bukan error), nilai non-boolean tidak dianggap setuju
  const cek = await proses([2], { mode: "BARU" }, { rekeningBerubah: "true", tidakAktif: 1 });
  assert.equal(cek.sukses, true);
});

test("ambil gelombang, rekap, dan daftar sesudah proses: isi beku tidak berubah walau data penerima diubah", opsi, async () => {
  const { pg } = await siapkan();
  const g = await proses([1, 3]);
  await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [], g.perbaikanId);
  await pg.query("update penerima set nomor_rekening = $1, nama_rekening = 'DIUBAH' where tahun = 2027 and nik = $2", [REK(66), A]);
  await pg.query("update data_detail set layanan = 'USTADZ', kecamatan = 'MEDAN LAIN' where tahun = 2027 and nik = $1", [A]);
  const a = await S.ambilPerbaikanRetur("utama", g.perbaikanId);
  assert.equal(a.sukses, true);
  assert.deepEqual(a.perbaikan, { id: g.perbaikanId, bulan: "FEBRUARI", ke: 1, terkunci: false });
  assert.deepEqual(a.baris.map((x) => [x.no, x.nik, x.namaPadaRekening, x.layanan, x.nomorRekening, x.jumlah, x.kecamatan, x.statusLaporan]), [
    [1, A, "WARGA SATU", "BILAL JENAZAH", REK(91), 400000, "MEDAN AREA", "SUDAH DIBAYARKAN"],
    [2, C, "WARGA TIGA KOREKSI", "GURU MAGHRIB MENGAJI", REK(3), 600000, "MEDAN DENAI", "SUDAH DIBAYARKAN"],
  ]);
  assert.equal(a.total, 1000000);
  assert.match((await S.ambilPerbaikanRetur("utama", 999)).pesan, /tidak ditemukan/);
  assert.equal((await S.ambilPerbaikanRetur("utama", "x")).sukses, false);

  const rk = await S.rekapProsesRetur("utama", "FEBRUARI");
  assert.equal(rk.sukses, true);
  assert.equal(rk.laporan.length, 6);
  assert.deepEqual(rk.belumDiusulkan, []);
  assert.match((await S.rekapProsesRetur("utama", "APRIL")).pesan, /belum diimpor/);
  const rkMaret = await S.rekapProsesRetur("utama", "MARET");
  assert.deepEqual(rkMaret.belumDiusulkan.map((x) => [x.nik, x.layanan, x.kecamatan]), [[F, "IMAM MASJID", "MEDAN AREA"]]);
  const d = await S.daftarProsesRetur("utama", "FEBRUARI");
  assert.deepEqual(d.gelombang.map((x) => [x.ke, x.jumlah, x.total, x.terkunci]), [[1, 2, 1000000, false]]);
  assert.equal(d.laporan.find((x) => x.id === 1).status, "SUDAH DIBAYARKAN");
  assert.deepEqual(d.laporan.find((x) => x.id === 1).peringatan, []);                  // peringatan hanya untuk laporan yang belum diproses
});

test("pembayaran: daftar pembayaran bulan itu yang sudah ada diberitahukan (rekening lama beku di sana)", opsi, async () => {
  const { pg } = await siapkan();
  await pg.query("insert into pembayaran_batch (tahun, bulan, jenis) values (2027, 'FEBRUARI', 'DJPM'), (2027, 'MARET', 'DJPM')");
  assert.equal((await S.daftarProsesRetur("utama", "FEBRUARI")).daftarPembayaranBulanIni, 1);
  assert.equal((await S.daftarProsesRetur("utama", "MARET")).daftarPembayaranBulanIni, 1);
});

test("log server TANPA NIK/nama/rekening: sukses maupun galat (mis. tabel hilang) hanya mencatat id, bulan, jumlah, pengguna", opsi, async () => {
  const { pg } = await siapkan();
  const log = await tangkapLog(async () => {
    const g = await proses([1, 2, 3, 5]);
    await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [1], "REKENING DALAM STATUS TUTUP", "catatan");
    await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [2], null);
    await S.batalkanProsesLaporRetur("utama", 3, "alasan pembatalan uji");
    await S.kunciPerbaikanRetur("utama", g.perbaikanId);
    await S.hapusPerbaikanRetur("utama", g.perbaikanId);
    await pg.exec("drop table pembayaran_batch");
    assert.equal((await S.daftarProsesRetur("utama", "FEBRUARI")).sukses, false);          // galat Postgres -> pesan umum
  });
  assert.ok(log.length >= 6, log.join("\n"));
  tanpaDataPribadi(log);
  assert.ok(log.some((x) => /prosesRetur\.proses: bulan=FEBRUARI ke=1 n=3 tolak=1 oleh utama/.test(x)), log.join("\n"));
  assert.ok(log.some((x) => /prosesRetur\.daftar /.test(x)));
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// NAMA REKENING (pedoman user 2026-12-24; plans/plan-retur-nama-rekening.md Tahap 2): semua nama laporan yang ditampilkan Proses Retur =
// lapor_retur.nama_rekening (potret nama pada rekening saat lapor). Riwayat Edit (audit) TETAP nama penerima.
// ---------------------------------------------------------------------------------------------------------------------------------------
test("NAMA REKENING: daftar, rekap (urutan kecamatan lalu nama rekening) dan semua daftar 'ditolak' memakai nama pada rekening, bukan nama penerima; Riwayat Edit tetap nama penerima", opsi, async () => {
  const { pg } = await siapkan();
  // Nama penerima (KTP) dan nama rekening sengaja BERBEDA dan urutan abjadnya sengaja BERLAWANAN.
  for (const [id, ktp, rek] of [[1, "KTP A", "REK Z"], [2, "KTP B", "REK Y"], [3, "KTP C", "REK X"], [4, "KTP D", "REK W"], [5, "KTP E", "REK V"], [6, "KTP F", "REK U"]]) {
    await pg.query("update lapor_retur set nama_penerima = $2, nama_rekening = $3 where id = $1", [id, ktp, rek]);
  }
  const sebutan = (x) => x.map((r) => r.nama);
  const d = await S.daftarProsesRetur("utama", "FEBRUARI");
  assert.equal(d.sukses, true);
  assert.deepEqual([...sebutan(d.laporan)].sort(), ["REK U", "REK V", "REK W", "REK X", "REK Y", "REK Z"]);
  assert.deepEqual(d.laporan.map((x) => [x.id, x.nama, x.namaPenerima]).sort((a, b) => a[0] - b[0]).slice(0, 2), [[1, "REK Z", "KTP A"], [2, "REK Y", "KTP B"]], "nama tampil = nama rekening; nama penerima dikirim terpisah (untuk pencarian)");
  // Rekap: urut kecamatan, lalu nama pada rekening
  const rk = await S.rekapProsesRetur("utama", "FEBRUARI");
  assert.equal(rk.sukses, true);
  const urutBenar = [...rk.laporan].sort((x, y) => x.kecamatan.localeCompare(y.kecamatan) || x.nama.localeCompare(y.nama));
  assert.deepEqual(rk.laporan.map((x) => x.id), urutBenar.map((x) => x.id), "urutan rekap = kecamatan, nama pada rekening");
  assert.ok(!JSON.stringify(rk.laporan).includes("KTP "));
  // Daftar ditolak: rekening ganda (id 5), status salah (tandai dibayar pada laporan DIUSULKAN), kendala tak cocok
  const r = await proses([5, 1]);
  assert.deepEqual(r.ditolak.map((x) => [x.id, x.nama]), [[5, "REK V"]]);
  const by = await S.tandaiDibayarLaporRetur("utama", "FEBRUARI", [4], null);
  assert.deepEqual(by.ditolak.map((x) => [x.id, x.nama]), [[4, "REK W"]]);
  const kd = await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [4], "REKENING TIDAK DITEMUKAN", "");
  assert.deepEqual(kd.ditolak.map((x) => [x.id, x.nama]), [[4, "REK W"]]);
  const kd2 = await S.tandaiKendalaLaporRetur("utama", "FEBRUARI", [2], "REKENING TIDAK DITEMUKAN", "");
  assert.ok(!JSON.stringify(kd2).includes("KTP "));
  // Riwayat Edit (audit): nama PENERIMA (tabel penerima), bukan nama pada rekening laporan
  const riw = await baris(pg, "select distinct nama_penerima from riwayat_edit");
  assert.ok(riw.length > 0 && riw.every((x) => x.nama_penerima === "WARGA SATU"), JSON.stringify(riw));
});
