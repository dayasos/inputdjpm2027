// Tools Pembayaran di Postgres SUNGGUHAN (PGlite): buatBatchPembayaran menyimpan baris lewat unnest per potongan (21 Des 2026; dulu satu
// INSERT per baris -> "CPU Time exceeded"/HTTP 546 untuk ±13 ribu data). Data KARANGAN.
// Jalankan: node --test scripts/uji/server-pembayaran-pg.test.mjs   (butuh @electric-sql/pglite; tanpa itu DILEWATI)
// Opsional: DJPM_EXCELJS_DIR=<folder berisi node_modules/exceljs> -> juga membandingkan BYTE .xlsx susunan browser (public/js/app-pembayaran-excel.js)
// dengan acuan server unduhExcelBatch memakai exceljs ASLI (tanpa variabel itu, bagian tersebut DILEWATI).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PGlite = await muatPglite();
const lewati = PGlite ? false : "PGlite tidak tersedia";
if (!PGlite) console.log("DILEWATI: " + lewati);
const PB = PGlite ? await muatServerPg("supabase/functions/api/domains/pembayaran.ts") : null;
const opsi = { skip: lewati };

const UTAMA = "00000000-0000-4000-8000-000000000001";
globalThis.__ujiSesi = { "T-UTAMA": { role: "UTAMA", akunId: UTAMA, username: "admin" }, "T-KEC": { role: "KECAMATAN", akunId: UTAMA, username: "kec" } };

// [id, tahun, nama, nik, layanan, kecamatan, kelurahan, nomor_rekening, umur, status]
const DATA = [
  [1, 2027, "ABDULLAH, S. SI", "1271000000000001", "BILAL JENAZAH", "MEDAN KOTA", "PASAR BARU", "1250000001", 40, "AKTIF"],
  [2, 2027, "O'NEIL \"KUTIP\"", "1271000000000002", "BILAL JENAZAH", null, null, "1250000002", 65, "AKTIF"],
  [3, 2027, "NULL", "1271000000000003", "GURU MAGHRIB MENGAJI", "MEDAN BARU", "TITI RANTAI", null, 64, "AKTIF"],
  [4, 2027, "MIRING\\BALIK {X}", "1271000000000004", "PENGGALI KUBUR", "MEDAN KOTA", "PASAR BARU", "1250000004", 70, "aktif kembali"],
  [5, 2027, "Ñ ÜNÏCÖDÉ, 漢字", "1271000000000005", "IMAM MASJID", "MEDAN KOTA", "", "", 30, "AKTIF"],
  [6, 2027, "KEMBAR NIK (DUA)", "1271000000000001", "IMAM MASJID", "MEDAN KOTA", "PASAR BARU", "1250000006", 50, "AKTIF"],   // NIK sama dgn id 1 -> dilewati
  [7, 2027, "TIDAK AKTIF", "1271000000000007", "IMAM MASJID", "MEDAN KOTA", "PASAR BARU", "1250000007", 50, "TIDAK AKTIF"],
  [8, 2027, "UMUR KOSONG", "1271000000000008", "IMAM MASJID", "MEDAN KOTA", "PASAR BARU", "1250000008", null, "AKTIF"],
  [9, 2026, "TAHUN LALU", "1271000000000009", "IMAM MASJID", "MEDAN KOTA", "PASAR BARU", "1250000009", 50, "AKTIF"],
  [10, 2027, "LAYANAN LAIN", "1271000000000010", "LAYANAN TAK DIKENAL", "MEDAN KOTA", "PASAR BARU", "1250000010", 45, "AKTIF"],
];
// tambahan massal supaya beberapa potongan (5.000) terpakai; dibuat di SQL (generate_series) dengan rumus yang SAMA seperti larik ini
const JUMLAH_MASSAL = 11234;
const DATA_INTI = DATA.length;
for (let i = 0; i < JUMLAH_MASSAL; i++) {
  const umur = 20 + (i % 60);
  DATA.push([100 + i, 2027, "MASSAL " + i, "1272" + String(i).padStart(12, "0"), i % 3 ? "USTADZ" : "GURU MAGHRIB MENGAJI", "MEDAN DELI", "TANJUNG MULIA", "13" + i, umur, "AKTIF"]);
}

