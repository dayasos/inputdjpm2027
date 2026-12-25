// Migrasi Realisasi BPJS TK di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-realisasi-bpjs.md (Tahap B1, bagian 6.1).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Data di sini REKAAN (WARGA SATU..., NIK berpola 9990...); jangan pernah memasukkan data peserta/penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/realisasi-bpjs-migrasi-pg.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PGlite = await (async () => {
  try {
    const sumber = process.env.PGLITE_DIR ? pathToFileURL(path.join(path.resolve(process.env.PGLITE_DIR), "dist", "index.js")).href : "@electric-sql/pglite";
    return (await import(sumber)).PGlite || null;
  } catch { return null; }
})();
const NAMA_MIGRASI = "20261225100000_realisasi_bpjs.sql";
const baca = (nama) => fs.readFileSync(new URL("../../supabase/migrations/" + nama, import.meta.url), "utf8");
const SQL = baca(NAMA_MIGRASI);
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };

/** Keadaan produksi SEBELUM migrasi ini: hanya tabel akun (prasyarat) + peran anon/authenticated seperti Supabase. */
async function dasar() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table public.akun (id uuid primary key default gen_random_uuid(), username text not null);
  `);
  return db;
}
async function siapkan() {
  const db = await dasar();
  await db.exec(SQL);
  return db;
}

const nikKe = (n) => "99900000000" + String(n).padStart(5, "0");   // 16 digit, rekaan
const sisip = (db, tabel, d) => {
  const k = Object.keys(d);
  return db.query(`insert into ${tabel} (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};
const kepala = (db, isi = {}) => sisip(db, "realisasi_bpjs", { bulan: "JANUARI", jumlah_baris: 3, total_iuran: 50400, total_dibayar: 33600, ...isi });
/** Baris DIUSULKAN lengkap dan dibayar secara bawaan; ubah sebagian lewat `isi`. */
const baris = (db, realisasiId, isi = {}) => sisip(db, "realisasi_bpjs_baris", {
  realisasi_id: realisasiId, urutan: 1, nik: nikKe(1), nama_bpjs: "WARGA SATU", kode_pekerjaan: "P031", paket: "JKM, JKK", bulan_program: 1,
  iuran_jht: 0, iuran_jkk: 10000, iuran_jkm: 6800, total_iuran: 16800, hasil: "DIUSULKAN", dibayar: true,
  data_detail_id: 101, nama: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", umur: 40, status_data: "AKTIF", ...isi,
});
/** Baris TIDAK ADA DI 2027: tanpa data penerima sama sekali, tidak dibayar. */
const barisHilang = (db, realisasiId, isi = {}) => sisip(db, "realisasi_bpjs_baris", {
  realisasi_id: realisasiId, urutan: 9, nik: nikKe(9), nama_bpjs: "WARGA SEMBILAN", iuran_jkk: 10000, iuran_jkm: 6800, total_iuran: 16800,
  hasil: "TIDAK ADA DI 2027", dibayar: false, ...isi,
});
const kolom = async (db, tabel) => (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [tabel])).rows.map((r) => r.column_name).sort();
const jumlah = async (db, tabel) => (await db.query(`select count(*)::int n from ${tabel}`)).rows[0].n;
const tolak = (janji, pola, ket) => assert.rejects(janji, pola, ket);

