// Data retur bulanan: aturan pencocokan (murni) dan aksi server di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI.
// Rencana: plans/plan-tools-pembayaran-retur.md (T3). Uji database dilewati bila PGlite tidak tersedia (set PGLITE_DIR).
// Jalankan: node --test scripts/uji/server-retur-bulanan.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const inti = await muatServer("supabase/functions/api/_shared/returCocok.ts");

const calon = (id, nomorRekening, nama, lain = {}) => ({
  id, nomorRekening, nama, namaRekening: nama, nik: "12710" + id, jenisKelamin: "PEREMPUAN", alamat: "JL " + id,
  layanan: "BILAL JENAZAH", kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", noKontak: "0812", ...lain,
});
const m = (rekening, nama) => ({ rekening, nama });

test("rekening sama + nama berbeda (kejadian di berkas bank): hanya pemilik yang benar diisi, yang lain TIDAK membawa data siapa pun", () => {
  const [leginem, suminem] = inti.cocokkan([m("99900000000001", "WARGA SATU"), m("99900000000001", "WARGA DUA")], [calon(1, "99900000000001", "WARGA DUA")]);
  assert.equal(suminem.hasilCocok, "COCOK");
  assert.equal(suminem.nik, "127101");
  assert.equal(leginem.hasilCocok, "NAMA BERBEDA");
  assert.equal(leginem.namaPemilikRekening, "WARGA DUA");
  for (const k of ["nik", "jenisKelamin", "alamat", "layanan", "kecamatan", "kelurahan", "noKontak"]) assert.equal(leginem[k], "", k);
  assert.equal(leginem.dataDetailId, null);
  assert.ok(leginem.gandaDiBerkas && suminem.gandaDiBerkas);
  assert.deepEqual([leginem.status, suminem.status], ["BELUM DIUSULKAN UNTUK PERBAIKAN RETUR", "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR"]);
});

test("nama dirapikan (huruf, titik, apostrof, spasi) tetapi tidak ditebak; rekening tak dikenal = TIDAK DITEMUKAN", () => {
  const c = [calon(1, "111", "H. MA'RUF  AMIN"), calon(2, "222", "WARGA LIMA", { namaRekening: "ABDUL AZIS" })];
  const h = inti.cocokkan([m("111", "h maruf amin"), m("222", "WARGA LIMA"), m("222", "ABDUL AZIS"), m("222", "ABDUL AZIZ"), m("333", "SIAPA"), m("111", "")], c);
  assert.deepEqual(h.map((x) => x.hasilCocok), ["COCOK", "COCOK", "COCOK", "NAMA BERBEDA", "TIDAK DITEMUKAN", "NAMA BERBEDA"]);
  assert.deepEqual(h.map((x) => x.no), [1, 2, 3, 4, 5, 6]);
});

test("karakter tak terlihat (hasil salin-tempel) dan tanda kutip kiri tidak membuat penerima 'tidak ditemukan'", () => {
  const { daftar } = inti.periksaMasukan([m("\u200b9990000\u200c0000001\u200d", "NUR \u2018AINI\u200b")]);
  const [r] = inti.cocokkan(daftar, [calon(1, "99900000000001", "NUR 'AINI")]);
  assert.equal(r.hasilCocok, "COCOK");
});

test("dua penerima bernama sama pada satu rekening tidak bisa dipastikan -> tidak diisi", () => {
  const [h] = inti.cocokkan([m("111", "ANI")], [calon(1, "111", "ANI"), calon(2, "111", "ANI")]);
  assert.equal(h.hasilCocok, "NAMA BERBEDA");
  assert.equal(h.nik, "");
});

test("masukan: nol di depan dipertahankan; rekening berupa angka, kosong, atau berkas kosong DITOLAK (tidak ada baris dibuang diam-diam)", () => {
  assert.deepEqual(inti.periksaMasukan([m(" 001-23.45 '", "  A   B ")]).daftar, [m("0012345", "A B")]);
  assert.match(inti.periksaMasukan([{ rekening: 99900000000001, nama: "A" }]).pesan, /berupa teks/);
  assert.match(inti.periksaMasukan([m("1", "A"), m("", "BUDI")]).pesan, /ke-2 \(BUDI\).*kosong/);
  assert.match(inti.periksaMasukan([]).pesan, /tidak berisi/);
  assert.match(inti.periksaMasukan("x").pesan, /tidak berisi/);
  assert.match(inti.periksaMasukan(Array.from({ length: 5001 }, () => m("1", "A"))).pesan, /maksimal 5000/);
});