async function siap() {
  const db = new PGlite();
  await db.exec(`
    create table akun (id uuid primary key);
    create table data_detail (id bigint primary key, tahun integer, nama text, nik text, layanan text, kecamatan text, kelurahan text, nomor_rekening text, umur integer, status text, nama_rekening text);
    create table pembayaran_batch (id bigserial primary key, tahun integer not null, bulan text not null, jenis text not null check (jenis = any (array['DJPM','BPJS'])),
      dibuat_oleh_akun_id uuid references akun(id), dibuat_at timestamptz not null default now(), diperbarui_at timestamptz not null default now(), unique (tahun, bulan, jenis));
    create table pembayaran_baris (id bigserial primary key, batch_id bigint not null references pembayaran_batch(id) on delete cascade, tahun integer not null,
      data_detail_id bigint, nama text not null, nik text not null, layanan text not null, layanan_kode text not null, nomor_rekening text, kecamatan text, kelurahan text,
      umur integer not null, jumlah_kotor integer not null, jkm integer not null, jkk integer not null, jumlah_potongan integer not null, jumlah_diterima integer not null, unique (batch_id, nik));
    create table pejabat_ttd (id bigserial primary key, peran text not null unique, nama text not null, jabatan text not null, nip text not null);
    create table sk_layanan (layanan_kode text primary key, jumlah_sk integer);
    create table referensi_sk_walikota (id integer primary key default 1, nomor_sk text, tanggal_sk date);
  `);
  await db.query("insert into akun values ($1)", [UTAMA]);
  await db.transaction(async (tx) => {
    for (const r of DATA.slice(0, DATA_INTI)) await tx.query("insert into data_detail values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)", r);
  });
  await db.query(`insert into data_detail
    select 100 + i, 2027, 'MASSAL ' || i, '1272' || lpad(i::text, 12, '0'), case when i % 3 = 0 then 'GURU MAGHRIB MENGAJI' else 'USTADZ' end,
           'MEDAN DELI', 'TANJUNG MULIA', '13' || i, 20 + (i % 60), 'AKTIF'
    from generate_series(0, $1::int - 1) as i`, [JUMLAH_MASSAL]);
  assert.equal((await db.query("select count(*)::int n from data_detail")).rows[0].n, DATA.length, "data SQL = larik pembanding");
  await db.exec(`insert into pejabat_ttd (peran,nama,jabatan,nip) values ('KEPALA_DINAS','KEPALA X','PEMBINA','1970'),('PPTK','PPTK Y','PENATA','1980');
    insert into sk_layanan values ('BILAL', 120), ('GMM', null), ('USTADZ', 7000);
    insert into referensi_sk_walikota values (1, '400.4/123', '2026-12-05');`);
  globalThis.__ujiPg = db;
  return db;
}

// pembanding MANDIRI (bukan kode server): yang seharusnya tersimpan
const KODE = { "BILAL JENAZAH": "BILAL", "GURU MAGHRIB MENGAJI": "GMM", "PENGGALI KUBUR": "P. KUBUR", "IMAM MASJID": "IMAM", USTADZ: "USTADZ" };
function harapan(jenis, data = DATA) {
  const lihat = new Set(), hasil = [];
  for (const [id, tahun, nama, nik, layanan, kec, kel, rek, umur, status] of data) {
    if (tahun !== 2027 || !/AKTIF/i.test(status) || /TIDAK/i.test(status) || !(umur > 0)) continue;
    if (jenis === "BPJS" && umur >= 65) continue;
    if (lihat.has(nik)) continue;   // ON CONFLICT (batch_id, nik) DO NOTHING: baris pertama yang menang
    lihat.add(nik);
    const kotor = layanan === "BILAL JENAZAH" ? (umur < 65 ? 416800 : 400000) : layanan === "GURU MAGHRIB MENGAJI" ? (umur < 65 ? 616800 : 600000)
      : layanan === "PENGGALI KUBUR" ? (umur < 65 ? 366800 : 350000) : (umur < 65 ? 316800 : 300000);
    const pot = umur < 65 ? 16800 : 0;
    hasil.push({ data_detail_id: String(id), nama, nik, layanan, layanan_kode: KODE[layanan] || layanan, nomor_rekening: rek || "", kecamatan: kec, kelurahan: kel, umur,
      jumlah_kotor: kotor, jkm: umur < 65 ? 6800 : 0, jkk: umur < 65 ? 10000 : 0, jumlah_potongan: pot, jumlah_diterima: kotor - pot });
  }
  return hasil.sort((a, b) => a.nik.localeCompare(b.nik));
}
async function tersimpan(db, bulan, jenis) {
  const r = await db.query(`select r.data_detail_id::text, r.nama, r.nik, r.layanan, r.layanan_kode, r.nomor_rekening, r.kecamatan, r.kelurahan, r.umur,
      r.jumlah_kotor, r.jkm, r.jkk, r.jumlah_potongan, r.jumlah_diterima
    from pembayaran_baris r join pembayaran_batch b on b.id = r.batch_id where b.bulan = $1 and b.jenis = $2 order by r.nik`, [bulan, jenis]);
  return r.rows;
}

