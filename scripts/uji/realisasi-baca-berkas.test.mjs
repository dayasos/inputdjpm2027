// Realisasi DJPM: pembaca Excel Bukti Salur Bank Sumut (public/js/realisasi-baca-berkas.js). Rencana: plans/plan-realisasi.md (3.1, 7).
// Berkas dibuat dengan exceljs ASLI (bundel yang sama dengan browser) lalu DIBACA BALIK dari .xlsx sungguhan. Data KARANGAN (rekening 9990...).
// Uji terakhir memakai 16 berkas bank ASLI bila ada di komputer ini (folder "Realisasi lama"; TIDAK ada di repo) dan hanya memeriksa angka.
// Jalankan: node --test scripts/uji/realisasi-baca-berkas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ExcelJS = require(path.join(akar, "public/js/vendor/exceljs.min.js"));
const B = require(path.join(akar, "public/js/realisasi-baca-berkas.js"));

const JUDUL = ["No", "NIP", "No Rekening", "Nama Penerima Gaji", "Kode Instansi", "Kode Bendahara Total Penghasilan", "Total Potongan", "", "Total Gaji"];
const JUDUL_ULANG = ["No", "No Rekening", "Nama Penerima Gaji", "Kode Bendahara Total Penghasilan", "Total Potongan", "Total Gaji"];

/** Baris data berbentuk bank: A No, B NIP, C Rekening, D Nama, E Kode Instansi, F Kode Bendahara, G Total Penghasilan, H Potongan, I Total Gaji. */
const data = (no, rek, nama, jumlah, gaji = jumlah) => [String(no), rek, rek, nama, "00009683", "0000009683", jumlah, "0.00", gaji];

async function bukuDari(lembar, tulis = (wb) => wb.xlsx.writeBuffer()) {
  const wb = new ExcelJS.Workbook();
  for (const l of lembar) {
    const ws = wb.addWorksheet(l.nama || "Bukti Salur");
    if (l.tersembunyi) ws.state = "hidden";
    l.baris.forEach((b, i) => b.forEach((v, c) => { if (v !== "" && v !== null && v !== undefined) ws.getCell(i + 1, c + 1).value = v; }));
  }
  return await tulis(wb);
}
const baca = async (lembar) => B.bacaBerkas(await bukuDari(lembar), ExcelJS);

const KEPALA = [["Halaman 1"], ["BANK SUMUT 100 - ", "", "", "", ": rpt-UM020600 : 11/23/26 12:00 AM Hal 1 dari 3"], JUDUL];
const TOTAL = (v) => ["", "", "", "", "", v, "", "0.00", v];
const BERKAS_BAIK = [
  ...KEPALA,
  data(1, "99900000000001", "WARGA SATU", "400,000.00"),
  data(2, "99900000000002", "  WARGA   DUA ", "400,000.00"),
  ["Halaman 2"],
  JUDUL_ULANG,
  data(3, "99900000000003", "DINSOS MEDAN/RETUR 4 REK", "1,600,000.00"),
  TOTAL("2,400,000.00"),
  ["Printed By :", "b1398"],
];

test("berkas bentuk bank: baris data terbaca, 'Halaman N', judul berulang, dan 'Printed By' dilewati; total berkas terbaca", async () => {
  const h = await baca([{ baris: BERKAS_BAIK }]);
  assert.deepEqual(h.daftar.map((d) => [d.rekening, d.nama, d.jumlah, d.baris]), [
    ["99900000000001", "WARGA SATU", 400000, 4],
    ["99900000000002", "WARGA DUA", 400000, 5],
    ["99900000000003", "DINSOS MEDAN/RETUR 4 REK", 1600000, 8],
  ]);
  assert.equal(h.jumlahBaris, 3);
  assert.equal(h.jumlahTerbaca, 2400000);
  assert.equal(h.totalBerkas, 2400000);
  assert.deepEqual(h.totalKandidat, [2400000]);
  assert.equal(h.namaLembar, "Bukti Salur");
  assert.equal(h.tanggalKepala, "11/23/26");   // tanggal cetak di kepala laporan, apa adanya
});

