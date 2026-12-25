// Realisasi BPJS TK: aturan pencocokan invoice ke data penerima (modul MURNI supabase/functions/api/_shared/realisasiBpjsCocok.ts).
// Rencana: plans/plan-realisasi-bpjs.md (4.3, 5, 6.2, 7). Data KARANGAN (NIK 9990..., nama WARGA ...).
// Jalankan: node --test scripts/uji/realisasi-bpjs-cocok.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { muatServer } from "./_harness-server.mjs";

const C = await muatServer("supabase/functions/api/_shared/realisasiBpjsCocok.ts");
const nik = (n) => "99900000000" + String(n).padStart(5, "0");

/** Satu baris invoice berbentuk masukan server (larik 10 elemen). */
const inv = (n, nama = "WARGA " + n, lain = {}) => [nik(n), nama, "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, ""].map((v, i) => (lain[i] !== undefined ? lain[i] : v));
const masukan = (...baris) => C.periksaMasukanBpjs(baris).daftar;
const usul = (n, lain = {}) => ({ nik: nik(n), dataDetailId: 100 + n, nama: "WARGA " + n, layanan: "BILAL JENAZAH", kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", umur: 40, jumlahPotongan: 16800, ...lain });
const dat = (n, lain = {}) => ({ id: 100 + n, nik: nik(n), nama: "WARGA " + n, layanan: "BILAL JENAZAH", kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", umur: 40, status: "AKTIF", tglStatus: null, ...lain });
const AWAL = "2027-01-01";
const cocok = (daftar, usulan, data, nik2026 = [], awal = AWAL) => C.cocokkanBpjs(daftar, usulan, data, nik2026, awal);

test("masukan: larik 10 elemen; NIK teks tepat 16 digit; iuran bilangan bulat; total = JHT+JKK+JKM; galat menyebut nomor baris TANPA NIK/nama", () => {
  const ok = C.periksaMasukanBpjs([inv(1, "  A   B ")]);
  assert.deepEqual(ok.daftar[0], { nik: nik(1), nama: "A B", kode: "P031", paket: "JKM, JKK", bulanProgram: 1, jht: 0, jkk: 10000, jkm: 6800, total: 16800, catatan: "" });
  const salah = (daftar) => C.periksaMasukanBpjs(daftar).pesan;
  assert.match(salah([]), /tidak berisi/);
  assert.match(salah("x"), /tidak berisi/);
  assert.match(salah(Array.from({ length: 25001 }, () => inv(1))), /maksimal 25\.000/);
  assert.match(salah([inv(1), "bukan larik"]), /ke-2: bentuk baris tidak dikenal/);
  assert.match(salah([inv(1).slice(0, 9)]), /ke-1: bentuk baris tidak dikenal/);
  for (const n of [1271000000000001, "123", "9990000000000X01", nik(1) + "0", ""]) assert.match(salah([inv(1, "A", { 0: n })]), /ke-1: NIK harus berupa teks tepat 16 digit/, String(n));
  assert.match(salah([inv(1, "A", { 1: 5 })]), /nama harus berupa teks/);
  assert.match(salah([inv(1, "A".repeat(151))]), /nama terlalu panjang/);
  assert.match(salah([inv(1, "A", { 2: "K".repeat(21) })]), /kode pekerjaan terlalu panjang/);
  assert.match(salah([inv(1, "A", { 3: "P".repeat(61) })]), /paket terlalu panjang/);
  assert.match(salah([inv(1, "A", { 9: "C".repeat(301) })]), /catatan terlalu panjang/);
  for (const v of [0, 25, 1.5, "1", null]) assert.match(salah([inv(1, "A", { 4: v })]), /bulan program harus bilangan bulat 1 sampai 24/, String(v));
  for (const [i, label] of [[5, "Iuran JHT"], [6, "Iuran JKK"], [7, "Iuran JKM"]]) {
    for (const v of [-1, 1.5, "100", null, 10000001, NaN]) assert.match(salah([inv(1, "A", { [i]: v })]), new RegExp(label + " harus bilangan bulat"), `${label} ${v}`);
  }
  for (const v of [0, -5, 1.5, "16800", 10000001]) assert.match(salah([inv(1, "A", { 8: v })]), /Total Iuran harus bilangan bulat/, String(v));
  assert.match(salah([inv(1, "A", { 8: 16801 })]), /ke-1: Total Iuran tidak sama dengan Iuran JHT \+ JKK \+ JKM/);
  const p = salah([inv(1, "NAMA RAHASIA", { 8: 16801 })]);
  assert.doesNotMatch(p, /9990|RAHASIA/);
  // JHT terisi masuk hitungan
  assert.equal(C.periksaMasukanBpjs([inv(1, "A", { 5: 5000, 8: 21800 })]).daftar[0].total, 21800);
});

test("AKTIF = status mengandung 'AKTIF' dan tidak mengandung 'TIDAK' (sama dengan Tarik Data Pembayaran); semua kode status laporan lain = bukan AKTIF", () => {
  for (const s of ["AKTIF", "aktif", " Aktif "]) assert.equal(C.statusAktif(s), true, s);
  for (const s of ["TIDAK AKTIF", "SUDAH TIDAK AKTIF", "MENINGGAL DUNIA", "MENGUNDURKAN DIRI", "PERGANTIAN PENGURUS", "ASN/P3K", "LAINNYA",
    "HASIL MONEV TAHUN 2027", "TIDAK MENYERAHKAN LAPORAN KEGIATAN SEMESTER", "", null, undefined]) assert.equal(C.statusAktif(s), false, String(s));
});

test("awalBulan: tanggal 1 bulan invoice; bulan/tahun tak dikenal -> kosong", () => {
  assert.equal(C.awalBulan(2027, "JANUARI"), "2027-01-01");
  assert.equal(C.awalBulan(2027, "desember "), "2027-12-01");
  assert.equal(C.awalBulan(2027, "MEI"), "2027-05-01");
  assert.equal(C.awalBulan(2027, "JANUARY"), "");
  assert.equal(C.awalBulan(1, "MEI"), "");
  assert.equal(C.awalBulan(2027.5, "MEI"), "");
  assert.deepEqual(C.BULAN_BPJS.length, 12);
});

test("BR6: urutan DIUSULKAN -> TIDAK DIUSULKAN -> TIDAK ADA DI 2027; layanan/wilayah DIUSULKAN dari daftar usulan, TIDAK DIUSULKAN dari data 2027; TIDAK ADA tidak membawa data siapa pun", () => {
  const h = cocok(masukan(inv(1), inv(2), inv(3)),
    [usul(1, { layanan: "IMAM MASJID", kecamatan: "KEC USUL", kelurahan: "KEL USUL" })],
    [dat(1, { layanan: "BILAL JENAZAH", kecamatan: "KEC DATA" }), dat(2, { layanan: "KHATIB JUMAT", kecamatan: "KEC DUA", kelurahan: "KEL DUA" })]);
  assert.deepEqual(h.map((x) => [x.urutan, x.hasil, x.dibayar]), [[1, "DIUSULKAN", true], [2, "TIDAK DIUSULKAN", true], [3, "TIDAK ADA DI 2027", false]]);
  assert.deepEqual([h[0].layanan, h[0].kecamatan, h[0].kelurahan, h[0].dataDetailId], ["IMAM MASJID", "KEC USUL", "KEL USUL", 101]);
  assert.deepEqual([h[1].layanan, h[1].kecamatan, h[1].kelurahan, h[1].dataDetailId], ["KHATIB JUMAT", "KEC DUA", "KEL DUA", 102]);
  for (const k of ["nama", "layanan", "kecamatan", "kelurahan", "statusData"]) assert.equal(h[2][k], "", k);
  assert.equal(h[2].dataDetailId, null);
  assert.equal(h[2].umur, null);
  assert.equal(h[2].tglStatus, null);
  assert.equal(h[2].namaBerbeda, false);
  assert.equal(h[2].namaBpjs, "WARGA 3");
});

test("BR5/BR11: rupiah = Total Iuran invoice (bukan 16.800 tetap); nama = nama PENERIMA, nama invoice disimpan terpisah", () => {
  const [a, b] = cocok(masukan(inv(1, "NAMA DI BPJS", { 5: 5000, 8: 21800 }), inv(2)), [usul(1, { nama: "NAMA PENERIMA" }), usul(2)], [dat(1), dat(2)]);
  assert.deepEqual([a.totalIuran, a.iuranJht, a.nama, a.namaBpjs, a.namaBerbeda], [21800, 5000, "NAMA PENERIMA", "NAMA DI BPJS", true]);
  assert.deepEqual([b.totalIuran, b.namaBerbeda], [16800, false]);
  // TIDAK DIUSULKAN: nama dari data 2027
  const [c] = cocok(masukan(inv(3, "BPJS TIGA")), [], [dat(3, { nama: "KTP TIGA" })]);
  assert.deepEqual([c.hasil, c.nama, c.namaBpjs, c.namaBerbeda], ["TIDAK DIUSULKAN", "KTP TIGA", "BPJS TIGA", true]);
});

test("nama berbeda: perbedaan huruf besar/kecil, titik, koma, tanda strip, spasi ganda, petik TIDAK dihitung beda", () => {
  const [a, b] = cocok(masukan(inv(1, "h maruf  amin"), inv(2, "ANI B.")), [usul(1, { nama: "H. MA'RUF AMIN" }), usul(2, { nama: "ANI B" })], [dat(1), dat(2)]);
  assert.equal(a.namaBerbeda, false);
  assert.equal(b.namaBerbeda, false);
});

test("P3: TIDAK ADA DI 2027 tidak dibayar; ditandai 'ada di data 2026' bila NIK ada di data tahun lalu (larik atau Set)", () => {
  const d = masukan(inv(1), inv(2));
  for (const n2026 of [[nik(2)], new Set([nik(2)])]) {
    const h = cocok(d, [], [], n2026);
    assert.deepEqual(h.map((x) => [x.hasil, x.dibayar, x.adaDi2026]), [["TIDAK ADA DI 2027", false, false], ["TIDAK ADA DI 2027", false, true]]);
    assert.match(h[1].keterangan, /ada di data 2026/);
    assert.doesNotMatch(h[0].keterangan, /2026/);
  }
  // ada di 2026 tetapi juga ada di 2027 -> bukan TIDAK ADA, tanda tidak dipasang
  const [x] = cocok(masukan(inv(5)), [], [dat(5)], [nik(5)]);
  assert.deepEqual([x.hasil, x.adaDi2026], ["TIDAK DIUSULKAN", false]);
});

test("DIUSULKAN tetapi datanya sudah tidak ada di data 2027 -> TIDAK ADA DI 2027 (tidak dibayar) dengan keterangan khusus", () => {
  const [h] = cocok(masukan(inv(1)), [usul(1)], []);
  assert.deepEqual([h.hasil, h.dibayar, h.dataDetailId, h.layanan], ["TIDAK ADA DI 2027", false, null, ""]);
  assert.match(h.keterangan, /ada di daftar Pembayaran BPJS tetapi data penerimanya sudah tidak ada/);
});

test("P6: status data 2027 bukan AKTIF = TIDAK dibayar (semua kode status), baik DIUSULKAN maupun TIDAK DIUSULKAN; tanpa tanggal = tidak dibayar", () => {
  const status = ["MENINGGAL DUNIA", "MENGUNDURKAN DIRI", "SUDAH TIDAK AKTIF", "PERGANTIAN PENGURUS", "ASN/P3K", "LAINNYA", "HASIL MONEV TAHUN 2027", "TIDAK MENYERAHKAN LAPORAN KEGIATAN SEMESTER"];
  for (const [i, s] of status.entries()) {
    const n = i + 1;
    const [dua, empat] = [cocok(masukan(inv(n)), [usul(n)], [dat(n, { status: s })])[0], cocok(masukan(inv(n)), [], [dat(n, { status: s, tglStatus: "2026-12-10" })])[0]];
    assert.deepEqual([dua.hasil, dua.dibayar, dua.statusData, dua.tglStatus], ["DIUSULKAN", false, s, null], s);
    assert.match(dua.keterangan, new RegExp("status di data 2027: " + s.replace(/[/]/g, "\\/") + " \\(tanpa tanggal\\)"), s);
    assert.deepEqual([empat.hasil, empat.dibayar, empat.tglStatus], ["TIDAK DIUSULKAN", false, "2026-12-10"], s);
  }
});

test("P6a(b): status dinilai pada AWAL bulan invoice: nonaktif SEBELUM tanggal 1 = tidak dibayar; tepat tanggal 1 atau sesudahnya (dalam/sesudah bulan itu) = tetap dibayar dengan status ditampilkan", () => {
  const nilai = (status, tgl, awal) => cocok(masukan(inv(1)), [usul(1)], [dat(1, { status, tglStatus: tgl })], [], awal)[0];
  const a = nilai("MENINGGAL DUNIA", "2026-12-31", "2027-01-01");
  assert.deepEqual([a.dibayar, a.tglStatus], [false, "2026-12-31"]);
  assert.match(a.keterangan, /MENINGGAL DUNIA sejak 2026-12-31/);
  const b = nilai("MENINGGAL DUNIA", "2027-01-01", "2027-01-01");   // tepat tanggal 1: aktif pada awal bulan
  assert.deepEqual([b.dibayar, b.tglStatus], [true, "2027-01-01"]);
  assert.match(b.keterangan, /masih dibayar: aktif pada awal bulan invoice/);
  assert.equal(nilai("SUDAH TIDAK AKTIF", "2027-01-17", "2027-01-01").dibayar, true);     // dalam bulan invoice
  assert.equal(nilai("SUDAH TIDAK AKTIF", "2027-03-05", "2027-01-01").dibayar, true);     // sesudah bulan invoice (invoice Januari diimpor Maret)
  assert.equal(nilai("MENGUNDURKAN DIRI", "2027-01-31", "2027-02-01").dibayar, false);    // invoice Februari: sudah nonaktif sejak sebelum 1 Feb
  assert.equal(nilai("MENGUNDURKAN DIRI", "2027-02-01", "2027-02-01").dibayar, true);
  assert.equal(nilai("MENGUNDURKAN DIRI", null, "2027-02-01").dibayar, false);            // tanpa tanggal = tidak dibayar
  // AKTIF: tanggal diabaikan sama sekali (tgl_status AKTIF = waktu baris dibuat) dan tidak disimpan
  const aktif = nilai("AKTIF", "2026-10-01", "2027-01-01");
  assert.deepEqual([aktif.dibayar, aktif.tglStatus, aktif.keterangan], [true, null, ""]);
  assert.equal(nilai("AKTIF", "2099-01-01", "2027-01-01").dibayar, true);
});

test("BR2: usia >= 65 TIDAK dipersoalkan: dibayar, tanpa tanda/keterangan, umur tersimpan sebagai keterangan", () => {
  const [h] = cocok(masukan(inv(1, "A", { 9: "Usia: 65 tahun 2 bulan 10 hari" })), [usul(1, { umur: 40 })], [dat(1, { umur: 66 })]);
  assert.deepEqual([h.hasil, h.dibayar, h.umur, h.keterangan], ["DIUSULKAN", true, 66, ""]);
  const r = C.ringkasanBpjs([h], [usul(1)], true);
  assert.equal(r.bertandaBpjs, 0);   // "Usia" saja bukan tanda BPJS yang perlu diperiksa
});

test("BR10: NIK ganda di invoice ditandai pada SEMUA barisnya dan semuanya tetap dihitung", () => {
  const h = cocok(masukan(inv(1), inv(2), inv(1, "WARGA 1 LAGI")), [usul(1), usul(2)], [dat(1), dat(2)]);
  assert.deepEqual(h.map((x) => x.gandaDiBerkas), [true, false, true]);
  assert.deepEqual(h.map((x) => x.dibayar), [true, true, true]);
  const r = C.ringkasanBpjs(h, [usul(1), usul(2)], true);
  assert.deepEqual(r.dibayar, { orang: 3, rupiah: 50400 });
  assert.equal(r.gandaDiBerkas, 2);
});

test("NIK ganda di data penerima: dipilih yang id-nya = data_detail_id usulan; selain itu yang AKTIF; lalu id terkecil; ditandai di keterangan", () => {
  const dua = [dat(1, { id: 7, status: "SUDAH TIDAK AKTIF" }), dat(1, { id: 2, status: "LAINNYA" }), dat(1, { id: 9, status: "AKTIF" }), dat(1, { id: 3, status: "AKTIF" })];
  const [a] = cocok(masukan(inv(1)), [usul(1, { dataDetailId: 7 })], dua);
  assert.equal(a.dataDetailId, 7);
  assert.match(a.keterangan, /NIK ganda di data penerima/);
  const [b] = cocok(masukan(inv(1)), [usul(1, { dataDetailId: 999 })], dua);   // id usulan tidak ada -> aktif, id terkecil
  assert.equal(b.dataDetailId, 3);
  assert.equal(b.dibayar, true);
  const [c] = cocok(masukan(inv(1)), [], [dat(1, { id: 8, status: "LAINNYA" }), dat(1, { id: 4, status: "LAINNYA" })]);
  assert.equal(c.dataDetailId, 4);
});

test("data tidak lengkap (nama/layanan/status kosong) tidak dipakai: jadi TIDAK ADA DI 2027 dengan keterangan; usulan tidak lengkap turun ke TIDAK DIUSULKAN", () => {
  for (const lain of [{ nama: "" }, { layanan: " " }, { status: "" }]) {
    const [h] = cocok(masukan(inv(1)), [usul(1)], [dat(1, lain)]);
    assert.deepEqual([h.hasil, h.dibayar, h.dataDetailId], ["TIDAK ADA DI 2027", false, null], JSON.stringify(lain));
    assert.match(h.keterangan, /data penerima tidak lengkap/);
  }
  const [turun] = cocok(masukan(inv(1)), [usul(1, { layanan: "" })], [dat(1, { layanan: "GURU SEKOLAH MINGGU" })]);
  assert.deepEqual([turun.hasil, turun.layanan], ["TIDAK DIUSULKAN", "GURU SEKOLAH MINGGU"]);
  const [turun2] = cocok(masukan(inv(1)), [usul(1, { nama: "" })], [dat(1)]);
  assert.equal(turun2.hasil, "TIDAK DIUSULKAN");
});

test("umur: dari data 2027 sekarang; bila kosong, dari daftar usulan; selain itu kosong (tanpa melanggar batasan database)", () => {
  assert.equal(cocok(masukan(inv(1)), [usul(1, { umur: 40 })], [dat(1, { umur: 51.9 })])[0].umur, 51);
  assert.equal(cocok(masukan(inv(1)), [usul(1, { umur: 40 })], [dat(1, { umur: null })])[0].umur, 40);
  assert.equal(cocok(masukan(inv(1)), [], [dat(1, { umur: null })])[0].umur, null);
});

test("ringkasan: orang & rupiah per hasil, dibayar, tidak dibayarkan (tidak ada di 2027 + 2026, nonaktif), diusulkan-tidak-ditagih, kecocokan, iuran bukan standar, bertanda BPJS", () => {
  const usulan = [usul(1), usul(2), usul(3), usul(4), usul(8, { jumlahPotongan: 16800 }), usul(9, { jumlahPotongan: 6800 })];
  const data = [dat(1), dat(2), dat(3, { status: "MENINGGAL DUNIA", tglStatus: "2026-11-01" }), dat(4), dat(5), dat(6, { status: "LAINNYA", tglStatus: null })];
  const invoice = masukan(inv(1), inv(2), inv(3), inv(4, "X", { 5: 5000, 8: 21800, 9: "Meninggal Dunia: Y" }), inv(5), inv(6), inv(7), inv(7, "TUJUH LAGI"));
  const h = cocok(invoice, usulan, data, [nik(7)]);
  const r = C.ringkasanBpjs(h, usulan, true);
  assert.equal(r.jumlahBaris, 8);
  assert.deepEqual(r.totalInvoice, { orang: 8, rupiah: 16800 * 7 + 21800 });
  assert.deepEqual(r.diusulkan, { orang: 4, rupiah: 16800 * 3 + 21800 });     // 1,2,3,4
  assert.deepEqual(r.tidakDiusulkan, { orang: 2, rupiah: 33600 });            // 5,6
  assert.deepEqual(r.tidakAda, { orang: 2, rupiah: 33600 });                  // 7 dua kali
  assert.deepEqual(r.dibayar, { orang: 4, rupiah: 16800 * 3 + 21800 - 16800 + 16800 });   // 1,2,4,5 -> 16800+16800+21800+16800
  assert.deepEqual(r.tidakDibayarkan.nonaktif, { orang: 2, rupiah: 33600 });  // 3 dan 6
  assert.equal(r.tidakDibayarkan.tidakAda.adaDi2026, 2);
  assert.deepEqual([r.tidakDibayarkan.orang, r.tidakDibayarkan.rupiah], [4, 67200]);
  // dibayar + tidak dibayarkan = total invoice
  assert.equal(r.dibayar.rupiah + r.tidakDibayarkan.rupiah, r.totalInvoice.rupiah);
  assert.equal(r.dibayar.orang + r.tidakDibayarkan.orang, r.jumlahBaris);
  assert.deepEqual(r.diusulkanTidakDitagih, { orang: 2, rupiah: 23600 });     // usulan 8 dan 9 tidak ditagih
  assert.equal(r.persenCocok, 50);
  assert.equal(r.kecocokanRendah, true);
  assert.equal(r.bedaIuran, 1);
  assert.equal(r.bertandaBpjs, 1);
  assert.equal(r.gandaDiBerkas, 2);
  assert.equal(r.usulanOrang, 6);
});

test("BR14: kecocokan rendah hanya bila daftar usulan ADA dan DIUSULKAN < 80%; tanpa daftar usulan tidak ada peringatan itu", () => {
  const dua = cocok(masukan(inv(1), inv(2), inv(3), inv(4), inv(5)), [usul(1), usul(2), usul(3), usul(4)], [dat(1), dat(2), dat(3), dat(4), dat(5)]);
  const r80 = C.ringkasanBpjs(dua, [usul(1), usul(2), usul(3), usul(4)], true);
  assert.equal(r80.persenCocok, 80);
  assert.equal(r80.kecocokanRendah, false);          // tepat 80% = cukup
  const rendah = cocok(masukan(inv(1), inv(2), inv(3), inv(4), inv(5)), [usul(1), usul(2), usul(3)], [dat(1), dat(2), dat(3), dat(4), dat(5)]);
  assert.equal(C.ringkasanBpjs(rendah, [usul(1), usul(2), usul(3)], true).kecocokanRendah, true);
  const tanpa = cocok(masukan(inv(1), inv(2)), [], [dat(1), dat(2)]);
  const rt = C.ringkasanBpjs(tanpa, [], false);
  assert.deepEqual([rt.persenCocok, rt.kecocokanRendah, rt.usulanAda], [0, false, false]);
});

test("rekap per layanan: usulan (potongan) vs dibayar (Total Iuran); selisih; diusulkan-tidak-ditagih & ditagih-tidak-diusulkan; baris ringkas BR13; tidak dibayarkan tidak ikut dibayar", () => {
  const L = (l) => ({ layanan: l });
  const usulan = [usul(1), usul(2), usul(3, L("IMAM MASJID")), usul(4, L("IMAM MASJID"))];
  const data = [dat(1), dat(2), dat(3, L("IMAM MASJID")), dat(5, L("IMAM MASJID")), dat(6, { status: "MENINGGAL DUNIA", tglStatus: "2026-01-01" })];
  const h = cocok(masukan(inv(1), inv(2), inv(3), inv(5), inv(6), inv(7)), usulan, data);
  // 1,2 BILAL diusulkan dibayar; 3 IMAM diusulkan dibayar; 5 IMAM tidak diusulkan dibayar; 6 TIDAK DIUSULKAN nonaktif; 7 tidak ada
  const r = C.rekapBpjs(h, [...usulan, usul(8, { layanan: "KHATIB JUMAT", jumlahPotongan: 6800 })], "*");
  const per = Object.fromEntries(r.layanan.map((x) => [x.layanan, x]));
  assert.deepEqual(Object.keys(per).sort(), ["BILAL JENAZAH", "IMAM MASJID", "KHATIB JUMAT"]);
  assert.deepEqual([per["BILAL JENAZAH"].usulan, per["BILAL JENAZAH"].dibayar, per["BILAL JENAZAH"].selisih], [{ orang: 2, rupiah: 33600 }, { orang: 2, rupiah: 33600 }, { orang: 0, rupiah: 0 }]);
  assert.deepEqual([per["IMAM MASJID"].usulan, per["IMAM MASJID"].dibayar, per["IMAM MASJID"].selisih], [{ orang: 2, rupiah: 33600 }, { orang: 2, rupiah: 33600 }, { orang: 0, rupiah: 0 }]);
  assert.equal(per["IMAM MASJID"].diusulkanTidakDitagih, 1);     // usulan 4
  assert.equal(per["IMAM MASJID"].ditagihTidakDiusulkan, 1);     // invoice 5
  assert.equal(per["KHATIB JUMAT"].diusulkanTidakDitagih, 1);
  assert.deepEqual(per["KHATIB JUMAT"].dibayar, { orang: 0, rupiah: 0 });
  assert.deepEqual(per["KHATIB JUMAT"].selisih, { orang: -1, rupiah: -6800 });
  assert.deepEqual(per["IMAM MASJID"].daftarDiusulkanTidakDitagih.map((x) => x.nik), [nik(4)]);
  assert.deepEqual(per["IMAM MASJID"].daftarDitagihTidakDiusulkan.map((x) => [x.nik, x.dibayar]), [[nik(5), true]]);
  // layanan TIDAK DIUSULKAN nonaktif (nik 6, BILAL) ikut daftar ditagih-tidak-diusulkan dengan dibayar=false
  assert.deepEqual(per["BILAL JENAZAH"].daftarDitagihTidakDiusulkan.map((x) => [x.nik, x.dibayar, x.statusData]), [[nik(6), false, "MENINGGAL DUNIA"]]);
  // baris ringkas
  assert.deepEqual(r.ringkas.totalInvoice, { orang: 6, rupiah: 100800 });
  assert.deepEqual(r.ringkas.tidakDibayarkan, { orang: 2, rupiah: 33600 });
  assert.deepEqual(r.ringkas.dibayar, { orang: 4, rupiah: 67200 });
  assert.deepEqual(r.ringkas.potongan, { orang: 5, rupiah: 4 * 16800 + 6800 });
  assert.equal(r.ringkas.selisih, 67200 - (4 * 16800 + 6800));
  assert.equal(r.ringkas.dibayar.rupiah + r.ringkas.tidakDibayarkan.rupiah, r.ringkas.totalInvoice.rupiah);
});

test("rekap: tanpa layananRinci tidak memuat daftar; dengan nama layanan hanya layanan itu (huruf besar/kecil diabaikan)", () => {
  const usulan = [usul(1), usul(3, { layanan: "IMAM MASJID" })];
  const h = cocok(masukan(inv(1)), usulan, [dat(1)]);
  const tanpa = C.rekapBpjs(h, usulan);
  assert.ok(tanpa.layanan.every((x) => x.daftarDiusulkanTidakDitagih === undefined));
  const satu = C.rekapBpjs(h, usulan, "imam  masjid");
  assert.equal(satu.layanan.find((x) => x.layanan === "IMAM MASJID").daftarDiusulkanTidakDitagih.length, 1);
  assert.equal(satu.layanan.find((x) => x.layanan === "BILAL JENAZAH").daftarDiusulkanTidakDitagih, undefined);
});

test("rekap: status data SEKARANG penerima yang diusulkan tetapi tidak ditagih ikut daftar (petunjuk alasan)", () => {
  const usulan = [usul(2, { statusSekarang: "MENINGGAL DUNIA" })];
  const h = cocok(masukan(inv(1)), usulan, [dat(1)]);
  const r = C.rekapBpjs(h, usulan, "*");
  assert.equal(r.layanan.find((x) => x.layanan === "BILAL JENAZAH").daftarDiusulkanTidakDitagih[0].statusSekarang, "MENINGGAL DUNIA");
});

test("TOLOK UKUR CPU (bagian JavaScript murni, pelajaran HTTP 546): periksa + cocokkan + ringkasan + rekap 11.400 baris invoice dengan 11.400 usulan dan 13.000 data < 1,5 detik", () => {
  const daftar = [];
  for (let g = 1; g <= 11400; g++) daftar.push(["9990" + String(g).padStart(12, "0"), "WARGA " + g, "P031", "JKM, JKK", 1, 0, 10000, 6800, 16800, g % 100 === 0 ? "Usia: 65 tahun 2 bulan 10 hari" : ""]);
  const usulan = [];
  for (let g = 1; g <= 11400; g++) usulan.push({ nik: "9990" + String(g).padStart(12, "0"), dataDetailId: g, nama: "WARGA " + g, layanan: "LAYANAN " + (g % 16), kecamatan: "KEC " + (g % 21), kelurahan: "KEL " + (g % 151), umur: 40, jumlahPotongan: 16800 });
  const data = [];
  for (let g = 1; g <= 13000; g++) data.push({ id: g, nik: "9990" + String(g).padStart(12, "0"), nama: "WARGA " + g, layanan: "LAYANAN " + (g % 16), kecamatan: "KEC " + (g % 21), kelurahan: "KEL " + (g % 151), umur: 40, status: "AKTIF", tglStatus: "2026-10-01" });
  const m = performance.now();
  const masuk = C.periksaMasukanBpjs(JSON.parse(JSON.stringify(daftar)));
  const t1 = performance.now() - m;
  const baris = C.cocokkanBpjs(masuk.daftar, usulan, data, [], "2027-01-01");
  const t2 = performance.now() - m - t1;
  const r = C.ringkasanBpjs(baris, usulan, true);
  const rk = C.rekapBpjs(baris, usulan, "*");
  const total = performance.now() - m;
  console.log(`# CPU murni (ms): periksa ${Math.round(t1)}, cocokkan ${Math.round(t2)}, total dengan ringkasan+rekap ${Math.round(total)}`);
  assert.equal(r.dibayar.orang, 11400);
  assert.equal(rk.layanan.length, 16);
  assert.ok(total < 1500, `terlalu lambat: ${total} ms`);
});

test("plan 4.3 'lewat data_detail_id/NIK': NIK invoice ada di daftar usulan tetapi NIK penerima di data 2027 sudah dikoreksi -> dikenali lewat data_detail_id usulan (DIUSULKAN, status dari data itu)", () => {
  const dataBaru = dat(1, { nik: nik(91), status: "AKTIF" });          // id 101, NIK sudah diganti
  const [a] = cocok(masukan(inv(1)), [usul(1)], [dataBaru]);
  assert.deepEqual([a.hasil, a.dibayar, a.dataDetailId, a.nik, a.statusData], ["DIUSULKAN", true, 101, nik(1), "AKTIF"]);
  assert.match(a.keterangan, /NIK di data 2027 sudah berbeda/);
  const [b] = cocok(masukan(inv(1)), [usul(1)], [dat(1, { nik: nik(91), status: "MENINGGAL DUNIA", tglStatus: "2026-05-01" })]);
  assert.deepEqual([b.hasil, b.dibayar], ["DIUSULKAN", false]);
  // id usulan tidak ada di data -> tetap TIDAK ADA DI 2027; tanpa usulan -> tidak ada cadangan
  assert.equal(cocok(masukan(inv(1)), [usul(1, { dataDetailId: 555 })], [dataBaru])[0].hasil, "TIDAK ADA DI 2027");
  assert.equal(cocok(masukan(inv(1)), [usul(1, { dataDetailId: null })], [dataBaru])[0].hasil, "TIDAK ADA DI 2027");
  assert.equal(cocok(masukan(inv(1)), [], [dataBaru])[0].hasil, "TIDAK ADA DI 2027");
  // NIK cocok langsung tetap didahulukan atas cadangan id
  const [c] = cocok(masukan(inv(1)), [usul(1, { dataDetailId: 101 })], [dat(1, { id: 300 }), dat(91, { id: 101 })]);
  assert.equal(c.dataDetailId, 300);
  assert.doesNotMatch(c.keterangan, /sudah berbeda/);
});

test("tagihan ganda NIK lama + NIK baru untuk penerima yang sama: keduanya tetap dihitung (itu yang ditagih) tetapi baris NIK lama diberi peringatan", () => {
  const dataBaru = dat(1, { nik: nik(91) });   // id 101: NIK lama nik(1) dikoreksi menjadi nik(91)
  const h = cocok(masukan(inv(1), inv(91)), [usul(1)], [dataBaru]);
  assert.deepEqual(h.map((x) => [x.hasil, x.dibayar, x.dataDetailId]), [["DIUSULKAN", true, 101], ["TIDAK DIUSULKAN", true, 101]]);
  assert.match(h[0].keterangan, /JUGA ditagih dengan NIK barunya \(periksa tagihan ganda\)/);
  const sendiri = cocok(masukan(inv(1)), [usul(1)], [dataBaru]);
  assert.doesNotMatch(sendiri[0].keterangan, /tagihan ganda/);
});
