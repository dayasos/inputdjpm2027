// Migrasi Proses Retur di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-proses-retur.md (Tahap 1, bagian 11).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Data di sini REKAAN (WARGA SATU..., NIK/rekening berpola 9990...); jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/proses-retur-migrasi-pg.test.mjs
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
const SQL_LAMA = baca("20261222120000_lapor_retur.sql");   // prasyarat: keadaan produksi sebelum migrasi ini
const SQL = baca("20261224120000_proses_retur.sql");
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };

/** Keadaan produksi SEBELUM migrasi ini: tabel akun + migrasi Lapor Retur. */
async function dasar() {
  const db = new PGlite();
  // Tiruan lingkungan Supabase: peran anon/authenticated yang diberi hak bawaan pada tabel baru, dan tabel akun.
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table public.akun (id uuid primary key default gen_random_uuid(), username text not null);
  `);
  await db.exec(SQL_LAMA);
  return db;
}
async function siapkan() {
  const db = await dasar();
  await db.exec(SQL);
  return db;
}

const NIK1 = "9990000000000001", NIK2 = "9990000000000002", NIK3 = "9990000000000003";
const sisip = (db, tabel, d) => {
  const k = Object.keys(d);
  return db.query(`insert into ${tabel} (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};
const lapor = (db, isi = {}) => sisip(db, "lapor_retur", {
  bulan: "FEBRUARI", nik: NIK1, nama_penerima: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA",
  jenis_perbaikan: "REKENING SALAH", nama_pada_rekening: "WARGA SATU", nama_pelapor: "PETUGAS UJI",
  folder_drive_id: "FOLDER-UJI", kode_berkas: "ABCD1234EF", berkas_ktp_url: "https://drive.example/ktp", berkas_buku_url: "https://drive.example/buku", ...isi,
});
const gelombang = (db, isi = {}) => sisip(db, "retur_perbaikan", { bulan: "FEBRUARI", ke: 1, ...isi });
const baris = (db, perbaikanId, laporanId, isi = {}) => sisip(db, "retur_perbaikan_baris", {
  perbaikan_id: perbaikanId, laporan_id: laporanId, no: 1, nik: NIK1, nama_pada_rekening: "WARGA SATU", layanan: "BILAL JENAZAH",
  nomor_rekening: "99900000000001", jumlah: 400000, kecamatan: "MEDAN AREA", ...isi,
});
const kolom = async (db, tabel) => (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [tabel])).rows.map((r) => r.column_name).sort();
const jumlah = async (db, tabel) => (await db.query(`select count(*)::int n from ${tabel}`)).rows[0].n;
const ubahStatus = (db, id, set, nilai = []) => db.query(`update lapor_retur set ${set} where id = $1`, [id, ...nilai]);

test("JALUR PENINGKATAN dari keadaan produksi: laporan + log lama utuh, kolom baru berisi nilai bawaan, dan cara menulis server LAMA (yang sudah tayang) tetap berjalan", opsi, async () => {
  const db = await dasar();
  const a = (await lapor(db, { rekening_lama: "00123456789012", jenis_perbaikan: "DORMAN ATAU AKTIVASI REKENING" })).rows[0];
  const b = (await lapor(db, { nik: NIK2, nama_penerima: "WARGA DUA", status: "DIBATALKAN" })).rows[0];
  for (const [id, aksi] of [[a.id, "LAPOR"], [b.id, "LAPOR"], [b.id, "BATAL"], [a.id, "STATUS"]]) {
    await db.query("insert into lapor_retur_log (laporan_id, username, aksi, keterangan) values ($1,'petugas_uji',$2,'x')", [id, aksi]);
  }
  await db.exec(SQL);

  assert.equal(await jumlah(db, "lapor_retur"), 2);
  assert.equal(await jumlah(db, "lapor_retur_log"), 4);
  const r = (await db.query("select * from lapor_retur where id = $1", [a.id])).rows[0];
  assert.equal(r.status, "DIUSULKAN");
  assert.equal(r.rekening_lama, "00123456789012");
  assert.equal(r.nik, NIK1);
  assert.equal((await db.query("select status from lapor_retur where id = $1", [b.id])).rows[0].status, "DIBATALKAN");
  // kolom baru: nilai bawaan
  assert.equal(r.perbaikan_id, null);
  assert.equal(r.perbaikan_ke, null);
  assert.equal(r.kendala, "");
  assert.equal(r.catatan_admin, "");
  assert.equal(r.sebelum_nomor_rekening, null);
  assert.equal(r.sebelum_nama_rekening, null);
  assert.equal(r.status_oleh, "");
  assert.equal(r.status_at, null);
  // cara tulis server lama (kolom baru tidak disebut): lapor baru, batalkan, tulis log BATAL/STATUS
  const c = (await lapor(db, { nik: NIK3, nama_penerima: "WARGA TIGA" })).rows[0];
  await db.query("update lapor_retur set status = 'DIBATALKAN', diubah_at = now() where id = $1", [c.id]);
  await db.query("insert into lapor_retur_log (laporan_id, aksi) values ($1, 'BATAL')", [c.id]);
  assert.equal(await jumlah(db, "lapor_retur"), 3);
});

