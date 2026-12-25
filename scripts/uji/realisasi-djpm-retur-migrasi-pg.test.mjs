// Migrasi "Realisasi DJPM: baris retur ke rekening kas Dinsos" di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-rekap-pembayaran.md (bagian 10, R0-a).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Data di sini REKAAN (WARGA SATU..., NIK/rekening berpola 9990...). Nomor rekening kas di sini rekaan; JANGAN pernah memasukkan nomor asli ke berkas uji.
// Jalankan: node --test scripts/uji/realisasi-djpm-retur-migrasi-pg.test.mjs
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
const LAMA = "20261224140000_realisasi_djpm.sql";
const BARU = "20261225170000_realisasi_djpm_retur.sql";
const baca = (nama) => fs.readFileSync(new URL("../../supabase/migrations/" + nama, import.meta.url), "utf8");
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const NIK1 = "9990000000000001";
const KAS = "99900000000099";

/** Keadaan produksi: tabel akun + migrasi Realisasi DJPM LAMA (belum ada hasil RETUR). */
async function sebelum() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table public.akun (id uuid primary key default gen_random_uuid(), username text not null);
  `);
  await db.exec(baca(LAMA));
  return db;
}
async function sesudah() {
  const db = await sebelum();
  await db.exec(baca(BARU));
  return db;
}
const sisip = (db, tabel, d) => {
  const k = Object.keys(d);
  return db.query(`insert into ${tabel} (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};
const kepala = (db, isi = {}) => sisip(db, "realisasi_djpm", {
  bulan: "OKTOBER", layanan: "BILAL JENAZAH", tanggal_cair: "2027-10-23", total_terbaca: 800000, jumlah_baris: 2, ...isi,
});
const baris = (db, realisasiId, isi = {}) => sisip(db, "realisasi_djpm_baris", {
  realisasi_id: realisasiId, urutan: 1, nomor_rekening: "99900000000001", nama_bank: "WARGA SATU", jumlah: 400000, hasil: "COCOK",
  data_detail_id: 101, penerima_id: 201, nik: NIK1, nama: "WARGA SATU", layanan_penerima: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", ...isi,
});
const retur = (db, realisasiId, isi = {}) => sisip(db, "realisasi_djpm_baris", {
  realisasi_id: realisasiId, urutan: 2, nomor_rekening: KAS, nama_bank: "DINSOS MEDAN/RETUR 4 REK", jumlah: 1600000, hasil: "RETUR", ...isi,
});
const batasan = async (db) => (await db.query(
  "select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid = 'public.realisasi_djpm_baris'::regclass order by conname")).rows;
const jumlah = async (db, tabel) => (await db.query(`select count(*)::int n from ${tabel}`)).rows[0].n;

test("baris yang sudah ada (COCOK / LAYANAN BERBEDA / TIDAK DITEMUKAN / dari usulan) tetap utuh dan sah setelah migrasi", opsi, async () => {
  const db = await sebelum();
  const k = (await kepala(db, { total_terbaca: 3200000, jumlah_baris: 4 })).rows[0];
  await baris(db, k.id, { urutan: 1 });
  await baris(db, k.id, { urutan: 2, hasil: "LAYANAN BERBEDA", nomor_rekening: "99900000000002", layanan_penerima: "IMAM MASJID" });
  await baris(db, k.id, { urutan: 3, hasil: "TIDAK DITEMUKAN", nomor_rekening: "99900000000003", data_detail_id: null, penerima_id: null, nik: "", nama: "", layanan_penerima: "", kecamatan: "", kelurahan: "" });
  await baris(db, k.id, { urutan: 4, nomor_rekening: "99900000000004", data_detail_id: null, penerima_id: null, dari_usulan: true });
  const foto = JSON.stringify((await db.query("select * from realisasi_djpm_baris order by urutan")).rows);
  await db.exec(baca(BARU));
  assert.equal(JSON.stringify((await db.query("select * from realisasi_djpm_baris order by urutan")).rows), foto);
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 4);
});

