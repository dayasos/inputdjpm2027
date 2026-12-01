// Uji murni banner berjalan informasi penutupan input (public/js/app-banner-tutup-input.js) -- permintaan user 2026-12-01.
// Jalankan: node --test scripts/uji/banner-tutup-input.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const B = require("../../public/js/app-banner-tutup-input.js");
const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");

const ms = (iso) => Date.parse(iso);
const sesi = (role) => ({ token: "T", role });

test("Waktu tutup = 4 Desember 2026 pukul 23.59 WIB; teks menyebutnya + batas perbaikan BTL 11 Desember", () => {
  assert.equal(ms(B.WAKTU_TUTUP_ISO), ms("2026-12-04T16:59:00Z"));
  assert.match(B.TEKS_BANNER, /DITUTUP pada Jum'at, 4 Desember 2026 pukul 23\.59 WIB\./);
  assert.match(B.TEKS_BANNER, /Berkas Tidak Lengkap masih dapat diperbaiki sampai Jum'at, 11 Desember 2026 pukul 23\.59 WIB\./);
  // Batas BTL di teks = batas seragam server.
  assert.match(baca("supabase/functions/api/_shared/config.ts"), /BATAS_PERBAIKAN_SERAGAM = "2026-12-11"/);
});

test("Peran: Kecamatan, layanan Kemenag, MUI tampil; Admin Utama, Verifikator, tanpa sesi tidak", () => {
  const t = ms("2026-12-02T03:00:00Z");
  for (const r of ["KECAMATAN", "GURU MAGHRIB MENGAJI", "IMAM MASJID", "MUI", " kecamatan "]) assert.equal(B.perluTampil(sesi(r), t, false), true, r);
  for (const r of ["UTAMA", "VERIFIKATOR", "", null]) assert.equal(B.perluTampil(sesi(r), t, false), false, String(r));
  assert.equal(B.perluTampil(null, t, false), false);
  assert.equal(B.perluTampil({ role: "KECAMATAN" }, t, false), false, "tanpa token");
});

test("Waktu: tampil sampai 23.58.59 WIB 4 Des; hilang tepat 23.59 WIB; hilang bila periode sudah ditutup di layar", () => {
  const s = sesi("KECAMATAN");
  assert.equal(B.perluTampil(s, ms("2026-12-04T16:58:59Z"), false), true);
  assert.equal(B.perluTampil(s, ms("2026-12-04T16:59:00Z"), false), false);
  assert.equal(B.perluTampil(s, ms("2026-12-10T00:00:00Z"), false), false);
  assert.equal(B.perluTampil(s, ms("2026-12-01T00:00:00Z"), true), false, "periode ditutup lebih awal oleh admin");
});

test("Jadwal TUTUP di aplikasi: sama dgn 4 Des 23.59 WIB -> tampil; berbeda (mis. diundur) -> disembunyikan; kosong/rusak -> tampil", () => {
  const s = sesi("KECAMATAN"), t = ms("2026-12-02T03:00:00Z");
  assert.equal(B.perluTampil(s, t, false, "2026-12-04T16:59:00.000Z"), true, "jadwal sama (format server toISOString)");
  assert.equal(B.perluTampil(s, t, false, "2026-12-07T16:59:00.000Z"), false, "diundur");
  assert.equal(B.perluTampil(s, t, false, "2026-12-04T16:00:00.000Z"), false, "dimajukan");
  assert.equal(B.perluTampil(s, t, false, ""), true);
  assert.equal(B.perluTampil(s, t, false, "bukan-tanggal"), true);
  assert.equal(B.perluTampil(s, t, false), true);
});

test("KABEL jam server: banner memakai djpmWaktu.sekarang() & jadwalTutupISO() dari app-pesan-periode.js", () => {
  const src = baca("public/js/app-banner-tutup-input.js");
  assert.match(src, /typeof w\.sekarang === 'function' \? w\.sekarang\(\) : Date\.now\(\)/);
  assert.match(src, /perluTampil\(pengguna, sekarang, ditutup, jadwal\)/);
  const pp = baca("public/js/app-pesan-periode.js");
  assert.match(pp, /window\.djpmWaktu\.sekarang = function \(\) \{ return sekarangServer\(\); \};/);
  assert.match(pp, /window\.djpmWaktu\.jadwalTutupISO = function \(\) \{ return \(st && st\.jadwalTutup && st\.jadwalTutup\.waktuISO\) \|\| ''; \};/);
});

test("KABEL: dimuat malas untuk semua peran penginput lewat app-pesan-periode.js; index.html tidak bertambah", () => {
  const pp = baca("public/js/app-pesan-periode.js");
  assert.match(pp, /var SKRIP_PETUGAS = \['\/js\/app-banner-tutup-input\.js'\];/);
  assert.match(pp, /if \(peranTerbatas\(\)\) daftarSkrip = \(daftarSkrip \|\| \[\]\)\.concat\(SKRIP_PETUGAS\);/);
  assert.doesNotMatch(baca("index.html"), /app-banner-tutup-input/);
  const src = baca("public/js/app-banner-tutup-input.js");
  assert.match(src, /textContent = TEKS_BANNER/, "teks lewat textContent");
  assert.doesNotMatch(src, /\bstatic\b/, "tanpa kata yang membuat Tailwind menambah utilitas");
});