test("tanggal kepala: kosong bila tidak ada; angka di baris data/judul tidak dianggap tanggal kepala", async () => {
  const tanpa = await baca([{ baris: [["Halaman 1"], ["BANK SUMUT"], ...BERKAS_BAIK.slice(2)] }]);
  assert.equal(tanpa.tanggalKepala, "");
  const dataBertanggal = await baca([{ baris: [["Halaman 1"], ["BANK SUMUT"], JUDUL, data(1, "99900000000001", "WARGA 1/2/27", "400,000.00"), TOTAL("400,000.00")] }]);
  assert.equal(dataBertanggal.tanggalKepala, "");
});

test("baris retur: kolom Total Gaji KOSONG, jumlah hanya di Total Penghasilan -> tetap terbaca (bentuk nyata berkas asli)", async () => {
  const h = await baca([{ baris: [...KEPALA, data(1, "99900000000001", "WARGA SATU", "400,000.00"),
    ["2", "10001020227884", "10001020227884", "DINSOS MEDAN/RETUR 8 REK", "00009737", "0000009737", "3,200,000.00", "0.00 3,200,000.00", ""],
    TOTAL("3,600,000.00")] }]);
  assert.deepEqual(h.daftar.map((d) => d.jumlah), [400000, 3200000]);
  assert.equal(h.jumlahTerbaca, 3600000);
  assert.equal(h.totalBerkas, 3600000);
});

test("berkas tanpa kolom Total Gaji (judul tidak bergeser, seperti Guru Sekolah Hindu): jumlah dari Total Penghasilan", async () => {
  const judul = ["No", "NIP", "No Rekening", "Nama Penerima Gaji", "Kode Instansi", "Kode Bendahara", "Total Penghasilan", "Total Potongan", "", "Total Gaji"];
  const baris = (no, rek, nama, v) => [String(no), rek, rek, nama, "00009753", "0000009753", v, "0.00", "", v];
  const h = await baca([{ baris: [["Halaman 1"], ["BANK SUMUT"], judul, baris(1, "99900000000001", "WARGA SATU", "300,000.00"),
    baris(2, "99900000000002", "WARGA DUA", "300,000.00"), ["", "", "", "", "", "", "600,000.00", "0.00", "", "600,000.00"], ["Printed By :"]] }]);
  assert.deepEqual(h.daftar.map((d) => d.jumlah), [300000, 300000]);
  assert.equal(h.totalBerkas, 600000);
});

test("Total Gaji dan Total Penghasilan berbeda (ada potongan): yang dipakai Total Gaji, dan jumlahnya dicatat", async () => {
  const h = await baca([{ baris: [...KEPALA, data(1, "99900000000001", "WARGA SATU", "400,000.00", "390,000.00"), TOTAL("390,000.00")] }]);
  assert.equal(h.daftar[0].jumlah, 390000);
  assert.equal(h.bedaGajiPenghasilan, 1);
  assert.equal(h.totalBerkas, 390000);
});

test("format angka: gaya Indonesia, 'Rp', angka Excel sungguhan; pecahan bukan nol ditolak", async () => {
  assert.equal(B.parseJumlah("1,600,000.00"), 1600000);
  assert.equal(B.parseJumlah("1.600.000,00"), 1600000);
  assert.equal(B.parseJumlah("Rp 300.000"), 300000);
  assert.equal(B.parseJumlah("300000"), 300000);
  assert.equal(B.parseJumlah("300000.00"), 300000);
  assert.equal(B.parseJumlah(400000), 400000);
  assert.equal(B.parseJumlah({ formula: "A1", result: 250000 }), 250000);
  assert.equal(B.parseJumlah("0.00"), 0);
  for (const salah of ["", "abc", "Halaman 2", "1,5", "300.5", "12.34.56", null, undefined, 400000.5, NaN, "Printed By :"]) assert.equal(B.parseJumlah(salah), null, String(salah));
  const h = await baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "1.600.000,00"), data(2, "99900000000002", "B", "Rp 300.000"),
    ["3", "99900000000003", "99900000000003", "C", "", "", 400000, "0.00", 400000], TOTAL("2.300.000,00")] }]);
  assert.deepEqual(h.daftar.map((d) => d.jumlah), [1600000, 300000, 400000]);
  assert.equal(h.totalBerkas, 2300000);
});

