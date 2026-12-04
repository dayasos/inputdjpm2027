// Uji: ambilDataDetail mengirim kategori PENGINPUT per baris HANYA ke Admin Utama (UTAMA); peran lain menerima kueri dan bentuk baris yang SAMA
// seperti sebelumnya (tanpa field `penginput`). Plan: plans/plan-cover-saring-penginput.md.
// Menjalankan kode server APA ADANYA (dibundel; tanpa Deno) dengan database tiruan; data KARANGAN.
// Jalankan: npm run uji:data-detail-penginput     (Node 24+)
import test from "node:test";
import assert from "node:assert/strict";
import { db, muatServer } from "./_harness-server.mjs";

const dd = await muatServer("supabase/functions/api/domains/dataDetail.ts");

const SESI = {
  UTAMA: { akun_id: "a1", username: "admin", role: "UTAMA", kecamatan: "", user_id: "ADMIN" },
  KECAMATAN: { akun_id: "a2", username: "kec", role: "KECAMATAN", kecamatan: "MEDAN SELAYANG", user_id: "KECAMATAN MEDAN SELAYANG" },
  KEMENAG: { akun_id: "a3", username: "gmm", role: "GURU MAGHRIB MENGAJI", kecamatan: "", user_id: "GURU MAGHRIB MENGAJI" },
  MUI: { akun_id: "a4", username: "mui", role: "MUI", kecamatan: "", user_id: "MUI KOTA MEDAN" },
  VERIFIKATOR: { akun_id: "a5", username: "verif_andi", role: "VERIFIKATOR", kecamatan: "", user_id: "" },
};

// Baris Data Detail karangan. `penginput_role` = role akun yang menginput (hasil join di server); null = tanpa penginput/akun hilang.
const D = (id, layanan, kec, penginput_role) => ({
  id, nama: "NAMA " + id, nik: "12710101019000" + String(id).padStart(2, "0"), jenis_kelamin: "LAKI-LAKI", tempat_lahir: "MEDAN",
  tanggal_lahir: new Date("1990-01-01T00:00:00Z"), alamat: "JL X", layanan, tempat_tugas: "T", alamat_tugas: "A", kecamatan: kec, kelurahan: "KEL",
  nama_rekening: "R", nomor_rekening: "123", kantor_cabang: "B", no_kontak: "0812", status_bpjs_tk: "TIDAK", umur: 36, status: "AKTIF", tgl_status: null,
  penginput_role,
});
const DATA = [
  D(1, "USTADZ", "MEDAN SELAYANG", "MUI"),
  D(2, "IMAM MASJID", "MEDAN SELAYANG", "KECAMATAN"),
  D(3, "GURU MAGHRIB MENGAJI", "MEDAN SELAYANG", "GURU MAGHRIB MENGAJI"),
  D(4, "PENGURUS GEREJA", "MEDAN MAIMUN", "UTAMA"),
  D(5, "USTADZAH", "MEDAN MAIMUN", null),
  D(6, "BILAL JENAZAH", "MEDAN MAIMUN", "PERAN-ASING"),
];
const KUNCI_LAMA = ["nama", "nik", "jenisKelamin", "tempatLahir", "tanggalLahir", "alamat", "layanan", "tempatTugas", "alamatTugas", "kecamatan", "kelurahan",
  "namaRekening", "nomorRekening", "kantorCabang", "noKontak", "statusBpjsTk", "umur", "status", "tglStatus"];

