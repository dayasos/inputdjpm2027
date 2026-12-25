// Rumus kompensasi per layanan (_shared/nominalLayanan.ts): satu-satunya sumber nilai kotor, JKM, JKK, dan jumlah diterima.
// Tahap B0 (plans/plan-realisasi-bpjs.md bagian 12): JKM = 6.800 dan JKK = 10.000 (invoice BPJS TK); dulu tertukar. Jumlahnya tetap 16.800.
// Jalankan: node --test scripts/uji/nominal-layanan.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { muatServer } from "./_harness-server.mjs";

const m = await muatServer("supabase/functions/api/_shared/nominalLayanan.ts");

test("usia < 65: JKM 6.800, JKK 10.000 (sesuai invoice BPJS TK), potongan 16.800", () => {
  for (const l of ["BILAL JENAZAH", "GURU MAGHRIB MENGAJI", "PENGGALI KUBUR", "IMAM MASJID", "USTADZ"]) {
    const k = m.hitungKompensasi(l, 40);
    assert.equal(k.jkm, 6800, l + " JKM");
    assert.equal(k.jkk, 10000, l + " JKK");
    assert.equal(k.jkm + k.jkk, 16800, l + " jumlah");
    assert.equal(k.diterima, k.kotor - 16800, l + " diterima");
  }
});

test("usia >= 65: tanpa JKM/JKK dan tanpa potongan", () => {
  for (const u of [65, 70, 99]) {
    const k = m.hitungKompensasi("IMAM MASJID", u);
    assert.deepEqual([k.jkm, k.jkk, k.kotor, k.diterima], [0, 0, 300000, 300000], "usia " + u);
  }
});

test("jumlah kotor dan jumlah diterima TIDAK berubah oleh perbaikan label", () => {
  const harapan = { "BILAL JENAZAH": [416800, 400000], "GURU MAGHRIB MENGAJI": [616800, 600000], "PENGGALI KUBUR": [366800, 350000], "IMAM MASJID": [316800, 300000] };
  for (const [l, [kotor, diterima]] of Object.entries(harapan)) {
    const k = m.hitungKompensasi(l, 30);
    assert.deepEqual([k.kotor, k.diterima], [kotor, diterima], l);
    assert.equal(m.nominalDiterimaPerLayanan(l), diterima, l);
  }
});

test("batas usia: 64 dipotong, 65 tidak", () => {
  assert.equal(m.hitungKompensasi("USTADZ", 64).jkk, 10000);
  assert.equal(m.hitungKompensasi("USTADZ", 65).jkk, 0);
});
