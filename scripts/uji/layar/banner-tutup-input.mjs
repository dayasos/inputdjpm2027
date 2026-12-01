// Banner berjalan informasi penutupan input (public/js/app-banner-tutup-input.js), permintaan user 2026-12-01.
// Uji MANUAL di Chrome sungguhan, server TIRUAN.
// Jalankan:  node scripts/uji/layar/banner-tutup-input.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9345;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,900", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = [];

let peran = "KECAMATAN";
let ditutup = false;
let jadwalISO = null;      // jadwal TUTUP yang menunggu (null = belum ada)
let geserServerMs = 0;    // jam server = jam nyata + geser
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];
const statusPeriode = () => ({ sukses: true, ditutup, sumber: "MASTER", nilai: ditutup ? "TUTUP" : "BUKA", waktuServer: new Date(Date.now() + geserServerMs).toISOString(), jadwalTutup: jadwalISO ? { waktuISO: jadwalISO, waktuTeks: "04-12-2026 23:59" } : null, jadwalBuka: null, pesan: null });
function jawab(aksi) {
  if (aksi === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "MEDAN MARELAN", userId: "MEDAN MARELAN", inputDitutup: ditutup, profileBelumDiisi: false, profil: { namaLengkap: "PETUGAS UJI", nomorHp: "0800", jabatan: "X" } };
  if (aksi === "getMasterLayanan") return { kecamatan: ["BILAL JENAZAH"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (aksi === "statusInputKecKem" || aksi === "ambilStatusPeriode" || aksi === "ambilStatusDetailSetelan") return statusPeriode();
  return { sukses: true };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (!/supabase\.co|\/api\/gas/.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let aksi = "?"; try { aksi = JSON.parse(p.request.postData || "{}").action; } catch { /* abaikan */ }
  await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [...CORS, { name: "Content-Type", value: "application/json" }], body: Buffer.from(JSON.stringify({ result: jawab(aksi) })).toString("base64") });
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
const foto = async (nama) => kirim("Page.captureScreenshot", { format: "png" }).then((s) => fs.writeFileSync(path.join(os.tmpdir(), nama), Buffer.from(s.result.data, "base64")));

async function masuk(peranBaru, tutup = false) {
  peran = peranBaru; ditutup = tutup;
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: ${JSON.stringify(peranBaru)}, kecamatan: 'MEDAN MARELAN', userId: 'MEDAN MARELAN', namaLengkap: 'PETUGAS UJI', inputDitutup: ${tutup} })); true`);
  await kirim("Page.reload");
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap setelah muat ulang");
  await tungguSampai("document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima", 60);
  await tidur(3000);   // skrip per peran dimuat malas + pemeriksaan berkala 2 dtk
  await js("(() => { const m = document.getElementById('modal-notif-tutup'); if (m) m.classList.add('hidden'); return true; })()");
}
const keadaan = () => js(`(() => {
  const b = document.getElementById('bti-banner'), h = document.querySelector('header'), g = document.getElementById('pk-banner');
  if (!b) return { ada: false };
  const rb = b.getBoundingClientRect(), rh = h.getBoundingClientRect(), rg = g ? g.getBoundingClientRect() : null;
  const jalur = b.querySelector('.bti-jalur');
  return { ada: true, teks: b.querySelector('.bti-teks').textContent, salinan: b.querySelectorAll('.bti-teks').length,
    gerak: getComputedStyle(jalur).animationName, tinggi: rb.height, atas: rb.top, bawahHeader: rh.bottom, gmm: !!g, bawahGmm: rg ? rg.bottom : null,
    urutan: g ? (g.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) > 0 : null,
    lebarOk: document.documentElement.scrollWidth <= window.innerWidth + 1,
    penuh: (() => { const j = b.querySelector('.bti-jendela').getBoundingClientRect(); const l = jalur.getBoundingClientRect(); return l.right >= j.right - 1; })() };
})()`);

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("Network.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*api/gas*" }] });

  // 1. Kecamatan, periode BUKA
  await masuk("KECAMATAN");
  await tungguSampai("!!document.getElementById('bti-banner')", "banner tampil", 40);
  let k = await keadaan();
  cek("Kecamatan: banner tampil dgn teks penutupan 4 Des 23.59 WIB + perbaikan BTL 11 Des", k.ada && /DITUTUP pada Jum'at, 4 Desember 2026 pukul 23\.59 WIB/.test(k.teks) && /11 Desember 2026 pukul 23\.59 WIB/.test(k.teks), JSON.stringify(k).slice(0, 300));
  cek("Banner bergerak (animasi aktif) dan teks menutupi lebar jendela (tanpa ruang kosong)", k.gerak === "bti-geser" && k.salinan >= 2 && k.penuh, JSON.stringify(k));
  cek("Banner tepat di bawah header, tanpa gulir samping", Math.abs(k.atas - k.bawahHeader) <= 2 && k.lebarOk, JSON.stringify(k));
  await foto("djpm_banner_tutup_kecamatan.png");
  // Menempel saat digulir.
  await js("window.scrollTo(0, 600); true"); await tidur(300);
  k = await keadaan();
  cek("Saat halaman digulir, banner tetap menempel di bawah header", Math.abs(k.atas - k.bawahHeader) <= 2, JSON.stringify(k));
  await js("window.scrollTo(0, 0); true");

  // 2. HP 390px
  await kirim("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await tidur(2600);
  k = await keadaan();
  cek("HP 390px: banner tampil satu baris di bawah header, tanpa gulir samping", k.ada && k.tinggi < 45 && Math.abs(k.atas - k.bawahHeader) <= 2 && k.lebarOk, JSON.stringify(k));
  await foto("djpm_banner_tutup_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // 3. Periode ditutup tanpa muat ulang -> banner hilang (dalam <= 2 dtk)
  ditutup = true;
  await js("terapkanHakAkses(dataPengguna.role, dataPengguna.kecamatan, true); true");
  await tungguSampai("!document.getElementById('bti-banner')", "banner hilang setelah ditutup", 20).catch(() => false);
  cek("Periode ditutup (tanpa muat ulang): banner berjalan hilang", (await js("!document.getElementById('bti-banner')")) === true);

  // 4. Akun GMM: banner koordinat GMM sudah dihapus (2026-12-01) -> banner penutupan langsung di bawah header
  await masuk("GURU MAGHRIB MENGAJI");
  await tungguSampai("!!document.getElementById('bti-banner') && !!window.djpmPengingatKoordinat", "banner penutupan + skrip GMM termuat", 40);
  await tidur(2200);
  k = await keadaan();
  cek("Akun GMM: TANPA banner koordinat; banner penutupan tepat di bawah header", !k.gmm && Math.abs(k.atas - k.bawahHeader) <= 2, JSON.stringify(k));
  await js("window.scrollTo(0, 600); true"); await tidur(300);
  k = await keadaan();
  cek("Akun GMM, saat digulir: banner penutupan tetap menempel di bawah header", Math.abs(k.atas - k.bawahHeader) <= 2, JSON.stringify(k));
  await js("window.scrollTo(0, 0); true");
  await foto("djpm_banner_tutup_gmm.png");

  // 5. Admin Utama & Verifikator: tidak tampil
  await masuk("UTAMA");
  cek("Admin Utama: banner tidak tampil", (await js("!document.getElementById('bti-banner')")) === true);
  await masuk("VERIFIKATOR");
  cek("Verifikator: banner tidak tampil", (await js("!document.getElementById('bti-banner')")) === true);

  // 6. Jadwal TUTUP terpasang di aplikasi: sama -> tampil; diundur -> disembunyikan
  jadwalISO = "2026-12-04T16:59:00.000Z";
  await masuk("KECAMATAN");
  cek("Jadwal tutup terpasang 4 Des 23.59 WIB (sama dgn banner): banner tetap tampil", (await js("!!document.getElementById('bti-banner')")) === true);
  jadwalISO = "2026-12-07T16:59:00.000Z";
  await masuk("KECAMATAN");
  cek("Jadwal tutup DIUNDUR ke 7 Des: banner (yang menyebut 4 Des) disembunyikan agar tidak menyebar waktu salah", (await js("!document.getElementById('bti-banner')")) === true);
  jadwalISO = null;

  // 7. Jam SERVER sudah lewat 4 Des 23.59 WIB walau jam perangkat belum -> banner tidak tampil (ikut jam server)
  geserServerMs = Date.parse("2026-12-05T00:00:00Z") - Date.now();
  await masuk("KECAMATAN");
  cek("Jam server sudah lewat waktu tutup (jam perangkat belum): banner tidak tampil", (await js("!document.getElementById('bti-banner')")) === true);
  geserServerMs = 0;

  // 8. Login dalam keadaan sudah ditutup
  await masuk("KECAMATAN", true);
  cek("Login saat periode sudah ditutup: banner tidak tampil", (await js("!document.getElementById('bti-banner')")) === true);

  cek("Tidak ada galat JavaScript selama pengujian", galatJs.length === 0, galatJs.slice(0, 3).join(" | "));
} catch (err) { console.log("GALAT HARNESS: " + err.message); gagal++; }
finally { try { ws && ws.close(); } catch { /* abaikan */ } chrome.kill(); await tidur(500); try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* abaikan */ } }
console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
