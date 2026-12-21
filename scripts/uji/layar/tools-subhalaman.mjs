// Tools dibagi Pembayaran | Retur (server TIRUAN). Rencana: plans/plan-tools-pembayaran-retur.md (T1).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/tools-subhalaman.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9347;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,1000", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const aksi = [];
let peran = "UTAMA";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

function jawab(a) {
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "daftarReturBulanan") return { sukses: true, daftar: [] };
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
  await js("document.getElementById('tab-tools').click(); true");
  await tidur(1200);
  cek("Tools terbuka pada sub-halaman Pembayaran (bawaan)", await tampil("tools-halaman-pembayaran") && !(await tampil("tools-halaman-retur")));
  cek("Pembayaran utuh: pilih bulan/jenis, tombol tarik data, tabel batch, pejabat, SK ada di dalam sub-halaman Pembayaran",
    await js("['tools-select-bulan','tools-select-jenis','btn-tools-buat-batch','tools-preview-rekap','tools-body-tabel-batch','tools-form-pejabat','tools-sk-nomor','tools-sk-tanggal','tools-body-sk-layanan'].every((i) => !!document.querySelector('#tools-halaman-pembayaran #' + i))"));
  cek("Data Pembayaran tetap dimuat saat Tools dibuka", aksi.some((a) => /batch|pejabat/i.test(a || "")), aksi.join(","));
  await foto("djpm_tools_pembayaran.png");

  await js("document.getElementById('tools-sub-retur').click(); true");
  cek("Klik Retur: halaman Retur tampil, Pembayaran tersembunyi", await tampil("tools-halaman-retur") && !(await tampil("tools-halaman-pembayaran")));
  cek("Penanda pilihan pindah ke Retur (aria-pressed)", await js("document.getElementById('tools-sub-retur').getAttribute('aria-pressed') === 'true' && document.getElementById('tools-sub-pembayaran').getAttribute('aria-pressed') === 'false'"));
  await tidur(600);
  await foto("djpm_tools_retur.png");

  await js("document.getElementById('tab-rekap').click(); true");
  cek("Pindah ke Lihat Data: seluruh panel Tools (termasuk sub-navigasi) tersembunyi", !(await tampil("tools-sub-nav")) && !(await tampil("tools-halaman-retur")));
  await js("document.getElementById('tab-tools').click(); true");
  await tidur(600);
  cek("Kembali ke Tools: tetap di Retur, tidak dobel tampil", await tampil("tools-halaman-retur") && !(await tampil("tools-halaman-pembayaran")));
  await js("document.getElementById('tools-sub-pembayaran').click(); true");
  cek("Klik Pembayaran: kembali ke Pembayaran", await tampil("tools-halaman-pembayaran") && !(await tampil("tools-halaman-retur")));

  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await tidur(600);
  const hp = await js("(() => { const n = document.getElementById('tools-sub-nav').getBoundingClientRect(); return { kanan: Math.round(n.right), lebar: window.innerWidth, tinggi: Math.round(document.getElementById('tools-sub-retur').getBoundingClientRect().height) }; })()");
  cek("Layar ponsel 375px: sub-navigasi muat dan tombol cukup tinggi", hp.kanan <= hp.lebar && hp.tinggi >= 36, JSON.stringify(hp));
  await foto("djpm_tools_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  await masuk("KECAMATAN");
  cek("Peran KECAMATAN: tab Tools dan sub-navigasi tidak terlihat", !(await tampil("tab-tools")) && await js("!document.getElementById('tools-sub-nav')"));
  await js("document.getElementById('tab-tools').click(); true");
  cek("Peran KECAMATAN: klik paksa tab Tools tidak membuka panel", !(await tampil("tools-sub-nav")));

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