test("struktur tabel: kolom persis rencana dan nilai bawaan (tahun 2027, teks kosong, bulan program 1, tanda false)", opsi, async () => {
  const db = await siapkan();
  assert.deepEqual(await kolom(db, "realisasi_bpjs"),
    ["bulan", "dibuat_at", "dibuat_oleh", "dibuat_oleh_akun_id", "id", "jumlah_baris", "nama_berkas", "nomor_wadah", "tahun", "total_dibayar", "total_iuran"].sort());
  assert.deepEqual(await kolom(db, "realisasi_bpjs_baris"),
    ["ada_di_2026", "bulan_program", "catatan_bpjs", "data_detail_id", "dibayar", "ganda_di_berkas", "hasil", "id", "iuran_jht", "iuran_jkk", "iuran_jkm",
      "kecamatan", "kelurahan", "kode_pekerjaan", "layanan", "nama", "nama_berbeda", "nama_bpjs", "nik", "paket", "realisasi_id", "status_data",
      "tgl_status", "total_iuran", "umur", "urutan"].sort());
  const k = (await kepala(db)).rows[0];
  assert.deepEqual([k.tahun, k.nama_berkas, k.nomor_wadah, k.dibuat_oleh, k.dibuat_oleh_akun_id], [2027, "", "", "", null]);
  assert.ok(k.dibuat_at);
  const b = (await barisHilang(db, k.id)).rows[0];
  assert.deepEqual([b.nama_bpjs !== "", b.kode_pekerjaan, b.paket, b.catatan_bpjs, b.bulan_program, b.iuran_jht], [true, "", "", "", 1, 0]);
  assert.deepEqual([b.nama, b.layanan, b.kecamatan, b.kelurahan, b.status_data], ["", "", "", "", ""]);
  assert.deepEqual([b.data_detail_id, b.umur, b.tgl_status], [null, null, null]);
  assert.deepEqual([b.ganda_di_berkas, b.nama_berbeda, b.ada_di_2026, b.dibayar], [false, false, false, false]);
});

test("KEPALA: satu realisasi per (tahun, bulan); bulan/tahun lain boleh; bulan hanya 12 nama resmi", opsi, async () => {
  const db = await siapkan();
  await kepala(db);
  await tolak(kepala(db), /realisasi_bpjs_tahun_bulan_key|duplicate|unique/i);
  await tolak(kepala(db, { nama_berkas: "lain.xls", total_iuran: 1, total_dibayar: 1 }), /duplicate|unique/i, "berkas lain di bulan yang sama tetap ditolak");
  await kepala(db, { bulan: "FEBRUARI" });
  await kepala(db, { tahun: 2028 });
  assert.equal(await jumlah(db, "realisasi_bpjs"), 3);
  for (const b of ["Januari", "JAN", "", "JANUARY", " JANUARI"]) await tolak(kepala(db, { bulan: b, tahun: 2030 }), /check/i, JSON.stringify(b));
  await tolak(kepala(db, { bulan: null, tahun: 2031 }), /null value|not-null/i);
});

test("KEPALA: ke-12 bulan resmi diterima (satu per bulan)", opsi, async () => {
  const db = await siapkan();
  const bulan = ["JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI", "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"];
  for (const b of bulan) await kepala(db, { bulan: b });
  assert.equal(await jumlah(db, "realisasi_bpjs"), 12);
});

test("KEPALA: jumlah baris dan total invoice harus > 0 dan wajib; total dibayar 0..total invoice (boleh 0 bila tak ada yang dibayar)", opsi, async () => {
  const db = await siapkan();
  for (const n of [0, -1]) await tolak(kepala(db, { jumlah_baris: n }), /check/i, "jumlah_baris " + n);
  for (const n of [0, -1]) await tolak(kepala(db, { total_iuran: n, total_dibayar: 0 }), /check/i, "total_iuran " + n);
  await tolak(kepala(db, { jumlah_baris: null }), /null value|not-null/i);
  await tolak(kepala(db, { total_iuran: null }), /null value|not-null/i);
  await tolak(kepala(db, { total_dibayar: null }), /null value|not-null/i);
  await tolak(kepala(db, { total_dibayar: -1 }), /realisasi_bpjs_total_dibayar_wajar/);
  await tolak(kepala(db, { total_iuran: 50400, total_dibayar: 50401 }), /realisasi_bpjs_total_dibayar_wajar/);
  assert.equal(await jumlah(db, "realisasi_bpjs"), 0);
  await kepala(db, { bulan: "MARET", total_dibayar: 0 });                              // semua tidak dibayarkan: sah
  await kepala(db, { bulan: "APRIL", total_iuran: 50400, total_dibayar: 50400 });      // semua dibayar: sah
  assert.equal(await jumlah(db, "realisasi_bpjs"), 2);
  // Mengubah sesudah tersimpan juga dijaga.
  const id = (await db.query("select id from realisasi_bpjs where bulan = 'APRIL'")).rows[0].id;
  await tolak(db.query("update realisasi_bpjs set total_dibayar = 99999999 where id = $1", [id]), /realisasi_bpjs_total_dibayar_wajar/);
  await tolak(db.query("update realisasi_bpjs set total_iuran = 100 where id = $1", [id]), /realisasi_bpjs_total_dibayar_wajar/);
});

