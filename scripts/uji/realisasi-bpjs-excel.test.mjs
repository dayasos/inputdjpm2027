// Realisasi BPJS TK Tahap B4: Excel "Realisasi BPJS TK <BULAN> 2027.xlsx" disusun DI BROWSER (public/js/app-realisasi-bpjs-excel.js).
// Rencana: plans/plan-realisasi-bpjs.md (4.7, 2.4). Uji ini menyusun berkas dengan exceljs ASLI (bundel yang sama dengan yang dimuat browser), lalu
// MEMBACA BALIK .xlsx-nya dan memeriksa isi sel. Data KARANGAN (NIK 9990..., WARGA ...). Tanpa database/jaringan/node_modules.
// Jalankan: node --test scripts/uji/realisasi-bpjs-excel.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
globalThis.ExcelJS = require(path.join(akar, "public/js/vendor/exceljs.min.js"));
(0, eval)(fs.readFileSync(path.join(akar, "public/js/app-realisasi-bpjs-excel.js"), "utf8"));
const X = globalThis.djpmRealisasiBpjsExcel;

async function baca(buf) {
  const wb = new globalThis.ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb;
}
const nilai = (ws, r, k) => { const v = ws.getCell(r, k).value; return v && typeof v === "object" && v.richText ? v.richText.map((p) => p.text).join("") : v; };
const baris = (ws, r, n) => Array.from({ length: n }, (_, i) => nilai(ws, r, i + 1));
/** Semua baris berisi (nilai sel 1..n) mulai baris `dari`. */
const isiLembar = (ws, dari, n) => { const h = []; for (let r = dari; r <= ws.rowCount; r++) h.push(baris(ws, r, n)); return h; };

const nik = (n) => "99900000000" + String(n).padStart(5, "0");
/** Satu baris tersimpan berbentuk jawaban ambilRealisasiBpjs. */
const B = (urutan, o = {}) => ({
  urutan, nik: nik(urutan), namaBpjs: "INV " + urutan, kodePekerjaan: "P031", paket: "JKM, JKK", bulanProgram: 1, iuranJht: 0, iuranJkk: 10000, iuranJkm: 6800,
  totalIuran: 16800, catatanBpjs: "", hasil: "DIUSULKAN", dibayar: true, tglStatus: null, nama: "WARGA " + urutan, layanan: "BILAL JENAZAH",
  kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", umur: 40, statusData: "AKTIF", gandaDiBerkas: false, namaBerbeda: false, adaDi2026: false, ...o,
});
// Urutan sengaja ACAK: lembar harus mengikuti urutan invoice (kolom urutan), bukan urutan larik.
const BARIS = [
  B(8, { nama: "WARGA DELAPAN", gandaDiBerkas: true, catatanBpjs: "Meninggal Dunia: 30/09/2027" }),
  B(3, { hasil: "DIUSULKAN", dibayar: false, statusData: "MENINGGAL DUNIA", tglStatus: "2027-09-10", nama: "WARGA TIGA" }),
  B(1, { nama: "WARGA SATU", namaBpjs: "WARGA SATOE", namaBerbeda: true }),
  B(7, { hasil: "DIUSULKAN", dibayar: false, statusData: "TIDAK AKTIF", tglStatus: null, nama: "WARGA TUJUH", gandaDiBerkas: true }),
  B(5, { hasil: "TIDAK ADA DI 2027", dibayar: false, nama: "", layanan: "", kecamatan: "", kelurahan: "", umur: null, statusData: "", namaBpjs: "WARGA LIMA INV", adaDi2026: true }),
  B(4, { hasil: "TIDAK DIUSULKAN", layanan: "IMAM MASJID", nama: "WARGA EMPAT", umur: 70, iuranJht: 5000, totalIuran: 21800 }),
  B(2, { nama: "=HYPERLINK(\"http://x\")", layanan: "IMAM MASJID", catatanBpjs: "Usia: 65 tahun 2 bulan 1 hari" }),
  B(6, { hasil: "TIDAK ADA DI 2027", dibayar: false, nama: "", layanan: "", kecamatan: "", kelurahan: "", umur: null, statusData: "", namaBpjs: "WARGA ENAM INV" }),
];
const KEPALA = { namaBerkas: "DETIL_IURAN_WADAH_99999999_000.xls", nomorWadah: "99999999", jumlahBaris: 8, totalIuran: 139400, totalDibayar: 72200, dibuatOleh: "admin-uji", dibuatAt: "2027-11-24T01:00:00Z" };
const REKAP = {
  layanan: [
    { layanan: "BILAL JENAZAH", usulan: { orang: 4, rupiah: 67200 }, dibayar: { orang: 2, rupiah: 33600 }, selisih: { orang: -2, rupiah: -33600 }, diusulkanTidakDitagih: 1, ditagihTidakDiusulkan: 0,
      daftarDiusulkanTidakDitagih: [{ nik: nik(20), nama: "USUL DUAPULUH", kecamatan: "MEDAN KOTA", kelurahan: "KEL A", potongan: 16800, statusSekarang: "MENINGGAL DUNIA" }], daftarDitagihTidakDiusulkan: [] },
    { layanan: "IMAM MASJID", usulan: { orang: 1, rupiah: 16800 }, dibayar: { orang: 2, rupiah: 38600 }, selisih: { orang: 1, rupiah: 21800 }, diusulkanTidakDitagih: 0, ditagihTidakDiusulkan: 1,
      daftarDiusulkanTidakDitagih: [], daftarDitagihTidakDiusulkan: [] },
  ],
  ringkas: { totalInvoice: { orang: 8, rupiah: 139400 }, tidakDibayarkan: { orang: 4, rupiah: 67200 }, dibayar: { orang: 4, rupiah: 72200 }, potongan: { orang: 5, rupiah: 84000 }, selisih: -11800 },
};
const DATA = { bulan: "OKTOBER", kepala: KEPALA, baris: BARIS, rekap: REKAP, daftarPembayaranAda: true, daftarPembayaranPer: "2 Okt 2027, 10.04" };

