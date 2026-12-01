// Perbaikan Berkas Tidak Lengkap setelah periode input DITUTUP -- di Postgres SUNGGUHAN (PGlite) dengan setelan.ts, akses.ts, dan
// penerima.ts ASLI (gerbang periode tidak ditiru). Rencana: plans/plan-perbaikan-btl-setelah-tutup.md
// Jalankan: node --test scripts/uji/server-perbaikan-btl-tutup-pg.test.mjs  (butuh @electric-sql/pglite; bila tidak ada, uji DILEWATI)
import test from "node:test";
import assert from "node:assert/strict";
import { muatPglite, muatServerPg } from "./_harness-pg.mjs";

const PGlite = await muatPglite();
const lewati = PGlite ? false : "PGlite tidak tersedia";
if (!PGlite) console.log("DILEWATI: " + lewati);
const ST = PGlite ? await muatServerPg("supabase/functions/api/domains/setelan.ts", { asli: ["setelan.ts"] }) : null;
const PN = PGlite ? await muatServerPg("supabase/functions/api/domains/penerima.ts", { asli: ["setelan.ts"], stub: ["dataDetail.ts"] }) : null;
const opsi = { skip: lewati };

const LINK = ["link_ktp", "link_buku_rekening", "link_surat_permohonan", "link_pernyataan_satu_bantuan", "link_domisili_kelurahan", "link_formulir_pendataan", "link_berkas_pendukung",
  "link_foto_plank_rumah_ibadah", "link_foto_lokasi_ibadah", "link_foto_kegiatan_belajar", "link_rekomendasi_bkm", "link_rekomendasi_rumah_ibadah", "link_domisili_rumah_ibadah"];
const AKUN = {
  kec: { role: "KECAMATAN", kecamatan: "MEDAN KOTA", userId: "MEDAN KOTA" },
  kecLain: { role: "KECAMATAN", kecamatan: "MEDAN BARU", userId: "MEDAN BARU" },
  mui: { role: "MUI", kecamatan: "", userId: "MUI KOTA" },
  khusus: { role: "KECAMATAN", kecamatan: "MEDAN KOTA", userId: "KHUSUS KOTA" },
  utama: { role: "UTAMA", kecamatan: "", userId: "ADMIN" },
};
const ID = Object.fromEntries(Object.keys(AKUN).map((n, i) => [n, "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0")]));
const T = (n) => "T-" + n;
const PESAN_TUTUP_EDIT = "Periode input telah ditutup. Perubahan data hanya dapat dilakukan oleh Admin Utama Dinas Sosial Kota Medan berdasarkan surat resmi dari instansi.";
const PESAN_TUTUP_UNGGAH = "Periode input sudah ditutup oleh admin utama.";

async function siap({ master = "TUTUP" } = {}) {
  const db = new PGlite();
  await db.exec(`
    create table setelan (key text primary key, value text);
    create table riwayat_setelan (id serial primary key, key text, username text, waktu timestamptz default now());
    create table jadwal_periode_input (id serial primary key, tahun int, jenis text, status text, waktu_berlaku timestamptz);
    create table upload_berkas_dimulai (akun_id uuid primary key, dimulai_pada timestamptz);
    create table riwayat_edit (id serial primary key, waktu timestamptz, editor_username text, editor_role text, penerima_id int, tahun int,
      nama_penerima text, kolom_diubah text, sebelum text, sesudah text);
    create table data_detail (penerima_id int, tahun int, no_kontak text, alamat_tugas text, rumah_ibadah_id int, diperbarui_at timestamptz);
    create table rumah_ibadah (id serial primary key, nama text, alamat text, kecamatan text, kelurahan text);
    create table penerima (
      id serial, tahun int not null, nik text, nama text, layanan text, kecamatan text, kelurahan text, tempat_tugas text, alamat_tugas text,
      status_verifikasi text, keterangan_verifikasi text default '', tanggal_verifikasi timestamptz, diverifikasi_oleh text,
      batas_waktu_perbaikan date, tanggal_lapor_perbaikan timestamptz, dilapor_oleh text, tanggal_berkas_diubah timestamptz, dibuat_oleh_akun_id uuid,
      jenis_kelamin text, tempat_lahir text, tanggal_lahir date, alamat text, umur int, nama_rekening text, nomor_rekening text, kantor_cabang text,
      no_kontak text, status_bpjs_tk text, id_folder_berkas text, catatan_perbedaan_nama text, rumah_ibadah_id int, kecamatan_domisili text, kelurahan_domisili text,
      diperbarui_at timestamptz,
      ${LINK.map((l) => l + " text").join(", ")}, link_koordinat_lokasi text, primary key (id, tahun));
  `);
  await db.query("insert into setelan (key, value) values ('INPUT_KECAMATAN_KEMENAG', $1), ('INPUT_USER_KHUSUS KOTA', 'TUTUP')", [master]);
  globalThis.__ujiPg = db;
  globalThis.__ujiPanggilan = [];
  globalThis.__ujiSesi = Object.fromEntries(Object.entries(AKUN).map(([n, a]) => [T(n), { akunId: ID[n], username: n, ...a }]));
  return db;
}

