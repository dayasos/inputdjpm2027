// Rekap Pembayaran R3: Excel "Rekap Pembayaran DJPM 2027.xlsx" disusun di browser (public/js/app-rekap-pembayaran-excel.js). Uji ini menyusun berkas dengan
// exceljs ASLI, lalu MEMBACA BALIK .xlsx-nya: isi sel, RUMUS dan nilai tersimpannya (dihitung ulang oleh penghitung mini di sini), cetak, dan tidak ada data pribadi.
// Rencana: plans/plan-rekap-pembayaran.md 11.6. Data KARANGAN. Jalankan: node --test scripts/uji/rekap-excel.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { muatServer } from "./_harness-server.mjs";

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
globalThis.ExcelJS = require(path.join(akar, "public/js/vendor/exceljs.min.js"));
(0, eval)(fs.readFileSync(path.join(akar, "public/js/app-rekap-pembayaran-excel.js"), "utf8"));
const X = globalThis.djpmRekapExcel;
const R = await muatServer("supabase/functions/api/_shared/rekapPembayaran.ts");

const kosong = () => ({ usulan: [], daftar: [], berkas: [], hasil: [], returBaris: [], dibayarUlang: [], dataRetur: [], bayarGanda: [], bpjsUsulan: [], bpjsRealisasi: [], kasTerisi: true, kasAt: null });
function masukan() {
  const m = kosong();
  const us = (bulan, layanan, orang, rupiah) => m.usulan.push({ bulan, layanan, orang, rupiah });
  const bk = (bulan, layanan, total) => m.berkas.push({ bulan, layanan, totalBerkas: total, totalTerbaca: total, dibuatAt: "2027-02-25T01:00:00Z" });
  const hs = (bulan, layanan, hasil, orang, rupiah) => m.hasil.push({ bulan, layanan, hasil, orang, rupiah, n: orang });
  us("JANUARI", "IMAM MASJID", 2, 600000); m.daftar.push({ bulan: "JANUARI", diperbaruiAt: "2027-01-20T01:00:00Z" });
  us("FEBRUARI", "BILAL JENAZAH", 5, 2000000); us("FEBRUARI", "=CMD()|IMAM", 2, 600000); m.daftar.push({ bulan: "FEBRUARI", diperbaruiAt: "2027-02-20T01:00:00Z" });
  bk("FEBRUARI", "BILAL JENAZAH", 2000000); bk("FEBRUARI", "=CMD()|IMAM", 600000);
  hs("FEBRUARI", "BILAL JENAZAH", "COCOK", 3, 1200000); hs("FEBRUARI", "=CMD()|IMAM", "COCOK", 2, 600000);
  m.returBaris.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", jumlah: [800000] });
  m.dibayarUlang.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 2, rupiah: 800000 });
  m.dataRetur.push({ bulan: "FEBRUARI", n: 2, dibuatAt: "2027-02-28T00:00:00Z" });
  m.bpjsUsulan.push({ bulan: "FEBRUARI", orang: 7, rupiah: 117600 });
  m.bpjsRealisasi.push({ bulan: "FEBRUARI", totalIuran: 134400, totalDibayar: 100800, dibuatAt: "2027-02-27T00:00:00Z" });
  us("MARET", "BILAL JENAZAH", 2, 800000); us("MARET", "IMAM MASJID", 1, 300000); m.daftar.push({ bulan: "MARET", diperbaruiAt: null });
  bk("MARET", "BILAL JENAZAH", 800000); hs("MARET", "BILAL JENAZAH", "COCOK", 2, 800000);
  m.dibayarUlang.push({ bulan: "MARET", layanan: "IMAM MASJID", orang: 1, rupiah: 300000 });
  us("APRIL", "BILAL JENAZAH", 3, 1200000); m.daftar.push({ bulan: "APRIL", diperbaruiAt: null });
  bk("APRIL", "BILAL JENAZAH", 1500000); hs("APRIL", "BILAL JENAZAH", "COCOK", 2, 800000); hs("APRIL", "BILAL JENAZAH", "TIDAK DITEMUKAN", 1, 300000);
  m.returBaris.push({ bulan: "APRIL", layanan: "BILAL JENAZAH", jumlah: [400000] });
  m.dibayarUlang.push({ bulan: "APRIL", layanan: "BILAL JENAZAH", orang: 2, rupiah: 800000 });
  hs("MEI", "IMAM MASJID", "COCOK", 1, 300000); bk("MEI", "IMAM MASJID", 300000);
  return m;
}
const DATA = { sukses: true, ...R.susunRekap(masukan(), "SEMUA"), diambilPada: "2027-03-01T05:00:00Z" };