test("nama berkas: 'Realisasi BPJS TK <BULAN> 2027.xlsx'; karakter selain huruf pada bulan dibuang", () => {
  assert.equal(X.namaBerkas("OKTOBER"), "Realisasi BPJS TK OKTOBER 2027.xlsx");
  assert.equal(X.namaBerkas("OKT/../OBER"), "Realisasi BPJS TK OKTOBER 2027.xlsx");
});

test("enam lembar dengan urutan sesuai rencana; 'BPJS TK Bayar' di depan", async () => {
  const wb = await baca(await X.susun(DATA));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["BPJS TK Bayar", "Tidak Dibayarkan", "Rekap per Layanan", "Ditagih Tidak Diusulkan", "Diusulkan Tidak Ditagih", "Catatan BPJS"]);
});

test("BPJS TK Bayar SAMA dengan sheet lama: judul kolom baris 1 (6 kolom), data mulai baris 2, hanya DIBAYAR, urutan invoice, NO 1..n, tanpa judul/iuran/total", async () => {
  const ws = (await baca(await X.susun(DATA))).getWorksheet("BPJS TK Bayar");
  assert.deepEqual(baris(ws, 1, 7), ["NO", "NAMA", "NIK", "LAYANAN", "KECAMATAN", "KELURAHAN", null]);
  const isi = isiLembar(ws, 2, 7);
  // dibayar: urutan 1, 2, 4, 8 (3 & 7 bukan AKTIF, 5 & 6 tidak ada di 2027)
  assert.deepEqual(isi.map((r) => r[2]), [nik(1), nik(2), nik(4), nik(8)]);
  assert.deepEqual(isi.map((r) => r[0]), [1, 2, 3, 4]);
  assert.ok(isi.every((r) => r[6] === null), "tidak ada kolom ke-7");
  assert.equal(ws.rowCount, 5, "tanpa baris total atau catatan di bawah");
  // NAMA = nama penerima di data (P4/BR11), bukan nama invoice
  assert.equal(isi[0][1], "WARGA SATU");
  assert.deepEqual(isi[2], [3, "WARGA EMPAT", nik(4), "IMAM MASJID", "MEDAN SELAYANG", "ASAM KUMBANG", null]);
  // NIK teks utuh
  assert.ok(isi.every((r) => typeof r[2] === "string" && r[2].length === 16));
  assert.equal(ws.getCell(2, 3).numFmt, "@");
});