test("buatBatchPembayaran DJPM: semua baris tersimpan tepat (karakter khusus, NULL, NIK kembar, beberapa potongan)", opsi, async () => {
  const db = await siap();
  const res = await PB.buatBatchPembayaran("T-UTAMA", "januari", "djpm");
  assert.equal(res.sukses, true, res.pesan);
  const h = harapan("DJPM");
  assert.ok(h.length > 10000, "data cukup besar untuk beberapa potongan");
  assert.deepEqual(await tersimpan(db, "JANUARI", "DJPM"), h);
  const uang = res.rekap.reduce((s, r) => s + r.uang, 0);
  assert.equal(uang, h.reduce((s, r) => s + r.jumlah_diterima, 0) + 316800 - 16800, "rekap dihitung dari semua baris hitung (termasuk NIK kembar), seperti sebelumnya");
});

test("buatBatchPembayaran BPJS: hanya usia < 65", opsi, async () => {
  const db = await siap();
  const res = await PB.buatBatchPembayaran("T-UTAMA", "JANUARI", "BPJS");
  assert.equal(res.sukses, true, res.pesan);
  const isi = await tersimpan(db, "JANUARI", "BPJS");
  assert.deepEqual(isi, harapan("BPJS"));
  assert.ok(isi.every((r) => r.umur < 65));
  // nilai BPJS = iuran Rp16.800 per orang yang diusulkan (JKM + JKK), BUKAN nilai DJPM
  assert.equal(res.rekap.reduce((s, r) => s + r.uang, 0), res.rekap.reduce((s, r) => s + r.total, 0) * 16800, "rekap BPJS = 16.800 x orang");
  for (const r of res.rekap) assert.equal(r.uang, r.total * 16800, r.layananKode);
  const dj = await PB.buatBatchPembayaran("T-UTAMA", "JANUARI", "DJPM");
  const daftar = await PB.ambilDaftarBatchPembayaran("T-UTAMA");
  assert.equal(daftar.sukses, true, daftar.pesan);
  const bpjs = daftar.daftar.find((d) => d.jenis === "BPJS"), djpm = daftar.daftar.find((d) => d.jenis === "DJPM");
  assert.equal(bpjs.jumlahBaris, isi.length);
  assert.equal(bpjs.totalNominal, isi.length * 16800, "Total Nominal BPJS = 16.800 x orang");
  assert.equal(djpm.totalNominal, harapan("DJPM").reduce((s, r) => s + r.jumlah_diterima, 0), "Total Nominal DJPM tetap jumlah diterima");
  assert.equal(dj.rekap.reduce((s, r) => s + r.uang, 0), harapan("DJPM").reduce((s, r) => s + r.jumlah_diterima, 0) + 316800 - 16800, "rekap DJPM tidak berubah");
});