test("struktur tabel baru: kolom, nilai bawaan (tahun 2027, tidak terkunci), dan kolom opsional", opsi, async () => {
  const db = await siapkan();
  assert.deepEqual(await kolom(db, "retur_perbaikan"), ["bulan", "dibuat_at", "dibuat_oleh", "dibuat_oleh_akun_id", "dikunci_at", "dikunci_oleh", "id", "ke", "tahun", "terkunci"].sort());
  assert.deepEqual(await kolom(db, "retur_perbaikan_baris"), ["dibuat_at", "id", "jumlah", "kecamatan", "kelurahan", "kendala_kemudian", "laporan_id", "layanan", "nama_pada_rekening", "nik", "nomor_rekening", "no", "perbaikan_id"].sort());
  const g = (await gelombang(db)).rows[0];
  assert.equal(g.tahun, 2027);
  assert.equal(g.terkunci, false);
  assert.equal(g.dikunci_at, null);
  assert.equal(g.dikunci_oleh, "");
  assert.equal(g.dibuat_oleh, "");
  assert.ok(g.dibuat_at);
  const l = (await lapor(db)).rows[0];
  const b = (await baris(db, g.id, l.id)).rows[0];
  assert.equal(b.kelurahan, "");
  assert.equal(b.kendala_kemudian, "");
  assert.equal(String(b.jumlah), "400000");   // bigint (Number atau BigInt tergantung PGlite)
  assert.ok(b.dibuat_at);
});

test("GELOMBANG: satu nomor ke-N per (tahun, bulan); bulan lain/tahun lain boleh; ke > 0; bulan hanya 12 nama resmi", opsi, async () => {
  const db = await siapkan();
  await gelombang(db, { ke: 1 });
  await assert.rejects(gelombang(db, { ke: 1 }), /retur_perbaikan_tahun_bulan_ke_key|duplicate|unique/i);
  await gelombang(db, { ke: 2 });
  await gelombang(db, { ke: 1, bulan: "MARET" });
  await gelombang(db, { ke: 1, tahun: 2028 });
  await assert.rejects(gelombang(db, { ke: 0 }), /check/i);
  await assert.rejects(gelombang(db, { ke: -1 }), /check/i);
  await assert.rejects(gelombang(db, { ke: null }), /null value|not-null/i);
  for (const b of ["Februari", "FEB", "", "FEBRUARY"]) await assert.rejects(gelombang(db, { ke: 9, bulan: b }), /check/i, b);
});

test("GELOMBANG: status kunci dan waktu kunci selalu sejalan (terkunci <=> dikunci_at terisi)", opsi, async () => {
  const db = await siapkan();
  await assert.rejects(gelombang(db, { ke: 1, terkunci: true }), /retur_perbaikan_kunci_konsisten/);
  await assert.rejects(gelombang(db, { ke: 2, terkunci: false, dikunci_at: "2027-02-10T00:00:00Z" }), /retur_perbaikan_kunci_konsisten/);
  await gelombang(db, { ke: 3, terkunci: true, dikunci_at: "2027-02-10T00:00:00Z", dikunci_oleh: "admin" });
  const g = (await gelombang(db, { ke: 4 })).rows[0];
  await db.query("update retur_perbaikan set terkunci = true, dikunci_at = now(), dikunci_oleh = 'admin' where id = $1", [g.id]);
  await assert.rejects(db.query("update retur_perbaikan set terkunci = false where id = $1", [g.id]), /retur_perbaikan_kunci_konsisten/);   // tidak bisa "buka kunci" setengah jalan
  await assert.rejects(db.query("update retur_perbaikan set dikunci_at = null where id = $1", [g.id]), /retur_perbaikan_kunci_konsisten/);
});

