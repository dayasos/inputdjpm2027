// Uji murni: aturan "perbaikan Berkas Tidak Lengkap setelah periode input ditutup" di SERVER (_shared/periode.ts) dan salinan
// KLIEN (public/js/app-pesan-periode.js) harus memberi jawaban yang sama. Rencana: plans/plan-perbaikan-btl-setelah-tutup.md
// Jalankan: node --test scripts/uji/perbaikan-btl-tutup.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { bolehPerbaikiSetelahTutup, tanggalBatasISO } from "../../supabase/functions/api/_shared/periode.ts";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// Muat app-pesan-periode.js ASLI di sandbox minimal (tanpa sesi login: tak ada panggilan server).
function muatKlien({ sekarang = Date.now(), st = null } = {}) {
  const el = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, setAttribute() {} });
  const window = { addEventListener() {} };
  // Jam tiruan. (Sengaja tanpa kata kunci kelas untuk metode kelas: Tailwind memindai semua berkas dan akan membuat utilitas CSS baru.)
  const JamUji = class extends Date { constructor(...a) { if (a.length === 0) super(sekarang); else super(...a); } };
  JamUji.now = () => sekarang;
  const ctx = {
    window, console, Date: JamUji,
    document: { currentScript: null, getElementById: () => null, addEventListener() {}, hidden: false, createElement: el, head: el() },
    setInterval() {}, setTimeout() {}, clearTimeout() {}, sessionStorage: { getItem: () => null, setItem() {} },
    google: { script: { run: {} } }, URL,
  };
  ctx.window = window; window.document = ctx.document;
  vm.createContext(ctx);
  vm.runInContext(baca("public/js/app-pesan-periode.js"), ctx);
  return window;
}

const KASUS = [
  // status, batas, hariIni, sumber, harapan
  ["Berkas Tidak Lengkap", "2026-12-11", "2026-12-04", "MASTER", true],
  ["Berkas Tidak Lengkap", "2026-12-11", "2026-12-11", "MASTER", true],
  ["Berkas Tidak Lengkap", "2026-12-11", "2026-12-12", "MASTER", false],
  ["Berkas Tidak Lengkap", "11-12-2026", "2026-12-11", "TIMER", true],
  ["Berkas Tidak Lengkap", "11-12-2026", "2026-12-12", "TIMER", false],
  [" Berkas Tidak Lengkap ", "2026-12-11", "2026-12-05", "MASTER", true],
  ["Berkas Tidak Lengkap", "2026-12-11", "2026-12-05", "KHUSUS", false],
  ["Memenuhi Syarat", "2026-12-11", "2026-12-05", "MASTER", false],
  ["Proses Verifikasi", "2026-12-11", "2026-12-05", "MASTER", false],
  ["Tidak Memenuhi Syarat", "2026-12-11", "2026-12-05", "MASTER", false],
  ["berkas tidak lengkap", "2026-12-11", "2026-12-05", "MASTER", false],
  ["Berkas Tidak Lengkap", "", "2026-12-05", "MASTER", false],
  ["Berkas Tidak Lengkap", null, "2026-12-05", "MASTER", false],
  ["Berkas Tidak Lengkap", "2026-02-30", "2026-02-01", "MASTER", false],
  ["Berkas Tidak Lengkap", "2026-12-11", "", "MASTER", false],
  ["Berkas Tidak Lengkap", "2027-01-05", "2026-12-31", "MASTER", true],
];

test("SERVER bolehPerbaikiSetelahTutup: tabel kasus (status, batas >= hari ini WIB, KHUSUS, format tanggal)", () => {
  for (const [s, b, h, sb, harap] of KASUS) assert.equal(bolehPerbaikiSetelahTutup({ statusVerifikasi: s, batasWaktu: b, hariIniWIB: h, sumber: sb }), harap, JSON.stringify([s, b, h, sb]));
  // Kolom date dibaca driver sebagai Date tengah malam UTC.
  assert.equal(bolehPerbaikiSetelahTutup({ statusVerifikasi: "Berkas Tidak Lengkap", batasWaktu: new Date("2026-12-11T00:00:00Z"), hariIniWIB: "2026-12-11", sumber: "MASTER" }), true);
  assert.equal(bolehPerbaikiSetelahTutup({ statusVerifikasi: "Berkas Tidak Lengkap", batasWaktu: new Date("2026-12-11T00:00:00Z"), hariIniWIB: "2026-12-12", sumber: "MASTER" }), false);
  assert.equal(tanggalBatasISO(new Date("x")), "");
  assert.equal(tanggalBatasISO("2026-12-11T00:00:00.000Z"), "2026-12-11");
});

test("KLIEN = SERVER: salinan di app-pesan-periode.js memberi jawaban yang sama untuk semua kasus", () => {
  const w = loadOnce();
  for (const [s, b, h, sb, harap] of KASUS) {
    assert.equal(w.djpmPerbaikanBtl.bolehPerbaiki(s, b, h, sb), harap, "klien " + JSON.stringify([s, b, h, sb]));
    assert.equal(w.djpmPerbaikanBtl.tanggalISO(b), tanggalBatasISO(b), "tanggalISO " + b);
  }
});

let _w = null;
function loadOnce() { return _w || (_w = muatKlien()); }

