// Lapor Retur, Tahap 3: aksi server (domains/laporRetur.ts) di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI. Rencana: plans/plan-lapor-retur.md.
// Uji database dilewati bila PGlite tidak tersedia (set PGLITE_DIR). Layanan Drive (GAS) ditiru lewat globalThis.__ujiGasLapor.
// Semua data REKAAN (WARGA SATU..., NIK/rekening berpola 9990...); jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/server-lapor-retur.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const AKSI = ["getKonteksLaporRetur", "daftarReturWilayahSaya", "periksaNikLaporRetur", "simpanLaporRetur", "daftarLaporReturSaya", "batalkanLaporRetur", "perbaruiLaporRetur"];

test("kabel: tujuh aksi terdaftar di server, dan ditolak untuk VERIFIKATOR oleh gerbang daftar-putih", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  for (const a of AKSI) {
    assert.match(peta, new RegExp("\\b" + a + ","), a);
    assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", a), true, a);
  }
});

const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/laporRetur.ts") : null;

const U = "00000000-0000-0000-0000-0000000000a1";   // Admin Utama
const K1 = "00000000-0000-0000-0000-0000000000a2";  // Kecamatan MEDAN AREA
const K2 = "00000000-0000-0000-0000-0000000000a3";  // Kecamatan MEDAN DENAI
const KM = "00000000-0000-0000-0000-0000000000a4";  // Kemenag (GURU MAGHRIB MENGAJI)
const MU = "00000000-0000-0000-0000-0000000000a5";  // MUI
const [A, B, C, D, E, F] = ["01", "02", "03", "04", "05", "06"].map((x) => "99900000000000" + x);
const NIK17 = "99900000000000071";
const REK_LAMA = "99900000000001";
const FOTO = () => ({ KTP: { mimeType: "image/jpeg", dataBase64: "/9j/4AAQSkZJRg==" }, BUKU_REKENING: { mimeType: "application/pdf", dataBase64: "JVBERi0xLjQK" } });
const ISIAN = (lain = {}) => ({
  bulan: "FEBRUARI", nik: A, jenisPerbaikan: "REKENING SALAH", rekeningBaru: "99900000000099", namaPadaRekening: "warga satu",
  noKontak: "0812-3456", keterangan: "rekening ditutup", namaPelapor: "petugas uji", jabatanPelapor: "operator", ...lain,
});

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null, nama_lengkap text, jabatan text, nomor_hp text);
    insert into akun values ('${U}','utama','ADMIN UJI','KEPALA','0811'), ('${K1}','kec1','PETUGAS SATU','OPERATOR','0812'),
      ('${K2}','kec2','PETUGAS DUA','OPERATOR','0813'), ('${KM}','kem','PETUGAS KEMENAG','STAF','0814'), ('${MU}','mui','PETUGAS MUI','STAF','0815');
    create table data_detail (id bigint primary key, tahun int, nama text, nik text, layanan text, kecamatan text, kelurahan text, tempat_tugas text, no_kontak text, status text default 'AKTIF', nama_rekening text);
    insert into data_detail values
      (1, 2027, 'WARGA SATU',   '${A}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU', 'MASJID A', '0811000001'),
      (2, 2027, 'WARGA DUA',    '${B}', 'IMAM MASJID',          'MEDAN AREA',  'KEL SATU', 'MASJID B', null),
      (3, 2027, 'WARGA TIGA',   '${C}', 'BILAL JENAZAH',        'MEDAN DENAI', 'KEL DUA',  'MASJID C', '0811000003'),
      (4, 2027, 'WARGA EMPAT',  '${D}', 'USTADZ',               'MEDAN AREA',  'KEL SATU', 'MASJID D', '0811000004'),
      (5, 2027, 'WARGA LIMA',   '${E}', 'GURU MAGHRIB MENGAJI', 'MEDAN AREA',  'KEL SATU', 'MASJID E', '0811000005'),
      (6, 2027, 'WARGA ENAM',   '${F}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU', 'MASJID F', '0811000006'),
      (7, 2027, 'WARGA TUJUH',  '${NIK17}', 'BILAL JENAZAH',    'MEDAN AREA',  'KEL SATU', 'MASJID G', '0811000007'),
      (8, 2026, 'WARGA SATU',   '${A}', 'BILAL JENAZAH',        'MEDAN DENAI', 'KEL DUA',  'LAMA',     '0');
    update data_detail set status = 'TIDAK AKTIF' where tahun = 2026;   -- baris 2026 yang sama NIK-nya tidak boleh memengaruhi apa pun
  `);
  await pg.exec(baca("supabase/migrations/20261221230000_retur_bulanan.sql"));
  await pg.exec(baca("supabase/migrations/20261222120000_lapor_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261224120000_proses_retur.sql"));   // kolom kendala/catatan_admin/perbaikan_id dipakai daftar laporan
  await pg.exec(baca("supabase/migrations/20261224150000_lapor_retur_nama_rekening.sql"));   // nama pada rekening (potret saat lapor)
  // Data Retur FEBRUARI: A, B, C, D, E, NIK17 cocok; satu baris NAMA BERBEDA (tanpa NIK). MARET: hanya F.
  await pg.exec(`
    insert into retur_bulan (tahun, bulan, nama_berkas) values (2027, 'FEBRUARI', 'f.xlsx'), (2027, 'MARET', 'm.xlsx');
    insert into retur_bulan_baris (retur_bulan_id, no, nama_rekening_bank, nomor_rekening, hasil_cocok, nik) values
      (1, 1, 'WARGA SATU BANK', '${REK_LAMA}', 'COCOK', '${A}'),
      (1, 2, 'WARGA DUA BANK',  '99900000000002', 'COCOK', '${B}'),
      (1, 3, 'WARGA TIGA BANK', '99900000000003', 'COCOK', '${C}'),
      (1, 4, 'WARGA EMPAT BANK','99900000000004', 'COCOK', '${D}'),
      (1, 5, 'WARGA LIMA BANK', '99900000000005', 'COCOK', '${E}'),
      (1, 6, 'ORANG LAIN',      '99900000000006', 'NAMA BERBEDA', ''),
      (1, 7, 'WARGA TUJUH BANK','99900000000007', 'COCOK', '${NIK17}'),
      (2, 1, 'WARGA ENAM BANK', '99900000000008', 'COCOK', '${F}');
  `);
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = {
    utama: { akunId: U, username: "utama", role: "UTAMA", kecamatan: "", userId: "ADMIN UTAMA" },
    kec1: { akunId: K1, username: "kec1", role: "KECAMATAN", kecamatan: "MEDAN AREA", userId: "KEC MEDAN AREA" },
    kec2: { akunId: K2, username: "kec2", role: "KECAMATAN", kecamatan: "MEDAN DENAI", userId: "KEC MEDAN DENAI" },
    kem: { akunId: KM, username: "kem", role: "GURU MAGHRIB MENGAJI", kecamatan: "", userId: "GMM" },
    mui: { akunId: MU, username: "mui", role: "MUI", kecamatan: "", userId: "MUI" },
    verif: { akunId: U, username: "v", role: "VERIFIKATOR", kecamatan: "", userId: "V" },
    asing: { akunId: U, username: "x", role: "PERAN ASING", kecamatan: "", userId: "X" },
  };
  const gas = { panggilan: [], gagalSimpan: null, gerbang: null };
  globalThis.__ujiGasLapor = async (aksi, k) => {
    gas.panggilan.push({ aksi, k: JSON.parse(JSON.stringify(k)) });
    if (aksi === "simpanBerkasLaporRetur") {
      if (gas.gerbang) await gas.gerbang();
      if (gas.gagalSimpan) return gas.gagalSimpan;
      const n = gas.panggilan.filter((p) => p.aksi === aksi).length;
      return { sukses: true, folderId: "FOLDER-" + k.nik, link: { KTP: "https://drive.example/ktp" + n, BUKU_REKENING: "https://drive.example/buku" + n } };
    }
    return gas.buang ? gas.buang() : { sukses: true, jumlah: 2 };
  };
  return { pg, gas };
}
const jumlah = async (pg, t) => (await pg.query(`select count(*)::int n from ${t}`)).rows[0].n;
const lapor = (tk, isian = ISIAN(), foto = FOTO()) => S.simpanLaporRetur(tk, isian, foto);

test("peran: MUI, Verifikator, peran asing, dan tanpa sesi ditolak di SEMUA aksi tanpa menulis dan tanpa memanggil Drive", opsi, async () => {
  const { pg, gas } = await siapkan();
  for (const tk of ["mui", "verif", "asing", "tidak-ada", ""]) {
    for (const r of [
      await S.getKonteksLaporRetur(tk), await S.daftarReturWilayahSaya(tk, "FEBRUARI"), await S.periksaNikLaporRetur(tk, "FEBRUARI", A),
      await S.simpanLaporRetur(tk, ISIAN(), FOTO()), await S.daftarLaporReturSaya(tk, "FEBRUARI"), await S.batalkanLaporRetur(tk, 1, "x"),
      await S.perbaruiLaporRetur(tk, 1, ISIAN(), FOTO()), await S.perbaruiLaporRetur(tk, 1, ISIAN(), null),
    ]) {
      assert.equal(r.sukses, false, tk);
      assert.equal(r.baris, undefined);
      assert.equal(r.daftar, undefined);
      assert.equal(r.isian, undefined);
    }
  }
  assert.equal(gas.panggilan.length, 0);
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
  assert.match((await S.getKonteksLaporRetur("mui")).pesan, /Admin Utama.*Kecamatan.*Kemenag/);
});

test("konteks: bulan yang sudah diimpor (urut kalender), 4 jenis perbaikan (K3/K10), dan profil pelapor", opsi, async () => {
  await siapkan();
  for (const tk of ["utama", "kec1", "kem"]) {
    const r = await S.getKonteksLaporRetur(tk);
    assert.equal(r.sukses, true, tk);
    assert.deepEqual(r.bulan, [{ bulan: "FEBRUARI", cocok: 6 }, { bulan: "MARET", cocok: 1 }]);
    assert.deepEqual(r.jenisPerbaikan, [
      { kode: "REKENING SALAH", rekeningBaru: true }, { kode: "GANTI NOMOR REKENING", rekeningBaru: true },
      { kode: "DORMAN ATAU AKTIVASI REKENING", rekeningBaru: false }, { kode: "NAMA PADA REKENING SALAH", rekeningBaru: false },
    ]);
  }
  assert.deepEqual((await S.getKonteksLaporRetur("kec1")).profil, { nama: "PETUGAS SATU", jabatan: "OPERATOR", noHp: "0812" });
});

test("daftar retur wilayah: hanya baris COCOK dalam akses (Utama semua; Kecamatan wilayahnya, bukan layanan Kemenag; Kemenag layanannya)", opsi, async () => {
  await siapkan();
  const nik = (r) => r.baris.map((x) => x.nik);
  assert.deepEqual(nik(await S.daftarReturWilayahSaya("utama", "februari")), [A, B, C, D, E, NIK17]);
  assert.deepEqual(nik(await S.daftarReturWilayahSaya("kec1", "FEBRUARI")), [A, B, D, NIK17]);      // Ustadz (input MUI) ikut: dilaporkan Kecamatan wilayah tugas
  assert.deepEqual(nik(await S.daftarReturWilayahSaya("kec2", "FEBRUARI")), [C]);
  assert.deepEqual(nik(await S.daftarReturWilayahSaya("kem", "FEBRUARI")), [E]);
  const r = (await S.daftarReturWilayahSaya("kec1", "FEBRUARI")).baris[0];
  assert.deepEqual({ nama: r.nama, layanan: r.layanan, kecamatan: r.kecamatan, kelurahan: r.kelurahan, rekeningLama: r.rekeningLama, namaRekeningBank: r.namaRekeningBank, noKontak: r.noKontak, nikValid: r.nikValid, laporan: r.laporan, aktif: r.aktif, statusPenerima: r.statusPenerima },
    { nama: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", rekeningLama: REK_LAMA, namaRekeningBank: "WARGA SATU BANK", noKontak: "0811000001", nikValid: true, laporan: null, aktif: true, statusPenerima: "AKTIF" });
  assert.equal((await S.daftarReturWilayahSaya("kec1", "FEBRUARI")).baris.find((x) => x.nik === NIK17).nikValid, false);
  assert.match((await S.daftarReturWilayahSaya("kec1", "APRIL")).pesan, /belum diimpor/);
  assert.match((await S.daftarReturWilayahSaya("kec1", "BUKAN")).pesan, /tidak valid/);
});

test("periksa NIK: tabel keputusan; di luar akses TANPA nama; bukan Data Retur memakai kalimat aturan 2 (+ bulan lain bila ada)", opsi, async () => {
  await siapkan();
  assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", "123")).sukses, false);
  assert.match((await S.periksaNikLaporRetur("kec1", "FEBRUARI", "123")).pesan, /16 digit/);
  assert.match((await S.periksaNikLaporRetur("kec1", "APRIL", A)).pesan, /belum diimpor/);

  // Di luar akses (penerima ada, wilayah lain) dan tidak terdaftar sama sekali: pesan sama, nama tidak bocor.
  const luar = await S.periksaNikLaporRetur("kec1", "FEBRUARI", C);
  const asing = await S.periksaNikLaporRetur("kec1", "FEBRUARI", "9990000000009999");
  for (const r of [luar, asing]) {
    assert.equal(r.sukses, true);
    assert.equal(r.boleh, false);
    assert.equal(r.kode, "DI_LUAR_AKSES");
    assert.doesNotMatch(JSON.stringify(r), /WARGA TIGA/);
  }
  assert.equal(luar.pesan, `NIK ${C} tidak terdaftar sebagai penerima dalam wilayah/akses Anda.`);
  // Kemenag tidak melihat layanan Kecamatan dan sebaliknya.
  assert.equal((await S.periksaNikLaporRetur("kem", "FEBRUARI", A)).kode, "DI_LUAR_AKSES");
  assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", E)).kode, "DI_LUAR_AKSES");

  // Dalam akses tetapi bukan Data Retur bulan itu (aturan 2) -- dan ada di bulan lain.
  const bukan = await S.periksaNikLaporRetur("kec1", "FEBRUARI", F);
  assert.deepEqual([bukan.boleh, bukan.kode, bukan.nama, bukan.bulanLain], [false, "BUKAN_DATA_RETUR", "WARGA ENAM", ["MARET"]]);
  assert.equal(bukan.pesan, `NIK ${F} Atas Nama WARGA ENAM tidak termasuk sebagai Data Retur (terdapat di Data Retur bulan MARET).`);
  assert.equal((await S.periksaNikLaporRetur("kec1", "MARET", F)).boleh, true);

  // Lolos: isian otomatis dari database.
  const ok = await S.periksaNikLaporRetur("kec1", "FEBRUARI", ` ${A.slice(0, 5)} ${A.slice(5)} `);   // spasi dibersihkan
  assert.equal(ok.boleh, true);
  assert.deepEqual(ok.isian, { nik: A, nama: "WARGA SATU", namaPenerima: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", noKontak: "0811000001", rekeningLama: REK_LAMA, namaRekeningBank: "WARGA SATU BANK" });
  // Data Ustadz (input MUI) dilaporkan Kecamatan wilayah tugasnya; Kecamatan lain tidak.
  assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", D)).boleh, true);
  assert.equal((await S.periksaNikLaporRetur("kec2", "FEBRUARI", D)).kode, "DI_LUAR_AKSES");
  assert.equal((await S.periksaNikLaporRetur("utama", "FEBRUARI", C)).boleh, true);
});

test("simpan: laporan + log tersimpan; isian otomatis dari DATABASE (kiriman browser diabaikan); berkas dikirim ke Drive dengan kode yang sama dengan yang disimpan", opsi, async () => {
  const { pg, gas } = await siapkan();
  const r = await lapor("kec1", ISIAN({ nama: "NAMA PALSU", layanan: "PALSU", kecamatan: "MEDAN DENAI", rekeningLama: "000", tahun: 1999 }));
  assert.equal(r.sukses, true, r.pesan);
  assert.equal(await jumlah(pg, "lapor_retur"), 1);
  const l = (await pg.query("select * from lapor_retur")).rows[0];
  assert.deepEqual(
    { tahun: l.tahun, bulan: l.bulan, nik: l.nik, ddid: String(l.data_detail_id), nama: l.nama_penerima, namaRek: l.nama_rekening, lay: l.layanan, kec: l.kecamatan, kel: l.kelurahan, rl: l.rekening_lama, nb: l.nama_rekening_bank, st: l.status },
    { tahun: 2027, bulan: "FEBRUARI", nik: A, ddid: "1", nama: "WARGA SATU", namaRek: "WARGA SATU", lay: "BILAL JENAZAH", kec: "MEDAN AREA", kel: "KEL SATU", rl: REK_LAMA, nb: "WARGA SATU BANK", st: "DIUSULKAN" },
  );
  assert.deepEqual(
    { jenis: l.jenis_perbaikan, rb: l.rekening_baru, npr: l.nama_pada_rekening, kontak: l.no_kontak, ket: l.keterangan, pel: l.nama_pelapor, jab: l.jabatan_pelapor, akun: l.pelapor_akun_id, user: l.pelapor_username, role: l.pelapor_role },
    { jenis: "REKENING SALAH", rb: "99900000000099", npr: "WARGA SATU", kontak: "08123456", ket: "rekening ditutup", pel: "PETUGAS UJI", jab: "OPERATOR", akun: K1, user: "kec1", role: "KECAMATAN" },
  );
  // Drive: dipanggil sekali; kolom wilayah dari database; kode sama dengan yang disimpan (dipakai untuk membuang saat batal).
  assert.equal(gas.panggilan.length, 1);
  const g = gas.panggilan[0];
  assert.equal(g.aksi, "simpanBerkasLaporRetur");
  assert.deepEqual({ bulan: g.k.bulan, kecamatan: g.k.kecamatan, nama: g.k.nama, nik: g.k.nik }, { bulan: "FEBRUARI", kecamatan: "MEDAN AREA", nama: "WARGA SATU", nik: A });
  assert.match(g.k.kode, /^[A-Z0-9]{12}$/);
  assert.equal(l.kode_berkas, g.k.kode);
  assert.deepEqual(Object.keys(g.k.berkas).sort(), ["BUKU_REKENING", "KTP"]);
  assert.equal(l.folder_drive_id, "FOLDER-" + A);
  assert.deepEqual([l.berkas_ktp_url, l.berkas_buku_url], ["https://drive.example/ktp1", "https://drive.example/buku1"]);
  const log = (await pg.query("select aksi, username, akun_id, keterangan from lapor_retur_log")).rows;
  assert.deepEqual(log.map((x) => [x.aksi, x.username, x.akun_id, x.keterangan]), [["LAPOR", "kec1", K1, "REKENING SALAH"]]);
});

test("simpan: nomor kontak kosong -> dipakai nomor di data penerima; kode berkas berbeda tiap laporan", opsi, async () => {
  const { pg, gas } = await siapkan();
  await lapor("kec1", ISIAN({ noKontak: "" }));
  await lapor("kec1", ISIAN({ nik: B, noKontak: "" }));
  const rows = (await pg.query("select nik, no_kontak, kode_berkas from lapor_retur order by id")).rows;
  assert.equal(rows[0].no_kontak, "0811000001");
  assert.equal(rows[1].no_kontak, "");            // data penerima B memang tanpa kontak
  assert.notEqual(rows[0].kode_berkas, rows[1].kode_berkas);
  assert.equal(gas.panggilan.length, 2);
});

test("K10: Rekening Baru wajib 14 digit hanya untuk REKENING SALAH / GANTI NOMOR REKENING; DORMAN dan NAMA PADA REKENING SALAH tidak menyimpannya", opsi, async () => {
  const { pg } = await siapkan();
  for (const jenis of ["REKENING SALAH", "GANTI NOMOR REKENING"]) {
    for (const rb of ["", undefined, "123", "9990000000009A", "999000000000991", REK_LAMA]) {
      const r = await lapor("kec1", ISIAN({ jenisPerbaikan: jenis, rekeningBaru: rb }));
      assert.equal(r.sukses, false, `${jenis} / ${rb}`);
      assert.match(r.pesan, /Rekening baru/);
    }
  }
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
  assert.equal((await lapor("kec1", ISIAN({ jenisPerbaikan: "DORMAN ATAU AKTIVASI REKENING", rekeningBaru: "" }))).sukses, true);
  assert.equal((await lapor("kec1", ISIAN({ nik: B, jenisPerbaikan: "NAMA PADA REKENING SALAH", rekeningBaru: "99900000000098" }))).sukses, true);
  const rows = (await pg.query("select jenis_perbaikan, rekening_baru, nama_pada_rekening from lapor_retur order by id")).rows;
  assert.deepEqual(rows.map((r) => r.rekening_baru), ["", ""]);                       // yang dikirim untuk jenis tanpa rekening baru diabaikan
  assert.ok(rows.every((r) => r.nama_pada_rekening === "WARGA SATU"));
  assert.equal((await lapor("kec1", ISIAN({ nik: C, jenisPerbaikan: "GANTI NOMOR REKENING", rekeningBaru: "99900000000097" }))).sukses, false);   // C di luar akses kec1
  assert.equal((await lapor("utama", ISIAN({ nik: C, jenisPerbaikan: "GANTI NOMOR REKENING", rekeningBaru: "99900000000097" }))).sukses, true);
});

const SALAH = [
  ["bulan tidak valid", { bulan: "FEB" }, null, /Bulan retur tidak valid/],
  ["NIK 15 digit", { nik: A.slice(1) }, null, /16 digit/],
  ["NIK 17 digit (data penerima rusak): pesan menunjuk ke perbaikan data penerima", { nik: NIK17 }, null, /perbaiki data penerima/],
  ["jenis perbaikan di luar daftar", { jenisPerbaikan: "LAINNYA" }, null, /Jenis perbaikan tidak valid/],
  ["jenis perbaikan kosong", { jenisPerbaikan: "" }, null, /Jenis perbaikan tidak valid/],
  ["nama pada rekening kosong", { namaPadaRekening: "   " }, null, /Nama pada rekening wajib/],
  ["nama pelapor kosong", { namaPelapor: "" }, null, /Nama pelapor wajib/],
  ["tanpa berkas sama sekali", {}, {}, /wajib diunggah/],
  ["tanpa berkas (null)", {}, null, /wajib diunggah/],
  ["hanya KTP", {}, { KTP: FOTO().KTP }, /wajib diunggah/],
  ["hanya buku rekening", {}, { BUKU_REKENING: FOTO().BUKU_REKENING }, /wajib diunggah/],
  ["berkas ketiga ikut dikirim", {}, { ...FOTO(), LAIN: FOTO().KTP }, /wajib diunggah/],
  ["tipe berkas GIF", {}, { ...FOTO(), KTP: { mimeType: "image/gif", dataBase64: "R0lGOA==" } }, /Foto KTP: tipe berkas tidak valid/],
  ["tipe berkas HTML pada buku rekening", {}, { ...FOTO(), BUKU_REKENING: { mimeType: "text/html", dataBase64: "PGh0bWw+" } }, /Foto Buku Rekening: tipe/],
  ["isi berkas kosong", {}, { ...FOTO(), KTP: { mimeType: "image/png", dataBase64: "" } }, /Foto KTP wajib/],
  ["isi bukan base64", {}, { ...FOTO(), KTP: { mimeType: "image/png", dataBase64: "bukan base64!!" } }, /isi berkas tidak valid/],
  ["berkas melebihi 2 MB", {}, { ...FOTO(), BUKU_REKENING: { mimeType: "application/pdf", dataBase64: "A".repeat(2.8 * 1024 * 1024) } }, /melebihi 2 MB/],
];
for (const [nama, ubah, foto, pola] of SALAH) {
  test("simpan ditolak sebelum menyentuh Drive/database: " + nama, opsi, async () => {
    const { pg, gas } = await siapkan();
    const r = await S.simpanLaporRetur("kec1", ISIAN(ubah), foto === null && nama.includes("null") ? null : foto === null ? FOTO() : foto);
    assert.equal(r.sukses, false);
    assert.match(r.pesan, pola);
    assert.equal(gas.panggilan.length, 0);
    assert.equal(await jumlah(pg, "lapor_retur"), 0);
  });
}

test("simpan: penerima di luar akses / bukan Data Retur bulan itu / sudah dilaporkan ditolak dengan pesan aturan, tanpa Drive", opsi, async () => {
  const { pg, gas } = await siapkan();
  const luar = await lapor("kec1", ISIAN({ nik: C }));
  assert.equal(luar.pesan, `NIK ${C} tidak terdaftar sebagai penerima dalam wilayah/akses Anda.`);
  assert.doesNotMatch(JSON.stringify(luar), /WARGA TIGA/);
  assert.equal((await lapor("kec1", ISIAN({ nik: E }))).pesan.includes("tidak terdaftar"), true);          // layanan Kemenag
  assert.equal((await lapor("kem", ISIAN({ nik: A }))).pesan.includes("tidak terdaftar"), true);
  assert.equal((await lapor("kec1", ISIAN({ nik: F }))).pesan, `NIK ${F} Atas Nama WARGA ENAM tidak termasuk sebagai Data Retur (terdapat di Data Retur bulan MARET).`);
  assert.match((await lapor("kec1", ISIAN({ bulan: "APRIL" }))).pesan, /belum diimpor/);
  assert.equal(gas.panggilan.length, 0);
  assert.equal(await jumlah(pg, "lapor_retur"), 0);

  assert.equal((await lapor("kec1")).sukses, true);
  const dua = await lapor("kec1");
  assert.equal(dua.sukses, false);
  assert.match(dua.pesan, new RegExp(`NIK ${A} Atas Nama WARGA SATU sudah dilaporkan pada \\d{2}-\\d{2}-\\d{4} \\d{2}:\\d{2} oleh PETUGAS UJI\\.`));
  assert.equal(gas.panggilan.length, 1, "laporan ganda tidak mengirim berkas lagi");
  assert.equal(await jumlah(pg, "lapor_retur"), 1);
  // Melapor dengan peran lain (Admin Utama) untuk NIK yang sama juga ditolak: satu laporan aktif per NIK per bulan.
  assert.equal((await lapor("utama")).sukses, false);
  // Bulan lain tetap boleh bila NIK-nya ada di bulan itu.
  assert.equal((await lapor("kec1", ISIAN({ bulan: "MARET", nik: F }))).sukses, true);
});

test("simpan: teks panjang dipotong (nama 100, keterangan 500); nama dan jabatan dijadikan huruf besar", opsi, async () => {
  const { pg } = await siapkan();
  const r = await lapor("kec1", ISIAN({ namaPelapor: "a".repeat(300), keterangan: "k".repeat(900), jabatanPelapor: "j".repeat(250), namaPadaRekening: "n".repeat(300) }));
  assert.equal(r.sukses, true, r.pesan);
  const l = (await pg.query("select nama_pelapor, keterangan, jabatan_pelapor, nama_pada_rekening from lapor_retur")).rows[0];
  assert.deepEqual([l.nama_pelapor.length, l.keterangan.length, l.jabatan_pelapor.length, l.nama_pada_rekening.length], [100, 500, 100, 100]);
  assert.equal(l.nama_pelapor, "A".repeat(100));
});

test("Drive gagal / tidak menjawab: tidak ada laporan, pesan jelas, tidak ada pembuangan (belum ada berkas yang perlu dibuang)", opsi, async () => {
  const { pg, gas } = await siapkan();
  gas.gagalSimpan = { sukses: false, pesan: "Gagal menyimpan berkas ke Drive: Drive penuh" };
  const r = await lapor("kec1");
  assert.equal(r.sukses, false);
  assert.equal(r.pesan, "Berkas gagal disimpan ke Drive. Silakan coba lagi; bila terus gagal, hubungi Admin Utama.");   // galat teknis tidak diteruskan
  gas.gagalSimpan = { sukses: true };   // jawaban cacat: tanpa folderId/tautan
  assert.equal((await lapor("kec1")).sukses, false);
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
  assert.deepEqual(gas.panggilan.map((p) => p.aksi), ["simpanBerkasLaporRetur", "simpanBerkasLaporRetur"]);
  // Pulih: setelah Drive normal, NIK yang sama bisa dilaporkan.
  gas.gagalSimpan = null;
  assert.equal((await lapor("kec1")).sukses, true);
});

test("Drive melempar galat: pesan umum (bukan galat mentah), tidak ada laporan", opsi, async () => {
  const { pg } = await siapkan();
  globalThis.__ujiGasLapor = async () => { throw new Error("rahasia internal 12345"); };
  const r = await lapor("kec1");
  assert.equal(r.sukses, false);
  assert.doesNotMatch(r.pesan, /rahasia internal/);
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
});

test("dua kiriman BERBARENGAN untuk NIK yang sama: hanya satu laporan; berkas kiriman yang kalah dibuang dari Drive (tidak ada berkas yatim)", opsi, async () => {
  const { pg, gas } = await siapkan();
  let tiba = 0, lepas;
  const gerbang = new Promise((res) => { lepas = res; });
  gas.gerbang = async () => { if (++tiba === 2) lepas(); await gerbang; };      // keduanya lolos pemeriksaan awal sebelum salah satu menulis
  const [x, y] = await Promise.all([lapor("kec1"), lapor("kec1")]);
  assert.deepEqual([x.sukses, y.sukses].sort(), [false, true]);
  const kalah = x.sukses ? y : x;
  assert.match(kalah.pesan, new RegExp(`NIK ${A} sudah dilaporkan untuk bulan FEBRUARI`));
  assert.equal(await jumlah(pg, "lapor_retur"), 1);
  assert.equal(await jumlah(pg, "lapor_retur_log"), 1);
  const simpan = gas.panggilan.filter((p) => p.aksi === "simpanBerkasLaporRetur");
  const buang = gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur");
  assert.equal(simpan.length, 2);
  assert.equal(buang.length, 1);
  const menang = (await pg.query("select kode_berkas from lapor_retur")).rows[0].kode_berkas;
  assert.notEqual(buang[0].k.kode, menang, "yang dibuang adalah berkas kiriman yang kalah, bukan yang menang");
  assert.equal(buang[0].k.folderId, "FOLDER-" + A);
});

// ---------------------------------------------------------------- daftar laporan + pembatalan
test("daftar laporan: Admin Utama semua; Kecamatan hanya wilayah/aksesnya (+ laporannya sendiri); bolehBatal sesuai pemilik/status", opsi, async () => {
  const { pg } = await siapkan();
  await lapor("kec1");                                    // A (kec1)
  await lapor("kec2", ISIAN({ nik: C }));                 // C (kec2)
  await lapor("kem", ISIAN({ nik: E }));                  // E (kemenag)
  const nik = (r) => r.daftar.map((x) => x.nik).sort();
  assert.deepEqual(nik(await S.daftarLaporReturSaya("utama", "FEBRUARI")), [A, C, E].sort());
  assert.deepEqual(nik(await S.daftarLaporReturSaya("kec1", "FEBRUARI")), [A]);
  assert.deepEqual(nik(await S.daftarLaporReturSaya("kec2", "FEBRUARI")), [C]);
  assert.deepEqual(nik(await S.daftarLaporReturSaya("kem", "FEBRUARI")), [E]);
  assert.deepEqual((await S.daftarLaporReturSaya("utama", "MARET")).daftar, []);
  const a = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual([a.status, a.milikSaya, a.bolehBatal, a.pelapor, a.jenisPerbaikan], ["DIUSULKAN", true, true, "PETUGAS UJI", "REKENING SALAH"]);
  // Akun Kecamatan lain di wilayah yang sama melihat, tetapi tidak boleh membatalkan milik orang lain.
  await pg.query(`update lapor_retur set pelapor_akun_id = '${K2}' where nik = '${A}'`);
  const b = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual([b.milikSaya, b.bolehBatal], [false, false]);
  assert.equal((await S.daftarLaporReturSaya("utama", "FEBRUARI")).daftar.find((x) => x.nik === A).bolehBatal, true);
  // Laporan milik sendiri tetap terlihat walau penerimanya kemudian pindah wilayah di luar akses.
  await pg.exec(`update lapor_retur set pelapor_akun_id = '${K1}' where nik = '${A}'; update data_detail set kecamatan = 'MEDAN DENAI' where id = 1; update lapor_retur set kecamatan = 'MEDAN DENAI' where nik = '${A}'`);
  assert.deepEqual(nik(await S.daftarLaporReturSaya("kec1", "FEBRUARI")), [A]);
});

test("daftar retur wilayah: baris yang sudah dilaporkan memuat penanda laporan; yang dibatalkan kembali kosong", opsi, async () => {
  await siapkan();
  const r = await lapor("kec1");
  const ada = (await S.daftarReturWilayahSaya("kec1", "FEBRUARI"));
  assert.equal(ada.baris.find((x) => x.nik === A).laporan.status, "DIUSULKAN");
  assert.deepEqual(ada.ringkasan, { jumlah: 4, sudahDilaporkan: 1 });
  assert.equal((await S.batalkanLaporRetur("kec1", r.id, "salah NIK")).sukses, true);
  const sesudah = await S.daftarReturWilayahSaya("kec1", "FEBRUARI");
  assert.equal(sesudah.baris.find((x) => x.nik === A).laporan, null);
  assert.deepEqual(sesudah.ringkasan, { jumlah: 4, sudahDilaporkan: 0 });
});

test("batal: pelapor sendiri; Drive diminta membuang berkas BERTANDA KODE laporan itu; log BATAL; NIK boleh dilaporkan lagi dengan kode baru", opsi, async () => {
  const { pg, gas } = await siapkan();
  const r = await lapor("kec1");
  const awal = (await pg.query("select kode_berkas, folder_drive_id, diubah_at from lapor_retur")).rows[0];
  await new Promise((s) => setTimeout(s, 15));
  const b = await S.batalkanLaporRetur("kec1", String(r.id), "  salah   NIK  ");
  assert.deepEqual([b.sukses, b.pesan], [true, "Laporan dibatalkan."]);
  const l = (await pg.query("select status, diubah_at from lapor_retur")).rows[0];
  assert.equal(l.status, "DIBATALKAN");
  assert.ok(new Date(l.diubah_at) > new Date(awal.diubah_at), "diubah_at harus diisi saat UPDATE (tabel tanpa trigger)");
  const buang = gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur");
  assert.equal(buang.length, 1);
  assert.deepEqual(buang[0].k, { folderId: awal.folder_drive_id, kode: awal.kode_berkas });
  const log = (await pg.query("select aksi, username, keterangan from lapor_retur_log order by id")).rows;
  assert.deepEqual(log.map((x) => [x.aksi, x.username, x.keterangan]), [["LAPOR", "kec1", "REKENING SALAH"], ["BATAL", "kec1", "salah NIK"]]);
  // Lapor ulang
  const ulang = await lapor("kec1");
  assert.equal(ulang.sukses, true, ulang.pesan);
  const kode = (await pg.query("select kode_berkas, status from lapor_retur order by id")).rows;
  assert.deepEqual(kode.map((x) => x.status), ["DIBATALKAN", "DIUSULKAN"]);
  assert.notEqual(kode[0].kode_berkas, kode[1].kode_berkas);
  // Batal dua kali ditolak.
  assert.match((await S.batalkanLaporRetur("kec1", r.id, "")).pesan, /sudah diproses/);
});

test("batal: akun lain (Kecamatan lain, Kemenag) ditolak; Admin Utama boleh; status selain DIUSULKAN tidak bisa dibatalkan; id aneh ditolak", opsi, async () => {
  const { pg, gas } = await siapkan();
  const r = await lapor("kec1");
  for (const tk of ["kec2", "kem"]) {
    const x = await S.batalkanLaporRetur(tk, r.id, "iseng");
    assert.equal(x.sukses, false, tk);
    assert.match(x.pesan, /Hanya pelapor atau Admin Utama/);
  }
  for (const id of ["", "abc", "1; drop table lapor_retur", -1, 0, 99999, null, undefined, "1.5"]) {
    assert.equal((await S.batalkanLaporRetur("kec1", id, "x")).sukses, false, String(id));
  }
  assert.equal((await pg.query("select status from lapor_retur")).rows[0].status, "DIUSULKAN");
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur").length, 0);
  await pg.query("insert into retur_perbaikan (tahun, bulan, ke) values (2027, 'FEBRUARI', 1)");
  for (const st of ["DIPROSES", "KENDALA", "SUDAH DIBAYARKAN"]) {
    // batasan migrasi proses_retur: DIPROSES/SUDAH DIBAYARKAN wajib punya gelombang; KENDALA wajib beralasan
    await pg.query("update lapor_retur set status = $1, perbaikan_id = 1, perbaikan_ke = 1, kendala = case when $1 = 'KENDALA' then 'BERKAS TIDAK SESUAI' else '' end", [st]);
    const x = await S.batalkanLaporRetur("kec1", r.id, "");
    assert.equal(x.sukses, false, st);
    assert.match(x.pesan, /sudah diproses/);
    assert.equal((await S.batalkanLaporRetur("utama", r.id, "")).sukses, false, "Admin Utama pun tidak: sudah diproses");
  }
  // DIUSULKAN yang belum pernah diproses (tanpa gelombang) boleh dibatalkan Admin Utama.
  await pg.query("update lapor_retur set status = 'DIUSULKAN', perbaikan_id = null, perbaikan_ke = null, kendala = ''");
  assert.equal((await S.batalkanLaporRetur("utama", r.id, "salah input")).sukses, true);
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur").length, 1);
});

test("batal: Drive gagal membuang berkas TIDAK membatalkan pembatalan; pemanggil diberi tahu", opsi, async () => {
  const { pg, gas } = await siapkan();
  const r = await lapor("kec1");
  gas.buang = () => ({ sukses: false, pesan: "Layanan sibuk" });
  const b = await S.batalkanLaporRetur("kec1", r.id, "x");
  assert.equal(b.sukses, true);
  assert.match(b.pesan, /Berkasnya di Drive belum terhapus/);
  assert.equal((await pg.query("select status from lapor_retur")).rows[0].status, "DIBATALKAN");
  const r2 = await lapor("kec1");
  gas.buang = () => { throw new Error("jaringan putus"); };
  const b2 = await S.batalkanLaporRetur("kec1", r2.id, "x");
  assert.equal(b2.sukses, true);
  assert.doesNotMatch(b2.pesan, /jaringan/);
});

test("batal berbarengan: hanya satu yang berhasil (penjaga status di klausa WHERE) dan berkas dibuang sekali", opsi, async () => {
  const { gas } = await siapkan();
  const r = await lapor("kec1");
  const hasil = await Promise.all([S.batalkanLaporRetur("kec1", r.id, "a"), S.batalkanLaporRetur("utama", r.id, "b")]);
  assert.equal(hasil.filter((h) => h.sukses).length, 1);
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur").length, 1);
});

test("Admin Utama dapat melaporkan penerima mana pun; Kemenag hanya layanannya; lapor memakai nama peran sesi sebagai jejak", opsi, async () => {
  const { pg } = await siapkan();
  assert.equal((await lapor("kem", ISIAN({ nik: E }))).sukses, true);
  assert.equal((await lapor("utama", ISIAN({ nik: B }))).sukses, true);
  const rows = (await pg.query("select nik, pelapor_role, pelapor_username from lapor_retur order by id")).rows;
  assert.deepEqual(rows.map((r) => [r.nik, r.pelapor_role, r.pelapor_username]), [[E, "GURU MAGHRIB MENGAJI", "kem"], [B, "UTAMA", "utama"]]);
});

test("log server tidak memuat NIK maupun isi berkas", opsi, async () => {
  await siapkan();
  const baris = [];
  const asli = console.log;
  console.log = (...a) => baris.push(a.join(" "));
  try { await lapor("kec1"); } finally { console.log = asli; }
  const semua = baris.join("\n");
  assert.match(semua, /laporRetur\.simpan/);
  assert.doesNotMatch(semua, new RegExp(A));
  assert.doesNotMatch(semua, /JVBERi0x|9j\/4AAQ/);
});

test("Drive menolak ISI berkas (mis. JPG yang sebenarnya bukan gambar): pesan diteruskan ke petugas dengan nama berkas yang dimengerti", opsi, async () => {
  const { pg, gas } = await siapkan();
  gas.gagalSimpan = { sukses: false, pesan: "Isi berkas BUKU_REKENING tidak valid: tidak sesuai dengan tipe image/jpeg." };
  assert.equal((await lapor("kec1")).pesan, "Isi berkas Foto Buku Rekening tidak valid: tidak sesuai dengan tipe image/jpeg.");
  gas.gagalSimpan = { sukses: false, pesan: "Berkas KTP tidak valid (kosong atau melebihi 2 MB)." };
  assert.equal((await lapor("kec1")).pesan, "Berkas Foto KTP tidak valid (kosong atau melebihi 2 MB).");
  for (const teknis of ["Konfigurasi server belum lengkap (GAS_CADANGAN_URL/GAS_CADANGAN_SECRET).", "Folder Lapor Retur terbuka untuk siapa saja yang punya tautan.", "Akses ditolak."]) {
    gas.gagalSimpan = { sukses: false, pesan: teknis };
    const r = await lapor("kec1");
    assert.doesNotMatch(r.pesan, /GAS_|terbuka|Akses ditolak/, teknis);
    assert.match(r.pesan, /hubungi Admin Utama/);
  }
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
});

test("NIK yang dikirim sebagai ANGKA (bukan teks) ditolak: angka 16 digit berubah diam-diam di JavaScript dan bisa menunjuk penerima lain", opsi, async () => {
  const { pg, gas } = await siapkan();
  assert.notEqual(String(Number(A)), A, "prasyarat: angka ini memang berubah saat dibaca sebagai number");
  assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", Number(A))).sukses, false);
  assert.equal((await S.simpanLaporRetur("kec1", ISIAN({ nik: Number(A) }), FOTO())).sukses, false);
  for (const v of [null, undefined, {}, [A], true]) assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", v)).sukses, false);
  assert.equal(gas.panggilan.length, 0);
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
});

test("galat database saat menyimpan: berkas dibuang, pesan umum, dan LOG tidak memuat NIK/nama/rekening (detail Postgres memuat isi baris)", opsi, async () => {
  const { pg, gas } = await siapkan();
  await pg.exec("alter table lapor_retur add constraint uji_tolak check (nama_penerima <> 'WARGA SATU')");
  const log = [];
  const asli = console.error;
  console.error = (...a) => log.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x, Object.getOwnPropertyNames(x || {})))).join(" "));
  let r;
  try { r = await lapor("kec1"); } finally { console.error = asli; }
  assert.equal(r.sukses, false);
  assert.equal(r.pesan, "Terjadi kesalahan saat memproses Lapor Retur. Silakan coba lagi.");
  assert.deepEqual(gas.panggilan.map((p) => p.aksi), ["simpanBerkasLaporRetur", "buangBerkasLaporRetur"]);
  const semua = log.join("\n");
  assert.match(semua, /laporRetur\.simpan/);
  assert.match(semua, /23514|check/);
  for (const rahasia of [A, "WARGA SATU", REK_LAMA, "99900000000099"]) assert.doesNotMatch(semua, new RegExp(rahasia), rahasia);
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
});

test("penerima TIDAK AKTIF (mis. sudah dilaporkan meninggal) ditolak: periksa, simpan, dan penanda di daftar; aturan 'aktif' sama dengan modul Pembayaran", opsi, async () => {
  const { pg, gas } = await siapkan();
  for (const [st, aktif] of [["TIDAK AKTIF", false], ["TIDAK AKTIF - MENINGGAL DUNIA", false], ["", false], [null, false], ["aktif", true], ["AKTIF KEMBALI", true]]) {
    await pg.query("update data_detail set status = $1 where id = 1", [st]);
    const p = await S.periksaNikLaporRetur("kec1", "FEBRUARI", A);
    assert.equal(p.boleh, aktif, String(st));
    const baris = (await S.daftarReturWilayahSaya("kec1", "FEBRUARI")).baris.find((x) => x.nik === A);
    assert.equal(baris.aktif, aktif, String(st));
    if (!aktif) {
      assert.equal(p.kode, "TIDAK_AKTIF");
      assert.equal(p.pesan, `NIK ${A} Atas Nama WARGA SATU berstatus ${(st || "").trim() || "TIDAK AKTIF"} sehingga tidak dapat dilaporkan retur.`);
      assert.equal((await lapor("kec1")).pesan, p.pesan);
    }
  }
  assert.equal(gas.panggilan.length, 0, "penerima tidak aktif tidak pernah mengirim berkas");
  assert.equal(await jumlah(pg, "lapor_retur"), 0);
  // Di luar akses: tetap tanpa nama walau tidak aktif.
  await pg.query("update data_detail set status = 'TIDAK AKTIF' where id = 3");
  assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", C)).kode, "DI_LUAR_AKSES");
  // Sudah dilaporkan lalu menjadi tidak aktif: tetap terbaca "sudah dilaporkan" dan laporannya utuh.
  await pg.query("update data_detail set status = 'AKTIF' where id = 1");
  assert.equal((await lapor("kec1")).sukses, true);
  await pg.query("update data_detail set status = 'TIDAK AKTIF' where id = 1");
  assert.equal((await S.periksaNikLaporRetur("kec1", "FEBRUARI", A)).kode, "SUDAH_DILAPORKAN");
});

// ---------------------------------------------------------------- Proses Retur Tahap 3: tampilan status + Perbarui laporan (K10)
/** Laporan A oleh kec1 yang sudah pernah diproses ke Perbaikan ke-1 lalu ditandai KENDALA oleh admin (keadaan sesudah Proses Retur). */
async function laporKendala(tk = "kec1", nik = A) {
  const s = await siapkan();
  const r = await lapor(tk, ISIAN({ nik }));
  assert.equal(r.sukses, true, r.pesan);
  await s.pg.query("insert into retur_perbaikan (tahun, bulan, ke) values (2027, 'FEBRUARI', 1)");
  await s.pg.query(
    "update lapor_retur set status = 'KENDALA', perbaikan_id = 1, perbaikan_ke = 1, kendala = 'REKENING TIDAK DITEMUKAN', catatan_admin = 'cek lagi nomornya', sebelum_nomor_rekening = $1, status_oleh = 'utama', status_at = now() where id = $2",
    [REK_LAMA, r.id]);
  s.gas.panggilan.length = 0;
  return { ...s, id: r.id };
}
const lap = async (pg, id) => (await pg.query("select * from lapor_retur where id = $1", [id])).rows[0];
const PERBARUAN = (lain = {}) => ({ jenisPerbaikan: "GANTI NOMOR REKENING", rekeningBaru: "99900000000055", namaPadaRekening: "warga satu baru", noKontak: "", keterangan: "nomor sudah dicek ulang", namaPelapor: "petugas dua", jabatanPelapor: "kasi", ...lain });

test("daftar laporan menampilkan Perbaikan ke-N, alasan kendala, catatan admin, waktu status; bolehPerbarui hanya KENDALA milik sendiri (atau Admin Utama)", opsi, async () => {
  const { pg, id } = await laporKendala();
  const a = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual(
    { s: a.status, ke: a.perbaikanKe, k: a.kendala, c: a.catatanAdmin, bb: a.namaRekeningBank, bp: a.bolehPerbarui, bb2: a.bolehBatal },
    { s: "KENDALA", ke: 1, k: "REKENING TIDAK DITEMUKAN", c: "cek lagi nomornya", bb: "WARGA SATU BANK", bp: true, bb2: false });
  assert.match(a.statusAt, /\d{2}/);
  assert.equal((await S.daftarLaporReturSaya("utama", "FEBRUARI")).daftar[0].bolehPerbarui, true);
  // akun Kecamatan lain yang melihat (satu wilayah) bukan pelapor: tidak boleh memperbarui
  await pg.query(`update lapor_retur set pelapor_akun_id = '${K2}' where id = ${id}`);
  assert.equal((await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0].bolehPerbarui, false);
  // status lain: tidak ada tombol; laporan DIUSULKAN biasa memuat ke-N kosong dan kendala kosong
  await pg.query(`update lapor_retur set pelapor_akun_id = '${K1}', status = 'DIPROSES', kendala = '' where id = ${id}`);
  const d = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual([d.bolehPerbarui, d.perbaikanKe, d.kendala], [false, 1, ""]);
  await pg.query(`update lapor_retur set status = 'DIUSULKAN', perbaikan_id = null, perbaikan_ke = null where id = ${id}`);
  const e = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual([e.bolehPerbarui, e.perbaikanKe, e.kendala, e.bolehBatal], [false, null, "", true]);
});

test("perbarui TANPA berkas: isian diganti, status kembali DIUSULKAN, alasan kendala dikosongkan, berkas lama tetap, Drive tidak dipanggil, tautan gelombang + sebelum_* dipertahankan", opsi, async () => {
  const { pg, gas, id } = await laporKendala();
  const awal = await lap(pg, id);
  const r = await S.perbaruiLaporRetur("kec1", String(id), PERBARUAN(), null);
  assert.equal(r.sukses, true, r.pesan);
  assert.match(r.pesan, /kembali berstatus DIUSULKAN/);
  const l = await lap(pg, id);
  assert.deepEqual(
    { st: l.status, k: l.kendala, c: l.catatan_admin, j: l.jenis_perbaikan, rb: l.rekening_baru, npr: l.nama_pada_rekening, kontak: l.no_kontak, ket: l.keterangan, pel: l.nama_pelapor, jab: l.jabatan_pelapor, oleh: l.status_oleh },
    { st: "DIUSULKAN", k: "", c: "", j: "GANTI NOMOR REKENING", rb: "99900000000055", npr: "WARGA SATU BARU", kontak: awal.no_kontak, ket: "nomor sudah dicek ulang", pel: "PETUGAS DUA", jab: "KASI", oleh: "kec1" });
  assert.deepEqual([l.folder_drive_id, l.kode_berkas, l.berkas_ktp_url, l.berkas_buku_url], [awal.folder_drive_id, awal.kode_berkas, awal.berkas_ktp_url, awal.berkas_buku_url]);
  assert.deepEqual([String(l.perbaikan_id), Number(l.perbaikan_ke), l.sebelum_nomor_rekening, l.nik, l.bulan, String(l.pelapor_akun_id)], ["1", 1, REK_LAMA, A, "FEBRUARI", K1]);
  assert.equal(gas.panggilan.length, 0);
  const log = (await pg.query("select aksi, username, keterangan from lapor_retur_log order by id desc limit 1")).rows[0];
  assert.deepEqual([log.aksi, log.username, log.keterangan], ["PERBARUI", "kec1", "GANTI NOMOR REKENING"]);
  // berkas kosong dalam bentuk {} sama dengan null
  const lagi = await laporKendala();
  assert.equal((await S.perbaruiLaporRetur("kec1", lagi.id, PERBARUAN(), {})).sukses, true);
  assert.equal(lagi.gas.panggilan.length, 0);
  // Admin Utama boleh memperbarui laporan milik petugas; pelapor aslinya tidak berubah
  const u = await laporKendala();
  assert.equal((await S.perbaruiLaporRetur("utama", u.id, PERBARUAN(), null)).sukses, true);
  assert.equal(String((await lap(u.pg, u.id)).pelapor_akun_id), K1);
  assert.equal((await lap(u.pg, u.id)).status_oleh, "utama");
});

test("perbarui DENGAN berkas: dua berkas baru ke Drive (kode baru), tautan diganti, berkas LAMA dibuang SESUDAH pembaruan tersimpan", opsi, async () => {
  const { pg, gas, id } = await laporKendala();
  const awal = await lap(pg, id);
  const r = await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), FOTO());
  assert.equal(r.sukses, true, r.pesan);
  const l = await lap(pg, id);
  assert.notEqual(l.kode_berkas, awal.kode_berkas);
  assert.match(l.kode_berkas, /^[A-Z0-9]{12}$/);
  assert.deepEqual([l.berkas_ktp_url, l.berkas_buku_url], ["https://drive.example/ktp1", "https://drive.example/buku1"]);
  assert.deepEqual(gas.panggilan.map((p) => p.aksi), ["simpanBerkasLaporRetur", "buangBerkasLaporRetur"]);
  const simpan = gas.panggilan[0].k;
  assert.deepEqual([simpan.bulan, simpan.kecamatan, simpan.nama, simpan.nik, simpan.kode], ["FEBRUARI", "MEDAN AREA", "WARGA SATU", A, l.kode_berkas]);
  assert.deepEqual(gas.panggilan[1].k, { folderId: awal.folder_drive_id, kode: awal.kode_berkas });
  assert.equal((await pg.query("select keterangan from lapor_retur_log where aksi = 'PERBARUI'")).rows[0].keterangan, "GANTI NOMOR REKENING; berkas diganti");
  // gagal membuang berkas lama TIDAK membatalkan pembaruan; pemanggil diberi tahu
  const b = await laporKendala();
  b.gas.buang = () => ({ sukses: false, pesan: "sibuk" });
  const rb = await S.perbaruiLaporRetur("kec1", b.id, PERBARUAN(), FOTO());
  assert.equal(rb.sukses, true);
  assert.match(rb.pesan, /Berkas lama di Drive belum terhapus/);
  assert.equal((await lap(b.pg, b.id)).status, "DIUSULKAN");
});

test("perbarui: berkas tidak lengkap/tidak sah ditolak SEBELUM menyentuh Drive; isian divalidasi dengan aturan yang sama dengan laporan baru", opsi, async () => {
  const { pg, gas, id } = await laporKendala();
  const sebelum = JSON.stringify(await lap(pg, id));
  const hanyaKtp = { KTP: FOTO().KTP };
  const salahTipe = { ...FOTO(), KTP: { mimeType: "text/html", dataBase64: "AAAA" } };
  const kosongData = { ...FOTO(), BUKU_REKENING: { mimeType: "image/png", dataBase64: "" } };
  for (const [nama, berkas, pola] of [["hanya KTP", hanyaKtp, /wajib diunggah/], ["tipe salah", salahTipe, /tipe berkas tidak valid/], ["data kosong", kosongData, /wajib diunggah/]]) {
    const r = await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), berkas);
    assert.equal(r.sukses, false, nama);
    assert.match(r.pesan, pola, nama);
  }
  for (const [nama, isian, pola] of [
    ["jenis tak sah", PERBARUAN({ jenisPerbaikan: "LAIN" }), /Jenis perbaikan tidak valid/],
    ["rekening 13 digit", PERBARUAN({ rekeningBaru: "9990000000005" }), /14 digit/],
    ["rekening sama dengan lama", PERBARUAN({ rekeningBaru: REK_LAMA }), /sama dengan rekening lama/],
    ["nama rekening kosong", PERBARUAN({ namaPadaRekening: "  " }), /Nama pada rekening wajib/],
    ["pelapor kosong", PERBARUAN({ namaPelapor: "" }), /Nama pelapor wajib/],
  ]) {
    const r = await S.perbaruiLaporRetur("kec1", id, isian, null);
    assert.equal(r.sukses, false, nama);
    assert.match(r.pesan, pola, nama);
  }
  assert.equal(gas.panggilan.length, 0);
  assert.equal(JSON.stringify(await lap(pg, id)), sebelum);
  for (const x of [0, "", "abc", null, -1, "1; drop"]) assert.equal((await S.perbaruiLaporRetur("kec1", x, PERBARUAN(), null)).sukses, false, String(x));
  assert.equal((await S.perbaruiLaporRetur("kec1", 99999, PERBARUAN(), null)).pesan, "Laporan tidak ditemukan.");
});

test("perbarui: hanya status KENDALA, hanya pelapor aslinya atau Admin Utama; penerima di luar akses/NIK hilang dari Data Retur ditolak (Admin Utama tidak dibatasi wilayah)", opsi, async () => {
  const { pg, gas, id } = await laporKendala();
  for (const st of ["DIUSULKAN", "DIPROSES", "SUDAH DIBAYARKAN", "DIBATALKAN"]) {
    await pg.query("update lapor_retur set status = $1, kendala = '' where id = $2", [st, id]);
    const r = await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), null);
    assert.equal(r.sukses, false, st);
    assert.match(r.pesan, /Hanya laporan berstatus KENDALA/, st);
  }
  await pg.query("update lapor_retur set status = 'KENDALA', kendala = 'LAINNYA' where id = $1", [id]);
  for (const tk of ["kec2", "kem"]) assert.match((await S.perbaruiLaporRetur(tk, id, PERBARUAN(), null)).pesan, /Hanya pelapor atau Admin Utama/, tk);
  // wilayah penerima pindah ke luar akses kec1: ditolak untuk kec1, tetap boleh untuk Admin Utama
  await pg.query("update data_detail set kecamatan = 'MEDAN DENAI' where id = 1");
  assert.match((await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), null)).pesan, /tidak lagi berada dalam wilayah\/akses/);
  // NIK tidak lagi di Data Retur bulan itu: ditolak untuk semua
  await pg.query(`delete from retur_bulan_baris where nik = '${A}' and retur_bulan_id = 1`);
  assert.match((await S.perbaruiLaporRetur("utama", id, PERBARUAN(), null)).pesan, /tidak lagi tercantum sebagai Data Retur bulan FEBRUARI/);
  assert.equal(gas.panggilan.length, 0);
  assert.equal((await lap(pg, id)).status, "KENDALA");
});

test("perbarui: Drive gagal -> ditolak, tidak ada perubahan; berubah SELAMA unggah (admin sudah memproses ulang) -> ditolak dan berkas BARU dibuang kembali, berkas lama tetap", opsi, async () => {
  const { pg, gas, id } = await laporKendala();
  const awal = await lap(pg, id);
  gas.gagalSimpan = { sukses: false, pesan: "Layanan Drive sedang sibuk (token rahasia)" };
  const r1 = await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), FOTO());
  assert.equal(r1.sukses, false);
  assert.match(r1.pesan, /Berkas gagal disimpan ke Drive/);
  assert.doesNotMatch(r1.pesan, /rahasia/);
  assert.equal((await lap(pg, id)).status, "KENDALA");
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur").length, 0);
  gas.gagalSimpan = null;
  // admin memproses ulang saat berkas sedang diunggah
  gas.gerbang = async () => { await pg.query("update lapor_retur set status = 'DIPROSES', kendala = '' where id = $1", [id]); };
  gas.panggilan.length = 0;
  const r2 = await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), FOTO());
  assert.equal(r2.sukses, false);
  assert.match(r2.pesan, /sudah berubah/);
  const l = await lap(pg, id);
  assert.deepEqual([l.status, l.kode_berkas, l.jenis_perbaikan], ["DIPROSES", awal.kode_berkas, "REKENING SALAH"]);
  const buang = gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur");
  assert.equal(buang.length, 1);
  assert.equal(buang[0].k.kode, gas.panggilan.find((p) => p.aksi === "simpanBerkasLaporRetur").k.kode, "yang dibuang = berkas BARU, bukan yang lama");
  assert.equal((await pg.query("select count(*)::int n from lapor_retur_log where aksi = 'PERBARUI'")).rows[0].n, 0);
});

test("perbarui: dua kiriman BERBARENGAN -> hanya satu berhasil (status dijaga di klausa WHERE); log server tanpa NIK/nama/rekening", opsi, async () => {
  const { pg, gas, id } = await laporKendala();
  const log = [];
  const asli = { l: console.log, e: console.error };
  console.log = (...a) => log.push(a.join(" ")); console.error = (...a) => log.push(a.join(" "));
  let hasil;
  try {
    hasil = await Promise.all([S.perbaruiLaporRetur("kec1", id, PERBARUAN(), FOTO()), S.perbaruiLaporRetur("kec1", id, PERBARUAN({ keterangan: "kedua" }), FOTO())]);
  } finally { console.log = asli.l; console.error = asli.e; }
  assert.equal(hasil.filter((r) => r.sukses).length, 1);
  assert.match(hasil.find((r) => !r.sukses).pesan, /sudah berubah|Hanya laporan berstatus KENDALA/);
  assert.equal((await pg.query("select count(*)::int n from lapor_retur_log where aksi = 'PERBARUI'")).rows[0].n, 1);
  // berkas yang dikirim kiriman kalah dibuang; berkas lama dibuang sekali (oleh yang menang)
  const buang = gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur");
  assert.equal(buang.length, 2);
  const g = log.join("\n");
  assert.doesNotMatch(g, /9990000000/);
  assert.doesNotMatch(g, /WARGA/i);
  assert.match(g, /laporRetur\.perbarui: id=\d+ bulan=FEBRUARI jenis=GANTI NOMOR REKENING berkasDiganti=true oleh kec1/);
});

test("batal: laporan yang PERNAH diproses (KENDALA -> Perbarui -> DIUSULKAN, atau masih ada di daftar beku gelombang) ditolak untuk siapa pun; bolehBatal false", opsi, async () => {
  // 1) Sesudah Perbarui: status DIUSULKAN tetapi masih tertaut ke gelombang ke-1.
  const { pg, gas, id } = await laporKendala();
  assert.equal((await S.perbaruiLaporRetur("kec1", id, PERBARUAN(), null)).sukses, true);
  const d = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual([d.status, d.perbaikanKe, d.bolehBatal], ["DIUSULKAN", 1, false]);
  assert.equal((await S.daftarLaporReturSaya("utama", "FEBRUARI")).daftar[0].bolehBatal, false);
  const awal = JSON.stringify(await lap(pg, id));
  const logAwal = await jumlah(pg, "lapor_retur_log");
  for (const tk of ["kec1", "utama"]) {
    const x = await S.batalkanLaporRetur(tk, id, "ingin dibatalkan saja");
    assert.equal(x.sukses, false, tk);
    assert.match(x.pesan, /pernah diproses Admin Utama/);
  }
  assert.equal(JSON.stringify(await lap(pg, id)), awal);
  assert.equal(await jumlah(pg, "lapor_retur_log"), logAwal);
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur").length, 0, "berkas tidak boleh dibuang");
  // 2) Tautan gelombang sudah lepas, tetapi baris daftar beku gelombang lama masih ada (mis. sesudah Batalkan Proses gelombang berikutnya).
  await pg.query(
    `insert into retur_perbaikan_baris (perbaikan_id, laporan_id, no, nik, nama_pada_rekening, layanan, nomor_rekening, jumlah, kecamatan, kelurahan)
     values (1, $1, 1, $2, 'WARGA SATU', 'BILAL JENAZAH', $3, 300000, 'MEDAN AREA', 'KEL SATU')`, [id, A, REK_LAMA]);
  await pg.query("update lapor_retur set perbaikan_id = null, perbaikan_ke = null where id = $1", [id]);
  assert.equal((await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0].bolehBatal, false);
  assert.match((await S.batalkanLaporRetur("utama", id, "ingin dibatalkan saja")).pesan, /pernah diproses Admin Utama/);
  assert.equal((await lap(pg, id)).status, "DIUSULKAN");
  // 3) Tanpa tautan dan tanpa baris beku (proses pertama sudah dibatalkan seluruhnya) = belum pernah diproses: boleh dibatalkan.
  await pg.query("delete from retur_perbaikan_baris where laporan_id = $1", [id]);
  assert.equal((await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0].bolehBatal, true);
  assert.equal((await S.batalkanLaporRetur("kec1", id, "salah input")).sukses, true);
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporRetur").length, 1);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// NAMA PADA REKENING (pedoman user 2026-12-24; plans/plan-retur-nama-rekening.md Tahap 2). Nama acuan = data_detail.nama_rekening;
// kosong / tanpa huruf -> nama penerima. Folder Drive dan riwayat edit TETAP nama penerima.
// ---------------------------------------------------------------------------------------------------------------------------------------
async function bedakanNama(pg) {
  await pg.exec(`
    update data_detail set nama = 'NAMA KTP SATU', nama_rekening = '  NAMA   DI  BUKU SATU ' where id = 1;   -- A: nama rekening (spasi berantakan)
    update data_detail set nama = 'NAMA KTP DUA',  nama_rekening = '12500000060000' where id = 2;              -- B: angka (salah ketik) -> nama penerima
    update data_detail set nama = 'NAMA KTP TIGA', nama_rekening = '   ' where id = 3;                          -- C: kosong -> nama penerima
    update data_detail set nama = 'NAMA KTP EMPAT', nama_rekening = 'NAMA DI BUKU EMPAT' where id = 4;         -- D
  `);
}

test("NAMA REKENING: daftar retur wilayah dan Cari NIK menampilkan nama pada rekening (rapi); angka/kosong -> nama penerima; nama penerima tersedia terpisah", opsi, async () => {
  const { pg } = await siapkan();
  await bedakanNama(pg);
  const d = (await S.daftarReturWilayahSaya("utama", "FEBRUARI")).baris;
  const per = (nik) => d.find((x) => x.nik === nik);
  assert.deepEqual([per(A).nama, per(A).namaPenerima], ["NAMA DI BUKU SATU", "NAMA KTP SATU"]);
  assert.deepEqual([per(B).nama, per(B).namaPenerima], ["NAMA KTP DUA", "NAMA KTP DUA"], "angka tidak dipakai");
  assert.deepEqual([per(C).nama, per(C).namaPenerima], ["NAMA KTP TIGA", "NAMA KTP TIGA"], "kosong tidak dipakai");
  assert.deepEqual([per(D).nama, per(D).namaPenerima], ["NAMA DI BUKU EMPAT", "NAMA KTP EMPAT"]);
  const p = await S.periksaNikLaporRetur("utama", "FEBRUARI", A);
  assert.equal(p.boleh, true);
  assert.deepEqual([p.isian.nama, p.isian.namaPenerima], ["NAMA DI BUKU SATU", "NAMA KTP SATU"]);
  // Pesan aturan memakai nama pada rekening: bukan Data Retur (bulan MARET), sudah dilaporkan, tidak aktif.
  const bukan = await S.periksaNikLaporRetur("utama", "MARET", A);
  assert.equal(bukan.kode, "BUKAN_DATA_RETUR");
  assert.equal(bukan.nama, "NAMA DI BUKU SATU");
  assert.match(bukan.pesan, /^NIK \d{16} Atas Nama NAMA DI BUKU SATU tidak termasuk/);
  assert.doesNotMatch(bukan.pesan, /KTP/);
  const sudah = await lapor("utama", ISIAN({ nik: A }));
  assert.equal(sudah.sukses, true, sudah.pesan);
  const ulang = await S.periksaNikLaporRetur("utama", "FEBRUARI", A);
  assert.equal(ulang.kode, "SUDAH_DILAPORKAN");
  assert.match(ulang.pesan, /Atas Nama NAMA DI BUKU SATU sudah dilaporkan/);
  assert.equal(ulang.nama, "NAMA DI BUKU SATU");
  await pg.query("update data_detail set status = 'TIDAK AKTIF' where id = 5");
  const tidak = await S.periksaNikLaporRetur("utama", "FEBRUARI", E);
  assert.equal(tidak.kode, "TIDAK_AKTIF");
  assert.match(tidak.pesan, /Atas Nama WARGA LIMA berstatus/, "nama rekening kosong -> nama penerima");
  await pg.query("update data_detail set nama_rekening = 'DI BUKU LIMA' where id = 5");
  assert.match((await S.periksaNikLaporRetur("utama", "FEBRUARI", E)).pesan, /Atas Nama DI BUKU LIMA berstatus/);
});

test("NAMA REKENING: simpan -> potret nama rekening di lapor_retur.nama_rekening; nama_penerima tetap; folder Drive memakai NAMA PENERIMA; pesan sukses nama rekening", opsi, async () => {
  const { pg, gas } = await siapkan();
  await bedakanNama(pg);
  const r = await lapor("utama", ISIAN({ nik: A }));
  assert.equal(r.sukses, true, r.pesan);
  assert.match(r.pesan, /NAMA DI BUKU SATU/);
  assert.doesNotMatch(r.pesan, /KTP/);
  const l = (await pg.query("select nama_penerima, nama_rekening, nama_pada_rekening from lapor_retur")).rows[0];
  assert.deepEqual(l, { nama_penerima: "NAMA KTP SATU", nama_rekening: "NAMA DI BUKU SATU", nama_pada_rekening: "WARGA SATU" }, "usulan pelapor (nama_pada_rekening) tidak tercampur");
  assert.equal(gas.panggilan[0].k.nama, "NAMA KTP SATU", "folder Drive tetap nama penerima");
  // B: nama rekening angka -> yang disimpan nama penerima (tidak pernah kosong/angka)
  assert.equal((await lapor("utama", ISIAN({ nik: B }))).sukses, true);
  assert.deepEqual((await pg.query("select nama_penerima, nama_rekening from lapor_retur where nik = $1", [B])).rows[0], { nama_penerima: "NAMA KTP DUA", nama_rekening: "NAMA KTP DUA" });
  // Potret: data penerima berubah sesudah lapor -> laporan TIDAK ikut berubah
  await pg.query("update data_detail set nama_rekening = 'NAMA BARU SESUDAH' where id = 1");
  assert.equal((await pg.query("select nama_rekening from lapor_retur where nik = $1", [A])).rows[0].nama_rekening, "NAMA DI BUKU SATU");
});

test("NAMA REKENING: daftar laporan memuat nama pada rekening (potret) + nama penerima; perbarui laporan TIDAK mengubah potret dan folder Drive tetap nama penerima", opsi, async () => {
  const { pg, gas } = await siapkan();
  await bedakanNama(pg);
  assert.equal((await lapor("kec1", ISIAN({ nik: A }))).sukses, true);
  const d = (await S.daftarLaporReturSaya("kec1", "FEBRUARI")).daftar[0];
  assert.deepEqual([d.nama, d.namaPenerima, d.namaPadaRekening], ["NAMA DI BUKU SATU", "NAMA KTP SATU", "WARGA SATU"]);
  // KENDALA -> perbarui dengan berkas baru
  await pg.exec(`
    insert into retur_perbaikan (tahun, bulan, ke) values (2027, 'FEBRUARI', 1);
    update lapor_retur set status = 'KENDALA', perbaikan_id = 1, perbaikan_ke = 1, kendala = 'REKENING DALAM STATUS DORMAN';
    update data_detail set nama = 'NAMA KTP BARU', nama_rekening = 'NAMA REKENING BARU' where id = 1;
  `);
  gas.panggilan.length = 0;
  const u = await S.perbaruiLaporRetur("kec1", 1, ISIAN({ nik: A, namaPadaRekening: "usulan baru" }), FOTO());
  assert.equal(u.sukses, true, u.pesan);
  assert.equal(gas.panggilan[0].k.nama, "NAMA KTP SATU", "folder mengikuti potret nama penerima saat lapor");
  const l = (await pg.query("select nama_penerima, nama_rekening, nama_pada_rekening from lapor_retur")).rows[0];
  assert.deepEqual(l, { nama_penerima: "NAMA KTP SATU", nama_rekening: "NAMA DI BUKU SATU", nama_pada_rekening: "USULAN BARU" });
});