test("DAFTAR BEKU: isian wajib tidak boleh kosong; NIK 16 digit; jumlah > 0; no > 0", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  const l = (await lapor(db)).rows[0];
  for (const k of ["nama_pada_rekening", "layanan", "nomor_rekening", "kecamatan"]) {
    await assert.rejects(baris(db, g.id, l.id, { [k]: "" }), /check/i, k);
    await assert.rejects(baris(db, g.id, l.id, { [k]: null }), /null value|not-null/i, k);
  }
  for (const nik of ["", "999000000000001", "99900000000000011", "99900000000000AB", "9990000000000001\n"]) {
    await assert.rejects(baris(db, g.id, l.id, { nik }), /check/i, JSON.stringify(nik));
  }
  for (const j of [0, -1]) await assert.rejects(baris(db, g.id, l.id, { jumlah: j }), /check/i, "jumlah " + j);
  await assert.rejects(baris(db, g.id, l.id, { jumlah: null }), /null value|not-null/i);
  await assert.rejects(baris(db, g.id, l.id, { no: 0 }), /check/i);
  assert.equal(await jumlah(db, "retur_perbaikan_baris"), 0);
  await baris(db, g.id, l.id, { kelurahan: "AMPLAS", kendala_kemudian: "REKENING DALAM STATUS DORMAN", jumlah: 600000 });
});

test("DAFTAR BEKU: satu laporan hanya sekali per gelombang, tetapi boleh ada di gelombang lain (diproses ulang setelah KENDALA)", opsi, async () => {
  const db = await siapkan();
  const g1 = (await gelombang(db, { ke: 1 })).rows[0];
  const g2 = (await gelombang(db, { ke: 2 })).rows[0];
  const a = (await lapor(db)).rows[0];
  const b = (await lapor(db, { nik: NIK2, nama_penerima: "WARGA DUA" })).rows[0];
  await baris(db, g1.id, a.id);
  await assert.rejects(baris(db, g1.id, a.id, { no: 2 }), /retur_perbaikan_baris_perbaikan_id_laporan_id_key|duplicate|unique/i);
  await baris(db, g1.id, b.id, { no: 2, nik: NIK2 });
  await baris(db, g2.id, a.id);   // laporan yang sama di gelombang berikutnya
  assert.equal(await jumlah(db, "retur_perbaikan_baris"), 3);
});

test("DAFTAR BEKU tidak terhapus diam-diam: gelombang atau laporan yang sudah punya baris TIDAK bisa dihapus (RESTRICT); setelah baris dilepas baru bisa", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  const l = (await lapor(db)).rows[0];
  const b = (await baris(db, g.id, l.id)).rows[0];
  await assert.rejects(db.query("delete from retur_perbaikan where id = $1", [g.id]), /foreign key|violates/i);
  await assert.rejects(db.query("delete from lapor_retur where id = $1", [l.id]), /foreign key|violates/i);
  assert.equal(await jumlah(db, "retur_perbaikan"), 1);
  assert.equal(await jumlah(db, "lapor_retur"), 1);
  await db.query("delete from retur_perbaikan_baris where id = $1", [b.id]);
  await db.query("delete from retur_perbaikan where id = $1", [g.id]);   // gelombang kosong boleh dihapus
  await db.query("delete from lapor_retur where id = $1", [l.id]);
  assert.equal(await jumlah(db, "retur_perbaikan"), 0);
  assert.equal(await jumlah(db, "lapor_retur"), 0);
});

test("gelombang yang masih ditunjuk laporan (perbaikan_id) tidak bisa dihapus; baris daftar beku harus menunjuk gelombang dan laporan yang ada", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  const l = (await lapor(db)).rows[0];
  await ubahStatus(db, l.id, "status = 'DIPROSES', perbaikan_id = $2, perbaikan_ke = $3", [g.id, g.ke]);
  await assert.rejects(db.query("delete from retur_perbaikan where id = $1", [g.id]), /foreign key|violates/i);
  await ubahStatus(db, l.id, "status = 'DIUSULKAN', perbaikan_id = null, perbaikan_ke = null");   // pelepasan (Batalkan Proses)
  await db.query("delete from retur_perbaikan where id = $1", [g.id]);
  const g2 = (await gelombang(db, { ke: 2 })).rows[0];
  await assert.rejects(baris(db, 999999, l.id), /foreign key/i);
  await assert.rejects(baris(db, g2.id, 999999), /foreign key/i);
});