/** Membaca satu berkas di dalam .xlsx (zip) lewat daftar pusat zip; tanpa dependensi tambahan. */
function bacaDalamZip(buf, nama) {
  const b = Buffer.from(buf);
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  assert.ok(e >= 0, "akhir daftar pusat zip tidak ditemukan");
  let o = b.readUInt32LE(e + 16);
  for (let n = b.readUInt16LE(e + 10); n > 0; n--) {
    const metode = b.readUInt16LE(o + 10), ukuran = b.readUInt32LE(o + 20), pj = b.readUInt16LE(o + 28), ex = b.readUInt16LE(o + 30), kom = b.readUInt16LE(o + 32), lokal = b.readUInt32LE(o + 42);
    if (b.toString("utf8", o + 46, o + 46 + pj) === nama) {
      const dari = lokal + 30 + b.readUInt16LE(lokal + 26) + b.readUInt16LE(lokal + 28);
      const isi = b.subarray(dari, dari + ukuran);
      return (metode === 8 ? zlib.inflateRawSync(isi) : isi).toString("utf8");
    }
    o += 46 + pj + ex + kom;
  }
  throw new Error("tidak ada di zip: " + nama);
}

async function bacaBalik(d = DATA) {
  const wb = new globalThis.ExcelJS.Workbook();
  await wb.xlsx.load(await X.susun(d));
  return wb;
}
const teks = (ws, r, k) => { const v = ws.getCell(r, k).value; return v && typeof v === "object" && !v.formula && v.richText ? v.richText.map((p) => p.text).join("") : v; };
const rumus = (ws, r, k) => { const v = ws.getCell(r, k).value; return v && typeof v === "object" && v.formula ? v.formula : null; };
const hasil = (ws, r, k) => { const v = ws.getCell(r, k).value; return v && typeof v === "object" && "formula" in v ? v.result : v; };
const alamat = (a) => { const m = /^([A-Z]+)(\d+)$/.exec(a); let k = 0; for (const c of m[1]) k = k * 26 + c.charCodeAt(0) - 64; return [Number(m[2]), k]; };

/** Penghitung mini untuk pola rumus yang dipakai berkas ini: +, -, SUM(rentang), IF(L>0,TRUNC(K*10000/L)/10000,"").
 *  Rumus dihitung PERSIS menurut urutan operasinya dengan bilangan pecahan biner (seperti penghitung lembar kerja), bukan memakai hasil server:
 *  rumus yang membagi dulu (TRUNC(K/L,4)) dihitung bagi-dulu sehingga kesalahannya ikut terlihat. */
