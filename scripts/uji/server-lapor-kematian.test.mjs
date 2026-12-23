// Lapor Kematian & Tidak Aktif, Tahap 1: aksi server (domains/laporKematian.ts) di atas Postgres SUNGGUHAN (PGlite) dengan migrasi ASLI.
// Rencana: plans/plan-lapor-kematian.md. Uji database dilewati bila PGlite tidak tersedia (set PGLITE_DIR). Layanan Drive (GAS) ditiru lewat
// globalThis.__ujiGasLapor. Semua data REKAAN (WARGA SATU..., NIK berpola 9990...); jangan pernah memasukkan data penerima asli ke berkas uji.
// Jalankan: node --test scripts/uji/server-lapor-kematian.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";
import { muatServer } from "./_harness-server.mjs";

const baca = (p) => fs.readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const AKSI = ["getKonteksLaporKematian", "periksaNikLaporKematian", "simpanLaporKematian", "daftarLaporKematian", "aktifkanKembaliPenerima"];
const AKSI_LAMA = ["statusPilihan", "statusCariPenerima", "statusSimpanLaporan", "statusAktivasiKembali", "statusRekap", "statusUnduhExcelRekap"];

test("kabel: lima aksi baru terdaftar dan ditolak untuk VERIFIKATOR; enam aksi lama status* (celah T-2) DICABUT dari router", async () => {
  const gerbang = await muatServer("supabase/functions/api/_shared/gerbangPeran.ts");
  const idx = baca("supabase/functions/api/index.ts");
  const peta = idx.slice(idx.indexOf("const ALLOWED"), idx.indexOf("const CORS_HEADERS"));
  for (const a of AKSI) {
    assert.match(peta, new RegExp("\\b" + a + ","), a);
    assert.equal(gerbang.ditolakUntukVerifikator("VERIFIKATOR", a), true, a);
  }
  for (const a of AKSI_LAMA) assert.doesNotMatch(idx, new RegExp("\\b" + a + "\\b"), a);
  assert.equal(fs.existsSync(new URL("../../supabase/functions/api/domains/statusPenerima.ts", import.meta.url)), false);
  // Jembatan API: hanya aksi BACA yang boleh diulang otomatis; simpan/aktifkan menyegarkan cache data_detail.
  const jembatan = baca("public/js/api-bridge.js");
  const baca2 = jembatan.slice(jembatan.indexOf("const AKSI_BACA_AMAN_DIRETRY"), jembatan.indexOf("]);", jembatan.indexOf("const AKSI_BACA_AMAN_DIRETRY")));
  for (const a of ["getKonteksLaporKematian", "periksaNikLaporKematian", "daftarLaporKematian"]) assert.match(baca2, new RegExp("'" + a + "'"), a);
  for (const a of ["simpanLaporKematian", "aktifkanKembaliPenerima"]) {
    assert.doesNotMatch(baca2, new RegExp("'" + a + "'"), a);
    assert.match(jembatan, new RegExp(a + ": \\['data_detail'\\]"), a);
  }
  for (const a of AKSI_LAMA) assert.doesNotMatch(jembatan, new RegExp("\\b" + a + "\\b"), a);
});

test("kunci baris: simpan & aktifkan kembali mengunci baris data_detail (for update) sebelum memeriksa ulang (PGlite satu koneksi tidak bisa membuktikan balapan)", () => {
  const src = baca("supabase/functions/api/domains/laporKematian.ts");
  assert.match(src, /from data_detail where tahun = \$\{TAHUN_AKTIF\} and id = \$\{Number\(p\.id\)\} for update/);
  assert.match(src, /from data_detail where tahun = \$\{TAHUN_AKTIF\} and penerima_id = \$\{pid\} for update/);
});

const PGlite = await muatPglite();
const opsi = PGlite ? {} : { skip: "PGlite tidak tersedia" };
const S = PGlite ? await muatServerPg("supabase/functions/api/domains/laporKematian.ts") : null;