test("BARIS: NIK harus tepat 16 digit angka (spasi, huruf, baris baru, kurang/lebih ditolak)", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  let u = 1;
  for (const hasil of ["DIUSULKAN", "TIDAK ADA DI 2027"]) {
    const buat = hasil === "DIUSULKAN" ? baris : barisHilang;
    for (const nik of ["", "999000000000001", "99900000000000011", "99900000000000AB", "9990000000000001\n", " 9990000000000001", "9990000000000001 ", "9990-0000-0000-001"]) {
      await tolak(buat(db, k.id, { urutan: u++, nik }), /check/i, hasil + " nik " + JSON.stringify(nik));
    }
    await tolak(buat(db, k.id, { urutan: u++, nik: null }), /null value|not-null/i);
  }
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 0);
  await baris(db, k.id, { urutan: u++ });
  await barisHilang(db, k.id, { urutan: u++ });
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 2);
});

test("BARIS: Total Iuran HARUS = JHT + JKK + JKM (BR9); iuran tidak negatif; total > 0; bulan program > 0; urutan > 0; hasil hanya 3 nilai resmi", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  let u = 1;
  const sah = [[0, 10000, 6800, 16800], [0, 0, 16800, 16800], [10000, 10000, 6800, 26800], [5000, 0, 0, 5000]];
  for (const [jht, jkk, jkm, total] of sah) await baris(db, k.id, { urutan: u++, iuran_jht: jht, iuran_jkk: jkk, iuran_jkm: jkm, total_iuran: total });
  const salah = [[0, 10000, 6800, 16801], [0, 10000, 6800, 16799], [0, 10000, 6800, 10000], [0, 10000, 6800, 33600], [100, 10000, 6800, 16800]];
  for (const [jht, jkk, jkm, total] of salah) {
    await tolak(baris(db, k.id, { urutan: u++, iuran_jht: jht, iuran_jkk: jkk, iuran_jkm: jkm, total_iuran: total }), /realisasi_bpjs_baris_total_sama/, [jht, jkk, jkm, total].join("+"));
  }
  // Iuran negatif DENGAN total yang tetap cocok (supaya batasan total_sama tidak menolak lebih dulu dan batasan "tidak negatif" teruji sendiri).
  const negatif = [["iuran_jht", { iuran_jht: -1, iuran_jkk: 10001, iuran_jkm: 6800 }], ["iuran_jkk", { iuran_jkk: -1, iuran_jkm: 16801 }], ["iuran_jkm", { iuran_jkm: -1, iuran_jkk: 16801 }]];
  for (const [kol, isi] of negatif) {
    const jml = (isi.iuran_jht ?? 0) + (isi.iuran_jkk ?? 10000) + (isi.iuran_jkm ?? 6800);
    assert.equal(jml, 16800, "data uji negatif harus berjumlah 16.800: " + kol);
    await tolak(baris(db, k.id, { urutan: u++, ...isi }), /iuran_\w+_check|check constraint/i, kol + " negatif");
  }
  for (const [kol, nilai] of [["bulan_program", 0], ["bulan_program", -1], ["urutan", 0], ["urutan", -1]]) {
    await tolak(baris(db, k.id, { urutan: u++, [kol]: nilai, ...(kol === "urutan" ? { urutan: nilai } : {}) }), /check/i, kol + " " + nilai);
  }
  await tolak(baris(db, k.id, { urutan: u++, iuran_jht: 0, iuran_jkk: 0, iuran_jkm: 0, total_iuran: 0 }), /check/i, "total 0");
  for (const kol of ["iuran_jkk", "iuran_jkm", "total_iuran", "urutan"]) await tolak(baris(db, k.id, { urutan: u++, [kol]: null }), /null value|not-null/i, kol);
  for (const h of ["diusulkan", "DIUSULKAN ", "TIDAK DIKENALI", "COCOK", "", "SALAH"]) await tolak(baris(db, k.id, { urutan: u++, hasil: h }), /check/i, JSON.stringify(h));
  await tolak(baris(db, k.id, { urutan: u++, hasil: null }), /null value|not-null/i);
  await tolak(baris(db, k.id, { urutan: u++, dibayar: null }), /null value|not-null/i);
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), sah.length);
  // Mengubah satu angka sesudah tersimpan juga ditolak (tidak bisa "menyamakan" diam-diam).
  await tolak(db.query("update realisasi_bpjs_baris set iuran_jkm = 1 where urutan = 1"), /realisasi_bpjs_baris_total_sama/);
});