function hitung(ws, f) {
  const nilai = (a) => { const [r, k] = alamat(a); const v = hasil(ws, r, k); return typeof v === "number" ? v : 0; };
  let m;
  if ((m = /^SUM\(([A-Z]+\d+):([A-Z]+\d+)\)$/.exec(f))) {
    const [r1, k1] = alamat(m[1]), [r2, k2] = alamat(m[2]); let s = 0;
    for (let r = r1; r <= r2; r++) for (let k = k1; k <= k2; k++) { const v = hasil(ws, r, k); if (typeof v === "number") s += v; }
    return s;
  }
  if ((m = /^([A-Z]+\d+)([+-])([A-Z]+\d+)$/.exec(f))) return m[2] === "+" ? nilai(m[1]) + nilai(m[3]) : nilai(m[1]) - nilai(m[3]);
  if ((m = /^IF\(([A-Z]+\d+)>0,TRUNC\(([A-Z]+\d+)\*10000\/([A-Z]+\d+)\)\/10000,""\)$/.exec(f))) {
    return nilai(m[1]) > 0 ? Math.trunc((nilai(m[2]) * 10000) / nilai(m[3])) / 10000 : "";
  }
  if ((m = /^IF\(([A-Z]+\d+)>0,TRUNC\(([A-Z]+\d+)\/([A-Z]+\d+),4\),""\)$/.exec(f))) {
    return nilai(m[1]) > 0 ? Math.trunc((nilai(m[2]) / nilai(m[3])) * 10000) / 10000 : "";
  }
  throw new Error("pola rumus tak dikenal: " + f);
}
function semuaRumus(ws) {
  const daftar = [];
  ws.eachRow((row, r) => row.eachCell((cell, k) => { if (cell.value && typeof cell.value === "object" && cell.value.formula) daftar.push([r, k, cell.value.formula, cell.value.result]); }));
  return daftar;
}

test("nama berkas dan tiga lembar", async () => {
  assert.equal(X.namaBerkas(), "Rekap Pembayaran DJPM 2027.xlsx");
  const wb = await bacaBalik();
  assert.deepEqual(wb.worksheets.map((w) => w.name), ["Rekap Tahunan", "Per Layanan", "Pemeriksaan & Sumber Data"]);
});

test("Rekap Tahunan: kop resmi, Tabel A bertingkat, 12 bulan + JUMLAH, Tabel B, keterangan; TANPA tanda tangan", async () => {
  const ws = (await bacaBalik()).getWorksheet("Rekap Tahunan");
  assert.equal(teks(ws, 1, 1), "REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN");
  assert.equal(teks(ws, 2, 1), "TAHUN 2027");
  assert.match(teks(ws, 3, 1), /^Posisi data: .*WIB$/);
  assert.equal(teks(ws, 5, 1), "TABEL A. KOMPENSASI DJPM PER BULAN");
  assert.deepEqual([2, 4, 6, 8, 10, 12, 13, 14, 16].map((k) => teks(ws, 6, k)), ["USULAN", "TERSALUR BANK", "RETUR REK. DINSOS", "RETUR DIBAYAR ULANG", "JUMLAH TERSALUR", "DASAR % (USULAN LAYANAN YANG BERKASNYA ADA)", "% TERSALUR", "SILPA", "STATUS DATA"]);
  assert.deepEqual([2, 3].map((k) => teks(ws, 7, k)), ["ORANG", "RUPIAH"]);
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => teks(ws, 8 + i, 1)), ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"]);
  assert.equal(teks(ws, 20, 1), "JUMLAH");
  assert.equal(teks(ws, 23, 1), "TABEL B. IURAN BPJS KETENAGAKERJAAN PER BULAN");
  let semua = "";
  ws.eachRow((row) => row.eachCell((c) => { if (typeof c.value === "string") semua += c.value + "\n"; }));
  assert.doesNotMatch(semua, /tanda tangan|mengetahui|kepala dinas|bendahara/i, "K3: tanpa blok tanda tangan");
  assert.match(semua, /KETERANGAN RUMUS/);
  assert.match(semua, /DIPOTONG dua desimal \(TRUNC\)/);
});