test("LAPORAN: perbaikan_id dan perbaikan_ke selalu terisi bersamaan atau kosong bersamaan", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  const l = (await lapor(db)).rows[0];
  await assert.rejects(ubahStatus(db, l.id, "perbaikan_id = $2", [g.id]), /lapor_retur_perbaikan_konsisten/);
  await assert.rejects(ubahStatus(db, l.id, "perbaikan_ke = 1"), /lapor_retur_perbaikan_konsisten/);
  await assert.rejects(lapor(db, { nik: NIK2, perbaikan_ke: 2 }), /lapor_retur_perbaikan_konsisten/);
  await ubahStatus(db, l.id, "perbaikan_id = $2, perbaikan_ke = $3", [g.id, g.ke]);   // keduanya terisi: boleh
  await ubahStatus(db, l.id, "perbaikan_id = null, perbaikan_ke = null");
});

test("LAPORAN: DIPROSES dan SUDAH DIBAYARKAN wajib terhubung ke gelombang; DIUSULKAN, KENDALA, DIBATALKAN boleh tanpa gelombang", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  for (const st of ["DIPROSES", "SUDAH DIBAYARKAN"]) {
    const l = (await lapor(db, { nik: st === "DIPROSES" ? NIK1 : NIK2 })).rows[0];
    await assert.rejects(ubahStatus(db, l.id, "status = $2", [st]), /lapor_retur_proses_perlu_gelombang/, st);
    await assert.rejects(lapor(db, { nik: NIK3, status: st }), /lapor_retur_proses_perlu_gelombang/, "insert " + st);
    await ubahStatus(db, l.id, "status = $2, perbaikan_id = $3, perbaikan_ke = $4", [st, g.id, g.ke]);
    assert.equal((await db.query("select status from lapor_retur where id = $1", [l.id])).rows[0].status, st);
  }
  const x = (await lapor(db, { nik: NIK3, bulan: "MARET" })).rows[0];
  await ubahStatus(db, x.id, "status = 'KENDALA', kendala = 'BERKAS TIDAK SESUAI'");   // kendala sebelum diproses: tanpa gelombang
  await ubahStatus(db, x.id, "status = 'DIBATALKAN'");
});

test("LAPORAN: KENDALA wajib punya alasan kendala (baik dari DIUSULKAN maupun dari DIPROSES yang tetap terhubung ke gelombang)", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  const l = (await lapor(db)).rows[0];
  await assert.rejects(ubahStatus(db, l.id, "status = 'KENDALA'"), /lapor_retur_kendala_wajib/);
  await assert.rejects(ubahStatus(db, l.id, "status = 'KENDALA', kendala = ''"), /lapor_retur_kendala_wajib/);
  await assert.rejects(lapor(db, { nik: NIK2, status: "KENDALA" }), /lapor_retur_kendala_wajib/);
  await ubahStatus(db, l.id, "status = 'DIPROSES', perbaikan_id = $2, perbaikan_ke = $3", [g.id, g.ke]);
  await assert.rejects(ubahStatus(db, l.id, "status = 'KENDALA'"), /lapor_retur_kendala_wajib/);
  await ubahStatus(db, l.id, "status = 'KENDALA', kendala = 'REKENING DALAM STATUS DORMAN'");
  const r = (await db.query("select status, kendala, perbaikan_id, perbaikan_ke from lapor_retur where id = $1", [l.id])).rows[0];
  assert.equal(r.kendala, "REKENING DALAM STATUS DORMAN");
  assert.equal(r.perbaikan_id, g.id);   // jejak gelombang asal dipertahankan selama KENDALA
  assert.equal(r.perbaikan_ke, 1);
});