test("BARIS TIDAK ADA DI 2027: tidak boleh membawa data penerima sedikit pun, tidak boleh dibayar; tanda ganda/ada di 2026 boleh", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  await barisHilang(db, k.id, { urutan: 5, ganda_di_berkas: true, ada_di_2026: true, catatan_bpjs: "Usia: 65 tahun 2 bulan 10 hari" });   // sah
  const isi = { data_detail_id: 1, nama: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", umur: 40, status_data: "AKTIF",
    tgl_status: "2027-01-05", nama_berbeda: true };
  let n = 10;
  for (const [nama, nilai] of Object.entries(isi)) {
    await tolak(barisHilang(db, k.id, { urutan: n++, [nama]: nilai }), /realisasi_bpjs_baris_tak_ada_kosong/, nama);
  }
  await tolak(barisHilang(db, k.id, { urutan: n++, ...isi }), /realisasi_bpjs_baris_tak_ada_kosong/);
  await tolak(barisHilang(db, k.id, { urutan: n++, dibayar: true }), /realisasi_bpjs_baris_tak_ada_tidak_dibayar/);
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 1);
});

test("BARIS DIUSULKAN / TIDAK DIUSULKAN: wajib memuat penerima lengkap (data_detail_id, nama, layanan, status data); wilayah dan umur boleh kosong", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  let u = 1;
  for (const hasil of ["DIUSULKAN", "TIDAK DIUSULKAN"]) {
    for (const [nama, nilai] of [["data_detail_id", null], ["nama", ""], ["layanan", ""], ["status_data", ""]]) {
      await tolak(baris(db, k.id, { urutan: u++, hasil, [nama]: nilai }), /realisasi_bpjs_baris_dikenali_lengkap/, hasil + " tanpa " + nama);
    }
    await baris(db, k.id, { urutan: u++, hasil, kecamatan: "", kelurahan: "", umur: null, nama_berbeda: true, ganda_di_berkas: true });   // sah
  }
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 2);
});

test("DIBAYAR (P3, P6, P6a): peserta dikenali berstatus bukan AKTIF boleh tersimpan sebagai tidak dibayar (dengan tanggal status) atau dibayar (berubah di bulan itu)", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  // P6: nonaktif sejak sebelum bulan invoice -> TIDAK dibayar, keterangan status + tanggal
  const a = (await baris(db, k.id, { urutan: 1, hasil: "DIUSULKAN", dibayar: false, status_data: "MENINGGAL DUNIA", tgl_status: "2026-12-20" })).rows[0];
  assert.equal(a.dibayar, false);
  assert.equal(new Date(a.tgl_status).toISOString().slice(0, 10), "2026-12-20");
  // P6a(b): berubah status DALAM bulan invoice -> tetap dibayar, status dan tanggal tetap tersimpan sebagai keterangan
  const b = (await baris(db, k.id, { urutan: 2, hasil: "TIDAK DIUSULKAN", dibayar: true, status_data: "MENINGGAL DUNIA", tgl_status: "2027-01-20" })).rows[0];
  assert.equal(b.dibayar, true);
  // nonaktif tanpa tanggal -> tidak dibayar (aturan server), database hanya menyimpan
  await baris(db, k.id, { urutan: 3, dibayar: false, status_data: "SUDAH TIDAK AKTIF", tgl_status: null });
  // aktif -> dibayar
  await baris(db, k.id, { urutan: 4 });
  assert.equal((await db.query("select count(*)::int n from realisasi_bpjs_baris where dibayar")).rows[0].n, 2);
});

