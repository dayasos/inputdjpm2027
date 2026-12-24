// Realisasi DJPM Tahap A4: Excel Bukti Salur + Rekap disusun DI BROWSER (public/js/app-realisasi-excel.js). Uji ini menyusun berkas dengan
// exceljs ASLI (bundel yang sama dengan yang dimuat browser), lalu MEMBACA BALIK .xlsx-nya dan memeriksa isi sel. Data KARANGAN.
// Tanpa database/jaringan/node_modules. Jalankan: node --test scripts/uji/realisasi-excel.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
globalThis.ExcelJS = require(path.join(akar, "public/js/vendor/exceljs.min.js"));
(0, eval)(fs.readFileSync(path.join(akar, "public/js/app-realisasi-excel.js"), "utf8"));
const X = globalThis.djpmRealisasiExcel;

async function baca(buf) {
  const wb = new globalThis.ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb;
}
const nilai = (ws, r, k) => { const v = ws.getCell(r, k).value; return v && typeof v === "object" && v.richText ? v.richText.map((p) => p.text).join("") : v; };
const baris = (ws, r, n) => Array.from({ length: n }, (_, i) => nilai(ws, r, i + 1));

const B = (urutan, o) => ({
  urutan, nomorRekening: "00000000000000", namaBank: "", jumlah: 300000, hasil: "COCOK", nik: "", nama: "", layananPenerima: "IMAM MASJID",
  kecamatan: "MEDAN KOTA", kelurahan: "KEL A", gandaDiBerkas: false, bedaTarif: false, namaBerbeda: false, ...o,
});
const KEPALA = { namaBerkas: "contoh.xlsx", totalBerkas: 1250000, totalTerbaca: 1250000, tanggalCair: "2027-03-05", dibuatOleh: "admin-uji" };
const BARIS = [
  B(1, { nomorRekening: "00123456789012", namaBank: "WARGA SATU", nik: "9990000000000001", nama: "WARGA SATU", kecamatan: "MEDAN TUNTUNGAN", kelurahan: "KEL B" }),
  B(2, { nomorRekening: "11111111111111", namaBank: "X", nik: "9990000000000002", nama: "=HYPERLINK(\"x\")", kecamatan: "MEDAN BARAT", kelurahan: "KEL C" }),
  B(3, { nomorRekening: "22222222222222", namaBank: "WARGA TIGA", nik: "9990000000000003", nama: "WARGA TIGA", kecamatan: "MEDAN BARAT", kelurahan: "KEL A", hasil: "LAYANAN BERBEDA", layananPenerima: "BILAL JENAZAH", jumlah: 400000, bedaTarif: false }),
  B(4, { nomorRekening: "33333333333333", namaBank: "WARGA EMPAT", nik: "9990000000000004", nama: "WARGA EMPAT", jumlah: 250000, bedaTarif: true, gandaDiBerkas: true }),
  B(5, { nomorRekening: "99999999999999", namaBank: "DINSOS MEDAN/RETUR 1 REK", jumlah: 50000, hasil: "TIDAK DITEMUKAN", nik: "", nama: "", layananPenerima: "", kecamatan: "", kelurahan: "" }),
];
const U = (nik, nama, extra = {}) => ({ nik, nama, kecamatan: "MEDAN KOTA", kelurahan: "KEL A", jumlah: 300000, ...extra });
const REKAP = {
  layanan: "IMAM MASJID", sudahImport: true, usulan: { orang: 5, rupiah: 1500000 }, realisasi: { orang: 4, rupiah: 1350000 }, selisih: { orang: -1, rupiah: -150000 },
  tidakDitemukan: { orang: 1, rupiah: 50000 }, diusulkanTidakTerealisasi: 2, terealisasiTidakDiusulkan: 1,
  daftarDiusulkanTidakTerealisasi: [U("9990000000000010", "USUL SATU", { dibayarDi: ["BILAL JENAZAH"] }), U("9990000000000011", "USUL DUA", { dibayarDi: [] })],
  daftarTerealisasiTidakDiusulkan: [U("9990000000000012", "REAL SATU", { dibayarDi: ["BILAL JENAZAH"] })],
};
const DATA = { bulan: "MARET", layanan: "IMAM MASJID", kepala: KEPALA, baris: BARIS, rekap: REKAP, daftarPembayaranAda: true };

