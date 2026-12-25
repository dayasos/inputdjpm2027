// Realisasi BPJS TK: pembaca invoice BPJS Ketenagakerjaan (public/js/realisasi-bpjs-baca-berkas.js) + pustaka SheetJS yang disalin ke repo.
// Rencana: plans/plan-realisasi-bpjs.md (3.1, 3.2, 7). Berkas uji dibuat dengan SheetJS ASLI (bookType 'biff8' = .xls sungguhan dan 'xlsx') lalu DIBACA BALIK.
// Data KARANGAN (NIK 9990..., nama WARGA ...). Uji terakhir memakai invoice ASLI bila BERKAS_BPJS_ASLI menunjuk ke berkasnya (TIDAK ada di repo;
// hanya angka yang diperiksa). Jalankan: node --test scripts/uji/realisasi-bpjs-baca-berkas.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BERKAS_XLSX = path.join(akar, "public/js/vendor/xlsx.full.min.js");
const XLSX = require(BERKAS_XLSX);
const B = require(path.join(akar, "public/js/realisasi-bpjs-baca-berkas.js"));

const JUDUL = ["Jenis", "NIK", "Nama Lengkap", "Jenis Pekerjaan", "Bulan Program", "Paket", "Upah", "Iuran JHT", "Iuran JKK", "Iuran JKM", "Total Iuran",
  "Autodebit", "Aktif di NPW", "Tagihan di NPW", "Meninggal Dunia", "Klaim JKK/JKM (Meninggal)", "Terdaftar KUR", "Usia"];
/** Satu baris bentuk invoice asli: SEMUA sel teks. */
const baris = (nik, nama, lain = {}) => {
  const b = ["MUTASI_UPAH", nik, nama, "P031", "1", "JKM, JKK", "1000000", "0", "10000", "6800", "16800", "", "", "", "", "", "", ""];
  for (const [k, v] of Object.entries(lain)) b[Number(k)] = v;
  return b;
};
const nik = (n) => "99900000000" + String(n).padStart(5, "0");

/** Buku kerja -> byte berkas sungguhan. lembar: [{nama, baris, tersembunyi}] */
function buat(lembar, bookType = "biff8") {
  const wb = XLSX.utils.book_new();
  lembar.forEach((l, i) => {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(l.baris), l.nama || "Detail Iuran Wadah");
    if (l.tersembunyi) { wb.Workbook = wb.Workbook || { Sheets: [] }; wb.Workbook.Sheets[i] = { Hidden: 1 }; }
  });
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType }));
}
const bacaDari = (lembar, bookType, nama = "DETIL_IURAN_WADAH_99999999_000.xls") => B.bacaBerkas(buat(lembar, bookType), XLSX, nama);
const BAIK = [JUDUL, baris(nik(1), "WARGA SATU"), baris(nik(2), "  WARGA   DUA ", { 17: "65 tahun 2 bulan 10 hari" }), baris(nik(3), "WARGA TIGA", { 13: "99999999" })];

test("SheetJS di repo: versi 0.20.3 (celah CVE-2023-30533 & CVE-2024-22363 sudah ditutup), berkas TIDAK berubah diam-diam (SHA-256), lisensi Apache-2.0 menyertainya", () => {
  assert.equal(XLSX.version, "0.20.3");
  const sidik = crypto.createHash("sha256").update(fs.readFileSync(BERKAS_XLSX)).digest("hex");
  assert.equal(sidik, "cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41");
  const lisensi = fs.readFileSync(path.join(akar, "public/js/vendor/xlsx.LICENSE.txt"), "utf8");
  assert.match(lisensi, /Apache License/);
  assert.match(lisensi, /Version 2\.0/);
});