let sesiAktif = SESI.UTAMA;
function pasang() {
  db().panggilan.length = 0;
  db().handler = (q) => {
    if (q.includes("from sesi_login")) return [sesiAktif];
    if (q.includes("referensi_sk_walikota")) return [{ tanggal_sk: null }];
    if (q.includes("select exists")) return [{ ada: false }];
    if (q.includes("status_verifikasi not in")) return [];
    if (q.includes("from data_detail") && q.includes("order by")) {
      const denganJoin = q.includes("left join akun");
      return DATA.map((r) => { const c = { ...r }; if (!denganJoin) delete c.penginput_role; return c; });
    }
    return [];
  };
}
const token = (() => { let n = 0; return () => "token-pg-" + (++n); })();
async function panggil(peran) {
  sesiAktif = SESI[peran]; pasang();
  const h = await dd.ambilDataDetail(token(), 2027);
  const kueriUtama = db().panggilan.find((p) => p.teks.includes("from data_detail") && p.teks.includes("order by"));
  return { h, kueriUtama: kueriUtama ? kueriUtama.teks : "" };
}

test("UTAMA: semua baris menerima `penginput` sesuai role akun penginputnya; peran tak dikenal / tanpa akun -> kosong", async () => {
  const { h, kueriUtama } = await panggil("UTAMA");
  assert.equal(h.sukses, true, JSON.stringify(h));
  assert.equal(h.rows.length, 6);
  assert.deepEqual(h.rows.map((r) => r.penginput), ["MUI", "KECAMATAN", "KEMENAG", "UTAMA", "", ""]);
  assert.match(kueriUtama, /left join penerima p on p\.id = d\.penerima_id and p\.tahun = d\.tahun/);
  assert.match(kueriUtama, /left join akun a on a\.id = p\.dibuat_oleh_akun_id/);
  for (const r of h.rows) assert.deepEqual(Object.keys(r), [...KUNCI_LAMA, "penginput"], "kunci lama utuh + satu kunci baru di ujung");
});

test("UTAMA: hanya KATEGORI yang dikirim (tidak ada nama/username/role mentah penginput)", async () => {
  const { h } = await panggil("UTAMA");
  const teks = JSON.stringify(h);
  assert.doesNotMatch(teks, /penginput_role|PERAN-ASING|admin|username/i);
  for (const r of h.rows) assert.ok(["MUI", "KECAMATAN", "KEMENAG", "UTAMA", ""].includes(r.penginput));
});

const HARAPAN = {
  KECAMATAN: [1, 2],            // MEDAN SELAYANG, bukan layanan Kemenag
  KEMENAG: [3],                 // hanya layanan GMM
  MUI: [1, 5],                  // hanya Ustadz/Ustadzah
  VERIFIKATOR: [1, 2, 3, 4, 5, 6],
};
for (const peran of Object.keys(HARAPAN)) {
  test(`[${peran}] TIDAK menerima \`penginput\`; kueri tanpa join akun; baris & kunci sama seperti sebelum perubahan`, async () => {
    const { h, kueriUtama } = await panggil(peran);
    assert.equal(h.sukses, true, JSON.stringify(h));
    assert.deepEqual(h.rows.map((r) => Number(r.nama.replace("NAMA ", ""))), HARAPAN[peran]);
    for (const r of h.rows) {
      assert.equal("penginput" in r, false, "tidak boleh ada field penginput");
      assert.deepEqual(Object.keys(r), KUNCI_LAMA);
    }
    assert.doesNotMatch(kueriUtama, /left join|from akun|penginput/i, "jalur lama tidak berubah");
    assert.doesNotMatch(JSON.stringify(h), /penginput/i);
  });
}

test("data tanpa catatan penginput sama sekali (mis. arsip 2026): UTAMA tetap berhasil, semua `penginput` kosong", async () => {
  sesiAktif = SESI.UTAMA; pasang();
  const handlerAsal = db().handler;
  db().handler = (q, v) => {
    const r = handlerAsal(q, v);
    return (q.includes("left join akun") && q.includes("order by")) ? r.map((x) => ({ ...x, penginput_role: null })) : r;
  };
  const h = await dd.ambilDataDetail(token(), 2026);
  assert.equal(h.sukses, true, JSON.stringify(h));
  assert.equal(h.rows.length, 6);
  assert.ok(h.rows.every((r) => r.penginput === ""));
});
