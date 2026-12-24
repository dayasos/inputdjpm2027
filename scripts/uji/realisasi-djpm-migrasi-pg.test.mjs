// Migrasi Realisasi DJPM di atas Postgres SUNGGUHAN (PGlite). Rencana: plans/plan-realisasi.md (Tahap A1, bagian 6.1).
// PGlite bukan dependensi repo: set PGLITE_DIR ke folder paketnya (node_modules/@electric-sql/pglite), atau uji ini dilewati.
// Data di sini REKAAN (WARGA SATU..., NIK/rekening berpola 9990...); jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/realisasi-djpm-migrasi-pg.test.mjs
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
const NAMA_MIGRASI = "20261224140000_realisasi_djpm.sql";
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

const NIK1 = "9990000000000001", NIK2 = "9990000000000002";
const sisip = (db, tabel, d) => {
  const k = Object.keys(d);
  return db.query(`insert into ${tabel} (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1))}) returning *`, Object.values(d));
};
const kepala = (db, isi = {}) => sisip(db, "realisasi_djpm", {
  bulan: "OKTOBER", layanan: "BILAL JENAZAH", tanggal_cair: "2027-10-23", total_terbaca: 800000, jumlah_baris: 2, ...isi,
});
/** Baris COCOK lengkap secara bawaan; ubah sebagian lewat `isi`. */
const baris = (db, realisasiId, isi = {}) => sisip(db, "realisasi_djpm_baris", {
  realisasi_id: realisasiId, urutan: 1, nomor_rekening: "99900000000001", nama_bank: "WARGA SATU", jumlah: 400000, hasil: "COCOK",
  data_detail_id: 101, penerima_id: 201, nik: NIK1, nama: "WARGA SATU", layanan_penerima: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", ...isi,
});
/** Baris TIDAK DITEMUKAN: tanpa data penerima sama sekali. */
const barisHilang = (db, realisasiId, isi = {}) => sisip(db, "realisasi_djpm_baris", {
  realisasi_id: realisasiId, urutan: 2, nomor_rekening: "10001020227884", nama_bank: "DINSOS MEDAN/RETUR 4 REK", jumlah: 1600000, hasil: "TIDAK DITEMUKAN", ...isi,
});
const kolom = async (db, tabel) => (await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [tabel])).rows.map((r) => r.column_name).sort();
const jumlah = async (db, tabel) => (await db.query(`select count(*)::int n from ${tabel}`)).rows[0].n;

test("struktur tabel: kolom persis rencana dan nilai bawaan (tahun 2027, nama berkas/oleh kosong, tanda false)", opsi, async () => {
  const db = await siapkan();
  assert.deepEqual(await kolom(db, "realisasi_djpm"),
    ["bulan", "dibuat_at", "dibuat_oleh", "dibuat_oleh_akun_id", "id", "jumlah_baris", "layanan", "nama_berkas", "tahun", "tanggal_cair", "total_berkas", "total_terbaca"].sort());
  assert.deepEqual(await kolom(db, "realisasi_djpm_baris"),
    ["beda_tarif", "data_detail_id", "ganda_di_berkas", "hasil", "id", "jumlah", "kecamatan", "kelurahan", "layanan_penerima", "nama", "nama_bank",
      "nama_berbeda", "nik", "nomor_rekening", "penerima_id", "realisasi_id", "urutan", "dari_usulan"].sort());
  const k = (await kepala(db)).rows[0];
  assert.equal(k.tahun, 2027);
  assert.equal(k.nama_berkas, "");
  assert.equal(k.dibuat_oleh, "");
  assert.equal(k.total_berkas, null);
  assert.equal(k.dibuat_oleh_akun_id, null);
  assert.ok(k.dibuat_at);
  assert.equal(String(k.tanggal_cair.toISOString ? k.tanggal_cair.toISOString().slice(0, 10) : k.tanggal_cair), "2027-10-23");
  const b = (await barisHilang(db, k.id)).rows[0];
  assert.deepEqual([b.nik, b.nama, b.layanan_penerima, b.kecamatan, b.kelurahan], ["", "", "", "", ""]);
  assert.deepEqual([b.ganda_di_berkas, b.beda_tarif, b.nama_berbeda, b.dari_usulan], [false, false, false, false]);
  assert.equal(b.data_detail_id, null);
  assert.equal(b.penerima_id, null);
  assert.equal(String(b.jumlah), "1600000");   // bigint (Number atau BigInt tergantung PGlite)
});