test("TANDA 'ada di data 2026' hanya untuk baris TIDAK ADA DI 2027", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  for (const [i, hasil] of ["DIUSULKAN", "TIDAK DIUSULKAN"].entries()) {
    await tolak(baris(db, k.id, { urutan: i + 1, hasil, ada_di_2026: true }), /realisasi_bpjs_baris_2026/, hasil);
  }
  await barisHilang(db, k.id, { urutan: 3, ada_di_2026: true });
  await barisHilang(db, k.id, { urutan: 4, ada_di_2026: false, nik: nikKe(8) });
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 2);
});

test("USIA >= 65 TIDAK dipersoalkan (BR2): umur berapa pun (termasuk kosong) tersimpan; NIK yang sama boleh muncul lagi (ditandai ganda, bukan ditolak)", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  for (const [i, umur] of [64, 65, 66, 99, null].entries()) await baris(db, k.id, { urutan: i + 1, umur, nik: nikKe(100 + i), catatan_bpjs: "Usia: 65 tahun 2 bulan 10 hari" });
  await baris(db, k.id, { urutan: 6, nik: nikKe(100), ganda_di_berkas: true });   // NIK sama di urutan lain: sah (BR10)
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 6);
});

test("BARIS: urutan unik per realisasi (realisasi lain boleh sama)", opsi, async () => {
  const db = await siapkan();
  const a = (await kepala(db)).rows[0];
  const b = (await kepala(db, { bulan: "FEBRUARI" })).rows[0];
  await baris(db, a.id, { urutan: 1 });
  await tolak(baris(db, a.id, { urutan: 1, nik: nikKe(2) }), /realisasi_bpjs_baris_realisasi_id_urutan_key|duplicate|unique/i);
  await baris(db, b.id, { urutan: 1 });
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 2);
});

test("GANTI (BR8): hapus kepala menghapus barisnya (cascade); baris tidak bisa menunjuk realisasi yang tidak ada; realisasi lain tidak tersentuh", opsi, async () => {
  const db = await siapkan();
  const a = (await kepala(db)).rows[0];
  const b = (await kepala(db, { bulan: "FEBRUARI" })).rows[0];
  await baris(db, a.id); await barisHilang(db, a.id);
  await baris(db, b.id);
  await tolak(baris(db, 999999), /foreign key/i);
  await db.query("delete from realisasi_bpjs where id = $1", [a.id]);
  assert.equal(await jumlah(db, "realisasi_bpjs"), 1);
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 1);
  assert.equal((await db.query("select realisasi_id from realisasi_bpjs_baris")).rows[0].realisasi_id, b.id);
});

test("GANTI dalam SATU transaksi: bila penulisan baris baru gagal di tengah, realisasi lama tetap utuh", opsi, async () => {
  const db = await siapkan();
  const lama = (await kepala(db, { nama_berkas: "lama.xls" })).rows[0];
  await baris(db, lama.id, { urutan: 1 }); await baris(db, lama.id, { urutan: 2, nik: nikKe(2) });
  await tolak(db.transaction(async (tx) => {
    await tx.query("delete from realisasi_bpjs where tahun = 2027 and bulan = 'JANUARI'");
    const baru = await tx.query("insert into realisasi_bpjs (bulan, jumlah_baris, total_iuran, total_dibayar, nama_berkas) values ('JANUARI', 1, 16800, 16800, 'baru.xls') returning id");
    await tx.query("insert into realisasi_bpjs_baris (realisasi_id, urutan, nik, iuran_jkk, iuran_jkm, total_iuran, hasil, dibayar) values ($1, 1, 'salah', 10000, 6800, 16800, 'TIDAK ADA DI 2027', false)", [baru.rows[0].id]);
  }), /check/i);
  assert.equal(await jumlah(db, "realisasi_bpjs"), 1);
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 2);
  assert.equal((await db.query("select nama_berkas from realisasi_bpjs")).rows[0].nama_berkas, "lama.xls");
});

