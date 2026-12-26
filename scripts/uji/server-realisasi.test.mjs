// Realisasi DJPM (server): aturan pencocokan (murni) dan aksi di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI.
// Rencana: plans/plan-realisasi.md (6.2, 7). Data KARANGAN (rekening/NIK 9990...). Uji database dilewati bila PGlite tidak tersedia (set PGLITE_DIR).
// Jalankan: node --test scripts/uji/server-realisasi.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const inti = await muatServer("supabase/functions/api/_shared/realisasiCocok.ts");

const calon = (id, nomorRekening, nama, lain = {}) => ({
  id, penerimaId: 5000 + id, nomorRekening, nama, namaRekening: nama, nik: "99900000000" + String(id).padStart(5, "0"),
  layanan: "BILAL JENAZAH", kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", ...lain,
});
const m = (rekening, nama, jumlah = 400000) => ({ rekening, nama, jumlah });
const BILAL = "BILAL JENAZAH";

test("masukan: rekening harus teks 10-20 digit, jumlah bilangan bulat 1..100 juta, total null atau bilangan bulat positif; tidak ada baris dibuang diam-diam", () => {
  const ok = inti.periksaMasukanRealisasi([{ rekening: " 9990-0000.000001 ", nama: "  A   B ", jumlah: 400000 }], 400000);
  assert.deepEqual(ok, { daftar: [m("99900000000001", "A B")], totalBerkas: 400000 });
  assert.equal(inti.periksaMasukanRealisasi([m("99900000000001", "A")], null).totalBerkas, null);
  assert.equal(inti.periksaMasukanRealisasi([m("99900000000001", "A")], undefined).totalBerkas, null);
  const salah = (daftar, total) => inti.periksaMasukanRealisasi(daftar, total).pesan;
  assert.match(salah([], null), /tidak berisi/);
  assert.match(salah("x", null), /tidak berisi/);
  assert.match(salah(Array.from({ length: 5001 }, () => m("99900000000001", "A")), null), /maksimal 5000/);
  assert.match(salah([{ rekening: 99900000000001, nama: "A", jumlah: 1 }], null), /ke-1: nomor rekening harus berupa teks/);
  assert.match(salah([m("99900000000001", "A"), m("123", "A")], null), /ke-2: nomor rekening harus 10-20 digit/);
  assert.match(salah([m("9990000000000X", "A")], null), /10-20 digit/);
  for (const j of [0, -1, 1.5, 100000001, "400000", null, NaN, Infinity]) assert.match(salah([m("99900000000001", "A", j)], null), /jumlah harus bilangan bulat/, String(j));
  for (const t of [0, -5, 1.5, "100", NaN, 1e13]) assert.match(salah([m("99900000000001", "A")], t), /Total di berkas tidak valid/, String(t));
  assert.match(salah([m("99900000000001", "A".repeat(151))], null), /nama terlalu panjang/);
});

test("COCOK / LAYANAN BERBEDA / TIDAK DITEMUKAN; TIDAK DITEMUKAN tidak membawa data siapa pun; urutan dipertahankan", () => {
  const c = [calon(1, "99900000000001", "WARGA SATU"), calon(2, "99900000000002", "WARGA DUA", { layanan: "IMAM MASJID" })];
  const h = inti.cocokkanRealisasi([m("99900000000001", "WARGA SATU"), m("99900000000002", "WARGA DUA", 300000), m("99900000000003", "DINSOS MEDAN/RETUR 4 REK", 1600000)], c, BILAL);
  assert.deepEqual(h.map((x) => [x.urutan, x.hasil]), [[1, "COCOK"], [2, "LAYANAN BERBEDA"], [3, "TIDAK DITEMUKAN"]]);
  assert.equal(h[0].nik, "9990000000000001");
  assert.equal(h[1].layananPenerima, "IMAM MASJID");
  for (const k of ["nik", "nama", "layananPenerima", "kecamatan", "kelurahan"]) assert.equal(h[2][k], "", k);
  assert.equal(h[2].dataDetailId, null);
  assert.equal(h[2].penerimaId, null);
  assert.equal(h[2].namaBerbeda, false);
  assert.equal(h[2].namaBank, "DINSOS MEDAN/RETUR 4 REK");
});

test("R1: nominal dari berkas, selisih terhadap tarif hanya DITANDAI (tarif Bilal 400.000, GMM 600.000, Penggali Kubur 350.000, lainnya 300.000)", () => {
  const c = [calon(1, "99900000000001", "A"), calon(2, "99900000000002", "B")];
  const h = inti.cocokkanRealisasi([m("99900000000001", "A", 400000), m("99900000000002", "B", 300000), m("99900000000003", "RETUR", 1600000)], c, BILAL);
  assert.deepEqual(h.map((x) => [x.jumlah, x.bedaTarif]), [[400000, false], [300000, true], [1600000, true]]);
  const tarif = (layanan, jumlah) => inti.cocokkanRealisasi([m("99900000000001", "A", jumlah)], [calon(1, "99900000000001", "A", { layanan })], layanan)[0].bedaTarif;
  assert.equal(tarif("GURU MAGHRIB MENGAJI", 600000), false);
  assert.equal(tarif("GURU MAGHRIB MENGAJI", 400000), true);
  assert.equal(tarif("PENGGALI KUBUR", 350000), false);
  assert.equal(tarif("IMAM MASJID", 300000), false);
  assert.equal(tarif("imam  masjid ", 300000), false);
});

test("satu rekening dipakai dua penerima: dipilih yang layanannya sama dengan berkas bila tepat satu; selain itu TIDAK DITEMUKAN (tidak ditebak)", () => {
  const dua = [calon(1, "99900000000001", "ANI"), calon(2, "99900000000001", "ANI", { layanan: "IMAM MASJID" })];
  const [pilih] = inti.cocokkanRealisasi([m("99900000000001", "ANI")], dua, "IMAM MASJID");
  assert.equal(pilih.hasil, "COCOK");
  assert.equal(pilih.dataDetailId, 2);
  const [sama] = inti.cocokkanRealisasi([m("99900000000001", "ANI")], [calon(1, "99900000000001", "ANI"), calon(2, "99900000000001", "ANI")], BILAL);
  assert.equal(sama.hasil, "TIDAK DITEMUKAN");
  assert.equal(sama.nik, "");
  assert.match(sama.keterangan, /lebih dari satu penerima/);
  const [lain] = inti.cocokkanRealisasi([m("99900000000001", "ANI")], dua, "GURU SEKOLAH MINGGU");
  assert.equal(lain.hasil, "TIDAK DITEMUKAN");
});

test("rekening ganda di berkas ditandai (kedua barisnya); nama bank berbeda ditandai tetapi tetap COCOK (informasi saja)", () => {
  const c = [calon(1, "99900000000001", "H. MA'RUF  AMIN", { namaRekening: "ABDUL AZIS" })];
  const h = inti.cocokkanRealisasi([m("99900000000001", "h maruf amin"), m("99900000000001", "ABDUL AZIS"), m("99900000000001", "SITI"), m("99900000000001", "")], c, BILAL);
  assert.deepEqual(h.map((x) => x.hasil), ["COCOK", "COCOK", "COCOK", "COCOK"]);
  assert.deepEqual(h.map((x) => x.namaBerbeda), [false, false, true, false]);
  assert.ok(h.every((x) => x.gandaDiBerkas));
  const [tunggal] = inti.cocokkanRealisasi([m("99900000000001", "ABDUL AZIS")], c, BILAL);
  assert.equal(tunggal.gandaDiBerkas, false);
});

test("ringkasan: penerima = COCOK + LAYANAN BERBEDA; TIDAK DITEMUKAN hanya ikut total terbaca (R3, R4); total sama/berbeda", () => {
  const c = [calon(1, "99900000000001", "A"), calon(2, "99900000000002", "B", { layanan: "IMAM MASJID" })];
  const h = inti.cocokkanRealisasi([m("99900000000001", "A"), m("99900000000002", "B"), m("99900000000003", "RETUR", 1600000)], c, BILAL);
  const r = inti.ringkasanRealisasi(h, 2400000);
  assert.deepEqual(r.cocok, { orang: 1, rupiah: 400000 });
  assert.deepEqual(r.layananBerbeda, { orang: 1, rupiah: 400000 });
  assert.deepEqual(r.tidakDitemukan, { orang: 1, rupiah: 1600000 });
  assert.deepEqual(r.penerima, { orang: 2, rupiah: 800000 });
  assert.equal(r.totalTerbaca, 2400000);
  assert.equal(r.totalSama, true);
  assert.equal(inti.ringkasanRealisasi(h, 2400001).totalSama, false);
  assert.equal(inti.ringkasanRealisasi(h, null).totalSama, false);
  assert.equal(r.bedaTarif, 1);
});