test("nama berkas: layanan bergaris miring dibersihkan", () => {
  assert.equal(X.namaBerkasBuktiSalur("PENGURUS VIHARA/KLENTENG/KUIL", "MARET"), "Bukti Salur PENGURUS VIHARA-KLENTENG-KUIL MARET 2027.xlsx");
  assert.equal(X.namaBerkasBuktiSalur("IMAM MASJID", "MARET"), "Bukti Salur IMAM MASJID MARET 2027.xlsx");
  assert.equal(X.namaBerkasRekap("MARET"), "Rekap Realisasi DJPM MARET 2027.xlsx");
});

test("Bukti Salur: tiga lembar, kolom sesuai rencana", async () => {
  const wb = await baca(await X.susunBuktiSalur(DATA));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Bukti Salur", "Perlu Diperiksa", "Pembanding Usulan"]);
  const ws = wb.getWorksheet("Bukti Salur");
  assert.equal(nilai(ws, 1, 1), "BUKTI SALUR REALISASI DJPM IMAM MASJID BULAN MARET 2027");
  assert.deepEqual(baris(ws, 3, 9), ["NO", "NAMA REKENING", "NIK", "LAYANAN", "KECAMATAN", "KELURAHAN", "NO. REKENING", "NOMINAL", "TANGGAL CAIR"]);
});

test("Bukti Salur: hanya penerima (tanpa TIDAK DITEMUKAN), urut kecamatan-kelurahan-nama, total benar", async () => {
  const ws = (await baca(await X.susunBuktiSalur(DATA))).getWorksheet("Bukti Salur");
  // 4 penerima: MEDAN BARAT/KEL A (WARGA TIGA), MEDAN BARAT/KEL C (=HYPERLINK), MEDAN KOTA/KEL A (WARGA EMPAT), MEDAN TUNTUNGAN/KEL B (WARGA SATU)
  assert.deepEqual([4, 5, 6, 7].map((r) => nilai(ws, r, 2)), ["WARGA TIGA", "=HYPERLINK(\"x\")", "WARGA EMPAT", "WARGA SATU"]);
  assert.deepEqual([4, 5, 6, 7].map((r) => nilai(ws, r, 1)), [1, 2, 3, 4]);
  assert.equal(nilai(ws, 8, 1), "JUMLAH TOTAL (4 orang)");
  assert.equal(nilai(ws, 8, 8), 300000 + 400000 + 250000 + 300000);
  assert.equal(nilai(ws, 4, 9), "05-03-2027");
  // catatan di bawah total: tidak ditemukan + total berkas bank
  const teks = [10, 11, 12].map((r) => String(nilai(ws, r, 1)));
  assert.ok(teks[0].includes("1 baris") && teks[0].includes("50.000"), teks[0]);
  assert.ok(teks[1].includes("1.250.000") && teks[1].includes("contoh.xlsx"), teks[1]);
  assert.ok(teks[2].toLowerCase().includes("kuning"), teks[2]);
});

test("Bukti Salur: NIK dan rekening TEKS (nol di depan utuh), nominal angka, teks mirip rumus tetap teks", async () => {
  const wb = await baca(await X.susunBuktiSalur(DATA));
  const ws = wb.getWorksheet("Bukti Salur");
  const sel = ws.getCell(7, 7);   // WARGA SATU: rekening 00123456789012
  assert.equal(sel.value, "00123456789012");
  assert.equal(sel.numFmt, "@");
  assert.equal(ws.getCell(7, 3).value, "9990000000000001");
  assert.equal(ws.getCell(7, 3).numFmt, "@");
  assert.equal(typeof ws.getCell(7, 8).value, "number");
  assert.equal(ws.getCell(7, 8).numFmt, "#,##0");
  const rumus = ws.getCell(5, 2);
  assert.equal(typeof rumus.value, "string");
  assert.equal(rumus.formula, undefined);
  assert.equal(rumus.type, 3 /* ExcelJS.ValueType.String */);
});

