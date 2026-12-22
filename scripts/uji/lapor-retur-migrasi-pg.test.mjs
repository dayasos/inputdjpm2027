// Migrasi Laporan Retur di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-lapor-retur.md (Tahap 1).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Data di sini REKAAN (WARGA SATU..., NIK/rekening berpola 9990...); jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/lapor-retur-migrasi-pg.test.mjs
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
const SQL = fs.readFileSync(new URL("../../supabase/migrations/20261222120000_lapor_retur.sql", import.meta.url), "utf8");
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

const NIK1 = "9990000000000001", NIK2 = "9990000000000002";
const lapor = (db, isi = {}) => {
  const d = {
    bulan: "FEBRUARI", nik: NIK1, nama_penerima: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA",
    jenis_perbaikan: "REKENING SALAH", nama_pada_rekening: "WARGA SATU", nama_pelapor: "PETUGAS UJI",
    folder_drive_id: "FOLDER-UJI", kode_berkas: "ABCD1234EF", berkas_ktp_url: "https://drive.example/ktp", berkas_buku_url: "https://drive.example/buku", ...isi,
  };
  const k = Object.keys(d);
  return db.query(`insert into lapor_retur (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};

test("nilai bawaan: status DIUSULKAN, tahun 2027, waktu terisi, teks opsional kosong; nomor rekening/kontak dipertahankan sebagai teks", opsi, async () => {
  const db = await siapkan();
  const r = (await lapor(db, { rekening_lama: "00123456789012", no_kontak: "0812000000" })).rows[0];
  assert.equal(r.status, "DIUSULKAN");
  assert.equal(r.tahun, 2027);
  assert.ok(r.dibuat_at && r.diubah_at);
  assert.equal(r.rekening_lama, "00123456789012");
  assert.equal(r.no_kontak, "0812000000");
  assert.equal(r.rekening_baru, "");
  assert.equal(r.keterangan, "");
  assert.equal(r.perbaikan_ke, null);
  assert.equal(r.data_detail_id, null);
});

test("satu laporan AKTIF per NIK per bulan: ganda ditolak; bulan lain dan NIK lain boleh", opsi, async () => {
  const db = await siapkan();
  await lapor(db);
  await assert.rejects(lapor(db), /unique|duplicate/i);
  await assert.rejects(lapor(db, { jenis_perbaikan: "GANTI NOMOR REKENING" }), /unique|duplicate/i);   // isi lain, kunci sama
  await lapor(db, { bulan: "MARET" });
  await lapor(db, { nik: NIK2, nama_penerima: "WARGA DUA" });
});

test("laporan DIBATALKAN tidak dihitung: NIK boleh dilaporkan ulang; boleh banyak yang dibatalkan; menghidupkan lagi yang batal saat ada yang aktif ditolak", opsi, async () => {
  const db = await siapkan();
  const a = (await lapor(db)).rows[0];
  await db.query("update lapor_retur set status = 'DIBATALKAN' where id = $1", [a.id]);
  const b = (await lapor(db)).rows[0];                                  // lapor ulang sesudah batal
  await db.query("update lapor_retur set status = 'DIBATALKAN' where id = $1", [b.id]);
  const c = (await lapor(db)).rows[0];                                  // dua yang batal berdampingan, satu aktif
  assert.equal((await db.query("select count(*)::int n from lapor_retur where nik = $1", [NIK1])).rows[0].n, 3);
  await assert.rejects(db.query("update lapor_retur set status = 'DIUSULKAN' where id = $1", [a.id]), /unique|duplicate/i);
  await db.query("update lapor_retur set status = 'DIBATALKAN' where id = $1", [c.id]);
  await db.query("update lapor_retur set status = 'DIPROSES' where id = $1", [a.id]);   // kini boleh: tak ada yang aktif lain
});

test("status aktif apa pun (DIPROSES, KENDALA, SUDAH DIBAYARKAN) tetap menghalangi laporan ganda", opsi, async () => {
  const db = await siapkan();
  const a = (await lapor(db)).rows[0];
  for (const s of ["DIPROSES", "KENDALA", "SUDAH DIBAYARKAN"]) {
    await db.query("update lapor_retur set status = $2 where id = $1", [a.id, s]);
    await assert.rejects(lapor(db), /unique|duplicate/i, s);
  }
});

test("NIK harus tepat 16 digit angka; bulan dan status hanya nilai yang dikenal; perbaikan_ke > 0", opsi, async () => {
  const db = await siapkan();
  for (const nik of ["", "999000000000001", "99900000000000011", "99900000000000AB", "9990 000000000001", "9990000000000001\n"]) {
    await assert.rejects(lapor(db, { nik }), /check/i, JSON.stringify(nik));
  }
  await assert.rejects(lapor(db, { bulan: "Februari" }), /check/i);
  await assert.rejects(lapor(db, { bulan: "FEB" }), /check/i);
  await assert.rejects(lapor(db, { status: "SELESAI" }), /check/i);
  await assert.rejects(lapor(db, { perbaikan_ke: 0 }), /check/i);
  await lapor(db, { perbaikan_ke: 2 });
});

test("isian wajib tidak boleh kosong: nama, layanan, kecamatan, jenis perbaikan, nama pada rekening, pelapor, dan KEDUA berkas + folder", opsi, async () => {
  const db = await siapkan();
  for (const kolom of ["nama_penerima", "layanan", "kecamatan", "jenis_perbaikan", "nama_pada_rekening", "nama_pelapor", "folder_drive_id", "kode_berkas", "berkas_ktp_url", "berkas_buku_url"]) {
    await assert.rejects(lapor(db, { [kolom]: "" }), /check/i, kolom);
    await assert.rejects(lapor(db, { [kolom]: null }), /null value|not-null/i, kolom);
  }
});

test("menghapus akun TIDAK terhalang: laporan tetap ada, pelapor_akun_id menjadi NULL, username/peran pelapor tetap terbaca", opsi, async () => {
  const db = await siapkan();
  const akun = (await db.query("insert into akun (username) values ('petugas_uji') returning id")).rows[0].id;
  await lapor(db, { pelapor_akun_id: akun, pelapor_username: "petugas_uji", pelapor_role: "KECAMATAN" });
  await db.query("delete from akun where id = $1", [akun]);
  const r = (await db.query("select pelapor_akun_id, pelapor_username, pelapor_role from lapor_retur")).rows[0];
  assert.equal(r.pelapor_akun_id, null);
  assert.equal(r.pelapor_username, "petugas_uji");
  assert.equal(r.pelapor_role, "KECAMATAN");
});

test("log: aksi hanya yang dikenal; ikut terhapus bersama laporannya; akun dihapus -> akun_id NULL, username tetap", opsi, async () => {
  const db = await siapkan();
  const akun = (await db.query("insert into akun (username) values ('petugas_uji') returning id")).rows[0].id;
  const l = (await lapor(db)).rows[0];
  const log = (aksi, a = null) => db.query("insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan) values ($1,$2,'petugas_uji',$3,'x')", [l.id, a, aksi]);
  await log("LAPOR", akun); await log("BATAL"); await log("STATUS"); await log("UBAH");
  await assert.rejects(log("HAPUS"), /check/i);
  await assert.rejects(db.query("insert into lapor_retur_log (laporan_id, aksi) values (99999, 'LAPOR')"), /foreign key/i);   // laporan harus ada
  await db.query("delete from akun where id = $1", [akun]);
  const r = (await db.query("select akun_id, username from lapor_retur_log where aksi = 'LAPOR'")).rows[0];
  assert.equal(r.akun_id, null);
  assert.equal(r.username, "petugas_uji");
  await db.query("delete from lapor_retur where id = $1", [l.id]);
  assert.equal((await db.query("select count(*)::int n from lapor_retur_log")).rows[0].n, 0);
});

test("TIDAK terhubung ke data retur: menimpa/menghapus Data Retur bulan itu tidak menyentuh laporan (tak ada foreign key ke tabel retur_bulan*)", opsi, async () => {
  const db = await siapkan();
  const fk = await db.query(`
    select confrelid::regclass::text as tujuan from pg_constraint
    where contype = 'f' and conrelid in ('public.lapor_retur'::regclass, 'public.lapor_retur_log'::regclass)
    order by 1`);
  assert.deepEqual(fk.rows.map((r) => r.tujuan), ["akun", "akun", "lapor_retur"]);   // hanya ke akun (dua tabel) dan log -> laporan
});

test("anon/authenticated tidak punya hak apa pun; RLS aktif; migrasi aman dijalankan ulang tanpa menghapus data", opsi, async () => {
  const db = await siapkan();
  const l = (await lapor(db)).rows[0];
  await db.query("insert into lapor_retur_log (laporan_id, aksi) values ($1, 'LAPOR')", [l.id]);
  await db.exec(SQL);
  await db.exec(SQL);
  assert.equal((await db.query("select count(*)::int n from lapor_retur")).rows[0].n, 1);
  assert.equal((await db.query("select count(*)::int n from lapor_retur_log")).rows[0].n, 1);
  for (const tabel of ["lapor_retur", "lapor_retur_log"]) {
    for (const peran of ["anon", "authenticated"]) {
      const h = await db.query("select has_table_privilege($1, $2, 'select,insert,update,delete') as ada", [peran, "public." + tabel]);
      assert.equal(h.rows[0].ada, false, peran + " " + tabel);
    }
    const r = await db.query("select relrowsecurity from pg_class where oid = $1::regclass", ["public." + tabel]);
    assert.equal(r.rows[0].relrowsecurity, true, tabel);
  }
});

test("nama tabel TIDAK bentrok dengan tabel modul Retur lama yang sudah dihapus (retur_laporan dkk.)", () => {
  const lama = fs.readFileSync(new URL("../../supabase/migrations/20261031120000_hapus_tabel_retur_terintegrasi.sql", import.meta.url), "utf8");
  const namaLama = [...lama.matchAll(/drop table if exists public\.(\w+)/g)].map((m) => m[1]);
  assert.ok(namaLama.includes("retur_laporan"), "daftar tabel lama terbaca");
  const namaBaru = [...SQL.matchAll(/create (?:unique )?(?:table|index) if not exists (?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(namaBaru.filter((n) => /^lapor_retur/.test(n)).length, namaBaru.length, "semua objek baru berawalan lapor_retur");
  for (const n of namaBaru) assert.ok(!namaLama.includes(n), n + " bentrok dengan tabel lama");
});

test("migrasi hanya menambah 2 tabel baru + 1 indeks unik parsial yang benar; tidak ada tabel lain yang muncul", opsi, async () => {
  const db = await siapkan();
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
  assert.deepEqual(t.rows.map((r) => r.table_name), ["akun", "lapor_retur", "lapor_retur_log"]);
  const i = (await db.query("select indexdef from pg_indexes where indexname = 'lapor_retur_aktif_uniq'")).rows[0].indexdef;
  assert.match(i, /UNIQUE/);
  assert.match(i, /tahun, bulan, nik/);
  assert.match(i, /status <> 'DIBATALKAN'/);
});

test("kode_berkas: hanya 8-16 huruf besar/angka (dipakai sebagai bagian nama berkas di Drive dan dikirim ke skrip Drive saat pembatalan)", opsi, async () => {
  const db = await siapkan();
  for (const buruk of ["ABC", "abcd1234ef", "ABCD-1234-EF", "ABCD1234EF../x", "A".repeat(17), " ABCD1234EF"]) {
    await assert.rejects(lapor(db, { kode_berkas: buruk }), /check/i, buruk);
  }
  await lapor(db, { kode_berkas: "ABCD1234" });
  await lapor(db, { nik: NIK2, kode_berkas: "A".repeat(16) });
});