for (const jenis of ["biff8", "xlsx"]) {
  test(`${jenis === "biff8" ? ".xls (BIFF8)" : ".xlsx"}: 3 peserta terbaca utuh; spasi nama dirapikan; catatan hanya dari kolom tanda yang terisi; total = jumlah Total Iuran`, () => {
    const h = bacaDari([{ baris: BAIK }], jenis);
    assert.deepEqual(h.daftar, [
      [nik(1), "WARGA SATU", "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, ""],
      [nik(2), "WARGA DUA", "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, "Usia: 65 tahun 2 bulan 10 hari"],
      [nik(3), "WARGA TIGA", "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, "Tagihan di NPW: 99999999"],
    ]);
    assert.equal(h.jumlahBaris, 3);
    assert.equal(h.totalIuran, 50400);
    assert.equal(h.namaLembar, "Detail Iuran Wadah");
    assert.equal(h.nomorWadah, "99999999");
    assert.equal(h.namaBerkas, "DETIL_IURAN_WADAH_99999999_000.xls");
  });
}

test("terbaca juga dari ArrayBuffer (bentuk yang dipakai browser), bukan hanya Uint8Array", () => {
  const u8 = buat([{ baris: BAIK }]);
  const ab = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
  assert.equal(B.bacaBerkas(ab, XLSX, "x.xls").jumlahBaris, 3);
});

test("kolom dicari dari JUDUL (bukan posisi): urutan bergeser, huruf kecil, spasi ganda, kolom tambahan di depan; kolom opsional boleh tidak ada", () => {
  const judul = ["  nomor ", "total  iuran", "iuran jkm", "IURAN   JKK", "nik", "nama lengkap"];
  const h = bacaDari([{ baris: [judul, ["1", "16800", "6800", "10000", nik(1), "WARGA SATU"]] }], "xlsx");
  assert.deepEqual(h.daftar, [[nik(1), "WARGA SATU", "", "", 1, 0, 10000, 6800, 16800, ""]]);
});

test("baris kosong dan judul di bawah beberapa baris kepala dilewati; judul dicari di 10 baris pertama", () => {
  const h = bacaDari([{ baris: [["LAPORAN"], [""], JUDUL, baris(nik(1), "A"), [], ["", "", ""], baris(nik(2), "B")] }], "xlsx");
  assert.deepEqual(h.daftar.map((d) => d[0]), [nik(1), nik(2)]);
  const jauh = [...Array(11).fill(["x"]), JUDUL, baris(nik(1), "A")];
  assert.throws(() => bacaDari([{ baris: jauh }], "xlsx"), /Judul kolom "NIK" dan "Total Iuran" tidak ditemukan di 10 baris pertama/);
});

test("angka dikenali dalam semua bentuk: 16800, '16.800', '16,800', '16.800,00', '16,800.00', 'Rp 16.800'; JHT kosong = 0; JHT terisi masuk total", () => {
  for (const v of [16800, "16800", "16.800", "16,800", "16.800,00", "16,800.00", "Rp 16.800", " 16 800 "]) {
    const b = baris(nik(1), "A", { 8: v === 16800 ? 10000 : "10.000", 9: "6,800", 10: v });
    const h = bacaDari([{ baris: [JUDUL, b] }], "xlsx");
    assert.equal(h.daftar[0][8], 16800, String(v));
  }
  const kosong = baris(nik(1), "A", { 7: "" });
  assert.equal(bacaDari([{ baris: [JUDUL, kosong] }], "xlsx").daftar[0][5], 0);
  const jht = baris(nik(1), "A", { 7: "5000", 10: "21800", 5: "JKM, JKK, JHT" });
  const h = bacaDari([{ baris: [JUDUL, jht] }], "xlsx");
  assert.deepEqual([h.daftar[0][5], h.daftar[0][8]], [5000, 21800]);
  assert.equal(B.parseJumlah("abc"), null);
  assert.equal(B.parseJumlah("16.80"), null);
  assert.equal(B.parseJumlah("-5"), null);
  assert.equal(B.parseJumlah(-5), null);
  assert.equal(B.parseJumlah(1.5), null);
  assert.equal(B.parseJumlah(""), null);
});

function galatDari(lembar) {
  try { bacaDari(lembar, "xlsx"); } catch (e) { return e.message; }
  assert.fail("seharusnya gagal");
}

test("BR9: NIK bukan 16 digit (15, 17, huruf) membuat pembacaan GAGAL dengan NOMOR BARIS Excel; isi NIK/nama TIDAK ada di pesan", () => {
  const p = galatDari([{ baris: [JUDUL, baris(nik(1), "NAMA RAHASIA"), baris("999000000000001", "NAMA RAHASIA"), baris("99900000000000099", "NAMA RAHASIA"), baris("9990000000000X1Z", "NAMA RAHASIA")] }]);
  assert.match(p, /Baris Excel ke-3: NIK harus tepat 16 digit/);
  assert.match(p, /Baris Excel ke-4:/);
  assert.match(p, /Baris Excel ke-5:/);
  assert.doesNotMatch(p, /Baris Excel ke-2/);
  assert.doesNotMatch(p, /9990000000|RAHASIA/);
  assert.match(p, /Berkas tidak diproses/);
});

test("BR9: NIK pembersih: spasi, titik, tanda petik dibuang (NIK 16 digit tetap lolos); NIK sel ANGKA utuh lolos, angka terlalu besar (terpotong Excel) GAGAL minta kolom Teks", () => {
  const h = bacaDari([{ baris: [JUDUL, baris(" 9990 0000.00000'001 ", "A"), baris(`\u2018${nik(2)}\u2019`, "B")] }], "xlsx");
  assert.deepEqual(h.daftar.map((d) => d[0]), [nik(1), nik(2)]);
  const angka = bacaDari([{ baris: [JUDUL, baris(1271000000000001, "A")] }], "xlsx");
  assert.equal(angka.daftar[0][0], "1271000000000001");
  const besar = galatDari([{ baris: [JUDUL, baris(1.2710000000000001e18, "A")] }]);
  assert.match(besar, /Baris Excel ke-2: NIK berformat angka dan tidak utuh\. Ubah kolom NIK menjadi Teks/);
});

test("BR9: Total Iuran harus = JHT + JKK + JKM; angka tak terbaca, negatif, kosong, atau total nol GAGAL dengan nomor baris", () => {
  const p = galatDari([{ baris: [JUDUL,
    baris(nik(1), "A", { 10: "16801" }),             // 2: total tidak sama
    baris(nik(2), "B", { 8: "" }),                   // 3: JKK kosong
    baris(nik(3), "C", { 9: "-6800", 10: "3200" }),  // 4: negatif
    baris(nik(4), "D", { 8: "abc" }),                // 5: bukan angka
    baris(nik(5), "E", { 7: "0", 8: "0", 9: "0", 10: "0" }), // 6: total nol
    baris(nik(6), "F"),                              // 7: baik
  ] }]);
  assert.match(p, /Baris Excel ke-2: Total Iuran tidak sama dengan Iuran JHT \+ JKK \+ JKM/);
  assert.match(p, /Baris Excel ke-3: Iuran JKK bukan bilangan bulat/);
  assert.match(p, /Baris Excel ke-4: Iuran JKM bukan bilangan bulat/);
  assert.match(p, /Baris Excel ke-5: Iuran JKK bukan bilangan bulat/);
  assert.match(p, /Baris Excel ke-6: Total Iuran nol/);
  assert.doesNotMatch(p, /ke-7/);
});

test("BR9: nama kosong, bulan program tak terbaca, iuran melebihi batas wajar -> gagal; contoh galat dibatasi 10 + '(dan N masalah lain)'", () => {
  assert.match(galatDari([{ baris: [JUDUL, baris(nik(1), "")] }]), /ke-2: Nama Lengkap kosong/);
  assert.match(galatDari([{ baris: [JUDUL, baris(nik(1), "A", { 4: "dua" })] }]), /ke-2: Bulan Program tidak terbaca/);
  assert.match(galatDari([{ baris: [JUDUL, baris(nik(1), "A", { 4: "0" })] }]), /ke-2: Bulan Program tidak terbaca/);
  assert.match(galatDari([{ baris: [JUDUL, baris(nik(1), "A", { 9: "10000000", 10: "10010000" })] }]), /ke-2: nilai iuran melebihi batas wajar/);
  const rusak = Array.from({ length: 25 }, (_, i) => baris("123", "N" + i));
  const p = galatDari([{ baris: [JUDUL, ...rusak] }]);
  assert.equal((p.match(/Baris Excel ke-/g) || []).length, 10);
  assert.match(p, /\(dan 15 masalah lain\.\)/);
});

test("baris total berjaga-jaga (format sekarang tidak punya): total sama = lolos; total beda = GAGAL; kata 'TOTAL' di kolom NIK bukan data", () => {
  const sama = bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), baris(nik(2), "B"), ["", "", "TOTAL", "", "", "", "", "", "", "", "33.600"]] }], "xlsx");
  assert.equal(sama.jumlahBaris, 2);
  const beda = (() => { try { bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), baris(nik(2), "B"), ["", "", "Jumlah", "", "", "", "", "", "", "", "30.000"]] }], "xlsx"); } catch (e) { return e.message; } })();
  assert.match(beda, /Baris total di berkas \(baris Excel ke-4\) tidak sama dengan jumlah Total Iuran yang terbaca \(Rp 33\.600\)/);
  const diKolomNik = bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), ["", "TOTAL", "", "", "", "", "", "", "", "", "16800"]] }], "xlsx");
  assert.equal(diKolomNik.jumlahBaris, 1);
  const tanpa = bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), ["Dicetak oleh sistem", "", "", "", "", "", "", "", "", "", ""]] }], "xlsx");
  assert.equal(tanpa.jumlahBaris, 1);
});