test("KEPALA: satu realisasi per (tahun, bulan, layanan); bulan/layanan/tahun lain boleh; bulan hanya 12 nama resmi", opsi, async () => {
  const db = await siapkan();
  await kepala(db);
  await assert.rejects(kepala(db), /realisasi_djpm_tahun_bulan_layanan_key|duplicate|unique/i);
  await kepala(db, { layanan: "IMAM MASJID" });
  await kepala(db, { bulan: "NOVEMBER" });
  await kepala(db, { tahun: 2028 });
  assert.equal(await jumlah(db, "realisasi_djpm"), 4);
  for (const b of ["Oktober", "OKT", "", "OCTOBER"]) await assert.rejects(kepala(db, { bulan: b, layanan: "X" + b }), /check/i, JSON.stringify(b));
  await assert.rejects(kepala(db, { bulan: null, layanan: "Y" }), /null value|not-null/i);
});

test("KEPALA: isian wajib (layanan tidak kosong, tanggal cair wajib), total dan jumlah baris harus > 0", opsi, async () => {
  const db = await siapkan();
  await assert.rejects(kepala(db, { layanan: "" }), /check/i);
  await assert.rejects(kepala(db, { layanan: null }), /null value|not-null/i);
  await assert.rejects(kepala(db, { tanggal_cair: null }), /null value|not-null/i);
  await assert.rejects(kepala(db, { tanggal_cair: "2027-02-30" }), /out of range|invalid/i);
  for (const t of [0, -1]) await assert.rejects(kepala(db, { total_terbaca: t }), /check/i, "total_terbaca " + t);
  for (const t of [0, -1]) await assert.rejects(kepala(db, { jumlah_baris: t }), /check/i, "jumlah_baris " + t);
  await assert.rejects(kepala(db, { total_terbaca: null }), /null value|not-null/i);
  await assert.rejects(kepala(db, { jumlah_baris: null }), /null value|not-null/i);
  await assert.rejects(kepala(db, { total_berkas: 0, total_terbaca: 1 }), /check/i);
  assert.equal(await jumlah(db, "realisasi_djpm"), 0);
});

test("R2 PEMERIKSA TOTAL dijaga database: total_berkas (bila ada) harus SAMA dengan total_terbaca; kosong = berkas tanpa baris total", opsi, async () => {
  const db = await siapkan();
  const a = (await kepala(db, { total_berkas: 800000, total_terbaca: 800000 })).rows[0];
  assert.equal(String(a.total_berkas), "800000");
  await kepala(db, { layanan: "IMAM MASJID" });   // total_berkas null: boleh (server meminta konfirmasi)
  await assert.rejects(kepala(db, { layanan: "KHATIB JUMAT", total_berkas: 900000, total_terbaca: 800000 }), /realisasi_djpm_total_sama/);
  await assert.rejects(kepala(db, { layanan: "KHATIB JUMAT", total_berkas: 700000, total_terbaca: 800000 }), /realisasi_djpm_total_sama/);
  // Mengubah salah satu angka sesudah tersimpan juga ditolak (tidak bisa "menyamakan" diam-diam ke angka lain).
  await assert.rejects(db.query("update realisasi_djpm set total_terbaca = 900000 where id = $1", [a.id]), /realisasi_djpm_total_sama/);
  await assert.rejects(db.query("update realisasi_djpm set total_berkas = 1 where id = $1", [a.id]), /realisasi_djpm_total_sama/);
  await db.query("update realisasi_djpm set total_berkas = 900000, total_terbaca = 900000 where id = $1", [a.id]);   // keduanya bersamaan: sah
  assert.equal(await jumlah(db, "realisasi_djpm"), 2);
});