test("Bukti Salur: LAYANAN BERBEDA ikut dihitung dan berlatar kuning, penerima biasa tanpa warna", async () => {
  const ws = (await baca(await X.susunBuktiSalur(DATA))).getWorksheet("Bukti Salur");
  assert.equal(ws.getCell(4, 4).value, "BILAL JENAZAH");
  assert.equal(ws.getCell(4, 2).fill && ws.getCell(4, 2).fill.fgColor.argb, "FFFEF3C7");
  assert.ok(!ws.getCell(6, 2).fill || !ws.getCell(6, 2).fill.fgColor);
});

test("Perlu Diperiksa: layanan berbeda, tidak ditemukan, beda tarif, ganda; yang bersih tidak masuk", async () => {
  const ws = (await baca(await X.susunBuktiSalur(DATA))).getWorksheet("Perlu Diperiksa");
  assert.equal(nilai(ws, 4, 1), 1);
  assert.deepEqual([4, 5, 6].map((r) => nilai(ws, r, 2)), ["LAYANAN BERBEDA", "NOMINAL BEDA DARI TARIF; REKENING GANDA DI BERKAS", "TIDAK DITEMUKAN DI DATA 2027"]);
  assert.equal(nilai(ws, 7, 1), null);                        // WARGA SATU & =HYPERLINK bersih: tidak masuk
  assert.equal(nilai(ws, 6, 4), "99999999999999");
  assert.equal(nilai(ws, 6, 5), 50000);
  assert.equal(nilai(ws, 6, 3), "DINSOS MEDAN/RETUR 1 REK");
  assert.equal(ws.getCell(6, 4).numFmt, "@");
});

test("R11: baris yang dikenali dari daftar Pembayaran ikut Bukti Salur (penerima) DAN tercantum di Perlu Diperiksa dengan alasannya", async () => {
  const r11 = B(9, { nomorRekening: "44444444444444", namaBank: "WARGA ENAM", nik: "9990000000000006", nama: "WARGA ENAM", kecamatan: "MEDAN TUNTUNGAN", kelurahan: "KEL Z", dariUsulan: true });
  const wb = await baca(await X.susunBuktiSalur({ ...DATA, baris: [BARIS[0], r11] }));
  const bs = wb.getWorksheet("Bukti Salur");
  assert.deepEqual([4, 5].map((r) => nilai(bs, r, 2)), ["WARGA SATU", "WARGA ENAM"]);
  assert.equal(nilai(bs, 6, 8), 600000);
  const p = wb.getWorksheet("Perlu Diperiksa");
  assert.equal(nilai(p, 4, 2), "DIKENALI DARI DAFTAR PEMBAYARAN (DATA PENERIMA SEKARANG SUDAH BERUBAH/TIDAK ADA)");
  assert.equal(nilai(p, 4, 8), "9990000000000006");
  assert.equal(nilai(p, 5, 1), null);
});

test("Perlu Diperiksa: tulis 'Tidak ada' bila semuanya bersih", async () => {
  const bersih = { ...DATA, baris: [BARIS[0], BARIS[1]] };
  const ws = (await baca(await X.susunBuktiSalur(bersih))).getWorksheet("Perlu Diperiksa");
  assert.equal(nilai(ws, 4, 1), "Tidak ada baris yang perlu diperiksa.");
});

test("Bukti Salur: tanpa baris total di berkas dinyatakan tegas", async () => {
  const ws = (await baca(await X.susunBuktiSalur({ ...DATA, kepala: { ...KEPALA, totalBerkas: null } }))).getWorksheet("Bukti Salur");
  assert.ok(String(nilai(ws, 11, 1)).includes("tidak ada baris total"));
});