test("lembar: satu lembar berjudul+berisi = dipakai; lembar lain tanpa judul diabaikan; dua lembar berisi data = DITOLAK; lembar tersembunyi dilewati; tanpa data/judul/kolom wajib = gagal", () => {
  const catatan = { nama: "Catatan", baris: [["bukan data"], ["x"]] };
  assert.equal(bacaDari([catatan, { baris: BAIK }], "xlsx").jumlahBaris, 3);
  assert.throws(() => bacaDari([{ nama: "Satu", baris: BAIK }, { nama: "Dua", baris: BAIK }], "xlsx"), /beberapa lembar \("Satu", "Dua"\)/);
  assert.equal(bacaDari([{ nama: "Satu", baris: BAIK }, { nama: "Rahasia", baris: [JUDUL, baris(nik(9), "Z")], tersembunyi: true }], "xlsx").jumlahBaris, 3);
  assert.throws(() => bacaDari([{ baris: [JUDUL] }], "xlsx"), /Tidak ada baris data/);
  assert.throws(() => bacaDari([catatan], "xlsx"), /Judul kolom "NIK" dan "Total Iuran" tidak ditemukan/);
  assert.throws(() => bacaDari([{ baris: [["NIK", "Nama Lengkap", "Total Iuran"], [nik(1), "A", "16800"]] }], "xlsx"), /Kolom wajib tidak ditemukan pada baris judul: Iuran JKK, Iuran JKM/);
});