test("hasil RETUR diterima tanpa data orang (data_detail/penerima/NIK/nama/layanan/kecamatan/kelurahan kosong); ikut total berkas", opsi, async () => {
  const db = await sesudah();
  const k = (await kepala(db, { total_terbaca: 2000000, total_berkas: 2000000 })).rows[0];
  await baris(db, k.id, { urutan: 1 });
  const r = (await retur(db, k.id)).rows[0];
  assert.deepEqual([r.hasil, r.nik, r.nama, r.layanan_penerima, r.kecamatan, r.kelurahan, r.data_detail_id, r.penerima_id], ["RETUR", "", "", "", "", "", null, null]);
  assert.deepEqual([r.ganda_di_berkas, r.beda_tarif, r.nama_berbeda, r.dari_usulan], [false, false, false, false]);
  // tanda ganda / beda tarif boleh (jumlah bukan kelipatan nominal), seperti TIDAK DITEMUKAN
  await retur(db, k.id, { urutan: 3, beda_tarif: true, ganda_di_berkas: true });
});

test("baris RETUR TIDAK boleh membawa data orang lain sedikit pun (sama ketatnya dengan TIDAK DITEMUKAN)", opsi, async () => {
  const db = await sesudah();
  const k = (await kepala(db)).rows[0];
  let n = 10;
  for (const bawa of [
    { data_detail_id: 101 }, { penerima_id: 201 }, { nik: NIK1 }, { nama: "WARGA SATU" }, { layanan_penerima: "BILAL JENAZAH" },
    { kecamatan: "MEDAN AREA" }, { kelurahan: "KEL SATU" }, { nama_berbeda: true }, { dari_usulan: true },
  ]) {
    await assert.rejects(retur(db, k.id, { urutan: n++, ...bawa }), /tak_ditemukan_kosong/, JSON.stringify(bawa));
  }
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 0);
});

test("hasil hanya 4 nilai resmi (COCOK, LAYANAN BERBEDA, TIDAK DITEMUKAN, RETUR); hasil asing ditolak oleh hasil_check walau data orang lengkap", opsi, async () => {
  const db = await sesudah();
  const k = (await kepala(db)).rows[0];
  await baris(db, k.id, { urutan: 1 });
  await baris(db, k.id, { urutan: 2, hasil: "LAYANAN BERBEDA" });
  await baris(db, k.id, { urutan: 3, hasil: "TIDAK DITEMUKAN", data_detail_id: null, penerima_id: null, nik: "", nama: "", layanan_penerima: "", kecamatan: "", kelurahan: "" });
  await retur(db, k.id, { urutan: 4 });
  for (const asing of ["LAIN", "retur", "Retur", "", "COCOK "]) {
    await assert.rejects(baris(db, k.id, { urutan: 20, hasil: asing }), /hasil_check/, JSON.stringify(asing));
  }
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 4);
});

test("aturan lama tetap berlaku: COCOK/LAYANAN BERBEDA wajib memuat penerima lengkap; TIDAK DITEMUKAN tak boleh membawa data orang", opsi, async () => {
  const db = await sesudah();
  const k = (await kepala(db)).rows[0];
  await assert.rejects(baris(db, k.id, { data_detail_id: null }), /dikenali_lengkap/);
  await assert.rejects(baris(db, k.id, { nik: "123" }), /dikenali_lengkap/);
  await assert.rejects(baris(db, k.id, { nama: "" }), /dikenali_lengkap/);
  await assert.rejects(baris(db, k.id, { layanan_penerima: "" }), /dikenali_lengkap/);
  await assert.rejects(baris(db, k.id, { hasil: "LAYANAN BERBEDA", nik: "" }), /dikenali_lengkap/);
  await assert.rejects(baris(db, k.id, { hasil: "TIDAK DITEMUKAN" }), /tak_ditemukan_kosong/);
  await baris(db, k.id, { data_detail_id: null, dari_usulan: true });   // dari usulan: data_detail_id boleh kosong
});

