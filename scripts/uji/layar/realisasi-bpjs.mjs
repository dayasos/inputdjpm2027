// Realisasi BPJS TK di layar (server TIRUAN yang memakai aturan pencocokan ASLI realisasiBpjsCocok.ts + berkas .xls/.xlsx SUNGGUHAN dari SheetJS).
// Rencana: plans/plan-realisasi-bpjs.md (B3). Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*"). Data KARANGAN (NIK 9990..., WARGA ...).
// Jalankan:  node scripts/uji/layar/realisasi-bpjs.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), node_modules (junction), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cocokkanBpjs, periksaMasukanBpjs, ringkasanBpjs, rekapBpjs } from "../../../supabase/functions/api/_shared/realisasiBpjsCocok.ts";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9358;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1300,1100", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const panggilan = []; const semuaAksi = [];
let peran = "UTAMA";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

// ---- server tiruan
const nik = (n) => "99900000000" + String(n).padStart(5, "0");
const dat = (n, nama, layanan, lain = {}) => ({ id: 100 + n, nik: nik(n), nama, layanan, kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", umur: 40, status: "AKTIF", tglStatus: null, ...lain });
const MASTER = [
  dat(1, "WARGA SATU", "BILAL JENAZAH"), dat(2, "WARGA DUA", "IMAM MASJID"),
  dat(3, "WARGA TIGA", "BILAL JENAZAH", { status: "MENINGGAL DUNIA", tglStatus: "2027-09-10" }),   // nonaktif sejak SEBELUM 1 Oktober -> tidak dibayar
  dat(4, "WARGA EMPAT", "IMAM MASJID", { umur: 70 }),                                                // tidak diusulkan, AKTIF -> dibayar
];
const usul = (n, nama, layanan) => ({ nik: nik(n), dataDetailId: 100 + n, nama, layanan, kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", umur: 40, jumlahPotongan: 16800 });
const USULAN = [usul(1, "WARGA SATU", "BILAL JENAZAH"), usul(2, "WARGA DUA", "IMAM MASJID"), usul(3, "WARGA TIGA", "BILAL JENAZAH"), { ...usul(5, "WARGA LIMA", "IMAM MASJID"), dataDetailId: null, statusSekarang: "AKTIF" }];
const NIK_2026 = new Set([nik(6)]);
const AWAL = { OKTOBER: "2027-10-01", NOVEMBER: "2027-11-01" };
let usulanAda = true;
let rekapBasi = false;    // tiruan: rekap berasal dari isi bulan yang berbeda (diganti di sela permintaan unduh)
let gantiDiSela = false;   // tiruan: bulan itu diganti admin lain tepat sesudah halaman 1 diambil
const simpanan = new Map();   // BULAN -> { kepala, baris, ringkasan }
const lambat = new Map();
const HALAMAN_TIRUAN = 2;     // halaman server tiruan kecil agar perulangan beberapa halaman ikut teruji
const tanda = (x) => x.catatanBpjs.split("; ").some((s) => s !== "" && !s.startsWith("Usia:"));
const perlu = (x) => !x.dibayar || x.hasil === "TIDAK DIUSULKAN" || x.gandaDiBerkas || x.namaBerbeda || tanda(x) || x.totalIuran !== 16800 || x.keterangan !== "";
function olah(bulan, daftar) {
  const m = periksaMasukanBpjs(daftar); if (m.pesan) return { galat: { sukses: false, pesan: m.pesan } };
  const baris = cocokkanBpjs(m.daftar, usulanAda ? USULAN : [], MASTER, NIK_2026, AWAL[bulan] || "2027-10-01");
  return { baris, ringkasan: ringkasanBpjs(baris, usulanAda ? USULAN : [], usulanAda) };
}
const tanpaId = (k) => (k ? { ...k } : null);
function jawab(a, argsMentah) {
  const args = argsMentah.slice(1); // argumen pertama = token sesi
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (/RealisasiDjpm$/.test(a)) return { sukses: true, tahun: 2027, bulan: "OKTOBER", daftar: [], layananData: [], layanan: [], daftarPembayaranAda: false };
  if (!/RealisasiBpjs$/.test(a)) return { sukses: true };
  panggilan.push({ a, args });
  const bulan = args[0];
  if (a === "pratinjauRealisasiBpjs") {
    const h = olah(bulan, args[1]); if (h.galat) return h.galat;
    const p = h.baris.filter(perlu);
    const k = simpanan.get(bulan);
    return { sukses: true, tahun: 2027, bulan, ringkasan: h.ringkasan, perluDiperiksa: p, jumlahPerluDiperiksa: p.length, sudahAda: tanpaId(k && k.kepala), daftarPembayaranAda: usulanAda, daftarPembayaranPer: usulanAda ? "2027-10-02T03:04:00Z" : null };
  }
  if (a === "simpanRealisasiBpjs") {
    const [, nama, wadah, daftar, ganti] = args;
    const h = olah(bulan, daftar); if (h.galat) return h.galat;
    const ada = simpanan.get(bulan);
    if (ada && ganti !== true) return { sukses: false, perluKonfirmasi: true, sudahAda: tanpaId(ada.kepala), pesan: "sudah ada" };
    const baris = h.baris.map(({ keterangan, dataDetailId, ...sisa }) => sisa);
    const r = h.ringkasan;
    simpanan.set(bulan, { kepala: { namaBerkas: nama, nomorWadah: wadah, jumlahBaris: baris.length, totalIuran: r.totalInvoice.rupiah, totalDibayar: r.dibayar.rupiah, dibuatOleh: "petugas", dibuatAt: "2027-11-24T01:00:00Z" }, baris, ringkasan: r });
    return { sukses: true, bulan, ringkasan: r, pesan: "Realisasi BPJS TK bulan " + bulan + " tersimpan (" + baris.length + " baris)." };
  }
  if (a === "daftarRealisasiBpjs") {
    const daftar = [...simpanan].map(([b, v]) => {
      const r = v.ringkasan;
      return { bulan: b, namaBerkas: v.kepala.namaBerkas, nomorWadah: v.kepala.nomorWadah, dibuatOleh: "petugas", dibuatAt: v.kepala.dibuatAt, jumlahBaris: v.kepala.jumlahBaris,
        totalInvoice: r.totalInvoice, dibayar: r.dibayar, diusulkan: r.diusulkan, tidakDiusulkan: r.tidakDiusulkan,
        tidakDibayarkan: { orang: r.tidakDibayarkan.orang, rupiah: r.tidakDibayarkan.rupiah, tidakAda: r.tidakDibayarkan.tidakAda.orang, tidakAdaAdaDi2026: r.tidakDibayarkan.tidakAda.adaDi2026, nonaktif: r.tidakDibayarkan.nonaktif.orang },
        diusulkanTidakDitagih: r.diusulkanTidakDitagih, gandaDiBerkas: r.gandaDiBerkas };
    });
    return { sukses: true, tahun: 2027, daftar };
  }
  if (a === "ambilRealisasiBpjs") {
    const v = simpanan.get(bulan); if (!v) return { sukses: false, pesan: "Realisasi BPJS TK bulan " + bulan + " belum ada." };
    const hal = typeof args[1] === "number" ? args[1] : 1;
    if (gantiDiSela && hal === 2) { gantiDiSela = false; return { sukses: true, tahun: 2027, bulan, kepala: { ...v.kepala, dibuatAt: "2027-11-24T09:00:00Z" }, baris: v.baris.slice(2, 4), halaman: 2, totalHalaman: Math.ceil(v.baris.length / HALAMAN_TIRUAN), barisPerHalaman: HALAMAN_TIRUAN }; }
    return { sukses: true, tahun: 2027, bulan, kepala: v.kepala, baris: v.baris.slice((hal - 1) * HALAMAN_TIRUAN, hal * HALAMAN_TIRUAN), halaman: hal, totalHalaman: Math.ceil(v.baris.length / HALAMAN_TIRUAN), barisPerHalaman: HALAMAN_TIRUAN };
  }
  if (a === "hapusRealisasiBpjs") { const ada = simpanan.delete(bulan); return { sukses: ada, pesan: ada ? "Realisasi BPJS TK bulan " + bulan + " dihapus." : "tidak ditemukan" }; }
  if (a === "rekapRealisasiBpjs") {
    const v = simpanan.get(bulan); if (!v) return { sukses: false, pesan: "Realisasi BPJS TK bulan " + bulan + " belum ada." };
    const h = rekapBpjs(v.baris, usulanAda ? USULAN : [], args[1] || "");
    if (rekapBasi) { rekapBasi = false; h.ringkas = { ...h.ringkas, totalInvoice: { orang: h.ringkas.totalInvoice.orang + 1, rupiah: h.ringkas.totalInvoice.rupiah + 16800 } }; }
    return { sukses: true, tahun: 2027, bulan, daftarPembayaranAda: usulanAda, daftarPembayaranPer: usulanAda ? "2027-10-02T03:04:00Z" : null, ...h };
  }
  return { sukses: false, pesan: "aksi tak dikenal" };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (!/supabase\.co|\/api\//.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let a = "?", args = []; try { const b = JSON.parse(p.request.postData || "{}"); a = b.action; args = b.args || []; } catch { /* abaikan */ }
  semuaAksi.push(a);
  const hasil = jawab(a, args);
  if (lambat.has(a)) { const ms = lambat.get(a); lambat.delete(a); await tidur(ms); }
  await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [...CORS, { name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ result: hasil })).toString("base64") });
}
function kirim(method, params = {}) { return new Promise((r) => { const i = ++id; tunggu.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }); }
async function sambung() {
  for (let i = 0; i < 40; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch { /* tunggu */ } await tidur(250); }
  const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && tunggu.has(m.id)) { tunggu.get(m.id)(m); tunggu.delete(m.id); }
    else if (m.method === "Fetch.requestPaused") dialihkan(m.params);
    else if (m.method === "Runtime.exceptionThrown") galatJs.push(((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text || "").slice(0, 200));
  };
}
async function js(ekspresi) {
  const m = await kirim("Runtime.evaluate", { expression: ekspresi, returnByValue: true, awaitPromise: true });
  if (m.result.exceptionDetails) throw new Error("JS galat: " + JSON.stringify(m.result.exceptionDetails).slice(0, 300));
  return m.result.result.value;
}
async function tungguSampai(ekspresi, label, maks = 60) { for (let i = 0; i < maks; i++) { if (await js(ekspresi).catch(() => false)) return true; await tidur(250); } throw new Error("Timeout menunggu: " + label); }
let gagal = 0;
function cek(nama, kondisi, rinci = "") { console.log((kondisi ? "LULUS  " : "GAGAL  ") + nama + (kondisi ? "" : "  -> " + rinci)); if (!kondisi) gagal++; }
const foto = async (nama) => { await tidur(600); const s = await kirim("Page.captureScreenshot", { format: "png" }); const f = path.join(os.tmpdir(), nama); fs.writeFileSync(f, Buffer.from(s.result.data, "base64")); console.log("  foto: " + f); };
const tampil = (idEl) => js(`(() => { const e = document.getElementById(${JSON.stringify(idEl)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`);
const klik = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const teks = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
const klikTombolTeks = (dalam, t) => js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(dalam + " button")})].find((x) => x.textContent.trim() === ${JSON.stringify(t)}); if (!b) return false; b.click(); return true; })()`);
const klikTombolBulan = (dalam, t, bulan) => js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(dalam + " button")})].find((x) => x.textContent.trim() === ${JSON.stringify(t)} && x.dataset.bulan === ${JSON.stringify(bulan)}); if (!b) return false; b.click(); return true; })()`);
const barisTeks = (sel) => js(`[...document.querySelectorAll(${JSON.stringify(sel + ' tr')})].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()).join(' ')).join(' ## ')`);
const dialogTampil = () => js("!document.getElementById('modal-konfirmasi-universal').classList.contains('hidden')");
const warna = (idEl) => js("getComputedStyle(document.getElementById('" + idEl + "')).backgroundColor");
const rgb = (x) => (x.match(/\d+/g) || []).map(Number);
const biruMuda = (x) => { const [r, g, b] = rgb(x); return b > r + 80 && g > r + 40; };   // cyan: hijau & biru tinggi, merah rendah
const aksiDipanggil = (a) => panggilan.filter((p) => p.a === a).length;