test("akun dihapus: realisasi tetap ada, penautan akun jadi kosong, nama pengunggah (teks) tetap", opsi, async () => {
  const db = await siapkan();
  const akun = (await db.query("insert into akun (username) values ('admin_uji') returning id")).rows[0];
  const k = (await kepala(db, { dibuat_oleh_akun_id: akun.id, dibuat_oleh: "admin_uji" })).rows[0];
  assert.equal(k.dibuat_oleh_akun_id, akun.id);
  await db.query("delete from akun where id = $1", [akun.id]);
  const g = (await db.query("select * from realisasi_bpjs where id = $1", [k.id])).rows[0];
  assert.equal(g.dibuat_oleh_akun_id, null);
  assert.equal(g.dibuat_oleh, "admin_uji");
});

test("foreign key persis rencana: kepala->akun SET NULL, baris->kepala CASCADE; TIDAK ADA tautan ke data_detail (salinan beku)", opsi, async () => {
  const db = await siapkan();
  const fk = await db.query(`
    select conrelid::regclass::text as dari, confrelid::regclass::text as ke, confdeltype::text as aksi from pg_constraint
    where contype = 'f' and conrelid in ('public.realisasi_bpjs'::regclass, 'public.realisasi_bpjs_baris'::regclass)`);
  assert.deepEqual(fk.rows.map((r) => `${r.dari}->${r.ke}:${r.aksi}`).sort(), ["realisasi_bpjs->akun:n", "realisasi_bpjs_baris->realisasi_bpjs:c"].sort());
});

test("indeks: hanya kunci unik kepala dan kunci unik (realisasi_id, urutan); pencarian per realisasi memakai indeks", opsi, async () => {
  const db = await siapkan();
  const idx = (await db.query("select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename in ('realisasi_bpjs', 'realisasi_bpjs_baris') order by 1")).rows;
  assert.deepEqual(idx.map((r) => r.indexname), ["realisasi_bpjs_baris_pkey", "realisasi_bpjs_baris_realisasi_id_urutan_key", "realisasi_bpjs_pkey", "realisasi_bpjs_tahun_bulan_key"]);
  assert.match(idx.find((r) => r.indexname === "realisasi_bpjs_tahun_bulan_key").indexdef, /UNIQUE.*\(tahun, bulan\)/);
  assert.match(idx.find((r) => r.indexname === "realisasi_bpjs_baris_realisasi_id_urutan_key").indexdef, /UNIQUE.*\(realisasi_id, urutan\)/);
  const k = (await kepala(db)).rows[0];
  await db.query(`insert into realisasi_bpjs_baris (realisasi_id, urutan, nik, iuran_jkk, iuran_jkm, total_iuran, hasil, dibayar)
                  select $1, g, '9990000' || lpad(g::text, 9, '0'), 10000, 6800, 16800, 'TIDAK ADA DI 2027', false from generate_series(1, 3000) g`, [k.id]);
  await db.exec("analyze realisasi_bpjs_baris");
  const rencana = (await db.query("explain select * from realisasi_bpjs_baris where realisasi_id = " + k.id + " and urutan = 5")).rows.map((r) => r["QUERY PLAN"]).join("\n");
  assert.match(rencana, /Index/i, rencana);
});