test("rekening berspasi/bertitik/bertanda petik dirapikan, nol di depan dipertahankan; rekening berupa ANGKA dicatat; angka terlalu besar ditolak", async () => {
  const h = await baca([{ baris: [...KEPALA, data(1, " 9990-0000.0000 01 ", "A", "400,000.00"), data(2, "0099900000000002", "B", "400,000.00"),
    ["3", 99900000000003, 99900000000003, "C", "", "", "400,000.00", "0.00", "400,000.00"]] }]);
  assert.deepEqual(h.daftar.map((d) => d.rekening), ["99900000000001", "0099900000000002", "99900000000003"]);
  assert.equal(h.berupaAngka, 1);
  await assert.rejects(baca([{ baris: [...KEPALA, ["1", "", 99900000000000000000, "A", "", "", "400,000.00", "0.00", "400,000.00"]] }]), /Baris Excel ke-4.*tidak utuh/);
});

test("tanpa baris total: totalBerkas null (pemanggil yang meminta konfirmasi); total beda dari jumlah terbaca: angka terbesar jadi pembanding", async () => {
  const tanpa = await baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.00"), ["Printed By :"]] }]);
  assert.equal(tanpa.totalBerkas, null);
  assert.deepEqual(tanpa.totalKandidat, []);
  const beda = await baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.00"), data(2, "99900000000002", "B", "400,000.00"), TOTAL("1,200,000.00")] }]);
  assert.equal(beda.jumlahTerbaca, 800000);
  assert.equal(beda.totalBerkas, 1200000);
  assert.notEqual(beda.totalBerkas, beda.jumlahTerbaca);
});

test("beberapa angka sesudah data terakhir: yang SAMA dengan jumlah terbaca dipilih, bukan sekadar yang terbesar", async () => {
  const h = await baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.00"), data(2, "99900000000002", "B", "400,000.00"),
    TOTAL("800,000.00"), ["Catatan", "", "", "", "", "9,999,000,000.00"], ["Printed By :"]] }]);
  assert.equal(h.jumlahTerbaca, 800000);
  assert.equal(h.totalBerkas, 800000);
  assert.deepEqual([...h.totalKandidat].sort((x, y) => x - y), [800000, 9999000000]);
});

