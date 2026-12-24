// Proses Retur Tahap 5: Excel bendahara + rekap disusun DI BROWSER (public/js/app-proses-retur-excel.js). Uji ini menyusun berkas dengan
// exceljs ASLI (bundel yang sama dengan yang dimuat browser), lalu MEMBACA BALIK .xlsx-nya dan memeriksa isi sel. Data KARANGAN.
// Tanpa database/jaringan/node_modules. Jalankan: node --test scripts/uji/proses-retur-excel.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
globalThis.ExcelJS = require(path.join(akar, "public/js/vendor/exceljs.min.js"));
(0, eval)(fs.readFileSync(path.join(akar, "public/js/app-proses-retur-excel.js"), "utf8"));
const X = globalThis.djpmProsesReturExcel;

async function baca(buf) {
  const wb = new globalThis.ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb;
}
const nilai = (ws, r, k) => { const v = ws.getCell(r, k).value; return v && typeof v === "object" && v.richText ? v.richText.map((p) => p.text).join("") : v; };

const B = (no, nama, nik, layanan, rek, jumlah, kendala = "") => ({ no, laporanId: no, nik, namaPadaRekening: nama, layanan, nomorRekening: rek, jumlah, kecamatan: "MEDAN KOTA", kelurahan: "X", kendalaKemudian: kendala, statusLaporan: "DIPROSES" });
const BARIS = [
  B(1, "WARGA SATU", "9990000000000001", "IMAM MASJID", "00123456789012", 300000),
  B(2, "WARGA DUA", "9990000000000002", "BILAL JENAZAH", "99999999999999", 400000),
  B(3, "=HYPERLINK(\"x\")", "9990000000000003", "IMAM MASJID", "11111111111111", 300000),
  B(4, "WARGA EMPAT", "0990000000000004", "GURU MAGHRIB MENGAJI", "22222222222222", 600000),
  B(5, "WARGA LIMA", "9990000000000005", "PENGURUS VIHARA/KLENTENG/KUIL", "33333333333333", 300000),
];

test("Bendahara: nama berkas, urutan sheet (REKAP di depan), nama sheet sah", async () => {
  assert.equal(X.namaBerkasBendahara("JANUARI", 2), "Perbaikan Rekening Retur ke (2) JANUARI 2027.xlsx");
  const wb = await baca(await X.susunBendahara({ bulan: "JANUARI", ke: 2 }, BARIS));
  const nama = wb.worksheets.map((w) => w.name);
  assert.equal(nama[0], "REKAP");
  assert.deepEqual(nama.slice(1), ["BILAL JENAZAH", "GURU MAGHRIB MENGAJI", "IMAM MASJID", "PENGURUS VIHARA-KLENTENG-KUIL"]);
  assert.ok(nama.every((n) => n.length <= 31 && !/[:\\/?*\[\]]/.test(n)));
});

test("Bendahara: judul, 6 kolom, isi baris, NIK/rekening TEKS dengan nol di depan, jumlah angka, total", async () => {
  const wb = await baca(await X.susunBendahara({ bulan: "JANUARI", ke: 2 }, BARIS));
  const ws = wb.getWorksheet("IMAM MASJID");
  assert.equal(nilai(ws, 1, 1), "DAFTAR PERBAIKAN RETUR KE (2) BULAN JANUARI 2027");
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((k) => nilai(ws, 3, k)), ["NO", "NAMA PADA REKENING", "NIK", "LAYANAN", "NO. REKENING", "JUMLAH DIBAYARKAN"]);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((k) => nilai(ws, 4, k)), [1, "WARGA SATU", "9990000000000001", "IMAM MASJID", "00123456789012", 300000]);
  assert.equal(typeof ws.getCell(4, 5).value, "string");
  assert.equal(ws.getCell(4, 3).numFmt, "@");   // NIK diformat TEKS (Excel tidak boleh mengubahnya jadi angka/ilmiah)
  assert.equal(ws.getCell(4, 5).numFmt, "@");   // rekening diformat TEKS
  assert.equal(ws.getCell(4, 6).numFmt, "#,##0");
  assert.equal(nilai(ws, 5, 1), 2);
  assert.equal(nilai(ws, 6, 1), "TOTAL (2 orang)");
  assert.equal(nilai(ws, 6, 6), 600000);
  const gmm = wb.getWorksheet("GURU MAGHRIB MENGAJI");
  assert.equal(nilai(gmm, 4, 3), "0990000000000004");   // nol di depan utuh
  assert.equal(nilai(gmm, 5, 6), 600000);
});