test("teks mirip rumus dari data tetap TEKS (bukan formula)", async () => {
  const ws = (await baca(await X.susun(DATA))).getWorksheet("BPJS TK Bayar");
  const sel = ws.getCell(3, 2);
  assert.equal(sel.value, "=HYPERLINK(\"http://x\")");
  assert.equal(typeof sel.value, "string");
  assert.equal(sel.formula, undefined);
});

test("Tidak Dibayarkan: tidak ada di 2027 (nama invoice; keterangan data 2026) + bukan AKTIF (sejak tanggal / tanpa tanggal), urutan invoice, jumlah benar", async () => {
  const ws = (await baca(await X.susun(DATA))).getWorksheet("Tidak Dibayarkan");
  assert.equal(nilai(ws, 1, 1), "PESERTA BPJS TK YANG TIDAK DIBAYARKAN - INVOICE BULAN OKTOBER 2027");
  assert.deepEqual(baris(ws, 3, 6), ["NO", "NIK", "NAMA", "LAYANAN", "TOTAL IURAN", "ALASAN"]);
  assert.deepEqual(baris(ws, 4, 6), [1, nik(3), "WARGA TIGA", "BILAL JENAZAH", 16800, "Status di data 2027: MENINGGAL DUNIA sejak 10-09-2027"]);
  assert.deepEqual(baris(ws, 5, 6), [2, nik(5), "WARGA LIMA INV", "", 16800, "Tidak ada di data 2027 (ada di data 2026)"]);
  assert.deepEqual(baris(ws, 6, 6), [3, nik(6), "WARGA ENAM INV", "", 16800, "Tidak ada di data 2027"]);
  assert.deepEqual(baris(ws, 7, 6), [4, nik(7), "WARGA TUJUH", "BILAL JENAZAH", 16800, "Status di data 2027: TIDAK AKTIF (tanpa tanggal)"]);
  assert.equal(nilai(ws, 8, 1), "JUMLAH (4 peserta)");
  assert.equal(nilai(ws, 8, 5), 67200);
  assert.match(String(nilai(ws, 10, 1)), /tanggal 1 bulan invoice/);
  assert.equal(ws.getCell(5, 2).numFmt, "@");
});

test("Rekap per Layanan: baris per layanan + TOTAL DIBAYAR, lalu TIDAK DIBAYARKAN (tidak ada / bukan AKTIF) dan TOTAL INVOICE, ringkas BR13, catatan usulan & berkas", async () => {
  const ws = (await baca(await X.susun(DATA))).getWorksheet("Rekap per Layanan");
  assert.equal(nilai(ws, 1, 1), "REKAP REALISASI BPJS TK BULAN OKTOBER 2027");
  assert.deepEqual(baris(ws, 3, 10), ["NO", "LAYANAN", "USULAN (ORANG)", "USULAN (RP)", "DIBAYAR (ORANG)", "DIBAYAR (RP)", "SELISIH (ORANG)", "SELISIH (RP)", "DIUSULKAN, TIDAK DITAGIH", "DITAGIH, TIDAK DIUSULKAN"]);
  assert.deepEqual(baris(ws, 4, 10), [1, "BILAL JENAZAH", 4, 67200, 2, 33600, -2, -33600, 1, 0]);
  assert.deepEqual(baris(ws, 5, 10), [2, "IMAM MASJID", 1, 16800, 2, 38600, 1, 21800, 0, 1]);
  assert.deepEqual(baris(ws, 6, 10), ["TOTAL DIBAYAR", "TOTAL DIBAYAR", 5, 84000, 4, 72200, -1, -11800, 1, 1]);
  assert.deepEqual(baris(ws, 7, 6), [null, null, null, null, null, null], "baris kosong pemisah");
  assert.deepEqual([nilai(ws, 8, 1), nilai(ws, 8, 5), nilai(ws, 8, 6)], ["PESERTA INVOICE", "ORANG", "RUPIAH"], "judul kecil: angka di bawahnya orang & rupiah, bukan kolom DIBAYAR");
  assert.deepEqual(baris(ws, 9, 6).slice(0, 1).concat(baris(ws, 9, 6).slice(4)), ["TIDAK DIBAYARKAN: tidak ada di data 2027", 2, 33600]);
  assert.deepEqual(baris(ws, 10, 6).slice(0, 1).concat(baris(ws, 10, 6).slice(4)), ["TIDAK DIBAYARKAN: status bukan AKTIF", 2, 33600]);
  assert.deepEqual(baris(ws, 11, 6).slice(0, 1).concat(baris(ws, 11, 6).slice(4)), ["TOTAL INVOICE", 8, 139400]);
  const ringkas = [13, 14, 15, 16, 17].map((r) => [nilai(ws, r, 1), nilai(ws, r, 5)]);
  assert.deepEqual(ringkas, [
    ["Total invoice", 139400], ["Tidak dibayarkan", 67200], ["Dibayar ke BPJS TK (total invoice - tidak dibayarkan)", 72200],
    ["Potongan JKM + JKK dari penerima (daftar usulan, 5 orang)", 84000], ["Selisih (dibayar - potongan)", -11800],
  ]);
  const teksSemua = isiLembar(ws, 18, 1).map((r) => String(r[0])).join(" | ");
  assert.match(teksSemua, /daftar Pembayaran BPJS per 2 Okt 2027, 10\.04/);
  assert.match(teksSemua, /65 tahun ke atas/);
  assert.match(teksSemua, /DETIL_IURAN_WADAH_99999999_000\.xls \(wadah 99999999\)\. Total invoice Rp 139\.400, dibayar Rp 72\.200/);
});