test("BARIS: nomor rekening tidak kosong, jumlah > 0, urutan > 0, hasil hanya 3 nilai resmi", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  await assert.rejects(baris(db, k.id, { nomor_rekening: "" }), /check/i);
  await assert.rejects(baris(db, k.id, { nomor_rekening: null }), /null value|not-null/i);
  for (const j of [0, -1]) await assert.rejects(baris(db, k.id, { jumlah: j }), /check/i, "jumlah " + j);
  await assert.rejects(baris(db, k.id, { jumlah: null }), /null value|not-null/i);
  for (const u of [0, -1]) await assert.rejects(baris(db, k.id, { urutan: u }), /check/i, "urutan " + u);
  await assert.rejects(baris(db, k.id, { urutan: null }), /null value|not-null/i);
  for (const h of ["cocok", "COCOK ", "NAMA BERBEDA", "", "SALAH"]) await assert.rejects(baris(db, k.id, { hasil: h }), /check/i, JSON.stringify(h));
  await assert.rejects(baris(db, k.id, { hasil: null }), /null value|not-null/i);
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 0);
  await baris(db, k.id);
  await baris(db, k.id, { urutan: 2, hasil: "LAYANAN BERBEDA", layanan_penerima: "GURU MAGHRIB MENGAJI", nomor_rekening: "99900000000002", nik: NIK2, nama: "WARGA DUA" });
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 2);
});

test("BARIS TIDAK DITEMUKAN: tidak boleh membawa data orang lain sedikit pun; tanda ganda/beda tarif boleh, tanda nama berbeda tidak", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  await barisHilang(db, k.id, { urutan: 5, ganda_di_berkas: true, beda_tarif: true });   // sah
  const isi = { data_detail_id: 1, penerima_id: 1, nik: NIK1, nama: "WARGA SATU", layanan_penerima: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", nama_berbeda: true, dari_usulan: true };
  let n = 10;
  for (const [nama, nilai] of Object.entries(isi)) {
    await assert.rejects(barisHilang(db, k.id, { urutan: n++, [nama]: nilai }), /realisasi_djpm_baris_tak_ditemukan_kosong/, nama);
  }
  await assert.rejects(barisHilang(db, k.id, { urutan: n++, ...isi }), /realisasi_djpm_baris_tak_ditemukan_kosong/);
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 1);
});

