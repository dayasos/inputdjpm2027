// Realisasi BPJS TK (server): aksi di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI (pembayaran + realisasi_bpjs).
// Rencana: plans/plan-realisasi-bpjs.md (6.3, 7). Data KARANGAN (NIK 9990..., nama WARGA ...). Uji database dilewati bila PGlite tidak tersedia (set PGLITE_DIR).
// Jalankan: node --test scripts/uji/server-realisasi-bpjs.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const inti = await muatServer("supabase/functions/api/_shared/realisasiBpjsCocok.ts");
const nik = (n) => "99900000000" + String(n).padStart(5, "0");
const inv = (n, nama = "WARGA " + n, lain = {}) => [nik(n), nama, "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, ""].map((v, i) => (lain[i] !== undefined ? lain[i] : v));

// ---------------------------------------------------------------- pemeriksaan statis
test("pendaftaran: 6 aksi terdaftar di index.ts; 4 aksi baca masuk daftar ulang-otomatis api-bridge, simpan/hapus TIDAK; aksi baca tidak menulis; Verifikator tidak diberi akses", () => {
  const AKSI = ["pratinjauRealisasiBpjs", "simpanRealisasiBpjs", "daftarRealisasiBpjs", "ambilRealisasiBpjs", "hapusRealisasiBpjs", "rekapRealisasiBpjs"];
  const index = baca("supabase/functions/api/index.ts");
  for (const a of AKSI) {
    assert.match(index, new RegExp("import \\{[^}]*\\b" + a + "\\b[^}]*\\} from \"\\./domains/realisasiBpjs\\.ts\""), "impor " + a);
    assert.match(index, new RegExp("^\\s+" + a + ",\\s*$", "m"), "daftar aksi " + a);
  }
  const bridge = baca("public/js/api-bridge.js");
  const aman = bridge.slice(bridge.indexOf("const AKSI_BACA_AMAN_DIRETRY"));
  const daftarAman = aman.slice(0, aman.indexOf("]);"));
  for (const a of ["pratinjauRealisasiBpjs", "daftarRealisasiBpjs", "ambilRealisasiBpjs", "rekapRealisasiBpjs"]) assert.match(daftarAman, new RegExp("'" + a + "'"), a);
  for (const a of ["simpanRealisasiBpjs", "hapusRealisasiBpjs"]) assert.doesNotMatch(daftarAman, new RegExp("'" + a + "'"), a);
  const dom = baca("supabase/functions/api/domains/realisasiBpjs.ts");
  for (const a of ["pratinjauRealisasiBpjs", "daftarRealisasiBpjs", "ambilRealisasiBpjs", "rekapRealisasiBpjs"]) {
    const awal = dom.indexOf("export async function " + a);
    assert.ok(awal > 0, a);
    const berikut = dom.indexOf("\nexport async function", awal + 10);
    const badan = dom.slice(awal, berikut > 0 ? berikut : undefined);
    assert.doesNotMatch(badan.replace(/\/\/.*$/gm, ""), /\b(insert|update|delete)\s/i, a);
  }
  // Daftar-putih Verifikator: aksi baru tidak boleh muncul (default tolak).
  const gerbang = index.slice(index.indexOf("Gerbang DAFTAR-PUTIH role VERIFIKATOR"));
  for (const a of AKSI) assert.doesNotMatch(gerbang.slice(0, 6000), new RegExp("\\b" + a + "\\b"), a);
});

test("tafsir AKTIF di TypeScript SAMA dengan predikat SQL Tarik Data Pembayaran (like '%AKTIF%' dan not like '%TIDAK%') untuk semua kode status", async () => {
  const PGlite = await muatPglite();
  if (!PGlite) return;
  const pg = new PGlite();
  const status = ["AKTIF", "aktif", "TIDAK AKTIF", "SUDAH TIDAK AKTIF", "MENINGGAL DUNIA", "MENGUNDURKAN DIRI", "PERGANTIAN PENGURUS", "ASN/P3K", "LAINNYA",
    "HASIL MONEV TAHUN 2027", "TIDAK MENYERAHKAN LAPORAN KEGIATAN SEMESTER", "NON AKTIF", "AKTIF KEMBALI", ""];
  for (const s of status) {
    const sql = (await pg.query("select (upper($1::text) like '%AKTIF%' and upper($1::text) not like '%TIDAK%') as a", [s])).rows[0].a;
    assert.equal(inti.statusAktif(s), sql, s);
  }
});

// ---------------------------------------------------------------- Postgres sungguhan
const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/realisasiBpjs.ts") : null;
const AKUN = "00000000-0000-0000-0000-000000000001";

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null);
    insert into akun values ('${AKUN}', 'admin');
    create table data_detail (id bigint primary key, tahun int, nama text, nik text, layanan text, kecamatan text, kelurahan text, umur int,
      status text, tgl_status timestamptz);
  `);
  await pg.exec(baca("supabase/migrations/20260915130000_pembayaran.sql"));
  await pg.exec(baca("supabase/migrations/20261225100000_realisasi_bpjs.sql"));
  await pg.exec(baca("supabase/migrations/20261225110000_realisasi_bpjs_indeks_nik.sql"));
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

/** Data penerima 2027 (atau tahun lain): [n, status, tglStatusTimestamptz, lain]. */
async function isiData(pg, orang, tahun = 2027) {
  for (const [n, status = "AKTIF", tgl = null, lain = {}] of orang) {
    await pg.query(
      "insert into data_detail values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [Number(lain.id ?? 100 + n), tahun, lain.nama ?? "WARGA " + n, nik(n), lain.layanan ?? "BILAL JENAZAH", lain.kecamatan ?? "MEDAN SELAYANG", lain.kelurahan ?? "ASAM KUMBANG", lain.umur ?? 40, status, tgl],
    );
  }
}
/** Daftar Pembayaran BPJS beku satu bulan: [n, lain]. */
async function buatUsulan(pg, bulan, orang, jenis = "BPJS") {
  const b = await pg.query(`insert into pembayaran_batch (tahun, bulan, jenis) values (2027, '${bulan}', '${jenis}') returning id`);
  for (const [n, lain = {}] of orang) {
    await pg.query(
      `insert into pembayaran_baris (batch_id, tahun, data_detail_id, nama, nik, layanan, layanan_kode, kecamatan, kelurahan, umur, jumlah_kotor, jkm, jkk, jumlah_potongan, jumlah_diterima)
       values ($1, 2027, $2, $3, $4, $5, 'X', $6, $7, 40, 416800, 6800, 10000, 16800, 400000)`,
      [b.rows[0].id, lain.idData ?? 100 + n, lain.nama ?? "WARGA " + n, nik(n), lain.layanan ?? "BILAL JENAZAH", lain.kecamatan ?? "MEDAN SELAYANG", lain.kelurahan ?? "ASAM KUMBANG"],
    );
  }
}
const tulisan = () => globalThis.__ujiPanggilan.filter((p) => /^\s*(insert|update|delete)/i.test(p.teks));

/** Skenario dasar: 1,2 diusulkan; 3 tidak diusulkan; 4 nonaktif lama; 5 nonaktif Januari; 6 tidak ada (ada di 2026); 7 tidak ada; 8 diusulkan tidak ditagih. */
async function skenario(pg) {
  await isiData(pg, [
    [1], [2, "AKTIF", "2026-10-01T06:00:00Z"], [3, "AKTIF", null, { layanan: "IMAM MASJID", kecamatan: "MEDAN DENAI", kelurahan: "K3" }],
    [4, "MENINGGAL DUNIA", "2026-12-10T17:00:00Z"],
    [5, "SUDAH TIDAK AKTIF", "2026-12-31T17:00:00Z"],   // = 1 Januari 2027 00.00 WIB -> masih dibayar untuk invoice Januari
    [8],
  ]);
  await isiData(pg, [[6, "AKTIF", null, { id: 600 }]], 2026);
  await buatUsulan(pg, "JANUARI", [[1], [2], [4], [5], [8]]);
  return [inv(1), inv(2), inv(3, "NAMA DI BPJS TIGA"), inv(4), inv(5), inv(6), inv(7), inv(2, "WARGA 2 LAGI")];
}

test("pratinjau: ringkasan benar, baris perlu diperiksa saja, TIDAK menulis apa pun (tidak ada insert/update/delete)", opsi, async () => {
  const pg = await siapkan();
  const daftar = await skenario(pg);
  const r = await S.pratinjauRealisasiBpjs("utama", "januari", daftar);
  assert.equal(r.sukses, true, r.pesan);
  assert.equal(r.bulan, "JANUARI");
  const s = r.ringkasan;
  assert.deepEqual(s.totalInvoice, { orang: 8, rupiah: 8 * 16800 });
  assert.deepEqual([s.diusulkan.orang, s.tidakDiusulkan.orang, s.tidakAda.orang], [5, 1, 2]);   // 1,2,4,5,2(ganda) | 3 | 6,7
  assert.deepEqual(s.dibayar, { orang: 5, rupiah: 5 * 16800 });                                  // 1,2,3,5,2(ganda); 4 nonaktif; 6,7 tidak ada
  assert.deepEqual(s.tidakDibayarkan.nonaktif, { orang: 1, rupiah: 16800 });
  assert.deepEqual([s.tidakDibayarkan.tidakAda.orang, s.tidakDibayarkan.tidakAda.adaDi2026], [2, 1]);
  assert.deepEqual(s.diusulkanTidakDitagih, { orang: 1, rupiah: 16800 });
  assert.equal(s.gandaDiBerkas, 2);
  assert.equal(r.daftarPembayaranAda, true);
  assert.equal(r.sudahAda, null);
  // perlu diperiksa: tidak dibayar (4,6,7), tidak diusulkan (3), ganda (2 dua kali), nama berbeda (3, 2 lagi), nonaktif tepat 1 Jan (5: keterangan)
  assert.deepEqual(r.perluDiperiksa.map((x) => x.urutan), [2, 3, 4, 5, 6, 7, 8]);
  assert.equal(r.jumlahPerluDiperiksa, 7);
  assert.equal(await jumlah(pg, "realisasi_bpjs"), 0);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 0);
  assert.equal(tulisan().length, 0);
});

test("ZONA WAKTU: tgl_status disimpan 00.00 WIB (= 17.00 UTC hari sebelumnya) dihitung sebagai tanggal WIB: 1 Januari 00.00 WIB = masih dibayar; 31 Desember 23.59 WIB = tidak dibayar", opsi, async () => {
  const pg = await siapkan();
  await isiData(pg, [
    [1, "MENINGGAL DUNIA", "2026-12-31T17:00:00Z"],          // 2027-01-01 00:00 WIB
    [2, "MENINGGAL DUNIA", "2026-12-31T16:59:59Z"],          // 2026-12-31 23:59:59 WIB
    [3, "MENINGGAL DUNIA", "2027-01-31T17:00:00Z"],          // 2027-02-01 00:00 WIB
    [4, "MENINGGAL DUNIA", null],
  ]);
  const jan = await S.pratinjauRealisasiBpjs("utama", "JANUARI", [inv(1), inv(2), inv(3), inv(4)]);
  assert.deepEqual(jan.perluDiperiksa.map((x) => [x.urutan, x.dibayar, x.tglStatus]), [[1, true, "2027-01-01"], [2, false, "2026-12-31"], [3, true, "2027-02-01"], [4, false, null]]);
  // Invoice Februari: nik 1 (nonaktif sejak 1 Jan) kini tidak dibayar; nik 3 (nonaktif tepat 1 Feb) masih dibayar
  const feb = await S.pratinjauRealisasiBpjs("utama", "FEBRUARI", [inv(1), inv(2), inv(3), inv(4)]);
  assert.deepEqual(feb.perluDiperiksa.map((x) => [x.urutan, x.dibayar]), [[1, false], [2, false], [3, true], [4, false]]);
  // Disimpan sebagai kolom date apa adanya
  const sv = await S.simpanRealisasiBpjs("utama", "JANUARI", "x.xls", "", [inv(1), inv(2), inv(3), inv(4)]);
  assert.equal(sv.sukses, true, sv.pesan);
  const db = (await pg.query("select nik, dibayar, tgl_status::text as t from realisasi_bpjs_baris order by urutan")).rows;
  assert.deepEqual(db.map((x) => [x.dibayar, x.t]), [[true, "2027-01-01"], [false, "2026-12-31"], [true, "2027-02-01"], [false, null]]);
});

test("simpan: kepala + baris tersimpan sesuai pencocokan; total_dibayar dihitung SERVER dari baris yang dibayar; semua batasan database lolos untuk ketiga hasil", opsi, async () => {
  const pg = await siapkan();
  const daftar = await skenario(pg);
  const s = await S.simpanRealisasiBpjs("utama", "JANUARI", "  DETIL_IURAN_WADAH_99999999_000.xls ", "99999999", daftar);
  assert.equal(s.sukses, true, s.pesan);
  assert.equal(s.ringkasan.jumlahBaris, 8);
  const k = (await pg.query("select * from realisasi_bpjs")).rows[0];
  assert.deepEqual([k.tahun, k.bulan, k.nama_berkas, k.nomor_wadah, k.jumlah_baris, Number(k.total_iuran), Number(k.total_dibayar), k.dibuat_oleh], [2027, "JANUARI", "DETIL_IURAN_WADAH_99999999_000.xls", "99999999", 8, 8 * 16800, 5 * 16800, "admin"]);
  assert.equal(k.dibuat_oleh_akun_id, AKUN);
  const b = (await pg.query("select urutan, nik, hasil, dibayar, nama, nama_bpjs, layanan, kecamatan, umur, status_data, ganda_di_berkas, nama_berbeda, ada_di_2026, data_detail_id from realisasi_bpjs_baris order by urutan")).rows;
  assert.deepEqual(b.map((x) => [x.urutan, x.hasil, x.dibayar]), [
    [1, "DIUSULKAN", true], [2, "DIUSULKAN", true], [3, "TIDAK DIUSULKAN", true], [4, "DIUSULKAN", false], [5, "DIUSULKAN", true],
    [6, "TIDAK ADA DI 2027", false], [7, "TIDAK ADA DI 2027", false], [8, "DIUSULKAN", true]]);
  assert.deepEqual([b[2].nama, b[2].nama_bpjs, b[2].layanan, b[2].kecamatan, b[2].nama_berbeda], ["WARGA 3", "NAMA DI BPJS TIGA", "IMAM MASJID", "MEDAN DENAI", true]);
  assert.deepEqual([b[5].adaDi2026, b[5].ada_di_2026, b[6].ada_di_2026, b[5].nama, b[5].data_detail_id], [undefined, true, false, "", null]);
  assert.deepEqual([b[1].ganda_di_berkas, b[7].ganda_di_berkas, b[0].ganda_di_berkas], [true, true, false]);
  assert.deepEqual([b[3].status_data, b[4].status_data, b[0].status_data], ["MENINGGAL DUNIA", "SUDAH TIDAK AKTIF", "AKTIF"]);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 8);
});

test("BR8: bulan yang sudah ada -> perluKonfirmasi (tidak menimpa); ganti=true menghapus lama + menulis baru dalam SATU transaksi; bulan lain tidak tersentuh", opsi, async () => {
  const pg = await siapkan();
  const daftar = await skenario(pg);
  assert.equal((await S.simpanRealisasiBpjs("utama", "JANUARI", "a.xls", "1", daftar)).sukses, true);
  assert.equal((await S.simpanRealisasiBpjs("utama", "FEBRUARI", "feb.xls", "", [inv(1)])).sukses, true);
  const ulang = await S.simpanRealisasiBpjs("utama", "JANUARI", "b.xls", "2", [inv(1), inv(2)]);
  assert.equal(ulang.sukses, false);
  assert.equal(ulang.perluKonfirmasi, true);
  assert.equal(ulang.sudahAda.jumlahBaris, 8);
  assert.match(ulang.pesan, /sudah ada \(8 baris\)/);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 9);                        // utuh
  for (const g of ["ya", 1, "true", null]) assert.equal((await S.simpanRealisasiBpjs("utama", "JANUARI", "b.xls", "2", [inv(1)], g)).sukses, false, String(g));
  const ganti = await S.simpanRealisasiBpjs("utama", "JANUARI", "b.xls", "2", [inv(1), inv(2)], true);
  assert.equal(ganti.sukses, true, ganti.pesan);
  assert.equal((await pg.query("select count(*)::int n from realisasi_bpjs_baris r join realisasi_bpjs h on h.id = r.realisasi_id where h.bulan = 'JANUARI'")).rows[0].n, 2);
  assert.equal((await pg.query("select count(*)::int n from realisasi_bpjs_baris r join realisasi_bpjs h on h.id = r.realisasi_id where h.bulan = 'FEBRUARI'")).rows[0].n, 1);
  assert.equal(await jumlah(pg, "realisasi_bpjs"), 2);
  assert.equal((await pg.query("select nama_berkas from realisasi_bpjs where bulan = 'JANUARI'")).rows[0].nama_berkas, "b.xls");
  // Ganti yang gagal di tengah (baris rusak lolos periksa tetapi melanggar batasan DB) membatalkan seluruhnya: data lama TETAP
  const sebelum = await jumlah(pg, "realisasi_bpjs_baris");
  await pg.exec("alter table realisasi_bpjs_baris add constraint uji_paksa_gagal check (nik <> '" + nik(2) + "') not valid");
  const gagal = await S.simpanRealisasiBpjs("utama", "JANUARI", "c.xls", "3", [inv(1), inv(2)], true);
  assert.equal(gagal.sukses, false);
  assert.match(gagal.pesan, /Terjadi kesalahan saat memproses data realisasi BPJS TK/);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), sebelum);
  assert.equal((await pg.query("select nama_berkas from realisasi_bpjs where bulan = 'JANUARI'")).rows[0].nama_berkas, "b.xls");
});

test("simpan bersamaan: hanya satu yang menang (batasan unik tahun+bulan); yang kalah mendapat pesan ramah, tidak ada baris yatim", opsi, async () => {
  const pg = await siapkan();
  await skenario(pg);
  const [a, b] = await Promise.all([
    S.simpanRealisasiBpjs("utama", "JANUARI", "a.xls", "", [inv(1)]),
    S.simpanRealisasiBpjs("utama", "JANUARI", "b.xls", "", [inv(2)]),
  ]);
  assert.equal([a, b].filter((x) => x.sukses).length, 1);
  const kalah = [a, b].find((x) => !x.sukses);
  assert.match(kalah.pesan, /sudah ada|baru saja disimpan/);
  assert.equal(await jumlah(pg, "realisasi_bpjs"), 1);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 1);
});

test("keamanan: data penerima kiriman browser tidak dipercaya (hanya NIK + isi invoice); nama di invoice tidak menimpa nama penerima", opsi, async () => {
  const pg = await siapkan();
  await isiData(pg, [[1]]);
  const [x] = [inv(1, "PENYUSUP", { 2: "X", 9: "Meninggal Dunia: palsu" })];
  const s = await S.simpanRealisasiBpjs("utama", "JANUARI", "a.xls", "", [x]);
  assert.equal(s.sukses, true, s.pesan);
  const b = (await pg.query("select nama, nama_bpjs, layanan, hasil from realisasi_bpjs_baris")).rows[0];
  assert.deepEqual([b.nama, b.nama_bpjs, b.layanan, b.hasil], ["WARGA 1", "PENYUSUP", "BILAL JENAZAH", "TIDAK DIUSULKAN"]);
});

test("hanya Admin Utama: semua aksi ditolak untuk peran lain dan tanpa sesi, tanpa menulis dan tanpa membocorkan data", opsi, async () => {
  const pg = await siapkan();
  const daftar = await skenario(pg);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "a.xls", "", daftar);
  for (const tk of ["kec", "verif", "tidak-ada", ""]) {
    for (const r of [
      await S.pratinjauRealisasiBpjs(tk, "JANUARI", daftar),
      await S.simpanRealisasiBpjs(tk, "FEBRUARI", "a.xls", "", daftar),
      await S.daftarRealisasiBpjs(tk),
      await S.ambilRealisasiBpjs(tk, "JANUARI"),
      await S.hapusRealisasiBpjs(tk, "JANUARI"),
      await S.rekapRealisasiBpjs(tk, "JANUARI"),
    ]) {
      assert.equal(r.sukses, false, tk);
      for (const k of ["baris", "daftar", "ringkasan", "kepala", "layanan", "perluDiperiksa"]) assert.equal(r[k], undefined, tk + " " + k);
    }
  }
  assert.equal(await jumlah(pg, "realisasi_bpjs"), 1);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 8);
});

test("masukan rusak ditolak SERVER walau pembaca browser dilewati; bulan tidak sah ditolak; tidak ada yang tertulis", opsi, async () => {
  const pg = await siapkan();
  await skenario(pg);
  const salah = async (daftar, bulan = "JANUARI") => (await S.simpanRealisasiBpjs("utama", bulan, "a.xls", "", daftar)).pesan;
  assert.match(await salah([]), /tidak berisi data invoice/);
  assert.match(await salah("bukan larik"), /tidak berisi data invoice/);
  assert.match(await salah([inv(1, "A", { 0: "123" })]), /ke-1: NIK harus berupa teks tepat 16 digit/);
  assert.match(await salah([inv(1), inv(2, "A", { 8: 99 })]), /ke-2: Total Iuran tidak sama/);
  assert.match(await salah([inv(1)], "JANUARY"), /Bulan realisasi tidak valid/);
  assert.match(await salah([inv(1)], ""), /Bulan realisasi tidak valid/);
  assert.match((await S.pratinjauRealisasiBpjs("utama", "x", [inv(1)])).pesan, /Bulan realisasi tidak valid/);
  assert.equal(await jumlah(pg, "realisasi_bpjs"), 0);
  assert.equal(tulisan().length, 0);
});

test("tanpa daftar Pembayaran BPJS bulan itu: semua yang dikenal = TIDAK DIUSULKAN, daftarPembayaranAda=false, tanpa peringatan kecocokan rendah", opsi, async () => {
  const pg = await siapkan();
  await isiData(pg, [[1], [2]]);
  await buatUsulan(pg, "JANUARI", [[1]], "DJPM");   // daftar DJPM bukan BPJS: tidak dipakai
  const r = await S.pratinjauRealisasiBpjs("utama", "JANUARI", [inv(1), inv(2)]);
  assert.equal(r.daftarPembayaranAda, false);
  assert.deepEqual([r.ringkasan.diusulkan.orang, r.ringkasan.tidakDiusulkan.orang, r.ringkasan.kecocokanRendah], [0, 2, false]);
  assert.equal(r.daftarPembayaranPer, null);
  const bulanLain = await S.pratinjauRealisasiBpjs("utama", "FEBRUARI", [inv(1)]);
  assert.equal(bulanLain.daftarPembayaranAda, false);
});

test("daftar 12 bulan: ringkasan per bulan yang sudah diimport (urut kalender), diusulkan-tidak-ditagih dihitung dari daftar Pembayaran bulan itu", opsi, async () => {
  const pg = await siapkan();
  const daftar = await skenario(pg);
  await buatUsulan(pg, "MARET", [[1], [2], [3]]);
  await S.simpanRealisasiBpjs("utama", "MARET", "m.xls", "", [inv(1)]);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "j.xls", "55", daftar);
  const d = await S.daftarRealisasiBpjs("utama");
  assert.equal(d.sukses, true);
  assert.deepEqual(d.daftar.map((x) => x.bulan), ["JANUARI", "MARET"]);
  const jan = d.daftar[0];
  assert.deepEqual([jan.namaBerkas, jan.nomorWadah, jan.dibuatOleh, jan.jumlahBaris], ["j.xls", "55", "admin", 8]);
  assert.deepEqual([jan.totalInvoice, jan.dibayar, jan.diusulkan, jan.tidakDiusulkan], [{ orang: 8, rupiah: 134400 }, { orang: 5, rupiah: 84000 }, { orang: 5, rupiah: 84000 }, { orang: 1, rupiah: 16800 }]);
  assert.deepEqual(jan.tidakDibayarkan, { orang: 3, rupiah: 50400, tidakAda: 2, tidakAdaAdaDi2026: 1, nonaktif: 1 });
  assert.deepEqual(jan.diusulkanTidakDitagih, { orang: 1, rupiah: 16800 });
  assert.equal(jan.gandaDiBerkas, 2);
  assert.deepEqual(d.daftar[1].diusulkanTidakDitagih, { orang: 2, rupiah: 33600 });
  assert.equal(d.daftar[1].dibayar.orang, 1);
});

test("ambil: baris tersimpan per halaman 5.000, urut; kepala tanpa id internal; bulan belum ada -> pesan", opsi, async () => {
  const pg = await siapkan();
  assert.match((await S.ambilRealisasiBpjs("utama", "JANUARI")).pesan, /belum ada/);
  const daftar = await skenario(pg);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "j.xls", "", daftar);
  const a = await S.ambilRealisasiBpjs("utama", "JANUARI");
  assert.equal(a.sukses, true);
  assert.equal(a.kepala.id, undefined);
  assert.deepEqual([a.kepala.namaBerkas, a.kepala.jumlahBaris, a.kepala.totalIuran, a.kepala.totalDibayar], ["j.xls", 8, 134400, 84000]);
  assert.deepEqual(a.baris.map((x) => x.urutan), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([a.baris[3].dibayar, a.baris[3].tglStatus, a.baris[3].statusData], [false, "2026-12-11", "MENINGGAL DUNIA"]);
  assert.deepEqual([a.baris[0].tglStatus, a.baris[5].adaDi2026], [null, true]);
  assert.deepEqual([a.halaman, a.totalHalaman, a.barisPerHalaman], [1, 1, 5000]);
  // paging: 11.000 baris tambahan langsung ke tabel
  const id = (await pg.query("select id from realisasi_bpjs")).rows[0].id;
  await pg.exec(`insert into realisasi_bpjs_baris (realisasi_id, urutan, nik, iuran_jkk, iuran_jkm, total_iuran, hasil, dibayar)
    select ${id}, 100 + g, '9990' || lpad(g::text, 12, '0'), 10000, 6800, 16800, 'TIDAK ADA DI 2027', false from generate_series(1, 11000) g`);
  await pg.exec(`update realisasi_bpjs set jumlah_baris = 11008 where id = ${id}`);
  const p1 = await S.ambilRealisasiBpjs("utama", "JANUARI", 1), p2 = await S.ambilRealisasiBpjs("utama", "JANUARI", 2), p3 = await S.ambilRealisasiBpjs("utama", "JANUARI", 3), p4 = await S.ambilRealisasiBpjs("utama", "JANUARI", 4);
  assert.deepEqual([p1.baris.length, p2.baris.length, p3.baris.length, p4.baris.length, p1.totalHalaman], [5000, 5000, 1008, 0, 3]);
  assert.ok(p1.baris.at(-1).urutan < p2.baris[0].urutan && p2.baris.at(-1).urutan < p3.baris[0].urutan);
  assert.equal((await S.ambilRealisasiBpjs("utama", "JANUARI", "x")).halaman, 1);
  assert.equal((await S.ambilRealisasiBpjs("utama", "JANUARI", 0)).halaman, 1);
});

test("hapus: menghapus kepala + semua baris (cascade) bulan itu saja; bulan yang tidak ada -> pesan; tercatat di log tanpa NIK", opsi, async () => {
  const pg = await siapkan();
  const daftar = await skenario(pg);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "j.xls", "", daftar);
  await S.simpanRealisasiBpjs("utama", "MARET", "m.xls", "", [inv(1)]);
  const catatan = [];
  const asli = console.log;
  console.log = (...a) => catatan.push(a.join(" "));
  let h;
  try { h = await S.hapusRealisasiBpjs("utama", "januari"); } finally { console.log = asli; }
  assert.equal(h.sukses, true, h.pesan);
  assert.equal(await jumlah(pg, "realisasi_bpjs"), 1);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 1);
  assert.ok(catatan.some((x) => /realisasiBpjs\.hapus: JANUARI 2027 oleh admin/.test(x)));
  assert.ok(catatan.every((x) => !/9990/.test(x)));
  assert.match((await S.hapusRealisasiBpjs("utama", "JANUARI")).pesan, /tidak ditemukan/);
  assert.match((await S.hapusRealisasiBpjs("utama", "x")).pesan, /Bulan realisasi tidak valid/);
});

test("rekap: per layanan dari invoice TERSIMPAN vs daftar Pembayaran terbaru; tidak dibayarkan tidak ikut dibayar; rinci per layanan atau '*'; sebelum diimport -> pesan", opsi, async () => {
  const pg = await siapkan();
  assert.match((await S.rekapRealisasiBpjs("utama", "JANUARI")).pesan, /belum ada/);
  const daftar = await skenario(pg);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "j.xls", "", daftar);
  const r = await S.rekapRealisasiBpjs("utama", "JANUARI");
  assert.equal(r.sukses, true, r.pesan);
  assert.equal(r.daftarPembayaranAda, true);
  assert.deepEqual(r.ringkas.totalInvoice, { orang: 8, rupiah: 134400 });
  assert.deepEqual(r.ringkas.dibayar, { orang: 5, rupiah: 84000 });
  assert.deepEqual(r.ringkas.tidakDibayarkan, { orang: 3, rupiah: 50400 });
  assert.deepEqual(r.ringkas.potongan, { orang: 5, rupiah: 5 * 16800 });          // usulan: 1,2,4,5,8
  assert.equal(r.ringkas.selisih, 84000 - 5 * 16800);
  assert.ok(r.layanan.every((x) => x.daftarDiusulkanTidakDitagih === undefined));
  const bilal = r.layanan.find((x) => x.layanan === "BILAL JENAZAH");
  assert.deepEqual([bilal.usulan.orang, bilal.dibayar.orang, bilal.diusulkanTidakDitagih], [5, 4, 1]);   // dibayar 1,2,5,2(ganda)
  const imam = r.layanan.find((x) => x.layanan === "IMAM MASJID");
  assert.deepEqual([imam.usulan.orang, imam.dibayar.orang, imam.ditagihTidakDiusulkan], [0, 1, 1]);
  const rinci = await S.rekapRealisasiBpjs("utama", "JANUARI", "*");
  const rb = rinci.layanan.find((x) => x.layanan === "BILAL JENAZAH");
  assert.deepEqual(rb.daftarDiusulkanTidakDitagih.map((x) => [x.nik, x.statusSekarang]), [[nik(8), "AKTIF"]]);
  // status SEKARANG ikut: penerima 8 kemudian dilaporkan meninggal
  await pg.exec("update data_detail set status = 'MENINGGAL DUNIA' where id = 108");
  const lagi = await S.rekapRealisasiBpjs("utama", "JANUARI", "bilal jenazah");
  assert.equal(lagi.layanan.find((x) => x.layanan === "BILAL JENAZAH").daftarDiusulkanTidakDitagih[0].statusSekarang, "MENINGGAL DUNIA");
  assert.ok(lagi.layanan.find((x) => x.layanan === "IMAM MASJID").daftarDiusulkanTidakDitagih === undefined);
});

test("realisasi bulan lalu TIDAK berubah bila data penerima diedit sesudahnya (salinan beku); tahun lain tidak ikut", opsi, async () => {
  const pg = await siapkan();
  await skenario(pg);
  await isiData(pg, [[9, "AKTIF", null, { id: 900 }]], 2028);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "j.xls", "", [inv(1), inv(9)]);
  await pg.exec("update data_detail set kecamatan = 'PINDAH', status = 'MENINGGAL DUNIA' where id = 101");
  const a = await S.ambilRealisasiBpjs("utama", "JANUARI");
  assert.deepEqual([a.baris[0].kecamatan, a.baris[0].statusData, a.baris[0].dibayar], ["MEDAN SELAYANG", "AKTIF", true]);
  assert.equal(a.baris[1].hasil, "TIDAK ADA DI 2027");   // NIK 9 hanya ada di data tahun 2028
});

test("TOLOK UKUR: satu bulan penuh (11.400 baris invoice, 11.400 usulan, 13.000 data 2027, 12.000 data 2026) -> pratinjau + simpan + daftar + rekap selesai wajar", opsi, async () => {
  const pg = await siapkan();
  await pg.exec(`
    insert into data_detail select g, 2027, 'WARGA ' || g, '9990' || lpad(g::text, 12, '0'), 'BILAL JENAZAH', 'KEC ' || (g % 21), 'KEL ' || (g % 151), 40, 'AKTIF', now() from generate_series(1, 13000) g;
    insert into data_detail select 100000 + g, 2026, 'WARGA ' || g, '9990' || lpad((13000 + g)::text, 12, '0'), 'BILAL JENAZAH', 'KEC', 'KEL', 40, 'AKTIF', now() from generate_series(1, 12000) g;
    insert into pembayaran_batch (tahun, bulan, jenis) values (2027, 'JANUARI', 'BPJS');
    insert into pembayaran_baris (batch_id, tahun, data_detail_id, nama, nik, layanan, layanan_kode, kecamatan, kelurahan, umur, jumlah_kotor, jkm, jkk, jumlah_potongan, jumlah_diterima)
      select (select id from pembayaran_batch), 2027, g, 'WARGA ' || g, '9990' || lpad(g::text, 12, '0'), 'BILAL JENAZAH', 'X', 'KEC', 'KEL', 40, 416800, 6800, 10000, 16800, 400000 from generate_series(1, 11400) g;
  `);
  // invoice: 10.900 diusulkan (1..10900), 300 tidak diusulkan (11401..11700), 200 tidak ada di 2027 (13001..13200 -> ada di 2026)
  const daftar = [];
  for (let g = 1; g <= 10900; g++) daftar.push(["9990" + String(g).padStart(12, "0"), "WARGA " + g, "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, ""]);
  for (let g = 11401; g <= 11700; g++) daftar.push(["9990" + String(g).padStart(12, "0"), "WARGA " + g, "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, ""]);
  for (let g = 13001; g <= 13200; g++) daftar.push(["9990" + String(g).padStart(12, "0"), "WARGA " + g, "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, ""]);
  const waktu = {};
  const ukur = async (nama, f) => { const m = performance.now(); const r = await f(); waktu[nama] = Math.round(performance.now() - m); return r; };
  const p = await ukur("pratinjau", () => S.pratinjauRealisasiBpjs("utama", "JANUARI", daftar));
  assert.equal(p.sukses, true, p.pesan);
  assert.deepEqual([p.ringkasan.diusulkan.orang, p.ringkasan.tidakDiusulkan.orang, p.ringkasan.tidakAda.orang], [10900, 300, 200]);
  assert.equal(p.ringkasan.tidakDibayarkan.tidakAda.adaDi2026, 200);
  assert.equal(p.ringkasan.diusulkanTidakDitagih.orang, 500);                  // usulan 10901..11400
  assert.equal(p.jumlahPerluDiperiksa, 500);                                    // 300 tidak diusulkan + 200 tidak ada
  const s = await ukur("simpan", () => S.simpanRealisasiBpjs("utama", "JANUARI", "besar.xls", "1", daftar));
  assert.equal(s.sukses, true, s.pesan);
  assert.equal(await jumlah(pg, "realisasi_bpjs_baris"), 11400);
  const d = await ukur("daftar", () => S.daftarRealisasiBpjs("utama"));
  assert.equal(d.daftar[0].dibayar.orang, 11200);
  const rk = await ukur("rekap", () => S.rekapRealisasiBpjs("utama", "JANUARI", "*"));
  assert.equal(rk.ringkas.dibayar.orang, 11200);
  const am = await ukur("ambil(3 halaman)", async () => { for (const h of [1, 2, 3]) await S.ambilRealisasiBpjs("utama", "JANUARI", h); });
  const tdb = (await pg.query("select pg_total_relation_size('realisasi_bpjs_baris')::bigint n")).rows[0].n;
  console.log("# tolok ukur PGlite (ms):", JSON.stringify(waktu), "ukuran tabel baris:", Math.round(Number(tdb) / 1024 / 1024 * 10) / 10, "MB");
  assert.ok(Number(tdb) < 6 * 1024 * 1024);
  for (const [k, v] of Object.entries(waktu)) assert.ok(v < 20000, `${k} ${v} ms terlalu lama`);
});

test("nomor wadah dibersihkan server (hanya angka, koma, spasi; maks. 100) dan nama berkas dirapikan (maks. 500) sebelum disimpan", opsi, async () => {
  const pg = await siapkan();
  await isiData(pg, [[1]]);
  const s = await S.simpanRealisasiBpjs("utama", "JANUARI", "  a\n  b.xls  " + "x".repeat(600), "12<script>alert(1)</script>, 34" + "5".repeat(200), [inv(1)]);
  assert.equal(s.sukses, true, s.pesan);
  const k = (await pg.query("select nama_berkas, nomor_wadah from realisasi_bpjs")).rows[0];
  assert.match(k.nomor_wadah, /^121, 345+$/);   // huruf dan tanda < > ( ) dibuang; angka "1" dari alert(1) tinggal
  assert.equal(k.nomor_wadah.length, 100);
  assert.doesNotMatch(k.nomor_wadah, /[a-z<>()]/);
  assert.equal(k.nama_berkas.length, 500);
  assert.match(k.nama_berkas, /^a b\.xls x+$/);
});

test("NIK dikoreksi sesudah daftar dibuat: server mengambil data lewat data_detail_id usulan (bukan 'TIDAK ADA'); tanda 2026 tidak dipasang; respons tanpa id internal", opsi, async () => {
  const pg = await siapkan();
  await isiData(pg, [[1, "AKTIF", null, { id: 101 }]]);
  await buatUsulan(pg, "JANUARI", [[1]]);
  await pg.exec(`update data_detail set nik = '${nik(91)}' where id = 101`);   // NIK dikoreksi di data
  await isiData(pg, [[1, "AKTIF", null, { id: 700 }]], 2026);                 // NIK lama juga ada di 2026
  const r = await S.pratinjauRealisasiBpjs("utama", "JANUARI", [inv(1)]);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual([r.ringkasan.diusulkan.orang, r.ringkasan.dibayar.orang, r.ringkasan.tidakAda.orang], [1, 1, 0]);
  assert.match(r.perluDiperiksa[0].keterangan, /NIK di data 2027 sudah berbeda/);
  assert.equal(r.perluDiperiksa[0].adaDi2026, false);
  await S.simpanRealisasiBpjs("utama", "JANUARI", "a.xls", "", [inv(1)]);
  const b = (await pg.query("select nik, data_detail_id, hasil, dibayar from realisasi_bpjs_baris")).rows[0];
  assert.deepEqual([b.nik, Number(b.data_detail_id), b.hasil, b.dibayar], [nik(1), 101, "DIUSULKAN", true]);
  const lagi = await S.pratinjauRealisasiBpjs("utama", "JANUARI", [inv(1)]);
  assert.equal(lagi.sudahAda.id, undefined);
  assert.equal(lagi.sudahAda.jumlahBaris, 1);
  const konfirmasi = await S.simpanRealisasiBpjs("utama", "JANUARI", "a.xls", "", [inv(1)]);
  assert.equal(konfirmasi.perluKonfirmasi, true);
  assert.equal(konfirmasi.sudahAda.id, undefined);
});

test("ZONA WAKTU juga pada jalur cadangan data_detail_id: nonaktif 1 Januari 00.00 WIB = dibayar (tanggal 2027-01-01), 31 Desember 23.59 WIB = tidak", opsi, async () => {
  const pg = await siapkan();
  await isiData(pg, [[1, "MENINGGAL DUNIA", "2026-12-31T17:00:00Z", { id: 101 }], [2, "MENINGGAL DUNIA", "2026-12-31T16:59:59Z", { id: 102 }]]);
  await buatUsulan(pg, "JANUARI", [[1], [2]]);
  await pg.exec(`update data_detail set nik = '9990000000009' || right(nik, 3) where id in (101, 102)`);   // kedua NIK dikoreksi di data
  const r = await S.pratinjauRealisasiBpjs("utama", "JANUARI", [inv(1), inv(2)]);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual(r.perluDiperiksa.map((x) => [x.hasil, x.dibayar, x.tglStatus, x.dataDetailId]), [["DIUSULKAN", true, "2027-01-01", 101], ["DIUSULKAN", false, "2026-12-31", 102]]);
});