test("berkas bukan Excel / kosong / terlalu besar ditolak dengan pesan jelas", () => {
  assert.throws(() => B.bacaBerkas(new Uint8Array(0), XLSX, "x.xls"), /Berkas kosong/);
  assert.throws(() => B.bacaBerkas(new Uint8Array(B.BATAS_BYTE + 1), XLSX, "x.xls"), /terlalu besar \(maksimal 15 MB\)/);
  const pdf = new TextEncoder().encode("%PDF-1.4 bukan excel sama sekali, hanya teks biasa tanpa tabel");
  assert.throws(() => B.bacaBerkas(pdf, XLSX, "x.pdf"), /Berkas tidak bisa dibaca|Judul kolom|Tidak ada baris data/);
  assert.throws(() => B.bacaBerkas(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), XLSX, "x.xls"), /tidak bisa dibaca|Judul kolom|Tidak ada baris data/);
});

test("batas 25.000 baris per bulan: 25.001 baris GAGAL (tidak terpotong diam-diam); tepat 25.000 lolos", () => {
  const judul = ["NIK", "Nama Lengkap", "Iuran JKK", "Iuran JKM", "Total Iuran"];
  const isi = (n) => Array.from({ length: n }, (_, i) => [String(9990000000000000 + i), "N", "10000", "6800", "16800"]);
  assert.equal(bacaDari([{ baris: [judul, ...isi(25000)] }], "xlsx").jumlahBaris, 25000);
  assert.throws(() => bacaDari([{ baris: [judul, ...isi(25001)] }], "xlsx"), /Terlalu banyak baris data \(maksimal 25000 per bulan\)/);
});

