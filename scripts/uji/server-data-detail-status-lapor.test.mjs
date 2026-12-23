// Lapor Kematian & Tidak Aktif, Tahap 2 (tambalan T-1): pastikanDataDetailTersinkron (domains/dataDetail.ts, kode ASLI) di atas Postgres
// sungguhan (PGlite). Baris data_detail yang DIBUAT ULANG (Memenuhi Syarat -> BTL -> Memenuhi Syarat) tidak boleh kembali AKTIF bila laporan terakhir
// penerima itu NONAKTIF. Rencana: plans/plan-lapor-kematian.md. Data REKAAN saja (WARGA SATU..., NIK berpola 9990...).
// Jalankan: node --test scripts/uji/server-data-detail-status-lapor.test.mjs   (butuh PGLITE_DIR; tanpa PGlite uji dilewati)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const DD = PGlite ? await muatServerPg("supabase/functions/api/domains/dataDetail.ts") : null;

const MS = "Memenuhi Syarat";
const [A, B, C] = ["01", "02", "03"].map((x) => "99900000000000" + x);

function sqlTabelLama() {
  const m = baca("supabase/migrations/20261011100000_retur_terintegrasi.sql");
  const r0 = m.indexOf("create table if not exists ref_status_laporan");
  const ref = m.slice(r0, m.indexOf("on conflict (kode) do nothing;", r0) + "on conflict (kode) do nothing;".length);
  const awal = m.indexOf("create table if not exists status_penerima_laporan");
  const akhir = m.indexOf("create index if not exists ix_status_laporan_nik");
  return ref + "\n" + m.slice(awal, m.indexOf(";", akhir) + 1);
}

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table akun (id uuid primary key, username text);
    create table penerima (
      id bigint not null, tahun int not null, nama text, nik text, jenis_kelamin text, tempat_lahir text, tanggal_lahir date, alamat text,
      layanan text, tempat_tugas text, alamat_tugas text, kecamatan text, kelurahan text, nama_rekening text, nomor_rekening text,
      kantor_cabang text, no_kontak text, status_bpjs_tk text, umur int, kecamatan_domisili text, kelurahan_domisili text,
      rumah_ibadah_id bigint, status_verifikasi text, primary key (id, tahun));
    create table data_detail (
      id bigserial, tahun int not null, penerima_id bigint not null, nama text not null, nik text not null, jenis_kelamin text, tempat_lahir text,
      tanggal_lahir date, alamat text, layanan text not null, tempat_tugas text, alamat_tugas text, kecamatan text not null, kelurahan text,
      nama_rekening text, nomor_rekening text, kantor_cabang text, no_kontak text, status_bpjs_tk text, umur int,
      kecamatan_domisili text, kelurahan_domisili text, rumah_ibadah_id bigint,
      status text not null default 'AKTIF', tgl_status timestamptz not null default now(), diperbarui_at timestamptz not null default now(),
      primary key (id, tahun));
    create unique index ux_dd on data_detail (tahun, penerima_id);
    create table log_arsip_data_detail (penerima_id bigint, tahun int, nik text, nama text, alasan text, diarsip_oleh text);
    insert into penerima (id, tahun, nama, nik, layanan, kecamatan, status_verifikasi) values
      (101, 2027, 'WARGA SATU', '${A}', 'BILAL JENAZAH', 'MEDAN AREA', '${MS}'),
      (102, 2027, 'WARGA DUA',  '${B}', 'IMAM MASJID',   'MEDAN AREA', '${MS}'),
      (103, 2027, 'WARGA TIGA', '${C}', 'IMAM MASJID',   'MEDAN DENAI', '${MS}');
  `);
  await pg.exec(sqlTabelLama());
  await pg.exec(baca("supabase/migrations/20261223120000_lapor_kematian.sql"));
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  return pg;
}

/** Baris riwayat laporan rekaan (kolom wajib saja). */
async function laporan(pg, { pid, nik = A, jenis = "NONAKTIF", status = "MENINGGAL DUNIA", tanggal = "2026-12-01", at = null, tahun = 2027 }) {
  const r = await pg.query(
    `insert into status_penerima_laporan (tahun, data_detail_id, penerima_id, nik, nama, layanan, jenis, status_laporan, tanggal, dibuat_at)
     values ($1, 0, $2, $3, 'WARGA SATU', 'BILAL JENAZAH', $4, $5, $6::date, coalesce($7::timestamptz, now())) returning id`,
    [tahun, pid, nik, jenis, jenis === "AKTIVASI" ? "AKTIF" : status, tanggal, at]);
  return Number(r.rows[0].id);
}
const baris = async (pg, pid, tahun = 2027) =>
  (await pg.query("select status, tgl_status from data_detail where tahun = $1 and penerima_id = $2", [tahun, pid])).rows[0];
const sinkron = (tahun = 2027) => DD.pastikanDataDetailTersinkron(tahun);
const iso = (d) => new Date(d).toISOString();

test("tanpa laporan: baris baru AKTIF seperti biasa (perilaku lama tidak berubah)", opsi, async () => {
  const pg = await siapkan();
  await sinkron();
  for (const pid of [101, 102, 103]) assert.equal((await baris(pg, pid)).status, "AKTIF", String(pid));
  const t = Date.now() - new Date((await baris(pg, 101)).tgl_status).getTime();
  assert.ok(t >= 0 && t < 60000, "tgl_status = sekarang (bawaan lama)");
});

test("T-1: Memenuhi Syarat -> BTL -> Memenuhi Syarat: penerima yang dilaporkan MENINGGAL tetap MENINGGAL dengan tanggal kejadian 00.00 WIB", opsi, async () => {
  const pg = await siapkan();
  await sinkron();
  await laporan(pg, { pid: 101 });
  await pg.exec("update data_detail set status = 'MENINGGAL DUNIA', tgl_status = '2026-11-30T17:00:00Z' where penerima_id = 101");
  // MS -> BTL: sweep mengarsipkan (menghapus) baris data_detail penerima ini.
  await pg.exec("update penerima set status_verifikasi = 'Belum Memenuhi Syarat' where id = 101");
  await sinkron();
  assert.equal(await baris(pg, 101), undefined, "baris diarsipkan");
  assert.equal((await baris(pg, 102)).status, "AKTIF", "penerima lain tidak terpengaruh");
  // BTL -> MS lagi: baris dibuat ulang.
  await pg.exec(`update penerima set status_verifikasi = '${MS}' where id = 101`);
  await sinkron();
  const b = await baris(pg, 101);
  assert.equal(b.status, "MENINGGAL DUNIA");
  assert.equal(iso(b.tgl_status), "2026-11-30T17:00:00.000Z");
});

test("laporan terakhir AKTIVASI (Aktifkan Kembali) -> baris dibuat ulang AKTIF; dilaporkan lagi sesudahnya -> kembali NONAKTIF", opsi, async () => {
  const pg = await siapkan();
  await laporan(pg, { pid: 101, at: "2027-01-10T01:00:00Z" });
  await laporan(pg, { pid: 101, jenis: "AKTIVASI", tanggal: "2027-01-11", at: "2027-01-11T01:00:00Z" });
  await sinkron();
  assert.equal((await baris(pg, 101)).status, "AKTIF");
  assert.ok(Math.abs(Date.now() - new Date((await baris(pg, 101)).tgl_status).getTime()) < 60000, "sesudah Aktifkan Kembali tgl_status = sekarang, bukan tanggal kejadian lama");
  await pg.exec("delete from data_detail where penerima_id = 101");
  await laporan(pg, { pid: 101, status: "SUDAH TIDAK AKTIF", tanggal: "2027-01-15", at: "2027-01-12T01:00:00Z" });
  await sinkron();
  const b = await baris(pg, 101);
  assert.equal(b.status, "SUDAH TIDAK AKTIF");
  assert.equal(iso(b.tgl_status), "2027-01-14T17:00:00.000Z");
});

test("urutan 'terakhir' = id terbesar (waktu dibuat sama): ke dua arah", opsi, async () => {
  const pg = await siapkan();
  const at = "2027-02-01T01:00:00Z";
  await laporan(pg, { pid: 101, at });
  await laporan(pg, { pid: 101, jenis: "AKTIVASI", at });
  await laporan(pg, { pid: 102, nik: B, jenis: "AKTIVASI", at });
  await laporan(pg, { pid: 102, nik: B, status: "LAINNYA", at });
  await sinkron();
  assert.equal((await baris(pg, 101)).status, "AKTIF");
  assert.equal((await baris(pg, 102)).status, "LAINNYA");
});

test("urutan 'terakhir' = id, BUKAN dibuat_at: dibuat_at (= awal transaksi) yang berlawanan dengan urutan sebenarnya tidak menipu", opsi, async () => {
  const pg = await siapkan();
  // 101: NONAKTIF tercatat lebih dulu (id kecil) tetapi dibuat_at-nya LEBIH LAMBAT; AKTIVASI tercatat sesudahnya (id besar) -> AKTIF.
  await laporan(pg, { pid: 101, at: "2027-03-02T01:00:00Z" });
  await laporan(pg, { pid: 101, jenis: "AKTIVASI", at: "2027-03-01T01:00:00Z" });
  // 102: kebalikannya -> NONAKTIF.
  await laporan(pg, { pid: 102, nik: B, jenis: "AKTIVASI", at: "2027-03-02T01:00:00Z" });
  await laporan(pg, { pid: 102, nik: B, status: "ASN/P3K", at: "2027-03-01T01:00:00Z" });
  await sinkron();
  assert.equal((await baris(pg, 101)).status, "AKTIF");
  assert.equal((await baris(pg, 102)).status, "ASN/P3K");
});

test("hanya laporan penerima_id YANG SAMA dan tahun yang sama; NIK sama pada penerima lain / tahun lain TIDAK dipakai", opsi, async () => {
  const pg = await siapkan();
  await laporan(pg, { pid: 999, nik: A });                      // penerima_id lain, NIK sama dengan 101
  await laporan(pg, { pid: 101, nik: A, tahun: 2026 });         // tahun lain
  await sinkron();
  assert.equal((await baris(pg, 101)).status, "AKTIF");
  // Tahun 2026: baris 2026 hanya memakai laporan tahun 2026 (MENINGGAL DUNIA), TIDAK laporan tahun 2027 (LAINNYA) untuk penerima_id yang sama.
  await pg.exec(`insert into penerima (id, tahun, nama, nik, layanan, kecamatan, status_verifikasi) values (101, 2026, 'WARGA SATU', '${A}', 'BILAL JENAZAH', 'MEDAN AREA', 'AKTIF')`);
  await laporan(pg, { pid: 101, nik: A, tahun: 2027, status: 'LAINNYA' });
  await sinkron(2026);
  assert.equal((await baris(pg, 101, 2026)).status, "MENINGGAL DUNIA");
});

test("baris yang SUDAH ada tidak disentuh (idempoten): status tidak ditimpa ke arah mana pun", opsi, async () => {
  const pg = await siapkan();
  await sinkron();                                              // semua AKTIF
  await laporan(pg, { pid: 101 });                              // laporan ada, tetapi baris belum diubah (data tidak selaras sengaja)
  await sinkron();
  assert.equal((await baris(pg, 101)).status, "AKTIF", "tidak ditimpa");
  await pg.exec("update data_detail set status = 'MENGUNDURKAN DIRI' where penerima_id = 102");
  await sinkron();
  await sinkron();
  assert.equal((await baris(pg, 102)).status, "MENGUNDURKAN DIRI", "tidak dikembalikan ke AKTIF");
});

test("penerima yang dilaporkan lalu DIHAPUS lalu diinput ulang (penerima_id baru): tidak diwarisi (keputusan: penghapusan permanen disengaja)", opsi, async () => {
  const pg = await siapkan();
  await laporan(pg, { pid: 101 });
  await pg.exec("delete from penerima where id = 101");
  await pg.exec(`insert into penerima (id, tahun, nama, nik, layanan, kecamatan, status_verifikasi) values (500, 2027, 'WARGA SATU', '${A}', 'BILAL JENAZAH', 'MEDAN AREA', '${MS}')`);
  await sinkron();
  assert.equal((await baris(pg, 500)).status, "AKTIF");
});

test("kabel sumber: status/tgl_status dihitung DALAM perintah INSERT yang sama (tanpa jeda AKTIF), dan penyalinan rumah_ibadah_id tetap", () => {
  const src = baca("supabase/functions/api/domains/dataDetail.ts");
  assert.match(src, /rumah_ibadah_id,\s*status, tgl_status\s*\)/);
  assert.match(src, /coalesce\(l\.status_laporan, 'AKTIF'\)/);
  assert.match(src, /coalesce\(l\.tgl_status, now\(\)\)/);
  assert.match(src, /x\.jenis = 'NONAKTIF'/);
  assert.match(src, /and y\.id > x\.id/, "terakhir = id terbesar");
  assert.doesNotMatch(src, /y\.dibuat_at/, "bukan dibuat_at");
  assert.match(src, /and not exists \(select 1 from data_detail d where d\.tahun = p\.tahun and d\.penerima_id = p\.id\)\s*on conflict/, "hanya penerima yang belum punya baris");
  assert.match(src, /at time zone 'Asia\/Jakarta'/);
  assert.doesNotMatch(src, /update data_detail set status/i, "tidak ada penimpaan status terpisah");
});