test("nama pada daftar: DJPM memakai NAMA PADA REKENING (kosong/spasi/tanpa huruf -> nama penerima); BPJS tetap nama penerima", opsi, async () => {
  const db = await siap();
  const id = DATA[1][0], id2 = DATA[3][0];   // id 1 kalah dari id 6 (NIK kembar), id 3 tanpa rekening: keduanya tak tersimpan
  await db.query("update data_detail set nama_rekening = ' NAMA   DI  BUKU ' where id = $1", [id]);
  await db.query("update data_detail set nama_rekening = '   ' where id = $1", [id2]);
  await db.query("update data_detail set nama_rekening = 'BEDA DI BUKU' where id = 5");
  await db.query("update data_detail set nama_rekening = '13101' where id = 101");   // angka (nomor rekening salah ketik) -> nama penerima
  await db.query("update data_detail set nama_rekening = ' - . / ' where id = 100");        // tanda baca saja -> nama penerima
  const dj = await PB.buatBatchPembayaran("T-UTAMA", "JANUARI", "DJPM");
  assert.equal(dj.sukses, true, dj.pesan);
  const bp = await PB.buatBatchPembayaran("T-UTAMA", "JANUARI", "BPJS");
  assert.equal(bp.sukses, true, bp.pesan);
  const nama = async (jenis, i) => (await db.query("select p.nama from pembayaran_baris p join pembayaran_batch b on b.id = p.batch_id where b.jenis = $1 and p.data_detail_id = $2", [jenis, i])).rows[0];
  assert.equal((await nama("DJPM", id)).nama, "NAMA DI BUKU");
  assert.equal((await nama("DJPM", id2)).nama, DATA[3][2]);
  const ada = await nama("BPJS", 5);
  assert.ok(ada, "id 5 ikut daftar BPJS");
  assert.equal(ada.nama, DATA[4][2], "BPJS tetap nama penerima");
  assert.equal((await nama("DJPM", 5)).nama, "BEDA DI BUKU");
  assert.equal((await nama("DJPM", 101)).nama, "MASSAL 1", "nama rekening tanpa huruf tidak dipakai");
  assert.equal((await nama("DJPM", 100)).nama, "MASSAL 0", "nama rekening tanda baca saja tidak dipakai");
});

test("Buat Ulang: baris lama diganti seluruhnya, batch yang sama dipakai", opsi, async () => {
  const db = await siap();
  const a = await PB.buatBatchPembayaran("T-UTAMA", "FEBRUARI", "DJPM");
  await db.query("update data_detail set status = 'TIDAK AKTIF' where id in (1, 3)");
  const b = await PB.buatBatchPembayaran("T-UTAMA", "FEBRUARI", "DJPM");
  assert.equal(String(b.batchId), String(a.batchId));
  const DATA2 = DATA.map((r) => (r[0] === 1 || r[0] === 3 ? [...r.slice(0, 9), "TIDAK AKTIF"] : r));
  assert.deepEqual(await tersimpan(db, "FEBRUARI", "DJPM"), harapan("DJPM", DATA2));
  const jml = await db.query("select count(*)::int n from pembayaran_batch");
  assert.equal(jml.rows[0].n, 1);
});

test("bukan Admin Utama ditolak; tidak ada yang tersimpan", opsi, async () => {
  const db = await siap();
  const res = await PB.buatBatchPembayaran("T-KEC", "JANUARI", "DJPM");
  assert.equal(res.sukses, false);
  assert.equal((await db.query("select count(*)::int n from pembayaran_baris")).rows[0].n, 0);
});