test("SIKLUS LENGKAP yang dipakai server berjalan lancar di bawah semua batasan: DIUSULKAN -> DIPROSES -> KENDALA -> DIUSULKAN -> DIPROSES (gelombang baru) -> SUDAH DIBAYARKAN", opsi, async () => {
  const db = await siapkan();
  const g1 = (await gelombang(db, { ke: 1 })).rows[0];
  const g2 = (await gelombang(db, { ke: 2 })).rows[0];
  const l = (await lapor(db)).rows[0];
  await ubahStatus(db, l.id, "status = 'DIPROSES', perbaikan_id = $2, perbaikan_ke = $3, sebelum_nomor_rekening = '99900000000001', sebelum_nama_rekening = 'WARGA SATU', status_oleh = 'admin', status_at = now()", [g1.id, g1.ke]);
  await baris(db, g1.id, l.id);
  await ubahStatus(db, l.id, "status = 'KENDALA', kendala = 'NAMA DI REKENING BERBEDA', catatan_admin = 'cek ke bank', status_oleh = 'admin', status_at = now()");
  await db.query("update retur_perbaikan_baris set kendala_kemudian = 'NAMA DI REKENING BERBEDA' where laporan_id = $1", [l.id]);
  await ubahStatus(db, l.id, "status = 'DIUSULKAN', kendala = '', perbaikan_id = null, perbaikan_ke = null, sebelum_nomor_rekening = null, sebelum_nama_rekening = null");   // pelapor memperbarui
  await ubahStatus(db, l.id, "status = 'DIPROSES', perbaikan_id = $2, perbaikan_ke = $3", [g2.id, g2.ke]);
  await baris(db, g2.id, l.id, { nomor_rekening: "99900000000002" });
  await ubahStatus(db, l.id, "status = 'SUDAH DIBAYARKAN'");
  const r = (await db.query("select status, perbaikan_ke from lapor_retur where id = $1", [l.id])).rows[0];
  assert.deepEqual([r.status, r.perbaikan_ke], ["SUDAH DIBAYARKAN", 2]);
  // riwayat gelombang lama tetap: baris di gelombang 1 masih ada dan bertanda kendala
  const lama = (await db.query("select kendala_kemudian from retur_perbaikan_baris where perbaikan_id = $1", [g1.id])).rows;
  assert.deepEqual(lama.map((x) => x.kendala_kemudian), ["NAMA DI REKENING BERBEDA"]);
  // satu laporan aktif per NIK per bulan tetap berlaku dengan status-status baru
  await assert.rejects(lapor(db), /unique|duplicate/i);
});

test("nilai rekening SEBELUM diproses: NULL (tidak diubah) berbeda dari teks kosong; catatan_admin dan status_oleh punya nilai bawaan kosong", opsi, async () => {
  const db = await siapkan();
  const a = (await lapor(db)).rows[0];
  const b = (await lapor(db, { nik: NIK2 })).rows[0];
  await ubahStatus(db, a.id, "sebelum_nomor_rekening = null, sebelum_nama_rekening = 'WARGA SATU'");
  await ubahStatus(db, b.id, "sebelum_nomor_rekening = '', sebelum_nama_rekening = ''");
  const ra = (await db.query("select sebelum_nomor_rekening n, sebelum_nama_rekening m from lapor_retur where id = $1", [a.id])).rows[0];
  const rb = (await db.query("select sebelum_nomor_rekening n, sebelum_nama_rekening m from lapor_retur where id = $1", [b.id])).rows[0];
  assert.deepEqual([ra.n, ra.m], [null, "WARGA SATU"]);
  assert.deepEqual([rb.n, rb.m], ["", ""]);
  await assert.rejects(ubahStatus(db, a.id, "catatan_admin = null"), /null value|not-null/i);
  await assert.rejects(ubahStatus(db, a.id, "kendala = null"), /null value|not-null/i);
  await assert.rejects(ubahStatus(db, a.id, "status_oleh = null"), /null value|not-null/i);
});

test("LOG: 9 aksi dikenal (4 lama + 5 baru); selain itu ditolak; baris log lama tetap ada dan log tetap ikut terhapus bersama laporannya", opsi, async () => {
  const db = await siapkan();
  const l = (await lapor(db)).rows[0];
  const log = (aksi) => db.query("insert into lapor_retur_log (laporan_id, username, aksi) values ($1,'admin',$2)", [l.id, aksi]);
  for (const a of ["LAPOR", "UBAH", "BATAL", "STATUS", "PROSES", "BAYAR", "KENDALA", "BATAL_PROSES", "PERBARUI"]) await log(a);
  for (const a of ["HAPUS", "proses", "", "BATAL PROSES", "SELESAI"]) await assert.rejects(log(a), /check/i, JSON.stringify(a));
  assert.equal(await jumlah(db, "lapor_retur_log"), 9);
  await db.query("delete from lapor_retur where id = $1", [l.id]);
  assert.equal(await jumlah(db, "lapor_retur_log"), 0);
});