test("VOLUME nyata: satu bulan penuh (±11.400 baris) tersimpan, dijumlahkan benar, dan ukurannya sesuai perkiraan rencana (< 6 MB)", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db, { jumlah_baris: 11400, total_iuran: 11400 * 16800, total_dibayar: 11400 * 16800 })).rows[0];
  await db.query(`insert into realisasi_bpjs_baris (realisasi_id, urutan, nik, nama_bpjs, kode_pekerjaan, paket, iuran_jkk, iuran_jkm, total_iuran, hasil, dibayar,
                    data_detail_id, nama, layanan, kecamatan, kelurahan, umur, status_data)
                  select $1, g, '9990000' || lpad(g::text, 9, '0'), 'WARGA UJI NOMOR ' || g, 'P031', 'JKM, JKK', 10000, 6800, 16800, 'DIUSULKAN', true,
                    g, 'WARGA UJI NOMOR ' || g, 'GURU MAGHRIB MENGAJI', 'MEDAN AREA', 'KELURAHAN UJI', 40, 'AKTIF'
                  from generate_series(1, 11400) g`, [k.id]);
  assert.equal(await jumlah(db, "realisasi_bpjs_baris"), 11400);
  assert.equal((await db.query("select sum(total_iuran)::text t from realisasi_bpjs_baris")).rows[0].t, String(11400 * 16800));
  const ukuran = Number((await db.query("select pg_total_relation_size('public.realisasi_bpjs_baris')::bigint as b")).rows[0].b);
  assert.ok(ukuran < 6 * 1024 * 1024, "ukuran " + ukuran);
});

test("anon/authenticated tidak punya hak apa pun pada kedua tabel; RLS aktif", opsi, async () => {
  const db = await siapkan();
  for (const tabel of ["realisasi_bpjs", "realisasi_bpjs_baris"]) {
    for (const peran of ["anon", "authenticated"]) {
      const h = await db.query("select has_table_privilege($1, $2, 'select,insert,update,delete') as ada", [peran, "public." + tabel]);
      assert.equal(h.rows[0].ada, false, peran + " " + tabel);
    }
    const r = await db.query("select relrowsecurity from pg_class where oid = $1::regclass", ["public." + tabel]);
    assert.equal(r.rows[0].relrowsecurity, true, tabel);
  }
});

test("IDEMPOTEN: dijalankan ulang (berkali-kali) dengan data di kedua tabel tidak mengubah apa pun dan tidak galat", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  await baris(db, k.id); await barisHilang(db, k.id);
  const foto = async () => JSON.stringify({
    n: [await jumlah(db, "realisasi_bpjs"), await jumlah(db, "realisasi_bpjs_baris")],
    kon: (await db.query("select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2")).rows,
    idx: (await db.query("select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1")).rows,
    kol: (await db.query("select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2")).rows,
    isi: (await db.query("select * from realisasi_bpjs_baris order by id")).rows,
  }, (kunci, v) => (typeof v === "bigint" ? String(v) : v));
  const sebelum = await foto();
  await db.exec(SQL);
  await db.exec(SQL);
  assert.equal(await foto(), sebelum);
});

test("HANYA MENAMBAH: tabel lama (termasuk realisasi_djpm) tidak berubah sama sekali; yang muncul hanya 2 tabel baru", opsi, async () => {
  const db = await dasar();
  await db.exec(baca("20261224140000_realisasi_djpm.sql"));
  await db.exec("create table public.lapor_retur (id bigint primary key, nik text); insert into public.lapor_retur values (1, '9990000000000001');");
  await db.query("insert into akun (username) values ('admin_uji')");
  await db.query("insert into realisasi_djpm (bulan, layanan, tanggal_cair, total_terbaca, jumlah_baris) values ('JANUARI', 'BILAL JENAZAH', '2027-01-23', 400000, 1)");
  const fotoLama = async () => JSON.stringify({
    kol: (await db.query("select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and table_name in ('akun','lapor_retur','realisasi_djpm','realisasi_djpm_baris') order by 1, 2")).rows,
    kon: (await db.query("select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid in ('public.realisasi_djpm'::regclass, 'public.realisasi_djpm_baris'::regclass) order by 1")).rows,
    akun: (await db.query("select username from akun")).rows, lap: (await db.query("select * from lapor_retur")).rows,
    rd: (await db.query("select bulan, layanan from realisasi_djpm")).rows,
  });
  const sebelum = await fotoLama();
  await db.exec(SQL);
  assert.equal(await fotoLama(), sebelum);
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public'");
  assert.deepEqual(t.rows.map((r) => r.table_name).sort(), ["akun", "lapor_retur", "realisasi_bpjs", "realisasi_bpjs_baris", "realisasi_djpm", "realisasi_djpm_baris"].sort());
});