// batasHari: selisih hari terhadap HARI INI WIB menurut jam database (0 = hari ini, -1 = kemarin); null = tanpa batas.
async function tambah(db, { status = "Berkas Tidak Lengkap", batasHari = 3, kecamatan = "MEDAN KOTA", layanan = "IMAM MASJID", oleh = null } = {}) {
  const r = await db.query(
    `insert into penerima (tahun, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas, status_verifikasi, batas_waktu_perbaikan, dibuat_oleh_akun_id, no_kontak, link_ktp)
     values (2027, $1, 'NAMA UJI', $2, $3, 'KELURAHAN A', 'MASJID A', $4,
       case when $5::int is null then null else (now() at time zone 'Asia/Jakarta')::date + $5::int end, $6, '0811', 'https://x/ktp') returning id`,
    [String(1271000000000000 + Math.floor(Math.random() * 1e9)), layanan, kecamatan, status, batasHari, oleh]);
  return r.rows[0].id;
}
const edit = (akun, id, teks = { 15: "081299990000" }, berkas = {}) => PN.editDataPenerima(T(akun), id, { teks, berkas, idFolderBerkas: "" });
const kontak = async (db, id) => (await db.query("select no_kontak, tanggal_berkas_diubah from penerima where id = $1", [id])).rows[0];

// ---------------------------------------------------------------- gerbang langsung
test("periksaIzinInput: ditutup MASTER -> simpan selalu ditolak; edit/unggah hanya untuk BTL berbatas >= hari ini", opsi, async () => {
  await siap();
  const s = globalThis.__ujiSesi[T("kec")];
  const btl = { status_verifikasi: "Berkas Tidak Lengkap" };
  const hari = async (n) => (await globalThis.__ujiPg.query("select ((now() at time zone 'Asia/Jakarta')::date + $1::int) d", [n])).rows[0].d;
  assert.equal((await ST.periksaIzinInput(s, "simpan", [], { ...btl, batas_waktu_perbaikan: await hari(3) })).izin, false, "data baru tak pernah dikecualikan");
  for (const [n, harap] of [[3, true], [0, true], [-1, false]]) {
    for (const k of ["edit", "unggah"]) {
      const h = await ST.periksaIzinInput(s, k, [], { ...btl, batas_waktu_perbaikan: await hari(n) });
      assert.equal(h.izin, harap, k + " batas " + n);
      if (harap) assert.equal(h.perbaikanBtl, true);
    }
  }
  for (const st of ["Memenuhi Syarat", "Proses Verifikasi", "Tidak Memenuhi Syarat"]) {
    assert.equal((await ST.periksaIzinInput(s, "edit", [], { status_verifikasi: st, batas_waktu_perbaikan: await hari(3) })).izin, false, st);
  }
  assert.equal((await ST.periksaIzinInput(s, "edit", [], { ...btl, batas_waktu_perbaikan: null })).izin, false, "tanpa batas");
  assert.equal((await ST.periksaIzinInput(s, "edit", [])).izin, false, "tanpa baris = perilaku lama");
  const tolak = await ST.periksaIzinInput(s, "edit", [], { status_verifikasi: "Memenuhi Syarat" });
  assert.equal(tolak.respons.pesan, PESAN_TUTUP_EDIT, "pesan penolakan tidak berubah");
});