test("akun dihapus tidak menghalangi: dibuat_oleh_akun_id gelombang menjadi NULL, nama pembuat (teks) tetap", opsi, async () => {
  const db = await siapkan();
  const akun = (await db.query("insert into akun (username) values ('admin_uji') returning id")).rows[0].id;
  await gelombang(db, { dibuat_oleh_akun_id: akun, dibuat_oleh: "admin_uji" });
  await db.query("delete from akun where id = $1", [akun]);
  const g = (await db.query("select dibuat_oleh_akun_id, dibuat_oleh from retur_perbaikan")).rows[0];
  assert.equal(g.dibuat_oleh_akun_id, null);
  assert.equal(g.dibuat_oleh, "admin_uji");
});

test("foreign key persis seperti rencana: RESTRICT untuk daftar beku dan tautan laporan->gelombang, SET NULL ke akun, dan TIDAK ADA tautan ke retur_bulan*", opsi, async () => {
  const db = await siapkan();
  const fk = await db.query(`
    select conrelid::regclass::text as dari, confrelid::regclass::text as ke, confdeltype::text as aksi from pg_constraint
    where contype = 'f' and conrelid in ('public.retur_perbaikan'::regclass, 'public.retur_perbaikan_baris'::regclass, 'public.lapor_retur'::regclass)
    `);
  assert.deepEqual(fk.rows.map((r) => `${r.dari}->${r.ke}:${r.aksi}`).sort(), [
    "lapor_retur->akun:n",
    "lapor_retur->retur_perbaikan:r",
    "retur_perbaikan->akun:n",
    "retur_perbaikan_baris->lapor_retur:r",
    "retur_perbaikan_baris->retur_perbaikan:r",
  ].sort());
});

test("indeks yang dijanjikan ada dan benar; indeks unik (perbaikan_id, laporan_id) sudah menutup pencarian per gelombang", opsi, async () => {
  const db = await siapkan();
  const idx = async (nama) => ((await db.query("select indexdef from pg_indexes where schemaname = 'public' and indexname = $1", [nama])).rows[0] || {}).indexdef || "";
  assert.match(await idx("lapor_retur_bulan_status_idx"), /ON public\.lapor_retur USING btree \(tahun, bulan, status\)/);
  assert.match(await idx("lapor_retur_perbaikan_idx"), /\(perbaikan_id\) WHERE \(perbaikan_id IS NOT NULL\)/);
  assert.match(await idx("retur_perbaikan_baris_laporan_idx"), /ON public\.retur_perbaikan_baris USING btree \(laporan_id\)/);
  assert.match(await idx("retur_perbaikan_baris_perbaikan_id_laporan_id_key"), /UNIQUE.*\(perbaikan_id, laporan_id\)/);
  assert.match(await idx("retur_perbaikan_tahun_bulan_ke_key"), /UNIQUE.*\(tahun, bulan, ke\)/);
  assert.match(await idx("lapor_retur_aktif_uniq"), /status <> 'DIBATALKAN'/);   // indeks lama tidak terganggu
});

test("anon/authenticated tidak punya hak apa pun pada tabel baru maupun lama; RLS aktif di keempat tabel", opsi, async () => {
  const db = await siapkan();
  for (const tabel of ["retur_perbaikan", "retur_perbaikan_baris", "lapor_retur", "lapor_retur_log"]) {
    for (const peran of ["anon", "authenticated"]) {
      const h = await db.query("select has_table_privilege($1, $2, 'select,insert,update,delete') as ada", [peran, "public." + tabel]);
      assert.equal(h.rows[0].ada, false, peran + " " + tabel);
    }
    const r = await db.query("select relrowsecurity from pg_class where oid = $1::regclass", ["public." + tabel]);
    assert.equal(r.rows[0].relrowsecurity, true, tabel);
  }
});

test("IDEMPOTEN: dijalankan ulang (berkali-kali) dengan data di semua tabel tidak mengubah apa pun dan tidak galat", opsi, async () => {
  const db = await siapkan();
  const g = (await gelombang(db)).rows[0];
  const l = (await lapor(db)).rows[0];
  await ubahStatus(db, l.id, "status = 'DIPROSES', perbaikan_id = $2, perbaikan_ke = $3", [g.id, g.ke]);
  await baris(db, g.id, l.id);
  await db.query("insert into lapor_retur_log (laporan_id, aksi) values ($1, 'PROSES')", [l.id]);
  const foto = async () => JSON.stringify({
    n: [await jumlah(db, "retur_perbaikan"), await jumlah(db, "retur_perbaikan_baris"), await jumlah(db, "lapor_retur"), await jumlah(db, "lapor_retur_log")],
    kon: (await db.query("select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2")).rows,
    idx: (await db.query("select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1")).rows,
    kol: (await db.query("select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2")).rows,
    lap: (await db.query("select * from lapor_retur")).rows,
  }, (k, v) => (typeof v === "bigint" ? String(v) : v));
  const sebelum = await foto();
  await db.exec(SQL);
  await db.exec(SQL);
  assert.equal(await foto(), sebelum);
});

