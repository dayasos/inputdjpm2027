// Unduh Excel Pembayaran disusun DI BROWSER (public/js/app-pembayaran-excel.js) sejak 21 Des 2026 (menyusunnya di Edge Function melewati
// batas CPU -> HTTP 546). Uji ini menjaga tata letak browser = tata letak ACUAN server (unduhExcelBatch di domains/pembayaran.ts):
// keduanya dijalankan dengan ExcelJS TIRUAN yang mencatat setiap langkah (lembar, baris, lebar kolom, gabung sel, gaya sel, beku panel),
// lalu catatannya dibandingkan. Data KARANGAN. Tanpa database/jaringan. Jalankan: node --test scripts/uji/pembayaran-excel-browser.test.mjs
// (Perbandingan byte .xlsx dengan exceljs ASLI ada di server-pembayaran-pg.test.mjs bila DJPM_EXCELJS_DIR diisi.)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { fileURLToPath, pathToFileURL } from "node:url";

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baca = (p) => fs.readFileSync(path.join(akar, p), "utf8");

// ---- ExcelJS tiruan: mencatat langkah; writeBuffer mengembalikan catatan (JSON) sebagai bita ----
const SUMBER_TIRUAN = `
class Lembar {
  constructor(log, nama) { this.log = log; this.nama = nama; log.push(["lembar", nama]); }
  addRows(rows) { this.log.push(["baris", this.nama, JSON.parse(JSON.stringify(rows))]); }
  set columns(v) { this.log.push(["kolom", this.nama, JSON.parse(JSON.stringify(v))]); }
  set views(v) { this.log.push(["tampilan", this.nama, JSON.parse(JSON.stringify(v))]); }
  mergeCells(...a) { this.log.push(["gabung", this.nama, a]); }
  getCell(...a) {
    const log = this.log, nama = this.nama;
    return new Proxy({}, { set(_t, k, v) { log.push(["sel", nama, a, k, JSON.parse(JSON.stringify(v))]); return true; } });
  }
}
export class Workbook {
  constructor() {
    this.log = [];
    this.xlsx = { writeBuffer: async () => new TextEncoder().encode(JSON.stringify(this.log)) };
  }
  addWorksheet(nama) { return new Lembar(this.log, nama); }
}
`;