test("Pembanding Usulan: ringkasan + dua daftar + catatan dibayar di layanan lain", async () => {
  const ws = (await baca(await X.susunBuktiSalur(DATA))).getWorksheet("Pembanding Usulan");
  const semua = [];
  ws.eachRow((row, r) => semua.push([r, baris(ws, r, 7)]));
  const teks = semua.map(([, b]) => b.join("|")).join("\n");
  assert.ok(teks.includes("Usulan|5|||1500000"), teks);
  assert.ok(teks.includes("Realisasi|4|||1350000"), teks);
  assert.ok(teks.includes("Selisih (realisasi - usulan)|-1|||-150000"), teks);
  assert.ok(teks.includes("DIUSULKAN TETAPI BELUM TEREALISASI (2)"), teks);
  assert.ok(teks.includes("TEREALISASI TETAPI TIDAK DIUSULKAN (1)"), teks);
  assert.ok(teks.includes("9990000000000010|USUL SATU|MEDAN KOTA|KEL A|300000|dibayar di berkas BILAL JENAZAH"), teks);
  assert.ok(teks.includes("9990000000000012|REAL SATU|MEDAN KOTA|KEL A|300000|"), teks);   // daftar kedua tidak memakai kolom catatan
  assert.ok(!teks.includes("REAL SATU|MEDAN KOTA|KEL A|300000|dibayar"), teks);
});

test("Pembanding Usulan: rekap ada tetapi daftar Pembayaran belum dibuat -> tetap catatan, tanpa tabel", async () => {
  const ws = (await baca(await X.susunBuktiSalur({ ...DATA, daftarPembayaranAda: false }))).getWorksheet("Pembanding Usulan");
  assert.ok(String(nilai(ws, 3, 1)).includes("belum dibuat"));
  assert.equal(nilai(ws, 4, 1), null);
});

test("Pembanding Usulan: daftar Pembayaran belum ada -> catatan, tanpa tabel", async () => {
  const ws = (await baca(await X.susunBuktiSalur({ ...DATA, daftarPembayaranAda: false, rekap: null }))).getWorksheet("Pembanding Usulan");
  assert.ok(String(nilai(ws, 3, 1)).includes("belum dibuat"));
  assert.equal(nilai(ws, 4, 1), null);
});

const LAY = (l, o) => ({ layanan: l, sudahImport: true, usulan: { orang: 2, rupiah: 600000 }, realisasi: { orang: 2, rupiah: 600000 }, selisih: { orang: 0, rupiah: 0 }, tidakDitemukan: { orang: 0, rupiah: 0 }, diusulkanTidakTerealisasi: 0, terealisasiTidakDiusulkan: 0, ...o });
const REKAP_BULAN = {
  bulan: "MARET", daftarPembayaranAda: true,
  layanan: [
    LAY("BILAL JENAZAH", {}),
    LAY("IMAM MASJID", { usulan: { orang: 5, rupiah: 1500000 }, realisasi: { orang: 4, rupiah: 1350000 }, selisih: { orang: -1, rupiah: -150000 }, tidakDitemukan: { orang: 1, rupiah: 50000 }, diusulkanTidakTerealisasi: 2, terealisasiTidakDiusulkan: 1,
      daftarDiusulkanTidakTerealisasi: REKAP.daftarDiusulkanTidakTerealisasi, daftarTerealisasiTidakDiusulkan: REKAP.daftarTerealisasiTidakDiusulkan }),
    LAY("GURU MAGHRIB MENGAJI", { sudahImport: false, usulan: { orang: 3, rupiah: 1800000 }, realisasi: { orang: 0, rupiah: 0 }, selisih: { orang: -3, rupiah: -1800000 }, diusulkanTidakTerealisasi: 3 }),
  ],
};