test("Tabel A: angka sungguhan (bukan teks); bulan tanpa data KOSONG (bukan 0); status dan warna bulan sebagian", async () => {
  const ws = (await bacaBalik()).getWorksheet("Rekap Tahunan");
  const feb = 9, jan = 8, juni = 13;
  assert.deepEqual([2, 3, 4, 5, 6, 7, 8, 9].map((k) => hasil(ws, feb, k)), [7, 2600000, 5, 1800000, 2, 800000, 2, 800000]);
  assert.equal(typeof hasil(ws, feb, 3), "number");
  assert.equal(ws.getCell(feb, 3).numFmt, "#,##0");
  assert.equal(hasil(ws, feb, 10), 7); assert.equal(hasil(ws, feb, 11), 2600000); assert.equal(hasil(ws, feb, 12), 2600000);
  assert.equal(hasil(ws, feb, 13), 1); assert.equal(ws.getCell(feb, 13).numFmt, "0.00%");
  assert.deepEqual([14, 15].map((k) => rumus(ws, feb, k)), ["F9-H9", "G9-I9"], "SILPA 0 tetap rumus (exceljs tidak menyimpan hasil 0; berkas memaksa hitung ulang saat dibuka)");
  assert.equal(teks(ws, feb, 16), "LENGKAP");
  // Januari: hanya daftar -> usulan ada, sisanya kosong
  assert.deepEqual([2, 3].map((k) => hasil(ws, jan, k)), [2, 600000]);
  for (let k = 4; k <= 15; k++) assert.ok(ws.getCell(jan, k).value === null || ws.getCell(jan, k).value === undefined, "Januari kolom " + k + " harus kosong");
  assert.equal(teks(ws, jan, 16), "MENUNGGU BERKAS BANK");
  for (let k = 2; k <= 15; k++) assert.ok(ws.getCell(juni, k).value == null, "Juni kolom " + k + " harus kosong, bukan 0");
  assert.equal(teks(ws, juni, 16), "BELUM ADA");
  // Maret sebagian: kuning + teks SEBAGIAN yang menyebut layanan kurang; persen sementara tetap dihitung dari layanan berkas
  const mar = 10;
  assert.match(teks(ws, mar, 16), /^SEBAGIAN \(berkas belum ada: IMAM MASJID\)$/);
  assert.equal(ws.getCell(mar, 1).fill.fgColor.argb, "FFFEF3C7");
  assert.equal(hasil(ws, mar, 12), 800000);
  // April: SILPA negatif apa adanya
  assert.deepEqual([14, 15].map((k) => hasil(ws, 11, k)), [-1, -400000]);
});

test("Rumus Excel: kolom turunan dan JUMLAH adalah RUMUS, nilai tersimpan = hasil hitung ulang, persen DIPOTONG (TRUNC)", async () => {
  const ws = (await bacaBalik()).getWorksheet("Rekap Tahunan");
  assert.equal(rumus(ws, 9, 11), "E9+I9");
  assert.equal(rumus(ws, 9, 10), "D9+H9");
  assert.equal(rumus(ws, 9, 13), 'IF(L9>0,TRUNC(K9*10000/L9)/10000,"")');
  assert.equal(rumus(ws, 9, 15), "G9-I9");
  assert.equal(rumus(ws, 20, 3), "SUM(C8:C19)");
  assert.equal(rumus(ws, 20, 13), 'IF(L20>0,TRUNC(K20*10000/L20)/10000,"")');
  const daftar = semuaRumus(ws);
  assert.ok(daftar.length > 40, "jumlah rumus: " + daftar.length);
  for (const [r, k, f, tersimpan] of daftar) {
    const baru = hitung(ws, f);
    const t = tersimpan === undefined ? (baru === "" ? "" : 0) : tersimpan;   // exceljs membuang hasil tersimpan 0/kosong
    if (typeof baru === "number" && !Number.isInteger(baru) && baru < 1.5) assert.ok(Math.abs(baru - t) < 1e-9, `sel ${r},${k} ${f}: ${baru} != ${t}`);
    else assert.equal(t, baru, `sel ${r},${k} ${f}`);
  }
  // pemotongan: 2.200.000 / 2.600.000 = 84,615% -> 84,61% (bukan 84,62%)
  const m = masukan();
  m.dibayarUlang = [{ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 1, rupiah: 400000 }];
  const d2 = { sukses: true, ...R.susunRekap(m, "SEMUA"), diambilPada: "2027-03-01T05:00:00Z" };
  const w2 = (await bacaBalik(d2)).getWorksheet("Rekap Tahunan");
  assert.equal(hasil(w2, 9, 13), 0.8461);
  assert.equal(hitung(w2, rumus(w2, 9, 13)), 0.8461);
});

