// Tab baru "Retur & Kematian" (Admin Utama + Kecamatan/Kemenag untuk Lapor Retur; MUI/Verifikator tidak; server TIRUAN). Rencana: plans/plan-retur-kematian-baru.md.
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/retur-kematian.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9355;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,1000", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const aksi = [];
let peran = "UTAMA";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

function jawab(a) {
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "daftarReturBulanan") return { sukses: true, daftar: [] };
  if (a === "getKonteksLaporRetur") return { sukses: true, bulan: [{ bulan: "MARET", cocok: 1 }], jenisPerbaikan: [{ kode: "REKENING SALAH", rekeningBaru: true }, { kode: "DORMAN ATAU AKTIVASI REKENING", rekeningBaru: false }], profil: { nama: "PETUGAS UJI", jabatan: "Staf", noHp: "0800" } };
  if (a === "daftarReturWilayahSaya") return { sukses: true, baris: [], ringkasan: { jumlah: 0, sudahDilaporkan: 0 } };
  if (a === "daftarLaporReturSaya") return { sukses: true, daftar: [] };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  return { sukses: true };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (!/supabase\.co|\/api\//.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let a = "?"; try { a = JSON.parse(p.request.postData || "{}").action; } catch { /* abaikan */ }
  aksi.push(a);
  await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [...CORS, { name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ result: jawab(a) })).toString("base64") });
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
const tampil = (idEl) => js(`(() => { const e = document.getElementById(${JSON.stringify(idEl)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`);
const foto = async (nama) => { const s = await kirim("Page.captureScreenshot", { format: "png" }); const f = path.join(os.tmpdir(), nama); fs.writeFileSync(f, Buffer.from(s.result.data, "base64")); console.log("       foto: " + f); };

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
  await js("window.__dibuka = []; window.open = (u) => { window.__dibuka.push(u); return null; }; true");
  cek("Admin Utama: tombol 'Retur & Kematian' terlihat; tombol lama (SSO) sudah tidak ada", await tampil("tab-retur-kematian") && await js("!document.getElementById('btn-retur-kematian')"));
  cek("Panel dibuat oleh modul baru dan awalnya tersembunyi", await js("!!document.getElementById('panel-retur-kematian')") && !(await tampil("panel-retur-kematian")));

  await js("document.getElementById('tab-retur-kematian').click(); true");
  cek("Klik tombol: panel Retur & Kematian tampil, tanpa membuka tab baru atau meminta token SSO", await tampil("panel-retur-kematian") && (await js("window.__dibuka.length")) === 0 && !aksi.includes("buatTokenSSORetur"), JSON.stringify(aksi));
  cek("  panel lain tersembunyi (Input, Lihat Data, Tools)", !(await tampil("panel-input")) && !(await tampil("panel-rekap")) && !(await tampil("panel-tools")));
  cek("  tombol bertanda aktif, tab lain tidak", await js("document.getElementById('tab-retur-kematian').classList.contains('tab-nav-aktif') && !document.getElementById('tab-tools').classList.contains('tab-nav-aktif') && !document.getElementById('tab-rekap').classList.contains('tab-nav-aktif') && !document.getElementById('tab-input').classList.contains('tab-nav-aktif')"));
  cek("  tab 'Import Excel' ada dan aktif; layar Import Excel dimuat (pilih bulan, berkas, Proses)", await js("(() => { const b = document.getElementById('retur-tab-import'); return !!b && b.textContent.trim() === 'Import Excel' && b.getAttribute('aria-pressed') === 'true'; })()") && await js("!!document.getElementById('retur-proses') && !!document.getElementById('retur-daftar')"));
  cek("  tombol pintas lama dan teks 'sedang disiapkan' sudah tidak ada", await js("!document.getElementById('retur-kematian-ke-tools') && !/sedang disiapkan/.test(document.getElementById('panel-retur-kematian').textContent)"));
  cek("  Tools kembali satu halaman: tidak ada sub-navigasi Pembayaran | Retur", await js("!document.getElementById('tools-sub-nav') && !document.getElementById('tools-halaman-retur')"));
  await foto("djpm_retur_kematian.png");

  await js("document.getElementById('tab-tools').click(); true");
  await tidur(500);
  cek("Pindah ke Tools: panel Tools tampil sebagai satu halaman (Pembayaran utuh), Retur & Kematian tertutup", await tampil("panel-tools") && !(await tampil("panel-retur-kematian")) && await js("document.getElementById('panel-tools').contains(document.getElementById('tools-select-bulan')) && document.getElementById('panel-tools').contains(document.getElementById('btn-tools-buat-batch'))"));
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await tidur(500);
  cek("Kembali ke Retur & Kematian: Import Excel tetap satu kali dibangun", await tampil("panel-retur-kematian") && (await js("document.querySelectorAll('#retur-proses').length")) === 1);

  for (const [pemicu, panelTujuan] of [["tab-rekap", "panel-rekap"], ["tab-input", "panel-input"], ["tab-tools", "panel-tools"]]) {
    await js("document.getElementById('tab-retur-kematian').click(); true");
    await js(`document.getElementById(${JSON.stringify(pemicu)}).click(); true`);
    await tidur(400);
    cek(`Dari Retur & Kematian pindah ke ${pemicu}: panelnya tampil dan Retur & Kematian tertutup`, await tampil(panelTujuan) && !(await tampil("panel-retur-kematian")) && await js("!document.getElementById('tab-retur-kematian').classList.contains('tab-nav-aktif')"));
  }
  for (const pemicu of ["tab-kelola-data", "btn-kelola-user", "btn-kelola-rumah-ibadah"]) {
    await js("document.getElementById('tab-retur-kematian').click(); true");
    await js(`document.getElementById(${JSON.stringify(pemicu)}).click(); true`);
    await tidur(500);
    cek(`Dari Retur & Kematian ke ${pemicu}: Retur & Kematian tertutup (tidak tumpang tindih)`, !(await tampil("panel-retur-kematian")) && await js("!document.getElementById('tab-retur-kematian').classList.contains('tab-nav-aktif')"));
  }
  await js("document.getElementById('tab-retur-kematian').click(); true");
  cek("Dibuka lagi sesudah dipakai pindah-pindah: tampil sendirian", await tampil("panel-retur-kematian") && !(await tampil("panel-tools")) && !(await tampil("panel-rekap")) && !(await tampil("panel-input")) && !(await tampil("panel-kelola-data")) && !(await tampil("panel-kelola-user")) && !(await tampil("panel-kelola-ibadah")));
  cek("  Admin Utama: tab 'Import Excel' dan 'Lapor Retur' sama-sama terlihat; Import Excel yang aktif", await tampil("retur-tab-import") && await tampil("retur-tab-lapor") && await js("document.getElementById('retur-tab-import').getAttribute('aria-pressed') === 'true'"));
  // Warna tab (keputusan user): tiap tab berwarna sendiri; kolom isian di halamannya ikut warna tab itu.
  const warna = (id) => js("getComputedStyle(document.getElementById('" + id + "')).backgroundColor");
  const bingkai = (id) => js("getComputedStyle(document.getElementById('" + id + "')).borderTopColor");
  const impAktif = await warna("retur-tab-import"), lapDiam = await warna("retur-tab-lapor"), bingkaiImport = await bingkai("retur-bulan");
  await js("document.getElementById('retur-tab-lapor').click(); true");
  await tungguSampai("!!document.getElementById('lapor-bulan') && document.getElementById('lapor-bulan').options.length > 0", "layar Lapor Retur dimuat (Admin Utama)");
  const lapAktif = await warna("retur-tab-lapor"), impDiam = await warna("retur-tab-import"), bingkaiLapor = await bingkai("lapor-nik");
  const abu = (c) => /rgb\((\d+), \1, \1\)/.test(c) || c === "rgba(0, 0, 0, 0)";
  const rgb = (x) => (x.match(/\d+/g) || []).map(Number);
  const ungu = (x) => { const [r, g, b] = rgb(x); return b - g > 60 && r > g; };          // violet; abu kebiruan (slate) tidak lolos
  const toska = (x) => { const [r, g, b] = rgb(x); return g - r > 80 && b - r > 60; };   // teal
  const semua = [impAktif, lapDiam, lapAktif, impDiam, bingkaiImport, bingkaiLapor];
  cek("  Warna tab: Import Excel dan Lapor Retur berwarna (bukan abu/putih), beda satu sama lain, aktif beda dengan diam; bingkai kolom isian berwarna dan beda antar tab", semua.every((c) => c && !abu(c)) && impAktif !== lapAktif && impAktif !== impDiam && lapAktif !== lapDiam && ungu(bingkaiImport) && toska(bingkaiLapor), semua.join(" | "));
  cek("  Admin Utama: klik tab Lapor Retur memuat layarnya (pilih bulan, cari NIK)", await tampil("lapor-bulan") && await tampil("lapor-nik") && !(await tampil("retur-proses")) && aksi.includes("getKonteksLaporRetur"), JSON.stringify(aksi));
  await js("document.getElementById('retur-tab-import').click(); true");
  await js("document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(300);
  cek("Keluar akun (is-logged-in dan role-utama dicabut): tombol dan panel tidak terlihat", !(await tampil("tab-retur-kematian")) && !(await tampil("panel-retur-kematian")));
  await js("document.documentElement.classList.add('is-logged-in', 'role-utama'); true");

  await js("document.getElementById('tab-retur-kematian').click(); true");
  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await tidur(600);
  cek("Ponsel 375px: halaman tidak melebar saat panel dibuka", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("djpm_retur_kematian_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  for (const p of ["KECAMATAN", "GURU MAGHRIB MENGAJI"]) {
    aksi.length = 0;
    await masuk(p);
    cek(`Peran ${p}: tombol Retur & Kematian terlihat (kelas utama-show dicabut), panel dibuat`, await tampil("tab-retur-kematian") && await js("!!document.getElementById('panel-retur-kematian')"));
    await js("document.getElementById('tab-retur-kematian').click(); true");
    await tungguSampai("!!document.getElementById('lapor-bulan')", "layar Lapor Retur dimuat (" + p + ")");
    cek(`Peran ${p}: panel tampil di tab Lapor Retur; tab Import Excel TIDAK ada; layar Import tidak dimuat`, await tampil("panel-retur-kematian") && await tampil("retur-tab-lapor") && !(await tampil("retur-tab-import")) && !(await js("!!document.getElementById('retur-proses')")) && await js("document.getElementById('retur-tab-lapor').getAttribute('aria-pressed') === 'true'"), JSON.stringify(aksi));
    cek(`Peran ${p}: tidak ada permintaan Import Excel / SSO`, !aksi.includes("daftarReturBulanan") && !aksi.includes("buatTokenSSORetur"), JSON.stringify(aksi));
  }
  for (const p of ["MUI", "VERIFIKATOR"]) {
    await masuk(p);
    cek(`Peran ${p}: tombol tidak terlihat, modul tidak dimuat (panel tidak ada)`, !(await tampil("tab-retur-kematian")) && await js("!document.getElementById('panel-retur-kematian')"));
    await js("document.getElementById('tab-retur-kematian').click(); true");
    cek(`Peran ${p}: klik paksa tidak membuka apa pun dan tidak meminta SSO`, await js("!document.getElementById('panel-retur-kematian') && !window.djpmLaporRetur") && !aksi.includes("buatTokenSSORetur"));
  }

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