test("BARIS COCOK / LAYANAN BERBEDA: wajib memuat penerima lengkap (data_detail_id, NIK 16 digit, nama, layanan penerima)", opsi, async () => {
  const db = await siapkan();
  const k = (await kepala(db)).rows[0];
  let u = 1;
  for (const hasil of ["COCOK", "LAYANAN BERBEDA"]) {
    await assert.rejects(baris(db, k.id, { urutan: u++, hasil, data_detail_id: null }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " tanpa data_detail_id");
    for (const nik of ["", "999000000000001", "99900000000000011", "99900000000000AB", "9990000000000001\n", " 9990000000000001"]) {
      await assert.rejects(baris(db, k.id, { urutan: u++, hasil, nik }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " nik " + JSON.stringify(nik));
    }
    await assert.rejects(baris(db, k.id, { urutan: u++, hasil, nama: "" }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " tanpa nama");
    await assert.rejects(baris(db, k.id, { urutan: u++, hasil, layanan_penerima: "" }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " tanpa layanan penerima");
    await baris(db, k.id, { urutan: u++, hasil, nama_berbeda: true, ganda_di_berkas: true, beda_tarif: true, kecamatan: "", kelurahan: "" });   // sah; wilayah boleh kosong
    // R11: dikenali dari daftar Pembayaran -> data_detail_id/penerima_id boleh kosong, tetapi NIK/nama/layanan tetap wajib
    await baris(db, k.id, { urutan: u++, hasil, dari_usulan: true, data_detail_id: null, penerima_id: null });   // sah
    await assert.rejects(baris(db, k.id, { urutan: u++, hasil, dari_usulan: true, data_detail_id: null, nik: "123" }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " dari_usulan nik salah");
    await assert.rejects(baris(db, k.id, { urutan: u++, hasil, dari_usulan: true, data_detail_id: null, nama: "" }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " dari_usulan tanpa nama");
    await assert.rejects(baris(db, k.id, { urutan: u++, hasil, dari_usulan: true, data_detail_id: null, layanan_penerima: "" }), /realisasi_djpm_baris_dikenali_lengkap/, hasil + " dari_usulan tanpa layanan");
  }
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 4);
});

test("BARIS: urutan unik per realisasi (realisasi lain boleh sama); rekening yang sama boleh muncul lagi (ditandai ganda, bukan ditolak)", opsi, async () => {
  const db = await siapkan();
  const a = (await kepala(db)).rows[0];
  const b = (await kepala(db, { layanan: "IMAM MASJID" })).rows[0];
  await baris(db, a.id, { urutan: 1 });
  await assert.rejects(baris(db, a.id, { urutan: 1, nomor_rekening: "99900000000009" }), /realisasi_djpm_baris_realisasi_id_urutan_key|duplicate|unique/i);
  await baris(db, b.id, { urutan: 1 });   // realisasi lain: urutan 1 lagi sah, rekening sama sah
  await baris(db, a.id, { urutan: 2, ganda_di_berkas: true });   // rekening sama di urutan lain: sah
  await barisHilang(db, a.id, { urutan: 3, nomor_rekening: "99900000000001", ganda_di_berkas: true });
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 4);
});

test("GANTI (R5): hapus kepala menghapus barisnya (cascade); baris tidak bisa menunjuk realisasi yang tidak ada; realisasi lain tidak tersentuh", opsi, async () => {
  const db = await siapkan();
  const a = (await kepala(db)).rows[0];
  const b = (await kepala(db, { layanan: "IMAM MASJID" })).rows[0];
  await baris(db, a.id); await barisHilang(db, a.id);
  await baris(db, b.id);
  await assert.rejects(baris(db, 999999), /foreign key/i);
  await db.query("delete from realisasi_djpm where id = $1", [a.id]);
  assert.equal(await jumlah(db, "realisasi_djpm"), 1);
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 1);
  assert.equal((await db.query("select realisasi_id from realisasi_djpm_baris")).rows[0].realisasi_id, b.id);
});

test("GANTI dalam SATU transaksi: bila penulisan baris baru gagal di tengah, realisasi lama tetap utuh", opsi, async () => {
  const db = await siapkan();
  const lama = (await kepala(db, { total_berkas: 800000 })).rows[0];
  await baris(db, lama.id, { urutan: 1 }); await baris(db, lama.id, { urutan: 2, nomor_rekening: "99900000000002", nik: NIK2 });
  await assert.rejects(db.transaction(async (tx) => {
    await tx.query("delete from realisasi_djpm where tahun = 2027 and bulan = 'OKTOBER' and layanan = 'BILAL JENAZAH'");
    const baru = await tx.query("insert into realisasi_djpm (bulan, layanan, tanggal_cair, total_terbaca, jumlah_baris) values ('OKTOBER','BILAL JENAZAH','2027-10-30',400000,1) returning id");
    await tx.query("insert into realisasi_djpm_baris (realisasi_id, urutan, nomor_rekening, jumlah, hasil, nik) values ($1,1,'99900000000003',400000,'COCOK','salah')", [baru.rows[0].id]);
  }), /realisasi_djpm_baris_dikenali_lengkap/);
  assert.equal(await jumlah(db, "realisasi_djpm"), 1);
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 2);
  assert.equal((await db.query("select tanggal_cair::text t from realisasi_djpm")).rows[0].t, "2027-10-23");
});

test("akun dihapus: realisasi tetap ada, penautan akun jadi kosong, nama pengunggah (teks) tetap", opsi, async () => {
  const db = await siapkan();
  const akun = (await db.query("insert into akun (username) values ('admin_uji') returning id")).rows[0];
  const k = (await kepala(db, { dibuat_oleh_akun_id: akun.id, dibuat_oleh: "admin_uji" })).rows[0];
  assert.equal(k.dibuat_oleh_akun_id, akun.id);
  await db.query("delete from akun where id = $1", [akun.id]);
  const g = (await db.query("select * from realisasi_djpm where id = $1", [k.id])).rows[0];
  assert.equal(g.dibuat_oleh_akun_id, null);
  assert.equal(g.dibuat_oleh, "admin_uji");
});

test("foreign key persis rencana: kepala->akun SET NULL, baris->kepala CASCADE; TIDAK ADA tautan ke data_detail/penerima (salinan beku)", opsi, async () => {
  const db = await siapkan();
  const fk = await db.query(`
    select conrelid::regclass::text as dari, confrelid::regclass::text as ke, confdeltype::text as aksi from pg_constraint
    where contype = 'f' and conrelid in ('public.realisasi_djpm'::regclass, 'public.realisasi_djpm_baris'::regclass)`);
  assert.deepEqual(fk.rows.map((r) => `${r.dari}->${r.ke}:${r.aksi}`).sort(), ["realisasi_djpm->akun:n", "realisasi_djpm_baris->realisasi_djpm:c"].sort());
});

test("indeks: kunci unik kepala, kunci unik (realisasi_id, urutan) sebagai indeks pencarian, dan indeks NIK sebagian", opsi, async () => {
  const db = await siapkan();
  const idx = async (nama) => ((await db.query("select indexdef from pg_indexes where schemaname = 'public' and indexname = $1", [nama])).rows[0] || {}).indexdef || "";
  assert.match(await idx("realisasi_djpm_tahun_bulan_layanan_key"), /UNIQUE.*\(tahun, bulan, layanan\)/);
  assert.match(await idx("realisasi_djpm_baris_realisasi_id_urutan_key"), /UNIQUE.*\(realisasi_id, urutan\)/);
  assert.match(await idx("realisasi_djpm_baris_nik_idx"), /ON public\.realisasi_djpm_baris USING btree \(nik\) WHERE \(nik <> ''::text\)/);
  // pencarian per realisasi memakai indeks unik (bukan pemindaian tabel) walau tabel besar
  const k = (await kepala(db)).rows[0];
  await db.query(`insert into realisasi_djpm_baris (realisasi_id, urutan, nomor_rekening, jumlah, hasil)
                  select $1, g, '9990000' || g, 400000, 'TIDAK DITEMUKAN' from generate_series(1, 3000) g`, [k.id]);
  await db.exec("analyze realisasi_djpm_baris");
  const rencana = (await db.query("explain select * from realisasi_djpm_baris where realisasi_id = " + k.id + " and urutan = 5")).rows.map((r) => r["QUERY PLAN"]).join("\n");
  assert.match(rencana, /Index/i, rencana);
});

test("VOLUME nyata: satu bulan penuh (16 layanan x ±800 baris) tersimpan dan dijumlahkan benar", opsi, async () => {
  const db = await siapkan();
  for (let l = 1; l <= 16; l++) {
    const k = (await kepala(db, { layanan: "LAYANAN " + l, total_terbaca: 800 * 300000, jumlah_baris: 800, total_berkas: 800 * 300000 })).rows[0];
    await db.query(`insert into realisasi_djpm_baris (realisasi_id, urutan, nomor_rekening, jumlah, hasil)
                    select $1, g, 'R' || $2 || '-' || g, 300000, 'TIDAK DITEMUKAN' from generate_series(1, 800) g`, [k.id, l]);
  }
  assert.equal(await jumlah(db, "realisasi_djpm_baris"), 12800);
  const s = (await db.query("select sum(jumlah)::text t from realisasi_djpm_baris")).rows[0].t;
  assert.equal(s, String(12800 * 300000));
});

test("anon/authenticated tidak punya hak apa pun pada kedua tabel; RLS aktif", opsi, async () => {
  const db = await siapkan();
  for (const tabel of ["realisasi_djpm", "realisasi_djpm_baris"]) {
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
  const k = (await kepala(db, { total_berkas: 800000 })).rows[0];
  await baris(db, k.id); await barisHilang(db, k.id);
  const foto = async () => JSON.stringify({
    n: [await jumlah(db, "realisasi_djpm"), await jumlah(db, "realisasi_djpm_baris")],
    kon: (await db.query("select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2")).rows,
    idx: (await db.query("select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1")).rows,
    kol: (await db.query("select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2")).rows,
    isi: (await db.query("select * from realisasi_djpm_baris order by id")).rows,
  }, (kunci, v) => (typeof v === "bigint" ? String(v) : v));
  const sebelum = await foto();
  await db.exec(SQL);
  await db.exec(SQL);
  assert.equal(await foto(), sebelum);
});

test("HANYA MENAMBAH: tabel lama tidak berubah sama sekali; yang muncul hanya 2 tabel baru; tidak ada tabel/kolom lama yang dihapus", opsi, async () => {
  const db = await dasar();
  await db.exec("create table public.lapor_retur (id bigint primary key, nik text); insert into public.lapor_retur values (1, '9990000000000001');");
  await db.query("insert into akun (username) values ('admin_uji')");
  const fotoLama = async () => JSON.stringify({
    kol: (await db.query("select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' and table_name in ('akun','lapor_retur') order by 1, 2")).rows,
    akun: (await db.query("select username from akun")).rows, lap: (await db.query("select * from lapor_retur")).rows,
  });
  const sebelum = await fotoLama();
  await db.exec(SQL);
  assert.equal(await fotoLama(), sebelum);
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public'");
  assert.deepEqual(t.rows.map((r) => r.table_name).sort(), ["akun", "lapor_retur", "realisasi_djpm", "realisasi_djpm_baris"].sort());
});

test("nama tabel dan indeks baru TIDAK bentrok dengan objek di migrasi mana pun yang sudah ada", () => {
  const baru = [...SQL.matchAll(/create (?:unique )?(?:table|index) if not exists (?:public\.)?(\w+)/g)].map((m) => m[1]);
  assert.deepEqual(baru.sort(), ["realisasi_djpm", "realisasi_djpm_baris", "realisasi_djpm_baris_nik_idx"].sort());
  const lain = fs.readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql") && f !== NAMA_MIGRASI);
  assert.ok(lain.length > 20, "daftar migrasi lain terbaca");
  for (const f of lain) {
    const sumber = baca(f);
    const objek = [...sumber.matchAll(/create (?:unique )?(?:table|index|sequence) (?:if not exists )?(?:public\.)?(\w+)/gi)].map((m) => m[1]);
    for (const n of baru) assert.ok(!objek.includes(n), `${n} sudah dipakai di ${f}`);
  }
  // versi migrasi lebih baru dari yang terakhir diterapkan di produksi (Proses Retur, 20261224004935 di produksi / 20261224120000 di berkas)
  const semua = fs.readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  // (bukan lagi "yang terakhir": migrasi sesudahnya, mis. 20261224150000_lapor_retur_nama_rekening, independen dari tabel Realisasi)
  assert.ok(semua.indexOf(NAMA_MIGRASI) > semua.indexOf("20261224120000_proses_retur.sql"), "migrasi ini harus berurutan SESUDAH Proses Retur");
});

test("petunjuk PEMBATALAN di kepala migrasi benar-benar bisa dijalankan dan mengembalikan skema ke keadaan sebelum migrasi (selama kosong)", opsi, async () => {
  const db = await siapkan();
  const awal = SQL.indexOf("-- Membatalkan");
  assert.ok(awal > 0, "petunjuk pembatalan ditemukan");
  const akhir = SQL.indexOf("\n\n", awal);   // petunjuk berakhir pada baris kosong pertama
  const perintah = SQL.slice(awal, akhir).split("\n").slice(1).map((b) => b.replace(/^--\s{0,3}/, "")).join("\n");
  assert.match(perintah, /^drop table public\.realisasi_djpm_baris, public\.realisasi_djpm;$/);
  await db.exec(perintah);
  const t = await db.query("select table_name from information_schema.tables where table_schema = 'public'");
  assert.deepEqual(t.rows.map((r) => r.table_name), ["akun"]);
  await db.exec(SQL);   // migrasi bisa diterapkan lagi
  assert.equal(await jumlah(db, "realisasi_djpm"), 0);
});