test("Bendahara: teks pengguna yang mirip rumus tetap TEKS (bukan formula)", async () => {
  const wb = await baca(await X.susunBendahara({ bulan: "JANUARI", ke: 2 }, BARIS));
  const sel = wb.getWorksheet("IMAM MASJID").getCell(5, 2);
  assert.equal(sel.value, "=HYPERLINK(\"x\")");
  assert.equal(sel.formula, undefined);
  assert.equal(typeof sel.value, "string");
});

test("Bendahara: REKAP = orang & rupiah per layanan + total", async () => {
  const wb = await baca(await X.susunBendahara({ bulan: "JANUARI", ke: 2 }, BARIS));
  const rk = wb.getWorksheet("REKAP");
  assert.equal(nilai(rk, 1, 1), "REKAP DAFTAR PERBAIKAN RETUR KE (2) BULAN JANUARI 2027");
  assert.deepEqual([1, 2, 3, 4].map((k) => nilai(rk, 3, k)), ["NO", "LAYANAN", "JUMLAH ORANG", "JUMLAH DIBAYARKAN"]);
  const isi = [4, 5, 6, 7].map((r) => [nilai(rk, r, 2), nilai(rk, r, 3), nilai(rk, r, 4)]);
  assert.deepEqual(isi, [["BILAL JENAZAH", 1, 400000], ["GURU MAGHRIB MENGAJI", 1, 600000], ["IMAM MASJID", 2, 600000], ["PENGURUS VIHARA/KLENTENG/KUIL", 1, 300000]]);
  assert.equal(nilai(rk, 8, 1), "TOTAL");
  assert.equal(nilai(rk, 8, 3), 5);
  assert.equal(nilai(rk, 8, 4), 1900000);
});

test("Bendahara: baris yang kemudian terkendala diberi kolom KETERANGAN (hanya bila ada)", async () => {
  const tanpa = await baca(await X.susunBendahara({ bulan: "JANUARI", ke: 1 }, BARIS));
  assert.equal(nilai(tanpa.getWorksheet("IMAM MASJID"), 3, 7), null);
  const ada = BARIS.map((b) => (b.no === 2 ? { ...b, kendalaKemudian: "REKENING DALAM STATUS TUTUP" } : b));
  const wb = await baca(await X.susunBendahara({ bulan: "JANUARI", ke: 1 }, ada));
  const ws = wb.getWorksheet("BILAL JENAZAH");
  assert.equal(nilai(ws, 3, 7), "KETERANGAN");
  assert.equal(nilai(ws, 4, 7), "KENDALA: REKENING DALAM STATUS TUTUP");
  assert.equal(nilai(wb.getWorksheet("IMAM MASJID"), 4, 7), "");
});

test("Bendahara: urutan baris mengikuti nomor beku; nama sheet kembar dibuat unik; daftar kosong tidak merusak berkas", async () => {
  const acak = [B(3, "C", "3", "IMAM MASJID", "3", 1), B(1, "A", "1", "IMAM MASJID", "1", 1), B(2, "B", "2", "IMAM MASJID", "2", 1)];
  const wb = await baca(await X.susunBendahara({ bulan: "MARET", ke: 1 }, acak));
  assert.deepEqual([4, 5, 6].map((r) => nilai(wb.getWorksheet("IMAM MASJID"), r, 2)), ["A", "B", "C"]);
  const kembar = [B(1, "A", "1", "LAYANAN/A", "1", 1), B(2, "B", "2", "LAYANAN:A", "2", 1)];   // dua nama menjadi "LAYANAN-A"
  const wk = await baca(await X.susunBendahara({ bulan: "MARET", ke: 1 }, kembar));
  assert.deepEqual(wk.worksheets.map((w) => w.name), ["REKAP", "LAYANAN-A", "LAYANAN-A (2)"]);
  const kosong = await baca(await X.susunBendahara({ bulan: "MARET", ke: 1 }, []));
  assert.deepEqual(kosong.worksheets.map((w) => w.name), ["REKAP"]);
  assert.equal(nilai(kosong.getWorksheet("REKAP"), 4, 1), "TOTAL");
});