test("nomor wadah dibaca dari nama berkas (juga dengan akhiran '(2)'), kosong bila tidak cocok", () => {
  assert.equal(B.nomorWadahDariNama("DETIL_IURAN_WADAH_12345678_000 (2).xls"), "12345678");
  assert.equal(B.nomorWadahDariNama("detil_iuran_wadah_7_000.xls"), "7");
  assert.equal(B.nomorWadahDariNama("invoice.xls"), "");
  assert.equal(B.nomorWadahDariNama(undefined), "");
});

test("gabungkan beberapa berkas satu bulan: urutan berkas dipertahankan, total dijumlah, nomor wadah berbeda ditandai", () => {
  const a = bacaDari([{ baris: [JUDUL, baris(nik(1), "A")] }], "xlsx", "DETIL_IURAN_WADAH_111_000.xls");
  const b = bacaDari([{ baris: [JUDUL, baris(nik(2), "B"), baris(nik(3), "C")] }], "xlsx", "DETIL_IURAN_WADAH_222_000.xls");
  const g = B.gabungkan([a, b]);
  assert.deepEqual(g.daftar.map((d) => d[0]), [nik(1), nik(2), nik(3)]);
  assert.equal(g.totalIuran, 50400);
  assert.equal(g.jumlahBerkas, 2);
  assert.equal(g.nomorWadah, "111, 222");
  assert.equal(g.wadahBerbeda, true);
  assert.equal(g.namaBerkas, "DETIL_IURAN_WADAH_111_000.xls + DETIL_IURAN_WADAH_222_000.xls");
  const sama = B.gabungkan([a, bacaDari([{ baris: [JUDUL, baris(nik(4), "D")] }], "xlsx", "DETIL_IURAN_WADAH_111_001.xls")]);
  assert.equal(sama.wadahBerbeda, false);
});

test("sel berformula/hyperlink dibaca hanya sebagai teks (SheetJS dipanggil tanpa rumus/HTML/gaya) dan teks mirip rumus tetap teks", () => {
  const h = bacaDari([{ baris: [JUDUL, baris(nik(1), "=1+1"), baris(nik(2), "+CMD|' /C calc'!A0")] }], "xlsx");
  assert.deepEqual(h.daftar.map((d) => d[1]), ["=1+1", "+CMD|' /C calc'!A0"]);
});

