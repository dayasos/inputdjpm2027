// Pengingat koordinat GMM: kotak di formulir foto plank; banner berjalan DIHAPUS 2026-12-01 (dengan server TIRUAN).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*"). Rencana: plans/plan-pengingat-koordinat-gmm.md.
// Jalankan:  node scripts/uji/layar/pengingat-koordinat-gmm.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat), WebSocket realtime dimatikan.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9337, OUT = process.env.OUT_DIR || os.tmpdir();
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,900", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const berkasDimuat = [];

const INFO_FORMULIR = "Informasikan kepada guru bahwa titik lokasinya dapat diperiksa sendiri di halaman Cek Status: djpmkotamedan.web.id/cek-status";
const JUDUL = "PENTING: Koordinat Lokasi.";
const ISI = "Koordinat dipakai Tim Monitoring untuk menemukan lokasi guru. Koordinat yang salah atau hanya perkiraan membuat guru dianggap tidak ditemukan saat monitoring dan dapat berdampak pada pembayaran Dana Jasa yang bersangkutan.";

let peran = "GURU MAGHRIB MENGAJI";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];
function jawab(aksi) {
  if (aksi === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: peran === "KECAMATAN" || peran === "GURU MAGHRIB MENGAJI" ? "MEDAN MARELAN" : "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "PETUGAS UJI", nomorHp: "0800", jabatan: "X" } };
  if (aksi === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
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
    else if (m.method === "Network.requestWillBeSent" && /\.js(\?|$)/.test(m.params.request.url)) berkasDimuat.push(m.params.request.url);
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

async function masuk(peranBaru, lebar = 1100) {
  peran = peranBaru;
  berkasDimuat.length = 0;
  await kirim("Emulation.setDeviceMetricsOverride", { width: lebar, height: 900, deviceScaleFactor: 1, mobile: lebar < 600 });
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: ${JSON.stringify(peranBaru)}, kecamatan: 'MEDAN MARELAN', userId: '', namaLengkap: 'PETUGAS UJI' })); true`);
  berkasDimuat.length = 0;   // navigasi pertama memakai sesi peran SEBELUMNYA; hitung unduhan hanya sejak sesi baru dipasang
  await kirim("Page.reload");
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap setelah muat ulang");
  await tungguSampai("document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima", 60);
}

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("Network.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*api/gas*" }] });

  // ============================ AKUN GMM ============================
  await masuk("GURU MAGHRIB MENGAJI");
  await tungguSampai("!!window.djpmPengingatKoordinat", "skrip pengingat termuat", 40);
  await tidur(2500);
  cek("GMM: skrip pengingat diunduh untuk peran GMM", berkasDimuat.some((u) => /app-pengingat-koordinat-gmm\.js/.test(u)));
  cek("GMM: banner berjalan koordinat TIDAK ada lagi (dihapus 2026-12-01)", (await js("!document.getElementById('pk-banner') && !document.querySelector('.pk-jalur')")) === true);
  // Sisa banner lama (mis. dari sesi sebelum pembaruan) dibuang oleh pemeriksaan berkala.
  await js("(() => { const d = document.createElement('div'); d.id = 'pk-banner'; d.textContent = 'SISA BANNER LAMA'; const h = document.querySelector('header'); h.parentNode.insertBefore(d, h.nextSibling); return true; })()");
  await tungguSampai("!document.getElementById('pk-banner')", "sisa banner lama dibuang", 20).catch(() => false);
  cek("Sisa elemen banner lama dibuang otomatis", (await js("!document.getElementById('pk-banner')")) === true);
  await kirim("Page.captureScreenshot", { format: "png" }).then((s) => fs.writeFileSync(`${OUT}/djpm_pk_tanpa_banner.png`, Buffer.from(s.result.data, "base64")));

  // kotak formulir (tetap ada)
  await js(`(() => { const sel = document.getElementById('input-layanan'); if (![...sel.options].some(o => o.value === 'GURU MAGHRIB MENGAJI')) { const o = document.createElement('option'); o.value = 'GURU MAGHRIB MENGAJI'; o.textContent = 'GURU MAGHRIB MENGAJI'; sel.appendChild(o); } sel.value = 'GURU MAGHRIB MENGAJI'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await tidur(500);
  // Memilih layanan GMM membuka pop-up pemilih tempat tugas (modal-kemenag) yang menutupi layar; tutup agar pengujian tampilan tidak terhalang.
  await js("(() => { for (const id of ['modal-kemenag', 'modal-ri']) { const m = document.getElementById(id); if (m) m.classList.add('hidden'); } return true; })()");
  const kotak = () => js(`(() => { const k = document.getElementById('pk-kotak-formulir'); const w = document.getElementById('wrapper-foto-plank'); if (!k) return { ada: false, wadahTampil: w && !w.classList.contains('hidden') }; const r = k.getBoundingClientRect(); return { ada: true, tampil: r.height > 0, judul: k.querySelector('strong').textContent, teks: k.textContent, pertama: w.firstElementChild === k, jumlah: document.querySelectorAll('#pk-kotak-formulir').length, wadahTampil: !w.classList.contains('hidden'), meluber: k.scrollWidth > k.clientWidth + 1 }; })()`);
  let k = await kotak();
  cek("GMM: kotak 'PENTING: Koordinat Lokasi' tampil di bagian foto plank (elemen pertama), teks persis", k.ada && k.tampil && k.pertama && k.judul === JUDUL && k.teks === JUDUL + " " + ISI + INFO_FORMULIR, JSON.stringify(k));
  const tautanKotak = await js(`(() => { const a = document.querySelectorAll('#pk-kotak-formulir a'); const x = a[0]; return { jumlah: a.length, href: x ? x.getAttribute('href') : null, target: x ? x.target : null, rel: x ? x.rel : null, teks: x ? x.textContent : null, satuBaris: x ? (() => { const r = x.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(x).lineHeight) || parseFloat(getComputedStyle(x).fontSize) * 1.45; return r.height > 0 && r.height <= lh * 1.5; })() : false }; })()`);
  cek("GMM: tautan di kotak tidak terpotong di tengah kata (satu baris utuh)", tautanKotak.satuBaris === true, JSON.stringify(tautanKotak));
  cek("GMM: kotak memuat tepat 1 tautan ke /cek-status (tab baru, noopener noreferrer)", tautanKotak.jumlah === 1 && tautanKotak.href === "/cek-status" && tautanKotak.target === "_blank" && /noopener/.test(tautanKotak.rel) && /noreferrer/.test(tautanKotak.rel) && tautanKotak.teks === "djpmkotamedan.web.id/cek-status", JSON.stringify(tautanKotak));
  await kirim("Page.captureScreenshot", { format: "png", captureBeyondViewport: true }).then((s) => fs.writeFileSync(`${OUT}/djpm_pk_formulir_desktop.png`, Buffer.from(s.result.data, "base64")));
  await js(`(() => { const sel = document.getElementById('input-layanan'); if (![...sel.options].some(o => o.value === 'IMAM MASJID')) { const o = document.createElement('option'); o.value = 'IMAM MASJID'; o.textContent = 'IMAM MASJID'; sel.appendChild(o); } sel.value = 'IMAM MASJID'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await tidur(400);
  k = await kotak();
  cek("Layanan lain dipilih: wadah foto plank tersembunyi sehingga kotak tidak terlihat", k.ada && !k.wadahTampil && !k.tampil, JSON.stringify(k));
  await js(`document.getElementById('input-layanan').value='GURU MAGHRIB MENGAJI'; document.getElementById('input-layanan').dispatchEvent(new Event('change',{bubbles:true})); true`);
  await tidur(300);
  await js("(() => { for (const id of ['modal-kemenag', 'modal-ri']) { const m = document.getElementById(id); if (m) m.classList.add('hidden'); } return true; })()");

  // idempoten + pemulihan
  await js(`(() => { for (let i = 0; i < 5; i++) window.djpmPengingatKoordinat.selaraskan(); return true; })()`);
  cek("Idempoten: selaraskan berulang tidak menggandakan kotak", await js("document.querySelectorAll('#pk-kotak-formulir').length === 1 && !document.getElementById('pk-banner')"));
  await js("document.getElementById('pk-kotak-formulir').remove(); true");
  await tungguSampai("!!document.getElementById('pk-kotak-formulir')", "kotak dipulihkan setelah terhapus (mis. formulir direset)", 20);
  cek("Kotak yang terhapus (mis. pengaturan ulang formulir) dipulihkan otomatis", true);

  // pergantian akun tanpa muat ulang (logout tidak memuat ulang halaman)
  await js(`window.__asli = JSON.stringify(dataPengguna); dataPengguna = { username: "", role: "", kecamatan: "", token: "", userId: "", kelurahanTerkunci: "" }; true`);
  await tungguSampai("!document.getElementById('pk-kotak-formulir')", "kotak dibuang saat keluar", 20);
  cek("Keluar (data pengguna dikosongkan): kotak DIBUANG tanpa muat ulang", true);
  await js(`dataPengguna = Object.assign({}, JSON.parse(window.__asli), { role: "UTAMA", token: "T2" }); true`);
  await tidur(2600);
  cek("Akun UTAMA masuk di peramban yang sama: tidak ada kotak", await js("!document.getElementById('pk-kotak-formulir')"));
  await js(`dataPengguna = Object.assign({}, JSON.parse(window.__asli)); true`);
  await tungguSampai("!!document.getElementById('pk-kotak-formulir')", "kotak kembali untuk GMM", 20);
  cek("Akun GMM masuk lagi: kotak kembali, banner tetap tidak ada", (await js("!document.getElementById('pk-banner')")) === true);

  // ============================ HP 360 px ============================
  await masuk("GURU MAGHRIB MENGAJI", 360);
  await tungguSampai("!!window.djpmPengingatKoordinat", "skrip di HP", 40);
  await tidur(2500);
  const hp = await js(`(() => ({ gulirHorizontal: document.documentElement.scrollWidth > window.innerWidth + 1, banner: !!document.getElementById('pk-banner') }))()`);
  cek("HP 360 px: tanpa banner koordinat, tidak ada gulir horizontal", !hp.banner && !hp.gulirHorizontal, JSON.stringify(hp));
  await kirim("Page.captureScreenshot", { format: "png" }).then((s) => fs.writeFileSync(`${OUT}/djpm_pk_tanpa_banner_hp.png`, Buffer.from(s.result.data, "base64")));

  // ============================ PERAN LAIN ============================
  for (const lain of ["UTAMA", "KECAMATAN", "MUI", "IMAM MASJID", "GURU SEKOLAH MINGGU"]) {
    await masuk(lain);
    await tidur(2600);
    const ada = await js("!!document.getElementById('pk-banner') || !!document.getElementById('pk-kotak-formulir') || !!document.getElementById('pk-gaya')");
    const dimuat = berkasDimuat.some((u) => /app-pengingat-koordinat-gmm\.js/.test(u));
    cek(`Peran ${lain}: tidak ada banner/kotak/gaya dan skrip pengingat TIDAK diunduh`, !ada && !dimuat, JSON.stringify({ ada, dimuat }));
  }

  cek("Tidak ada galat JavaScript selama pengujian", galatJs.length === 0, galatJs.slice(0, 3).join(" | "));
} catch (err) { console.log("GALAT HARNESS: " + err.message); gagal++; }
finally { try { ws && ws.close(); } catch { /* abaikan */ } chrome.kill(); await tidur(500); try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* abaikan */ } }
console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
