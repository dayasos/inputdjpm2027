// Rekap Pembayaran (server): rumus murni (_shared/rekapPembayaran.ts) dan aksi rekapTahunan di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI.
// Rencana: plans/plan-rekap-pembayaran.md bagian 11. Data KARANGAN (NIK/rekening 9990...). Uji database dilewati bila PGlite tidak ada (set PGLITE_DIR).
// Jalankan: node --test scripts/uji/server-rekap-pembayaran.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const R = await muatServer("supabase/functions/api/_shared/rekapPembayaran.ts");

const kosong = () => ({ usulan: [], daftar: [], berkas: [], hasil: [], returBaris: [], dibayarUlang: [], dataRetur: [], bayarGanda: [], bpjsUsulan: [], bpjsRealisasi: [], kasTerisi: true, kasAt: null });
const bln = (m, nama) => m.bulan.find((b) => b.bulan === nama);
const kode = (m, nama) => m.perhatian.filter((p) => p.bulan === nama).map((p) => p.kode).sort();

// Bulan FEBRUARI lengkap: Bilal 5 orang (2.000.000) + Imam 2 orang (600.000); bank: Bilal 3 tersalur + retur 800.000 (2 orang), Imam 2 tersalur.
function februariLengkap() {
  const m = kosong();
  m.usulan = [
    { bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 5, rupiah: 2000000 },
    { bulan: "FEBRUARI", layanan: "IMAM MASJID", orang: 2, rupiah: 600000 },
  ];
  m.daftar = [{ bulan: "FEBRUARI", diperbaruiAt: "2027-02-20T01:00:00Z" }];
  m.berkas = [
    { bulan: "FEBRUARI", layanan: "BILAL JENAZAH", totalBerkas: 2000000, totalTerbaca: 2000000, dibuatAt: "2027-02-25T01:00:00Z" },
    { bulan: "FEBRUARI", layanan: "IMAM MASJID", totalBerkas: null, totalTerbaca: 600000, dibuatAt: "2027-02-26T01:00:00Z" },
  ];
  m.hasil = [
    { bulan: "FEBRUARI", layanan: "BILAL JENAZAH", hasil: "COCOK", orang: 3, rupiah: 1200000, n: 3 },
    { bulan: "FEBRUARI", layanan: "IMAM MASJID", hasil: "COCOK", orang: 2, rupiah: 600000, n: 2 },
  ];
  m.returBaris = [{ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", jumlah: [800000] }];
  m.dibayarUlang = [{ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 2, rupiah: 800000 }];
  m.dataRetur = [{ bulan: "FEBRUARI", n: 2 }];
  return m;
}

test("persenPotong: dipotong (bukan dibulatkan), null bila pembagi 0, tidak negatif", () => {
  assert.equal(R.persenPotong(1, 3), 33.33);
  assert.equal(R.persenPotong(2, 3), 66.66);
  assert.equal(R.persenPotong(99999, 100000), 99.99);
  assert.equal(R.persenPotong(100, 100), 100);
  assert.equal(R.persenPotong(0, 100), 0);
  assert.equal(R.persenPotong(-5, 100), 0);
  assert.equal(R.persenPotong(5, 0), null);
  assert.equal(R.persenPotong(5, -1), null);
});

test("bulan lengkap: tersalur + dibayar ulang = usulan, SILPA 0, persen 100, tanpa peringatan", () => {
  const h = R.susunRekap(februariLengkap(), "FEBRUARI");
  const f = bln(h, "FEBRUARI");
  assert.equal(f.status, "LENGKAP");
  assert.deepEqual(f.usulan, { orang: 7, rupiah: 2600000 });
  assert.deepEqual(f.tersalurBank, { orang: 5, rupiah: 1800000 });
  assert.deepEqual(f.retur, { orang: 2, rupiah: 800000 });
  assert.deepEqual(f.returDibayarUlang, { orang: 2, rupiah: 800000 });
  assert.deepEqual(f.jumlahTersalur, { orang: 7, rupiah: 2600000 });
  assert.deepEqual(f.silpa, { orang: 0, rupiah: 0 });
  assert.equal(f.persen, 100);
  assert.deepEqual(h.perhatian, []);
  assert.equal(f.rincian.length, 2);
  assert.equal(f.rincian.find((r) => r.layanan === "BILAL JENAZAH").persen, 100);
  assert.equal(h.bulanBerdata, 1);
  assert.equal(bln(h, "JANUARI").status, "BELUM");
  assert.equal(h.bulan.length, 12);
  assert.equal(bln(h, "JANUARI").rincian, undefined, "rincian hanya untuk bulan yang diminta");
});

test("SILPA = retur bank - dibayar ulang; belum dibayar ulang -> SILPA positif, persen < 100 dan dipotong", () => {
  const m = februariLengkap();
  m.dibayarUlang = [{ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 1, rupiah: 400000 }];
  const f = bln(R.susunRekap(m), "FEBRUARI");
  assert.deepEqual(f.silpa, { orang: 1, rupiah: 400000 });
  assert.deepEqual(f.jumlahTersalur, { orang: 6, rupiah: 2200000 });
  assert.equal(f.persen, 84.61); // 2.200.000 / 2.600.000 = 84,615...
});

test("SILPA negatif ditampilkan apa adanya dan diberi peringatan A5 (tinggi)", () => {
  const m = februariLengkap();
  m.dibayarUlang = [{ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 3, rupiah: 1200000 }];
  const h = R.susunRekap(m);
  assert.deepEqual(bln(h, "FEBRUARI").silpa, { orang: -1, rupiah: -400000 });
  const a5 = h.perhatian.find((p) => p.kode === "A5");
  assert.ok(a5 && a5.tingkat === "TINGGI");
  assert.match(a5.pesan, /Retur dibayar ulang Rp 1\.200\.000 melebihi retur dari bank Rp 800\.000\./);
  assert.doesNotMatch(JSON.stringify(h.perhatian), /Rp-|Rp\d/, "rupiah selalu ditulis \"Rp 1.000\" / \"-Rp 1.000\"");
});

test("bulan SEBAGIAN: hasil hanya dari layanan yang berkasnya ada; dibayar ulang layanan lain hanya di rincian; A6", () => {
  const m = kosong();
  m.usulan = [
    { bulan: "MARET", layanan: "BILAL JENAZAH", orang: 2, rupiah: 800000 },
    { bulan: "MARET", layanan: "IMAM MASJID", orang: 1, rupiah: 300000 },
  ];
  m.daftar = [{ bulan: "MARET", diperbaruiAt: null }];
  m.berkas = [{ bulan: "MARET", layanan: "BILAL JENAZAH", totalBerkas: 800000, totalTerbaca: 800000, dibuatAt: null }];
  m.hasil = [{ bulan: "MARET", layanan: "BILAL JENAZAH", hasil: "COCOK", orang: 2, rupiah: 800000, n: 2 }];
  m.dibayarUlang = [{ bulan: "MARET", layanan: "IMAM MASJID", orang: 1, rupiah: 300000 }];
  const h = R.susunRekap(m, "MARET");
  const f = bln(h, "MARET");
  assert.equal(f.status, "SEBAGIAN");
  assert.deepEqual(f.usulanBasis, { orang: 2, rupiah: 800000 });
  assert.deepEqual(f.usulan, { orang: 3, rupiah: 1100000 });
  assert.deepEqual(f.returDibayarUlang, { orang: 0, rupiah: 0 }, "dibayar ulang IMAM tidak masuk hasil karena berkas IMAM belum ada");
  assert.equal(f.persen, 100);
  assert.deepEqual(f.layananTanpaBerkas, ["IMAM MASJID"]);
  assert.deepEqual(f.rincian.find((r) => r.layanan === "IMAM MASJID").returDibayarUlang, { orang: 1, rupiah: 300000 });
  assert.deepEqual(kode(h, "MARET"), ["A6"]);
});

test("status: BELUM / MENUNGGU_BANK / SEBAGIAN (berkas tanpa daftar) / LENGKAP", () => {
  const m = kosong();
  m.usulan = [{ bulan: "JANUARI", layanan: "IMAM MASJID", orang: 1, rupiah: 300000 }, { bulan: "APRIL", layanan: "IMAM MASJID", orang: 1, rupiah: 300000 }];
  m.daftar = [{ bulan: "JANUARI", diperbaruiAt: null }, { bulan: "APRIL", diperbaruiAt: null }];
  m.berkas = [
    { bulan: "APRIL", layanan: "IMAM MASJID", totalBerkas: 300000, totalTerbaca: 300000, dibuatAt: null },
    { bulan: "MEI", layanan: "IMAM MASJID", totalBerkas: 300000, totalTerbaca: 300000, dibuatAt: null },
  ];
  m.hasil = [{ bulan: "MEI", layanan: "IMAM MASJID", hasil: "COCOK", orang: 1, rupiah: 300000, n: 1 }, { bulan: "APRIL", layanan: "IMAM MASJID", hasil: "COCOK", orang: 1, rupiah: 300000, n: 1 }];
  const h = R.susunRekap(m);
  assert.equal(bln(h, "JANUARI").status, "MENUNGGU_BANK");
  assert.equal(bln(h, "FEBRUARI").status, "BELUM");
  assert.equal(bln(h, "APRIL").status, "LENGKAP");
  assert.equal(bln(h, "MEI").status, "SEBAGIAN");
  assert.deepEqual(kode(h, "MEI"), ["A9"], "berkas tanpa daftar: cukup A9 (A1 tidak dimunculkan karena usulan belum diketahui)");
  assert.deepEqual(bln(h, "JANUARI").jumlahTersalur, { orang: 0, rupiah: 0 });
  assert.equal(bln(h, "JANUARI").persen, null);
  assert.equal(h.bulanBerdata, 3);
});

test("A1: usulan beda dari total berkas; total_berkas null memakai total_terbaca", () => {
  const m = februariLengkap();
  m.usulan[0].rupiah = 2400000;
  const h1 = R.susunRekap(m);
  assert.deepEqual(kode(h1, "FEBRUARI"), ["A1"]);
  assert.match(h1.perhatian[0].pesan, /Usulan Rp 3\.000\.000 tidak sama dengan total berkas bank Rp 2\.600\.000 \(berkas kurang Rp 400\.000\)\./);
  m.usulan[0].rupiah = 1800000;
  assert.match(R.susunRekap(m).perhatian[0].pesan, /\(berkas lebih Rp 200\.000\)\./);
  const n = februariLengkap();
  n.berkas[0].totalBerkas = null; n.berkas[0].totalTerbaca = 2000000;
  assert.deepEqual(kode(R.susunRekap(n), "FEBRUARI"), []);
});

test("A2 tidak dikenal (dengan petunjuk bila kas kosong), A3 Data Retur beda, A4 retur bukan kelipatan, A8 bayar ganda", () => {
  const m = februariLengkap();
  m.kasTerisi = false;
  m.hasil.push({ bulan: "FEBRUARI", layanan: "IMAM MASJID", hasil: "TIDAK DITEMUKAN", orang: 1, rupiah: 300000, n: 1 });
  m.dataRetur = [{ bulan: "FEBRUARI", n: 5 }];
  m.returBaris = [{ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", jumlah: [500000, 300000] }];
  m.bayarGanda = [{ bulan: "FEBRUARI", n: 1 }];
  const h = R.susunRekap(m);
  const k = kode(h, "FEBRUARI");
  for (const a of ["A2", "A3", "A4", "A8"]) assert.ok(k.includes(a), a);
  assert.match(h.perhatian.find((p) => p.kode === "A2").pesan, /Rekening Kas Dinsos belum diisi/);
  assert.equal(h.perhatian[0].tingkat, "TINGGI", "yang tinggi diurutkan lebih dulu");
  assert.deepEqual(bln(h, "FEBRUARI").tidakDikenal, { orang: 1, rupiah: 300000 });
});

test("rincian \"SEMUA\" = rincian per layanan di 12 bulan; waktu impor BPJS dan Data Retur ikut", () => {
  const m = februariLengkap();
  m.dataRetur = [{ bulan: "FEBRUARI", n: 2, dibuatAt: "2027-02-28T00:00:00Z" }];
  m.bpjsUsulan = [{ bulan: "FEBRUARI", orang: 7, rupiah: 117600 }];
  m.bpjsRealisasi = [{ bulan: "FEBRUARI", totalIuran: 117600, totalDibayar: 117600, dibuatAt: "2027-02-27T00:00:00Z" }];
  const h = R.susunRekap(m, "SEMUA");
  assert.ok(h.bulan.every((b) => Array.isArray(b.rincian)));
  assert.equal(bln(h, "FEBRUARI").rincian.length, 2);
  assert.equal(bln(h, "JANUARI").rincian.length, 0);
  assert.equal(bln(h, "FEBRUARI").waktu.dataRetur, "2027-02-28T00:00:00Z");
  assert.equal(bln(h, "FEBRUARI").bpjs.dibuatAt, "2027-02-27T00:00:00Z");
  assert.equal(bln(h, "JANUARI").waktu.dataRetur, null);
  assert.equal(R.susunRekap(m, "MARET").bulan.filter((b) => b.rincian).length, 1);
});

test("A2: petunjuk simpan ulang bila Rekening Kas diisi sesudah berkas disimpan", () => {
  const m = februariLengkap();
  m.hasil.push({ bulan: "FEBRUARI", layanan: "IMAM MASJID", hasil: "TIDAK DITEMUKAN", orang: 1, rupiah: 300000, n: 1 });
  m.kasAt = "2027-03-01T00:00:00Z"; // berkas terakhir 2027-02-26
  assert.match(R.susunRekap(m).perhatian.find((p) => p.kode === "A2").pesan, /sesudah berkas disimpan/);
  m.kasAt = "2027-02-01T00:00:00Z";
  assert.doesNotMatch(R.susunRekap(m).perhatian.find((p) => p.kode === "A2").pesan, /sesudah berkas disimpan|belum diisi/);
});

test("A3 hanya untuk bulan LENGKAP (bulan SEBAGIAN tidak dibandingkan dengan Data Retur)", () => {
  const m = februariLengkap();
  m.berkas.pop();
  m.hasil.pop();
  m.usulan.pop();
  m.usulan.push({ bulan: "FEBRUARI", layanan: "IMAM MASJID", orang: 2, rupiah: 600000 });
  m.dataRetur = [{ bulan: "FEBRUARI", n: 9 }];
  const h = R.susunRekap(m);
  assert.equal(bln(h, "FEBRUARI").status, "SEBAGIAN");
  assert.ok(!kode(h, "FEBRUARI").includes("A3"));
});

test("BPJS TK (tabel B): potongan, tagihan, dibayar, tidak dibayarkan, selisih; A7 bila dibayar != potongan", () => {
  const m = februariLengkap();
  m.bpjsUsulan = [{ bulan: "FEBRUARI", orang: 7, rupiah: 117600 }];
  m.bpjsRealisasi = [{ bulan: "FEBRUARI", totalIuran: 134400, totalDibayar: 100800, dibuatAt: "2027-02-27T00:00:00Z" }];
  const h = R.susunRekap(m);
  const b = bln(h, "FEBRUARI").bpjs;
  assert.deepEqual(b, { potongan: { orang: 7, rupiah: 117600 }, tagihan: 134400, dibayar: 100800, tidakDibayarkan: 33600, selisih: -16800, sudahImpor: true, dibuatAt: "2027-02-27T00:00:00Z" });
  assert.ok(kode(h, "FEBRUARI").includes("A7"));
  assert.deepEqual(h.jumlah.bpjs, { potongan: 117600, tagihan: 134400, dibayar: 100800, tidakDibayarkan: 33600 });
  // dibayar = potongan -> tidak ada A7; usulan saja (belum diimpor) -> nilai null, tanpa A7
  m.bpjsRealisasi = [{ bulan: "FEBRUARI", totalIuran: 117600, totalDibayar: 117600, dibuatAt: null }];
  assert.ok(!kode(R.susunRekap(m), "FEBRUARI").includes("A7"));
  m.bpjsRealisasi = [];
  const c = bln(R.susunRekap(m), "FEBRUARI").bpjs;
  assert.deepEqual([c.tagihan, c.dibayar, c.selisih, c.sudahImpor], [null, null, null, false]);
});

test("JUMLAH tahunan = penjumlahan bulan; persen JUMLAH dari total, bukan rata-rata persen", () => {
  const m = februariLengkap();
  m.usulan.push({ bulan: "MARET", layanan: "IMAM MASJID", orang: 1, rupiah: 300000 });
  m.berkas.push({ bulan: "MARET", layanan: "IMAM MASJID", totalBerkas: 300000, totalTerbaca: 300000, dibuatAt: null });
  m.daftar.push({ bulan: "MARET", diperbaruiAt: null });
  m.hasil.push({ bulan: "MARET", layanan: "IMAM MASJID", hasil: "COCOK", orang: 0, rupiah: 0, n: 0 });
  const h = R.susunRekap(m);
  assert.deepEqual(h.jumlah.usulanBasis, { orang: 8, rupiah: 2900000 });
  assert.deepEqual(h.jumlah.jumlahTersalur, { orang: 7, rupiah: 2600000 });
  assert.equal(h.jumlah.persen, 89.65); // 2.600.000 / 2.900.000 = 89,655...
});

test("LAYANAN BERBEDA ikut tersalur; JUMLAH persen memakai basis (bulan sebagian tidak menurunkan persen)", () => {
  const m = kosong();
  m.usulan = [{ bulan: "JUNI", layanan: "IMAM MASJID", orang: 2, rupiah: 600000 }, { bulan: "JULI", layanan: "IMAM MASJID", orang: 2, rupiah: 600000 }, { bulan: "JULI", layanan: "USTADZ", orang: 9, rupiah: 2700000 }];
  m.daftar = [{ bulan: "JUNI", diperbaruiAt: null }, { bulan: "JULI", diperbaruiAt: null }];
  m.berkas = [{ bulan: "JUNI", layanan: "IMAM MASJID", totalBerkas: 600000, totalTerbaca: 600000, dibuatAt: null }, { bulan: "JULI", layanan: "IMAM MASJID", totalBerkas: 600000, totalTerbaca: 600000, dibuatAt: null }];
  m.hasil = [
    { bulan: "JUNI", layanan: "IMAM MASJID", hasil: "COCOK", orang: 1, rupiah: 300000, n: 1 }, { bulan: "JUNI", layanan: "IMAM MASJID", hasil: "LAYANAN BERBEDA", orang: 1, rupiah: 300000, n: 1 },
    { bulan: "JULI", layanan: "IMAM MASJID", hasil: "COCOK", orang: 2, rupiah: 600000, n: 2 }];
  const h = R.susunRekap(m);
  assert.deepEqual(bln(h, "JUNI").tersalurBank, { orang: 2, rupiah: 600000 });
  assert.equal(bln(h, "JULI").status, "SEBAGIAN");
  assert.deepEqual(h.jumlah.usulan, { orang: 13, rupiah: 3900000 });
  assert.deepEqual(h.jumlah.usulanBasis, { orang: 4, rupiah: 1200000 });
  assert.equal(h.jumlah.persen, 100, "dasar persen = usulan layanan yang berkasnya ada, bukan seluruh usulan");
});

test("keluaran tidak memuat data pribadi: hanya angka, status, kode dan teks peringatan", () => {
  const h = R.susunRekap(februariLengkap(), "FEBRUARI");
  assert.doesNotMatch(JSON.stringify(h), /9990|WARGA|"nik"|rekening":/i);
});

// ------------------------------------------------------------------ Postgres sungguhan
const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/rekapPembayaran.ts") : null;
const AKUN = "00000000-0000-0000-0000-0000000000b1";
const nik = (n) => "999000000000" + String(n).padStart(4, "0");

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null);
    insert into akun values ('${AKUN}', 'admin');
    create table data_detail (id bigint primary key, tahun int, nik text, layanan text);
  `);
  for (const f of ["20260915130000_pembayaran", "20261224140000_realisasi_djpm", "20261225170000_realisasi_djpm_retur", "20261221230000_retur_bulanan",
    "20261222120000_lapor_retur", "20261224120000_proses_retur", "20261225100000_realisasi_bpjs"]) await pg.exec(baca(`supabase/migrations/${f}.sql`));
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = {
    utama: { akunId: AKUN, username: "admin", role: "UTAMA" },
    kec: { akunId: AKUN, username: "kec", role: "KECAMATAN" },
    verif: { akunId: AKUN, username: "v", role: "VERIFIKATOR" },
  };
  return pg;
}
const q = (pg, t, p = []) => pg.query(t, p);

async function usulan(pg, bulan, jenis, orang) { // orang: [[n, layanan, diterima, potongan]]
  const b = (await q(pg, `insert into pembayaran_batch (tahun, bulan, jenis) values (2027, $1, $2) returning id`, [bulan, jenis])).rows[0].id;
  for (const [n, layanan, diterima, potongan] of orang) {
    await q(pg, `insert into pembayaran_baris (batch_id, tahun, nama, nik, layanan, layanan_kode, nomor_rekening, kecamatan, kelurahan, umur, jumlah_kotor, jkm, jkk, jumlah_potongan, jumlah_diterima)
      values ($1, 2027, $2, $3, $4, 'X', '1', 'KEC', 'KEL', 40, $5, 6800, 10000, $6, $7)`, [b, "NAMA " + n, nik(n), layanan, diterima + (potongan ?? 16800), potongan ?? 16800, diterima]);
  }
}
async function berkas(pg, bulan, layanan, baris, total = null) { // baris: [hasil, n, jumlah]
  const jml = baris.reduce((a, x) => a + x[2], 0);
  const h = (await q(pg, `insert into realisasi_djpm (tahun, bulan, layanan, tanggal_cair, total_berkas, total_terbaca, jumlah_baris) values (2027, $1, $2, '2027-03-01', $3, $4, $5) returning id`,
    [bulan, layanan, total ?? jml, jml, baris.length])).rows[0].id;
  let u = 0;
  for (const [hasil, n, jumlah] of baris) {
    const dikenal = hasil === "COCOK" || hasil === "LAYANAN BERBEDA";
    await q(pg, `insert into realisasi_djpm_baris (realisasi_id, urutan, nomor_rekening, jumlah, hasil, nik, nama, layanan_penerima, dari_usulan) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [h, ++u, "99900000" + String(u).padStart(6, "0"), jumlah, hasil, dikenal ? nik(n) : "", dikenal ? "WARGA " + n : "", dikenal ? layanan : "", dikenal]);
  }
}
async function dibayarUlang(pg, bulan, n, layanan, jumlah, { status = "SUDAH DIBAYARKAN", basi = false } = {}) {
  const lap = (await q(pg, `insert into lapor_retur (tahun, bulan, nik, nama_penerima, layanan, kecamatan, jenis_perbaikan, nama_pada_rekening, nama_pelapor, folder_drive_id, kode_berkas, berkas_ktp_url, berkas_buku_url, status)
    values (2027, $1, $2, 'WARGA', $3, 'KEC', 'REKENING SALAH', 'WARGA', 'PETUGAS', 'F', $4, 'u', 'u', 'DIUSULKAN') returning id`, [bulan, nik(n), layanan, "KODE" + String(n).padStart(8, "0")])).rows[0].id;
  const pf = (await q(pg, `insert into retur_perbaikan (tahun, bulan, ke) values (2027, $1, $2) returning id`, [bulan, n])).rows[0].id;
  await q(pg, `update lapor_retur set status = $4, perbaikan_id = $1, perbaikan_ke = $2 where id = $3`, [pf, n, lap, status]);
  if (basi) { // baris di gelombang LAMA yang kemudian dibatalkan; laporan kini terikat gelombang lain
    const lama = (await q(pg, `insert into retur_perbaikan (tahun, bulan, ke) values (2027, $1, $2) returning id`, [bulan, 100 + n])).rows[0].id;
    await q(pg, `insert into retur_perbaikan_baris (perbaikan_id, laporan_id, no, nik, nama_pada_rekening, layanan, nomor_rekening, jumlah, kecamatan) values ($1, $2, 1, $3, 'WARGA', $4, '1', $5, 'KEC')`, [lama, lap, nik(n), layanan, jumlah]);
  }
  await q(pg, `insert into retur_perbaikan_baris (perbaikan_id, laporan_id, no, nik, nama_pada_rekening, layanan, nomor_rekening, jumlah, kecamatan) values ($1, $2, 1, $3, 'WARGA', $4, '1', $5, 'KEC')`, [pf, lap, nik(n), layanan, jumlah]);
}
const sesiUtama = () => S.rekapTahunan("utama", "FEBRUARI", "t1");

test("SEMUA diterima sebagai bulan rincian di database; nama bulan ngawur tetap ditolak", opsi, async () => {
  const pg = await siapkan();
  await dataFebruari(pg);
  const h = await S.rekapTahunan("utama", "semua");
  assert.equal(h.sukses, true, h.pesan);
  assert.ok(h.bulan.every((b) => Array.isArray(b.rincian)));
  assert.equal(h.bulan.find((b) => b.bulan === "FEBRUARI").waktu.dataRetur !== null, true);
  assert.equal((await S.rekapTahunan("utama", "SEMUANYA")).sukses, false);
});

test("peran: bukan Admin Utama / Verifikator / tanpa sesi ditolak tanpa menulis apa pun dan tanpa membocorkan data", opsi, async () => {
  const pg = await siapkan();
  await usulan(pg, "FEBRUARI", "DJPM", [[1, "BILAL JENAZAH", 400000]]);
  for (const tk of ["kec", "verif", "tidak-ada", ""]) {
    const h = await S.rekapTahunan(tk, "FEBRUARI");
    assert.equal(h.sukses, false, tk);
    assert.equal(h.bulan, undefined, tk);
  }
});

test("bulan tidak valid ditolak; tanpa bulan: rekap 12 bulan tanpa rincian; tag dikembalikan", opsi, async () => {
  const pg = await siapkan();
  assert.equal((await S.rekapTahunan("utama", "FEBRUARY")).sukses, false);
  const h = await S.rekapTahunan("utama", undefined, "abc");
  assert.equal(h.sukses, true);
  assert.equal(h.tag, "abc");
  assert.equal(h.bulan.length, 12);
  assert.ok(h.bulan.every((b) => b.status === "BELUM" && b.rincian === undefined));
  assert.equal(h.bulanBerdata, 0);
  assert.equal(h.jumlah.persen, null);
  assert.equal(h.posisiData.kasTerisi, false);
  void pg;
});

async function dataFebruari(pg) {
  // Bilal 5 orang (n 1-5), Imam 2 orang (n 6-7). Bank Bilal: n1-3 tersalur + retur 800.000; Imam: n6-7.
  await usulan(pg, "FEBRUARI", "DJPM", [[1, "BILAL JENAZAH", 400000], [2, "BILAL JENAZAH", 400000], [3, "BILAL JENAZAH", 400000], [4, "BILAL JENAZAH", 400000], [5, "BILAL JENAZAH", 400000],
    [6, "IMAM MASJID", 300000], [7, "IMAM MASJID", 300000]]);
  await berkas(pg, "FEBRUARI", "BILAL JENAZAH", [["COCOK", 1, 400000], ["COCOK", 2, 400000], ["COCOK", 3, 400000], ["RETUR", 0, 800000]]);
  await berkas(pg, "FEBRUARI", "IMAM MASJID", [["COCOK", 6, 300000], ["COCOK", 7, 300000]]);
  await dibayarUlang(pg, "FEBRUARI", 4, "BILAL JENAZAH", 400000);
  await dibayarUlang(pg, "FEBRUARI", 5, "BILAL JENAZAH", 400000);
  await q(pg, `insert into retur_bulan (tahun, bulan) values (2027, 'FEBRUARI')`);
  for (const [no, n] of [[1, 4], [2, 5]]) await q(pg, `insert into retur_bulan_baris (retur_bulan_id, no, nomor_rekening, hasil_cocok, nik, layanan) values (1, $1, '1', 'COCOK', $2, 'BILAL JENAZAH')`, [no, nik(n)]);
}

test("FEBRUARI lengkap dari database: angka sama dengan hitungan tangan, tanpa peringatan, tanpa data pribadi", opsi, async () => {
  const pg = await siapkan();
  await dataFebruari(pg);
  const h = await sesiUtama();
  assert.equal(h.sukses, true, h.pesan);
  const f = h.bulan.find((b) => b.bulan === "FEBRUARI");
  assert.equal(f.status, "LENGKAP");
  assert.deepEqual(f.usulan, { orang: 7, rupiah: 2600000 });
  assert.deepEqual(f.tersalurBank, { orang: 5, rupiah: 1800000 });
  assert.deepEqual(f.retur, { orang: 2, rupiah: 800000 });
  assert.deepEqual(f.returDibayarUlang, { orang: 2, rupiah: 800000 });
  assert.deepEqual(f.jumlahTersalur, { orang: 7, rupiah: 2600000 });
  assert.deepEqual(f.silpa, { orang: 0, rupiah: 0 });
  assert.equal(f.persen, 100);
  assert.equal(f.dataRetur, 2);
  assert.deepEqual(h.perhatian.map((p) => p.kode), ["A2"].filter(() => false), JSON.stringify(h.perhatian));
  assert.equal(f.rincian.length, 2);
  assert.doesNotMatch(JSON.stringify(h), /9990|WARGA|NAMA /);
});

test("lintas-cek: angka rekap sama dengan rekapRealisasiDjpm (layar Realisasi) untuk bulan yang sama", opsi, async () => {
  const pg = await siapkan();
  await dataFebruari(pg);
  const Real = await muatServerPg("supabase/functions/api/domains/realisasi.ts");
  const baru = (await sesiUtama()).bulan.find((b) => b.bulan === "FEBRUARI");
  const lama = await Real.rekapRealisasiDjpm("utama", "FEBRUARI");
  assert.equal(lama.sukses, true, lama.pesan);
  const jumlahLama = (ambil) => lama.layanan.reduce((a, l) => a + Number(ambil(l)), 0);
  assert.equal(baru.usulan.rupiah, jumlahLama((l) => l.usulan.rupiah));
  assert.equal(baru.usulan.orang, jumlahLama((l) => l.usulan.orang));
  assert.equal(baru.tersalurBank.rupiah, jumlahLama((l) => l.realisasi.rupiah));
  assert.equal(baru.tersalurBank.orang, jumlahLama((l) => l.realisasi.orang));
  assert.equal(baru.retur.rupiah, jumlahLama((l) => l.retur.rupiah));
  assert.equal(baru.retur.orang, jumlahLama((l) => l.retur.orang));
});

test("lintas-cek: dibayar ulang sama dengan Ringkasan Proses Retur", opsi, async () => {
  const pg = await siapkan();
  await dataFebruari(pg);
  const baru = (await sesiUtama()).bulan.find((b) => b.bulan === "FEBRUARI");
  const hitung = (await q(pg, `select count(*)::int n, coalesce(sum(b.jumlah),0)::bigint r from retur_perbaikan_baris b join retur_perbaikan p on p.id = b.perbaikan_id
    join lapor_retur l on l.id = b.laporan_id and l.perbaikan_id = b.perbaikan_id and l.status = 'SUDAH DIBAYARKAN' where p.bulan = 'FEBRUARI'`)).rows[0];
  assert.equal(baru.returDibayarUlang.orang, Number(hitung.n));
  assert.equal(baru.returDibayarUlang.rupiah, Number(hitung.r));
});

test("MARET sebagian + BPJS + A6/A8/A9/A7 dari database", opsi, async () => {
  const pg = await siapkan();
  await usulan(pg, "MARET", "DJPM", [[1, "BILAL JENAZAH", 400000], [2, "BILAL JENAZAH", 400000], [3, "IMAM MASJID", 300000]]);
  await berkas(pg, "MARET", "BILAL JENAZAH", [["COCOK", 1, 400000], ["COCOK", 2, 400000]]);
  await usulan(pg, "MARET", "BPJS", [[1, "BILAL JENAZAH", 400000, 16800], [2, "BILAL JENAZAH", 400000, 16800]]);
  await q(pg, `insert into realisasi_bpjs (tahun, bulan, jumlah_baris, total_iuran, total_dibayar) values (2027, 'MARET', 2, 33600, 16800)`);
  // APRIL: berkas ada, daftar tidak ada (A9)
  await berkas(pg, "APRIL", "IMAM MASJID", [["COCOK", 9, 300000]]);
  // MEI: orang sama tersalur di bank DAN dibayar ulang pada bulan itu (A8)
  await usulan(pg, "MEI", "DJPM", [[9, "IMAM MASJID", 300000]]);
  await berkas(pg, "MEI", "IMAM MASJID", [["COCOK", 9, 300000]]);
  await dibayarUlang(pg, "MEI", 9, "IMAM MASJID", 300000);
  const h = await S.rekapTahunan("utama", "MARET");
  assert.equal(h.sukses, true, h.pesan);
  const m = h.bulan.find((b) => b.bulan === "MARET");
  assert.equal(m.status, "SEBAGIAN");
  assert.deepEqual(m.usulanBasis, { orang: 2, rupiah: 800000 });
  assert.deepEqual(m.layananTanpaBerkas, ["IMAM MASJID"]);
  assert.deepEqual(m.bpjs, { potongan: { orang: 2, rupiah: 33600 }, tagihan: 33600, dibayar: 16800, tidakDibayarkan: 16800, selisih: -16800, sudahImpor: true, dibuatAt: m.bpjs.dibuatAt });
  const kodeBulan = (b) => h.perhatian.filter((p) => p.bulan === b).map((p) => p.kode).sort();
  assert.deepEqual(kodeBulan("MARET"), ["A6", "A7"]);
  assert.deepEqual(kodeBulan("APRIL"), ["A9"]);
  assert.ok(kodeBulan("MEI").includes("A8"), "MEI: " + kodeBulan("MEI"));
  assert.equal(h.bulan.find((b) => b.bulan === "APRIL").status, "SEBAGIAN");
});

test("dari database: hanya laporan SUDAH DIBAYARKAN pada gelombang yang masih berlaku; LAYANAN BERBEDA ikut; tidak dikenal dihitung per baris; A8 tidak salah picu", opsi, async () => {
  const pg = await siapkan();
  await usulan(pg, "APRIL", "DJPM", [[1, "BILAL JENAZAH", 400000], [2, "BILAL JENAZAH", 400000], [3, "BILAL JENAZAH", 400000], [4, "BILAL JENAZAH", 400000]]);
  await berkas(pg, "APRIL", "BILAL JENAZAH", [["COCOK", 1, 400000], ["LAYANAN BERBEDA", 2, 400000], ["TIDAK DITEMUKAN", 0, 300000], ["TIDAK DITEMUKAN", 0, 300000], ["RETUR", 0, 800000]]);
  await dibayarUlang(pg, "APRIL", 3, "BILAL JENAZAH", 400000, { status: "DIPROSES" });  // belum dibayar: tidak dihitung
  await dibayarUlang(pg, "APRIL", 4, "BILAL JENAZAH", 400000, { basi: true });         // dibayar; baris gelombang lama TIDAK ikut dihitung
  await dibayarUlang(pg, "APRIL", 1, "BILAL JENAZAH", 400000, { status: "DIPROSES" });  // tersalur di bank, baru diproses: bukan bayar ganda
  const a = (await S.rekapTahunan("utama", "APRIL")).bulan.find((b) => b.bulan === "APRIL");
  assert.deepEqual(a.tersalurBank, { orang: 2, rupiah: 800000 });
  assert.deepEqual(a.tidakDikenal, { orang: 2, rupiah: 600000 });
  assert.deepEqual(a.returDibayarUlang, { orang: 1, rupiah: 400000 });
  assert.deepEqual(a.silpa, { orang: 1, rupiah: 400000 });
  const h = await S.rekapTahunan("utama", "APRIL");
  assert.ok(!h.perhatian.some((p) => p.kode === "A8"), JSON.stringify(h.perhatian));
  // orang yang sama KINI SUDAH DIBAYAR ulang padahal tersalur di bank bulan itu: A8
  await dibayarUlang(pg, "APRIL", 2, "BILAL JENAZAH", 400000);
  const g = await S.rekapTahunan("utama", "APRIL");
  assert.ok(g.perhatian.some((p) => p.kode === "A8" && p.bulan === "APRIL"));
});

test("dari database: retur beberapa nominal pada satu layanan digabung benar; tag dibatasi 64 teks", opsi, async () => {
  const pg = await siapkan();
  await usulan(pg, "JUNI", "DJPM", [[1, "BILAL JENAZAH", 400000]]);
  await berkas(pg, "JUNI", "BILAL JENAZAH", [["COCOK", 1, 400000], ["RETUR", 0, 400000], ["RETUR", 0, 400000], ["RETUR", 0, 800000]]);
  const h = await S.rekapTahunan("utama", "JUNI", "x".repeat(100));
  const j = h.bulan.find((b) => b.bulan === "JUNI");
  assert.deepEqual(j.retur, { orang: 4, rupiah: 1600000 });
  assert.equal(j.rincian[0].retur.bulat, true);
  assert.equal(h.tag.length, 64);
  assert.equal((await S.rekapTahunan("utama", "JUNI", { a: 1 })).tag, null);
});

test("rekap tidak menulis apa pun ke database dan log tanpa data pribadi", opsi, async () => {
  const pg = await siapkan();
  await dataFebruari(pg);
  const foto = async () => JSON.stringify(await Promise.all(["pembayaran_batch", "pembayaran_baris", "realisasi_djpm", "realisasi_djpm_baris", "lapor_retur", "retur_perbaikan", "retur_perbaikan_baris", "retur_bulan", "retur_bulan_baris", "realisasi_bpjs"].map(async (t) => (await q(pg, `select * from ${t} order by 1`)).rows)));
  const sebelum = await foto();
  const log = [];
  const asli = { l: console.log, e: console.error };
  console.log = (...a) => log.push(a.join(" ")); console.error = (...a) => log.push(a.join(" "));
  try { await sesiUtama(); await S.rekapTahunan("utama"); } finally { console.log = asli.l; console.error = asli.e; }
  assert.equal(await foto(), sebelum);
  assert.doesNotMatch(log.join("\n"), /9990|WARGA/);
});

test("galat database: pesan ramah tanpa isi galat mentah; log tanpa data pribadi", opsi, async () => {
  const pg = await siapkan();
  await pg.exec("drop table realisasi_bpjs cascade");
  const log = [];
  const asli = console.error;
  console.error = (...a) => { assert.ok(a.every((x) => typeof x === "string"), "log hanya boleh berisi teks, bukan objek galat mentah"); log.push(a.join(" ")); };
  let h;
  try { h = await sesiUtama(); } finally { console.error = asli; }
  assert.equal(h.sukses, false);
  assert.match(h.pesan, /Terjadi kesalahan saat menyusun rekap pembayaran/);
  assert.doesNotMatch(h.pesan, /realisasi_bpjs|relation|SQL/i);
  assert.ok(log.some((x) => /rekapPembayaran\.rekapTahunan/.test(x)));
});

test("kabel: aksi terdaftar di server, ditolak gerbang Verifikator, boleh diulang otomatis di jembatan (baca murni)", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  assert.match(peta, /\brekapTahunan,/);
  assert.match(idx, /import \{ rekapTahunan \} from "\.\/domains\/rekapPembayaran\.ts"/);
  assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", "rekapTahunan"), true);
  const jembatan = baca("public/js/api-bridge.js");
  assert.match(jembatan.slice(jembatan.indexOf("const AKSI_BACA_AMAN_DIRETRY")), /'rekapTahunan'/);
  const inval = jembatan.slice(jembatan.indexOf("const MUTATION_INVALIDATIONS"), jembatan.indexOf("const AKSI_BACA_AMAN_DIRETRY"));
  assert.doesNotMatch(inval, /rekapTahunan/);
});