const ASLI = process.env.BERKAS_BPJS_ASLI;
test("BERKAS ASLI (lokal; hanya angka): terbaca penuh dengan .xls sungguhan dari BPJS", { skip: ASLI ? false : "set BERKAS_BPJS_ASLI ke invoice asli untuk menjalankan" }, () => {
  const mulai = performance.now();
  const h = B.bacaBerkas(new Uint8Array(fs.readFileSync(ASLI)), XLSX, path.basename(ASLI));
  const ms = Math.round(performance.now() - mulai);
  const usia = h.daftar.filter((d) => /Usia:/.test(d[9])).length;
  const npw = h.daftar.filter((d) => /Tagihan di NPW:/.test(d[9])).length;
  const ganda = h.jumlahBaris - new Set(h.daftar.map((d) => d[0])).size;
  console.log(`# berkas asli: ${h.jumlahBaris} baris, total Rp${h.totalIuran}, usia>=65: ${usia}, NPW: ${npw}, ganda: ${ganda}, ${ms} ms`);
  assert.equal(h.jumlahBaris, 10102);
  assert.equal(h.totalIuran, 169713600);
  assert.equal(usia, 123);
  assert.equal(npw, 1);
  assert.equal(ganda, 0);
  assert.ok(h.daftar.every((d) => d[8] === 16800 && d[6] === 10000 && d[7] === 6800 && d[5] === 0));
  assert.ok(ms < 5000, "membaca berkas asli < 5 detik (sasaran browser < 2 detik)");
});

test("SheetJS dipanggil HANYA untuk membaca dengan opsi aman: tanpa rumus, HTML, gaya, tanggal; TANPA sheetRows (pemotong baris diam-diam); satu kali baca", () => {
  const panggilan = [];
  const palsu = {
    read: (isi, opsi) => { panggilan.push(opsi); return { SheetNames: ["Detail Iuran Wadah"], Sheets: { "Detail Iuran Wadah": {} } }; },
    utils: { sheet_to_json: (ws, opsi) => { panggilan.push(opsi); return BAIK; } },
  };
  const h = B.bacaBerkas(new Uint8Array([1, 2, 3]), palsu, "x.xls");
  assert.equal(h.jumlahBaris, 3);
  const [opsiBaca, opsiJson] = panggilan;
  assert.deepEqual(
    [opsiBaca.type, opsiBaca.cellFormula, opsiBaca.cellHTML, opsiBaca.cellStyles, opsiBaca.cellDates, opsiBaca.cellNF, "sheetRows" in opsiBaca],
    ["array", false, false, false, false, false, false],   // TANPA sheetRows: opsi itu memotong baris diam-diam
  );
  assert.deepEqual([opsiJson.header, opsiJson.raw, opsiJson.defval], [1, true, ""]);
  assert.equal(panggilan.length, 2);
});

test("BR9: baris kosong yang BANYAK di sela data tidak membuat baris sesudahnya hilang (tidak ada pemotongan diam-diam)", () => {
  const kosong = Array.from({ length: 300 }, () => ["", "", ""]);
  const h = bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), ...kosong, baris(nik(2), "B"), ...kosong, baris(nik(3), "C")] }], "xlsx");
  assert.deepEqual(h.daftar.map((d) => d[0]), [nik(1), nik(2), nik(3)]);
});

test("baris hitungan di bawah data ('Jumlah peserta: 2') diterima; baris total yang angkanya bukan total maupun jumlah peserta tetap GAGAL", () => {
  const ok = bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), baris(nik(2), "B"), ["", "", "Jumlah peserta", "2"]] }], "xlsx");
  assert.equal(ok.jumlahBaris, 2);
  const keduanya = bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), baris(nik(2), "B"), ["", "", "JUMLAH", "2", "", "", "", "", "", "", "33600"]] }], "xlsx");
  assert.equal(keduanya.totalIuran, 33600);
  assert.throws(() => bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), baris(nik(2), "B"), ["", "", "JUMLAH", "2", "", "", "", "", "", "", "30000"]] }], "xlsx"), /Baris total di berkas \(baris Excel ke-4\)/);
  assert.throws(() => bacaDari([{ baris: [JUDUL, baris(nik(1), "A"), baris(nik(2), "B"), ["", "", "Jumlah peserta", "3"]] }], "xlsx"), /Baris total di berkas/);
});