test("Persen dihitung KALI-DULU di Excel, sama dengan layar: 81.300.000 / 100.000.000 = 81,30% (bukan 81,29%) di Rekap Tahunan, JUMLAH, dan Per Layanan", async () => {
  // Bagi-dulu dengan pecahan biner: 0,813 * 10000 = 8129,999... -> terpotong 81,29%. Ini alasan rumusnya TRUNC(K*10000/L)/10000.
  assert.equal(Math.trunc((81300000 / 100000000) * 10000), 8129, "skenario uji memang memicu salah potong bila membagi dulu");
  const m = kosong();
  m.usulan.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 250, rupiah: 100000000 });
  m.daftar.push({ bulan: "FEBRUARI", diperbaruiAt: "2027-02-20T01:00:00Z" });
  m.berkas.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", totalBerkas: 100000000, totalTerbaca: 100000000, dibuatAt: "2027-02-25T01:00:00Z" });
  m.hasil.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", hasil: "COCOK", orang: 203, rupiah: 81300000, n: 203 });
  const d = { sukses: true, ...R.susunRekap(m, "SEMUA"), diambilPada: "2027-03-01T05:00:00Z" };
  assert.equal(d.bulan[1].persen, 81.3, "layar/server: 81,30%");
  const wb = await bacaBalik(d);
  const ws = wb.getWorksheet("Rekap Tahunan");
  for (const r of [9, 20]) {
    assert.equal(hitung(ws, rumus(ws, r, 13)), 0.813, "baris " + r);
    assert.ok(Math.abs(hasil(ws, r, 13) - 0.813) < 1e-12, "nilai tersimpan baris " + r);
  }
  const wl = wb.getWorksheet("Per Layanan");
  assert.equal(teks(wl, 6, 2), "BILAL JENAZAH");
  assert.equal(hitung(wl, rumus(wl, 6, 18)), 0.813);
});

test("Tahun mengikuti jawaban server (TAHUN_AKTIF bisa 2028): kop, kaki halaman, dan nama berkas; tanpa tahun = 2027", async () => {
  const d = { ...DATA, tahun: 2028 };
  const wb = await bacaBalik(d);
  for (const ws of wb.worksheets) assert.match(teks(ws, 2, 1), /^TAHUN 2028/, ws.name);
  assert.equal(X.namaBerkas(), "Rekap Pembayaran DJPM 2028.xlsx");
  assert.match(wb.worksheets[0].headerFooter.oddFooter, /DJPM 2028/);
  const wb2 = await bacaBalik(DATA);   // tanpa tahun: kembali 2027, tidak terbawa dari penyusunan sebelumnya
  assert.match(teks(wb2.worksheets[0], 2, 1), /^TAHUN 2027/);
  assert.equal(X.namaBerkas(), "Rekap Pembayaran DJPM 2027.xlsx");
});

test("Lebar kolom diatur (kolom Status lebar, kolom angka cukup untuk ribuan) agar terbaca dan tercetak rapi", async () => {
  const wb = await bacaBalik();
  const r = wb.getWorksheet("Rekap Tahunan");
  assert.equal(r.getColumn(16).width, 34);
  assert.ok(r.getColumn(3).width >= 15 && r.getColumn(1).width >= 14);
  assert.equal(wb.getWorksheet("Per Layanan").getColumn(2).width, 30);
  assert.equal(wb.getWorksheet("Pemeriksaan & Sumber Data").getColumn(4).width, 62);
});