const JUDUL = ["Jenis", "NIK", "Nama Lengkap", "Jenis Pekerjaan", "Bulan Program", "Paket", "Upah", "Iuran JHT", "Iuran JKK", "Iuran JKM", "Total Iuran",
  "Autodebit", "Aktif di NPW", "Tagihan di NPW", "Meninggal Dunia", "Klaim JKK/JKM (Meninggal)", "Terdaftar KUR", "Usia"];
const bar = (n, nama, lain = {}) => { const b = ["MUTASI_UPAH", nik(n), nama, "P031", "1", "JKM, JKK", "1000000", "0", "10000", "6800", "16800", "", "", "", "", "", "", ""]; for (const [k, v] of Object.entries(lain)) b[Number(k)] = v; return b; };

/**
 * Susun berkas invoice SUNGGUHAN di browser (SheetJS yang sudah dimuat layar) lalu pasang ke input berkas (seperti pengguna memilih berkas).
 * berkas: [{ nama, baris: [[...]], jenis: 'biff8'|'xlsx' }]
 */
async function pilihBerkas(berkas) {
  await js(`(async () => {
    const dt = new DataTransfer();
    for (const b of ${JSON.stringify(berkas)}) {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(b.baris), 'Detail Iuran Wadah');
      const u8 = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: b.jenis || 'biff8' }));
      dt.items.add(new File([u8], b.nama));
    }
    const inp = document.getElementById('bpjs-berkas'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true; })()`);
}
const atur = (idEl, nilai) => js(`(() => { const s = document.getElementById(${JSON.stringify(idEl)}); s.value = ${JSON.stringify(nilai)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const proses = async () => { await klik("#bpjs-proses"); await tungguSampai("!document.getElementById('bpjs-proses').disabled", "proses selesai"); await tidur(400); };
const FILE_A = { nama: "DETIL_IURAN_WADAH_99999999_000.xls", baris: [JUDUL, bar(1, "WARGA SATU"), bar(2, "<img src=x onerror=window.__kena=1>"), bar(3, "WARGA TIGA")] };
const FILE_B = { nama: "DETIL_IURAN_WADAH_99999999_001.xlsx", jenis: "xlsx", baris: [JUDUL, bar(4, "WARGA EMPAT", { 17: "70 tahun 1 bulan 2 hari", 14: "30/09/2027" }), bar(6, "WARGA ENAM")] };

async function masuk(p) {
  peran = p;
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: ${JSON.stringify(p)}, kecamatan: '', userId: '' })); true`);
  await kirim("Page.reload");
  await tungguSampai("document.readyState==='complete' && !!document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima");
  await tidur(2500);
}

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*/api/*" }] });

  await masuk("UTAMA");
  await klik("#tab-tools"); await tidur(800);
  cek("Sebelum sub-tab BPJS dibuka: SheetJS, pembaca invoice, dan layar BPJS BELUM dimuat; belum ada permintaan Realisasi BPJS", await js("!window.XLSX && !window.djpmRealisasiBpjsBaca && !window.djpmRealisasiBpjs") && semuaAksi.every((a) => !/RealisasiBpjs$/.test(a)), JSON.stringify(semuaAksi.filter((a) => /Realisasi/.test(a))));
  await klik("#tools-tab-realisasi");
  await tungguSampai("!!document.getElementById('realisasi-proses')", "layar DJPM dimuat");
  cek("  membuka tab Realisasi (sub-tab DJPM) tidak memuat SheetJS maupun layar BPJS", await js("!window.XLSX && !window.djpmRealisasiBpjs") && semuaAksi.every((a) => !/RealisasiBpjs$/.test(a)));

  // ---- sub-tab BPJS TK
  await klik("#realisasi-sub-bpjs");
  await tungguSampai("!!document.getElementById('bpjs-proses') && /belum diimport/.test(document.getElementById('bpjs-daftar').textContent)", "layar BPJS dimuat");
  await tidur(500);
  cek("Klik sub-tab BPJS TK: layar dimuat, halaman DJPM tersembunyi, warna cyan aktif", await tampil("bpjs-proses") && !(await tampil("realisasi-halaman-djpm")) && biruMuda(await warna("realisasi-sub-bpjs")) && await js("document.getElementById('realisasi-sub-bpjs').getAttribute('aria-pressed') === 'true'"));
  cek("  SheetJS 0.20.3 + pembaca + layar termuat tepat sekali", await js("window.XLSX && XLSX.version === '0.20.3' && !!window.djpmRealisasiBpjsBaca && document.querySelectorAll('script[src*=\"xlsx.full\"]').length === 1 && document.querySelectorAll('script[src*=\"app-realisasi-bpjs\"]').length === 1 && document.querySelectorAll('#bpjs-proses').length === 1"));
  cek("  kartu import: bulan, berkas (.xls,.xlsx, boleh banyak), Proses, Reset", await tampil("bpjs-bulan") && await tampil("bpjs-berkas") && await tampil("bpjs-proses") && await tampil("bpjs-reset") && await js("document.getElementById('bpjs-berkas').multiple && document.getElementById('bpjs-berkas').accept === '.xls,.xlsx'"));
  cek("  daftar tersimpan: 12 bulan, semua 'belum diimport'", (await js("document.querySelectorAll('#bpjs-daftar tbody tr').length")) === 12 && (await js("[...document.querySelectorAll('#bpjs-daftar tbody tr')].every((tr) => /belum diimport/.test(tr.textContent))")), await barisTeks("#bpjs-daftar"));
  cek("  rekap bulan yang belum diimport: pesan 'belum ada', tanpa galat", /belum ada/.test(await teks("#bpjs-rekap")), await teks("#bpjs-rekap"));
  cek("  tidak ada lagi tulisan 'menyusul'", !/menyusul/.test(await teks("#realisasi-isi-bpjs")));
  await foto("bpjs_kosong.png");

  // ---- validasi sebelum proses
  await klik("#bpjs-proses");
  cek("Proses tanpa berkas: pesan, tanpa permintaan pratinjau", /Pilih berkas invoice/.test(await teks("#toast-container")) && aksiDipanggil("pratinjauRealisasiBpjs") === 0, await teks("#toast-container"));

  // ---- berkas tak terbaca: pesan jelas, tidak ada yang dikirim
  await atur("bpjs-bulan", "OKTOBER");
  await pilihBerkas([{ nama: "bukan-invoice.xls", baris: [["Judul laporan"], ["tanpa kolom NIK"]] }]);
  await proses();
  cek("Berkas bukan invoice: pesan galat dari pembaca, TIDAK ada permintaan pratinjau, tombol pulih", (await teks("#toast-container")).length > 0 && aksiDipanggil("pratinjauRealisasiBpjs") === 0 && !(await tampil("bpjs-hasil")), await teks("#toast-container"));
  await js("document.getElementById('toast-container').textContent = ''; true");
  await pilihBerkas([{ nama: "rusak.xls", baris: [JUDUL, bar(1, "WARGA SATU", { 0: "x" }).map((v, i) => (i === 1 ? "123" : v))] }]);
  await proses();
  cek("Berkas dengan NIK rusak: pesan menyebut nomor baris, tanpa NIK/nama, tidak dikirim ke server", /baris/i.test(await teks("#toast-container")) && aksiDipanggil("pratinjauRealisasiBpjs") === 0, await teks("#toast-container"));

  // ---- pratinjau dua berkas (.xls + .xlsx) sekaligus
  await pilihBerkas([FILE_A, FILE_B]);
  await proses();
  const kotak = await js("[...document.querySelectorAll('#bpjs-ringkasan > div')].map((d) => [...d.children].map((c) => c.textContent).join(' ')).join(' | ')");
  cek("Pratinjau 2 berkas digabung: total invoice 5 baris Rp84.000 (5 orang)", /Total invoice \(5 baris\) 5 orang · Rp 84\.000/.test(kotak), kotak);
  cek("  Diusulkan 3 orang Rp50.400 | Tidak diusulkan 1 orang Rp16.800 | Dibayar 3 orang Rp50.400", /Diusulkan 3 orang · Rp 50\.400/.test(kotak) && /Tidak diusulkan 1 orang · Rp 16\.800/.test(kotak) && /Dibayar 3 orang · Rp 50\.400/.test(kotak), kotak);
  cek("  Tidak dibayarkan 2 orang Rp33.600 | Diusulkan tidak ditagih 1 orang Rp16.800", /Tidak dibayarkan 2 orang · Rp 33\.600/.test(kotak) && /Diusulkan, tidak ditagih 1 orang · Rp 16\.800/.test(kotak), kotak);
  const pink = await teks("#bpjs-tidak-dibayar");
  cek("  pemberitahuan TIDAK DIBAYARKAN mencolok: 2 peserta Rp33.600, rincian 1 tidak ada di 2027 (ada di 2026) + 1 bukan AKTIF, tidak menghalangi Simpan",
    !!pink && /Tidak dibayarkan: 2 peserta · Rp 33\.600/.test(pink) && /1 peserta di invoice tidak ada di data penerima 2027 \(1 di antaranya ada di data 2026\)/.test(pink) && /1 peserta berstatus bukan AKTIF/.test(pink) && /tidak menghalangi Simpan/.test(pink) && await js("document.getElementById('bpjs-tidak-dibayar').classList.contains('border-rose-400')") && await js("!document.getElementById('bpjs-simpan').disabled"), pink);
  const peringatan = await js("[...document.querySelectorAll('.bpjs-peringatan')].map((p) => p.textContent).join(' || ')");
  cek("  peringatan: kecocokan rendah 60%, 2 berkas digabung, diusulkan tidak ditagih; TIDAK ada peringatan 'sudah ada'/'wadah berbeda'/'daftar belum dibuat'",
    /Hanya 60% baris invoice/.test(peringatan) && /2 berkas digabung/.test(peringatan) && /1 orang ada di daftar Pembayaran BPJS bulan OKTOBER tetapi TIDAK ditagih/.test(peringatan) && !/sudah ada/.test(peringatan) && !/nomor wadah yang berbeda/.test(peringatan) && !/belum dibuat/.test(peringatan), peringatan);
  const isiPeriksa = await barisTeks("#bpjs-isi");
  cek("  tabel 'Perlu diperiksa': WARGA TIGA (tidak dibayar), WARGA EMPAT (tidak diusulkan), WARGA ENAM (tidak ada di 2027, ada di 2026); WARGA SATU/DUA tidak tampil kecuali ditandai",
    /WARGA TIGA .*MENINGGAL DUNIA|status di data 2027: MENINGGAL DUNIA sejak 2027-09-10/.test(isiPeriksa) && /WARGA EMPAT/.test(isiPeriksa) && /TIDAK ADA DI 2027/.test(isiPeriksa) && /tidak ada di data 2027 \(ada di data 2026\)/.test(isiPeriksa) && !/WARGA SATU/.test(isiPeriksa), isiPeriksa);
  cek("  baris bertanda dari BPJS (Meninggal Dunia) menampilkan tanda itu di keterangan dan peringatan menghitungnya", /WARGA EMPAT.*BPJS: Meninggal Dunia/.test(isiPeriksa) && /1 baris bertanda dari BPJS TK/.test(peringatan), isiPeriksa + " || " + peringatan);
  cek("  isi invoice tampil sebagai TEKS (tidak dieksekusi)", (await js("window.__kena")) === undefined && (await js("document.querySelectorAll('#bpjs-hasil img').length")) === 0);
  cek("  kolom tabel sesuai rencana (12 kolom); kolom DIBAYAR: nama-beda YA, WARGA TIGA TIDAK, WARGA EMPAT YA, WARGA ENAM TIDAK (invoice pertama baris ke-2 ikut karena nama berbeda)", (await js("[...document.querySelectorAll('#bpjs-hasil thead th')].map((t) => t.textContent).join('|')")) === "NO|NIK|NAMA DI INVOICE|NAMA DI DATA|LAYANAN|KECAMATAN|KELURAHAN|UMUR|TOTAL IURAN|HASIL|DIBAYAR|KETERANGAN" && (await js("[...document.querySelectorAll('#bpjs-isi tr')].map((tr) => tr.children[2].textContent + '=' + tr.children[10].textContent).join('|')")) === "<img src=x onerror=window.__kena=1>=YA|WARGA TIGA=TIDAK|WARGA EMPAT=YA|WARGA ENAM=TIDAK", await js("[...document.querySelectorAll('#bpjs-isi tr')].map((tr) => tr.children[2].textContent + '=' + tr.children[10].textContent).join('|')"));
  cek("  pratinjau TIDAK menyimpan", aksiDipanggil("simpanRealisasiBpjs") === 0 && simpanan.size === 0);
  const kirimPratinjau = panggilan.filter((p) => p.a === "pratinjauRealisasiBpjs").pop();
  cek("  yang dikirim ke server: bulan + 5 baris berurutan [nik, nama, ...10 kolom] gabungan kedua berkas", kirimPratinjau.args[0] === "OKTOBER" && kirimPratinjau.args[1].length === 5 && kirimPratinjau.args[1].map((b) => b[0]).join() === [1, 2, 3, 4, 6].map(nik).join() && /^Meninggal Dunia: .*; Usia: 70 tahun 1 bulan 2 hari$|^Usia: 70 tahun 1 bulan 2 hari; Meninggal Dunia: /.test(kirimPratinjau.args[1][3][9]) && kirimPratinjau.args[1].every((b) => b.length === 10), JSON.stringify(kirimPratinjau.args[1][3]));
  await foto("bpjs_pratinjau.png");

  // ---- simpan
  await klik("#bpjs-simpan");
  await tungguSampai("/tersimpan/.test(document.getElementById('toast-container').textContent)", "toast berhasil simpan");
  await tidur(700);
  const kirimSimpan = panggilan.filter((p) => p.a === "simpanRealisasiBpjs").pop();
  cek("Simpan: permintaan membawa bulan, nama kedua berkas, nomor wadah (digit), 5 baris, tanpa 'ganti'", !!kirimSimpan && kirimSimpan.args[0] === "OKTOBER" && /_000\.xls \+ .*_001\.xlsx/.test(kirimSimpan.args[1]) && kirimSimpan.args[2] === "99999999" && kirimSimpan.args[3].length === 5 && kirimSimpan.args[4] !== true, JSON.stringify(kirimSimpan && kirimSimpan.args.slice(0, 3)));
  cek("  sukses: pratinjau hilang, berkas dikosongkan", !(await tampil("bpjs-hasil")) && (await js("document.getElementById('bpjs-berkas').value")) === "");
  const barisOkt = await js("[...document.querySelectorAll('#bpjs-daftar tbody tr')].find((tr) => /^OKTOBER/.test(tr.textContent.trim())).textContent.replace(/\\s+/g, ' ')");
  cek("  daftar tersimpan baris OKTOBER: total 5 orang Rp84.000, dibayar 3 orang Rp50.400, tidak dibayarkan 2 orang Rp33.600, berkas + wadah, pengunggah", /5 orang · Rp 84\.000/.test(barisOkt) && /3 orang · Rp 50\.400/.test(barisOkt) && /2 orang · Rp 33\.600/.test(barisOkt) && /wadah 99999999/.test(barisOkt) && /petugas/.test(barisOkt) && /Lihat/.test(barisOkt) && /Hapus/.test(barisOkt), barisOkt);
  cek("  11 bulan lain tetap 'belum diimport'", (await js("[...document.querySelectorAll('#bpjs-daftar tbody tr')].filter((tr) => /belum diimport/.test(tr.textContent)).length")) === 11);

  // ---- rekap
  const rek = await js("[...document.querySelectorAll('#bpjs-rekap-ringkas > div')].map((d) => [...d.children].map((c) => c.textContent).join(' ')).join(' | ')");
  cek("Rekap bulan: total invoice Rp84.000 | tidak dibayarkan Rp33.600 | dibayar Rp50.400 | potongan usulan 4 orang Rp67.200 | selisih -Rp16.800",
    /Total invoice 5 orang · Rp 84\.000/.test(rek) && /Tidak dibayarkan 2 orang · Rp 33\.600/.test(rek) && /Dibayar ke BPJS TK 3 orang · Rp 50\.400/.test(rek) && /4 orang · Rp 67\.200/.test(rek) && /-Rp 16\.800/.test(rek), rek);
  cek("  rekap menyebut waktu daftar Pembayaran yang dipakai dan catatan usia 65+", /Usulan = daftar Pembayaran BPJS per 2 Okt 2027/.test(await teks("#bpjs-rekap")) && /65 tahun ke atas/.test(await teks("#bpjs-rekap")), await teks("#bpjs-rekap"));
  const tabRekap = await barisTeks("#bpjs-rekap table");
  cek("  tabel rekap per layanan: BILAL JENAZAH (usulan 2, dibayar 1) dan IMAM MASJID (usulan 2, dibayar 2); tombol Rincian bila ada selisih", /BILAL JENAZAH 2 \/ Rp 33\.600 1 \/ Rp 16\.800/.test(tabRekap) && /IMAM MASJID 2 \/ Rp 33\.600 2 \/ Rp 33\.600/.test(tabRekap) && !!(await js("[...document.querySelectorAll('#bpjs-rekap button')].find((b) => b.textContent.trim() === 'Rincian')")), tabRekap);
  await klikTombolTeks("#bpjs-rekap", "Rincian");
  await tungguSampai("/Rincian /.test(document.getElementById('bpjs-rincian').textContent)", "rincian");
  const rinci = await teks("#bpjs-rincian");
  cek("  rincian dua arah memuat daftar usulan tidak ditagih atau ditagih tidak diusulkan", /Diusulkan tetapi tidak ditagih \(\d+\)/.test(rinci) && /Ditagih tetapi tidak diusulkan \(\d+\)/.test(rinci), rinci);
  await klikTombolTeks("#bpjs-rekap", "Rincian"); // sama; tidak boleh menggandakan isi
  await tidur(500);
  cek("  klik Rincian ulang tidak menggandakan isi", (await js("document.querySelectorAll('#bpjs-rincian h4').length")) === 1);
  await foto("bpjs_tersimpan.png");

  // ---- lihat (server tiruan membagi 2 baris per halaman -> 3 halaman diambil berurutan)
  const sebelumAmbil = aksiDipanggil("ambilRealisasiBpjs");
  await klikTombolBulan("#bpjs-daftar", "Lihat", "OKTOBER");
  await tungguSampai("!!document.getElementById('bpjs-lihat-isi') && document.querySelectorAll('#bpjs-lihat-isi tr').length > 0", "lihat tersimpan");
  cek("Lihat: semua halaman server diambil berurutan (3 halaman) dan 5 baris tampil", aksiDipanggil("ambilRealisasiBpjs") - sebelumAmbil === 3 && (await js("document.querySelectorAll('#bpjs-lihat-isi tr').length")) === 5 && /5 dari 5 baris/.test(await teks("#bpjs-lihat-info")), String(aksiDipanggil("ambilRealisasiBpjs") - sebelumAmbil) + " | " + await teks("#bpjs-lihat-info"));
  cek("  keterangan berkas memuat nama berkas, wadah, jumlah baris, total invoice, dibayar", /_000\.xls/.test(await teks(".bpjs-keterangan-berkas")) && /wadah 99999999/.test(await teks(".bpjs-keterangan-berkas")) && /5 baris/.test(await teks(".bpjs-keterangan-berkas")) && /Rp 84\.000/.test(await teks(".bpjs-keterangan-berkas")) && /Rp 50\.400/.test(await teks(".bpjs-keterangan-berkas")), await teks(".bpjs-keterangan-berkas"));
  cek("  tanpa tombol Simpan; keterangan baris tersimpan disusun dari kolom (tidak ada di data 2027 / status MENINGGAL DUNIA sejak)", (await js("!document.getElementById('bpjs-simpan')")) && /tidak ada di data 2027 \(ada di data 2026\)/.test(await teks("#bpjs-lihat-isi")) && /status di data 2027: MENINGGAL DUNIA sejak 27-09-10|status di data 2027: MENINGGAL DUNIA sejak 10-09-2027/.test(await teks("#bpjs-lihat-isi")), await teks("#bpjs-lihat-isi"));
  cek("  keterangan baris tersimpan memuat tanda BPJS (Meninggal Dunia)", /BPJS: Meninggal Dunia/.test(await teks("#bpjs-lihat-isi")), await teks("#bpjs-lihat-isi"));
  await atur("bpjs-saring", "TIDAK DIBAYAR");
  cek("  saringan 'Tidak dibayarkan': 2 baris (WARGA TIGA dan peserta tidak ada di 2027)", (await js("document.querySelectorAll('#bpjs-lihat-isi tr').length")) === 2 && /2 dari 5 baris/.test(await teks("#bpjs-lihat-info")), await teks("#bpjs-lihat-info"));
  await atur("bpjs-saring", "DIBAYAR");
  cek("  saringan 'Dibayar': 3 baris", (await js("document.querySelectorAll('#bpjs-lihat-isi tr').length")) === 3);
  await atur("bpjs-saring", "");
  await js(`(() => { const c = document.getElementById('bpjs-cari'); c.value = ${JSON.stringify(nik(4))}; c.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  cek("  cari NIK: 1 baris (WARGA EMPAT, umur 70)", (await js("document.querySelectorAll('#bpjs-lihat-isi tr').length")) === 1 && /WARGA EMPAT/.test(await teks("#bpjs-lihat-isi")) && /70/.test(await teks("#bpjs-lihat-isi")), await teks("#bpjs-lihat-isi"));
  await js(`(() => { const c = document.getElementById('bpjs-cari'); c.value = 'warga dua'; c.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  cek("  cari nama (huruf kecil): 1 baris; isi invoice berupa tag tampil sebagai teks", (await js("document.querySelectorAll('#bpjs-lihat-isi tr').length")) === 1 && /<img src=x onerror=window.__kena=1>/.test(await teks("#bpjs-lihat-isi")) && (await js("window.__kena")) === undefined && (await js("document.querySelectorAll('#bpjs-lihat-isi img').length")) === 0);
  await js(`(() => { const c = document.getElementById('bpjs-cari'); c.value = ''; c.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await foto("bpjs_lihat.png");
  await klik("#bpjs-lihat-tutup");
  cek("  Tutup: tampilan Lihat dikosongkan", (await js("document.getElementById('bpjs-lihat').textContent")) === "");

  // ---- Unduh Excel (B4)
  cek("Penyusun Excel BPJS TIDAK dimuat sebelum tombol Unduh Excel diklik", await js("!window.djpmRealisasiBpjsExcel"));
  await js("window.__unduhan = []; window.__namaUnduh = ''; const asli = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__unduhan.push(b); return asli(b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__namaUnduh = this.download; return; } return HTMLElement.prototype.click.call(this); }; true");
  const sebelumUnduh = panggilan.length;
  await klikTombolBulan("#bpjs-daftar", "Unduh Excel", "OKTOBER");
  await tungguSampai("window.__unduhan.length > 0 && !!window.__namaUnduh", "unduhan Excel BPJS", 80);
  const xl = await js(`(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await window.__unduhan.at(-1).arrayBuffer());
    const lembar = (n) => { const w = wb.getWorksheet(n); const r = []; w.eachRow((row) => r.push(row.values.slice(1).map((v) => (v && typeof v === 'object' && v.richText ? v.richText.map((p) => p.text).join('') : v)))); return r; };
    return { nama: window.__namaUnduh, lembar: wb.worksheets.map((w) => w.name), bayar: lembar('BPJS TK Bayar'), tidak: lembar('Tidak Dibayarkan'), tagih: lembar('Diusulkan Tidak Ditagih') }; })()`);
  cek("Unduh Excel: nama berkas dan 6 lembar", xl.nama === "Realisasi BPJS TK OKTOBER 2027.xlsx" && xl.lembar.join("|") === "BPJS TK Bayar|Tidak Dibayarkan|Rekap per Layanan|Ditagih Tidak Diusulkan|Diusulkan Tidak Ditagih|Catatan BPJS", xl.nama + " " + xl.lembar.join("|"));
  cek("  BPJS TK Bayar: judul kolom lama di baris 1, 3 peserta dibayar urut invoice (NIK 1, 2, 4), nama penerima, NIK teks", JSON.stringify(xl.bayar) === JSON.stringify([["NO", "NAMA", "NIK", "LAYANAN", "KECAMATAN", "KELURAHAN"], [1, "WARGA SATU", nik(1), "BILAL JENAZAH", "MEDAN SELAYANG", "ASAM KUMBANG"], [2, "WARGA DUA", nik(2), "IMAM MASJID", "MEDAN SELAYANG", "ASAM KUMBANG"], [3, "WARGA EMPAT", nik(4), "IMAM MASJID", "MEDAN SELAYANG", "ASAM KUMBANG"]]), JSON.stringify(xl.bayar));
  cek("  Tidak Dibayarkan: WARGA TIGA (MENINGGAL DUNIA sejak 10-09-2027) dan WARGA ENAM (tidak ada di 2027, ada di 2026) + jumlah Rp33.600", /WARGA TIGA.*MENINGGAL DUNIA sejak 10-09-2027/.test(JSON.stringify(xl.tidak)) && /WARGA ENAM.*Tidak ada di data 2027 \(ada di data 2026\)/.test(JSON.stringify(xl.tidak)) && /JUMLAH \(2 peserta\)",[^\]]*33600/.test(JSON.stringify(xl.tidak)), JSON.stringify(xl.tidak));
  cek("  Diusulkan Tidak Ditagih memuat WARGA LIMA (dari rekap semua layanan)", /WARGA LIMA/.test(JSON.stringify(xl.tagih)), JSON.stringify(xl.tagih));
  const mintaUnduh = panggilan.slice(sebelumUnduh).map((p) => p.a + ":" + JSON.stringify(p.args.slice(0, 2)));
  cek("  yang diminta: semua halaman ambil (3) + rekap '*' untuk bulan itu, tanpa simpan/hapus; tombol pulih; toast sukses", mintaUnduh.filter((m) => /^ambil/.test(m)).length === 3 && mintaUnduh.includes('rekapRealisasiBpjs:["OKTOBER","*"]') && !mintaUnduh.some((m) => /simpan|hapus/.test(m)) && await js("[...document.querySelectorAll('#bpjs-daftar button')].every((b) => !b.disabled)") && /diunduh/.test(await teks("#toast-container")), mintaUnduh.join(","));
  const nUnduh = await js("window.__unduhan.length");
  await js("document.getElementById('toast-container').textContent = ''; true");
  rekapBasi = true;
  await klikTombolBulan("#bpjs-daftar", "Unduh Excel", "OKTOBER");
  await tungguSampai("/baru saja diganti/.test(document.getElementById('toast-container').textContent)", "pesan rekap basi");
  cek("  rekap dan baris dari isi bulan berbeda (diganti di sela): TIDAK ada berkas terunduh, pesan jelas, tombol pulih", (await js("window.__unduhan.length")) === nUnduh && await js("[...document.querySelectorAll('#bpjs-daftar button')].every((b) => !b.disabled)"), await teks("#toast-container"));

  // ---- ganti (bulan yang sama): peringatan + dialog
  await pilihBerkas([FILE_A]);
  await proses();
  cek("Berkas untuk bulan yang sudah ada: peringatan 'sudah ada ... menggantinya'", /Realisasi BPJS TK bulan OKTOBER sudah ada \(5 baris, berkas .*Menyimpan akan menggantinya/.test(await js("[...document.querySelectorAll('.bpjs-peringatan')].map((p) => p.textContent).join(' || ')")), await teks("#bpjs-hasil"));
  // Lihat saat pratinjau terbuka: pratinjau TIDAK boleh hilang (Lihat punya nomor permintaan sendiri).
  await klikTombolBulan("#bpjs-daftar", "Lihat", "OKTOBER");
  await tungguSampai("!!document.getElementById('bpjs-lihat-isi') && document.querySelectorAll('#bpjs-lihat-isi tr').length === 5", "lihat saat pratinjau terbuka");
  cek("Lihat saat pratinjau terbuka: pratinjau dan tombol Simpan tetap ada", await tampil("bpjs-hasil") && await js("!!document.getElementById('bpjs-simpan') && !document.getElementById('bpjs-simpan').disabled"));
  await js("document.getElementById('toast-container').textContent = ''; true");
  gantiDiSela = true;
  await klikTombolBulan("#bpjs-daftar", "Lihat", "OKTOBER");
  await tungguSampai("/baru saja diganti/.test(document.getElementById('toast-container').textContent)", "pesan diganti di sela halaman");
  cek("Lihat: bulan itu diganti admin lain di sela halaman -> pesan 'baru saja diganti', isi campuran TIDAK digambar (tabel lama tetap 5 baris), tombol Lihat pulih", (await js("document.querySelectorAll('#bpjs-lihat-isi tr').length")) === 5 && await js("[...document.querySelectorAll('#bpjs-daftar button')].every((b) => !b.disabled)") && await tampil("bpjs-hasil"), await teks("#toast-container"));
  await klik("#bpjs-simpan"); await tidur(500);
  cek("Simpan penggantian: dialog 'Ganti Realisasi BPJS TK OKTOBER?' menyebut jumlah baris", await dialogTampil() && /Ganti Realisasi BPJS TK OKTOBER/.test(await teks("#modal-konfirm-judul")) && /5 baris/.test(await teks("#modal-konfirm-pesan")));
  const sebelumSimpan = aksiDipanggil("simpanRealisasiBpjs");
  await klik("#modal-konfirm-btn-batal"); await tidur(500);
  cek("  Batal: tidak ada permintaan simpan, data lama tetap (5 baris)", aksiDipanggil("simpanRealisasiBpjs") === sebelumSimpan && simpanan.get("OKTOBER").baris.length === 5);
  await klik("#bpjs-simpan"); await tidur(500);
  await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  Ya, ganti: permintaan membawa ganti=true; data diganti (3 baris)", panggilan.filter((x) => x.a === "simpanRealisasiBpjs").pop().args[4] === true && simpanan.get("OKTOBER").baris.length === 3);
  cek("  Lihat bulan yang baru saja diganti dikosongkan (isi lamanya sudah tidak berlaku)", (await js("document.getElementById('bpjs-lihat').textContent")) === "");

  // ---- ganti terjadi di sela: pratinjau tanpa 'sudah ada', lalu bulan terisi oleh admin lain
  simpanan.delete("NOVEMBER");
  await atur("bpjs-bulan", "NOVEMBER");
  await pilihBerkas([FILE_A]);
  await proses();
  simpanan.set("NOVEMBER", { kepala: { namaBerkas: "lain.xls", nomorWadah: "", jumlahBaris: 7, totalIuran: 1, totalDibayar: 1, dibuatOleh: "admin lain", dibuatAt: "2027-11-24T02:00:00Z" }, baris: [], ringkasan: simpanan.get("OKTOBER").ringkasan });
  await klik("#bpjs-simpan"); await tidur(900);
  cek("Bulan terisi oleh admin lain sesudah pratinjau: server minta konfirmasi -> dialog Ganti muncul (tidak menimpa diam-diam)", await dialogTampil() && /sudah ada \(7 baris, berkas lain\.xls\)/.test(await teks("#modal-konfirm-pesan")), await teks("#modal-konfirm-pesan"));
  await klik("#modal-konfirm-btn-batal"); await tidur(500);
  simpanan.delete("NOVEMBER");
  await klik("#bpjs-reset"); await atur("bpjs-bulan", "OKTOBER");

  // ---- daftar Pembayaran BPJS belum dibuat
  usulanAda = false;
  await pilihBerkas([FILE_A, FILE_B]);
  await proses();
  cek("Daftar Pembayaran BPJS belum dibuat: peringatan jelas, tidak ada peringatan kecocokan rendah", /Daftar Pembayaran BPJS bulan OKTOBER belum dibuat/.test(await js("[...document.querySelectorAll('.bpjs-peringatan')].map((p) => p.textContent).join(' || ')")) && !/Hanya \d+% baris/.test(await teks("#bpjs-hasil")));
  usulanAda = true;
  await klik("#bpjs-reset"); await tidur(300);
  cek("Reset: pratinjau dan berkas dikosongkan, data tersimpan tetap", !(await tampil("bpjs-hasil")) && (await js("document.getElementById('bpjs-berkas').value")) === "" && simpanan.has("OKTOBER"));

  // ---- hapus
  await klikTombolBulan("#bpjs-daftar", "Hapus", "OKTOBER"); await tidur(500);
  cek("Hapus: dialog bahaya menyebut bulan; Batal = tetap ada", await dialogTampil() && /Hapus Realisasi BPJS TK OKTOBER/.test(await teks("#modal-konfirm-judul")) && (await klik("#modal-konfirm-btn-batal")) && simpanan.has("OKTOBER"));
  await klikTombolBulan("#bpjs-daftar", "Hapus", "OKTOBER"); await tidur(500); await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  Ya, hapus: realisasi hilang, daftar kembali 'belum diimport' (12 bulan)", !simpanan.has("OKTOBER") && (await js("[...document.querySelectorAll('#bpjs-daftar tbody tr')].filter((tr) => /belum diimport/.test(tr.textContent)).length")) === 12);

  // ---- keluar akun saat memproses: hasil tidak boleh muncul
  lambat.set("pratinjauRealisasiBpjs", 1500);
  await pilihBerkas([FILE_A]);
  await klik("#bpjs-proses"); await tidur(500);
  await js("document.documentElement.classList.remove('is-logged-in'); true");
  await tidur(2500);
  cek("Keluar akun saat memproses: layar dikosongkan, hasil dari jawaban terlambat TIDAK digambar, tidak ada galat", (await js("document.getElementById('realisasi-isi-bpjs').textContent")) === "" && !(await tampil("bpjs-hasil")) && galatJs.length === 0, JSON.stringify(galatJs));
  await js("document.documentElement.classList.add('is-logged-in'); true");

  // ---- masuk lagi ke sub-tab BPJS: bangun ulang dari nol
  await klik("#tab-tools"); await klik("#tools-tab-realisasi"); await klik("#realisasi-sub-bpjs");
  await tungguSampai("!!document.getElementById('bpjs-proses')", "layar BPJS dibangun ulang");
  cek("Masuk lagi: layar BPJS dibangun ulang, kosong, tanpa sisa data lama", (await js("document.querySelectorAll('#bpjs-proses').length")) === 1 && !(await tampil("bpjs-hasil")) && (await js("document.getElementById('bpjs-berkas').value")) === "");

  // ---- DJPM dan Pembayaran tetap berfungsi
  await klik("#realisasi-sub-djpm");
  cek("Kembali ke sub-tab DJPM: layar DJPM utuh, halaman BPJS tersembunyi", await tampil("realisasi-proses") && !(await tampil("bpjs-proses")));
  await klik("#tools-tab-pembayaran");
  cek("Tab Pembayaran tetap berfungsi", await tampil("tools-select-bulan") && !(await tampil("tools-halaman-realisasi")));

  // ---- ponsel
  await klik("#tools-tab-realisasi"); await klik("#realisasi-sub-bpjs"); await tidur(800);
  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await tidur(600);
  cek("Ponsel 375px: halaman Realisasi BPJS TK tidak melebar", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("bpjs_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // ---- peran lain: tidak ada bilah tab, tidak ada pustaka, tidak ada permintaan
  for (const p of ["KECAMATAN", "GURU MAGHRIB MENGAJI", "MUI", "VERIFIKATOR"]) {
    semuaAksi.length = 0;
    await masuk(p);
    cek(`Peran ${p}: SheetJS, pembaca invoice, dan layar BPJS TIDAK dimuat; tanpa permintaan Realisasi`, await js("!document.getElementById('tools-tab-nav') && !window.XLSX && !window.djpmRealisasiBpjs && !window.djpmRealisasiBpjsBaca && !window.djpmRealisasiBpjsExcel") && semuaAksi.every((a) => !/Realisasi/.test(a)), JSON.stringify(semuaAksi));
  }

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