async function muatServer(handler) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-bayar-excel-"));
  try {
    fs.writeFileSync(path.join(tmp, "tiruan-exceljs.mjs"), SUMBER_TIRUAN);
    fs.writeFileSync(path.join(tmp, "db.mjs"), `
      export function sql(strings, ...nilai) { return Promise.resolve(globalThis.__bayarDb(strings.join("?"), nilai)); }
      sql.begin = async (fn) => fn(sql);`);
    fs.writeFileSync(path.join(tmp, "sesi.mjs"), `export async function wajibSesi(t) {
      if (t !== "T-UTAMA") return { role: "KECAMATAN", akunId: "a" }; return { role: "UTAMA", akunId: "u" }; }`);
    const keluar = path.join(tmp, "bundel.mjs");
    await build({
      entryPoints: [path.join(akar, "supabase/functions/api/domains/pembayaran.ts")], bundle: true, format: "esm", platform: "node", outfile: keluar, logLevel: "error",
      plugins: [{ name: "tiruan", setup(b) {
        b.onResolve({ filter: /(^|\/)db\.ts$/ }, () => ({ path: path.join(tmp, "db.mjs") }));
        b.onResolve({ filter: /(^|\/)sesi\.ts$/ }, () => ({ path: path.join(tmp, "sesi.mjs") }));
        b.onResolve({ filter: /^npm:exceljs/ }, () => ({ path: path.join(tmp, "tiruan-exceljs.mjs") }));
      } }],
    });
    globalThis.Deno = { env: { get: () => undefined } };
    globalThis.__bayarDb = handler;
    const mod = await import(pathToFileURL(keluar).href + "?t=" + Math.random());
    const tiruan = await import(pathToFileURL(path.join(tmp, "tiruan-exceljs.mjs")).href);
    return { mod, tiruan };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// berkas browser dimuat di ruang global yang SAMA (seperti <script> di browser)
(0, eval)(baca("public/js/app-pembayaran-excel.js"));
const B = globalThis.DJPMPembayaranExcel;

// ---- data karangan ----
const R = (nama, nik, layanan, kode, umur, ekstra = {}) => {
  const kotor = layanan === "BILAL JENAZAH" ? (umur < 65 ? 416800 : 400000) : layanan === "GURU MAGHRIB MENGAJI" ? (umur < 65 ? 616800 : 600000) : (umur < 65 ? 316800 : 300000);
  const jkm = umur < 65 ? 6800 : 0, jkk = umur < 65 ? 10000 : 0;   // JKM 6.800 + JKK 10.000 (invoice BPJS TK; Tahap B0)
  return { nama, nik, layanan, layanan_kode: kode, nomor_rekening: "1250" + nik.slice(-6), kecamatan: "MEDAN KOTA", kelurahan: "PASAR BARU", umur,
    jumlah_kotor: kotor, jkm, jkk, jumlah_potongan: jkm + jkk, jumlah_diterima: kotor - jkm - jkk, ...ekstra };
};
const BARIS = [
  R("ABDULLAH, S. SI", "1271000000000001", "BILAL JENAZAH", "BILAL", 40),
  R("O'NEIL \"KUTIP\"", "1271000000000002", "BILAL JENAZAH", "BILAL", 65, { kecamatan: null, kelurahan: null }),
  R("NULL", "1271000000000003", "GURU MAGHRIB MENGAJI", "GMM", 64, { nomor_rekening: null }),
  R("MIRING\\BALIK {X}", "1271000000000004", "IMAM MASJID", "IMAM", 70),
  R("Ñ ÜNÏCÖDÉ", "1271000000000005", "PENGURUS VIHARA/KLENTENG/KUIL", "P. KUIL", 50),
  R("LAYANAN LAIN", "1271000000000006", "LAYANAN TAK DIKENAL", "LAYANAN TAK DIKENAL", 30),
];
const PEJABAT = [
  { peran: "KEPALA_DINAS", nama: "KEPALA X", jabatan: "PEMBINA", nip: "1970" },
  { peran: "PPTK", nama: "PPTK Y", jabatan: "PENATA", nip: "1980" },
];   // BENDAHARA sengaja tidak ada -> kosong
const SK = [{ layanan_kode: "BILAL", jumlah_sk: 120 }, { layanan_kode: "GMM", jumlah_sk: null }, { layanan_kode: "IMAM", jumlah_sk: 0 }];

// data massal (urut seperti hasil ORDER BY layanan_kode, umur, id) supaya pengambilan per halaman benar-benar terjadi
const MASSAL = Array.from({ length: 4500 }, (_, i) => R("MASSAL " + i, "1272" + String(i).padStart(12, "0"), "USTADZ", "USTADZ", 20 + Math.floor(i / 100)));

function db({ jenis, nomorSk, tanggalSk, banyak }) {
  const semua = (banyak ? BARIS.concat(MASSAL) : BARIS).filter((b) => jenis === "DJPM" || b.umur < 65);
  return (teks, nilai) => {
    if (/from pembayaran_batch/.test(teks)) return [{ id: "7", tahun: 2027, bulan: "MARET", jenis, diperbarui_at: new Date("2026-12-21T09:00:00Z") }];
    if (/count\(\*\)/.test(teks) && /from pembayaran_baris/.test(teks)) return [{ n: semua.length }];
    if (/from pembayaran_baris/.test(teks)) {
      const rows = semua.map((b) => ({ ...b }));
      if (!/limit/.test(teks)) return rows;
      const [batas, geser] = nilai.slice(-2);   // ... limit ? offset ?
      return rows.slice(geser, geser + batas);
    }
    if (/from pejabat_ttd/.test(teks)) return PEJABAT.map((p) => ({ ...p }));
    if (/from sk_layanan/.test(teks)) return SK.map((s) => ({ ...s }));
    if (/from referensi_sk_walikota/.test(teks)) return [{ nomor_sk: nomorSk, tanggal_sk: tanggalSk ? new Date(tanggalSk + "T00:00:00Z") : null }];   // seperti postgres.js (kolom date)
    return [];
  };
}

const KASUS = [
  { judul: "DJPM, SK Wali Kota terisi", jenis: "DJPM", nomorSk: "400.4/123", tanggalSk: "2026-12-05" },
  { judul: "DJPM, SK Wali Kota belum ditetapkan", jenis: "DJPM", nomorSk: null, tanggalSk: null },
  { judul: "BPJS", jenis: "BPJS", nomorSk: "400.4/123", tanggalSk: "2026-12-05" },
  { judul: "DJPM banyak halaman", jenis: "DJPM", nomorSk: "400.4/123", tanggalSk: "2026-12-05", banyak: true },
  { judul: "BPJS banyak halaman", jenis: "BPJS", nomorSk: null, tanggalSk: null, banyak: true },
];

for (const k of KASUS) {
  test(`Excel browser = acuan server: ${k.judul}`, async () => {
    const { mod, tiruan } = await muatServer(db(k));
    const acuan = await mod.unduhExcelBatch("T-UTAMA", 7);
    assert.equal(acuan.sukses, true, acuan.pesan);
    const logAcuan = JSON.parse(Buffer.from(acuan.base64, "base64").toString("utf8"));

    const diminta = [];
    const res = await B.kumpulkanHalaman((h) => { diminta.push(h); return mod.ambilDataExcelBatch("T-UTAMA", 7, h).then((r) => JSON.parse(JSON.stringify(r))); });   // seperti lewat jaringan
    assert.equal(res.sukses, true, res.pesan);
    const jumlahBaris = (k.banyak ? BARIS.length + MASSAL.length : BARIS.length);
    if (k.banyak) assert.ok(diminta.length >= 3, "diambil per halaman: " + diminta);
    assert.deepEqual(diminta, [...diminta.keys()], "halaman diminta berurutan 0,1,2,...");
    assert.ok(res.baris.length <= jumlahBaris && res.baris.length > 0);
    const buf = await B.susunWorkbook(tiruan, res).xlsx.writeBuffer();
    const logBrowser = JSON.parse(new TextDecoder().decode(buf));

    assert.ok(logAcuan.length > 20, "catatan acuan terisi");
    assert.deepEqual(logBrowser, logAcuan);
    assert.equal(B.namaFileBatch(res.batch), acuan.namaFile);
  });
}

test("ambilDataExcelBatch: hanya Admin Utama; halaman 0 membawa kepala batch, halaman lain hanya baris", async () => {
  const { mod } = await muatServer(db({ ...KASUS[0], banyak: true }));
  const tolak = await mod.ambilDataExcelBatch("T-LAIN", 7, 0);
  assert.equal(tolak.sukses, false);
  assert.match(tolak.pesan, /hanya untuk Admin Utama/);
  const h0 = await mod.ambilDataExcelBatch("T-UTAMA", 7);   // tanpa nomor halaman = halaman 0
  assert.equal(h0.halaman, 0);
  assert.equal(h0.baris.length, mod.BARIS_PER_HALAMAN_EXCEL);
  assert.equal(h0.totalBaris, BARIS.length + MASSAL.length);
  assert.equal(h0.jumlahHalaman, Math.ceil(h0.totalBaris / mod.BARIS_PER_HALAMAN_EXCEL));
  assert.equal(h0.versiBatch, "2026-12-21T09:00:00.000Z");
  assert.equal(h0.tanggalSk, "2026-12-05");
  assert.equal(h0.nomorSk, "400.4/123");
  const h1 = await mod.ambilDataExcelBatch("T-UTAMA", 7, 1);
  assert.equal(h1.halaman, 1);
  assert.equal(h1.batch, undefined, "kepala batch hanya di halaman 0");
  assert.equal(h1.baris[0].nama, [...BARIS, ...MASSAL][mod.BARIS_PER_HALAMAN_EXCEL].nama);
  const lewat = await mod.ambilDataExcelBatch("T-UTAMA", 7, h0.jumlahHalaman);
  assert.equal(lewat.sukses, false, "halaman di luar jangkauan ditolak");
  const aneh = await mod.ambilDataExcelBatch("T-UTAMA", 7, "-3");
  assert.equal(aneh.halaman, 0, "nomor halaman tidak sah -> 0");
  const bpjs = await (await muatServer(db(KASUS[2]))).mod.ambilDataExcelBatch("T-UTAMA", 7, 0);
  assert.deepEqual([bpjs.pejabat, bpjs.sk, bpjs.nomorSk, bpjs.tanggalSk], [[], [], null, null], "BPJS tidak butuh pejabat/SK");
});

test("kumpulkanHalaman (browser): gabung berurutan; tolak versi berubah, baris kurang, nomor tertukar; teruskan kegagalan", async () => {
  const hal = (n, baris, ekstra = {}) => ({ sukses: true, halaman: n, jumlahHalaman: 3, totalBaris: 5, versiBatch: "v1", baris, ...ekstra });
  const kepala = { batch: { id: "7", tahun: 2027, bulan: "MARET", jenis: "DJPM" }, pejabat: [], sk: [], nomorSk: null, tanggalSk: null };
  const susun = (daftar) => (n) => Promise.resolve(daftar[n]);
  const ok = await B.kumpulkanHalaman(susun([hal(0, [1, 2], kepala), hal(1, [3, 4]), hal(2, [5])]));
  assert.equal(ok.sukses, true);
  assert.deepEqual(ok.baris, [1, 2, 3, 4, 5]);
  assert.equal(ok.batch.bulan, "MARET");
  const berubah = await B.kumpulkanHalaman(susun([hal(0, [1, 2], kepala), hal(1, [3, 4], { versiBatch: "v2" }), hal(2, [5])]));
  assert.equal(berubah.sukses, false);
  assert.match(berubah.pesan, /dibuat ulang/);
  const kurang = await B.kumpulkanHalaman(susun([hal(0, [1, 2], kepala), hal(1, [3]), hal(2, [5])]));
  assert.equal(kurang.sukses, false);
  assert.match(kurang.pesan, /tidak lengkap \(4 dari 5 baris\)/);
  const tertukar = await B.kumpulkanHalaman(susun([hal(0, [1, 2], kepala), hal(2, [3, 4]), hal(2, [5])]));
  assert.equal(tertukar.sukses, false);
  const gagal = await B.kumpulkanHalaman(susun([hal(0, [1, 2], kepala), { sukses: false, pesan: "Sesi berakhir" }, hal(2, [5])]));
  assert.deepEqual(gagal, { sukses: false, pesan: "Sesi berakhir" });
  const gagalAwal = await B.kumpulkanHalaman(susun([{ sukses: false, pesan: "Batch pembayaran tidak ditemukan." }]));
  assert.equal(gagalAwal.pesan, "Batch pembayaran tidak ditemukan.");
  await assert.rejects(B.kumpulkanHalaman((n) => (n === 0 ? Promise.resolve(hal(0, [1, 2], kepala)) : Promise.reject(new Error("putus")))), /putus/);
});

test("formatTanggalSkIndo (browser) = format server", () => {
  assert.equal(B.formatTanggalSkIndo("2026-12-05"), "5 DESEMBER 2026");
  assert.equal(B.formatTanggalSkIndo("2027-01-31"), "31 JANUARI 2027");
  assert.equal(B.formatTanggalSkIndo(null), "(BELUM DITETAPKAN)");
  assert.equal(B.formatTanggalSkIndo("bukan tanggal"), "(BELUM DITETAPKAN)");
});

test("hapus (browser): minta konfirmasi; batal = tidak memanggil server; sukses = toast + daftar dimuat ulang; gagal = toast gagal", async () => {
  const catat = { toast: [], panggil: [], konfirmasi: [] };
  let jawabKonfirmasi = false, jawabServer = null, gagalServer = null;
  globalThis.tampilkanToast = (pesan, tipe) => { catat.toast.push([tipe, pesan]); };
  globalThis.pesanErrorRamah = (e) => "RAMAH: " + e.message;
  globalThis.konfirmasiAksi = (opsi) => { catat.konfirmasi.push(opsi); return Promise.resolve(jawabKonfirmasi); };
  const pratinjau = { innerHTML: "rekap lama" };
  globalThis.document = { getElementById: (id) => (id === "tools-preview-rekap" ? pratinjau : null) };
  globalThis.google = { script: { run: {
    withSuccessHandler(s) { this._s = s; return this; },
    withFailureHandler(f) { this._f = f; return this; },
    hapusBatchPembayaran(...a) { catat.panggil.push(a); setTimeout(() => (gagalServer ? this._f(gagalServer) : this._s(jawabServer))); },
  } } };
  try {
    let dimuatUlang = 0;
    const muatUlang = () => { dimuatUlang++; };

    assert.equal(await B.hapus("TOK", 9, "MARET 2027 (DJPM)", muatUlang), false);
    assert.equal(catat.panggil.length, 0, "batal -> server tidak dipanggil");
    assert.equal(catat.konfirmasi[0].tipe, "danger");
    assert.match(catat.konfirmasi[0].pesan, /MARET 2027 \(DJPM\)/);

    jawabKonfirmasi = true;
    jawabServer = { sukses: true, pesan: "Data pembayaran MARET 2027 (DJPM) berhasil dihapus." };
    const jalan = B.hapus("TOK", 9, "MARET 2027 (DJPM)", muatUlang);
    const kembar = B.hapus("TOK", 9, "MARET 2027 (DJPM)", muatUlang);   // dua dialog sempat terbuka, keduanya disetujui
    await new Promise((r) => setImmediate(r));   // keduanya sudah lewat konfirmasi, permintaan pertama belum dijawab
    assert.equal(await B.hapus("TOK", 9, "X", muatUlang), false, "klik lagi saat proses diabaikan");
    assert.equal(await kembar, false);
    assert.equal(await jalan, true);
    assert.deepEqual(catat.panggil, [["TOK", 9]]);
    assert.equal(dimuatUlang, 1);
    assert.equal(pratinjau.innerHTML, "", "pratinjau rekap dikosongkan");
    assert.deepEqual(catat.toast.at(-1), ["sukses", jawabServer.pesan]);

    jawabServer = { sukses: false, pesan: "Batch pembayaran tidak ditemukan (mungkin sudah dihapus)." };
    assert.equal(await B.hapus("TOK", 9, "", muatUlang), false);
    assert.deepEqual(catat.toast.at(-1), ["gagal", "Gagal: " + jawabServer.pesan]);
    gagalServer = new Error("putus");
    assert.equal(await B.hapus("TOK", 9, "", muatUlang), false);
    assert.deepEqual(catat.toast.at(-1), ["gagal", "RAMAH: putus"]);
    assert.equal(dimuatUlang, 1, "daftar hanya dimuat ulang saat berhasil");
  } finally {
    for (const k of ["tampilkanToast", "pesanErrorRamah", "konfirmasiAksi", "document", "google"]) delete globalThis[k];
  }
});

test("hapusBatchPembayaran: hanya Admin Utama, id harus sah", async () => {
  const dipanggil = [];
  const { mod } = await muatServer((teks, nilai) => { dipanggil.push(teks); return /delete from pembayaran_batch/.test(teks) ? [{ id: "9", tahun: 2027, bulan: "MARET", jenis: "BPJS" }] : []; });
  assert.equal((await mod.hapusBatchPembayaran("T-LAIN", 9)).sukses, false);
  assert.equal((await mod.hapusBatchPembayaran("T-UTAMA", "x")).sukses, false);
  assert.equal(dipanggil.length, 0, "ditolak sebelum menyentuh database");
  const ok = await mod.hapusBatchPembayaran("T-UTAMA", 9);
  assert.equal(ok.sukses, true, ok.pesan);
  assert.match(dipanggil[0], /where id = \? and tahun = \?/, "dibatasi tahun aktif");
});

test("kabel: tombol Excel & Hapus memakai modul browser, berkas & pustaka termuat", () => {
  const tr = baca("public/js/app-transaksi.js");
  const awal = tr.indexOf("function toolsModulPembayaran(");
  const fungsi = tr.slice(awal, tr.indexOf("\n}", awal)).replace(/\r/g, "");
  assert.ok(awal > 0, "pemuat modul ada");
  assert.match(tr, /window\.toolsDownloadBatch = function \(batchId\) \{ toolsModulPembayaran\(function \(M\) \{ M\.unduh\(dataPengguna\.token, batchId\); \}\); \};/);
  assert.match(tr, /window\.toolsHapusBatch = function \(batchId, label\) \{ toolsModulPembayaran\(function \(M\) \{ M\.hapus\(dataPengguna\.token, batchId, label, toolsMuatDaftarBatch\); \}\); \};/);
  assert.match(tr, /onclick="toolsHapusBatch\(\$\{b\.id\}, this\.dataset\.label\)" data-label="\$\{esc\(/, "tombol Hapus di kolom Aksi, label di-escape");
  assert.match(baca("public/js/api-bridge.js"), /hapusBatchPembayaran: \['tools_batch'\]/, "daftar batch (cache) disegarkan setelah hapus");
  assert.doesNotMatch(tr, /unduhExcelBatch/, "tidak lagi menyusun Excel di server");
  assert.match(fungsi, /getElementById\('skrip-pembayaran-excel'\)/, "klik ganda saat modul masih dimuat tidak memuat modul dua kali");
  assert.match(fungsi, /s\.id = 'skrip-pembayaran-excel'/);
  // dimuat malas saat tombol diklik (index.html tidak boleh bertambah isi); versinya ikut versi skrip inti
  const vModul = (/s\.src = '\/js\/app-pembayaran-excel\.js\?v=(\d+)'/.exec(fungsi) || [])[1];
  const html = baca("index.html");
  assert.doesNotMatch(html, /app-pembayaran-excel\.js/, "tidak ada isi baru di index.html");
  assert.equal(vModul, /src="\/js\/app-transaksi\.js\?v=(\d+)"/.exec(html)[1], "versi modul Excel = versi app-transaksi.js");
  assert.ok(fs.existsSync(path.join(akar, "public/js/vendor/exceljs.min.js")), "pustaka exceljs ada di vendor (CSP: hanya skrip dari situs sendiri)");
  assert.match(baca("public/js/vendor/exceljs.min.js").slice(0, 60), /ExcelJS/);
  assert.match(baca("supabase/functions/api/index.ts"), /\r?\n  ambilDataExcelBatch,\r?\n/, "aksi terdaftar di ALLOWED");
  assert.match(baca("supabase/functions/api/index.ts"), /\r?\n  hapusBatchPembayaran,\r?\n  ambilDetailBatchPembayaran,/, "aksi hapus terdaftar di ALLOWED");
});

test("Kong Hu Chu: tak ada di REKAP saat kosong, muncul bila ada datanya (server = browser); tak ada di daftar Jumlah SK", async () => {
  for (const ada of [false, true]) {
    const dasar = db(KASUS[0]);
    const gsk = R("GURU KHC", "1271000000000099", "GURU SEKOLAH KONG HU CHU", "GSK", 40);
    const { mod, tiruan } = await muatServer((teks, nilai) => {
      const h = dasar(teks, nilai);
      if (!ada || !/from pembayaran_baris/.test(teks)) return h;
      return /count\(\*\)/.test(teks) ? [{ n: h[0].n + 1 }] : [...h, { ...gsk }];
    });
    const acuan = await mod.unduhExcelBatch("T-UTAMA", 7);
    assert.equal(acuan.sukses, true, acuan.pesan);
    const logAcuan = JSON.parse(Buffer.from(acuan.base64, "base64").toString("utf8"));
    const res = await B.kumpulkanHalaman((h) => mod.ambilDataExcelBatch("T-UTAMA", 7, h).then((r) => JSON.parse(JSON.stringify(r))));
    const log = JSON.parse(new TextDecoder().decode(await B.susunWorkbook(tiruan, res).xlsx.writeBuffer()));
    assert.deepEqual(log, logAcuan);
    const rekap = log.find((l) => l[0] === "baris" && l[1] === "REKAP")[2];
    const awal = rekap.findIndex((r) => r[0] === "NO") + 1, akhir = rekap.findIndex((r) => r[1] === "JUMLAH");
    const isi = rekap.slice(awal, akhir);
    assert.equal(isi.length, ada ? 17 : 16);
    assert.equal(isi.some((r) => r[1] === "GURU SEKOLAH KONG HU CHU"), ada);
    assert.deepEqual(isi.map((r) => r[0]), isi.map((_r, i) => i + 1), "nomor urut tanpa lompatan");
    assert.equal(rekap[akhir][3], isi.reduce((s, r) => s + r[3], 0), "JUMLAH = semua baris");
  }
  const { mod } = await muatServer((teks) => (/from sk_layanan/.test(teks) ? [{ layanan_kode: "GSK", jumlah_sk: null }, { layanan_kode: "GSH", jumlah_sk: 3 }, { layanan_kode: "GSM", jumlah_sk: 5 }] : []));
  const sk = await mod.ambilSkLayanan("T-UTAMA");
  assert.deepEqual(sk.daftar.map((r) => r.layananKode), ["GSH", "GSM"]);
});

test("Tahap B0: lembar layanan menaruh JKM 6.800 di kolom JKM dan JKK 10.000 di kolom JKK (usia < 65); usia >= 65 nol", async () => {
  const { mod, tiruan } = await muatServer(db({ jenis: "DJPM", nomorSk: "400.4/123", tanggalSk: "2026-12-05" }));
  const res = await B.kumpulkanHalaman((h) => mod.ambilDataExcelBatch("T-UTAMA", 7, h).then((r) => JSON.parse(JSON.stringify(r))));
  assert.equal(res.sukses, true, res.pesan);
  const log = JSON.parse(new TextDecoder().decode(await B.susunWorkbook(tiruan, res).xlsx.writeBuffer()));
  // Semua baris yang ditulis ke lembar BILAL (lembar per layanan), urut seperti di berkas.
  const baris = log.filter((x) => x[0] === "baris" && x[1] === "BILAL").flatMap((x) => x[2]);
  const judul = baris.find((r) => Array.isArray(r) && r.includes("JKM") && r.includes("JKK"));
  assert.ok(judul, "baris judul kolom lembar BILAL ditemukan");
  const [iJkm, iJkk, iJml, iNik] = ["JKM", "JKK", "JLH JKK + JKM", "NIK"].map((k) => judul.indexOf(k));
  const muda = baris.find((r) => r[iNik] === "1271000000000001");   // umur 40
  const tua = baris.find((r) => r[iNik] === "1271000000000002");    // umur 65
  assert.deepEqual([muda[iJkm], muda[iJkk], muda[iJml]], [6800, 10000, 16800], "usia < 65");
  assert.deepEqual([tua[iJkm], tua[iJkk], tua[iJml]], [0, 0, 0], "usia >= 65");
  const total = baris.find((r) => r[0] === "JUMLAH TOTAL");
  assert.deepEqual([total[iJkm], total[iJkk], total[iJml]], [6800, 10000, 16800], "JUMLAH TOTAL lembar BILAL (1 orang < 65)");
});