test("Tabel B BPJS: tagihan, tidak dibayarkan (rumus), dibayar, selisih (rumus), JUMLAH; bulan tanpa invoice kosong", async () => {
  const ws = (await bacaBalik()).getWorksheet("Rekap Tahunan");
  const b0 = 25, feb = b0 + 1;   // header Tabel B di baris 24
  assert.equal(teks(ws, 24, 2), "POTONGAN PESERTA (ORANG | RUPIAH)");
  assert.equal(teks(ws, feb, 1), "Februari");
  assert.deepEqual([2, 3, 4, 6, 8, 10].map((k) => hasil(ws, feb, k)), [7, 117600, 134400, 33600, 100800, -16800]);
  assert.equal(rumus(ws, feb, 6), "D26-H26");
  assert.equal(rumus(ws, feb, 10), "H26-C26");
  assert.equal(teks(ws, feb, 12), "INVOICE DIIMPOR");
  assert.equal(ws.getCell(feb, 10).fill.fgColor.argb, "FFFDE2E2", "selisih != 0 diwarnai");
  assert.ok(ws.getCell(b0, 3).value == null && ws.getCell(b0, 4).value == null, "Januari tanpa BPJS: kosong");
  assert.equal(teks(ws, b0, 12), "BELUM ADA");
  assert.equal(teks(ws, b0 + 12, 1), "JUMLAH");
  assert.deepEqual([3, 4, 6, 8, 10].map((k) => hasil(ws, b0 + 12, k)), [117600, 134400, 33600, 100800, -16800]);
  assert.equal(rumus(ws, b0 + 12, 4), "SUM(D25:D36)");
});

test("Per Layanan: baris bulan x layanan, rumus jumlah tersalur/SILPA/persen, layanan belum diimpor dikosongkan (kuning)", async () => {
  const ws = (await bacaBalik()).getWorksheet("Per Layanan");
  const baris = [];
  ws.eachRow((row, r) => { if (r >= 6 && typeof teks(ws, r, 1) === "string" && /^[A-Z][a-z]+$/.test(teks(ws, r, 1))) baris.push(r); });
  const cari = (bulan, lay) => baris.find((r) => teks(ws, r, 1) === bulan && teks(ws, r, 2) === lay);
  const fb = cari("Februari", "BILAL JENAZAH");
  assert.deepEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((k) => hasil(ws, fb, k)), [5, 2000000, 3, 1200000, 2, 800000, 2, 800000, 5, 2000000]);
  assert.deepEqual([14, 15].map((k) => rumus(ws, fb, k)), [`H${fb}-J${fb}`, `I${fb}-K${fb}`], "SILPA 0 = rumus (hasil 0 tidak disimpan exceljs; hitung ulang saat dibuka)");
  assert.equal(hasil(ws, fb, 18), 1);
  assert.equal(rumus(ws, fb, 13), `G${fb}+K${fb}`);
  const mi = cari("Maret", "IMAM MASJID");
  assert.equal(teks(ws, mi, 3), "BELUM DIIMPOR");
  assert.equal(ws.getCell(mi, 1).fill.fgColor.argb, "FFFEF3C7");
  assert.ok(ws.getCell(mi, 6).value == null && ws.getCell(mi, 13).value == null && ws.getCell(mi, 18).value == null);
  assert.deepEqual([10, 11].map((k) => hasil(ws, mi, k)), [1, 300000], "dibayar ulang layanan belum diimpor tetap terlihat di sini");
  const ap = cari("April", "BILAL JENAZAH");
  assert.deepEqual([16, 17].map((k) => hasil(ws, ap, k)), [1, 300000]);
  assert.equal(ws.getCell(ap, 15).fill.fgColor.argb, "FFFDE2E2");
  for (const [r, k, f, tersimpan] of semuaRumus(ws)) {
    const baru = hitung(ws, f);
    const t = tersimpan === undefined ? (baru === "" ? "" : 0) : tersimpan;
    assert.ok(typeof baru === "number" ? Math.abs(baru - t) < 1e-9 : baru === t, `Per Layanan sel ${r},${k} ${f}: ${baru} != ${t}`);
  }
});