test("hapusBatchPembayaran: hanya batch itu (beserta barisnya) yang hilang; data penerima & batch lain utuh", opsi, async () => {
  const db = await siap();
  const n = async (q) => (await db.query(q)).rows[0].n;
  const a = await PB.buatBatchPembayaran("T-UTAMA", "APRIL", "DJPM");
  const b = await PB.buatBatchPembayaran("T-UTAMA", "APRIL", "BPJS");
  const barisBpjs = await tersimpan(db, "APRIL", "BPJS");
  const detailSebelum = await n("select count(*)::int n from data_detail");
  await db.query("insert into pembayaran_batch (tahun, bulan, jenis) values (2026, 'APRIL', 'DJPM')");   // tahun lain: tak boleh tersentuh
  const idLama = (await db.query("select id::int id from pembayaran_batch where tahun = 2026")).rows[0].id;

  const tolak = await PB.hapusBatchPembayaran("T-KEC", Number(a.batchId));
  assert.equal(tolak.sukses, false);
  assert.match(tolak.pesan, /Admin Utama/);
  for (const salah of [0, -1, "abc", null, 1.5]) assert.equal((await PB.hapusBatchPembayaran("T-UTAMA", salah)).sukses, false, String(salah));
  assert.equal((await PB.hapusBatchPembayaran("T-UTAMA", idLama)).sukses, false, "batch tahun lain tidak bisa dihapus");
  assert.equal(await n("select count(*)::int n from pembayaran_batch"), 3, "penolakan tidak menghapus apa pun");

  const res = await PB.hapusBatchPembayaran("T-UTAMA", String(a.batchId));   // id bisa tiba sebagai teks
  assert.equal(res.sukses, true, res.pesan);
  assert.equal(res.pesan, "Data pembayaran APRIL 2027 (DJPM) berhasil dihapus.");
  assert.equal(await n(`select count(*)::int n from pembayaran_batch where id = ${Number(a.batchId)}`), 0);
  assert.equal(await n(`select count(*)::int n from pembayaran_baris where batch_id = ${Number(a.batchId)}`), 0, "baris ikut terhapus (cascade)");
  assert.deepEqual(await tersimpan(db, "APRIL", "BPJS"), barisBpjs, "batch BPJS utuh");
  assert.equal(await n(`select count(*)::int n from pembayaran_batch where id in (${Number(b.batchId)}, ${idLama})`), 2);
  assert.equal(await n("select count(*)::int n from data_detail"), detailSebelum, "data penerima tidak tersentuh");

  const lagi = await PB.hapusBatchPembayaran("T-UTAMA", Number(a.batchId));
  assert.equal(lagi.sukses, false);
  assert.match(lagi.pesan, /tidak ditemukan/);
  const ulang = await PB.buatBatchPembayaran("T-UTAMA", "APRIL", "DJPM");
  assert.equal(ulang.sukses, true, "setelah dihapus, batch bisa dibuat lagi");
  assert.deepEqual(await tersimpan(db, "APRIL", "DJPM"), harapan("DJPM"));
});

const dirEx = process.env.DJPM_EXCELJS_DIR;
test("Excel susunan browser = acuan server, BYTE per bagian .xlsx (exceljs asli)", { skip: lewati || (dirEx ? false : "DJPM_EXCELJS_DIR tidak diisi") }, async () => {
  const req = createRequire(path.join(dirEx, "x.js"));
  const ExcelJS = req("exceljs"), JSZip = req("jszip");
  (0, eval)(fs.readFileSync(path.join(akar, "public/js/app-pembayaran-excel.js"), "utf8"));
  const B = globalThis.DJPMPembayaranExcel;
  await siap();
  const bongkar = async (buf) => {
    const z = await JSZip.loadAsync(buf), isi = {};
    for (const n of Object.keys(z.files).sort()) if (!z.files[n].dir && n !== "docProps/core.xml") isi[n] = await z.files[n].async("string");   // core.xml = stempel waktu
    return isi;
  };
  for (const jenis of ["DJPM", "BPJS"]) {
    const { batchId } = await PB.buatBatchPembayaran("T-UTAMA", "MARET", jenis);
    const acuan = await PB.unduhExcelBatch("T-UTAMA", Number(batchId));
    assert.equal(acuan.sukses, true, acuan.pesan);
    const halaman = [];
    const res = await B.kumpulkanHalaman(async (h) => {
      halaman.push(h);
      return JSON.parse(JSON.stringify(await PB.ambilDataExcelBatch("T-UTAMA", Number(batchId), h)));   // tiru serialisasi JSON lewat jaringan
    });
    assert.equal(res.sukses, true, res.pesan);
    assert.ok(halaman.length > 1, "data besar diambil dalam beberapa halaman");
    const buf = await B.susunWorkbook(ExcelJS, res).xlsx.writeBuffer();
    assert.deepEqual(await bongkar(buf), await bongkar(Buffer.from(acuan.base64, "base64")), jenis);
  }
});
