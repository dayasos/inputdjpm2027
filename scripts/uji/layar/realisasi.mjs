// Menu "Pembayaran" bertab + Realisasi DJPM di layar (server TIRUAN yang memakai aturan pencocokan ASLI realisasiCocok.ts). Rencana: plans/plan-realisasi.md (A3).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*"). Data KARANGAN.
// Jalankan:  node scripts/uji/layar/realisasi.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), node_modules (junction), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cocokkanRealisasi, periksaMasukanRealisasi, ringkasanRealisasi } from "../../../supabase/functions/api/_shared/realisasiCocok.ts";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9357;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1300,1100", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const panggilan = []; const semuaAksi = [];
let peran = "UTAMA";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

// ---- server tiruan
const LAYANAN = ["BILAL JENAZAH", "IMAM MASJID"];
const calon = (id, rek, nama, layanan) => ({ id, penerimaId: 5000 + id, nomorRekening: rek, nama, namaRekening: nama, nik: "99900000000" + String(id).padStart(5, "0"), layanan, kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG" });
const MASTER = [calon(1, "99900000000001", "WARGA SATU", "BILAL JENAZAH"), calon(2, "99900000000002", "WARGA DUA", "BILAL JENAZAH"), calon(3, "99900000000003", "WARGA TIGA", "IMAM MASJID")];
const USULAN = { "BILAL JENAZAH": [1, 2, 4], "IMAM MASJID": [3] }; // id penerima yang diusulkan (4 = tidak ada di berkas)
// R11: daftar Pembayaran bulan itu memuat penerima yang SUDAH TIDAK ADA di data sekarang (rekening ...09).
const USULAN_REK = [{ dataDetailId: null, nik: "9990000000009999", nama: "WARGA SEMBILAN", layanan: "BILAL JENAZAH", kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", nomorRekening: "99900000000009" }];
const simpanan = new Map(); // "BULAN|LAYANAN" -> { kepala, baris }
let usulanAda = true;
const lambat = new Map();
function jawab(a, argsMentah) {
  const args = argsMentah.slice(1); // argumen pertama = token sesi
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (!/RealisasiDjpm$/.test(a)) return { sukses: true };
  panggilan.push({ a, args });
  const [bulan, layanan] = args;
  if (a === "pratinjauRealisasiDjpm") {
    const m = periksaMasukanRealisasi(args[2], args[3]); if (m.pesan) return { sukses: false, pesan: m.pesan };
    const baris = cocokkanRealisasi(m.daftar, MASTER, layanan, usulanAda ? USULAN_REK : []);
    const k = simpanan.get(bulan + "|" + layanan);
    return { sukses: true, tahun: 2027, bulan, layanan, baris, ringkasan: ringkasanRealisasi(baris, m.totalBerkas), sudahAda: k ? k.kepala : null, daftarPembayaranAda: usulanAda };
  }
  if (a === "simpanRealisasiDjpm") {
    const [, , tanggal, nama, daftar, total, ganti] = args;
    const m = periksaMasukanRealisasi(daftar, total); if (m.pesan) return { sukses: false, pesan: m.pesan };
    const baris = cocokkanRealisasi(m.daftar, MASTER, layanan, usulanAda ? USULAN_REK : []);
    const r = ringkasanRealisasi(baris, m.totalBerkas);
    if (m.totalBerkas !== null && m.totalBerkas !== r.totalTerbaca) return { sukses: false, pesan: "Jumlah yang terbaca tidak sama dengan total di berkas." };
    const kunci = bulan + "|" + layanan;
    const ada = simpanan.get(kunci);
    if (ada && ganti !== true) return { sukses: false, perluKonfirmasi: true, sudahAda: ada.kepala, pesan: "sudah ada" };
    const kepala = { namaBerkas: nama, jumlahBaris: baris.length, totalTerbaca: r.totalTerbaca, totalBerkas: m.totalBerkas, tanggalCair: tanggal, dibuatOleh: "petugas", dibuatAt: "2027-11-24T01:00:00Z" };
    simpanan.set(kunci, { kepala, baris, ringkasan: r });
    return { sukses: true, bulan, layanan, ringkasan: r, pesan: "Realisasi " + layanan + " bulan " + bulan + " tersimpan (" + baris.length + " baris)." };
  }
  if (a === "daftarRealisasiDjpm") {
    const daftar = [...simpanan].filter(([k]) => k.startsWith(bulan + "|")).map(([k, v]) => ({
      layanan: k.split("|")[1], namaBerkas: v.kepala.namaBerkas, tanggalCair: v.kepala.tanggalCair, dibuatOleh: "petugas", dibuatAt: v.kepala.dibuatAt, jumlahBaris: v.kepala.jumlahBaris,
      totalTerbaca: v.kepala.totalTerbaca, totalBerkas: v.kepala.totalBerkas, penerima: v.ringkasan.penerima, cocok: v.ringkasan.cocok.orang, layananBerbeda: v.ringkasan.layananBerbeda.orang,
      tidakDitemukan: v.ringkasan.tidakDitemukan, bedaTarif: v.ringkasan.bedaTarif, gandaDiBerkas: v.ringkasan.gandaDiBerkas }));
    return { sukses: true, tahun: 2027, bulan, daftar, layananData: LAYANAN };
  }
  if (a === "ambilRealisasiDjpm") {
    const v = simpanan.get(bulan + "|" + layanan);
    return v ? { sukses: true, tahun: 2027, bulan, layanan, kepala: v.kepala, baris: v.baris } : { sukses: false, pesan: "belum ada" };
  }
  if (a === "hapusRealisasiDjpm") { const ada = simpanan.delete(bulan + "|" + layanan); return { sukses: ada, pesan: ada ? "Realisasi " + layanan + " bulan " + bulan + " dihapus." : "tidak ditemukan" }; }
  if (a === "rekapRealisasiDjpm") {
    const rinci = layanan || "";
    const nikMaster = (i) => MASTER.find((c) => c.id === i);
    const layananRekap = LAYANAN.map((l) => {
      const u = usulanAda ? (USULAN[l] || []) : [];
      const v = simpanan.get(bulan + "|" + l);
      const real = v ? v.baris.filter((b) => b.hasil !== "TIDAK DITEMUKAN") : [];
      const uOrang = u.map((i) => nikMaster(i) || { id: i, nik: "99900000000" + String(i).padStart(5, "0"), nama: "WARGA " + i, kecamatan: "K", kelurahan: "L" });
      const belum = uOrang.filter((o) => !real.some((b) => b.nik === o.nik));
      const tanpa = real.filter((b) => !uOrang.some((o) => o.nik === b.nik));
      const o = { layanan: l, sudahImport: !!v, usulan: { orang: u.length, rupiah: u.length * 400000 }, realisasi: { orang: real.length, rupiah: real.reduce((s, b) => s + b.jumlah, 0) },
        tidakDitemukan: v ? v.ringkasan.tidakDitemukan : { orang: 0, rupiah: 0 }, diusulkanTidakTerealisasi: belum.length, terealisasiTidakDiusulkan: tanpa.length };
      o.selisih = { orang: o.realisasi.orang - o.usulan.orang, rupiah: o.realisasi.rupiah - o.usulan.rupiah };
      if (l === rinci) { o.daftarDiusulkanTidakTerealisasi = belum.map((x) => ({ nik: x.nik, nama: x.nama, kecamatan: x.kecamatan, kelurahan: x.kelurahan, jumlah: 400000, dibayarDi: [] })); o.daftarTerealisasiTidakDiusulkan = tanpa.map((b) => ({ nik: b.nik, nama: b.nama, kecamatan: b.kecamatan, kelurahan: b.kelurahan, jumlah: b.jumlah })); }
      return o;
    });
    return { sukses: true, tahun: 2027, bulan, daftarPembayaranAda: usulanAda, daftarPembayaranPer: usulanAda ? "2027-11-02T03:04:00Z" : null, layanan: layananRekap };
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
const barisTeks = (sel) => js(`[...document.querySelectorAll(${JSON.stringify(sel + ' tr')})].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()).join(' ')).join(' ## ')`);
const dialogTampil = () => js("!document.getElementById('modal-konfirmasi-universal').classList.contains('hidden')");
const warna = (idEl) => js("getComputedStyle(document.getElementById('" + idEl + "')).backgroundColor");
const rgb = (x) => (x.match(/\d+/g) || []).map(Number);
const hijau = (x) => { const [r, g, b] = rgb(x); return g > r + 40 && g >= b; };        // emerald
const biruMuda = (x) => { const [r, g, b] = rgb(x); return b > r + 80 && g > r + 40; };  // sky / cyan: hijau & biru tinggi, merah rendah

/** Susun .xlsx bentuk Bukti Salur Bank Sumut di browser lalu pasang ke input berkas (seperti pengguna memilih berkas). */
async function pilihBerkas({ baris, total, nama = "Bukti Salur Oktober Bilal Jenazah.xlsx" }) {
  await js(`(async () => {
    if (!window.ExcelJS) await new Promise((r, j) => { const s = document.createElement('script'); s.src = '/js/vendor/exceljs.min.js?v=440'; s.onload = r; s.onerror = j; document.head.appendChild(s); });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Bukti Salur Oktober Bilal Jenaz');
    ws.getCell('A1').value = 'Halaman 1';
    ws.getCell('E2').value = ': rpt-UM020600 : 11/23/27 12:00 AM Hal 1 dari 3';
    ws.getRow(3).values = ['No', 'NIP', 'No Rekening', 'Nama Penerima Gaji', 'Kode Instansi', 'Kode Bendahara Total Penghasilan', 'Total Potongan', '', 'Total Gaji'];
    let r = 4;
    for (const [rek, nm, jumlah] of ${JSON.stringify(baris)}) { ws.getRow(r++).values = [String(r - 3), rek, rek, nm, '00009683', '0000009683', jumlah, '0.00', jumlah]; }
    ${total === null ? "" : "ws.getCell(r, 6).value = " + JSON.stringify(total) + "; ws.getCell(r, 9).value = " + JSON.stringify(total) + "; r++;"}
    ws.getCell(r, 1).value = 'Printed By :';
    const isi = await wb.xlsx.writeBuffer();
    const dt = new DataTransfer(); dt.items.add(new File([isi], ${JSON.stringify(nama)}));
    const inp = document.getElementById('realisasi-berkas'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true; })()`);
}
const atur = (idEl, nilai) => js(`(() => { const s = document.getElementById(${JSON.stringify(idEl)}); s.value = ${JSON.stringify(nilai)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const proses = async () => { await klik("#realisasi-proses"); await tungguSampai("!document.getElementById('realisasi-proses').disabled", "proses selesai"); await tidur(400); };
const BERKAS = [["99900000000001", "WARGA SATU", "400,000.00"], ["99900000000002", "<img src=x onerror=window.__kena=1>", "400,000.00"], ["99900000000003", "WARGA TIGA", "300,000.00"], ["10001020227884", "DINSOS MEDAN/RETUR 4 REK", "1,600,000.00"]];
const TOTAL_BENAR = "2,700,000.00";
const aksiDipanggil = (a) => panggilan.filter((p) => p.a === a).length;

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
  cek("Menu bernama 'Pembayaran' (bukan Tools)", (await teks("#tab-tools")) === "Pembayaran", await teks("#tab-tools"));
  cek("Skrip Realisasi dimuat untuk Admin Utama; layar Realisasi DJPM BELUM dimuat dan belum ada permintaan Realisasi", await js("!!document.getElementById('tools-tab-nav') && !window.djpmRealisasiDjpm") && semuaAksi.every((a) => !/RealisasiDjpm$/.test(a)), JSON.stringify(semuaAksi.filter((a) => /Realisasi/.test(a))));

  await klik("#tab-tools");
  await tidur(800);
  cek("Buka menu: panel tampil dengan bilah tab Pembayaran | Realisasi; tab Pembayaran aktif", await tampil("panel-tools") && await tampil("tools-tab-pembayaran") && await tampil("tools-tab-realisasi") && await js("document.getElementById('tools-tab-pembayaran').getAttribute('aria-pressed') === 'true' && document.getElementById('tools-tab-realisasi').getAttribute('aria-pressed') === 'false'"));
  cek("  isi Pembayaran utuh dan terlihat (Buat Data, daftar, pejabat, SK), id lama tetap", await tampil("tools-select-bulan") && await tampil("btn-tools-buat-batch") && await js("!!document.getElementById('tools-form-pejabat') && !!document.getElementById('tools-body-sk-layanan') && !!document.getElementById('tools-sk-nomor') && typeof toolsBuatBatch === 'function'") && await js("document.getElementById('tools-halaman-pembayaran').contains(document.getElementById('tools-select-bulan'))"));
  cek("  halaman Realisasi tersembunyi dan belum memuat apa pun", !(await tampil("tools-halaman-realisasi")) && !semuaAksi.includes("daftarRealisasiDjpm"));
  const skyAktif = await warna("tools-tab-pembayaran"), emDiam = await warna("tools-tab-realisasi");
  cek("  warna tab: Pembayaran = sky (aktif), Realisasi = emerald muda (diam)", biruMuda(skyAktif) && !hijau(skyAktif) && /rgb\(\d+, \d+, \d+\)/.test(emDiam) && rgb(emDiam).every((n) => n > 200), skyAktif + " | " + emDiam);
  cek("  subjudul halaman sesuai tab Pembayaran", /Buat & unduh data pembayaran/.test(await teks("#panel-tools > div:first-child p")), await teks("#panel-tools > div:first-child p"));
  await foto("djpm_pembayaran_tab.png");

  // ---- tab Realisasi
  await klik("#tools-tab-realisasi");
  await tungguSampai("!!document.getElementById('realisasi-proses') && document.getElementById('realisasi-layanan').options.length > 1", "layar Realisasi DJPM dimuat");
  cek("Klik Realisasi: halaman Realisasi tampil, Pembayaran tersembunyi, sub-tab DJPM aktif", await tampil("tools-halaman-realisasi") && !(await tampil("tools-halaman-pembayaran")) && await js("document.getElementById('realisasi-sub-djpm').getAttribute('aria-pressed') === 'true'"));
  const subAktif = await warna("realisasi-sub-djpm"), subDiam = await warna("realisasi-sub-bpjs"), realAktif = await warna("tools-tab-realisasi");
  cek("  warna: tab Realisasi & sub-tab DJPM emerald (aktif); sub-tab BPJS TK cyan muda (diam)", hijau(subAktif) && hijau(realAktif) && rgb(subDiam).every((n) => n > 200) && subDiam !== emDiam, subAktif + " | " + subDiam);
  cek("  kartu import: bulan, layanan (dari server), tanggal cair, berkas, Proses, Reset", await tampil("realisasi-bulan") && await tampil("realisasi-layanan") && await tampil("realisasi-tanggal") && await tampil("realisasi-berkas") && await tampil("realisasi-proses") && await tampil("realisasi-reset") && (await js("[...document.getElementById('realisasi-layanan').options].map((o) => o.value).join('|')")) === "|BILAL JENAZAH|IMAM MASJID");
  cek("  daftar tersimpan menampilkan SEMUA layanan sebagai 'belum diimport'", /BILAL JENAZAH belum diimport/.test(await barisTeks("#realisasi-daftar")) && /IMAM MASJID belum diimport/.test(await barisTeks("#realisasi-daftar")), await barisTeks("#realisasi-daftar"));
  cek("  rekap bulan: tabel dengan usulan dan 'belum diimport'", /Usulan/.test(await barisTeks("#realisasi-rekap")) && /BILAL JENAZAH \(belum diimport\)/.test(await barisTeks("#realisasi-rekap")), await barisTeks("#realisasi-rekap"));
  cek("  'Realisasi DJPM' dimuat sekali (modul, bukan ganda)", (await js("document.querySelectorAll('#realisasi-proses').length")) === 1 && (await js("document.querySelectorAll('script[src*=\"app-realisasi-djpm\"]').length")) === 1);
  await foto("djpm_realisasi_kosong.png");

  await klik("#realisasi-sub-bpjs");
  await tungguSampai("!!document.getElementById('bpjs-proses')", "layar Realisasi BPJS TK dimuat");
  await tidur(500); // warna tombol bertransisi
  cek("Sub-tab Realisasi BPJS TK: layarnya dimuat (rincian diuji di realisasi-bpjs.mjs), halaman DJPM tersembunyi, warna cyan aktif", await tampil("bpjs-proses") && !(await tampil("realisasi-isi-djpm")) && biruMuda(await warna("realisasi-sub-bpjs")));
  await klik("#realisasi-sub-djpm");
  cek("  kembali ke Realisasi DJPM: layar tetap utuh", await tampil("realisasi-proses"));

  // ---- validasi sebelum proses
  await klik("#realisasi-proses");
  cek("Proses tanpa layanan: pesan, tanpa permintaan pratinjau", /Pilih layanan dulu/.test(await teks("#toast-container")) && aksiDipanggil("pratinjauRealisasiDjpm") === 0, await teks("#toast-container"));
  await atur("realisasi-layanan", "BILAL JENAZAH");
  await js("document.getElementById('toast-container').textContent = ''; true");
  await klik("#realisasi-proses");
  cek("Proses tanpa berkas: pesan, tanpa permintaan pratinjau", /Pilih berkas Excel/.test(await teks("#toast-container")) && aksiDipanggil("pratinjauRealisasiDjpm") === 0, await teks("#toast-container"));

  // ---- pratinjau
  await atur("realisasi-bulan", "OKTOBER");
  await pilihBerkas({ baris: BERKAS, total: TOTAL_BENAR });
  await proses();
  cek("Pratinjau: ringkasan Cocok 2 orang Rp800.000, Layanan berbeda 1 orang Rp300.000, Tidak ditemukan 1 baris Rp1.600.000", /Cocok 2 orang · Rp 800\.000/i.test(await js("[...document.querySelectorAll('#realisasi-ringkasan > div')].map((d) => [...d.children].map((c) => c.textContent).join(' ')).join(' | ')")) && /Layanan berbeda 1 orang · Rp 300\.000/.test(await js("[...document.querySelectorAll('#realisasi-ringkasan > div')].map((d) => [...d.children].map((c) => c.textContent).join(' ')).join(' | ')")) && /Tidak ditemukan 1 baris · Rp 1\.600\.000/.test(await js("[...document.querySelectorAll('#realisasi-ringkasan > div')].map((d) => [...d.children].map((c) => c.textContent).join(' ')).join(' | ')")), await js("[...document.querySelectorAll('#realisasi-ringkasan > div')].map((d) => [...d.children].map((c) => c.textContent).join(' ')).join(' | ')"));
  cek("  total terbaca = total berkas: kotak hijau 'Total sama', tombol Simpan aktif", /Total sama/.test(await teks("#realisasi-total")) && await js("document.getElementById('realisasi-total').classList.contains('bg-emerald-50')") && await js("!document.getElementById('realisasi-simpan').disabled"), await teks("#realisasi-total"));
  cek("  tabel 4 baris berurutan sesuai berkas dengan hasil per baris", (await js("[...document.querySelectorAll('#realisasi-isi tr')].map((tr) => tr.children[4].textContent).join('|')")) === "COCOK|COCOK|LAYANAN BERBEDA|TIDAK DITEMUKAN");
  cek("  peringatan: layanan berbeda, tidak ditemukan, jumlah beda tarif, daftar Pembayaran ada (tanpa peringatan pembanding)", (await teks(".realisasi-peringatan")) !== null && /LAYANAN BERBEDA/.test(await js("document.getElementById('realisasi-hasil').textContent")) && /TIDAK DITEMUKAN/.test(await js("document.getElementById('realisasi-hasil').textContent")) && /tidak sama dengan tarif/.test(await js("document.getElementById('realisasi-hasil').textContent")) && !/belum dibuat/.test(await js("document.getElementById('realisasi-hasil').textContent")));
  cek("  tanggal cetak di kepala berkas ditampilkan apa adanya sebagai bahan periksa bulan", /Tanggal cetak laporan di kepala berkas bank: 11\/23\/27\. Pastikan Bulan Pembayaran yang dipilih \(OKTOBER\)/.test(await js("document.getElementById('realisasi-hasil').textContent")), await js("document.getElementById('realisasi-hasil').textContent"));
  cek("  nama berkas sesuai layanan dipilih: TIDAK ada peringatan nama berkas", !/Nama berkas menyebut/.test(await js("document.getElementById('realisasi-hasil').textContent")));
  cek("  isi berkas bank tampil sebagai TEKS (tidak dieksekusi)", (await js("window.__kena")) === undefined && /<img src=x onerror=window.__kena=1>/.test(await teks("#realisasi-isi")) && (await js("document.querySelectorAll('#realisasi-isi img').length")) === 0);
  cek("  Excel tidak diubah menjadi permintaan simpan: pratinjau TIDAK menyimpan", aksiDipanggil("simpanRealisasiDjpm") === 0 && simpanan.size === 0);
  await klik("#realisasi-saring");
  cek("  'Hanya yang perlu diperiksa' menyaring baris COCOK murni (baris 1 hilang)", (await js("document.querySelectorAll('#realisasi-isi tr').length")) === 3 && /\(3\)/.test(await teks("label:has(#realisasi-saring)")), String(await js("document.querySelectorAll('#realisasi-isi tr').length")));
  await klik("#realisasi-saring");
  await foto("djpm_realisasi_pratinjau.png");

  // ---- simpan: tanggal wajib
  await klik("#realisasi-simpan");
  cek("Simpan tanpa Tanggal Cair: pesan, tidak ada permintaan simpan", /Isi Tanggal Cair/.test(await teks("#toast-container")) && aksiDipanggil("simpanRealisasiDjpm") === 0, await teks("#toast-container"));
  await js("document.getElementById('toast-container').textContent = ''; true");
  await atur("realisasi-tanggal", "2027-11-23");
  await klik("#realisasi-simpan");
  await tungguSampai("/tersimpan/.test(document.getElementById('toast-container').textContent)", "toast berhasil simpan");
  await tidur(600);
  cek("Simpan: permintaan membawa bulan, layanan, tanggal, nama berkas, 4 baris, total, tanpa 'ganti'", (() => { const p = panggilan.filter((x) => x.a === "simpanRealisasiDjpm")[0]; return !!p && p.args[0] === "OKTOBER" && p.args[1] === "BILAL JENAZAH" && p.args[2] === "2027-11-23" && /Bilal Jenazah\.xlsx$/.test(p.args[3]) && p.args[4].length === 4 && p.args[5] === 2700000 && p.args[6] !== true && Object.keys(p.args[4][0]).sort().join() === "jumlah,nama,rekening"; })(), JSON.stringify(panggilan.filter((x) => x.a === "simpanRealisasiDjpm").map((p) => p.args.slice(0, 4))));
  cek("  sukses: formulir dikosongkan, pratinjau hilang, daftar tersimpan menampilkan Bilal (2 cocok + 1 berbeda = 3 orang, Rp1.100.000)", !(await tampil("realisasi-hasil")) && (await js("document.getElementById('realisasi-berkas').value")) === "" && (await js("document.getElementById('realisasi-layanan').value")) === "" && /BILAL JENAZAH 3 Rp 1\.100\.000 1 \/ Rp 1\.600\.000/.test(await barisTeks("#realisasi-daftar")), await barisTeks("#realisasi-daftar"));
  cek("  tanggal cair tampil dd-mm-yyyy", /23-11-2027/.test(await barisTeks("#realisasi-daftar")));
  cek("  rekap menyebut waktu daftar Pembayaran yang dipakai (WIB)", /Usulan = daftar Pembayaran DJPM per 2 Nov 2027,? 10[.:]04/.test(await teks("#realisasi-rekap")), await teks("#realisasi-rekap"));
  cek("  rekap: realisasi Bilal 3 orang, selisih terhadap usulan, rincian tersedia", /BILAL JENAZAH.*3 \/ Rp 1\.100\.000/.test(await barisTeks("#realisasi-rekap")) && !!(await js("[...document.querySelectorAll('#realisasi-rekap button')].find((b) => b.textContent.trim() === 'Rincian')")), await barisTeks("#realisasi-rekap"));
  await klikTombolTeks("#realisasi-rekap", "Rincian");
  await tungguSampai("/Rincian BILAL JENAZAH/.test(document.getElementById('realisasi-rincian').textContent)", "rincian");
  cek("  rincian dua arah: 'diusulkan belum terealisasi' (WARGA 4) dan 'terealisasi tidak diusulkan' (WARGA TIGA)", /Diusulkan tetapi belum terealisasi \(1\)/.test(await teks("#realisasi-rincian")) && /Terealisasi tetapi tidak diusulkan \(1\)/.test(await teks("#realisasi-rincian")) && /WARGA 4/.test(await teks("#realisasi-rincian")), await teks("#realisasi-rincian"));
  await foto("djpm_realisasi_tersimpan.png");

  // ---- lihat tersimpan
  await klikTombolTeks("#realisasi-daftar", "Lihat");
  await tungguSampai("/Tersimpan - BILAL JENAZAH/.test(document.getElementById('realisasi-hasil').textContent)", "lihat tersimpan");
  cek("Lihat: baris tersimpan tampil tanpa tombol Simpan, dengan keterangan berkas dan tanggal cair", (await js("!document.getElementById('realisasi-simpan')")) && /cair 23-11-2027/.test(await teks("#realisasi-hasil")) && (await js("document.querySelectorAll('#realisasi-isi tr').length")) === 4);

  // ---- unduh Excel (A4)
  cek("Penyusun Excel TIDAK dimuat sebelum tombol unduh diklik", await js("!window.djpmRealisasiExcel"));
  await js("window.__unduhan = []; window.__namaUnduh = ''; const asli = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__unduhan.push(b); return asli(b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__namaUnduh = this.download; return; } return HTMLElement.prototype.click.call(this); }; true");
  const bacaUnduhan = () => js(`(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await window.__unduhan.at(-1).arrayBuffer());
    const lembar = (n) => { const w = wb.getWorksheet(n); if (!w) return null; const r = []; w.eachRow((row, i) => r.push(row.values.slice(1).map((v) => (v && typeof v === 'object' && v.richText ? v.richText.map((p) => p.text).join('') : v)))); return r; };
    return { nama: window.__namaUnduh, lembar: wb.worksheets.map((w) => w.name), a: lembar(wb.worksheets[0].name), b: wb.worksheets[1] && lembar(wb.worksheets[1].name), c: wb.worksheets[2] && lembar(wb.worksheets[2].name) }; })()`);
  const sebelumBs = panggilan.length;
  await klikTombolTeks("#realisasi-daftar", "Unduh Excel");
  await tungguSampai("window.__unduhan.length > 0 && !!window.__namaUnduh", "unduhan Bukti Salur", 80);
  const bs = await bacaUnduhan();
  cek("Unduh Excel (Bukti Salur): nama berkas, tiga lembar, judul dengan layanan dan bulan", bs.nama === "Bukti Salur BILAL JENAZAH OKTOBER 2027.xlsx" && bs.lembar.join("|") === "Bukti Salur|Perlu Diperiksa|Pembanding Usulan" && /BILAL JENAZAH BULAN OKTOBER 2027/.test(bs.a[0][0]), JSON.stringify(bs.lembar) + bs.nama);
  const orangBs = bs.a.filter((r) => /^9990000/.test(String(r[2])));
  cek("  Bukti Salur: penerima tampil dengan NIK/rekening teks utuh, nominal angka, dan JUMLAH TOTAL = jumlah nominal", orangBs.length >= 1 && orangBs.every((r) => typeof r[2] === "string" && String(r[6]).length === 14 && typeof r[7] === "number") && bs.a.some((r) => /^JUMLAH TOTAL/.test(String(r[0]))) && bs.a.find((r) => /^JUMLAH TOTAL/.test(String(r[0])))[7] === orangBs.reduce((t, r) => t + r[7], 0), JSON.stringify(bs.a));
  cek("  Perlu Diperiksa memuat baris TIDAK DITEMUKAN (berkas uji punya baris retur DINSOS)", bs.b.some((r) => /TIDAK DITEMUKAN/.test(String(r[1]))), JSON.stringify(bs.b));
  cek("  Pembanding Usulan memuat dua daftar dua arah", /DIUSULKAN TETAPI BELUM TEREALISASI/.test(JSON.stringify(bs.c)) && /TEREALISASI TETAPI TIDAK DIUSULKAN/.test(JSON.stringify(bs.c)), JSON.stringify(bs.c));
  cek("  Tombol unduh pulih setelah selesai, penyusun Excel kini termuat, dan toast sukses", (await js("[...document.querySelectorAll('#realisasi-daftar button')].filter((b) => b.textContent.trim() === 'Unduh Excel' && !b.disabled).length")) >= 1 && (await js("!!window.djpmRealisasiExcel")));
  const minta = panggilan.slice(sebelumBs).map((p) => p.a + ":" + (p.args[1] || ""));
  cek("  Yang diminta ke server: ambil + rekap untuk layanan itu saja (bukan semua layanan)", minta.includes("ambilRealisasiDjpm:BILAL JENAZAH") && minta.includes("rekapRealisasiDjpm:BILAL JENAZAH") && !minta.some((m) => /hapus|simpan/.test(m)), minta.join(","));

  const sebelumRekap = panggilan.length;
  const nUnduh = await js("window.__unduhan.length");
  USULAN["IMAM MASJID"] = [];   // Imam: tanpa usulan & belum diimport = tanpa selisih -> rincian TIDAK boleh diminta untuknya
  await klik("#realisasi-unduh-rekap");
  await tungguSampai("window.__unduhan.length > " + nUnduh + " && /^Rekap Realisasi/.test(window.__namaUnduh)", "unduhan Rekap", 80);
  const rk = await bacaUnduhan();
  cek("Unduh Excel Rekap: nama berkas dan dua lembar", rk.nama === "Rekap Realisasi DJPM OKTOBER 2027.xlsx" && rk.lembar.join("|") === "Rekap per Layanan|Daftar Selisih", rk.nama + rk.lembar.join("|"));
  cek("  Rekap per layanan memuat Bilal (sudah diimport) dan Imam Masjid (belum diimport) + baris TOTAL", rk.a.some((r) => r[1] === "BILAL JENAZAH" && r[2] === "SUDAH DIIMPORT") && rk.a.some((r) => r[1] === "IMAM MASJID") && rk.a.some((r) => r[0] === "TOTAL"), JSON.stringify(rk.a));
  cek("  Daftar Selisih memuat rincian Bilal (WARGA 4 diusulkan belum terealisasi)", rk.b.some((r) => r[1] === "BILAL JENAZAH" && /DIUSULKAN, BELUM/.test(String(r[2])) && /WARGA 4/.test(String(r[4]))), JSON.stringify(rk.b));
  const mintaRekap = panggilan.slice(sebelumRekap).filter((p) => p.a === "rekapRealisasiDjpm").map((p) => p.args[1] || "(semua)");
  cek("  Rincian hanya diminta untuk layanan yang punya selisih", mintaRekap.join(",") === "(semua),BILAL JENAZAH", mintaRekap.join(","));
  USULAN["IMAM MASJID"] = [3];
  usulanAda = false;
  await klikTombolTeks("#realisasi-daftar", "Unduh Excel");
  await tungguSampai("window.__unduhan.length > " + (nUnduh + 1), "unduhan tanpa daftar Pembayaran", 80);
  const tp = await bacaUnduhan();
  cek("  Daftar Pembayaran belum ada: Bukti Salur tetap terunduh, Pembanding Usulan memberi catatan", /belum dibuat/.test(JSON.stringify(tp.c)), JSON.stringify(tp.c));
  usulanAda = true;

  // ---- ganti
  await pilihBerkas({ baris: BERKAS.slice(0, 2), total: "800,000.00" });
  await tungguSampai("document.getElementById('realisasi-hasil').classList.contains('hidden')", "pratinjau lama dibuang saat berkas diganti");
  await atur("realisasi-layanan", "BILAL JENAZAH");
  await proses();
  cek("Berkas untuk bulan+layanan yang sudah ada: peringatan 'sudah ada ... akan menggantinya'", /sudah ada \(4 baris, cair 23-11-2027\)\. Menyimpan akan menggantinya/.test(await teks("#realisasi-hasil")), await teks("#realisasi-hasil"));
  await atur("realisasi-tanggal", "2027-11-25");
  await klik("#realisasi-simpan");
  await tidur(500);
  cek("Simpan penggantian: dialog 'Ganti Realisasi ...?' muncul dan menyebut jumlah baris + tanggal", await dialogTampil() && /sudah ada \(4 baris, cair 23-11-2027\)/.test(await teks("#modal-konfirm-pesan")));
  const sebelum = aksiDipanggil("simpanRealisasiDjpm");
  await klik("#modal-konfirm-btn-batal"); await tidur(500);
  cek("  Batal: tidak ada permintaan simpan, data lama tetap (4 baris)", aksiDipanggil("simpanRealisasiDjpm") === sebelum && simpanan.get("OKTOBER|BILAL JENAZAH").baris.length === 4);
  await klik("#realisasi-simpan"); await tidur(500);
  await klik("#modal-konfirm-btn-ya");
  await tidur(1200);
  cek("  Ya, ganti: permintaan membawa ganti=true; data diganti (2 baris), tanggal baru", (() => { const p = panggilan.filter((x) => x.a === "simpanRealisasiDjpm").pop(); return p.args[6] === true && p.args[2] === "2027-11-25"; })() && simpanan.get("OKTOBER|BILAL JENAZAH").baris.length === 2);

  // ---- total berbeda
  await pilihBerkas({ baris: BERKAS, total: "2,700,001.00" });
  await atur("realisasi-layanan", "IMAM MASJID");
  await proses();
  cek("Total di berkas TIDAK sama dengan jumlah terbaca: kotak merah 'Total TIDAK sama', Simpan mati, ada peringatan", /Total TIDAK sama/.test(await teks("#realisasi-total")) && await js("document.getElementById('realisasi-total').classList.contains('bg-red-50')") && await js("document.getElementById('realisasi-simpan').disabled") && /tidak bisa disimpan/.test(await teks("#realisasi-hasil")), await teks("#realisasi-total"));
  const jumlahSimpan = aksiDipanggil("simpanRealisasiDjpm");
  await js("document.getElementById('realisasi-simpan').disabled = false; document.getElementById('realisasi-simpan').click(); true");
  await tidur(700);
  cek("  (dipaksa) server tetap menolak total berbeda; tidak ada yang tersimpan untuk Imam", simpanan.has("OKTOBER|IMAM MASJID") === false && aksiDipanggil("simpanRealisasiDjpm") >= jumlahSimpan);
  cek("  nama berkas menyebut BILAL JENAZAH padahal layanan dipilih IMAM MASJID: ada peringatan", /Nama berkas menyebut layanan BILAL JENAZAH, sedangkan yang dipilih IMAM MASJID/.test(await js("document.getElementById('realisasi-hasil').textContent")));
  await klikTombolTeks("#realisasi-hasil", "Tutup");
  // ---- tanpa total berkas
  await pilihBerkas({ baris: BERKAS, total: null });
  await atur("realisasi-layanan", "IMAM MASJID");
  await proses();
  cek("Berkas tanpa baris total: peringatan 'TIDAK ditemukan', Simpan boleh (dengan konfirmasi)", /Total di akhir berkas TIDAK ditemukan/.test(await teks("#realisasi-hasil")) && await js("!document.getElementById('realisasi-simpan').disabled") && /Total berkas tidak ada/.test(await teks("#realisasi-total")), await teks("#realisasi-total"));
  await atur("realisasi-tanggal", "2027-11-26");
  await klik("#realisasi-simpan"); await tidur(500);
  cek("  Simpan: dialog 'Total berkas tidak ditemukan'; Batal = tidak tersimpan", await dialogTampil() && /Total berkas tidak ditemukan/.test(await teks("#modal-konfirm-judul")) && (await klik("#modal-konfirm-btn-batal")) && !simpanan.has("OKTOBER|IMAM MASJID"));
  await klik("#realisasi-simpan"); await tidur(500); await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  Tetap simpan: tersimpan tanpa total berkas; daftar menulis 'tidak ada'", simpanan.has("OKTOBER|IMAM MASJID") && /tidak ada/.test(await barisTeks("#realisasi-daftar")), await barisTeks("#realisasi-daftar"));

  // ---- hapus
  await klikTombolTeks("#realisasi-daftar", "Hapus");
  await tidur(500);
  cek("Hapus: dialog bahaya menyebut layanan dan bulan; Batal = tetap ada", await dialogTampil() && /Hapus Realisasi BILAL JENAZAH OKTOBER/.test(await teks("#modal-konfirm-judul")) && (await klik("#modal-konfirm-btn-batal")) && simpanan.has("OKTOBER|BILAL JENAZAH"));
  await klikTombolTeks("#realisasi-daftar", "Hapus"); await tidur(500); await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  Ya, hapus: realisasi Bilal hilang dan daftar kembali 'belum diimport'; Imam tetap ada", !simpanan.has("OKTOBER|BILAL JENAZAH") && simpanan.has("OKTOBER|IMAM MASJID") && /BILAL JENAZAH belum diimport/.test(await barisTeks("#realisasi-daftar")), await barisTeks("#realisasi-daftar"));

  // ---- ganti bulan lihat
  await atur("realisasi-bulan-lihat", "NOVEMBER");
  await tidur(800);
  cek("Ganti 'Bulan' di bagian tersimpan: daftar dan rekap dimuat untuk bulan itu (kosong)", /BILAL JENAZAH belum diimport/.test(await barisTeks("#realisasi-daftar")) && /IMAM MASJID belum diimport/.test(await barisTeks("#realisasi-daftar")));
  usulanAda = false;
  await klik("#realisasi-muat-ulang"); await tidur(800);
  cek("Daftar Pembayaran DJPM belum dibuat: rekap memberi tahu", /belum dibuat/.test(await teks("#realisasi-rekap")), await teks("#realisasi-rekap"));
  usulanAda = true;

  // ---- R11: dikenali dari daftar Pembayaran
  await atur("realisasi-bulan", "OKTOBER");
  await atur("realisasi-layanan", "BILAL JENAZAH");
  await pilihBerkas({ baris: [["99900000000009", "WARGA SEMBILAN", "400,000.00"], ["99900000000001", "WARGA SATU", "400,000.00"]], total: "800,000.00" });
  await atur("realisasi-layanan", "BILAL JENAZAH");
  await proses();
  const isiR11 = await barisTeks("#realisasi-isi");
  cek("R11: rekening yang tidak ada di data sekarang dikenali dari daftar Pembayaran (COCOK + tanda), dihitung sebagai penerima", /WARGA SEMBILAN ?dikenali dari daftar Pembayaran \(data penerima sekarang sudah berubah\/tidak ada\) 99900000000009 400\.000 COCOK WARGA SEMBILAN 9990000000009999/.test(isiR11) && /Cocok ?2 orang/.test(await teks("#realisasi-ringkasan")), isiR11 + " || " + await teks("#realisasi-ringkasan"));
  cek("  peringatan menyebut 1 baris dikenali dari daftar Pembayaran bulan itu", /1 baris rekeningnya tidak ada lagi di data penerima sekarang .* dikenali dari daftar Pembayaran DJPM bulan OKTOBER/.test(await js("document.getElementById('realisasi-hasil').textContent")));
  await klik("#realisasi-saring"); await tidur(200);
  cek("  saringan 'perlu diperiksa' memuat baris itu (dan menyembunyikan baris COCOK biasa)", (await js("document.querySelectorAll('#realisasi-isi tr').length")) === 1 && /WARGA SEMBILAN/.test(await teks("#realisasi-isi")));
  await klik("#realisasi-reset"); await tidur(300);

  // ---- tab Pembayaran tetap berfungsi
  await klik("#tools-tab-pembayaran");
  cek("Kembali ke tab Pembayaran: isi lama tampil lagi dan fungsinya utuh", await tampil("tools-select-bulan") && !(await tampil("tools-halaman-realisasi")) && /Buat & unduh data pembayaran/.test(await teks("#panel-tools > div:first-child p")));

  // ---- keluar akun
  await klik("#tools-tab-realisasi"); await tidur(600);
  await atur("realisasi-layanan", "BILAL JENAZAH");
  await js("document.documentElement.classList.remove('is-logged-in'); true");
  await tidur(500);
  cek("Keluar akun: layar Realisasi dikosongkan (tidak ada data bank tersisa) dan tab kembali ke Pembayaran", (await js("document.getElementById('realisasi-isi-djpm').textContent")) === "" && !(await tampil("tools-halaman-realisasi")) && await js("document.getElementById('tools-tab-pembayaran').getAttribute('aria-pressed') === 'true'"));
  await js("document.documentElement.classList.add('is-logged-in'); true");

  // ---- ponsel
  await klik("#tab-tools");
  await klik("#tools-tab-realisasi"); await tidur(1000);
  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await tidur(600);
  cek("Ponsel 375px: halaman Realisasi tidak melebar", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("djpm_realisasi_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // ---- peran lain: tidak ada bilah tab, tidak ada permintaan Realisasi
  for (const p of ["KECAMATAN", "GURU MAGHRIB MENGAJI", "MUI", "VERIFIKATOR"]) {
    semuaAksi.length = 0;
    await masuk(p);
    cek(`Peran ${p}: modul Realisasi TIDAK dimuat (tanpa bilah tab, tanpa modul, tanpa permintaan Realisasi)`, await js("!document.getElementById('tools-tab-nav') && !window.djpmRealisasiDjpm && !window.djpmRealisasiBaca && !window.djpmRealisasiBpjs && !window.XLSX") && semuaAksi.every((a) => !/Realisasi/.test(a)), JSON.stringify(semuaAksi));
  }

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