test("periksaIzinInput: akun ditutup KHUSUS -> BTL pun ditolak (K3); periode BUKA -> perilaku lama", opsi, async () => {
  const db = await siap();
  const hariIni = (await db.query("select (now() at time zone 'Asia/Jakarta')::date d")).rows[0].d;
  const btl = { status_verifikasi: "Berkas Tidak Lengkap", batas_waktu_perbaikan: hariIni };
  const kh = await ST.periksaIzinInput(globalThis.__ujiSesi[T("khusus")], "edit", [], btl);
  assert.equal(kh.izin, false);
  assert.match(kh.respons.pesan, /ditutup secara khusus/);
  await siap({ master: "BUKA" });
  const buka = await ST.periksaIzinInput(globalThis.__ujiSesi[T("kec")], "simpan", []);
  assert.deepEqual(buka, { izin: true, tenggang: false, terbatas: true });
});

test("periksaIzinInput: ditutup oleh JADWAL (TIMER, cron belum jalan) -> pengecualian BTL juga berlaku", opsi, async () => {
  const db = await siap({ master: "BUKA" });
  await db.query("insert into jadwal_periode_input (tahun, jenis, status, waktu_berlaku) values (2027, 'TUTUP', 'MENUNGGU', now() - interval '1 hour')");
  const s = globalThis.__ujiSesi[T("kec")];
  const hariIni = (await db.query("select (now() at time zone 'Asia/Jakarta')::date d")).rows[0].d;
  assert.equal((await ST.periksaIzinInput(s, "simpan", [])).izin, false);
  assert.match((await ST.periksaIzinInput(s, "edit", [], { status_verifikasi: "Memenuhi Syarat" })).respons.pesan, /^Periode input telah berakhir pada /);
  assert.equal((await ST.periksaIzinInput(s, "edit", [], { status_verifikasi: "Berkas Tidak Lengkap", batas_waktu_perbaikan: hariIni })).izin, true);
});

// ---------------------------------------------------------------- edit data (penerima.ts asli)
test("EDIT saat ditutup: BTL milik sendiri diterima; MS/PV/batas lewat/kecamatan lain ditolak tanpa menulis", opsi, async () => {
  const db = await siap();
  const btl = await tambah(db);
  const btlHariIni = await tambah(db, { batasHari: 0 });
  const lewat = await tambah(db, { batasHari: -1 });
  const ms = await tambah(db, { status: "Memenuhi Syarat", batasHari: null });
  const pv = await tambah(db, { status: "Proses Verifikasi", batasHari: null });
  for (const id of [btl, btlHariIni]) {
    const h = await edit("kec", id);
    assert.equal(h.sukses, true, JSON.stringify(h));
    assert.equal((await kontak(db, id)).no_kontak, "081299990000");
  }
  for (const id of [lewat, ms, pv]) {
    const h = await edit("kec", id);
    assert.deepEqual(h, { sukses: false, pesan: PESAN_TUTUP_EDIT });
    assert.equal((await kontak(db, id)).no_kontak, "0811", "tidak berubah");
  }
  assert.deepEqual(await edit("kecLain", btl, { 15: "0899" }), { sukses: false, pesan: "Anda tidak berhak mengedit data ini." });
  assert.deepEqual(await edit("khusus", btl, { 15: "0899" }).then((h) => h.sukses), false);
  assert.equal((await kontak(db, btl)).no_kontak, "081299990000");
  const rw = (await db.query("select count(*)::int n from riwayat_edit where penerima_id = $1", [btl])).rows[0].n;
  assert.ok(rw >= 1, "riwayat edit tercatat");
});

test("EDIT saat ditutup: ganti berkas BTL mencatat tanggal_berkas_diubah (terlindung dari TMS otomatis)", opsi, async () => {
  const db = await siap();
  const id = await tambah(db);
  const h = await edit("kec", id, {}, { 24: "https://drive.google.com/file/d/BARU/view" });
  assert.equal(h.sukses, true, JSON.stringify(h));
  assert.ok((await kontak(db, id)).tanggal_berkas_diubah, "tanggal_berkas_diubah terisi");
});

