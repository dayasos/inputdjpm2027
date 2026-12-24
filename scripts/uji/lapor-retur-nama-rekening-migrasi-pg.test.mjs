// Migrasi "Lapor Retur: nama pada rekening" di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-retur-nama-rekening.md (Tahap 1).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Data di sini REKAAN (WARGA SATU..., NIK/rekening berpola 9990...); jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/lapor-retur-nama-rekening-migrasi-pg.test.mjs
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
const baca = (nama) => fs.readFileSync(new URL("../../supabase/migrations/" + nama, import.meta.url), "utf8");
const SQL_LAPOR = baca("20261222120000_lapor_retur.sql");
const SQL_PROSES = baca("20261224120000_proses_retur.sql");
const SQL = baca("20261224150000_lapor_retur_nama_rekening.sql");
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };

/** Keadaan produksi SEBELUM migrasi ini: tabel akun + migrasi Lapor Retur + Proses Retur. */
async function dasar() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table public.akun (id uuid primary key default gen_random_uuid(), username text not null);
  `);
  await db.exec(SQL_LAPOR);
  await db.exec(SQL_PROSES);
  return db;
}
async function siapkan() {
  const db = await dasar();
  await db.exec(SQL);
  return db;
}

const NIK1 = "9990000000000001", NIK2 = "9990000000000002";
const sisip = (db, d) => {
  const k = Object.keys(d);
  return db.query(`insert into lapor_retur (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};
const DASAR_LAMA = {
  bulan: "FEBRUARI", nik: NIK1, nama_penerima: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA",
  jenis_perbaikan: "REKENING SALAH", nama_pada_rekening: "WARGA SATU", nama_pelapor: "PETUGAS UJI",
  folder_drive_id: "FOLDER-UJI", kode_berkas: "ABCD1234EF", berkas_ktp_url: "https://drive.example/ktp", berkas_buku_url: "https://drive.example/buku",
};
const lapor = (db, isi = {}) => sisip(db, { ...DASAR_LAMA, nama_rekening: "NAMA DI BUKU", ...isi });
const jumlah = async (db) => (await db.query("select count(*)::int n from lapor_retur")).rows[0].n;
const foto = async (db) => JSON.stringify({
  kon: (await db.query("select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2")).rows,
  idx: (await db.query("select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1")).rows,
  kol: (await db.query("select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2")).rows,
  rls: (await db.query("select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1")).rows,
  hak: (await db.query("select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' order by 1, 2, 3")).rows,
});

test("struktur: kolom nama_rekening ada, bertipe teks, WAJIB diisi, tanpa nilai bawaan", opsi, async () => {
  const db = await siapkan();
  const k = (await db.query("select data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = 'lapor_retur' and column_name = 'nama_rekening'")).rows;
  assert.deepEqual(k, [{ data_type: "text", is_nullable: "NO", column_default: null }]);
});

test("isian: nama rekening diterima apa adanya; null, kosong dan spasi saja DITOLAK; kolom lain tidak berubah sifatnya", opsi, async () => {
  const db = await siapkan();
  const r = (await lapor(db, { nama_rekening: "  Nama   Di Buku 123 " })).rows[0];
  assert.equal(r.nama_rekening, "  Nama   Di Buku 123 ", "disimpan apa adanya (perapian dilakukan server)");
  assert.equal(r.nama_penerima, "WARGA SATU");
  assert.equal(r.nama_pada_rekening, "WARGA SATU", "kolom usulan pelapor terpisah dari nama rekening data");
  for (const buruk of [null, "", "   ", "\t\n"]) {
    await assert.rejects(lapor(db, { nik: NIK2, nama_rekening: buruk }), /null value|check/i, JSON.stringify(buruk));
  }
  await assert.rejects(sisip(db, { ...DASAR_LAMA, nik: NIK2 }), /null value/i, "penyimpanan yang lupa mengisi ditolak");
  assert.equal(await jumlah(db), 1);
});