test("kode server tidak memuat kolom pribadi dan tidak menulis (tanpa insert/update/delete)", () => {
  const dom = baca("supabase/functions/api/domains/rekapPembayaran.ts");
  assert.doesNotMatch(dom, /\binsert\s+into\b|\bupdate\s+\w+\s+set\b|\bdelete\s+from\b/i);
  assert.doesNotMatch(dom, /r\.nama\b|nomor_rekening|nama_bank|p\.nama\b/);
  assert.match(dom, /wajibUtama\(token/);
});

test("CPU: 12 bulan x 8 layanan x ribuan baris agregat disusun jauh di bawah 50 ms", () => {
  const m = kosong();
  const layanan = ["BILAL JENAZAH", "IMAM MASJID", "GURU MAGHRIB MENGAJI", "PENGGALI KUBUR", "USTADZ", "USTADZAH", "PENDETA", "BIKSU"];
  for (const b of R.BULAN_REKAP) {
    m.daftar.push({ bulan: b, diperbaruiAt: null });
    for (const l of layanan) {
      m.usulan.push({ bulan: b, layanan: l, orang: 500, rupiah: 150000000 });
      m.berkas.push({ bulan: b, layanan: l, totalBerkas: 150000000, totalTerbaca: 150000000, dibuatAt: null });
      m.hasil.push({ bulan: b, layanan: l, hasil: "COCOK", orang: 490, rupiah: 147000000, n: 490 });
      m.returBaris.push({ bulan: b, layanan: l, jumlah: Array.from({ length: 200 }, () => 300000) });
    }
  }
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) R.susunRekap(m, "JANUARI");
  const rata = (performance.now() - t0) / 20;
  assert.ok(rata < 50, "rata-rata " + rata + " ms");
});