test("kabel: enam aksi terdaftar di server dan ditolak untuk VERIFIKATOR oleh gerbang; hanya aksi baca masuk daftar ulang otomatis di api-bridge", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  const aksi = ["pratinjauRealisasiDjpm", "simpanRealisasiDjpm", "daftarRealisasiDjpm", "ambilRealisasiDjpm", "hapusRealisasiDjpm", "rekapRealisasiDjpm"];
  for (const a of aksi) {
    assert.match(peta, new RegExp("\\b" + a + ","), a);
    assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", a), true, a);
  }
  const bridge = baca("public/js/api-bridge.js");
  const aman = bridge.slice(bridge.indexOf("const AKSI_BACA_AMAN_DIRETRY"));
  const daftarAman = aman.slice(0, aman.indexOf("]);"));
  for (const a of ["pratinjauRealisasiDjpm", "daftarRealisasiDjpm", "ambilRealisasiDjpm", "rekapRealisasiDjpm"]) assert.match(daftarAman, new RegExp("'" + a + "'"), a);
  for (const a of ["simpanRealisasiDjpm", "hapusRealisasiDjpm"]) assert.doesNotMatch(daftarAman, new RegExp("'" + a + "'"), a);
  // aksi baca benar-benar tanpa menulis
  const dom = baca("supabase/functions/api/domains/realisasi.ts");
  for (const a of ["pratinjauRealisasiDjpm", "daftarRealisasiDjpm", "ambilRealisasiDjpm", "rekapRealisasiDjpm"]) {
    const awal = dom.indexOf("export async function " + a);
    const badan = dom.slice(awal, dom.indexOf("\nexport async function", awal + 10) > 0 ? dom.indexOf("\nexport async function", awal + 10) : undefined);
    assert.doesNotMatch(badan.replace(/\/\/.*$/gm, ""), /\b(insert|update|delete)\s/i, a);
  }
});