test("Ditagih Tidak Diusulkan (umur, status, dibayar) dan Diusulkan Tidak Ditagih (potongan, status sekarang)", async () => {
  const wb = await baca(await X.susun(DATA));
  const d = wb.getWorksheet("Ditagih Tidak Diusulkan");
  assert.deepEqual(baris(d, 3, 10), ["NO", "NIK", "NAMA", "LAYANAN", "KECAMATAN", "KELURAHAN", "UMUR", "STATUS DATA", "TOTAL IURAN", "DIBAYAR"]);
  assert.deepEqual(baris(d, 4, 10), [1, nik(4), "WARGA EMPAT", "IMAM MASJID", "MEDAN SELAYANG", "ASAM KUMBANG", 70, "AKTIF", 21800, "YA"]);
  assert.equal(d.rowCount, 4);
  const u = wb.getWorksheet("Diusulkan Tidak Ditagih");
  assert.deepEqual(baris(u, 3, 8), ["NO", "LAYANAN", "NIK", "NAMA", "KECAMATAN", "KELURAHAN", "POTONGAN", "STATUS DATA SEKARANG"]);
  assert.deepEqual(baris(u, 4, 8), [1, "BILAL JENAZAH", nik(20), "USUL DUAPULUH", "MEDAN KOTA", "KEL A", 16800, "MENINGGAL DUNIA"]);
  assert.equal(u.rowCount, 4);
});

test("Catatan BPJS: hanya baris bercatatan (ganda, nama berbeda, tanda BPJS termasuk Usia, iuran bukan 16.800), urutan invoice, IURAN JKK lalu JKM", async () => {
  const ws = (await baca(await X.susun(DATA))).getWorksheet("Catatan BPJS");
  assert.deepEqual(baris(ws, 3, 12), ["NO INVOICE", "NIK", "NAMA DI INVOICE", "NAMA PENERIMA", "KODE PEKERJAAN", "PAKET", "BULAN PROGRAM", "IURAN JHT", "IURAN JKK", "IURAN JKM", "TOTAL IURAN", "CATATAN"]);
  const isi = isiLembar(ws, 4, 12);
  assert.deepEqual(isi.map((r) => r[0]), [1, 2, 4, 7, 8]);
  assert.deepEqual(isi[0].slice(2, 4).concat(isi[0][11]), ["WARGA SATOE", "WARGA SATU", "nama di invoice berbeda dengan nama penerima"]);
  assert.equal(isi[1][11], "BPJS: Usia: 65 tahun 2 bulan 1 hari");
  assert.deepEqual(isi[2].slice(7, 12), [5000, 10000, 6800, 21800, "iuran bukan 16.800"]);
  assert.equal(isi[3][11], "NIK ganda di invoice");
  assert.equal(isi[4][11], "NIK ganda di invoice; BPJS: Meninggal Dunia: 30/09/2027");
});

