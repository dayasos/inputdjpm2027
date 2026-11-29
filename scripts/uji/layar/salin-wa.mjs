// Salin WA "Berkas Tidak Lengkap": daftar besar dibagi otomatis (jendela Salin Bagian), daftar kecil langsung disalin.
// Uji MANUAL di Chrome sungguhan, server TIRUAN.
// Jalankan:  node scripts/uji/layar/salin-wa.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9341;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,900", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = [];

let peran = "UTAMA";
let jumlah = 300;
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];
const KEC = ["MEDAN AREA", "MEDAN BARU", "MEDAN PETISAH", "MEDAN SELAYANG", "MEDAN TEMBUNG"];
function daftar(kelompok) {
  return Array.from({ length: jumlah }, (_, i) => ({ kelompok, nama: "PENERIMA " + i, nik: String(1271000000000000 + i), layanan: "BILAL JENAZAH", kecamatan: KEC[i % 5],
    kelurahan: "KELURAHAN " + (i % 7), keterangan: "BERKAS PENDUKUNG SALAH, TIDAK ADA SK KEPENGURUSAN DARI BADAN KEMAKMURAN MASJID SETEMPAT", batasWaktu: "2026-12-11" }));
}
function jawab(aksi, args) {
  if (aksi === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "admin", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "ADMIN UJI", nomorHp: "0800", jabatan: "X" } };
  if (aksi === "getMasterLayanan") return { kecamatan: ["BILAL JENAZAH"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (aksi === "getDaftarBerkasTidakLengkapUntukWA") return { sukses: true, kelompok: args[1], data: daftar(args[1]) };
  return { sukses: true };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (!/supabase\.co|\/api\/gas/.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let aksi = "?", args = []; try { const b = JSON.parse(p.request.postData || "{}"); aksi = b.action; args = b.args || []; } catch { /* abaikan */ }
  await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [...CORS, { name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ result: jawab(aksi, args) })).toString("base64") });
}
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
function kirim(method, params = {}) { return new Promise((r) => { const i = ++id; tunggu.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }); }
async function js(ekspresi) {
  const m = await kirim("Runtime.evaluate", { expression: ekspresi, returnByValue: true, awaitPromise: true });
  if (m.result.exceptionDetails) throw new Error("JS galat: " + JSON.stringify(m.result.exceptionDetails).slice(0, 300));
  return m.result.result.value;
}
async function tungguSampai(ekspresi, label, maks = 60) { for (let i = 0; i < maks; i++) { if (await js(ekspresi).catch(() => false)) return true; await tidur(250); } throw new Error("Timeout menunggu: " + label); }
let gagal = 0;
function cek(nama, kondisi, rinci = "") { console.log((kondisi ? "LULUS  " : "GAGAL  ") + nama + (kondisi ? "" : "  -> " + rinci)); if (!kondisi) gagal++; }