// ---------------------------------------------------------------- Postgres sungguhan
const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/realisasi.ts") : null;
const AKUN = "00000000-0000-0000-0000-000000000001";
const nik = (n) => "99900000000" + String(n).padStart(5, "0");

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null);
    insert into akun values ('${AKUN}', 'admin');
    create table data_detail (id bigint primary key, penerima_id bigint, tahun int, nama text, nama_rekening text, nomor_rekening text, nik text,
      layanan text, kecamatan text, kelurahan text);
    insert into data_detail values
      (1, 5001, 2027, 'WARGA SATU', 'WARGA SATU', '99900000000001', '${nik(1)}', 'BILAL JENAZAH', 'MEDAN SELAYANG', 'K1'),
      (2, 5002, 2027, 'WARGA DUA', null, E' 9990-0000.000002\\t\`’ ', '${nik(2)}', 'BILAL JENAZAH', 'MEDAN LABUHAN', 'K2'),
      (3, 5003, 2027, 'WARGA TIGA', 'WARGA TIGA', '99900000000003', '${nik(3)}', 'IMAM MASJID', 'MEDAN DENAI', 'K3'),
      (4, 5004, 2027, 'WARGA EMPAT', 'WARGA EMPAT', '99900000000004', '${nik(4)}', 'BILAL JENAZAH', 'MEDAN AREA', 'K4'),
      (5, 5005, 2027, 'WARGA LIMA', 'WARGA LIMA', '99900000000004', '${nik(5)}', 'IMAM MASJID', 'MEDAN AREA', 'K4'),
      (6, 5006, 2026, 'WARGA ENAM', 'WARGA ENAM', '99900000000006', '${nik(6)}', 'BILAL JENAZAH', 'MEDAN AREA', 'K6'),
      (7, 5007, 2027, 'WARGA TUJUH', 'WARGA TUJUH', '99900000000007', '1271A', 'BILAL JENAZAH', 'MEDAN AREA', 'K7'),
      (8, 5008, 2027, 'WARGA DELAPAN', 'WARGA DELAPAN', '99900000000008', '${nik(8)}', 'BILAL JENAZAH', 'MEDAN BARU', 'K8');
  `);
  await pg.exec(baca("supabase/migrations/20260915130000_pembayaran.sql"));
  await pg.exec(baca("supabase/migrations/20261224140000_realisasi_djpm.sql"));
  await pg.exec(baca("supabase/migrations/20261225170000_realisasi_djpm_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261221230000_retur_bulanan.sql"));
  await pg.exec(baca("supabase/migrations/20261222120000_lapor_retur.sql"));
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = {
    utama: { akunId: AKUN, username: "admin", role: "UTAMA" },
    kec: { akunId: AKUN, username: "kec", role: "KECAMATAN" },
    verif: { akunId: AKUN, username: "v", role: "VERIFIKATOR" },
  };
  return pg;
}
const jumlah = async (pg, t) => (await pg.query(`select count(*)::int n from ${t}`)).rows[0].n;
const BERKAS = [m("99900000000001", "WARGA SATU"), m("99900000000002", "WARGA DUA"), m("99900000000003", "WARGA TIGA", 300000), m("10001020227884", "DINSOS MEDAN/RETUR 4 REK", 1600000)];
const TOTAL = 400000 + 400000 + 300000 + 1600000;
const TGL = "2027-11-23";

/** Daftar pembayaran DJPM beku untuk satu bulan (usulan), meniru isi pembayaran_baris. */
async function buatUsulan(pg, bulan, orang) {
  const b = await pg.query(`insert into pembayaran_batch (tahun, bulan, jenis) values (2027, '${bulan}', 'DJPM') returning id`);
  for (const [n, layanan] of orang) {
    await pg.query(
      `insert into pembayaran_baris (batch_id, tahun, nama, nik, layanan, layanan_kode, nomor_rekening, kecamatan, kelurahan, umur, jumlah_kotor, jkm, jkk, jumlah_potongan, jumlah_diterima)
       values ($1, 2027, $2, $3, $4, 'X', '1', 'KEC', 'KEL', 40, 416800, 6800, 10000, 16800, 400000)`,
      [b.rows[0].id, "NAMA " + n, nik(n), layanan],
    );
  }
}

/** Daftar Pembayaran dengan rekening tertentu: [nik, nama, layanan, rekening]. */
async function buatUsulanRek(pg, bulan, jenis, orang) {
  const b = await pg.query(`insert into pembayaran_batch (tahun, bulan, jenis) values (2027, '${bulan}', '${jenis}') returning id`);
  for (const [n, nama, layanan, rek] of orang) {
    await pg.query(
      `insert into pembayaran_baris (batch_id, tahun, nama, nik, layanan, layanan_kode, nomor_rekening, kecamatan, kelurahan, umur, jumlah_kotor, jkm, jkk, jumlah_potongan, jumlah_diterima)
       values ($1, 2027, $2, $3, $4, 'X', $5, 'KEC USUL', 'KEL USUL', 40, 416800, 6800, 10000, 16800, 400000)`,
      [b.rows[0].id, nama, n, layanan, rek],
    );
  }
}

test("R11: rekening yang tidak dikenali di data penerima SEKARANG dicari di daftar Pembayaran DJPM bulan itu (tepat satu = dikenali, ditandai)", opsi, async () => {
  const pg = await siapkan();
  // Rekening ...04 jadi dipakai DUA penerima Bilal di data sekarang (id 4 dan 9) -> data sekarang tidak bisa memilih.
  await pg.exec("insert into data_detail values (9, 5009, 2027, 'WARGA SEMBILAN', 'WARGA SEMBILAN', '99900000000004', '${nik(9)}', 'BILAL JENAZAH', 'MEDAN AREA', 'K9')");
  await buatUsulanRek(pg, "OKTOBER", "DJPM", [
    [nik(20), "WARGA DUAPULUH", BILAL, "99900000000020"],          // sudah tidak ada di data sekarang -> COCOK dari daftar
    [nik(21), "WARGA DUASATU", "IMAM MASJID", "9990 0000.000021"], // layanan lain + rekening berformat -> LAYANAN BERBEDA dari daftar
    [nik(30), "ORANG LAIN", BILAL, "99900000000001"],              // rekening ini ADA di data sekarang (WARGA SATU) -> data sekarang menang
    [nik(22), "DUA A", BILAL, "99900000000022"], [nik(23), "DUA B", BILAL, "99900000000022"],   // dua orang satu rekening -> tidak ditebak
    ["123", "RUSAK", BILAL, "99900000000024"],                     // data daftar rusak -> tidak dipakai
    [nik(4), "WARGA EMPAT", BILAL, "99900000000004"],              // memutus rekening ganda di data sekarang
  ]);
  await buatUsulanRek(pg, "NOVEMBER", "DJPM", [[nik(25), "BULAN LAIN", BILAL, "99900000000025"]]);
  await buatUsulanRek(pg, "OKTOBER", "BPJS", [[nik(26), "DAFTAR BPJS", BILAL, "99900000000026"]]);
  const isi = ["01", "20", "21", "22", "24", "25", "26", "04"].map((x) => m("999000000000" + x, "BANK " + x));
  const p = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, isi, isi.length * 400000);
  assert.equal(p.sukses, true, p.pesan);
  assert.deepEqual(p.baris.map((b) => [b.nomorRekening.slice(-2), b.hasil, b.nik, b.dariUsulan, b.keterangan]), [
    ["01", "COCOK", nik(1), false, ""],
    ["20", "COCOK", nik(20), true, "dikenali dari daftar Pembayaran (data penerima sekarang sudah berubah/tidak ada)"],
    ["21", "LAYANAN BERBEDA", nik(21), true, "dikenali dari daftar Pembayaran (data penerima sekarang sudah berubah/tidak ada)"],
    ["22", "TIDAK DITEMUKAN", "", false, "rekening dipakai lebih dari satu penerima di daftar Pembayaran"],
    ["24", "TIDAK DITEMUKAN", "", false, "data di daftar Pembayaran tidak lengkap (NIK/nama/layanan)"],
    ["25", "TIDAK DITEMUKAN", "", false, ""],
    ["26", "TIDAK DITEMUKAN", "", false, ""],
    ["04", "COCOK", nik(4), true, "dikenali dari daftar Pembayaran (data penerima sekarang sudah berubah/tidak ada)"],
  ]);
  const b20 = p.baris[1];
  assert.deepEqual([b20.nama, b20.layananPenerima, b20.kecamatan, b20.kelurahan, b20.penerimaId, b20.namaBerbeda], ["WARGA DUAPULUH", BILAL, "KEC USUL", "KEL USUL", null, true]);
  assert.equal(p.ringkasan.dariUsulan, 3);
  assert.deepEqual(p.ringkasan.penerima, { orang: 4, rupiah: 1600000 });
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", isi, isi.length * 400000);
  assert.equal(r.sukses, true, r.pesan);
  const a = await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL);
  assert.deepEqual(a.baris.map((b) => b.dariUsulan), [false, true, true, false, false, false, false, true]);
  const db = (await pg.query("select nik, data_detail_id, penerima_id, dari_usulan from realisasi_djpm_baris where nik = $1", [nik(20)])).rows[0];
  assert.deepEqual([db.data_detail_id, db.penerima_id, db.dari_usulan], [null, null, true]);
  const d = (await S.daftarRealisasiDjpm("utama", "OKTOBER")).daftar.find((x) => x.layanan === BILAL);
  assert.equal(d.dariUsulan, 3);
  // Rekap: Pak 20 diusulkan dan terealisasi (lewat NIK) -> bukan selisih. Pak 21 (usulan IMAM) terbayar di berkas BILAL.
  const x = (await S.rekapRealisasiDjpm("utama", "OKTOBER", BILAL)).layanan.find((l) => l.layanan === BILAL);
  assert.ok(!x.daftarDiusulkanTidakTerealisasi.some((o) => o.nik === nik(20)));
  assert.ok(!x.daftarTerealisasiTidakDiusulkan.some((o) => o.nik === nik(20)));
});

test("R11: tanpa daftar Pembayaran bulan itu, perilaku lama tetap (rekening tak dikenal = TIDAK DITEMUKAN)", opsi, async () => {
  await siapkan();
  const p = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, [m("99900000000020", "X")], 400000);
  assert.deepEqual(p.baris.map((b) => [b.hasil, b.dariUsulan]), [["TIDAK DITEMUKAN", false]]);
  assert.equal(p.ringkasan.dariUsulan, 0);
});

test("kolom nama penerima yang ditampilkan/disimpan = NAMA PADA REKENING (spasi dirapikan); kosong atau TANPA HURUF -> nama penerima", opsi, async () => {
  const pg = await siapkan();
  await pg.exec("update data_detail set nama = 'NAMA KTP SATU', nama_rekening = '  NAMA  DI   BUKU TABUNGAN ' where id = 1");   // id 2: nama_rekening kosong (null)
  await pg.exec("update data_detail set nama_rekening = ' 99900000000008 ' where id = 8");   // nomor rekening salah ketik ke kolom nama (ada di produksi)
  const isi = [m("99900000000001", "BANK"), m("99900000000002", "BANK"), m("99900000000008", "BANK")];
  const harap = ["NAMA DI BUKU TABUNGAN", "WARGA DUA", "WARGA DELAPAN"];
  const p = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, isi, 1200000);
  assert.deepEqual(p.baris.map((b) => b.nama), harap);
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", isi, 1200000);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual((await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL)).baris.map((b) => b.nama), harap);
});

test("hanya Admin Utama: semua aksi ditolak untuk peran lain dan tanpa sesi, tanpa menulis", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS, TOTAL);
  for (const tk of ["kec", "verif", "tidak-ada", ""]) {
    for (const r of [
      await S.pratinjauRealisasiDjpm(tk, "OKTOBER", BILAL, BERKAS, TOTAL),
      await S.simpanRealisasiDjpm(tk, "NOVEMBER", BILAL, TGL, "b.xlsx", BERKAS, TOTAL),
      await S.daftarRealisasiDjpm(tk, "OKTOBER"),
      await S.ambilRealisasiDjpm(tk, "OKTOBER", BILAL),
      await S.hapusRealisasiDjpm(tk, "OKTOBER", BILAL),
      await S.rekapRealisasiDjpm(tk, "OKTOBER"),
    ]) {
      assert.equal(r.sukses, false, tk);
      assert.equal(r.baris, undefined);
      assert.equal(r.daftar, undefined);
      assert.equal(r.layanan, undefined);
    }
  }
  assert.equal(await jumlah(pg, "realisasi_djpm"), 1);
  assert.equal(await jumlah(pg, "realisasi_djpm_baris"), 4);
});

test("pratinjau: cocok hanya ke data 2027, rekening bertanda baca tetap ketemu, DINSOS = TIDAK DITEMUKAN, dan TIDAK menulis apa pun", opsi, async () => {
  const pg = await siapkan();
  const r = await S.pratinjauRealisasiDjpm("utama", "oktober", "bilal jenazah", BERKAS, TOTAL);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual(r.baris.map((x) => [x.urutan, x.hasil, x.nik]), [[1, "COCOK", nik(1)], [2, "COCOK", nik(2)], [3, "LAYANAN BERBEDA", nik(3)], [4, "TIDAK DITEMUKAN", ""]]);
  assert.equal(r.layanan, "BILAL JENAZAH");
  assert.equal(r.bulan, "OKTOBER");
  assert.equal(r.ringkasan.totalSama, true);
  assert.deepEqual(r.ringkasan.penerima, { orang: 3, rupiah: 1100000 });
  assert.deepEqual(r.ringkasan.tidakDitemukan, { orang: 1, rupiah: 1600000 });
  assert.equal(r.sudahAda, null);
  assert.equal(r.daftarPembayaranAda, false);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 0);
  assert.equal(await jumlah(pg, "realisasi_djpm_baris"), 0);
  const tulis = globalThis.__ujiPanggilan.filter((p) => /^\s*(insert|update|delete)/i.test(p.teks));
  assert.equal(tulis.length, 0);
});

test("data 2026 tidak pernah dicocokkan; rekening dipakai dua penerima: dipilih yang layanannya = layanan berkas", opsi, async () => {
  await siapkan();
  const b = [m("99900000000006", "WARGA ENAM"), m("99900000000004", "WARGA EMPAT")];
  const r1 = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", "BILAL JENAZAH", b, null);
  assert.deepEqual(r1.baris.map((x) => x.hasil), ["TIDAK DITEMUKAN", "COCOK"]);
  assert.equal(r1.baris[1].nik, nik(4));
  const r2 = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", "IMAM MASJID", [m("99900000000004", "WARGA LIMA", 300000)], null);
  assert.equal(r2.baris[0].hasil, "COCOK");
  assert.equal(r2.baris[0].nik, nik(5));
  assert.equal(r2.ringkasan.totalBerkas, null);
});

test("simpan -> daftar -> ambil: urutan & isi sama dengan pratinjau; perubahan Data Detail sesudahnya tidak mengubah realisasi", opsi, async () => {
  const pg = await siapkan();
  const s = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "  Bukti Salur Oktober Bilal.xlsx ", BERKAS, TOTAL);
  assert.equal(s.sukses, true, s.pesan);
  assert.equal(s.ringkasan.jumlahBaris, 4);
  await pg.query("update data_detail set kecamatan = 'PINDAH' where id = 1");
  const d = await S.daftarRealisasiDjpm("utama", "OKTOBER");
  assert.equal(d.daftar.length, 1);
  const x = d.daftar[0];
  assert.deepEqual([x.layanan, x.namaBerkas, x.tanggalCair, x.dibuatOleh, x.jumlahBaris, x.totalTerbaca, x.totalBerkas], [BILAL, "Bukti Salur Oktober Bilal.xlsx", TGL, "admin", 4, TOTAL, TOTAL]);
  assert.deepEqual([x.penerima, x.cocok, x.layananBerbeda, x.tidakDitemukan, x.bedaTarif], [{ orang: 3, rupiah: 1100000 }, 2, 1, { orang: 1, rupiah: 1600000 }, 2]);
  assert.deepEqual(d.layananData, ["BILAL JENAZAH", "IMAM MASJID"]);
  const a = await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL);
  assert.equal(a.sukses, true);
  assert.deepEqual(a.baris.map((b) => [b.urutan, b.nomorRekening, b.namaBank, b.jumlah, b.hasil, b.nik, b.kecamatan]), [
    [1, "99900000000001", "WARGA SATU", 400000, "COCOK", nik(1), "MEDAN SELAYANG"],
    [2, "99900000000002", "WARGA DUA", 400000, "COCOK", nik(2), "MEDAN LABUHAN"],
    [3, "99900000000003", "WARGA TIGA", 300000, "LAYANAN BERBEDA", nik(3), "MEDAN DENAI"],
    [4, "10001020227884", "DINSOS MEDAN/RETUR 4 REK", 1600000, "TIDAK DITEMUKAN", "", ""],
  ]);
  assert.equal(a.kepala.tanggalCair, TGL);
  assert.equal(a.kepala.id, undefined);
  assert.equal((await S.daftarRealisasiDjpm("utama", "NOVEMBER")).daftar.length, 0);
});

test("R2: jumlah terbaca tidak sama dengan total berkas -> DITOLAK dan tidak ada yang tertulis; tanpa total berkas boleh disimpan", opsi, async () => {
  const pg = await siapkan();
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS, TOTAL + 400000);
  assert.equal(r.sukses, false);
  assert.match(r.pesan, /tidak sama dengan total di berkas/);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 0);
  const tanpa = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS, null);
  assert.equal(tanpa.sukses, true, tanpa.pesan);
  assert.equal((await pg.query("select total_berkas from realisasi_djpm")).rows[0].total_berkas, null);
});

test("R5: bulan+layanan yang sudah ada WAJIB konfirmasi ganti; ganti = hapus + tulis satu transaksi; layanan lain tidak tersentuh", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "lama.xlsx", BERKAS, TOTAL);
  await S.simpanRealisasiDjpm("utama", "OKTOBER", "IMAM MASJID", TGL, "imam.xlsx", [m("99900000000003", "WARGA TIGA", 300000)], 300000);
  for (const g of [undefined, false, "true", 1, null]) {
    const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "baru.xlsx", [BERKAS[0]], 400000, g);
    assert.equal(r.sukses, false);
    assert.equal(r.perluKonfirmasi, true, String(g));
    assert.equal(r.sudahAda.jumlahBaris, 4);
    assert.equal(r.sudahAda.namaBerkas, "lama.xlsx");
  }
  assert.equal(await jumlah(pg, "realisasi_djpm_baris"), 5);
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, "2027-11-24", "baru.xlsx", [BERKAS[0]], 400000, true);
  assert.equal(r.sukses, true, r.pesan);
  const a = await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL);
  assert.deepEqual([a.baris.length, a.kepala.namaBerkas, a.kepala.tanggalCair], [1, "baru.xlsx", "2027-11-24"]);
  assert.equal((await S.ambilRealisasiDjpm("utama", "OKTOBER", "IMAM MASJID")).baris.length, 1);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 2);
});

test("data penerima RUSAK (NIK bukan 16 digit) tidak menggagalkan seluruh berkas: barisnya TIDAK DITEMUKAN dengan keterangan, sisanya tersimpan", opsi, async () => {
  await siapkan();
  const isi = [m("99900000000001", "WARGA SATU"), m("99900000000007", "WARGA TUJUH")];
  const p = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, isi, 800000);
  assert.equal(p.sukses, true, p.pesan);
  assert.deepEqual(p.baris.map((b) => [b.hasil, b.nik, b.keterangan]), [["COCOK", nik(1), ""], ["TIDAK DITEMUKAN", "", "data penerima tidak lengkap (NIK/nama/layanan)"]]);
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", isi, 800000);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual((await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL)).baris.map((b) => b.hasil), ["COCOK", "TIDAK DITEMUKAN"]);
});

test("ganti yang GAGAL di tengah (batasan database) mengembalikan data lama utuh; log galat tanpa NIK/nama/rekening", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "lama.xlsx", BERKAS, TOTAL);
  // Pemicu uji menolak SETIAP sisipan baris realisasi: kegagalan terjadi SETELAH data lama dihapus di transaksi yang sama.
  await pg.exec("create function uji_gagal() returns trigger language plpgsql as $$ begin raise exception 'gagal uji sisip baris'; end $$; create trigger uji_gagal before insert on realisasi_djpm_baris for each row execute function uji_gagal();");
  const catatan = [];
  const asli = console.error;
  console.error = (...a) => catatan.push(a.map(String).join(" "));
  let r;
  try { r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "baru.xlsx", [m("99900000000001", "WARGA SATU")], 400000, true); } finally { console.error = asli; }
  assert.equal(r.sukses, false);
  assert.match(r.pesan, /Terjadi kesalahan/);
  assert.doesNotMatch(r.pesan, /9990|WARGA|1271A/);
  assert.ok(catatan.length >= 1);
  assert.doesNotMatch(catatan.join("\n"), /9990|WARGA|1271A|10001020227884/);
  const a = await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL);
  assert.deepEqual([a.baris.length, a.kepala.namaBerkas], [4, "lama.xlsx"]);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 1);
});

test("masukan tidak sah ditolak tanpa menulis: tanggal cair (kalender, rentang 2027-01-01..2028-03-31), bulan, layanan, daftar", opsi, async () => {
  const pg = await siapkan();
  for (const t of ["", undefined, null, "23-11-2027", "2027-02-30", "2027-13-01", "2026-12-31", "2028-04-01", "2027-11-23T00:00", 20271123]) {
    const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, t, "b.xlsx", BERKAS, TOTAL);
    assert.equal(r.sukses, false, String(t));
    assert.match(r.pesan, /Tanggal cair tidak valid/, String(t));
  }
  for (const t of ["2027-01-01", "2028-03-31", "2028-02-29"]) {
    assert.equal((await S.simpanRealisasiDjpm("utama", "DESEMBER", BILAL, t, "b.xlsx", BERKAS, TOTAL, true)).sukses, true, t);
  }
  assert.equal((await S.simpanRealisasiDjpm("utama", "OKTOBERR", BILAL, TGL, "b.xlsx", BERKAS, TOTAL)).pesan, "Bulan realisasi tidak valid.");
  assert.equal((await S.simpanRealisasiDjpm("utama", "OKTOBER", "GURU TAK ADA", TGL, "b.xlsx", BERKAS, TOTAL)).pesan, "Layanan tidak dikenal.");
  assert.equal((await S.simpanRealisasiDjpm("utama", "OKTOBER", "", TGL, "b.xlsx", BERKAS, TOTAL)).pesan, "Layanan tidak dikenal.");
  assert.match((await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", [], TOTAL)).pesan, /tidak berisi/);
  assert.match((await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", [{ rekening: "123", nama: "A", jumlah: 1 }], TOTAL)).pesan, /10-20 digit/);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 1); // hanya satu simpanan sah (DESEMBER), diganti dua kali; semua yang tidak sah tidak menulis
  assert.equal((await S.pratinjauRealisasiDjpm("utama", "XX", BILAL, BERKAS, TOTAL)).sukses, false);
});

test("pencocokan diulang DI SERVER: bidang tambahan kiriman browser (nik, hasil, jumlah palsu di luar jumlah) diabaikan", opsi, async () => {
  const pg = await siapkan();
  const palsu = [{ rekening: "10001020227884", nama: "ORANG LAIN", jumlah: 400000, nik: nik(1), hasil: "COCOK", dataDetailId: 1, layanan: "BILAL JENAZAH" }];
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", palsu, 400000);
  assert.equal(r.sukses, true, r.pesan);
  const b = (await pg.query("select hasil, nik, nama, data_detail_id from realisasi_djpm_baris")).rows[0];
  assert.deepEqual([b.hasil, b.nik, b.nama, b.data_detail_id], ["TIDAK DITEMUKAN", "", "", null]);
});

test("hapus: cascade ke barisnya; layanan lain dan bulan lain tetap; hapus yang tidak ada = pesan", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "a.xlsx", BERKAS, TOTAL);
  await S.simpanRealisasiDjpm("utama", "NOVEMBER", BILAL, TGL, "n.xlsx", BERKAS, TOTAL);
  const h = await S.hapusRealisasiDjpm("utama", "OKTOBER", BILAL);
  assert.equal(h.sukses, true, h.pesan);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 1);
  assert.equal(await jumlah(pg, "realisasi_djpm_baris"), 4);
  assert.equal((await S.hapusRealisasiDjpm("utama", "OKTOBER", BILAL)).sukses, false);
  assert.equal((await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL)).sukses, false);
  assert.equal((await S.hapusRealisasiDjpm("utama", "OKTOBER", "GURU TAK ADA")).pesan, "Layanan tidak dikenal.");
});

test("rekap R6: usulan (daftar Pembayaran DJPM) vs realisasi lewat NIK; TIDAK DITEMUKAN tidak dihitung sebagai penerima; daftar rinci dua arah", opsi, async () => {
  const pg = await siapkan();
  // Diusulkan Bilal: 1, 2, 8 (8 tidak dibayar). Imam: 3. Realisasi Bilal: 1, 2, dan 3 (LAYANAN BERBEDA) + DINSOS (tidak ditemukan).
  await buatUsulan(pg, "OKTOBER", [[1, BILAL], [2, BILAL], [8, BILAL], [3, "IMAM MASJID"]]);
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS, TOTAL);
  const r = await S.rekapRealisasiDjpm("utama", "OKTOBER");
  assert.equal(r.sukses, true, r.pesan);
  assert.equal(r.daftarPembayaranAda, true);
  assert.ok(r.daftarPembayaranPer && !Number.isNaN(new Date(r.daftarPembayaranPer).getTime()), "waktu daftar Pembayaran ikut dikirim");
  const per = Object.fromEntries(r.layanan.map((x) => [x.layanan, x]));
  assert.deepEqual(per[BILAL].usulan, { orang: 3, rupiah: 1200000 });
  assert.deepEqual(per[BILAL].realisasi, { orang: 3, rupiah: 1100000 });
  assert.deepEqual(per[BILAL].selisih, { orang: 0, rupiah: -100000 });
  assert.deepEqual(per[BILAL].tidakDitemukan, { orang: 1, rupiah: 1600000 });
  assert.deepEqual([per[BILAL].diusulkanTidakTerealisasi, per[BILAL].terealisasiTidakDiusulkan], [1, 1]);
  assert.equal(per[BILAL].sudahImport, true);
  assert.equal(per[BILAL].daftarDiusulkanTidakTerealisasi, undefined);
  assert.deepEqual(per["IMAM MASJID"].usulan, { orang: 1, rupiah: 400000 });
  assert.deepEqual(per["IMAM MASJID"].realisasi, { orang: 0, rupiah: 0 });
  assert.equal(per["IMAM MASJID"].sudahImport, false);
  assert.equal(per["IMAM MASJID"].diusulkanTidakTerealisasi, 1);
  const rinci = (await S.rekapRealisasiDjpm("utama", "OKTOBER", BILAL)).layanan.find((x) => x.layanan === BILAL);
  assert.deepEqual(rinci.daftarDiusulkanTidakTerealisasi.map((o) => [o.nik, o.dibayarDi]), [[nik(8), []]]);
  assert.deepEqual(rinci.daftarTerealisasiTidakDiusulkan.map((o) => [o.nik, o.jumlah]), [[nik(3), 300000]]);
  // NIK 3 diusulkan di IMAM MASJID tetapi dibayar di berkas BILAL: tampil dengan catatan "dibayar di" pada rincian IMAM MASJID
  const imam = (await S.rekapRealisasiDjpm("utama", "OKTOBER", "imam masjid")).layanan.find((x) => x.layanan === "IMAM MASJID");
  assert.deepEqual(imam.daftarDiusulkanTidakTerealisasi.map((o) => [o.nik, o.dibayarDi]), [[nik(3), [BILAL]]]);
  assert.equal((await S.rekapRealisasiDjpm("utama", "OKTOBER", "GURU TAK ADA")).sukses, false);
  const sepi = await S.rekapRealisasiDjpm("utama", "MARET");
  assert.deepEqual([sepi.sukses, sepi.daftarPembayaranAda, sepi.daftarPembayaranPer, sepi.layanan.length], [true, false, null, 0]);
});

test("rekap: rekening penerima diperbaiki (Proses Retur) di antara usulan dan realisasi tidak membuatnya dianggap berbeda, karena yang dicocokkan NIK", opsi, async () => {
  const pg = await siapkan();
  await buatUsulan(pg, "OKTOBER", [[1, BILAL]]);
  await pg.query("update data_detail set nomor_rekening = '99900000000099' where id = 1");
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", [m("99900000000099", "WARGA SATU")], 400000);
  const x = (await S.rekapRealisasiDjpm("utama", "OKTOBER")).layanan.find((l) => l.layanan === BILAL);
  assert.deepEqual([x.usulan.orang, x.realisasi.orang, x.diusulkanTidakTerealisasi, x.terealisasiTidakDiusulkan], [1, 1, 0, 0]);
});

test("rekap: rekening yang sama muncul dua kali di berkas (transfer ganda) = 1 orang, tetapi rupiahnya dijumlah dan sama dengan daftar tersimpan", opsi, async () => {
  const pg = await siapkan();
  // Pak 1 diusulkan di IMAM MASJID, tetapi ditransfer DUA KALI lewat berkas BILAL.
  await buatUsulan(pg, "OKTOBER", [[1, "IMAM MASJID"]]);
  const ganda = [m("99900000000001", "WARGA SATU"), m("99900000000001", "WARGA SATU")];
  const s = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", ganda, 800000);
  assert.equal(s.sukses, true, s.pesan);
  const x = (await S.rekapRealisasiDjpm("utama", "OKTOBER")).layanan.find((l) => l.layanan === BILAL);
  assert.deepEqual([x.realisasi.orang, x.realisasi.rupiah], [1, 800000]);
  const d = (await S.daftarRealisasiDjpm("utama", "OKTOBER")).daftar.find((l) => l.layanan === BILAL);
  assert.equal(d.penerima.rupiah, x.realisasi.rupiah);
  // Catatan "dibayar di" pada rincian IMAM MASJID menyebut BILAL sekali saja (bukan dua kali)
  const imam = (await S.rekapRealisasiDjpm("utama", "OKTOBER", "IMAM MASJID")).layanan.find((l) => l.layanan === "IMAM MASJID");
  assert.deepEqual(imam.daftarDiusulkanTidakTerealisasi.map((o) => o.dibayarDi), [[BILAL]]);
});

test("pratinjau memberi tahu bila realisasi sudah ada dan bila daftar Pembayaran bulan itu sudah dibuat", opsi, async () => {
  const pg = await siapkan();
  await buatUsulan(pg, "OKTOBER", [[1, BILAL]]);
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "lama.xlsx", BERKAS, TOTAL);
  const r = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, BERKAS, TOTAL);
  assert.equal(r.daftarPembayaranAda, true);
  assert.deepEqual([r.sudahAda.jumlahBaris, r.sudahAda.namaBerkas, r.sudahAda.tanggalCair, r.sudahAda.totalTerbaca], [4, "lama.xlsx", TGL, TOTAL]);
});

// ---------------------------------------------------------------- R0: baris retur ke rekening kas Dinsos
const KAS = "10001020227884";

test("R0 murni: hitungRetur = jumlah / nominal layanan per baris (dibulatkan ke bawah); bulat = semua baris kelipatan utuh", () => {
  assert.deepEqual(inti.hitungRetur(BILAL, [1600000]), { baris: 1, orang: 4, rupiah: 1600000, bulat: true });
  assert.deepEqual(inti.hitungRetur("guru  maghrib mengaji", [1200000]), { baris: 1, orang: 2, rupiah: 1200000, bulat: true });
  assert.deepEqual(inti.hitungRetur("PENGGALI KUBUR", [700000, 350000]), { baris: 2, orang: 3, rupiah: 1050000, bulat: true });
  assert.deepEqual(inti.hitungRetur("IMAM MASJID", [2400000]), { baris: 1, orang: 8, rupiah: 2400000, bulat: true });
  assert.deepEqual(inti.hitungRetur(BILAL, [1500000]), { baris: 1, orang: 3, rupiah: 1500000, bulat: false });
  assert.deepEqual(inti.hitungRetur(BILAL, [100000]), { baris: 1, orang: 0, rupiah: 100000, bulat: false });
  assert.deepEqual(inti.hitungRetur(BILAL, []), { baris: 0, orang: 0, rupiah: 0, bulat: true });
});

test("R0 murni: rekening kas didahulukan atas data penerima, hasil RETUR tanpa data siapa pun; dikenali dari NOMOR (berformat apa pun), bukan dari nama", () => {
  const c = [calon(1, "99900000000001", "WARGA SATU"), calon(2, KAS, "PEMILIK SALAH")];
  const isi = [m("99900000000001", "WARGA SATU"), m(" 1000-1020.227884 ", "NAMA APA SAJA", 1600000), m(KAS, "DINSOS MEDAN/RETUR 4 REK", 1600000)];
  const h = inti.cocokkanRealisasi(inti.periksaMasukanRealisasi(isi, null).daftar, c, BILAL, [], [KAS]);
  assert.deepEqual(h.map((x) => x.hasil), ["COCOK", "RETUR", "RETUR"]);
  for (const k of ["nik", "nama", "layananPenerima", "kecamatan", "kelurahan"]) assert.equal(h[1][k], "", k);
  assert.equal(h[1].dataDetailId, null);
  assert.equal(h[1].penerimaId, null);
  assert.equal(h[1].dariUsulan, false);
  assert.equal(h[1].namaBerbeda, false);
  assert.equal(h[1].bedaTarif, false);
  // nomor kas yang juga tercatat milik penerima (calon 2) tetap RETUR (kas didahulukan) tetapi diberi peringatan PERIKSA
  assert.equal(h[1].keterangan, "retur ke kas Dinsos: 4 orang; PERIKSA: nomor ini juga tercatat sebagai rekening penerima");
  assert.equal(h[1].gandaDiBerkas, true);   // dua baris memakai rekening yang sama: tetap ditandai agar diperiksa
  // ...juga bila nomor itu ada di daftar Pembayaran (R11); tanpa itu, tidak ada peringatan
  const [u] = inti.cocokkanRealisasi([m(KAS, "DINSOS", 400000)], [], BILAL, [{ dataDetailId: 1, nik: "9990000000000001", nama: "A", layanan: BILAL, kecamatan: "K", kelurahan: "L", nomorRekening: KAS }], [KAS]);
  assert.equal(u.hasil, "RETUR");
  assert.match(u.keterangan, /PERIKSA/);
  const [bersih] = inti.cocokkanRealisasi([m(KAS, "DINSOS", 400000)], [calon(1, "99900000000001", "A")], BILAL, [], [KAS]);
  assert.equal(bersih.keterangan, "retur ke kas Dinsos: 1 orang");
  // tanpa rekening kas diisi: perilaku lama (TIDAK DITEMUKAN / data penerima)
  const lama = inti.cocokkanRealisasi(inti.periksaMasukanRealisasi(isi, null).daftar, c, BILAL);
  assert.deepEqual(lama.map((x) => x.hasil), ["COCOK", "COCOK", "COCOK"]);
  const lama2 = inti.cocokkanRealisasi([m("10001020227884", "DINSOS", 1600000)], [calon(1, "99900000000001", "A")], BILAL, [], []);
  assert.equal(lama2[0].hasil, "TIDAK DITEMUKAN");
});

test("R0 murni: jumlah bukan kelipatan nominal ditandai (bedaTarif + keterangan); rekening kas kosong/rusak diabaikan", () => {
  const [a] = inti.cocokkanRealisasi([m(KAS, "DINSOS", 1500000)], [], BILAL, [], [KAS]);
  assert.equal(a.hasil, "RETUR");
  assert.equal(a.bedaTarif, true);
  assert.match(a.keterangan, /bukan kelipatan nominal/);
  const [b] = inti.cocokkanRealisasi([m(KAS, "X", 400000)], [], BILAL, [], ["", "  ", KAS]);
  assert.equal(b.hasil, "RETUR");
  assert.equal(b.keterangan, "retur ke kas Dinsos: 1 orang");
  const [c] = inti.cocokkanRealisasi([m(KAS, "X", 400000)], [], BILAL, [], ["", "  "]);
  assert.equal(c.hasil, "TIDAK DITEMUKAN");
});

test("R0 murni: ringkasan menambah retur ke total terbaca (agar sama dengan total berkas), tanpa menambah penerima", () => {
  const c = [calon(1, "99900000000001", "WARGA SATU")];
  const h = inti.cocokkanRealisasi([m("99900000000001", "A", 400000), m(KAS, "DINSOS", 1600000), m("99900000000009", "TAK DIKENAL", 400000)], c, BILAL, [], [KAS]);
  const r = inti.ringkasanRealisasi(h, 2400000, BILAL);
  assert.deepEqual(r.penerima, { orang: 1, rupiah: 400000 });
  assert.deepEqual(r.tidakDitemukan, { orang: 1, rupiah: 400000 });
  assert.deepEqual(r.retur, { baris: 1, orang: 4, rupiah: 1600000, bulat: true });
  assert.equal(r.totalTerbaca, 2400000);
  assert.equal(r.totalSama, true);
  // tanpa layanan: orang retur tidak dihitung, rupiah tetap
  assert.deepEqual(inti.ringkasanRealisasi(h, null).retur, { baris: 1, orang: 0, rupiah: 1600000, bulat: true });
  assert.equal(inti.ringkasanRealisasi(h, null).totalTerbaca, 2400000);
});

test("R0 kabel: tiga aksi rekening kas terdaftar, ditolak untuk VERIFIKATOR; hanya daftar yang masuk daftar ulang otomatis; aksi baca tidak menulis", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  for (const a of ["daftarRekeningKasRealisasi", "simpanRekeningKasRealisasi", "hapusRekeningKasRealisasi"]) {
    assert.match(peta, new RegExp("\\b" + a + ","), a);
    assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", a), true, a);
  }
  const bridge = baca("public/js/api-bridge.js");
  const aman = bridge.slice(bridge.indexOf("const AKSI_BACA_AMAN_DIRETRY"));
  const daftarAman = aman.slice(0, aman.indexOf("]);"));
  assert.match(daftarAman, /'daftarRekeningKasRealisasi'/);
  for (const a of ["simpanRekeningKasRealisasi", "hapusRekeningKasRealisasi"]) assert.doesNotMatch(daftarAman, new RegExp("'" + a + "'"), a);
  const dom = baca("supabase/functions/api/domains/realisasi.ts");
  const awal = dom.indexOf("export async function daftarRekeningKasRealisasi");
  const badan = dom.slice(awal, dom.indexOf("\n/**", awal + 10));
  assert.doesNotMatch(badan.replace(/\/\/.*$/gm, ""), /\b(insert|update|delete)\s/i);
});

test("R0 kas: tambah/daftar/ubah keterangan/hapus; nomor dirapikan; hanya Admin Utama; nomor tidak masuk log", opsi, async () => {
  const pg = await siapkan();
  assert.deepEqual((await S.daftarRekeningKasRealisasi("utama")).daftar, []);
  const a = await S.simpanRekeningKasRealisasi("utama", " 1000-1020.227884 ", "  Kas   Dinsos Medan ");
  assert.equal(a.sukses, true, a.pesan);
  assert.deepEqual(a.daftar.map((x) => [x.nomorRekening, x.keterangan, x.dibuatOleh]), [[KAS, "Kas Dinsos Medan", "admin"]]);
  const lagi = await S.simpanRekeningKasRealisasi("utama", KAS, "Kas Dinsos (diperbarui)");
  assert.equal(lagi.sukses, true);
  assert.equal(lagi.daftar.length, 1);
  assert.equal(lagi.daftar[0].keterangan, "Kas Dinsos (diperbarui)");
  assert.equal(await jumlah(pg, "realisasi_rekening_kas"), 1);
  const d = await S.daftarRekeningKasRealisasi("utama");
  assert.equal(d.batas, 5);
  // ditolak: peran lain & tanpa sesi, tanpa menulis
  for (const tk of ["kec", "verif", "tidak-ada", ""]) {
    for (const r of [await S.daftarRekeningKasRealisasi(tk), await S.simpanRekeningKasRealisasi(tk, "10001020227885", ""), await S.hapusRekeningKasRealisasi(tk, KAS)]) {
      assert.equal(r.sukses, false, tk);
    }
  }
  assert.equal(await jumlah(pg, "realisasi_rekening_kas"), 1);
  await S.simpanRekeningKasRealisasi("utama", "10001020227801", "Kas lain");
  const h = await S.hapusRekeningKasRealisasi("utama", " " + KAS + " ");
  assert.equal(h.sukses, true, h.pesan);
  assert.deepEqual(h.daftar.map((x) => x.nomorRekening), ["10001020227801"], "hanya yang dipilih terhapus");
  assert.equal(await jumlah(pg, "realisasi_rekening_kas"), 1);
  await S.hapusRekeningKasRealisasi("utama", "10001020227801");
  assert.equal((await S.hapusRekeningKasRealisasi("utama", KAS)).sukses, false);
  assert.equal(globalThis.__ujiPanggilan.length > 0, true);
});

test("R0 kas: masukan tidak sah ditolak (bukan teks, bukan 10-20 digit, keterangan >100, milik penerima 2027, lebih dari 5); rekening penerima 2026 boleh", opsi, async () => {
  const pg = await siapkan();
  const salah = async (...a) => (await S.simpanRekeningKasRealisasi("utama", ...a));
  assert.match((await salah(10001020227884, "")).pesan, /harus berupa teks/);
  assert.match((await salah("123", "")).pesan, /10-20 digit/);
  assert.match((await salah("999000000", "")).pesan, /10-20 digit/);
  assert.match((await salah("1000102022788X", "")).pesan, /10-20 digit/);
  assert.match((await salah("", "")).pesan, /10-20 digit/);
  assert.match((await salah(KAS, "x".repeat(101))).pesan, /terlalu panjang/);
  // 99900000000001 milik WARGA SATU (2027); rekening ber-format (id 2) juga dikenali sebagai milik penerima
  assert.match((await salah("99900000000001", "")).pesan, /rekening penerima/);
  assert.match((await salah("99900000000002", "")).pesan, /rekening penerima/);
  assert.equal((await salah("99900000000006", "")).sukses, true, "rekening penerima 2026 bukan penerima 2027");
  // rekening di daftar Pembayaran tahun aktif (penerima yang sudah diarsip/diganti rekeningnya) juga ditolak
  await buatUsulanRek(pg, "OKTOBER", "DJPM", [[nik(40), "DIARSIP", BILAL, "9990 0000.000040"]]);
  assert.match((await salah("99900000000040", "")).pesan, /daftar Pembayaran/);
  await pg.exec("delete from realisasi_rekening_kas");
  assert.equal(await jumlah(pg, "realisasi_rekening_kas"), 0);
  assert.equal((await salah("99900000000006", "")).sukses, true);
  for (const n of ["10001020227801", "10001020227802", "10001020227803", "10001020227804"]) assert.equal((await salah(n, "")).sukses, true, n);
  const penuh = await salah("10001020227805", "");
  assert.equal(penuh.sukses, false);
  assert.match(penuh.pesan, /maksimal 5/);
  assert.equal((await salah("10001020227801", "ubah keterangan")).sukses, true, "yang sudah ada boleh diubah walau penuh");
  assert.equal(await jumlah(pg, "realisasi_rekening_kas"), 5);
});

test("R0 kas: nomor rekening kas tidak pernah ditulis ke log server", opsi, async () => {
  await siapkan();
  const log = [];
  const l0 = console.log, e0 = console.error;
  console.log = (...a) => log.push(a.join(" "));
  console.error = (...a) => log.push(a.join(" "));
  try {
    await S.simpanRekeningKasRealisasi("utama", KAS, "Kas");
    await S.simpanRekeningKasRealisasi("utama", "tidak-sah", "");
    await S.hapusRekeningKasRealisasi("utama", KAS);
  } finally { console.log = l0; console.error = e0; }
  assert.ok(log.length > 0);
  assert.ok(!log.join("\n").includes(KAS), log.join(" | "));
});

const BERKAS_RETUR = [m("99900000000001", "WARGA SATU"), m("99900000000002", "WARGA DUA"), m(KAS, "DINSOS MEDAN/RETUR 4 REK", 1600000)];
const TOTAL_RETUR = 400000 + 400000 + 1600000;

test("R0 pratinjau & simpan: baris berekening kas = RETUR (bukan TIDAK DITEMUKAN), ikut total berkas, tidak dihitung penerima; tersimpan beku", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRekeningKasRealisasi("utama", KAS, "Kas Dinsos");
  const p = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, BERKAS_RETUR, TOTAL_RETUR);
  assert.equal(p.sukses, true, p.pesan);
  assert.deepEqual(p.baris.map((b) => b.hasil), ["COCOK", "COCOK", "RETUR"]);
  assert.deepEqual(p.ringkasan.penerima, { orang: 2, rupiah: 800000 });
  assert.deepEqual(p.ringkasan.tidakDitemukan, { orang: 0, rupiah: 0 });
  assert.deepEqual(p.ringkasan.retur, { baris: 1, orang: 4, rupiah: 1600000, bulat: true });
  assert.equal(p.ringkasan.totalTerbaca, TOTAL_RETUR);
  assert.equal(p.ringkasan.totalSama, true);
  assert.equal(await jumlah(pg, "realisasi_djpm"), 0, "pratinjau tidak menulis");
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS_RETUR, TOTAL_RETUR);
  assert.equal(r.sukses, true, r.pesan);
  const k = (await pg.query("select hasil, nik, nama, layanan_penerima, data_detail_id, penerima_id, jumlah::int j, nomor_rekening from realisasi_djpm_baris order by urutan")).rows;
  assert.deepEqual(k.map((x) => x.hasil), ["COCOK", "COCOK", "RETUR"]);
  assert.deepEqual([k[2].nik, k[2].nama, k[2].layanan_penerima, k[2].data_detail_id, k[2].penerima_id, k[2].j, k[2].nomor_rekening], ["", "", "", null, null, 1600000, KAS]);
  // daftar tersimpan
  const d = (await S.daftarRealisasiDjpm("utama", "OKTOBER")).daftar.find((x) => x.layanan === BILAL);
  assert.deepEqual(d.penerima, { orang: 2, rupiah: 800000 });
  assert.deepEqual(d.retur, { baris: 1, orang: 4, rupiah: 1600000, bulat: true });
  assert.deepEqual(d.tidakDitemukan, { orang: 0, rupiah: 0 });
  assert.equal(d.totalTerbaca, TOTAL_RETUR);
  // ambil: baris RETUR ikut apa adanya
  const a = await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL);
  assert.deepEqual(a.baris.map((b) => b.hasil), ["COCOK", "COCOK", "RETUR"]);
  assert.deepEqual(a.retur, { baris: 1, orang: 4, rupiah: 1600000, bulat: true });
  assert.equal(a.baris[2].keterangan, "retur ke kas Dinsos: 4 orang");
  assert.equal(a.baris[0].keterangan, undefined, "baris lain tidak diberi keterangan");
  // menghapus rekening kas TIDAK mengubah realisasi yang sudah tersimpan (salinan beku)
  await S.hapusRekeningKasRealisasi("utama", KAS);
  assert.deepEqual((await S.ambilRealisasiDjpm("utama", "OKTOBER", BILAL)).baris.map((b) => b.hasil), ["COCOK", "COCOK", "RETUR"]);
  // ...tetapi pratinjau berikutnya tidak mengenalinya lagi
  const baru = await S.pratinjauRealisasiDjpm("utama", "OKTOBER", BILAL, BERKAS_RETUR, TOTAL_RETUR);
  assert.deepEqual(baru.baris.map((b) => b.hasil), ["COCOK", "COCOK", "TIDAK DITEMUKAN"]);
});

test("R0 rekap: retur bank dihitung terpisah; selisih usulan-realisasi dijelaskan retur (sisaTanpaPenjelasan = 0); RETUR bukan penerima", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRekeningKasRealisasi("utama", KAS, "Kas");
  // usulan 6 orang Bilal (nik 1..6): 2 terbayar lewat bank, 4 retur (Rp1.600.000)
  await buatUsulan(pg, "OKTOBER", [[1, BILAL], [2, BILAL], [3, BILAL], [4, BILAL], [5, BILAL], [6, BILAL]]);
  const r = await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS_RETUR, TOTAL_RETUR);
  assert.equal(r.sukses, true, r.pesan);
  const x = (await S.rekapRealisasiDjpm("utama", "OKTOBER")).layanan.find((l) => l.layanan === BILAL);
  assert.deepEqual(x.usulan, { orang: 6, rupiah: 2400000 });
  assert.deepEqual(x.realisasi, { orang: 2, rupiah: 800000 });
  assert.deepEqual(x.selisih, { orang: -4, rupiah: -1600000 });
  assert.deepEqual(x.retur, { baris: 1, orang: 4, rupiah: 1600000, bulat: true });
  assert.deepEqual(x.tidakDitemukan, { orang: 0, rupiah: 0 });
  assert.deepEqual(x.sisaTanpaPenjelasan, { orang: 0, rupiah: 0 });
  assert.equal(x.sudahImport, true);
  assert.equal(x.terealisasiTidakDiusulkan, 0);
  assert.equal(x.diusulkanTidakTerealisasi, 4);
});

test("R0 rekap: bila retur bank TIDAK menjelaskan seluruh selisih, sisaTanpaPenjelasan menunjukkan sisanya (perlu diperiksa)", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRekeningKasRealisasi("utama", KAS, "Kas");
  await buatUsulan(pg, "OKTOBER", [[1, BILAL], [2, BILAL], [3, BILAL], [4, BILAL], [5, BILAL], [6, BILAL], [7, BILAL]]);
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS_RETUR, TOTAL_RETUR);
  const x = (await S.rekapRealisasiDjpm("utama", "OKTOBER")).layanan.find((l) => l.layanan === BILAL);
  assert.deepEqual(x.sisaTanpaPenjelasan, { orang: 1, rupiah: 400000 });
});

test("R0 rekap D4: tiap penerima 'diusulkan, belum terealisasi' diberi status retur (Data Retur bulan itu + status laporan); selain itu kosong", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRekeningKasRealisasi("utama", KAS, "Kas");
  await buatUsulan(pg, "OKTOBER", [[1, BILAL], [2, BILAL], [3, BILAL], [4, BILAL], [5, BILAL]]);
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", BERKAS_RETUR, TOTAL_RETUR);
  // Data Retur OKTOBER memuat nik 3 dan 4; Data Retur NOVEMBER memuat nik 5 (bulan lain, tidak dihitung)
  const rb = await pg.query("insert into retur_bulan (tahun, bulan, nama_berkas) values (2027, 'OKTOBER', 'r.xlsx'), (2027, 'NOVEMBER', 'r2.xlsx') returning id, bulan");
  const id = (b) => rb.rows.find((x) => x.bulan === b).id;
  const kolom = (await pg.query("select column_name from information_schema.columns where table_name = 'retur_bulan_baris' and is_nullable = 'NO' and column_default is null")).rows.map((x) => x.column_name);
  const baris = async (rid, no, n) => pg.query(
    "insert into retur_bulan_baris (retur_bulan_id, no, nama_rekening_bank, nomor_rekening, hasil_cocok, nama_pemilik_rekening, data_detail_id, nik, jenis_kelamin, alamat, layanan, kecamatan, kelurahan, no_kontak, status) " +
    "values ($1, $2, 'BANK', '99900000000009', 'COCOK', 'X', null, $3, '', '', 'BILAL JENAZAH', 'K', 'L', '', '')", [rid, no, nik(n)]);
  try { await baris(id("OKTOBER"), 1, 3); await baris(id("OKTOBER"), 2, 4); await baris(id("NOVEMBER"), 1, 5); }
  catch (e) { assert.fail("kolom wajib retur_bulan_baris berubah: " + kolom.join(",") + " :: " + e.message); }
  const lap = (n, status) => pg.query(
    "insert into lapor_retur (tahun, bulan, nik, nama_penerima, layanan, kecamatan, status, jenis_perbaikan, nama_pada_rekening, nama_pelapor, folder_drive_id, kode_berkas, berkas_ktp_url, berkas_buku_url) " +
    "values (2027, 'OKTOBER', $1, 'X', 'BILAL JENAZAH', 'K', $2, 'NOMOR REKENING', 'X', 'P', 'F', 'ABCDEFG' || $3, 'u1', 'u2')", [nik(n), status, String(n)]);
  await lap(3, "SUDAH DIBAYARKAN"); await lap(5, "DIUSULKAN"); await lap(4, "DIBATALKAN");
  const x = (await S.rekapRealisasiDjpm("utama", "OKTOBER", BILAL)).layanan.find((l) => l.layanan === BILAL);
  const per = Object.fromEntries(x.daftarDiusulkanTidakTerealisasi.map((o) => [o.nik, o.retur]));
  assert.deepEqual(per[nik(3)], { dataRetur: true, laporan: "SUDAH DIBAYARKAN" });
  assert.deepEqual(per[nik(4)], { dataRetur: true, laporan: null }, "laporan DIBATALKAN tidak dihitung");
  assert.deepEqual(per[nik(5)], { dataRetur: false, laporan: "DIUSULKAN" }, "Data Retur bulan lain tidak dihitung");
  // tanpa layanan rinci tidak ada daftar (jawaban kecil)
  const ringkas = (await S.rekapRealisasiDjpm("utama", "OKTOBER")).layanan.find((l) => l.layanan === BILAL);
  assert.equal(ringkas.daftarDiusulkanTidakTerealisasi, undefined);
});

test("R0 simpan: baris RETUR lolos batasan database, tetapi baris RETUR yang membawa data orang atau hasil asing ditolak", opsi, async () => {
  const pg = await siapkan();
  await S.simpanRealisasiDjpm("utama", "OKTOBER", BILAL, TGL, "b.xlsx", [m("99900000000001", "WARGA SATU")], 400000);
  const kid = (await pg.query("select id from realisasi_djpm limit 1")).rows[0].id;
  const sisip = (hasil, nikv, nama) => pg.query(
    "insert into realisasi_djpm_baris (realisasi_id, urutan, nomor_rekening, jumlah, hasil, nik, nama) values ($1, $2, '1', 1000, $3, $4, $5)", [kid, 50 + Math.floor(Math.random() * 1000), hasil, nikv, nama]);
  await sisip("RETUR", "", "");
  await assert.rejects(sisip("RETUR", nik(1), "ORANG"), /tak_ditemukan_kosong/);
  await assert.rejects(sisip("RETUR", "", "ORANG"), /tak_ditemukan_kosong/);
  // hasil asing ditolak oleh hasil_check walau data orangnya lengkap (agar bukan batasan lain yang menolaknya)
  await assert.rejects(pg.query("insert into realisasi_djpm_baris (realisasi_id, urutan, nomor_rekening, jumlah, hasil, data_detail_id, nik, nama, layanan_penerima) values ($1, 900, '1', 1000, 'LAIN', 1, $2, 'X', 'BILAL JENAZAH')", [kid, nik(1)]), /hasil_check/);
  await assert.rejects(sisip("COCOK", "", ""), /dikenali_lengkap/);
});