const REKAP = {
  bulan: "FEBRUARI",
  laporan: [
    { id: 1, nik: "9990000000000001", nama: "WARGA SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "K1", jenisPerbaikan: "REKENING SALAH", status: "DIPROSES", perbaikanKe: 1, kendala: "", catatanAdmin: "", pelapor: "P1", tanggal: "20-12-2026 08:00", statusAt: "22-12-2026 09:00" },
    { id: 2, nik: "0990000000000002", nama: "WARGA DUA", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "K2", jenisPerbaikan: "DORMAN ATAU AKTIVASI REKENING", status: "KENDALA", perbaikanKe: 1, kendala: "REKENING DALAM STATUS DORMAN", catatanAdmin: "aktivasi", pelapor: "P2", tanggal: "20-12-2026 08:00", statusAt: "23-12-2026 09:00" },
    { id: 3, nik: "9990000000000003", nama: "WARGA TIGA", layanan: "IMAM MASJID", kecamatan: "MEDAN KOTA", kelurahan: "K3", jenisPerbaikan: "REKENING SALAH", status: "DIUSULKAN", perbaikanKe: null, kendala: "", catatanAdmin: "", pelapor: "P3", tanggal: "21-12-2026 08:00", statusAt: "" },
  ],
  belumDiusulkan: [
    { no: 7, nik: "9990000000000007", namaRekeningBank: "BELUM B", nomorRekening: "00000000000007", layanan: "IMAM MASJID", kecamatan: "MEDAN KOTA", kelurahan: "K9", noKontak: "0800" },
    { no: 5, nik: "9990000000000005", namaRekeningBank: "BELUM A", nomorRekening: "00000000000005", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "K8", noKontak: "" },
    { no: 9, nik: "9990000000000009", namaRekeningBank: "BELUM C", nomorRekening: "00000000000009", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "K8", noKontak: "" },
  ],
};

test("Rekap: 3 sheet; Laporan memuat semua laporan, NIK teks, kolom perbaikan ke", async () => {
  assert.equal(X.namaBerkasRekap("FEBRUARI"), "Rekap Proses Retur FEBRUARI 2027.xlsx");
  const wb = await baca(await X.susunRekap(REKAP));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Laporan", "Belum Diusulkan", "Per Kecamatan"]);
  const a = wb.getWorksheet("Laporan");
  assert.equal(nilai(a, 1, 1), "REKAP PROSES RETUR BULAN FEBRUARI 2027");
  assert.deepEqual([1, 2, 3, 4].map((k) => nilai(a, 3, k)), ["NO", "TANGGAL LAPOR", "NAMA PADA REKENING", "NIK"], "judul kolom nama = NAMA PADA REKENING (pedoman 2026-12-24)");
  assert.equal(nilai(a, 4, 3), "WARGA SATU");
  assert.equal(nilai(a, 4, 9), "DIPROSES");
  assert.equal(nilai(a, 4, 10), 1);
  assert.equal(nilai(a, 5, 4), "0990000000000002");
  assert.equal(nilai(a, 5, 11), "REKENING DALAM STATUS DORMAN");
  assert.equal(nilai(a, 6, 10), "");
  assert.equal(a.rowCount, 6);
});

test("Rekap: Belum Diusulkan diurut per kecamatan lalu nomor; nol di depan rekening utuh", async () => {
  const wb = await baca(await X.susunRekap(REKAP));
  const b = wb.getWorksheet("Belum Diusulkan");
  assert.deepEqual([4, 5, 6].map((r) => [nilai(b, r, 2), nilai(b, r, 4)]), [["MEDAN AREA", "BELUM A"], ["MEDAN AREA", "BELUM C"], ["MEDAN KOTA", "BELUM B"]]);
  assert.equal(nilai(b, 4, 7), "00000000000005");
});

test("Rekap: Per Kecamatan menghitung belum diusulkan dan tiap status, plus total", async () => {
  const wb = await baca(await X.susunRekap(REKAP));
  const c = wb.getWorksheet("Per Kecamatan");
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => nilai(c, 3, k)), ["NO", "KECAMATAN", "BELUM DIUSULKAN", "DIUSULKAN", "DIPROSES", "KENDALA", "SUDAH DIBAYARKAN", "DIBATALKAN", "JUMLAH LAPORAN"]);
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 9].map((k) => nilai(c, 4, k)), ["MEDAN AREA", 2, 0, 1, 1, 0, 0, 2]);
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 9].map((k) => nilai(c, 5, k)), ["MEDAN KOTA", 1, 1, 0, 0, 0, 0, 1]);
  assert.equal(nilai(c, 6, 1), "TOTAL");
  assert.deepEqual([3, 4, 5, 6, 9].map((k) => nilai(c, 6, k)), [3, 1, 1, 1, 3]);
});

test("Rekap: data kosong tetap menghasilkan berkas sah", async () => {
  const wb = await baca(await X.susunRekap({ bulan: "MARET", laporan: [], belumDiusulkan: [] }));
  assert.equal(wb.worksheets.length, 3);
  assert.equal(nilai(wb.getWorksheet("Per Kecamatan"), 4, 1), "TOTAL");
});