test("nama tabel baru TIDAK bentrok dengan objek di migrasi mana pun; versi berurutan SESUDAH migrasi terakhir yang sudah ada", () => {
  const baru = [...SQL.matchAll(/create (?:unique )?(?:table|index) if not exists (?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(baru.sort(), ["realisasi_bpjs", "realisasi_bpjs_baris"].sort());
  const semua = fs.readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  const lain = semua.filter((f) => f !== NAMA_MIGRASI);
  assert.ok(lain.length > 20, "daftar migrasi lain terbaca");
  for (const f of lain) {
    const objek = [...baca(f).matchAll(/create (?:unique )?(?:table|index|sequence) (?:if not exists )?(?:public\.)?(\w+)/gi)].map((m) => m[1]);
    for (const n of baru) assert.ok(!objek.includes(n), `${n} sudah dipakai di ${f}`);
  }
  assert.ok(semua.indexOf(NAMA_MIGRASI) > semua.indexOf("20261224150000_lapor_retur_nama_rekening.sql"), "harus sesudah migrasi nama rekening");
  assert.ok(semua.indexOf(NAMA_MIGRASI) > semua.indexOf("20261224140000_realisasi_djpm.sql"), "harus sesudah realisasi_djpm");
  assert.match(NAMA_MIGRASI, /^\d{14}_[a-z_]+\.sql$/);
});

test("petunjuk PEMBATALAN di kepala migrasi benar-benar bisa dijalankan dan mengembalikan skema ke keadaan sebelum migrasi (selama kosong)", opsi, async () => {
  const db = await siapkan();
  const awal = SQL.indexOf("-- Membatalkan");
  assert.ok(awal > 0, "petunjuk pembatalan ditemukan");
  const akhir = SQL.indexOf("\n\n", awal);   // petunjuk berakhir pada baris kosong pertama
  const perintah = SQL.slice(awal, akhir).split("\n").slice(1).map((b) => b.replace(/^--\s{0,3}/, "")).join("\n");
  assert.match(perintah, /^drop table public\.realisasi_bpjs_baris, public\.realisasi_bpjs;$/);
  await db.exec(perintah);
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public'");
  assert.deepEqual(t.rows.map((r) => r.table_name), ["akun"]);
  await db.exec(SQL);   // migrasi bisa diterapkan lagi
  assert.equal(await jumlah(db, "realisasi_bpjs"), 0);
});

test("SINKRON dengan rencana: setiap kolom dan batasan di migrasi disebut di plans/plan-realisasi-bpjs.md bagian 6.1", () => {
  const plan = fs.readFileSync(new URL("../../plans/plan-realisasi-bpjs.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const bagian = plan.slice(plan.indexOf("### 6.1"), plan.indexOf("### 6.2"));
  assert.ok(bagian.length > 500, "bagian 6.1 ditemukan");
  const kolomMigrasi = [...SQL.matchAll(/^  (\w+)\s+(?:bigint|integer|text|date|boolean|uuid|timestamptz)\b/gm)].map((m) => m[1]);
  assert.ok(kolomMigrasi.length >= 30, "kolom terbaca: " + kolomMigrasi.length);
  for (const kol of new Set(kolomMigrasi)) assert.ok(bagian.includes(kol), `kolom ${kol} tidak ada di rencana 6.1`);
  const batasan = [...SQL.matchAll(/constraint (\w+)/g)].map((m) => m[1]);
  assert.equal(batasan.length, 6);   // 1 di kepala + 5 di baris
  for (const b of batasan) assert.ok(bagian.includes(b), `batasan ${b} tidak ada di rencana 6.1`);
});
