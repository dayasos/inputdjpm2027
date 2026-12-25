// Realisasi BPJS TK: migrasi lanjutan indeks (realisasi_id, nik) -- supabase/migrations/20261225110000_realisasi_bpjs_indeks_nik.sql.
// Rencana: plans/plan-realisasi-bpjs.md (6.1). Postgres SUNGGUHAN (PGlite). Data KARANGAN. Jalankan: node --test scripts/uji/realisasi-bpjs-indeks-pg.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite } from "./_harness-pg.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const MIG = "20261225110000_realisasi_bpjs_indeks_nik.sql";
const NAMA_INDEKS = "realisasi_bpjs_baris_realisasi_nik_idx";

async function siapkan({ indeks = true } = {}) {
  const pg = new PGlite();
  await pg.exec("create role anon; create role authenticated; create table public.akun (id uuid primary key, username text not null);");
  await pg.exec(baca("supabase/migrations/20260915130000_pembayaran.sql"));
  await pg.exec(baca("supabase/migrations/20261225100000_realisasi_bpjs.sql"));
  if (indeks) await pg.exec(baca("supabase/migrations/" + MIG));
  return pg;
}
const indeksAda = async (pg) => (await pg.query("select indexdef from pg_indexes where schemaname = 'public' and indexname = $1", [NAMA_INDEKS])).rows;

test("indeks dibuat pada (realisasi_id, nik) di realisasi_bpjs_baris; bukan unik (NIK ganda boleh, BR10)", opsi, async () => {
  const pg = await siapkan();
  const [i] = await indeksAda(pg);
  assert.ok(i, "indeks tidak ada");
  assert.match(i.indexdef, /ON public\.realisasi_bpjs_baris/);
  assert.match(i.indexdef, /\(realisasi_id, nik\)/);
  assert.doesNotMatch(i.indexdef, /UNIQUE/i);
});

test("IDEMPOTEN: dijalankan ulang (dengan data) tidak galat dan tidak mengubah apa pun; HANYA MENAMBAH: daftar tabel & kolom sama persis", opsi, async () => {
  const sebelum = await siapkan({ indeks: false });
  const struktur = async (pg) => (await pg.query("select table_name, column_name, data_type from information_schema.columns where table_schema = 'public' order by 1, 2")).rows;
  const kolomSebelum = await struktur(sebelum);
  const indeksSebelum = (await sebelum.query("select indexname from pg_indexes where schemaname = 'public' order by 1")).rows.map((r) => r.indexname);
  const pg = await siapkan();
  await pg.exec("insert into realisasi_bpjs (tahun, bulan, jumlah_baris, total_iuran, total_dibayar) values (2027, 'JANUARI', 1, 16800, 0)");
  await pg.exec("insert into realisasi_bpjs_baris (realisasi_id, urutan, nik, iuran_jkk, iuran_jkm, total_iuran, hasil, dibayar) values (1, 1, '9990000000000001', 10000, 6800, 16800, 'TIDAK ADA DI 2027', false)");
  for (let i = 0; i < 3; i++) await pg.exec(baca("supabase/migrations/" + MIG));
  assert.equal((await pg.query("select count(*)::int n from realisasi_bpjs_baris")).rows[0].n, 1);
  assert.deepEqual(await struktur(pg), kolomSebelum);
  const indeksSesudah = (await pg.query("select indexname from pg_indexes where schemaname = 'public' order by 1")).rows.map((r) => r.indexname);
  assert.deepEqual(indeksSesudah.filter((x) => !indeksSebelum.includes(x)), [NAMA_INDEKS]);
  assert.deepEqual(indeksSebelum.filter((x) => !indeksSesudah.includes(x)), []);
});

test("petunjuk PEMBATALAN di kepala migrasi bisa dijalankan dan mengembalikan keadaan sebelum indeks", opsi, async () => {
  const pg = await siapkan();
  const m = /^-- Membatalkan: (.+)$/m.exec(baca("supabase/migrations/" + MIG));
  assert.ok(m, "petunjuk pembatalan tidak ditemukan");
  await pg.exec(m[1]);
  assert.equal((await indeksAda(pg)).length, 0);
  await pg.exec(baca("supabase/migrations/" + MIG));   // dan bisa dipasang lagi
  assert.equal((await indeksAda(pg)).length, 1);
});

test("nama tidak bentrok dengan migrasi lain dan versinya berurutan SESUDAH realisasi_bpjs (dan sesudah migrasi terakhir yang sudah ada)", () => {
  const berkas = fs.readdirSync(new URL("../../supabase/migrations/", import.meta.url)).filter((f) => f.endsWith(".sql")).sort();
  const i = berkas.indexOf(MIG);
  assert.ok(i > 0);
  assert.equal(berkas[i - 1], "20261225100000_realisasi_bpjs.sql");
  assert.ok(berkas.slice(i + 1).length === 0 || berkas[i + 1] > MIG);
  for (const f of berkas.filter((x) => x !== MIG)) assert.ok(!baca("supabase/migrations/" + f).includes(NAMA_INDEKS), f);
});

test("MANFAAT: anti-join 'diusulkan tidak ditagih' (11.400 x 11.400) cepat TANPA statistik tabel (diukur 34 detik tanpa indeks pada keadaan yang sama)", opsi, async () => {
  const hitung = async (pg) => {
    await pg.exec(`
      insert into pembayaran_batch (tahun, bulan, jenis) values (2027, 'JANUARI', 'BPJS');
      insert into pembayaran_baris (batch_id, tahun, data_detail_id, nama, nik, layanan, layanan_kode, kecamatan, kelurahan, umur, jumlah_kotor, jkm, jkk, jumlah_potongan, jumlah_diterima)
        select (select id from pembayaran_batch), 2027, g, 'W', '9990' || lpad(g::text, 12, '0'), 'B', 'X', 'K', 'L', 40, 1, 1, 1, 16800, 1 from generate_series(1, 11400) g;
      insert into realisasi_bpjs (tahun, bulan, jumlah_baris, total_iuran, total_dibayar) values (2027, 'JANUARI', 10900, 183120000, 0);
      insert into realisasi_bpjs_baris (realisasi_id, urutan, nik, iuran_jkk, iuran_jkm, total_iuran, hasil, dibayar)
        select 1, g, '9990' || lpad(g::text, 12, '0'), 10000, 6800, 16800, 'TIDAK ADA DI 2027', false from generate_series(1, 10900) g;`);
    const m = performance.now();
    const r = await pg.query(`select count(*)::int n from realisasi_bpjs h join pembayaran_batch b on b.tahun = h.tahun and b.bulan = h.bulan and b.jenis = 'BPJS'
      join pembayaran_baris p on p.batch_id = b.id
      where h.tahun = 2027 and not exists (select 1 from realisasi_bpjs_baris r where r.realisasi_id = h.id and r.nik = p.nik)`);
    return { n: r.rows[0].n, ms: performance.now() - m };
  };
  const dengan = await hitung(await siapkan());
  assert.equal(dengan.n, 500);
  assert.ok(dengan.ms < 2000, `dengan indeks ${Math.round(dengan.ms)} ms`);
  console.log(`# anti-join dengan indeks: ${Math.round(dengan.ms)} ms`);
});
