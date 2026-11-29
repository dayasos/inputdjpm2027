// Uji murni app-salin-wa.js: format ringkas + pembagian otomatis pesan WhatsApp "Berkas Tidak Lengkap".
// Jalankan: node --test scripts/uji/salin-wa.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const W = require("../../public/js/app-salin-wa.js");

const SEKARANG = new Date(2026, 10, 29, 9, 30);
const KEC = ["MEDAN AREA", "MEDAN BARU", "MEDAN PETISAH", "MEDAN SELAYANG", "MEDAN TEMBUNG"];
const buat = (n, lebih = {}) => Array.from({ length: n }, (_, i) => ({
  nama: "PENERIMA " + i, nik: String(1271000000000000 + i), layanan: i % 2 ? "BILAL JENAZAH" : "PENGGALI KUBUR",
  kecamatan: KEC[i % KEC.length], kelurahan: "KELURAHAN " + (i % 7),
  keterangan: "BERKAS PENDUKUNG SALAH, TIDAK ADA SK KEPENGURUSAN ".repeat(1 + (i % 4)).trim(),
  batasWaktu: "2026-12-11", ...lebih,
}));
const nikDi = (teks) => (teks.match(/NIK \d+/g) || []);

test("tglIndo: tanpa jam; nilai rusak/kosong aman", () => {
  assert.equal(W.tglIndo("2026-12-11"), "Jum'at, 11 Desember 2026");
  assert.equal(W.tglIndo(""), "-");
  assert.equal(W.tglIndo("2026-02-30"), "2026-02-30");
  assert.equal(W.tglIndo("11-12-2026"), "11-12-2026");
});

test("Muat satu pesan: satu bagian, batas seragam ditulis sekali di kepala, tanpa '00:00:00', Perhatian di akhir", () => {
  const b = W.susunBagian(buat(10), "KECAMATAN", { sekarang: SEKARANG });
  assert.equal(b.length, 1);
  const t = b[0];
  assert.match(t, /^📋 \*DAFTAR BERKAS TIDAK LENGKAP — LAYANAN KECAMATAN\*\n/);
  assert.doesNotMatch(t, /Bagian \d+ dari/);
  assert.equal((t.match(/Batas perbaikan: Jum'at, 11 Desember 2026 pukul 23\.59 WIB/g) || []).length, 1);
  assert.doesNotMatch(t, /⏰ Batas:/, "tidak diulang per data");
  assert.doesNotMatch(t, /00:00:00/);
  assert.match(t, /Kel\. KELURAHAN \d · (BILAL JENAZAH|PENGGALI KUBUR)/);
  assert.match(t, /Perhatian/);
  assert.equal(nikDi(t).length, 10);
});

test("Batas tidak seragam: tiap data menyebut batasnya sendiri", () => {
  const d = buat(4); d[1].batasWaktu = "2026-12-25"; d[2].batasWaktu = "";
  const t = W.susunBagian(d, "KECAMATAN", { sekarang: SEKARANG })[0];
  assert.doesNotMatch(t, /Batas perbaikan:/);
  assert.match(t, /⏰ Batas: Jum'at, 25 Desember 2026 pukul 23\.59 WIB/);
  assert.match(t, /⏰ Batas: -/);
});

test("Kemenag: dikelompokkan per layanan, baris menyebut kecamatan dan kelurahan", () => {
  const t = W.susunBagian(buat(6), "KEMENAG", { sekarang: SEKARANG })[0];
  assert.match(t, /LAYANAN KEMENAG/);
  assert.match(t, /📍 \*BILAL JENAZAH\* \(3 data\)/);
  assert.match(t, /Kec\. MEDAN \w+ · Kel\. KELURAHAN \d/);
});

test("Daftar besar (ukuran nyata ~300 data): dibagi, tiap bagian di bawah batas, semua data muncul tepat sekali dan berurutan", () => {
  const data = buat(300);
  const b = W.susunBagian(data, "KECAMATAN", { sekarang: SEKARANG });
  assert.ok(b.length >= 2, "harus dibagi: " + b.length);
  b.forEach((t, i) => {
    assert.ok(t.length <= W.BATAS_BAGIAN, "bagian " + (i + 1) + " = " + t.length);
    assert.match(t, new RegExp("Bagian " + (i + 1) + " dari " + b.length));
    assert.match(t, /Total: 300 data/);
    assert.match(t, /Batas perbaikan: Jum'at, 11 Desember 2026 pukul 23\.59 WIB/);
    if (i < b.length - 1) { assert.doesNotMatch(t, /Perhatian/); assert.match(t, /Bersambung/); }
    else { assert.match(t, /Perhatian/); assert.doesNotMatch(t, /Bersambung/); }
  });
  const semua = b.flatMap(nikDi);
  assert.equal(semua.length, 300);
  assert.equal(new Set(semua).size, 300);
  // Urutan kelompok (abjad) dan nomor dalam kelompok berlanjut lintas bagian.
  const gabung = b.join("\n");
  for (const k of KEC) {
    const potongan = gabung.split("📍 *").filter((s) => s.startsWith(k + "*"));
    assert.ok(potongan.length >= 1, k);
    const nomor = potongan.flatMap((s) => [...s.split("━━━━━━━━━━━━━━━\n_Bersambung")[0].matchAll(/^(\d+)\. \*/gm)].map((x) => Number(x[1])));
    assert.deepEqual(nomor, Array.from({ length: 60 }, (_, i) => i + 1), k);
  }
  // Kelompok yang berlanjut diberi tanda lanjutan di kepala kelompoknya.
  assert.ok(b.slice(1).some((t) => /_\(lanjutan\)_/.test(t)));
  assert.equal(b.reduce((s, t) => s + W.hitungData(t), 0), 300);
});

test("Batas kecil: satu data tidak pernah terpotong; data lebih panjang dari batas tetap utuh dalam satu bagian", () => {
  const d = buat(3); d[1].keterangan = "X".repeat(3000);
  const b = W.susunBagian(d, "KECAMATAN", { batas: 1500, sekarang: SEKARANG });
  assert.equal(b.length, 3);
  assert.ok(b.some((t) => t.includes("X".repeat(3000))));
  assert.equal(b.flatMap(nikDi).length, 3);
});

test("KABEL: app-transaksi memakai modul ini, tak ada sisa penyusun lama; index.html memuat modul", () => {
  const tr = fs.readFileSync("public/js/app-transaksi.js", "utf8");
  assert.match(tr, /window\.djpmSalinWa\.salinDaftar\(res\.data, kelompok, namaKelompok\)/);
  assert.doesNotMatch(tr, /susunTeksWhatsAppBerkasTidakLengkap/);
  assert.doesNotMatch(tr, /' 00:00:00'/);
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /<script src="\/js\/app-salin-wa\.js\?v=\d+" defer><\/script>/);
});