test("Rekap: lembar, kolom, baris per layanan, total, penanda belum diimport", async () => {
  const wb = await baca(await X.susunRekap(REKAP_BULAN));
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Rekap per Layanan", "Daftar Selisih"]);
  const ws = wb.getWorksheet("Rekap per Layanan");
  assert.equal(nilai(ws, 1, 1), "REKAP REALISASI DJPM BULAN MARET 2027");
  assert.equal(nilai(ws, 3, 2), "LAYANAN");
  assert.deepEqual(baris(ws, 4, 13), [1, "BILAL JENAZAH", "SUDAH DIIMPORT", 2, 600000, 2, 600000, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(baris(ws, 5, 13), [2, "IMAM MASJID", "SUDAH DIIMPORT", 5, 1500000, 4, 1350000, -1, -150000, 1, 50000, 2, 1]);
  assert.equal(nilai(ws, 6, 3), "BELUM DIIMPORT");
  assert.equal(ws.getCell(6, 2).fill.fgColor.argb, "FFFEF3C7");
  assert.equal(nilai(ws, 7, 1), "TOTAL");
  assert.deepEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((k) => nilai(ws, 7, k)), [10, 3900000, 6, 1950000, -4, -1950000, 1, 50000, 5, 1]);
});

test("Rekap: Daftar Selisih memuat selisih semua layanan dengan jenis & catatan", async () => {
  const ws = (await (baca(await X.susunRekap(REKAP_BULAN)))).getWorksheet("Daftar Selisih");
  assert.deepEqual(baris(ws, 4, 9), [1, "IMAM MASJID", "DIUSULKAN, BELUM TEREALISASI", "9990000000000010", "USUL SATU", "MEDAN KOTA", "KEL A", 300000, "dibayar di berkas BILAL JENAZAH"]);
  assert.equal(nilai(ws, 5, 5), "USUL DUA");
  assert.deepEqual(baris(ws, 6, 5), [3, "IMAM MASJID", "TEREALISASI, TIDAK DIUSULKAN", "9990000000000012", "REAL SATU"]);
  assert.equal(nilai(ws, 7, 1), null);
  assert.equal(ws.getCell(4, 4).numFmt, "@");
});

test("Rekap: tanpa selisih -> 'Tidak ada selisih'; daftar Pembayaran belum ada -> catatan", async () => {
  const wb = await baca(await X.susunRekap({ bulan: "MARET", daftarPembayaranAda: false, layanan: [LAY("BILAL JENAZAH", { usulan: { orang: 0, rupiah: 0 } })] }));
  assert.equal(nilai(wb.getWorksheet("Daftar Selisih"), 4, 1), "Tidak ada selisih.");
  assert.ok(String(nilai(wb.getWorksheet("Rekap per Layanan"), 7, 1)).includes("belum dibuat"));
});

test("Rekap & Pembanding: waktu daftar Pembayaran yang dipakai dicatat", async () => {
  const rk = (await baca(await X.susunRekap({ ...REKAP_BULAN, daftarPembayaranPer: "24 Des 2027 10.00" }))).getWorksheet("Rekap per Layanan");
  const semua = []; rk.eachRow((row) => semua.push(String(row.values.slice(1).join("|"))));
  assert.ok(semua.some((t) => t.includes("per 24 Des 2027 10.00")), semua.join("\n"));
  const u = (await baca(await X.susunBuktiSalur({ ...DATA, daftarPembayaranPer: "24 Des 2027 10.00" }))).getWorksheet("Pembanding Usulan");
  assert.ok(String(nilai(u, 3, 1)).includes("per 24 Des 2027 10.00"));
});

test("Rekap: bulan tanpa layanan sama sekali tetap menghasilkan berkas sah", async () => {
  const wb = await baca(await X.susunRekap({ bulan: "MARET", daftarPembayaranAda: true, layanan: [] }));
  assert.equal(nilai(wb.getWorksheet("Rekap per Layanan"), 4, 1), "TOTAL");
});