test("HANYA MENAMBAH: tabel lama kehilangan nol kolom dan hanya bertambah 7 kolom; tabel baru hanya 2; tidak ada tabel lain muncul", opsi, async () => {
  const lama = await dasar();
  const kolomLama = await kolom(lama, "lapor_retur");
  const kolomLogLama = await kolom(lama, "lapor_retur_log");
  const db = await siapkan();
  const kolomBaru = await kolom(db, "lapor_retur");
  for (const k of kolomLama) assert.ok(kolomBaru.includes(k), "kolom lama hilang: " + k);
  assert.deepEqual(kolomBaru.filter((k) => !kolomLama.includes(k)).sort(),
    ["catatan_admin", "kendala", "perbaikan_id", "sebelum_nama_rekening", "sebelum_nomor_rekening", "status_at", "status_oleh"]);
  assert.deepEqual(await kolom(db, "lapor_retur_log"), kolomLogLama);   // tabel log: kolom tidak berubah
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public'");
  assert.deepEqual(t.rows.map((r) => r.table_name).sort(), ["akun", "lapor_retur", "lapor_retur_log", "retur_perbaikan", "retur_perbaikan_baris"].sort());
});

test("nama tabel baru TIDAK bentrok dengan tabel modul Retur lama yang sudah dihapus (retur_proses, retur_laporan, dst.)", () => {
  const lama = baca("20261031120000_hapus_tabel_retur_terintegrasi.sql");
  const namaLama = [...lama.matchAll(/drop table if exists public\.(\w+)/g)].map((m) => m[1]);
  assert.ok(namaLama.includes("retur_proses") && namaLama.includes("retur_laporan"), "daftar tabel lama terbaca");
  const namaBaru = [...SQL.matchAll(/create (?:unique )?(?:table|index) if not exists (?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.equal(namaBaru.length, 5, "2 tabel + 3 indeks");
  for (const n of namaBaru) assert.ok(!namaLama.includes(n), n + " bentrok dengan tabel lama");
  // objek lama dari migrasi 20261011... (termasuk indeks ix_retur_*) tidak boleh dipakai ulang namanya
  const sumberLama = baca("20261011100000_retur_terintegrasi.sql");
  const objekLama = [...sumberLama.matchAll(/create (?:unique )?(?:table|index) if not exists (\w+)/g)].map((m) => m[1]);
  for (const n of namaBaru) assert.ok(!objekLama.includes(n), n + " memakai nama objek lama");
});

test("petunjuk PEMBATALAN di kepala migrasi benar-benar bisa dijalankan dan mengembalikan skema ke keadaan sebelum migrasi (selama belum berisi data)", opsi, async () => {
  const lama = await dasar();
  const kolomLama = await kolom(lama, "lapor_retur");
  const db = await siapkan();
  const awal = SQL.indexOf("-- Membatalkan");
  const akhir = SQL.indexOf("--   (batasan aksi", awal);
  assert.ok(awal > 0 && akhir > awal, "petunjuk pembatalan ditemukan");
  const perintah = SQL.slice(awal, akhir).split("\n").slice(1).map((b) => b.replace(/^--\s{0,3}/, "")).join("\n");
  assert.match(perintah, /drop table public\.retur_perbaikan_baris, public\.retur_perbaikan;/);
  await db.exec(perintah);
  assert.deepEqual(await kolom(db, "lapor_retur"), kolomLama);
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public'");
  assert.deepEqual(t.rows.map((r) => r.table_name).sort(), ["akun", "lapor_retur", "lapor_retur_log"]);
  // laporan tetap bisa ditulis seperti semula
  await lapor(db);
  await db.exec(SQL);   // dan migrasi bisa diterapkan lagi
  assert.equal(await jumlah(db, "lapor_retur"), 1);
});