test("KLIEN: pergantian hari dihitung di WIB (bukan zona perangkat): 11 Des 23.59 WIB masih boleh, 12 Des 00.00 WIB tidak", () => {
  const d = []; d[32] = "Berkas Tidak Lengkap"; d[36] = "11-12-2026";
  const sebelum = muatKlien({ sekarang: Date.parse("2026-12-11T16:59:00Z") });   // 23.59 WIB
  const sesudah = muatKlien({ sekarang: Date.parse("2026-12-11T17:00:00Z") });   // 00.00 WIB 12 Des
  assert.equal(sebelum.djpmPerbaikanBtl.hariIniWIB(), "2026-12-11");
  assert.equal(sebelum.djpmPerbaikanBtlTerbuka(d), true);
  assert.equal(sesudah.djpmPerbaikanBtl.hariIniWIB(), "2026-12-12");
  assert.equal(sesudah.djpmPerbaikanBtlTerbuka(d), false);
  const ms = d.slice(); ms[32] = "Memenuhi Syarat";
  assert.equal(sebelum.djpmPerbaikanBtlTerbuka(ms), false);
  assert.equal(sebelum.djpmPerbaikanBtlTerbuka(null), false);
});

test("KLIEN kotak info: BTL terbuka -> kotak biru dgn tanggal batas data; selain itu '' (kotak kuning lama dipakai)", () => {
  const w = muatKlien({ sekarang: Date.parse("2026-12-05T03:00:00Z") });
  const d = []; d[32] = "Berkas Tidak Lengkap"; d[36] = "11-12-2026";
  const h = w.djpmKotakInfoTutup(d);
  assert.match(h, /Berkas Tidak Lengkap<\/strong> ini masih bisa diperbaiki sampai <strong>Jum'at, 11 Desember 2026 pukul 23\.59 WIB<\/strong>/);
  assert.match(h, /Laporkan Sudah Diperbaiki/);
  const ms = d.slice(); ms[32] = "Memenuhi Syarat";
  assert.equal(w.djpmKotakInfoTutup(ms), "");
  assert.equal(w.djpmPerbaikanBtl.teksBatas("2026-12-04"), "Jum'at, 4 Desember 2026 pukul 23.59 WIB");
});

test("SINKRON batas: BATAS_PERBAIKAN_SERAGAM klien app-pesan-periode.js = server config.ts", () => {
  const server = baca("supabase/functions/api/_shared/config.ts").match(/BATAS_PERBAIKAN_SERAGAM = "(\d{4}-\d{2}-\d{2})"/)[1];
  assert.equal(loadOnce().djpmPerbaikanBtl.BATAS, server);
});

test("KABEL: server meneruskan baris ke gerbang (edit & unggah); app-transaksi memakai fungsi klien; jumlah baris berkas besar tidak bertambah", () => {
  const pen = baca("supabase/functions/api/domains/penerima.ts");
  assert.match(pen, /periksaIzinInput\(sesi, "edit", listLayananKemenag, rowLama\)/);
  assert.match(pen, /periksaHakUbahBaris\(sesi, rowLama\)/);
  const st = baca("supabase/functions/api/domains/setelan.ts");
  assert.match(st, /export async function mulaiUnggahBerkas\(token: string, idPenerima\?: unknown\)/);
  assert.match(st, /periksaIzinInput\(sesi, "unggah", hak\.listLayananKemenag, rows\[0\]\)/);
  assert.doesNotMatch(st, /from "\.\/penerima\.ts"/, "tanpa impor melingkar setelan <-> penerima");
  const tr = baca("public/js/app-transaksi.js");
  assert.match(tr, /\(!inputDitutupGlobal \|\| !!\(window\.djpmPerbaikanBtlTerbuka && window\.djpmPerbaikanBtlTerbuka\(dataAktif\)\)\)/);
  assert.match(tr, /h \+= \(window\.djpmKotakInfoTutup && window\.djpmKotakInfoTutup\(d\)\) \|\| `<div class="mt-4 bg-amber-50/);
  assert.match(tr, /folderId: dataAktif\[30\], idPenerima: nomorBarisAktif \}/);
  // Kotak kuning lama tetap utuh kata per kata (dipakai untuk data selain BTL).
  assert.match(tr, /Data ini tidak dapat diubah karena periode input tahun 2027 sudah berakhir\. Perubahan data hanya dapat dilakukan oleh <strong>Admin Utama Dinas Sosial Kota Medan<\/strong> berdasarkan surat resmi dari instansi terkait\./);
  // Input data BARU tidak mengirim id (tidak boleh memakai pengecualian).
  const unggahBaru = tr.slice(tr.indexOf("unggahBerkasDenganIzin("), tr.indexOf("unggahBerkasDenganIzin(") + 400);
  assert.doesNotMatch(unggahBaru, /idPenerima/);
  // Jumlah baris = jumlah tanda baris baru (sama dengan `wc -l`); patokan = keadaan sebelum perubahan ini.
  assert.ok((tr.match(/\n/g) || []).length <= 3714, "app-transaksi.js tidak bertambah baris");
  assert.ok((baca("index.html").match(/\n/g) || []).length <= 3561, "index.html tidak bertambah baris");
  const pp = baca("public/js/app-pesan-periode.js");
  assert.match(pp, /mulaiUnggah\(konteks && konteks\.idPenerima\)/);
});