async function masuk(peranBaru) {
  peran = peranBaru;
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'admin', role: ${JSON.stringify(peranBaru)}, kecamatan: '', userId: '', namaLengkap: 'PETUGAS UJI' })); true`);
  await kirim("Page.reload");
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap setelah muat ulang");
  await tungguSampai("document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima", 60);
}

const PASANG_CLIPBOARD = "window.__salin = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { window.__salin.push(t); return Promise.resolve(); } } }); true";

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("Network.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*api/gas*" }] });
  await masuk("UTAMA");
  await tungguSampai("!!window.djpmSalinWa", "modul salin WA termuat");

  // 1. Daftar besar (300 data): jendela dengan 2 tombol Salin Bagian; tiap klik menyalin satu bagian.
  jumlah = 300;
  await js(PASANG_CLIPBOARD);
  await js("document.getElementById('btn-salin-wa-kecamatan').click(); true");
  await tungguSampai("!!document.getElementById('djpm-salin-wa-bagian')", "jendela bagian tampil");
  const tombol = await js("[...document.querySelectorAll('#djpm-salin-wa-bagian button[data-bagian]')].map((b) => b.textContent)");
  cek("Daftar 300 data: jendela menampilkan 2 tombol Salin Bagian dengan jumlah data", tombol.length === 2 && /^Salin Bagian 1 \(\d+ data\)$/.test(tombol[0]) && /^Salin Bagian 2 \(\d+ data\)$/.test(tombol[1]), JSON.stringify(tombol));
  cek("Belum ada yang tersalin sebelum tombol diklik", (await js("window.__salin.length")) === 0);
  await kirim("Page.captureScreenshot", { format: "png" }).then((s) => fs.writeFileSync(path.join(os.tmpdir(), "djpm_salin_wa_bagian.png"), Buffer.from(s.result.data, "base64")));
  await js("document.querySelector('#djpm-salin-wa-bagian button[data-bagian=\"1\"]').click(); true");
  await tungguSampai("window.__salin.length === 1", "bagian 1 tersalin");
  await js("document.querySelector('#djpm-salin-wa-bagian button[data-bagian=\"2\"]').click(); true");
  await tungguSampai("window.__salin.length === 2", "bagian 2 tersalin");
  const hasil = await js("JSON.stringify({ p: window.__salin.map((t) => t.length), b1: /Bagian 1 dari 2/.test(window.__salin[0]), b2: /Bagian 2 dari 2/.test(window.__salin[1]), nik: window.__salin.join('').match(/NIK \\d+/g).length, ttd: [...document.querySelectorAll('#djpm-salin-wa-bagian button[data-bagian]')].every((b) => /tersalin/.test(b.textContent)) })");
  const h = JSON.parse(hasil);
  cek("Kedua bagian tersalin berurutan, masing-masing di bawah batas, total 300 data, tombol bertanda tersalin", h.b1 && h.b2 && h.p.every((n) => n <= 32000) && h.nik === 300 && h.ttd, hasil);
  const lapis = await js("JSON.stringify({ jendela: Number(getComputedStyle(document.getElementById('djpm-salin-wa-bagian')).zIndex), notif: Number(getComputedStyle(document.getElementById('toast-container')).zIndex), gulirTerkunci: getComputedStyle(document.body).overflow === 'hidden', fokusDiDalam: document.getElementById('djpm-salin-wa-bagian').contains(document.activeElement) })");
  const l = JSON.parse(lapis);
  cek("Notifikasi 'tersalin' berada DI ATAS jendela (tidak tertutup lapisan gelap)", l.notif > l.jendela, lapis);
  cek("Jendela dikenali pengatur pop-up: gulir halaman dikunci dan fokus dipindah ke dalam jendela", l.gulirTerkunci && l.fokusDiDalam, lapis);
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await tungguSampai("!document.getElementById('djpm-salin-wa-bagian')", "ESC menutup jendela", 20).catch(() => false);
  cek("Tombol ESC menutup jendela", (await js("!document.getElementById('djpm-salin-wa-bagian')")) === true);
  cek("Setelah ditutup, gulir halaman dilepas kembali", (await js("getComputedStyle(document.body).overflow !== 'hidden'")) === true);
  // Buka lagi untuk menguji tombol Tutup.
  await js("document.getElementById('btn-salin-wa-kecamatan').click(); true");
  await tungguSampai("!!document.getElementById('djpm-salin-wa-bagian')", "jendela bagian tampil lagi");
  await js("[...document.querySelectorAll('#djpm-salin-wa-bagian button')].find((b) => b.textContent === 'Tutup').click(); true");
  cek("Tombol Tutup menutup jendela", (await js("!document.getElementById('djpm-salin-wa-bagian')")) === true);

  // 2. Daftar kecil (20 data): langsung tersalin, tanpa jendela.
  jumlah = 20;
  await js(PASANG_CLIPBOARD);
  await js("document.getElementById('btn-salin-wa-kemenag').click(); true");
  await tungguSampai("window.__salin.length === 1", "daftar kecil tersalin");
  const kecil = await js("JSON.stringify({ jendela: !!document.getElementById('djpm-salin-wa-bagian'), kemenag: /LAYANAN KEMENAG/.test(window.__salin[0]), bagian: /Bagian \\d/.test(window.__salin[0]), jam: /00:00:00/.test(window.__salin[0]), batas: /Batas perbaikan: Jum'at, 11 Desember 2026 pukul 23\\.59 WIB/.test(window.__salin[0]) })");
  const k = JSON.parse(kecil);
  cek("Daftar 20 data Kemenag: langsung tersalin tanpa jendela, tanpa 'Bagian', batas ditulis sekali, tanpa 00:00:00", !k.jendela && k.kemenag && !k.bagian && !k.jam && k.batas, kecil);

  cek("Tidak ada galat JavaScript selama pengujian", galatJs.length === 0, galatJs.slice(0, 3).join(" | "));
} catch (err) { console.log("GALAT HARNESS: " + err.message); gagal++; }
finally { try { ws && ws.close(); } catch { /* abaikan */ } chrome.kill(); await tidur(500); try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* abaikan */ } }
console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