test("Pemeriksaan & Sumber Data: daftar Perlu perhatian (kode + pesan), status dan waktu sumber per bulan, catatan sumber", async () => {
  const ws = (await bacaBalik()).getWorksheet("Pemeriksaan & Sumber Data");
  assert.match(teks(ws, 4, 1), /^PERLU PERHATIAN \(\d+\)$/);
  assert.deepEqual([1, 2, 3, 4].map((k) => teks(ws, 5, k)), ["TINGKAT", "BULAN", "KODE", "PESAN"]);
  const kode = [];
  ws.eachRow((row, r) => { if (r > 5 && /^A\d$/.test(String(teks(ws, r, 3)))) kode.push(teks(ws, r, 3)); });
  assert.ok(["A1", "A2", "A5", "A6"].every((k) => kode.includes(k)), kode.join());
  assert.equal(kode.length, DATA.perhatian.length);
  let semua = "";
  ws.eachRow((row) => row.eachCell((c) => { if (typeof c.value === "string") semua += c.value + "\n"; }));
  assert.match(semua, /STATUS DAN WAKTU SUMBER DATA PER BULAN/);
  assert.match(semua, /Data Retur: .*WIB; Invoice BPJS: .*WIB/);
  assert.match(semua, /CATATAN SUMBER/);
  assert.match(semua, /tidak memuat nama, NIK, maupun nomor rekening/);
});

test("Rekening Kas belum disetel: dinyatakan di catatan sumber", async () => {
  const m = masukan(); m.kasTerisi = false;
  const ws = (await bacaBalik({ sukses: true, ...R.susunRekap(m, "SEMUA"), diambilPada: "2027-03-01T05:00:00Z" })).getWorksheet("Pemeriksaan & Sumber Data");
  let semua = ""; ws.eachRow((row) => row.eachCell((c) => { if (typeof c.value === "string") semua += c.value + "\n"; }));
  assert.match(semua, /REKENING KAS BELUM DISETEL/);
});

test("Teks tidak pernah menjadi rumus: nama layanan berawalan '=' tersimpan sebagai teks", async () => {
  const wb = await bacaBalik();
  const ws = wb.getWorksheet("Per Layanan");
  let ditemukan = false;
  ws.eachRow((row, r) => { const v = ws.getCell(r, 2).value; if (typeof v === "string" && v.startsWith("=CMD")) { ditemukan = true; assert.equal(typeof v, "string"); assert.equal(ws.getCell(r, 2).numFmt, "@"); } });
  assert.ok(ditemukan, "layanan berawalan = harus ada sebagai teks");
  for (const w of wb.worksheets) w.eachRow((row) => row.eachCell((c) => { if (c.value && typeof c.value === "object" && c.value.formula) assert.doesNotMatch(c.value.formula, /CMD|HYPERLINK/i); }));
});

test("Berkas memaksa Excel menghitung ulang saat dibuka (exceljs tidak menyimpan hasil rumus 0/kosong); baris Perlu perhatian TINGGI berwarna, SEDANG tidak", async () => {
  const wb = await bacaBalik();
  assert.match(bacaDalamZip(await X.susun(DATA), "xl/workbook.xml"), /<calcPr [^>]*fullCalcOnLoad="1"/);
  const ws = wb.getWorksheet("Pemeriksaan & Sumber Data");
  const tinggi = DATA.perhatian.filter((p) => p.tingkat === "TINGGI").length;
  assert.ok(tinggi > 0 && tinggi < DATA.perhatian.length, "data uji memuat kedua tingkat");
  for (let k = 0; k < DATA.perhatian.length; k++) {
    const sel = ws.getCell(6 + k, 1);
    assert.equal(sel.value, DATA.perhatian[k].tingkat);
    if (DATA.perhatian[k].tingkat === "TINGGI") assert.equal(sel.fill.fgColor.argb, "FFFDE2E2"); else assert.ok(!sel.fill || !sel.fill.fgColor || sel.fill.fgColor.argb !== "FFFDE2E2");
  }
});