test("tabel BERISI baris: migrasi GAGAL seluruhnya (atomik) -- tidak ada kolom setengah jadi, baris lama utuh", opsi, async () => {
  const db = await dasar();
  await sisip(db, DASAR_LAMA);
  const sebelum = await foto(db);
  await assert.rejects(db.exec(SQL), /null value|not-null|contains null/i);
  assert.equal(await foto(db), sebelum, "struktur identik dengan sebelum migrasi");
  assert.equal(await jumlah(db), 1);
  assert.equal((await db.query("select nama_penerima from lapor_retur")).rows[0].nama_penerima, "WARGA SATU");
});

test("IDEMPOTEN: dijalankan berulang pada tabel kosong, dan ulang sesudah berisi data -- data utuh, struktur tetap", opsi, async () => {
  const db = await siapkan();
  const awal = await foto(db);
  await db.exec(SQL); await db.exec(SQL);
  assert.equal(await foto(db), awal);
  await lapor(db, { nama_rekening: "DATA PENTING" });
  await lapor(db, { nik: NIK2, kode_berkas: "ZZZZ9999YY", nama_rekening: "DATA KEDUA" });
  await db.exec(SQL); await db.exec(SQL);
  assert.equal(await jumlah(db), 2);
  assert.deepEqual((await db.query("select nama_rekening from lapor_retur order by id")).rows.map((r) => r.nama_rekening), ["DATA PENTING", "DATA KEDUA"]);
});

test("HANYA menambah satu kolom + satu batasan: indeks, kebijakan, hak anon/authenticated dan tabel lain identik dengan sebelumnya", opsi, async () => {
  const db = await dasar();
  const sebelum = JSON.parse(await foto(db));
  await db.exec(SQL);
  const sesudah = JSON.parse(await foto(db));
  assert.deepEqual(sesudah.idx, sebelum.idx, "indeks tidak berubah");
  assert.deepEqual(sesudah.rls, sebelum.rls, "RLS tidak berubah");
  assert.deepEqual(sesudah.hak, sebelum.hak, "hak akses tidak berubah");
  assert.deepEqual(sesudah.kol.filter((c) => !(c.table_name === "lapor_retur" && c.column_name === "nama_rekening")), sebelum.kol, "kolom lain tidak berubah");
  assert.deepEqual(sesudah.kon.filter((c) => c.conname !== "lapor_retur_nama_rekening_isi"), sebelum.kon, "batasan lain tidak berubah");
  assert.equal(sesudah.kon.filter((c) => c.conname === "lapor_retur_nama_rekening_isi").length, 1);
});

test("hak akses: anon dan authenticated tetap TIDAK dapat membaca/menulis tabel (RLS aktif, hak dicabut)", opsi, async () => {
  const db = await siapkan();
  for (const peran of ["anon", "authenticated"]) {
    const h = (await db.query("select has_table_privilege($1, 'public.lapor_retur', 'select, insert, update, delete') as ada, has_column_privilege($1, 'public.lapor_retur', 'nama_rekening', 'select') as kolom", [peran])).rows[0];
    assert.equal(h.ada, false, peran);
    assert.equal(h.kolom, false, peran);
  }
  assert.equal((await db.query("select relrowsecurity from pg_class where oid = 'public.lapor_retur'::regclass")).rows[0].relrowsecurity, true);
});

test("pembatalan (rollback) yang tertulis di migrasi: kolom hilang, data lain utuh, lalu dapat diterapkan ulang", opsi, async () => {
  const db = await siapkan();
  const dasarFoto = JSON.parse(await foto(await dasar()));
  await db.exec("alter table public.lapor_retur drop column if exists nama_rekening");
  assert.deepEqual(JSON.parse(await foto(db)), dasarFoto, "kembali persis ke keadaan sebelum migrasi");
  await db.exec(SQL);
  assert.equal((await db.query("select count(*)::int n from information_schema.columns where table_name = 'lapor_retur' and column_name = 'nama_rekening'")).rows[0].n, 1);
});
