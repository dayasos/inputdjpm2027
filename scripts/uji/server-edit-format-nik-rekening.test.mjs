// Uji: "Lihat Data -> Edit" (editDataPenerima) wajib menegakkan format NIK (16 digit angka) dan nomor rekening (14 digit angka), sama seperti
// formulir input dan Kelola Data. Latar (2026-12-22): jalur Edit TIDAK memeriksa format, sehingga akun GMM mengubah NIK menjadi 17 digit
// (16 Nov 2026) dan data itu terlanjur diverifikasi Memenuhi Syarat. Perubahan yang TIDAK menyentuh NIK/rekening tidak boleh ikut terhalang
// oleh data lama yang bentuknya salah (pemeriksaan hanya untuk nilai yang BERUBAH).
// Menjalankan kode server APA ADANYA (dibundel; tanpa Deno) dengan database tiruan; data KARANGAN.
// Jalankan: node --test scripts/uji/server-edit-format-nik-rekening.test.mjs     (Node 24+)
import test from "node:test";
import assert from "node:assert/strict";
import { db, muatServer } from "./_harness-server.mjs";

const penerima = await muatServer("supabase/functions/api/domains/penerima.ts");

const SESI = {
  UTAMA: { akun_id: "a1", username: "admin", role: "UTAMA", kecamatan: "", user_id: "ADMIN" },
  KECAMATAN: { akun_id: "a2", username: "kec", role: "KECAMATAN", kecamatan: "MEDAN SELAYANG", user_id: "KECAMATAN MEDAN SELAYANG" },
};
const BARIS = (lebih = {}) => ({
  id: 1, tahun: 2027, nomor_urut: 1, nama: "WARGA SATU", nik: "9990000000000001", jenis_kelamin: "LAKI-LAKI", tempat_lahir: "MEDAN",
  tanggal_lahir: new Date("1989-02-04T00:00:00Z"), alamat: "JL X", layanan: "PENGURUS GEREJA", tempat_tugas: "GEREJA D",
  alamat_tugas: "JL A", kecamatan: "MEDAN SELAYANG", kelurahan: "TANJUNG SARI", nama_rekening: "A", nomor_rekening: "99900000000001",
  kantor_cabang: "B", no_kontak: "0812345678", status_bpjs_tk: "TIDAK", umur: 37, status_verifikasi: "Memenuhi Syarat",
  diperbarui_at: new Date("2026-10-26T00:00:00Z"), dibuat_oleh_akun_id: null, id_folder_berkas: "x", ...lebih,
});
let sesiAktif = SESI.UTAMA;
let baris = BARIS();
function pasang() {
  db().panggilan.length = 0;
  db().handler = (q, v) => {
    if (q.includes("from sesi_login")) return [sesiAktif];
    if (q.includes("select * from penerima where id")) return [baris];
    if (q.includes("from rumah_ibadah")) return [{ kecamatan: "MEDAN SELAYANG", kelurahan: "TANJUNG SARI", alamat: "JL A", nama: "GEREJA D" }].filter((r) => r.nama === v[0]);
    if (q.includes("from wilayah")) return [{ ada: 1 }];
    return [];
  };
}
const token = (() => { let n = 0; return () => "token-fmt-" + (++n); })();
const edit = async (teks, peran = "UTAMA") => {
  sesiAktif = SESI[peran]; pasang();
  return await penerima.editDataPenerimaInti(token(), 1, { teks, berkas: {}, idFolderBerkas: "" }, { bolehPindahTempat: true });
};
const adaTulis = () => db().panggilan.some((p) => p.teks.startsWith("UNSAFE update "));

const NIK_SALAH = [
  ["17 digit (kasus nyata)", "99900000000000012"],
  ["15 digit", "999000000000001"],
  ["ada huruf", "99900000000000AB"],
  ["ada spasi di tengah", "9990 000000000001"],
  ["kosong", ""],
  ["tanda baca", "9990-000000000001"],
];
for (const peran of ["UTAMA", "KECAMATAN"]) {
  for (const [nama, nik] of NIK_SALAH) {
    test(`[${peran}] NIK ${nama} ditolak sebelum menulis apa pun`, async () => {
      baris = BARIS();
      const h = await edit({ 2: nik }, peran);
      assert.equal(h.sukses, false, JSON.stringify(h));
      assert.match(h.pesan, /NIK harus 16 digit angka/);
      assert.equal(adaTulis(), false, "tidak ada penulisan");
    });
  }
}

test("NIK 16 digit yang benar tetap bisa diubah (dan spasi di tepi dibuang)", async () => {
  baris = BARIS();
  const h = await edit({ 2: "  9990000000000002 " });
  assert.equal(h.sukses, true, JSON.stringify(h));
  const p = db().panggilan.find((x) => x.teks.startsWith("UNSAFE update penerima set"));
  assert.ok(p && p.nilai.includes("9990000000000002"), "NIK baru tersimpan tanpa spasi");
});

const REK_SALAH = [
  ["13 digit", "9990000000001"],
  ["15 digit", "999000000000011"],
  ["ada huruf", "9990000000000A"],
  ["kosong", ""],
  ["dengan spasi", "9990 00000000 1"],
];
for (const peran of ["UTAMA", "KECAMATAN"]) {
  for (const [nama, rek] of REK_SALAH) {
    test(`[${peran}] nomor rekening ${nama} ditolak sebelum menulis apa pun`, async () => {
      baris = BARIS();
      const h = await edit({ 13: rek }, peran);
      assert.equal(h.sukses, false, JSON.stringify(h));
      assert.match(h.pesan, /Nomor rekening harus 14 digit angka/);
      assert.equal(adaTulis(), false, "tidak ada penulisan");
    });
  }
}

test("nomor rekening 14 digit yang benar tetap bisa diubah", async () => {
  baris = BARIS();
  const h = await edit({ 13: "99900000000002" });
  assert.equal(h.sukses, true, JSON.stringify(h));
});

test("DATA LAMA YANG SALAH tidak menghalangi edit kolom lain (hanya nilai yang BERUBAH diperiksa)", async () => {
  baris = BARIS({ nik: "99900000000000012", nomor_rekening: "123" });          // data warisan: NIK 17 digit, rekening pendek
  const h = await edit({ 1: "warga satu baru" });
  assert.equal(h.sukses, true, JSON.stringify(h));
  // NIK/rekening dikirim ulang tanpa perubahan (layar hanya mengirim yang berubah, tetapi server tetap tidak boleh menolak)
  const h2 = await edit({ 2: "99900000000000012", 13: "123", 1: "warga satu lagi" });
  assert.equal(h2.sukses, true, JSON.stringify(h2));
});

test("data lama NIK 17 digit BISA diperbaiki ke 16 digit lewat Edit", async () => {
  baris = BARIS({ nik: "99900000000000012" });
  const h = await edit({ 2: "9990000000000001" });
  assert.equal(h.sukses, true, JSON.stringify(h));
});