test("kabel: lima aksi terdaftar di server dan ditolak untuk VERIFIKATOR oleh gerbang", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  for (const a of ["cadangkanReturBulanan", "pratinjauReturBulanan", "simpanReturBulanan", "daftarReturBulanan", "ambilReturBulanan", "hapusReturBulanan"]) {
    assert.match(peta, new RegExp("\\b" + a + ","), a);
    assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", a), true, a);
  }
});

// ---------------------------------------------------------------- Postgres sungguhan
const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/returBulanan.ts") : null;
const AKUN = "00000000-0000-0000-0000-000000000001";

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null);
    insert into akun values ('${AKUN}', 'admin');
    create table data_detail (id bigint primary key, tahun int, nama text, nama_rekening text, nomor_rekening text, nik text,
      jenis_kelamin text, alamat text, layanan text, kecamatan text, kelurahan text, no_kontak text);
    insert into data_detail values
      (1, 2027, 'WARGA DUA', 'WARGA DUA', '99900000000001', '1271A', 'PEREMPUAN', 'JL A', 'BILAL JENAZAH', 'MEDAN SELAYANG', 'K1', '081'),
      (2, 2027, 'WARGA TIGA', null, E' 9990-0000.000002\\t\`’ ', '1271B', 'LAKI-LAKI', 'JL B', 'BILAL JENAZAH', 'MEDAN LABUHAN', 'K2', null),
      (3, 2026, 'WARGA SATU', 'WARGA SATU', '999', '1271C', 'PEREMPUAN', 'JL C', 'BILAL JENAZAH', 'MEDAN DENAI', 'K3', '083'),
      (4, 2027, 'WARGA EMPAT', 'WARGA EMPAT', '99900000000044', '9990000000000004', 'LAKI-LAKI', 'JL D', 'BILAL JENAZAH', 'MEDAN AREA', 'K4', '084');
  `);
  await pg.exec(baca("supabase/migrations/20261221230000_retur_bulanan.sql"));
  await pg.exec(baca("supabase/migrations/20261222120000_lapor_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261224120000_proses_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261224150000_lapor_retur_nama_rekening.sql"));   // nama pada rekening (potret saat lapor)
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = {
    utama: { akunId: AKUN, username: "admin", role: "UTAMA" },
    kec: { akunId: AKUN, username: "kec", role: "KECAMATAN" },
    verif: { akunId: AKUN, username: "v", role: "VERIFIKATOR" },
  };
  return pg;
}
const jumlah = async (pg, t) => (await pg.query(`select count(*)::int n from ${t}`)).rows[0].n;
const BERKAS = [m("99900000000001", "WARGA SATU"), m("99900000000001", "WARGA DUA"), m("99900000000002", "WARGA TIGA"), m("999", "WARGA SATU")];

test("hanya Admin Utama: semua aksi ditolak untuk peran lain dan tanpa sesi, tanpa menulis", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS);
  for (const tk of ["kec", "verif", "tidak-ada", ""]) {
    for (const r of [
      await S.pratinjauReturBulanan(tk, "FEBRUARI", BERKAS),
      await S.simpanReturBulanan(tk, "MARET", "f.xlsx", BERKAS),
      await S.daftarReturBulanan(tk),
      await S.ambilReturBulanan(tk, "FEBRUARI"),
      await S.hapusReturBulanan(tk, "FEBRUARI"),
    ]) {
      assert.equal(r.sukses, false, tk);
      assert.equal(r.baris, undefined);
      assert.equal(r.daftar, undefined);
    }
  }
  assert.equal(await jumlah(pg, "retur_bulan"), 1);
});

test("pratinjau: cocok hanya ke data 2027, rekening tersimpan bertanda baca tetap ketemu, dan TIDAK menulis apa pun", opsi, async () => {
  const pg = await siapkan();
  const r = await S.pratinjauReturBulanan("utama", "februari", BERKAS);
  assert.equal(r.sukses, true, r.pesan);
  assert.deepEqual(r.baris.map((x) => x.hasilCocok), ["NAMA BERBEDA", "COCOK", "COCOK", "TIDAK DITEMUKAN"]);
  assert.deepEqual(r.ringkasan, { jumlah: 4, cocok: 2, namaBerbeda: 1, tidakDitemukan: 1, gandaDiBerkas: 2 });
  assert.equal(r.baris[2].nik, "1271B");
  assert.equal(r.sudahAda, null);
  assert.equal(await jumlah(pg, "retur_bulan"), 0);
});

test("simpan -> daftar -> ambil: urutan dan isi sama dengan pratinjau; perubahan Data Detail sesudahnya tidak mengubah data retur", opsi, async () => {
  const pg = await siapkan();
  const s = await S.simpanReturBulanan("utama", "FEBRUARI", "  retur feb.xlsx ", BERKAS);
  assert.equal(s.sukses, true, s.pesan);
  await pg.query("update data_detail set alamat = 'PINDAH' where id = 1");
  const d = await S.daftarReturBulanan("utama");
  assert.equal(d.daftar.length, 1);
  assert.deepEqual([d.daftar[0].bulan, d.daftar[0].jumlah, d.daftar[0].cocok, d.daftar[0].namaBerbeda, d.daftar[0].tidakDitemukan, d.daftar[0].namaBerkas, d.daftar[0].dibuatOleh],
    ["FEBRUARI", 4, 2, 1, 1, "retur feb.xlsx", "admin"]);
  const a = await S.ambilReturBulanan("utama", "FEBRUARI");
  assert.deepEqual(a.baris.map((x) => [x.no, x.namaRekeningBank, x.nomorRekening, x.nik, x.alamat]), [
    [1, "WARGA SATU", "99900000000001", "", ""], [2, "WARGA DUA", "99900000000001", "1271A", "JL A"],
    [3, "WARGA TIGA", "99900000000002", "1271B", "JL B"], [4, "WARGA SATU", "999", "", ""],
  ]);
  assert.equal(a.baris[0].status, "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR");
});

test("bulan yang sama: tanpa timpa diminta konfirmasi dan data lama utuh; dengan timpa diganti seluruhnya; bulan lain tidak tersentuh", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "lama.xlsx", BERKAS);
  await S.simpanReturBulanan("utama", "MARET", "maret.xlsx", BERKAS);
  for (const t of [undefined, false, "true", 1]) {
    const r = await S.simpanReturBulanan("utama", "FEBRUARI", "baru.xlsx", [BERKAS[1]], t);
    assert.equal(r.sukses, false, String(t));
    assert.equal(r.perluKonfirmasi, true);
  }
  assert.equal((await S.ambilReturBulanan("utama", "FEBRUARI")).baris.length, 4);
  const r = await S.simpanReturBulanan("utama", "FEBRUARI", "baru.xlsx", [BERKAS[1]], true);
  assert.equal(r.sukses, true, r.pesan);
  assert.equal((await S.ambilReturBulanan("utama", "FEBRUARI")).baris.length, 1);
  assert.equal((await S.ambilReturBulanan("utama", "MARET")).baris.length, 4);
  assert.equal(await jumlah(pg, "retur_bulan_baris"), 5);
});

test("timpa yang gagal di tengah jalan: transaksi dibatalkan, data lama bulan itu tetap utuh", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "lama.xlsx", BERKAS);
  await pg.exec("create function gagal() returns trigger language plpgsql as $$ begin if new.no = 2 then raise exception 'galat uji'; end if; return new; end $$; create trigger t before insert on retur_bulan_baris for each row execute function gagal()");
  const asli = console.error;
  console.error = () => {};
  try {
    const r = await S.simpanReturBulanan("utama", "FEBRUARI", "baru.xlsx", BERKAS, true);
    assert.equal(r.sukses, false);
    assert.doesNotMatch(r.pesan, /galat uji/, "pesan database tidak dibocorkan ke layar");
  } finally {
    console.error = asli;
  }
  assert.equal((await S.daftarReturBulanan("utama")).daftar[0].namaBerkas, "lama.xlsx");
  assert.equal(await jumlah(pg, "retur_bulan_baris"), 4);
});

test("cadangan Drive: nama berkas per bulan ditentukan server; hanya untuk bulan yang tersimpan, berkas .xlsx, dan Admin Utama; gagal di Drive dilaporkan", opsi, async () => {
  const pg = await siapkan();
  const kiriman = [];
  globalThis.__ujiGas = async (k) => { kiriman.push(k); return { sukses: true }; };
  const isi = "UEsDBBQAAAAIAA==";
  assert.match((await S.cadangkanReturBulanan("utama", "FEBRUARI", isi)).pesan, /belum ada/);
  await S.simpanReturBulanan("utama", "FEBRUARI", "a.xlsx", BERKAS, false);
  assert.equal((await S.cadangkanReturBulanan("utama", "februari", isi)).sukses, true);
  assert.deepEqual(kiriman, [{ namaBerkas: "Data_Retur_FEBRUARI_2027.xlsx", dataBase64: isi }]);
  for (const t of ["kec", "verif", "tidak-ada"]) assert.equal((await S.cadangkanReturBulanan(t, "FEBRUARI", isi)).sukses, false, t);
  for (const buruk of ["", "aGFsbw==", 5, "UEsDB<script>", "UEsDB" + "A".repeat(4 * 1024 * 1024)]) assert.match((await S.cadangkanReturBulanan("utama", "FEBRUARI", buruk)).pesan, /tidak valid/);
  assert.equal((await S.cadangkanReturBulanan("utama", "BULAN13", isi)).sukses, false);
  assert.equal(kiriman.length, 1);
  globalThis.__ujiGas = async () => ({ sukses: false, pesan: "Aksi tidak dikenali" });
  assert.deepEqual(await S.cadangkanReturBulanan("utama", "FEBRUARI", isi), { sukses: false, pesan: "Aksi tidak dikenali" });
  assert.equal(await jumlah(pg, "retur_bulan"), 1);
  globalThis.__ujiGas = undefined;
});

test("hapus: satu bulan beserta barisnya; bulan tak dikenal atau belum ada ditolak", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS);
  assert.equal((await S.hapusReturBulanan("utama", "PEBRUARI")).sukses, false);
  assert.equal((await S.hapusReturBulanan("utama", "MARET")).sukses, false);
  const asli = console.log;
  console.log = () => {};
  try { assert.equal((await S.hapusReturBulanan("utama", "FEBRUARI")).sukses, true); } finally { console.log = asli; }
  assert.equal(await jumlah(pg, "retur_bulan_baris"), 0);
});

// ---------------------------------------------------------------- Lapor Retur (Tahap 4): STATUS dihitung saat dibaca
const NIK4 = "9990000000000004";
const BERKAS4 = [...BERKAS, m("99900000000044", "WARGA EMPAT")];
const laporUji = (pg, bulan, status, nik = NIK4) => pg.query(
  `insert into lapor_retur (bulan, nik, nama_penerima, nama_rekening, layanan, kecamatan, jenis_perbaikan, nama_pada_rekening, nama_pelapor, folder_drive_id, kode_berkas, berkas_ktp_url, berkas_buku_url, status)
   values ($1, $2, 'WARGA EMPAT', 'WARGA EMPAT', 'BILAL JENAZAH', 'MEDAN AREA', 'REKENING SALAH', 'WARGA EMPAT', 'PETUGAS UJI', 'F', 'ABCD1234EF', 'k', 'b', $3) returning id`, [bulan, nik, status]);
/** Mengatur status laporan langsung lewat SQL, memenuhi batasan migrasi proses_retur (gelombang untuk DIPROSES/SUDAH DIBAYARKAN, alasan untuk KENDALA). */
async function aturStatus(pg, id, status, kendala = "REKENING DALAM STATUS DORMAN") {
  await pg.query("insert into retur_perbaikan (tahun, bulan, ke) values (2027, 'FEBRUARI', 1) on conflict do nothing");
  const gid = (await pg.query("select id from retur_perbaikan where bulan = 'FEBRUARI' and ke = 1")).rows[0].id;
  if (status === "DIPROSES" || status === "SUDAH DIBAYARKAN") {
    await pg.query("update lapor_retur set status = $1, perbaikan_id = $2, perbaikan_ke = 1, kendala = '' where id = $3", [status, gid, id]);
  } else if (status === "KENDALA") {
    await pg.query("update lapor_retur set status = $1, kendala = $2 where id = $3", [status, kendala, id]);
  } else {
    await pg.query("update lapor_retur set status = $1, perbaikan_id = null, perbaikan_ke = null, kendala = '' where id = $2", [status, id]);
  }
}
const statusNik4 = async (bulan = "FEBRUARI") => (await S.ambilReturBulanan("utama", bulan)).baris.find((x) => x.nik === NIK4).status;

test("STATUS dihitung saat dibaca dari laporan aktif; DIBATALKAN kembali BELUM; baris lain dan bulan lain tidak terpengaruh; kolom tersimpan tidak berubah", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS4);
  await S.simpanReturBulanan("utama", "MARET", "m.xlsx", BERKAS4);
  assert.equal(await statusNik4(), "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR");
  const id = (await laporUji(pg, "FEBRUARI", "DIUSULKAN")).rows[0].id;
  for (const [st, teks] of [["DIUSULKAN", "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR"], ["DIPROSES", "PERBAIKAN RETUR SEDANG DIPROSES"], ["KENDALA", "PERBAIKAN RETUR TERKENDALA: REKENING DALAM STATUS DORMAN"], ["SUDAH DIBAYARKAN", "PERBAIKAN RETUR SUDAH DIBAYARKAN"], ["DIBATALKAN", "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR"]]) {
    await aturStatus(pg, id, st);
    assert.equal(await statusNik4(), teks, st);
  }
  await aturStatus(pg, id, "DIUSULKAN");
  const a = await S.ambilReturBulanan("utama", "FEBRUARI");
  assert.deepEqual(a.baris.filter((x) => x.nik !== NIK4).map((x) => x.status), Array(4).fill("BELUM DIUSULKAN UNTUK PERBAIKAN RETUR"));
  assert.equal(await statusNik4("MARET"), "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR", "laporan FEBRUARI tidak berlaku untuk MARET");
  const tersimpan = (await pg.query("select distinct status from retur_bulan_baris")).rows.map((r) => r.status);
  assert.deepEqual(tersimpan, ["BELUM DIUSULKAN UNTUK PERBAIKAN RETUR"], "status tidak ditulis ke tabel retur (dihitung saat dibaca)");
});

test("pratinjau ikut menampilkan status laporan yang sudah ada; daftar dan konfirmasi Timpa menyebut jumlah laporan aktif (yang dibatalkan tidak dihitung)", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS4);
  await laporUji(pg, "FEBRUARI", "DIUSULKAN");
  await laporUji(pg, "FEBRUARI", "DIBATALKAN");
  await laporUji(pg, "MARET", "DIUSULKAN");
  const p = await S.pratinjauReturBulanan("utama", "FEBRUARI", BERKAS4);
  assert.equal(p.baris.find((x) => x.nik === NIK4).status, "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR");
  assert.equal(p.sudahAda.laporan, 1);
  assert.equal(p.sudahAda.terproses, 0);
  assert.equal((await S.simpanReturBulanan("utama", "FEBRUARI", "g.xlsx", BERKAS4)).sudahAda.laporan, 1);
  assert.deepEqual((await S.daftarReturBulanan("utama")).daftar.map((d) => [d.bulan, d.laporan]), [["FEBRUARI", 1]]);
  assert.deepEqual((await S.daftarReturBulanan("utama")).daftar.map((d) => d.terproses), [0]);
  assert.equal((await S.pratinjauReturBulanan("utama", "MARET", BERKAS4)).sudahAda, null);
});

test("alasan kendala ikut tampil di STATUS; hanya status KENDALA yang memakai alasan", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS4);
  const id = (await laporUji(pg, "FEBRUARI", "DIUSULKAN")).rows[0].id;
  await aturStatus(pg, id, "KENDALA", "BERKAS TIDAK SESUAI");
  assert.equal(await statusNik4(), "PERBAIKAN RETUR TERKENDALA: BERKAS TIDAK SESUAI");
  assert.equal((await S.pratinjauReturBulanan("utama", "FEBRUARI", BERKAS4)).baris.find((x) => x.nik === NIK4).status, "PERBAIKAN RETUR TERKENDALA: BERKAS TIDAK SESUAI");
  // alasan terisi tetapi status sudah bukan KENDALA (mis. diperbarui pelapor lalu DIUSULKAN): teks status biasa, tanpa alasan
  await pg.query("update lapor_retur set status = 'DIUSULKAN' where id = $1", [id]);
  assert.equal(await statusNik4(), "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR");
});

test("K14: Import ulang (timpa) dan Hapus DITOLAK bila bulan itu punya laporan DIPROSES/KENDALA/SUDAH DIBAYARKAN (atau pernah masuk gelombang); DIUSULKAN dan DIBATALKAN tidak menghalangi; bulan lain tidak terpengaruh", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS4);
  await S.simpanReturBulanan("utama", "MARET", "m.xlsx", BERKAS4);
  const id = (await laporUji(pg, "FEBRUARI", "DIUSULKAN")).rows[0].id;
  const jumlahBaris = async (b) => Number((await pg.query("select count(*)::int n from retur_bulan_baris r join retur_bulan h on h.id = r.retur_bulan_id where h.bulan = $1", [b])).rows[0].n);
  const asli = console.log;
  console.log = () => {};
  try {
    for (const st of ["DIPROSES", "KENDALA", "SUDAH DIBAYARKAN"]) {
      await aturStatus(pg, id, st);
      const sebelum = await jumlahBaris("FEBRUARI");
      const t = await S.simpanReturBulanan("utama", "FEBRUARI", "g.xlsx", BERKAS4, true);
      assert.equal(t.sukses, false, st);
      assert.match(t.pesan, /tidak dapat diganti: sudah ada 1 laporan yang diproses, terkendala, atau dibayarkan/, st);
      const h = await S.hapusReturBulanan("utama", "FEBRUARI");
      assert.equal(h.sukses, false, st);
      assert.match(h.pesan, /tidak dapat dihapus: sudah ada 1 laporan/, st);
      assert.equal(await jumlahBaris("FEBRUARI"), sebelum, st + ": data tetap utuh");
      assert.equal((await S.pratinjauReturBulanan("utama", "FEBRUARI", BERKAS4)).sudahAda.terproses, 1, st);
      assert.deepEqual((await S.daftarReturBulanan("utama")).daftar.map((d) => [d.bulan, d.terproses]), [["FEBRUARI", 1], ["MARET", 0]], st);
      assert.equal((await S.ambilReturBulanan("utama", "FEBRUARI")).sukses, true);
    }
    // bulan lain bebas; simpan tanpa timpa tetap dijawab "sudah ada" (bukan K14)
    assert.equal((await S.simpanReturBulanan("utama", "MARET", "m2.xlsx", BERKAS4, true)).sukses, true);
    assert.equal((await S.simpanReturBulanan("utama", "FEBRUARI", "g.xlsx", BERKAS4)).perluKonfirmasi, true);
    // laporan kembali DIUSULKAN tetapi pernah masuk gelombang (daftar beku bendahara): tetap ditolak
    await aturStatus(pg, id, "DIPROSES");
    await pg.query("insert into retur_perbaikan_baris (perbaikan_id, laporan_id, no, nik, nama_pada_rekening, layanan, nomor_rekening, jumlah, kecamatan) select perbaikan_id, id, 1, nik, 'WARGA EMPAT', 'BILAL JENAZAH', '99900000000044', 400000, 'MEDAN AREA' from lapor_retur where id = $1", [id]);
    await pg.query("update lapor_retur set status = 'DIUSULKAN' where id = $1", [id]);
    assert.equal((await S.hapusReturBulanan("utama", "FEBRUARI")).sukses, false);
    // DIBATALKAN (tanpa gelombang) dan DIUSULKAN murni tidak menghalangi
    await pg.query("delete from retur_perbaikan_baris");
    await pg.query("update lapor_retur set perbaikan_id = null, perbaikan_ke = null where id = $1", [id]);
    assert.equal((await S.simpanReturBulanan("utama", "FEBRUARI", "g.xlsx", BERKAS4, true)).sukses, true);
    await pg.query("update lapor_retur set status = 'DIBATALKAN' where id = $1", [id]);
    assert.equal((await S.hapusReturBulanan("utama", "FEBRUARI")).sukses, true);
  } finally { console.log = asli; }
});

test("Import ulang (timpa) dan Hapus TIDAK menghapus laporan; setelah import ulang status kembali terhitung dari laporan", opsi, async () => {
  const pg = await siapkan();
  await S.simpanReturBulanan("utama", "FEBRUARI", "f.xlsx", BERKAS4);
  await laporUji(pg, "FEBRUARI", "DIUSULKAN");
  assert.equal((await S.simpanReturBulanan("utama", "FEBRUARI", "g.xlsx", BERKAS4, true)).sukses, true);
  assert.equal(await jumlah(pg, "lapor_retur"), 1);
  assert.equal(await statusNik4(), "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR");
  const asli = console.log;
  console.log = () => {};
  try { assert.equal((await S.hapusReturBulanan("utama", "FEBRUARI")).sukses, true); } finally { console.log = asli; }
  assert.equal(await jumlah(pg, "retur_bulan_baris"), 0);
  assert.equal(await jumlah(pg, "lapor_retur"), 1);
});