test("lembar: dua lembar berisi data ditolak (tidak ada yang terlewat diam-diam); lembar tersembunyi dan lembar tanpa judul dilewati", async () => {
  const satu = { nama: "A", baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.00"), TOTAL("400,000.00")] };
  await assert.rejects(baca([satu, { ...satu, nama: "B" }]), /beberapa lembar \("A", "B"\)/);
  const h = await baca([{ nama: "Catatan", baris: [["bukan data"], ["apa saja"]] }, { ...satu, nama: "Tersembunyi", tersembunyi: true, baris: [...KEPALA, data(1, "99900000000009", "X", "400,000.00")] }, satu]);
  assert.equal(h.namaLembar, "A");
  assert.equal(h.jumlahBaris, 1);
  await assert.rejects(baca([{ baris: [["bukan"], ["berkas bank"]] }]), /"No Rekening" tidak ditemukan/);
  await assert.rejects(baca([{ baris: KEPALA }]), /Tidak ada baris data/);
  await assert.rejects(baca([{ baris: [["No", "No Rekening", "Nama"], ["1", "99900000000001", "A"]] }]), /Kolom jumlah/);
});

test("tidak ada baris dibuang diam-diam: rekening tanpa jumlah, jumlah nol/pecahan, atau rekening angka 5-9 / 21+ digit -> GAGAL dengan nomor baris", async () => {
  await assert.rejects(baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "")] }]), /Baris Excel ke-4: jumlah tidak terbaca/);
  await assert.rejects(baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "0.00")] }]), /Baris Excel ke-4: jumlah tidak terbaca/);
  await assert.rejects(baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.50")] }]), /Baris Excel ke-4: jumlah tidak terbaca/);
  await assert.rejects(baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.00"), data(2, "999000001", "B", "400,000.00")] }]), /Baris Excel ke-5.*9 digit/);
  await assert.rejects(baca([{ baris: [...KEPALA, data(1, "99900000000001", "A", "400,000.00"), data(2, "999000000000000000001", "B", "400,000.00")] }]), /Baris Excel ke-5.*21 digit/);
});

test("batas 5.000 baris data; berkas bukan .xlsx ditolak dengan pesan ramah", async () => {
  const banyak = Array.from({ length: 5001 }, (_, i) => data(i + 1, String(99900000000000 + i), "A", "400,000.00"));
  await assert.rejects(baca([{ baris: [...KEPALA, ...banyak] }]), /maksimal 5000/);
  const pas = await baca([{ baris: [...KEPALA, ...banyak.slice(0, 5000), TOTAL("2,000,000,000.00")] }]);
  assert.equal(pas.jumlahBaris, 5000);
  await assert.rejects(B.bacaBerkas(Buffer.from("rekening,nama\n99900000000001,A\n"), ExcelJS), /\.xlsx/);
});

test("kabel: pembaca tidak menyentuh DOM, dan batas barisnya sama dengan batas server", () => {
  const sumber = fs.readFileSync(path.join(akar, "public/js/realisasi-baca-berkas.js"), "utf8");
  assert.doesNotMatch(sumber.replace(/\/\*[\s\S]*?\*\//g, ""), /\bdocument\b|\bwindow\b|innerHTML/);
  const server = fs.readFileSync(path.join(akar, "supabase/functions/api/_shared/realisasiCocok.ts"), "utf8");
  assert.equal(Number(/BATAS_BARIS_REALISASI = (\d+)/.exec(server)[1]), B.BATAS_BARIS);
});

// ---------------------------------------------------------------- berkas bank ASLI (hanya di komputer admin; TIDAK ada di repo)
const DIR_ASLI = process.env.REALISASI_BERKAS_DIR || path.resolve(akar, "..", "Realisasi lama");
const berkasAsli = fs.existsSync(DIR_ASLI) ? fs.readdirSync(DIR_ASLI).filter((f) => /^Bukti Salur .*\.xlsx$/i.test(f)) : [];
test("berkas bank ASLI: setiap berkas terbaca, tanpa rekening ganda, dan jumlah terbaca = total di berkas (hanya angka diperiksa)", { skip: berkasAsli.length === 0 ? "berkas asli tidak ada di komputer ini" : false }, async () => {
  for (const f of berkasAsli) {
    const h = await B.bacaBerkas(fs.readFileSync(path.join(DIR_ASLI, f)), ExcelJS);
    assert.ok(h.jumlahBaris > 0, f);
    assert.equal(new Set(h.daftar.map((d) => d.rekening)).size, h.jumlahBaris, "rekening ganda: " + f);
    assert.ok(h.daftar.every((d) => /^\d{14}$/.test(d.rekening) && d.jumlah > 0 && d.jumlah % 1000 === 0), "bentuk baris: " + f);
    assert.equal(h.totalBerkas, h.jumlahTerbaca, "total berkas: " + f);
    assert.equal(h.berupaAngka, 0, f);
  }
});