test("tabel rekening kas: nomor 10-20 digit saja, unik, keterangan maksimal 100 karakter; nilai bawaan; RLS aktif tanpa hak anon/authenticated", opsi, async () => {
  const db = await sesudah();
  const r = (await sisip(db, "realisasi_rekening_kas", { nomor_rekening: KAS })).rows[0];
  assert.deepEqual([r.keterangan, r.dibuat_oleh, r.dibuat_oleh_akun_id], ["", "", null]);
  assert.ok(r.dibuat_at && r.id);
  await assert.rejects(sisip(db, "realisasi_rekening_kas", { nomor_rekening: KAS }), /unique|duplicate/i);
  for (const salah of ["123", "999000000", "9990000000000X", "", " 99900000000098", "99900000000098 ", "9".repeat(21), "9990-0000-0000-98"]) {
    await assert.rejects(sisip(db, "realisasi_rekening_kas", { nomor_rekening: salah }), /check/i, JSON.stringify(salah));
  }
  await sisip(db, "realisasi_rekening_kas", { nomor_rekening: "9".repeat(20), keterangan: "x".repeat(100) });
  await sisip(db, "realisasi_rekening_kas", { nomor_rekening: "9".repeat(10) });
  await assert.rejects(sisip(db, "realisasi_rekening_kas", { nomor_rekening: "88888888888888", keterangan: "x".repeat(101) }), /check/i);
  const rls = (await db.query("select relrowsecurity from pg_class where oid = 'public.realisasi_rekening_kas'::regclass")).rows[0];
  assert.equal(rls.relrowsecurity, true);
  for (const peran of ["anon", "authenticated"]) {
    const h = await db.query("select has_table_privilege($1, 'public.realisasi_rekening_kas', 'select,insert,update,delete') as ada", [peran]);
    assert.equal(h.rows[0].ada, false, peran);
  }
  // akun dihapus: catatan tetap, tautan akun jadi kosong
  const a = (await sisip(db, "akun", { username: "admin" })).rows[0];
  await sisip(db, "realisasi_rekening_kas", { nomor_rekening: "77777777777777", dibuat_oleh_akun_id: a.id, dibuat_oleh: "admin" });
  await db.query("delete from akun where id = $1", [a.id]);
  const s = (await db.query("select dibuat_oleh, dibuat_oleh_akun_id from realisasi_rekening_kas where nomor_rekening = '77777777777777'")).rows[0];
  assert.deepEqual([s.dibuat_oleh, s.dibuat_oleh_akun_id], ["admin", null]);
});

test("IDEMPOTEN: dijalankan ulang berkali-kali dengan data di semua tabel tidak mengubah apa pun dan tidak galat", opsi, async () => {
  const db = await sesudah();
  const k = (await kepala(db, { total_terbaca: 2000000 })).rows[0];
  await baris(db, k.id, { urutan: 1 });
  await retur(db, k.id);
  await sisip(db, "realisasi_rekening_kas", { nomor_rekening: KAS, keterangan: "Kas" });
  const foto = async () => JSON.stringify([
    (await db.query("select * from realisasi_djpm_baris order by urutan")).rows,
    (await db.query("select * from realisasi_rekening_kas order by id")).rows,
    await batasan(db),
  ]);
  const awal = await foto();
  await db.exec(baca(BARU));
  await db.exec(baca(BARU));
  assert.equal(await foto(), awal);
});