test("Cetak: A4 landscape, muat 1 halaman lebar, nomor halaman di kaki, judul kolom berulang (lembar panjang), kolom pertama dibekukan", async () => {
  const wb = await bacaBalik();
  for (const ws of wb.worksheets) {
    assert.equal(ws.pageSetup.orientation, "landscape", ws.name);
    assert.equal(ws.pageSetup.paperSize, 9, ws.name);
    assert.equal(ws.pageSetup.fitToPage, true, ws.name);
    assert.equal(ws.pageSetup.fitToWidth, 1, ws.name);
    assert.equal(ws.pageSetup.fitToHeight, 0, ws.name);
    assert.match(ws.headerFooter.oddFooter, /Halaman &P dari &N/, ws.name);
  }
  assert.equal(wb.getWorksheet("Per Layanan").pageSetup.printTitlesRow, "4:5");
  assert.equal(wb.getWorksheet("Pemeriksaan & Sumber Data").pageSetup.printTitlesRow, "5:5");
  assert.equal(wb.getWorksheet("Rekap Tahunan").views[0].xSplit, 1);
  assert.equal(wb.getWorksheet("Per Layanan").views[0].ySplit, 5);
  // Lembar Pemeriksaan tidak dibekukan: tidak boleh ada <pane> beku tanpa baris/kolom beku (tak wajar bagi Excel).
  const xml3 = bacaDalamZip(await X.susun(DATA), "xl/worksheets/sheet3.xml");
  assert.doesNotMatch(xml3, /<pane\b/);
  for (const n of [1, 2]) assert.match(bacaDalamZip(await X.susun(DATA), `xl/worksheets/sheet${n}.xml`), /<pane [^>]*xSplit="\d"[^>]*state="frozen"/);
});

test("Tiap lembar memuat kop + 'Posisi data' (lembar bisa dicetak terpisah); nama lembar bertanda & tetap ter-escape di XML", async () => {
  const wb = await bacaBalik();
  for (const ws of wb.worksheets) {
    assert.equal(teks(ws, 1, 1), "REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN", ws.name);
    assert.match(teks(ws, 3, 1), /^Posisi data: .*2027.*WIB$/, ws.name);
  }
  assert.equal(teks(wb.getWorksheet("Per Layanan"), 2, 1), "TAHUN 2027 - RINCIAN PER LAYANAN");
  const xml = bacaDalamZip(await X.susun(DATA), "xl/workbook.xml");
  assert.match(xml, /name="Pemeriksaan &amp; Sumber Data"/);
  assert.match(xml, /&apos;Pemeriksaan &amp; Sumber Data&apos;!\$5:\$5/);
});

test("Tanpa data pribadi: tidak ada NIK 16 digit, nomor rekening, atau nama penerima di seluruh sel", async () => {
  const wb = await bacaBalik();
  for (const ws of wb.worksheets) ws.eachRow((row) => row.eachCell((c) => {
    if (typeof c.value === "string") assert.doesNotMatch(c.value, /\d{10,}/, c.value);
  }));
});

test("Data kosong total: berkas tetap tersusun (kop, 12 bulan kosong, 'Tidak ada yang perlu diperhatikan')", async () => {
  const d = { sukses: true, ...R.susunRekap(kosong(), "SEMUA"), diambilPada: "2027-03-01T05:00:00Z" };
  const wb = await bacaBalik(d);
  const ws = wb.getWorksheet("Rekap Tahunan");
  assert.equal(teks(ws, 8, 16), "BELUM ADA");
  assert.ok(ws.getCell(8, 3).value == null);
  assert.match(teks(wb.getWorksheet("Pemeriksaan & Sumber Data"), 6, 1), /Tidak ada yang perlu diperhatikan/);
  assert.match(teks(wb.getWorksheet("Per Layanan"), 6, 1), /Belum ada data layanan/);
});