const U = "00000000-0000-0000-0000-0000000000a1";   // Admin Utama
const K1 = "00000000-0000-0000-0000-0000000000a2";  // Kecamatan MEDAN AREA
const K2 = "00000000-0000-0000-0000-0000000000a3";  // Kecamatan MEDAN DENAI
const KM = "00000000-0000-0000-0000-0000000000a4";  // Kemenag (GURU MAGHRIB MENGAJI)
const MU = "00000000-0000-0000-0000-0000000000a5";  // MUI
const [A, B, C, D, E] = ["01", "02", "03", "04", "05"].map((x) => "99900000000000" + x);
const TGL = "2026-12-01";
const DOK = () => ({ mimeType: "application/pdf", dataBase64: "JVBERi0xLjQK" });
const ISIAN = (lain = {}) => ({ nik: A, status: "MENINGGAL DUNIA", tanggal: TGL, keterangan: "", namaPelapor: "petugas uji", jabatanPelapor: "operator", ...lain });
const hariIni = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const geserHari = (s, n) => new Date(Date.parse(s + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

/** Potongan SQL asli dari migrasi lama (tabel riwayat + daftar status dibuat oleh migrasi retur_terintegrasi yang sudah ada di produksi). */
function sqlTabelLama() {
  const m = baca("supabase/migrations/20261011100000_retur_terintegrasi.sql");
  const r0 = m.indexOf("create table if not exists ref_status_laporan");
  const ref = m.slice(r0, m.indexOf("on conflict (kode) do nothing;", r0) + "on conflict (kode) do nothing;".length);
  const awal = m.indexOf("create table if not exists status_penerima_laporan");
  const akhirIdx = m.indexOf("create index if not exists ix_status_laporan_nik");
  const st = m.slice(awal, m.indexOf(";", akhirIdx) + 1);
  assert.ok(ref.length > 50 && st.length > 200, "potongan migrasi lama ditemukan");
  return ref + "\n" + st;
}

async function siapkan() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create table public.akun (id uuid primary key, username text not null, nama_lengkap text, jabatan text, nomor_hp text);
    insert into akun values ('${U}','utama','ADMIN UJI','KEPALA','0811'), ('${K1}','kec1','PETUGAS SATU','OPERATOR','0812'),
      ('${K2}','kec2','PETUGAS DUA','OPERATOR','0813'), ('${KM}','kem','PETUGAS KEMENAG','STAF','0814'), ('${MU}','mui','PETUGAS MUI','STAF','0815');
    create table data_detail (id bigint, tahun int, penerima_id bigint, nama text, nik text, layanan text, kecamatan text, kelurahan text,
      tempat_tugas text, status text not null default 'AKTIF', tgl_status timestamptz not null default '2026-10-01T00:00:00Z',
      diperbarui_at timestamptz not null default '2026-10-01T00:00:00Z', primary key (id, tahun));
    insert into data_detail (id, tahun, penerima_id, nama, nik, layanan, kecamatan, kelurahan, tempat_tugas) values
      (1, 2027, 101, 'WARGA SATU',  '${A}', 'BILAL JENAZAH',        'MEDAN AREA',  'KEL SATU', 'MASJID A'),
      (2, 2027, 102, 'WARGA DUA',   '${B}', 'IMAM MASJID',          'MEDAN AREA',  'KEL SATU', 'MASJID B'),
      (3, 2027, 103, 'WARGA TIGA',  '${C}', 'BILAL JENAZAH',        'MEDAN DENAI', 'KEL DUA',  'MASJID C'),
      (4, 2027, 104, 'WARGA EMPAT', '${D}', 'USTADZ',               'MEDAN AREA',  'KEL SATU', 'MASJID D'),
      (5, 2027, 105, 'WARGA LIMA',  '${E}', 'GURU MAGHRIB MENGAJI', 'MEDAN AREA',  'KEL SATU', 'MASJID E'),
      (8, 2026, 801, 'WARGA SATU',  '${A}', 'BILAL JENAZAH',        'MEDAN DENAI', 'KEL DUA',  'LAMA');
    create table pembayaran_batch (id bigserial primary key, tahun int not null, bulan text not null, jenis text not null);
    create table pembayaran_baris (id bigserial primary key, batch_id bigint not null references pembayaran_batch(id) on delete cascade, nik text not null);
  `);
  await pg.exec(sqlTabelLama());
  await pg.exec(baca("supabase/migrations/20261222120000_lapor_retur.sql"));
  await pg.exec(baca("supabase/migrations/20261223120000_lapor_kematian.sql"));
  globalThis.__ujiPg = pg;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = {
    utama: { akunId: U, username: "utama", role: "UTAMA", kecamatan: "", userId: "ADMIN UTAMA" },
    kec1: { akunId: K1, username: "kec1", role: "KECAMATAN", kecamatan: "MEDAN AREA", userId: "KEC MEDAN AREA" },
    kec2: { akunId: K2, username: "kec2", role: "KECAMATAN", kecamatan: "MEDAN DENAI", userId: "KEC MEDAN DENAI" },
    kem: { akunId: KM, username: "kem", role: "GURU MAGHRIB MENGAJI", kecamatan: "", userId: "GMM" },
    mui: { akunId: MU, username: "mui", role: "MUI", kecamatan: "", userId: "MUI" },
    verif: { akunId: U, username: "v", role: "VERIFIKATOR", kecamatan: "", userId: "V" },
    asing: { akunId: U, username: "x", role: "PERAN ASING", kecamatan: "", userId: "X" },
  };
  const gas = { panggilan: [], gagalSimpan: null, gerbang: null, buang: null, lempar: null };
  globalThis.__ujiGasLapor = async (aksi, k) => {
    gas.panggilan.push({ aksi, k: JSON.parse(JSON.stringify(k)) });
    if (aksi === "simpanBerkasLaporKematian") {
      if (gas.gerbang) await gas.gerbang();
      if (gas.lempar) throw new Error(gas.lempar);
      if (gas.gagalSimpan) return gas.gagalSimpan;
      const n = gas.panggilan.filter((p) => p.aksi === aksi).length;
      return { sukses: true, folderId: "FOLDER-" + k.nik, link: { DOKUMEN: "https://drive.google.com/file/d/DOKUJI" + n + "/view" } };
    }
    if (aksi === "buangBerkasLaporKematian") return gas.buang ? gas.buang() : { sukses: true, jumlah: 1 };
    return { sukses: false, pesan: "aksi tak terduga: " + aksi };
  };
  return { pg, gas };
}
const jumlah = async (pg, t) => (await pg.query(`select count(*)::int n from ${t}`)).rows[0].n;
const detail = async (pg, id = 1) => (await pg.query(`select status, tgl_status, diperbarui_at from data_detail where id = ${id} and tahun = 2027`)).rows[0];
const lapor = (tk, isian = ISIAN(), dok = DOK()) => S.simpanLaporKematian(tk, isian, dok);
const simpanGas = (gas) => gas.panggilan.filter((p) => p.aksi === "simpanBerkasLaporKematian");

// ---------------------------------------------------------------- peran & konteks
test("peran: MUI, Verifikator, peran asing, dan tanpa sesi ditolak di SEMUA aksi tanpa menulis dan tanpa memanggil Drive", opsi, async () => {
  const { pg, gas } = await siapkan();
  for (const tk of ["mui", "verif", "asing", "tidak-ada", ""]) {
    for (const r of [
      await S.getKonteksLaporKematian(tk), await S.periksaNikLaporKematian(tk, A), await lapor(tk),
      await S.daftarLaporKematian(tk, ""), await S.aktifkanKembaliPenerima(tk, 1, "alasan yang cukup panjang"),
    ]) {
      assert.equal(r.sukses, false, tk);
      assert.equal(r.penerima, undefined);
      assert.equal(r.daftar, undefined);
      assert.equal(r.status, undefined);
    }
  }
  assert.equal(gas.panggilan.length, 0);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 0);
  assert.equal((await detail(pg)).status, "AKTIF");
  assert.match((await S.getKonteksLaporKematian("mui")).pesan, /Admin Utama.*Kecamatan.*Kemenag/);
});

test("konteks: 8 status untuk Admin Utama (2 khusus bertanda), 6 untuk Kecamatan/Kemenag; LAINNYA wajib keterangan; profil; hari ini (WIB)", opsi, async () => {
  await siapkan();
  const u = await S.getKonteksLaporKematian("utama");
  assert.equal(u.sukses, true);
  assert.equal(u.utama, true);
  assert.deepEqual(u.status.map((s) => s.kode), ["MENINGGAL DUNIA", "MENGUNDURKAN DIRI", "SUDAH TIDAK AKTIF", "PERGANTIAN PENGURUS", "ASN/P3K", "LAINNYA",
    "HASIL MONEV TAHUN 2027", "TIDAK MENYERAHKAN LAPORAN KEGIATAN SEMESTER"]);
  assert.deepEqual(u.status.filter((s) => s.khususUtama).length, 2);
  assert.deepEqual(u.status.filter((s) => s.wajibKeterangan).map((s) => s.kode), ["LAINNYA"]);
  assert.equal(u.hariIni, hariIni());
  for (const tk of ["kec1", "kem"]) {
    const k = await S.getKonteksLaporKematian(tk);
    assert.equal(k.utama, false);
    assert.equal(k.status.length, 6, tk);
    assert.equal(k.status.some((s) => s.khususUtama), false, tk);
  }
  assert.deepEqual((await S.getKonteksLaporKematian("kec1")).profil, { nama: "PETUGAS SATU", jabatan: "OPERATOR" });
});

// ---------------------------------------------------------------- periksa NIK
test("periksa NIK: dalam akses -> data penerima; di luar akses / tidak ada -> pesan yang SAMA tanpa nama; Kecamatan tidak melihat layanan Kemenag", opsi, async () => {
  await siapkan();
  const ok = await S.periksaNikLaporKematian("kec1", A);
  assert.deepEqual(ok, { sukses: true, boleh: true, penerima: { nik: A, nama: "WARGA SATU", layanan: "BILAL JENAZAH", kecamatan: "MEDAN AREA", kelurahan: "KEL SATU", tempatTugas: "MASJID A", status: "AKTIF" } });
  assert.equal((await S.periksaNikLaporKematian("kec1", D)).boleh, true, "Ustadz (input MUI) dilaporkan Kecamatan wilayah tugas");
  const luar = await S.periksaNikLaporKematian("kec2", A);
  const tiada = await S.periksaNikLaporKematian("kec2", "9990000000009999");
  assert.equal(luar.boleh, false);
  assert.equal(luar.nama, undefined);
  assert.equal(luar.pesan.replace(A, "X"), tiada.pesan.replace("9990000000009999", "X"), "di luar akses dijawab sama dengan tidak terdaftar");
  assert.match(luar.pesan, /tidak terdaftar sebagai penerima tahun 2027 atau berada di luar akses Anda/);
  assert.equal((await S.periksaNikLaporKematian("kec1", E)).boleh, false, "Kecamatan: layanan Kemenag di luar akses");
  assert.equal((await S.periksaNikLaporKematian("kem", E)).boleh, true);
  assert.equal((await S.periksaNikLaporKematian("kem", A)).boleh, false);
  assert.equal((await S.periksaNikLaporKematian("utama", C)).boleh, true);
  for (const v of ["123", "99900000000000011", Number(A), null, {}, [A]]) assert.equal((await S.periksaNikLaporKematian("kec1", v)).sukses, false, String(v));
});

// ---------------------------------------------------------------- simpan
test("simpan: riwayat tercatat, data_detail.status = status laporan dan tgl_status = tanggal kejadian 00.00 WIB, dalam satu aksi; dokumen ke Drive dengan kode yang sama", opsi, async () => {
  const { pg, gas } = await siapkan();
  const r = await lapor("kec1", ISIAN({ keterangan: "  meninggal   di rumah ", namaPelapor: "  petugas  uji ", nik: "9990-0000 0000 0001" }));
  assert.equal(r.sukses, true, r.pesan);
  assert.equal(r.pesan, "Status WARGA SATU diubah menjadi MENINGGAL DUNIA (tanggal 01-12-2026).");
  const d = await detail(pg);
  assert.equal(d.status, "MENINGGAL DUNIA");
  assert.equal(new Date(d.tgl_status).toISOString(), "2026-11-30T17:00:00.000Z", "01-12-2026 pukul 00.00 WIB");
  assert.ok(new Date(d.diperbarui_at) > new Date("2026-10-02"));
  const l = (await pg.query("select * from status_penerima_laporan")).rows;
  assert.equal(l.length, 1);
  const x = l[0];
  assert.deepEqual(
    [x.tahun, Number(x.data_detail_id), Number(x.penerima_id), x.nik, x.nama, x.layanan, x.kecamatan, x.kelurahan, x.tempat_tugas, x.jenis, x.status_laporan, x.status_sebelum],
    [2027, 1, 101, A, "WARGA SATU", "BILAL JENAZAH", "MEDAN AREA", "KEL SATU", "MASJID A", "NONAKTIF", "MENINGGAL DUNIA", "AKTIF"]);
  assert.equal(new Date(x.tanggal).toISOString().slice(0, 10), TGL);
  assert.deepEqual([x.detail, x.nama_pelapor, x.jabatan, x.dibuat_oleh_akun_id, x.pelapor_username, x.pelapor_role], ["meninggal di rumah", "PETUGAS UJI", "OPERATOR", K1, "kec1", "KECAMATAN"]);
  const g = simpanGas(gas);
  assert.equal(g.length, 1);
  assert.deepEqual({ kec: g[0].k.kecamatan, nama: g[0].k.nama, nik: g[0].k.nik, mime: g[0].k.berkas.DOKUMEN.mimeType }, { kec: "MEDAN AREA", nama: "WARGA SATU", nik: A, mime: "application/pdf" });
  assert.deepEqual(Object.keys(g[0].k.berkas), ["DOKUMEN"]);
  assert.equal(x.kode_berkas, g[0].k.kode);
  assert.match(x.kode_berkas, /^[A-Z0-9]{12}$/);
  assert.equal(x.folder_drive_id, "FOLDER-" + A);
  assert.equal(x.url_dokumen, "https://drive.google.com/file/d/DOKUJI1/view");
  // Baris tahun 2026 dengan NIK yang sama tidak tersentuh; penerima lain tidak tersentuh.
  assert.equal((await pg.query("select status from data_detail where tahun = 2026")).rows[0].status, "AKTIF");
  assert.equal((await detail(pg, 2)).status, "AKTIF");
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporKematian").length, 0);
});

test("K7: penerima yang sudah tidak aktif ditolak (periksa menyebut tanggal + pelapor); simpan ulang ditolak TANPA mengunggah", opsi, async () => {
  const { pg, gas } = await siapkan();
  assert.equal((await lapor("kec1")).sukses, true);
  const p = await S.periksaNikLaporKematian("kec2", A);
  assert.equal(p.boleh, false, "di luar akses tetap tidak membocorkan");
  assert.equal(p.nama, undefined);
  const q = await S.periksaNikLaporKematian("kec1", A);
  assert.deepEqual([q.boleh, q.kode], [false, "TIDAK_AKTIF"]);
  assert.equal(q.pesan, `NIK ${A} Atas Nama WARGA SATU sudah berstatus MENINGGAL DUNIA sejak 01-12-2026 (dilaporkan oleh PETUGAS UJI). Hubungi Admin Utama bila keliru.`);
  const r = await lapor("kec1", ISIAN({ status: "SUDAH TIDAK AKTIF" }));
  assert.equal(r.sukses, false);
  assert.match(r.pesan, /sudah berstatus MENINGGAL DUNIA/);
  assert.equal(simpanGas(gas).length, 1);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 1);
  // Status non-aktif yang bukan dari laporan (mis. diubah di luar fitur ini): tetap ditolak, tanpa rincian laporan.
  await pg.exec("update data_detail set status = 'TIDAK AKTIF' where id = 2 and tahun = 2027");
  assert.equal((await S.periksaNikLaporKematian("kec1", B)).pesan, `NIK ${B} Atas Nama WARGA DUA sudah berstatus TIDAK AKTIF. Hubungi Admin Utama bila keliru.`);
});

test("validasi isian: status tak dikenal / AKTIF / khusus oleh non-Utama, tanggal (masa depan WIB, < 2000, tidak ada), LAINNYA tanpa keterangan, pelapor kosong -> ditolak TANPA Drive dan tanpa menulis", opsi, async () => {
  const { pg, gas } = await siapkan();
  const kasus = [
    [ISIAN({ status: "" }), /Status laporan wajib dipilih/],
    [ISIAN({ status: "PINDAH KE LUAR NEGERI" }), /tidak dikenal/],
    [ISIAN({ status: "AKTIF" }), /tidak dikenal/],
    [ISIAN({ status: "HASIL MONEV TAHUN 2027" }), /hanya dapat dipilih oleh Admin Utama/],
    [ISIAN({ tanggal: geserHari(hariIni(), 1) }), /Tanggal kejadian tidak valid/],
    [ISIAN({ tanggal: "1999-12-31" }), /Tanggal kejadian tidak valid/],
    [ISIAN({ tanggal: "2026-02-30" }), /Tanggal kejadian tidak valid/],
    [ISIAN({ tanggal: "01-12-2026" }), /Tanggal kejadian tidak valid/],
    [ISIAN({ status: "LAINNYA", keterangan: "  ab " }), /Keterangan wajib diisi untuk status LAINNYA/],
    [ISIAN({ namaPelapor: " " }), /Nama pelapor wajib diisi/],
    [ISIAN({ jabatanPelapor: "" }), /Jabatan pelapor wajib diisi/],
    [ISIAN({ nik: "12345" }), /16 digit/],
    [ISIAN({ nik: Number(A) }), /16 digit/],
  ];
  for (const [isian, pola] of kasus) {
    const r = await lapor("kec1", isian);
    assert.equal(r.sukses, false, JSON.stringify(isian));
    assert.match(r.pesan, pola, JSON.stringify(isian));
  }
  assert.equal(gas.panggilan.length, 0);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 0);
  assert.equal((await detail(pg)).status, "AKTIF");
  // Batas yang sah: hari ini (WIB); LAINNYA dengan keterangan; status khusus oleh Admin Utama.
  assert.equal((await lapor("kec1", ISIAN({ tanggal: hariIni() }))).sukses, true);
  assert.equal((await lapor("kec1", ISIAN({ nik: B, status: "LAINNYA", keterangan: "pindah tugas ke luar kota" }))).sukses, true);
  assert.equal((await lapor("utama", ISIAN({ nik: C, status: "hasil monev tahun 2027" }))).sukses, true);
  assert.equal((await detail(pg, 3)).status, "HASIL MONEV TAHUN 2027");
});

test("validasi dokumen: kosong, tipe salah, > 2 MB, base64 rusak -> ditolak TANPA Drive", opsi, async () => {
  const { pg, gas } = await siapkan();
  const besar = "A".repeat(Math.ceil((2 * 1024 * 1024) / 3) * 4 + 12);
  const kasus = [
    [null, /wajib diunggah/], [{}, /wajib diunggah/], [{ mimeType: "application/pdf", dataBase64: "" }, /wajib diunggah/],
    [{ mimeType: "text/plain", dataBase64: "SGFsbw==" }, /tipe berkas tidak valid\. Gunakan JPG, PNG, atau PDF\./],
    [{ mimeType: "image/heic", dataBase64: "SGFsbw==" }, /tipe berkas tidak valid/],   // K5: HEIC/WEBP tidak (beda dgn Lapor Retur)
    [{ mimeType: "image/webp", dataBase64: "SGFsbw==" }, /tipe berkas tidak valid/],
    [{ mimeType: "application/pdf", dataBase64: besar }, /melebihi 2 MB/],
    [{ mimeType: "application/pdf", dataBase64: "bukan base64!" }, /isi berkas tidak valid/],
  ];
  for (const [dok, pola] of kasus) {
    const r = await lapor("kec1", ISIAN(), dok);
    assert.equal(r.sukses, false);
    assert.match(r.pesan, pola);
  }
  assert.equal(gas.panggilan.length, 0);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 0);
  // Tipe yang sah (huruf besar/kecil tidak berpengaruh).
  for (const [i, mime] of [["01", "image/jpeg"], ["02", "IMAGE/PNG"]]) {
    assert.equal((await lapor("utama", ISIAN({ nik: "99900000000000" + i }), { mimeType: mime, dataBase64: "SGFsbw==" })).sukses, true, mime);
  }
});

test("galat SESUDAH transaksi tersimpan: dokumen TIDAK dibuang (laporan sudah memakainya), laporan dan status tetap", opsi, async () => {
  const { pg, gas } = await siapkan();
  const asli = console.log;
  console.log = () => { throw new Error("galat buatan sesudah commit"); };
  const asliErr = console.error;
  console.error = () => {};
  try { await lapor("kec1"); } finally { console.log = asli; console.error = asliErr; }
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 1);
  assert.equal((await detail(pg)).status, "MENINGGAL DUNIA");
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporKematian").length, 0);
});

test("akses saat simpan: penerima di luar akses / layanan Kemenag oleh Kecamatan ditolak TANPA Drive; Kemenag dan Admin Utama boleh", opsi, async () => {
  const { pg, gas } = await siapkan();
  assert.match((await lapor("kec2")).pesan, /luar akses Anda/);
  assert.match((await lapor("kec1", ISIAN({ nik: E }))).pesan, /luar akses Anda/);
  assert.equal(gas.panggilan.length, 0);
  assert.equal((await lapor("kem", ISIAN({ nik: E }))).sukses, true);
  assert.equal((await lapor("utama", ISIAN({ nik: C }))).sukses, true);
  const rows = (await pg.query("select nik, pelapor_role, pelapor_username from status_penerima_laporan order by id")).rows;
  assert.deepEqual(rows.map((r) => [r.nik, r.pelapor_role, r.pelapor_username]), [[E, "GURU MAGHRIB MENGAJI", "kem"], [C, "UTAMA", "utama"]]);
});

test("Drive gagal / melempar galat: tidak ada laporan, status tetap AKTIF, pesan jelas; pesan ISI berkas diteruskan, pesan teknis tidak", opsi, async () => {
  const { pg, gas } = await siapkan();
  gas.gagalSimpan = { sukses: false, pesan: "Isi berkas DOKUMEN tidak valid: tidak sesuai dengan tipe application/pdf." };
  assert.equal((await lapor("kec1")).pesan, "Isi berkas Dokumen pendukung tidak valid: tidak sesuai dengan tipe application/pdf.");
  for (const teknis of ["Konfigurasi server belum lengkap (GAS_CADANGAN_URL/GAS_CADANGAN_SECRET).", "Folder Lapor Retur terbuka untuk siapa saja yang punya tautan.", "Akses ditolak."]) {
    gas.gagalSimpan = { sukses: false, pesan: teknis };
    const r = await lapor("kec1");
    assert.doesNotMatch(r.pesan, /GAS_|terbuka|Akses ditolak/, teknis);
    assert.match(r.pesan, /hubungi Admin Utama/);
  }
  gas.gagalSimpan = { sukses: true, folderId: "F", link: {} };   // jawaban tidak lengkap
  assert.equal((await lapor("kec1")).sukses, false);
  gas.gagalSimpan = null;
  gas.lempar = "jaringan putus";
  const r = await lapor("kec1");
  assert.equal(r.sukses, false);
  assert.doesNotMatch(r.pesan, /jaringan putus/);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 0);
  assert.equal((await detail(pg)).status, "AKTIF");
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporKematian").length, 0, "belum ada berkas yang perlu dibuang");
});

test("dua kiriman BERBARENGAN untuk penerima yang sama: hanya satu berhasil; dokumen kiriman yang kalah dibuang dari Drive", opsi, async () => {
  const { pg, gas } = await siapkan();
  let tiba = 0, lepas;
  const gerbang = new Promise((res) => { lepas = res; });
  gas.gerbang = async () => { if (++tiba === 2) lepas(); await gerbang; };      // keduanya lolos pemeriksaan awal sebelum salah satu menulis
  const [x, y] = await Promise.all([lapor("kec1"), lapor("utama", ISIAN({ status: "SUDAH TIDAK AKTIF" }))]);
  assert.deepEqual([x.sukses, y.sukses].sort(), [false, true]);
  const kalah = x.sukses ? y : x;
  assert.match(kalah.pesan, /sudah berstatus/);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 1);
  const menang = (await pg.query("select kode_berkas, status_laporan from status_penerima_laporan")).rows[0];
  assert.equal((await detail(pg)).status, menang.status_laporan, "status data_detail = laporan yang menang");
  const buang = gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporKematian");
  assert.equal(simpanGas(gas).length, 2);
  assert.equal(buang.length, 1);
  assert.notEqual(buang[0].k.kode, menang.kode_berkas, "yang dibuang adalah dokumen kiriman yang kalah");
  assert.equal(buang[0].k.folderId, "FOLDER-" + A);
});

test("data penerima berubah SELAMA unggah (status diubah / pindah wilayah / NIK dikoreksi): ditolak sesudah baris dikunci, dokumen dibuang", opsi, async () => {
  for (const ubah of [
    "update data_detail set status = 'MENGUNDURKAN DIRI' where id = 1 and tahun = 2027",
    "update data_detail set kecamatan = 'MEDAN DENAI' where id = 1 and tahun = 2027",
    "update data_detail set nik = '9990000000000077' where id = 1 and tahun = 2027",
  ]) {
    const { pg, gas } = await siapkan();
    gas.gerbang = async () => { await pg.exec(ubah); };
    const r = await lapor("kec1");
    assert.equal(r.sukses, false, ubah);
    assert.match(r.pesan, /sudah berstatus|berubah saat laporan dikirim/, ubah);
    assert.equal(await jumlah(pg, "status_penerima_laporan"), 0, ubah);
    assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporKematian").length, 1, ubah);
  }
});

test("galat database saat menyimpan: dokumen dibuang, status TIDAK berubah (transaksi utuh), pesan umum, LOG tanpa NIK/nama", opsi, async () => {
  const { pg, gas } = await siapkan();
  // Gagal di LANGKAH KEDUA transaksi (update data_detail) -> insert riwayat ikut dibatalkan.
  await pg.exec("alter table data_detail add constraint uji_tolak check (status <> 'MENINGGAL DUNIA')");
  const log = [];
  const asli = console.error;
  console.error = (...a) => log.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x, Object.getOwnPropertyNames(x || {})))).join(" "));
  let r;
  try { r = await lapor("kec1"); } finally { console.error = asli; }
  assert.equal(r.sukses, false);
  assert.match(r.pesan, /Terjadi kesalahan/);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 0, "riwayat ikut dibatalkan");
  assert.equal((await detail(pg)).status, "AKTIF");
  assert.equal(gas.panggilan.filter((p) => p.aksi === "buangBerkasLaporKematian").length, 1);
  const semua = log.join("\n");
  assert.doesNotMatch(semua, new RegExp(A));
  assert.doesNotMatch(semua, /WARGA SATU/);
});

test("log server tidak memuat NIK, nama, maupun isi dokumen", opsi, async () => {
  await siapkan();
  const baris = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => baris.push(a.join(" "));
  console.error = (...a) => baris.push(a.join(" "));
  try {
    await lapor("kec1");
    await S.aktifkanKembaliPenerima("utama", 1, "salah orang, masih hidup");
  } finally { [console.log, console.error] = [l, e]; }
  const semua = baris.join("\n");
  assert.match(semua, /laporKematian\.simpan: id=1 status=MENINGGAL DUNIA oleh kec1/);
  assert.doesNotMatch(semua, new RegExp(A));
  assert.doesNotMatch(semua, /WARGA SATU|JVBERi0x/);
});

// ---------------------------------------------------------------- info sesudah lapor
test("info sesudah lapor: BPJS JKM (2 daftar BPJS terbaru, hanya status MENINGGAL), Lapor Retur DIUSULKAN, dan (Admin Utama) daftar pembayaran yang sudah memuat penerima", opsi, async () => {
  const { pg } = await siapkan();
  await pg.exec(`
    insert into pembayaran_batch (tahun, bulan, jenis) values (2026, 'DESEMBER', 'BPJS'), (2026, 'NOVEMBER', 'BPJS'), (2026, 'OKTOBER', 'BPJS'), (2027, 'JANUARI', 'DJPM');
    insert into pembayaran_baris (batch_id, nik) values (2, '${A}'), (3, '${B}'), (4, '${A}');
    insert into lapor_retur (tahun, bulan, nik, nama_penerima, layanan, kecamatan, jenis_perbaikan, nama_pada_rekening, nama_pelapor, folder_drive_id, kode_berkas, berkas_ktp_url, berkas_buku_url)
      values (2027, 'MARET', '${A}', 'WARGA SATU', 'BILAL JENAZAH', 'MEDAN AREA', 'REKENING SALAH', 'X', 'P', 'F', 'ABCDEFGH', 'u', 'u');
  `);
  const a = await lapor("kec1");
  assert.deepEqual(a.info.bpjs, { ditemukan: true, bulan: "NOVEMBER", tahun: 2026 }, "NOVEMBER termasuk 2 daftar BPJS terbaru");
  assert.deepEqual(a.info.returAktif, ["MARET"]);
  assert.deepEqual(a.info.pembayaran, [], "daftar pembayaran hanya untuk Admin Utama");
  // B hanya ada di daftar BPJS OKTOBER (bukan 2 terbaru) -> tidak ditemukan.
  assert.deepEqual((await lapor("kec1", ISIAN({ nik: B }))).info.bpjs, { ditemukan: false, bulan: "", tahun: 0 });
  // Status bukan MENINGGAL: tidak diperiksa.
  assert.equal((await lapor("utama", ISIAN({ nik: C, status: "MENGUNDURKAN DIRI" }))).info.bpjs, null);
  // Admin Utama: daftar pembayaran 2027 yang sudah memuat penerima ini.
  await S.aktifkanKembaliPenerima("utama", 1, "uji info pembayaran");
  assert.deepEqual((await lapor("utama")).info.pembayaran, [{ bulan: "JANUARI", jenis: "DJPM" }]);
});

test("info pembayaran (Admin Utama) memakai bulan kejadian: daftar SEBELUM bulan kejadian tidak disebut", opsi, async () => {
  const { pg } = await siapkan();
  await pg.exec(`
    insert into pembayaran_batch (tahun, bulan, jenis) values (2027, 'JANUARI', 'DJPM'), (2027, 'MARET', 'DJPM'), (2027, 'MARET', 'BPJS');
    insert into pembayaran_baris (batch_id, nik) values (1, '${A}'), (2, '${A}'), (3, '${A}');
  `);
  const asli = Date.now;
  Date.now = () => Date.parse("2027-04-10T03:00:00Z");
  try {
    const r = await lapor("utama", ISIAN({ tanggal: "2027-02-20" }));
    assert.equal(r.sukses, true, r.pesan);
    assert.deepEqual(r.info.pembayaran, [{ bulan: "MARET", jenis: "BPJS" }, { bulan: "MARET", jenis: "DJPM" }]);
  } finally { Date.now = asli; }
});

// ---------------------------------------------------------------- daftar & aktifkan kembali
test("daftar: Admin Utama semua + tautan dokumen; Kecamatan/Kemenag sesuai akses (+ laporan sendiri) TANPA tautan; pencarian nama/NIK (>= 3 huruf)", opsi, async () => {
  const { pg } = await siapkan();
  await lapor("kec1");                                       // A
  await lapor("kec2", ISIAN({ nik: C }));                    // C
  await lapor("kem", ISIAN({ nik: E }));                     // E
  const nik = (r) => r.daftar.map((x) => x.nik).sort();
  assert.deepEqual(nik(await S.daftarLaporKematian("utama", "")), [A, C, E].sort());
  assert.deepEqual(nik(await S.daftarLaporKematian("kec1", "")), [A]);
  assert.deepEqual(nik(await S.daftarLaporKematian("kec2", "")), [C]);
  assert.deepEqual(nik(await S.daftarLaporKematian("kem", "")), [E]);
  const u = (await S.daftarLaporKematian("utama", "")).daftar.find((x) => x.nik === A);
  assert.deepEqual([u.jenis, u.status, u.statusSebelum, u.statusKini, u.tanggal, u.pelapor, u.jabatan, u.bolehAktifkan],
    ["NONAKTIF", "MENINGGAL DUNIA", "AKTIF", "MENINGGAL DUNIA", "01-12-2026", "PETUGAS UJI", "OPERATOR", true]);
  assert.match(u.dokumen, /^https:\/\/drive\.google\.com\//);
  assert.match(u.dicatat, /^\d{2}-\d{2}-\d{4} \d{2}:\d{2}$/);
  const k = (await S.daftarLaporKematian("kec1", "")).daftar[0];
  assert.deepEqual([k.dokumen, k.bolehAktifkan], ["", false]);
  // Pencarian
  assert.deepEqual(nik(await S.daftarLaporKematian("utama", "tiga")), [C]);
  assert.deepEqual(nik(await S.daftarLaporKematian("utama", E)), [E]);
  assert.deepEqual(nik(await S.daftarLaporKematian("utama", "ab")), [A, C, E].sort(), "kurang dari 3 huruf = semua");
  assert.deepEqual(nik(await S.daftarLaporKematian("utama", "100%_")), [], "karakter pola SQL tidak dianggap pola");
  // Laporan milik sendiri tetap terlihat walau salinan wilayahnya di luar akses.
  await pg.exec(`update status_penerima_laporan set kecamatan = 'MEDAN DENAI' where nik = '${A}'`);
  assert.deepEqual(nik(await S.daftarLaporKematian("kec1", "")), [A]);
  assert.deepEqual(nik(await S.daftarLaporKematian("kec2", "")), [A, C].sort());
});

test("daftar dipotong: lebih dari 2.000 laporan terlihat -> 2.000 terbaru + terpotong=true (layar memperingatkan; Excel ikut daftar ini); di bawahnya terpotong=false", opsi, async () => {
  const { pg } = await siapkan();
  await lapor("kec1");                                       // A, id 1
  assert.equal((await S.daftarLaporKematian("utama", "")).terpotong, false);
  assert.equal((await S.daftarLaporKematian("kec1", "")).terpotong, false);
  // Gandakan baris itu 2.000 kali (semua kolom kecuali id) -> 2.001 laporan.
  const kolom = (await pg.query("select column_name from information_schema.columns where table_name = 'status_penerima_laporan' and column_name <> 'id' order by ordinal_position")).rows.map((r) => r.column_name).join(", ");
  await pg.exec(`insert into status_penerima_laporan (${kolom}) select ${kolom} from status_penerima_laporan, generate_series(1, 2000) where id = 1`);
  for (const akun of ["utama", "kec1"]) {
    const r = await S.daftarLaporKematian(akun, "");
    assert.equal(r.daftar.length, 2000, akun);
    assert.equal(r.terpotong, true, akun);
    assert.equal(r.daftar[0].id, 2001, akun + ": terbaru dulu");
  }
  const k2 = await S.daftarLaporKematian("kec2", "");      // tak satu pun dalam akses kec2
  assert.deepEqual([k2.daftar.length, k2.terpotong], [0, false]);
});

test("aktifkan kembali: hanya Admin Utama + alasan; status AKTIF, riwayat AKTIVASI; laporan lama tidak bisa dipakai lagi; penerima bisa dilaporkan ulang", opsi, async () => {
  const { pg } = await siapkan();
  await lapor("kec1");
  assert.match((await S.aktifkanKembaliPenerima("kec1", 1, "alasan yang cukup panjang")).pesan, /hanya untuk Admin Utama/);
  assert.match((await S.aktifkanKembaliPenerima("utama", 1, "pendek")).pesan, /minimal 10 karakter/);
  for (const id of [0, -1, "1; drop", "abc", null, 999]) assert.equal((await S.aktifkanKembaliPenerima("utama", id, "alasan yang cukup panjang")).sukses, false, String(id));
  assert.equal((await detail(pg)).status, "MENINGGAL DUNIA");
  const r = await S.aktifkanKembaliPenerima("utama", 1, "salah orang, masih hidup");
  assert.equal(r.sukses, true, r.pesan);
  assert.equal(r.pesan, "WARGA SATU kembali berstatus AKTIF (sebelumnya MENINGGAL DUNIA).");
  assert.equal((await detail(pg)).status, "AKTIF");
  const v = (await pg.query("select * from status_penerima_laporan where jenis = 'AKTIVASI'")).rows[0];
  assert.deepEqual([v.status_laporan, v.status_sebelum, v.detail, v.nama_pelapor, v.jabatan, Number(v.penerima_id), v.pelapor_username],
    ["AKTIF", "MENINGGAL DUNIA", "salah orang, masih hidup", "ADMIN UJI", "ADMIN UTAMA", 101, "utama"]);
  assert.equal(new Date(v.tanggal).toISOString().slice(0, 10), hariIni());
  assert.match((await S.aktifkanKembaliPenerima("utama", 1, "alasan yang cukup panjang")).pesan, /sudah berstatus aktif/);
  // Daftar: laporan lama tidak lagi bisa diaktifkan.
  assert.equal((await S.daftarLaporKematian("utama", "")).daftar.every((x) => !x.bolehAktifkan), true);
  // Lapor ulang (K7 terpenuhi karena sudah AKTIF lagi), lalu laporan LAMA (id 1) tidak bisa dipakai untuk mengaktifkan.
  assert.equal((await lapor("kec1", ISIAN({ status: "SUDAH TIDAK AKTIF" }))).sukses, true);
  assert.match((await S.aktifkanKembaliPenerima("utama", 1, "alasan yang cukup panjang")).pesan, /laporan yang lebih baru/);
  const d = (await S.daftarLaporKematian("utama", "")).daftar;
  assert.deepEqual(d.map((x) => [x.jenis, x.bolehAktifkan]), [["NONAKTIF", true], ["AKTIVASI", false], ["NONAKTIF", false]]);
});

test("'laporan terakhir' = id terbesar, BUKAN dibuat_at (dibuat_at = awal transaksi): pesan periksa, daftar, dan Aktifkan Kembali tidak tertipu", opsi, async () => {
  const { pg } = await siapkan();
  await lapor("kec1");                                                        // id 1 MENINGGAL DUNIA
  await S.aktifkanKembaliPenerima("utama", 1, "salah orang, masih hidup");    // id 2 AKTIVASI
  await lapor("kec1", ISIAN({ status: "SUDAH TIDAK AKTIF", tanggal: "2026-12-05" }));   // id 3 (yang benar-benar terakhir)
  // dibuat_at laporan lama dibuat seolah-olah PALING BARU (meniru transaksi yang mulai lebih awal tetapi tercatat lebih akhir, atau sebaliknya).
  await pg.exec("update status_penerima_laporan set dibuat_at = '2099-01-01T00:00:00Z' where id = 1");
  const q = await S.periksaNikLaporKematian("kec1", A);
  assert.match(q.pesan, /sudah berstatus SUDAH TIDAK AKTIF sejak 05-12-2026/);
  assert.match((await S.aktifkanKembaliPenerima("utama", 1, "alasan yang cukup panjang")).pesan, /laporan yang lebih baru/);
  assert.equal((await detail(pg)).status, "SUDAH TIDAK AKTIF");
  const d = (await S.daftarLaporKematian("utama", "")).daftar;
  assert.deepEqual(d.map((x) => [x.id, x.bolehAktifkan]), [[3, true], [2, false], [1, false]]);
  assert.equal((await S.aktifkanKembaliPenerima("utama", 3, "alasan yang cukup panjang")).sukses, true);
});

test("aktifkan kembali: penerima sudah tidak ada di data_detail -> pesan jelas, tidak menulis", opsi, async () => {
  const { pg } = await siapkan();
  await lapor("kec1");
  await pg.exec("delete from data_detail where id = 1 and tahun = 2027");
  assert.match((await S.aktifkanKembaliPenerima("utama", 1, "alasan yang cukup panjang")).pesan, /tidak ada lagi di Data Detail/);
  assert.equal(await jumlah(pg, "status_penerima_laporan"), 1);
});

// ---------------------------------------------------------------- terhubung ke Apps Script ASLI
/** Menjalankan gas/cadangan-retur/Kode.gs ASLI (Drive tiruan ringkas) dan menyambungkannya sebagai pengganti Drive di sisi server. */
function sambungkanGasAsli() {
  const AKAR = "1TwJFrOQeFG-gRiVczWahj66efoXcIj-5";
  const peta = new Map();
  let urut = 0;
  const Folder = (nama, induk, id) => {
    const f = {
      id: id || "F" + ++urut, nama, induk, anak: [], berkas: [], sampah: false, dibuatPada: ++urut,
      getId() { return this.id; }, getName() { return this.nama; }, isTrashed() { return this.sampah; }, getSharingAccess() { return "PRIVATE"; },
      getDateCreated() { return { getTime: () => this.dibuatPada }; },
      getParents() { const l = this.induk ? [this.induk] : []; let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
      // pesimistis (seperti kemungkinan DriveApp asli): pencarian nama dan daftar berkas IKUT mengembalikan item di Sampah
      getFoldersByName(n) { const l = this.anak.filter((x) => x.nama === n); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
      createFolder(n) { const x = Folder(n, this); this.anak.push(x); return x; },
      getFiles() { const l = this.berkas.slice(); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
      createFile(blob) {
        const x = { nama: blob.nama, sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, getUrl() { return "https://drive.example/" + this.nama; }, setTrashed(v) { this.sampah = v; } };
        this.berkas.push(x); return x;
      },
    };
    peta.set(f.id, f);
    return f;
  };
  Folder("AKAR", null, AKAR);
  const ctx = vm.createContext({
    DriveApp: { getFolderById: (id) => { const x = peta.get(id); if (!x) throw new Error("tidak ada"); return x; }, Access: { ANYONE: "ANYONE", ANYONE_WITH_LINK: "ANYONE_WITH_LINK" } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "R" }) },
    ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: "JSON" } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { base64Decode: (b) => Array.from(Buffer.from(b, "base64")).map((x) => (x > 127 ? x - 256 : x)), newBlob: (bytes, mime, nama) => ({ bytes, mime, nama }) },
  });
  vm.runInContext(fs.readFileSync(new URL("../../gas/cadangan-retur/Kode.gs", import.meta.url), "utf8"), ctx);
  const jejak = [];
  globalThis.__ujiGasLapor = async (aksi, k) => {
    jejak.push(aksi);
    if (globalThis.__ujiSesudahGas) await globalThis.__ujiSesudahGas(aksi);
    const fn = aksi === "simpanBerkasLaporKematian" ? ctx.simpanBerkasLaporKematian_ : ctx.buangBerkasLaporKematian_;
    return JSON.parse(JSON.stringify(fn(k)));
  };
  return { peta, jejak, semuaBerkas: () => [...peta.values()].flatMap((f) => f.berkas.filter((x) => !x.sampah).map((x) => x.nama)) };
}
const PDF_ASLI = () => ({ mimeType: "application/pdf", dataBase64: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(40, 3)]).toString("base64") });

test("terhubung ke Apps Script ASLI: dokumen tersimpan di ROOT/LAPOR KEMATIAN/..., tautan + folder + kode tercatat di laporan, pesan galat isi berkas sampai ke petugas", opsi, async () => {
  const { pg } = await siapkan();
  const drive = sambungkanGasAsli();
  try {
    // Berkas yang menyamar (tipe PDF, isi teks): ditolak OLEH APPS SCRIPT; petugas membaca pesan isi-berkas, tanpa jejak di database.
    const palsu = await lapor("kec1", ISIAN(), { mimeType: "application/pdf", dataBase64: Buffer.from("<html>bukan pdf sama sekali</html>").toString("base64") });
    assert.equal(palsu.sukses, false);
    assert.equal(palsu.pesan, "Isi berkas Dokumen pendukung tidak valid: tidak sesuai dengan tipe application/pdf.");
    assert.equal(await jumlah(pg, "status_penerima_laporan"), 0);
    assert.deepEqual(drive.semuaBerkas(), []);
    // Berkas sah.
    const r = await lapor("kec1", ISIAN(), PDF_ASLI());
    assert.equal(r.sukses, true, r.pesan);
    const l = (await pg.query("select kode_berkas, folder_drive_id, url_dokumen from status_penerima_laporan")).rows[0];
    assert.deepEqual(drive.semuaBerkas(), ["DOKUMEN_" + l.kode_berkas + ".pdf"]);
    assert.equal(l.url_dokumen, "https://drive.example/DOKUMEN_" + l.kode_berkas + ".pdf");
    const folder = drive.peta.get(l.folder_drive_id);
    assert.deepEqual([folder.nama, folder.induk.nama, folder.induk.induk.nama, folder.induk.induk.induk.id], ["WARGA SATU (" + A + ")", "MEDAN AREA", "LAPOR KEMATIAN", "1TwJFrOQeFG-gRiVczWahj66efoXcIj-5"]);
    // HEIC (diizinkan Lapor Retur) ditolak di sisi server SEBELUM Drive disentuh.
    const n = drive.jejak.length;
    assert.equal((await lapor("kec1", ISIAN({ nik: B }), { mimeType: "image/heic", dataBase64: PDF_ASLI().dataBase64 })).sukses, false);
    assert.equal(drive.jejak.length, n);
  } finally { delete globalThis.__ujiSesudahGas; }
});

test("terhubung ke Apps Script ASLI: penerima berubah SELAMA unggah -> laporan ditolak dan dokumen BENAR-BENAR dibuang dari Drive", opsi, async () => {
  const { pg } = await siapkan();
  const drive = sambungkanGasAsli();
  globalThis.__ujiSesudahGas = async (aksi) => {
    if (aksi === "simpanBerkasLaporKematian") await pg.exec("update data_detail set status = 'MENGUNDURKAN DIRI' where id = 1 and tahun = 2027");
  };
  try {
    const r = await lapor("kec1", ISIAN(), PDF_ASLI());
    assert.equal(r.sukses, false);
    assert.match(r.pesan, /sudah berstatus MENGUNDURKAN DIRI/);
    assert.deepEqual(drive.jejak, ["simpanBerkasLaporKematian", "buangBerkasLaporKematian"]);
    assert.deepEqual(drive.semuaBerkas(), [], "tidak ada dokumen yatim");
    assert.equal(await jumlah(pg, "status_penerima_laporan"), 0);
  } finally { delete globalThis.__ujiSesudahGas; }
});

// ---------------------------------------------------------------- migrasi
test("migrasi: idempoten, kolom baru ada, kode_berkas dibatasi, akun pelapor boleh dihapus (riwayat tetap, akun jadi NULL), RLS aktif", opsi, async () => {
  const { pg } = await siapkan();
  await pg.exec(baca("supabase/migrations/20261223120000_lapor_kematian.sql"));   // kedua kali: tidak galat
  await lapor("kec1");
  await assert.rejects(pg.exec("update status_penerima_laporan set kode_berkas = 'kecil-salah'"));
  await pg.exec(`delete from akun where id = '${K1}'`);
  const r = (await pg.query("select dibuat_oleh_akun_id, pelapor_username from status_penerima_laporan")).rows[0];
  assert.deepEqual([r.dibuat_oleh_akun_id, r.pelapor_username], [null, "kec1"]);
  const rls = (await pg.query("select relname, relrowsecurity from pg_class where relname in ('status_penerima_laporan', 'ref_status_laporan') order by relname")).rows;
  assert.deepEqual(rls.map((x) => x.relrowsecurity), [true, true]);
  const idx = (await pg.query("select indexname from pg_indexes where tablename = 'status_penerima_laporan'")).rows.map((x) => x.indexname);
  assert.ok(idx.includes("ix_status_laporan_penerima"));
});
