// Migrasi data retur bulanan di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-tools-pembayaran-retur.md (T2).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Sengaja tidak memakai _harness-pg.mjs: uji ini hanya perlu SQL, tidak perlu esbuild.
// Jalankan: node --test scripts/uji/retur-bulanan-migrasi-pg.test.mjs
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
const SQL = fs.readFileSync(new URL("../../supabase/migrations/20261221230000_retur_bulanan.sql", import.meta.url), "utf8");
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };

async function siapkan() {
  const db = new PGlite();
  // Tiruan lingkungan Supabase: peran anon/authenticated yang diberi hak bawaan pada tabel baru, dan tabel akun.
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table public.akun (id uuid primary key default gen_random_uuid(), username text not null);
  `);
  await db.exec(SQL);
  return db;
}
const bulan = async (db, nama = "FEBRUARI", akun = null) =>
  (await db.query("insert into retur_bulan (bulan, dibuat_oleh_akun_id) values ($1, $2) returning id, tahun", [nama, akun])).rows[0];
const baris = (db, id, no, isi = {}) => {
  const d = { retur_bulan_id: id, no, nomor_rekening: "99900000000001", hasil_cocok: "COCOK", ...isi };
  const k = Object.keys(d);
  return db.query(`insert into retur_bulan_baris (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};

test("status bawaan, tahun bawaan 2027, dan rekening dipertahankan sebagai teks (termasuk nol di depan)", opsi, async () => {
  const db = await siapkan();
  const b = await bulan(db);
  assert.equal(b.tahun, 2027);
  const r = (await baris(db, b.id, 1, { nomor_rekening: "00123456789012" })).rows[0];
  assert.equal(r.status, "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR");
  assert.equal(r.nomor_rekening, "00123456789012");
});

test("satu data retur per bulan; bulan yang tidak dikenal ditolak", opsi, async () => {
  const db = await siapkan();
  await bulan(db, "FEBRUARI");
  await assert.rejects(bulan(db, "FEBRUARI"), /unique|duplicate/i);
  await assert.rejects(bulan(db, "Februari"), /check/i);
  await bulan(db, "MARET");
});

test("rekening yang sama boleh muncul dua kali dalam satu bulan (kejadian nyata di Excel bank); nomor urut tidak boleh ganda", opsi, async () => {
  const db = await siapkan();
  const b = await bulan(db);
  await baris(db, b.id, 1, { nama_rekening_bank: "WARGA SATU", hasil_cocok: "NAMA BERBEDA", nama_pemilik_rekening: "WARGA DUA" });
  await baris(db, b.id, 2, { nama_rekening_bank: "WARGA DUA", nik: "1271", layanan: "BILAL JENAZAH" });
  await assert.rejects(baris(db, b.id, 2), /unique|duplicate/i);
  await assert.rejects(baris(db, b.id, 0), /check/i);
  await assert.rejects(baris(db, b.id, 3, { nomor_rekening: "" }), /check/i);
});

test("baris yang tidak cocok TIDAK boleh membawa data penerima mana pun", opsi, async () => {
  const db = await siapkan();
  const b = await bulan(db);
  let no = 0;
  for (const hasil of ["NAMA BERBEDA", "TIDAK DITEMUKAN"]) {
    for (const kolom of ["nik", "jenis_kelamin", "alamat", "layanan", "kecamatan", "kelurahan", "no_kontak"]) {
      await assert.rejects(baris(db, b.id, ++no, { hasil_cocok: hasil, [kolom]: "x" }), /tak_cocok_kosong/, hasil + " " + kolom);
    }
    await assert.rejects(baris(db, b.id, ++no, { hasil_cocok: hasil, data_detail_id: 5 }), /tak_cocok_kosong/, hasil);
    await baris(db, b.id, ++no, { hasil_cocok: hasil });
  }
  await assert.rejects(baris(db, b.id, ++no, { hasil_cocok: "MIRIP" }), /check/i);
});

test("menghapus data bulan ikut menghapus barisnya (dasar untuk timpa); menghapus akun TIDAK terhalang dan data tetap ada", opsi, async () => {
  const db = await siapkan();
  const akun = (await db.query("insert into akun (username) values ('admin') returning id")).rows[0].id;
  const b = await bulan(db, "FEBRUARI", akun);
  await baris(db, b.id, 1);
  await db.query("delete from akun where id = $1", [akun]);
  assert.equal((await db.query("select dibuat_oleh_akun_id from retur_bulan")).rows[0].dibuat_oleh_akun_id, null);
  await db.query("delete from retur_bulan where id = $1", [b.id]);
  assert.equal((await db.query("select count(*)::int n from retur_bulan_baris")).rows[0].n, 0);
});

test("anon/authenticated tidak punya hak apa pun; RLS aktif; migrasi aman dijalankan ulang tanpa menghapus data", opsi, async () => {
  const db = await siapkan();
  const b = await bulan(db);
  await baris(db, b.id, 1);
  await db.exec(SQL);
  assert.equal((await db.query("select count(*)::int n from retur_bulan_baris")).rows[0].n, 1);
  for (const tabel of ["retur_bulan", "retur_bulan_baris"]) {
    for (const peran of ["anon", "authenticated"]) {
      const h = await db.query("select has_table_privilege($1, $2, 'select,insert,update,delete') as ada", [peran, "public." + tabel]);
      assert.equal(h.rows[0].ada, false, peran + " " + tabel);
    }
    const r = await db.query("select relrowsecurity from pg_class where oid = $1::regclass", ["public." + tabel]);
    assert.equal(r.rows[0].relrowsecurity, true, tabel);
  }
});