test("EDIT saat ditutup: MUI hanya BTL Ustadz miliknya sendiri; pesan MUI lama tetap", opsi, async () => {
  const db = await siap();
  const milik = await tambah(db, { layanan: "USTADZ", oleh: ID.mui });
  const orang = await tambah(db, { layanan: "USTADZ", oleh: ID.kec });
  assert.equal((await edit("mui", milik)).sukses, true);
  assert.deepEqual(await edit("mui", orang), { sukses: false, pesan: "Akses ditolak: Akun MUI hanya dapat mengubah data Ustadz/Ustadzah yang diinputnya sendiri." });
});

test("EDIT saat ditutup: Admin Utama tetap bebas (data apa pun)", opsi, async () => {
  const db = await siap();
  const ms = await tambah(db, { status: "Memenuhi Syarat", batasHari: null });
  assert.equal((await edit("utama", ms)).sukses, true);
});

// ---------------------------------------------------------------- mulaiUnggahBerkas
test("UNGGAH saat ditutup: tanpa id ditolak (input baru); id BTL sendiri diterima tanpa penanda tenggang; id lain ditolak dgn pesan lama", opsi, async () => {
  const db = await siap();
  const btl = await tambah(db);
  const lewat = await tambah(db, { batasHari: -1 });
  const ms = await tambah(db, { status: "Memenuhi Syarat", batasHari: null });
  const lain = await tambah(db, { kecamatan: "MEDAN BARU" });
  assert.deepEqual(await ST.mulaiUnggahBerkas(T("kec")), { sukses: false, pesan: PESAN_TUTUP_UNGGAH });
  assert.deepEqual(await ST.mulaiUnggahBerkas(T("kec"), btl), { sukses: true, tenggang: false });
  assert.deepEqual(await ST.mulaiUnggahBerkas(T("kec"), String(btl)), { sukses: true, tenggang: false }, "id berupa teks");
  for (const id of [lewat, ms, lain, 999999, "abc", -1, 0, null, 1.5]) {
    assert.deepEqual(await ST.mulaiUnggahBerkas(T("kec"), id), { sukses: false, pesan: PESAN_TUTUP_UNGGAH }, String(id));
  }
  assert.deepEqual(await ST.mulaiUnggahBerkas(T("khusus"), btl).then((r) => r.sukses), false, "KHUSUS");
  const mui = await tambah(db, { layanan: "USTADZ", oleh: ID.kec });
  assert.equal((await ST.mulaiUnggahBerkas(T("mui"), mui)).sukses, false, "MUI bukan pemilik");
  assert.equal((await db.query("select count(*)::int n from upload_berkas_dimulai")).rows[0].n, 0, "penanda tenggang tidak ditulis");
});

test("UNGGAH saat BUKA: perilaku lama (penanda tenggang ditulis), id diabaikan", opsi, async () => {
  const db = await siap({ master: "BUKA" });
  const ms = await tambah(db, { status: "Memenuhi Syarat", batasHari: null });
  assert.deepEqual(await ST.mulaiUnggahBerkas(T("kec"), ms), { sukses: true, tenggang: false });
  assert.equal((await db.query("select count(*)::int n from upload_berkas_dimulai")).rows[0].n, 1);
});

test("EDIT saat ditutup: GMM bertempat tugas RUMAH -> Alamat Tugas boleh diubah pada data BTL (K4); data MS tetap ditolak", opsi, async () => {
  const db = await siap();
  globalThis.__ujiSesi[T("gmm")] = { akunId: "00000000-0000-4000-8000-000000000099", username: "gmm", role: "GURU MAGHRIB MENGAJI", kecamatan: "", userId: "GMM" };
  const btl = await tambah(db, { layanan: "GURU MAGHRIB MENGAJI" });
  const ms = await tambah(db, { layanan: "GURU MAGHRIB MENGAJI", status: "Memenuhi Syarat", batasHari: null });
  await db.query("update penerima set tempat_tugas = 'RUMAH', alamat_tugas = 'JL. LAMA NO 1' where id in ($1, $2)", [btl, ms]);
  const h = await edit("gmm", btl, { 9: "JL. MELATI GG MAWAR NO 5" });
  assert.equal(h.sukses, true, JSON.stringify(h));
  assert.equal((await db.query("select alamat_tugas a from penerima where id = $1", [btl])).rows[0].a, "JL. MELATI GG MAWAR NO 5");
  assert.deepEqual(await edit("gmm", ms, { 9: "JL. MELATI GG MAWAR NO 5" }), { sukses: false, pesan: PESAN_TUTUP_EDIT });
});