test("HANYA MENAMBAH: satu tabel baru (realisasi_rekening_kas); tabel/kolom lama tak berubah; hanya 3 batasan baris yang diganti dan makin LONGGAR", opsi, async () => {
  const db = await sebelum();
  const kolom = async () => JSON.stringify((await db.query(
    "select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name <> 'realisasi_rekening_kas' order by table_name, ordinal_position")).rows);
  const tabel = async () => (await db.query("select table_name from information_schema.tables where table_schema = 'public' order by 1")).rows.map((r) => r.table_name);
  const k0 = await kolom(), t0 = await tabel(), b0 = await batasan(db);
  await db.exec(baca(BARU));
  assert.equal(await kolom(), k0);
  assert.deepEqual((await tabel()).filter((x) => !t0.includes(x)), ["realisasi_rekening_kas"]);
  assert.deepEqual(t0.filter((x) => !(t0.includes(x))), []);
  const b1 = await batasan(db);
  assert.deepEqual(b1.map((x) => x.conname), b0.map((x) => x.conname), "nama batasan sama");
  const beda = b1.filter((x, i) => x.d !== b0[i].d).map((x) => x.conname);
  assert.deepEqual(beda, ["realisasi_djpm_baris_dikenali_lengkap", "realisasi_djpm_baris_hasil_check", "realisasi_djpm_baris_tak_ditemukan_kosong"]);
  const idx = async () => (await db.query("select indexname from pg_indexes where schemaname = 'public' and tablename in ('realisasi_djpm', 'realisasi_djpm_baris') order by 1")).rows.map((r) => r.indexname);
  assert.deepEqual(await idx(), await idx());
});

test("nama tabel baru tidak bentrok dengan objek di migrasi lain, dan kepala migrasi memuat petunjuk pembatalan", () => {
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql") && x !== BARU)) {
    assert.ok(!fs.readFileSync(new URL(f, dir), "utf8").includes("realisasi_rekening_kas"), f);
  }
  const sql = baca(BARU);
  assert.match(sql.slice(0, sql.indexOf("create table")), /Membatalkan/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on table public\.realisasi_rekening_kas from anon, authenticated/);
});

test("petunjuk PEMBATALAN benar-benar bisa dijalankan (selama belum ada baris RETUR): skema kembali persis seperti sebelum migrasi", opsi, async () => {
  const db = await sebelum();
  const b0 = await batasan(db);
  await db.exec(baca(BARU));
  // Batasan semula = definisi di migrasi lama (diambil langsung dari berkasnya, bukan diketik ulang).
  const lama = baca(LAMA);
  const ambil = (nama) => {
    const m = new RegExp(`constraint ${nama} check \\(([\\s\\S]*?)\\)\\),?\\n`).exec(lama);
    assert.ok(m, nama);
    return `(${m[1]})`;
  };
  await db.exec(`
    alter table public.realisasi_djpm_baris drop constraint realisasi_djpm_baris_hasil_check,
      drop constraint realisasi_djpm_baris_tak_ditemukan_kosong, drop constraint realisasi_djpm_baris_dikenali_lengkap;
    alter table public.realisasi_djpm_baris add constraint realisasi_djpm_baris_hasil_check check (hasil in ('COCOK', 'LAYANAN BERBEDA', 'TIDAK DITEMUKAN'));
    alter table public.realisasi_djpm_baris add constraint realisasi_djpm_baris_tak_ditemukan_kosong check (
      hasil <> 'TIDAK DITEMUKAN'
      or (data_detail_id is null and penerima_id is null and nik = '' and nama = '' and layanan_penerima = ''
          and kecamatan = '' and kelurahan = '' and not nama_berbeda and not dari_usulan));
    alter table public.realisasi_djpm_baris add constraint realisasi_djpm_baris_dikenali_lengkap check (
      hasil = 'TIDAK DITEMUKAN'
      or ((data_detail_id is not null or dari_usulan) and nik ~ '^[0-9]{16}$' and nama <> '' and layanan_penerima <> ''));
    drop table public.realisasi_rekening_kas;
  `);
  assert.deepEqual(await batasan(db), b0);
  assert.ok(ambil("realisasi_djpm_baris_dikenali_lengkap").includes("data_detail_id is not null or dari_usulan"));
});