test("tanpa yang tidak dibayarkan & daftar Pembayaran belum dibuat: lembar tetap ada dengan catatan jelas", async () => {
  const semuaBayar = BARIS.filter((b) => b.dibayar).map((b) => ({ ...b, hasil: "TIDAK DIUSULKAN" }));
  const wb = await baca(await X.susun({ ...DATA, baris: semuaBayar, rekap: { layanan: [], ringkas: null }, daftarPembayaranAda: false, daftarPembayaranPer: "" }));
  assert.equal(nilai(wb.getWorksheet("Tidak Dibayarkan"), 4, 1), "Tidak ada peserta yang tidak dibayarkan.");
  assert.equal(nilai(wb.getWorksheet("Diusulkan Tidak Ditagih"), 4, 1), "Daftar Pembayaran BPJS bulan OKTOBER belum dibuat.");
  assert.match(isiLembar(wb.getWorksheet("Rekap per Layanan"), 4, 1).map((r) => String(r[0])).join("|"), /belum dibuat, jadi kolom usulan kosong/);
  assert.equal(wb.getWorksheet("BPJS TK Bayar").rowCount, 1 + semuaBayar.length);
  assert.equal(wb.getWorksheet("Ditagih Tidak Diusulkan").rowCount, 3 + semuaBayar.length);
});

test("ukuran nyata: 11.000 baris tersusun < 15 detik; BPJS TK Bayar memuat tepat yang dibayar", async () => {
  const besar = Array.from({ length: 11000 }, (_, i) => B(i + 1, i % 50 === 0 ? { dibayar: false, statusData: "MENINGGAL DUNIA", tglStatus: "2027-01-05" } : {}));
  const t0 = Date.now();
  const buf = await X.susun({ ...DATA, baris: besar });
  const ms = Date.now() - t0;
  const wb = await baca(buf);
  console.log(`# 11.000 baris: susun ${ms} ms, ukuran ${(buf.byteLength / 1024 / 1024).toFixed(2)} MB`);
  assert.ok(ms < 15000, `terlalu lama: ${ms} ms`);
  assert.equal(wb.getWorksheet("BPJS TK Bayar").rowCount, 1 + 11000 - 220);
  assert.equal(wb.getWorksheet("Tidak Dibayarkan").rowCount >= 4 + 220, true);
});

test("P6a: peserta yang statusnya berubah DALAM bulan invoice tetap di BPJS TK Bayar, dan statusnya dicatat di Catatan BPJS (bukan di Tidak Dibayarkan)", async () => {
  const data = { ...DATA, baris: [B(1), B(2, { statusData: "MENINGGAL DUNIA", tglStatus: "2027-10-15", dibayar: true, nama: "WARGA DUA" }), B(3, { statusData: "SUDAH TIDAK AKTIF", tglStatus: "2027-11-02", dibayar: true })] };
  const wb = await baca(await X.susun(data));
  assert.deepEqual(isiLembar(wb.getWorksheet("BPJS TK Bayar"), 2, 3).map((r) => r[2]), [nik(1), nik(2), nik(3)]);
  assert.equal(nilai(wb.getWorksheet("Tidak Dibayarkan"), 4, 1), "Tidak ada peserta yang tidak dibayarkan.");
  const c = isiLembar(wb.getWorksheet("Catatan BPJS"), 4, 12);
  assert.deepEqual(c.map((r) => [r[0], r[11]]), [
    [2, "status di data 2027: MENINGGAL DUNIA sejak 15-10-2027 (masih dibayar: aktif pada awal bulan invoice)"],
    [3, "status di data 2027: SUDAH TIDAK AKTIF sejak 02-11-2027 (masih dibayar: aktif pada awal bulan invoice)"],
  ]);
});

test("catatan panjang di sel gabungan diberi tinggi baris lebih dari satu baris teks; catatan pendek tidak diubah", async () => {
  const ws = (await baca(await X.susun(DATA))).getWorksheet("Rekap per Layanan");
  let panjang = null, pendek = null;
  for (let r = 18; r <= ws.rowCount; r++) { const t = String(nilai(ws, r, 1) || ""); if (/65 tahun ke atas/.test(t)) panjang = r; if (/^Berkas invoice/.test(t)) pendek = r; }
  assert.ok(panjang && ws.getRow(panjang).height >= 30, "baris catatan panjang: " + (panjang && ws.getRow(panjang).height));
  assert.ok(pendek && !(ws.getRow(pendek).height > 15), "baris catatan pendek: " + (pendek && ws.getRow(pendek).height));
});
