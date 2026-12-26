// Tab "Rekap" di menu Pembayaran (khusus Admin Utama): layar dengan server TIRUAN yang memakai rumus ASLI (_shared/rekapPembayaran.ts susunRekap).
// Rencana: plans/plan-rekap-pembayaran.md (11.5). Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*"). Data KARANGAN.
// Jalankan:  node --experimental-strip-types scripts/uji/layar/rekap-pembayaran.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), node_modules (junction), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { susunRekap } from "../../../supabase/functions/api/_shared/rekapPembayaran.ts";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9358;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1300,1100", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const panggilan = []; const semuaAksi = [];
let peran = "UTAMA";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

// ---- server tiruan: masukan karangan -> susunRekap ASLI (sama dengan yang dijalankan server)
let tahunMock = 2027;      // tahun yang dikirim server tiruan (TAHUN_AKTIF di server asli)
let skenario = "normal";   // normal | kosong | galat
let versi = 1;
let febTambah = false;      // menambah layanan USTADZ di Februari (untuk menguji rincian ikut diperbarui saat Muat ulang)             // versi 2 menambah satu bulan berdata (untuk menguji jawaban basi)
const lambat = new Map();
function masukan() {
  const m = { usulan: [], daftar: [], berkas: [], hasil: [], returBaris: [], dibayarUlang: [], dataRetur: [], bayarGanda: [], bpjsUsulan: [], bpjsRealisasi: [], kasTerisi: true, kasAt: null };
  if (skenario === "kosong") return m;
  const us = (bulan, layanan, orang, rupiah) => m.usulan.push({ bulan, layanan, orang, rupiah });
  const bk = (bulan, layanan, total) => m.berkas.push({ bulan, layanan, totalBerkas: total, totalTerbaca: total, dibuatAt: "2027-02-25T01:00:00Z" });
  const hs = (bulan, layanan, hasil, orang, rupiah) => m.hasil.push({ bulan, layanan, hasil, orang, rupiah, n: orang });
  // JANUARI: hanya daftar (menunggu bank)
  us("JANUARI", "IMAM MASJID", 2, 600000); m.daftar.push({ bulan: "JANUARI", diperbaruiAt: "2027-01-20T01:00:00Z" });
  // FEBRUARI: lengkap
  us("FEBRUARI", "BILAL JENAZAH", 5, 2000000); us("FEBRUARI", "IMAM MASJID", 2, 600000); m.daftar.push({ bulan: "FEBRUARI", diperbaruiAt: "2027-02-20T01:00:00Z" });
  bk("FEBRUARI", "BILAL JENAZAH", 2000000); bk("FEBRUARI", "IMAM MASJID", 600000);
  hs("FEBRUARI", "BILAL JENAZAH", "COCOK", 3, 1200000); hs("FEBRUARI", "IMAM MASJID", "COCOK", 2, 600000);
  m.returBaris.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", jumlah: [800000] });
  m.dibayarUlang.push({ bulan: "FEBRUARI", layanan: "BILAL JENAZAH", orang: 2, rupiah: 800000 });
  m.dataRetur.push({ bulan: "FEBRUARI", n: 2 });
  if (febTambah) us("FEBRUARI", "USTADZ", 1, 300000);
  m.bpjsUsulan.push({ bulan: "FEBRUARI", orang: 7, rupiah: 117600 });
  m.bpjsRealisasi.push({ bulan: "FEBRUARI", totalIuran: 134400, totalDibayar: 100800, dibuatAt: "2027-02-27T00:00:00Z" });
  // MARET: sebagian (Imam belum diimpor)
  us("MARET", "BILAL JENAZAH", 2, 800000); us("MARET", "IMAM MASJID", 1, 300000); m.daftar.push({ bulan: "MARET", diperbaruiAt: "2027-03-20T01:00:00Z" });
  bk("MARET", "BILAL JENAZAH", 800000); hs("MARET", "BILAL JENAZAH", "COCOK", 2, 800000);
  // APRIL: dibayar ulang melebihi retur bank (SILPA negatif) + rekening tidak dikenal
  us("APRIL", "BILAL JENAZAH", 3, 1200000); m.daftar.push({ bulan: "APRIL", diperbaruiAt: "2027-04-20T01:00:00Z" });
  bk("APRIL", "BILAL JENAZAH", 1500000); hs("APRIL", "BILAL JENAZAH", "COCOK", 2, 800000); hs("APRIL", "BILAL JENAZAH", "TIDAK DITEMUKAN", 1, 300000);
  m.returBaris.push({ bulan: "APRIL", layanan: "BILAL JENAZAH", jumlah: [400000] });
  m.dibayarUlang.push({ bulan: "APRIL", layanan: "BILAL JENAZAH", orang: 2, rupiah: 800000 });
  // JUNI: berkas bank ada, daftar Pembayaran belum dibuat (A9)
  bk("JUNI", "IMAM MASJID", 300000); hs("JUNI", "IMAM MASJID", "COCOK", 1, 300000);
  if (versi === 2) { us("MEI", "IMAM MASJID", 1, 300000); m.daftar.push({ bulan: "MEI", diperbaruiAt: null }); }
  return m;
}
function jawab(a, argsMentah) {
  const args = argsMentah.slice(1); // argumen pertama = token sesi
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0811" } };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (a !== "rekapTahunan") return { sukses: true };
  panggilan.push({ a, args });
  if (skenario === "galat") return { sukses: false, pesan: "Terjadi kesalahan saat menyusun rekap pembayaran. Silakan coba lagi." };
  const [bulan, tag] = args;
  const h = { sukses: true, tahun: tahunMock, tag: tag ?? null, ...susunRekap(masukan(), String(bulan || "")) };
  h.perhatian = h.perhatian.map((p) => (p.kode === "A6" ? { ...p, pesan: p.pesan + " <img src=x onerror=window.__kena=1>" } : p));
  return h;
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

async function masuk(p) {
  peran = p;
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: ${JSON.stringify(p)}, kecamatan: '', userId: '' })); true`);
  await kirim("Page.reload");
  await tungguSampai("document.readyState==='complete' && !!document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima");
  await tidur(2500);
}


const hitung = (a) => panggilan.filter((p) => p.a === a).length;
const isi = () => teks("#rekap-isi");
const baris = (nomorTabel, awal) => js(`(() => { const t = document.querySelectorAll('#rekap-isi table')[${nomorTabel}]; if (!t) return null; const tr = [...t.querySelectorAll('tbody tr')].find((r) => r.children[0].textContent.trim().startsWith(${JSON.stringify(awal)})); return tr ? [...tr.children].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()) : null; })()`);
const klikBulan = (nama) => js(`(() => { const b = [...document.querySelectorAll('#rekap-isi table')[0].querySelectorAll('tbody button')].find((x) => x.textContent.trim() === ${JSON.stringify(nama)}); if (!b) return false; b.click(); return true; })()`);
const bukaRekap = async () => { await klik("#tools-tab-pembayaran"); await klik("#tools-tab-rekap"); };
const lebarLayar = (w, h = 800) => kirim("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*/api/*" }] });

  // ---- peran lain: tidak ada tab Rekap, tidak ada permintaan
  for (const p of ["KECAMATAN", "GURU MAGHRIB MENGAJI", "MUI", "VERIFIKATOR"]) {
    semuaAksi.length = 0; panggilan.length = 0;
    await masuk(p);
    cek(`Peran ${p}: tanpa tab Rekap, tanpa modul Rekap, tanpa permintaan rekapTahunan`, await js("!document.getElementById('tools-tab-rekap') && !window.djpmRekapPembayaran") && !semuaAksi.includes("rekapTahunan"));
  }

  // ---- Admin Utama
  semuaAksi.length = 0; panggilan.length = 0;
  await masuk("UTAMA");
  await klik("#tab-tools");
  await tidur(800);
  cek("  bilah tab: Pembayaran, Realisasi, Rekap tampil; modul Rekap belum dimuat", await tampil("tools-tab-pembayaran") && await tampil("tools-tab-realisasi") && await tampil("tools-tab-rekap") && !(await js("!!window.djpmRekapPembayaran")) && hitung("rekapTahunan") === 0);
  const violetDiam = await warna("tools-tab-rekap");
  cek("  tab Rekap diam = violet muda (bukan sky/emerald)", rgb(violetDiam).every((n) => n > 200) && rgb(violetDiam)[1] < rgb(violetDiam)[0] + 1 && rgb(violetDiam)[1] < rgb(violetDiam)[2], violetDiam);

  await klik("#tools-tab-rekap");
  await tungguSampai("!!document.querySelector('#rekap-isi table')", "rekap tergambar");
  cek("Klik Rekap: halaman Rekap tampil, Pembayaran/Realisasi tersembunyi, 1 permintaan rekapTahunan, tab aktif violet", await tampil("tools-halaman-rekap") && !(await tampil("tools-halaman-pembayaran")) && !(await tampil("tools-halaman-realisasi")) && hitung("rekapTahunan") === 1);
  const violetAktif = await warna("tools-tab-rekap");
  cek("  warna tab aktif violet", rgb(violetAktif)[2] > 200 && rgb(violetAktif)[1] < 100 && rgb(violetAktif)[0] > 80, violetAktif);
  cek("  subjudul halaman sesuai tab Rekap", /Rekapitulasi pembayaran DJPM dan iuran BPJS TK/.test(await teks("#panel-tools > div:first-child p")), await teks("#panel-tools > div:first-child p"));
  cek("  judul resmi + posisi data tampil", /REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT \(DJPM\) KOTA MEDAN|Rekapitulasi Pembayaran Dana Jasa Pelayanan Masyarakat \(DJPM\) Kota Medan/i.test(await isi()) && /Posisi data: .*WIB/.test(await isi()), await isi());
  await foto("rekap_desktop.png");

  // ---- tahun mengikuti server (TAHUN_AKTIF), bukan angka tetap di layar
  cek("Tahun di judul = 2027 (dari server)", /Tahun 2027/.test(await js("document.querySelector('#rekap-isi').textContent")));
  tahunMock = 2028;
  await klik("#rekap-muat-ulang");
  await tungguSampai("/Tahun 2028/.test(document.querySelector('#rekap-isi').textContent)", "tahun 2028 tampil");
  cek("Tahun di judul mengikuti jawaban server (2028), bukan angka tetap", !/Tahun 2027/.test(await js("document.querySelector('#rekap-isi').textContent")));
  tahunMock = 2027;
  await klik("#rekap-muat-ulang");
  await tungguSampai("/Tahun 2027/.test(document.querySelector('#rekap-isi').textContent)", "tahun 2027 kembali");
  panggilan.splice(-2);   // dua muat ulang di atas bukan bagian dari hitungan permintaan uji-uji sesudahnya

  const feb = await baris(0, "Februari"), jan = await baris(0, "Januari"), mar = await baris(0, "Maret"), apr = await baris(0, "April"), jml = await baris(0, "JUMLAH");
  cek("Tabel A: 12 bulan + baris JUMLAH", await js("document.querySelectorAll('#rekap-isi table')[0].querySelectorAll('tbody tr').length") === 13);
  cek("  Februari lengkap: usulan 2.600.000, tersalur bank 1.800.000, retur 800.000, dibayar ulang 800.000, jumlah 2.600.000, 100,00%, SILPA 0, status Lengkap",
    feb && /^2\.600\.0007 orang$/.test(feb[1]) && /^1\.800\.0005 orang$/.test(feb[2]) && /^800\.0002 orang$/.test(feb[3]) && /^800\.0002 orang$/.test(feb[4]) && /^2\.600\.0007 orang$/.test(feb[5]) && feb[6] === "100,00%" && /^00 orang$/.test(feb[7]) && /Lengkap/.test(feb[8]), JSON.stringify(feb));
  cek("  Januari (hanya daftar): usulan ada, kolom bank '–' (bukan 0), persen '–', status Menunggu berkas bank",
    jan && /^600\.000/.test(jan[1]) && jan.slice(2, 8).every((x) => x === "–") && /Menunggu berkas bank/.test(jan[8]), JSON.stringify(jan));
  cek("  Maret sebagian: ditandai 'sementara', status Sebagian menyebut layanan yang kurang", mar && /sementara/.test(mar[6]) && /Sebagian/.test(mar[8]) && /IMAM MASJID/.test(mar[8]) && /basis berkas: 800\.000/.test(mar[1]), JSON.stringify(mar));
  cek("  April: SILPA negatif tampil apa adanya (-400.000) dengan penanda ⚠", apr && /^-400\.000/.test(apr[7]) && /⚠/.test(apr[7]), JSON.stringify(apr));
  const jun = await baris(0, "Juni");
  cek("  Juni (berkas ada, daftar belum = A9): usulan '–', persen '–', SILPA tetap tampil (ikut JUMLAH), status Sebagian menyebut daftar belum dibuat",
    jun && jun[1] === "–" && /^300\.0001 orang$/.test(jun[2]) && jun[6] === "–" && /^00 orang$/.test(jun[7]) && /Sebagian/.test(jun[8]) && /daftar Pembayaran belum dibuat/.test(jun[8]), JSON.stringify(jun));
  cek("  Bulan tanpa data (Juli): semua sel '–' dan status Belum ada", await js(`(() => { const r = [...document.querySelectorAll('#rekap-isi table')[0].querySelectorAll('tbody tr')].find((x) => x.children[0].textContent.trim() === 'Juli'); return r && [...r.children].slice(1, 8).every((c) => c.textContent.trim() === '–') && /Belum ada/.test(r.children[8].textContent); })()`));
  cek("  JUMLAH: usulan, bank, retur terisi dan persen total", jml && /^\d/.test(jml[1]) && /%$/.test(jml[6]), JSON.stringify(jml));
  const kartuTeks = await js("[...document.querySelectorAll('#rekap-isi .grid > div')].map((d) => d.textContent.replace(/\\s+/g, ' ').trim())");
  cek("Empat kartu ringkasan: Total usulan, Jumlah tersalur, SILPA (⚠ karena negatif), BPJS dibayar", kartuTeks.length === 4 && /Total usulan/i.test(kartuTeks[0]) && /dari 5 bulan berdata/.test(kartuTeks[0]) && /Jumlah tersalur/i.test(kartuTeks[1]) && /SILPA/i.test(kartuTeks[2]) && /⚠/.test(kartuTeks[2]) && /BPJS/i.test(kartuTeks[3]) && /100\.800/.test(kartuTeks[3]), JSON.stringify(kartuTeks));
  const bf = await baris(1, "Februari"), bj = await baris(1, "Januari");
  cek("Tabel B BPJS: Februari potongan 117.600, tagihan 134.400, tidak dibayarkan 33.600, dibayar 100.800, selisih -16.800 ⚠; Januari '–'",
    bf && /^117\.600/.test(bf[1]) && /^134\.400/.test(bf[2]) && /^33\.600/.test(bf[3]) && /^100\.800/.test(bf[4]) && /^-16\.800/.test(bf[5]) && /⚠/.test(bf[5]) && /Invoice diimpor/.test(bf[6]) && bj && bj.slice(1, 6).every((x) => x === "–"), JSON.stringify([bf, bj]));
  const perhatian = await js("(() => { const s = document.querySelector('#rekap-isi section'); return s ? s.textContent.replace(/\\s+/g, ' ').trim() : ''; })()");
  cek("Perlu perhatian: ada, memuat A1/A5/A9 (tinggi; Juni hanya A9, tanpa A1) dan A2/A6/A7 (6 teratas) dengan nama bulan, rupiah ditulis 'Rp 1.500.000'", /Perlu perhatian \(\d+\)/.test(perhatian) && ["A1", "A5", "A9"].every((k) => perhatian.includes(k)) && /berkas lebih Rp 300\.000/.test(perhatian) && !/Rp\d|Rp-/.test(perhatian) && !/Juni · A1/.test(perhatian), perhatian.slice(0, 600));
  const sebelumSemua = await js("document.querySelectorAll('#rekap-isi section li').length");
  const labelSemua = await js("([...document.querySelectorAll('#rekap-isi section button')].find((x) => /^Tampilkan semua/.test(x.textContent.trim())) || {}).textContent || ''");
  await klikTombolTeks("#rekap-isi", labelSemua.trim());
  const semua = await js("document.querySelector('#rekap-isi section').textContent");
  const sesudahSemua = await js("document.querySelectorAll('#rekap-isi section li').length");
  cek("  lebih dari 6 peringatan: awalnya 6 tampil, 'Tampilkan semua (7)' membuka sisanya (A3) lalu tombol berganti 'Ringkas'", sebelumSemua === 6 && labelSemua.trim() === "Tampilkan semua (7)" && sesudahSemua === 7 && /A3/.test(semua) && /Ringkas/.test(semua), JSON.stringify([sebelumSemua, labelSemua, sesudahSemua]));
  await klikTombolTeks("#rekap-isi", "Ringkas");
  cek("  teks dari server tidak dijalankan sebagai HTML (XSS)", (await js("window.__kena === undefined")) && await js("!document.querySelector('#rekap-isi img')") && /<img src=x/.test(perhatian));
  cek("  peringatan berat (merah) diurutkan sebelum yang sedang", await js("(() => { const li = [...document.querySelectorAll('#rekap-isi section li span:first-child')]; const i = li.findIndex((x) => x.className.includes('text-amber-800')); const j = li.map((x) => x.className.includes('text-red-700')).lastIndexOf(true); return li.length > 0 && (i === -1 || j < i); })()"));

  // ---- rincian per layanan
  await klikBulan("Februari");
  await tungguSampai("document.querySelectorAll('#rekap-isi table').length === 3", "rincian tergambar");
  const rb = await baris(1, "BILAL"), ri = await baris(1, "IMAM");
  cek("Klik Februari: rincian per layanan tampil (permintaan dengan bulan), Bilal & Imam, kalimat penjelas", hitung("rekapTahunan") === 2 && panggilan.at(-1).args[0] === "FEBRUARI" && rb && ri && /Februari: usulan Rp 2\.600\.000 \(7 orang\); tersalur lewat bank Rp 1\.800\.000 \(5 orang\); retur ke rekening Dinsos Rp 800\.000 \(2 orang\); sudah dibayar ulang 2 orang \(Rp 800\.000\); SILPA Rp 0 \(0 orang\)\./.test(await isi()), JSON.stringify([rb, ri]) + (await isi()).slice(0, 900));
  cek("  rincian Bilal: usulan 2.000.000, retur 800.000, dibayar ulang 800.000, 100,00%, Sudah diimpor", rb && /^2\.000\.000/.test(rb[1]) && /^800\.000/.test(rb[3]) && /^800\.000/.test(rb[4]) && rb[6] === "100,00%" && /Sudah diimpor/.test(rb[9]), JSON.stringify(rb));
  cek("  tombol bulan menandai terbuka (aria-expanded)", await js("[...document.querySelectorAll('#rekap-isi table')[0].querySelectorAll('tbody button')].find((x) => x.textContent.trim() === 'Februari').getAttribute('aria-expanded') === 'true'"));
  await foto("rekap_rincian.png");
  const nMuat = hitung("rekapTahunan");
  febTambah = true;
  await klikTombolTeks("#rekap-isi", "Muat ulang");
  await tidur(1500);
  cek("Muat ulang saat rincian terbuka: SATU permintaan (membawa bulan rincian), rincian ikut diperbarui (USTADZ baru muncul)", hitung("rekapTahunan") === nMuat + 1 && panggilan.at(-1).args[0] === "FEBRUARI" && !!(await baris(1, "USTADZ")), JSON.stringify(await baris(1, "USTADZ")));
  febTambah = false;
  const nTutup = hitung("rekapTahunan");
  await klikBulan("Februari");
  await tidur(1200);
  cek("Klik Februari lagi: rincian menutup tanpa permintaan baru, tombol aria-expanded=false", hitung("rekapTahunan") === nTutup && await js("document.querySelectorAll('#rekap-isi table').length === 2") && await js("[...document.querySelectorAll('#rekap-isi table')[0].querySelectorAll('tbody button')].find((x) => x.textContent.trim() === 'Februari').getAttribute('aria-expanded') === 'false'"));
  // rincian basi: Februari lambat, lalu Maret cepat -> yang tampil tetap Maret
  lambat.set("rekapTahunan", 2000);
  await klikBulan("Februari");
  await tidur(200);
  await klikBulan("Maret");
  await tidur(3000);
  cek("Rincian basi diabaikan: Februari (lambat) tidak menimpa Maret yang diklik sesudahnya", /Rincian per layanan · Maret/.test(await isi()) && !/Rincian per layanan · Februari/.test(await isi()));
  await klikTombolTeks("#rekap-isi", "Tutup");
  await klikBulan("Maret");
  await tungguSampai("document.querySelectorAll('#rekap-isi table').length === 3", "rincian Maret");
  const im = await baris(1, "IMAM");
  cek("Rincian Maret: layanan yang berkasnya belum diimpor menampilkan '–' dan 'Belum diimpor'", im && im.slice(2, 4).every((x) => x === "–") && /Belum diimpor/.test(im[9]), JSON.stringify(im));
  await klikTombolTeks("#rekap-isi", "Tutup");

  // ---- Unduh Excel
  await js("window.__unduhan = []; window.__namaUnduh = ''; const asli = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__unduhan.push(b); return asli(b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__namaUnduh = this.download; return; } return HTMLElement.prototype.click.call(this); }; true");
  cek("Tombol Unduh Excel ada, aktif setelah data termuat, bernuansa violet", await tampil("rekap-unduh") && await js("!document.getElementById('rekap-unduh').disabled") && rgb(await warna("rekap-unduh"))[2] > 200 && rgb(await warna("rekap-unduh"))[1] < 100);
  cek("  modul Excel belum dimuat sebelum tombol diklik", await js("!window.djpmRekapExcel"));
  const nU = hitung("rekapTahunan");
  await js("(() => { const b = document.getElementById('rekap-unduh'); b.click(); b.click(); return true; })()");   // klik ganda cepat
  await tungguSampai("window.__unduhan.length > 0 && !!window.__namaUnduh", "unduhan Rekap", 80);
  await tidur(500);
  cek("Klik Unduh Excel (juga klik ganda): SATU permintaan dengan rincian SEMUA, berkas bernama 'Rekap Pembayaran DJPM 2027.xlsx', hanya satu unduhan", hitung("rekapTahunan") === nU + 1 && panggilan.at(-1).args[0] === "SEMUA" && (await js("window.__namaUnduh")) === "Rekap Pembayaran DJPM 2027.xlsx" && (await js("window.__unduhan.length")) === 1, JSON.stringify([hitung("rekapTahunan") - nU, panggilan.at(-1).args, await js("window.__namaUnduh")]));
  const isiBerkas = await js(`(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await window.__unduhan.at(-1).arrayBuffer()); const w = wb.getWorksheet('Rekap Tahunan'); const f = w.getCell(9, 3).value; return { lembar: wb.worksheets.map((x) => x.name), judul: w.getCell(1, 1).value, usulanFeb: f, jumlahRumus: w.getCell(20, 3).value.formula, rincianSemua: wb.getWorksheet('Per Layanan').rowCount > 6 }; })()`);
  cek("  berkas yang diunduh dapat dibaca: 3 lembar, judul resmi, usulan Februari 2.600.000, JUMLAH berupa rumus, Per Layanan terisi", JSON.stringify(isiBerkas.lembar) === JSON.stringify(["Rekap Tahunan", "Per Layanan", "Pemeriksaan & Sumber Data"]) && /^REKAPITULASI PEMBAYARAN DANA JASA/.test(isiBerkas.judul) && isiBerkas.usulanFeb === 2600000 && isiBerkas.jumlahRumus === "SUM(C8:C19)" && isiBerkas.rincianSemua, JSON.stringify(isiBerkas));
  cek("  tombol kembali normal, tulisan 'Unduh Excel'", (await teks("#rekap-unduh")) === "Unduh Excel" && await js("!document.getElementById('rekap-unduh').disabled"));
  skenario = "galat";
  const nGagal = await js("window.__unduhan.length");
  await klik("#rekap-unduh");
  await tidur(1500);
  cek("Unduh saat server galat: tidak ada berkas baru, tombol pulih (tulisan semula, aktif)", (await js("window.__unduhan.length")) === nGagal && (await teks("#rekap-unduh")) === "Unduh Excel" && await js("!document.getElementById('rekap-unduh').disabled"));
  skenario = "normal";

  // ---- navigasi dari peringatan
  const sebelumDaftar = hitung("daftarRealisasiDjpm");
  cek("Tombol 'Buka Realisasi DJPM' di peringatan ada", await js("[...document.querySelectorAll('#rekap-isi section button')].some((b) => b.textContent.trim() === 'Buka Realisasi DJPM')"));
  await js("[...document.querySelectorAll('#rekap-isi section button')].find((b) => b.textContent.trim() === 'Buka Realisasi DJPM').click(); true");
  await tidur(1500);
  cek("  klik: pindah ke tab Realisasi > Realisasi DJPM", await tampil("tools-halaman-realisasi") && !(await tampil("tools-halaman-rekap")) && await js("document.getElementById('realisasi-sub-djpm').getAttribute('aria-pressed') === 'true'"));

  // ---- jawaban basi: panggilan lama yang lambat tidak boleh menimpa panggilan baru
  skenario = "normal"; versi = 1;
  await klik("#tools-tab-pembayaran");
  lambat.set("rekapTahunan", 2500);
  const n0 = hitung("rekapTahunan");
  await klik("#tools-tab-rekap");           // permintaan A (lambat, versi 1)
  await tidur(300);
  versi = 2;
  await klik("#tools-tab-pembayaran");
  await klik("#tools-tab-rekap");           // permintaan B (cepat, versi 2: ada bulan Mei)
  await tidur(4000);
  const mei = await baris(0, "Mei");
  cek("Jawaban basi diabaikan: permintaan lama (lambat) tiba terakhir tetapi tampilan tetap memakai yang terbaru (Mei berdata)", hitung("rekapTahunan") === n0 + 2 && mei && /^300\.000/.test(mei[1]), JSON.stringify(mei));
  versi = 1;

  // ---- keadaan: galat, memuat, kosong
  await klik("#tools-tab-pembayaran");
  await js("window.djpmRekapPembayaran.kosongkan(); true");
  cek("Kosongkan (keluar/ganti akun): isi layar kosong", (await js("document.getElementById('rekap-isi').children.length")) === 0);
  skenario = "galat";
  await klik("#tools-tab-rekap");
  await tungguSampai("/Rekap belum dapat dimuat/.test(document.getElementById('rekap-isi').textContent)", "keadaan galat");
  cek("Galat server: tombol Unduh Excel nonaktif (belum ada data)", await js("document.getElementById('rekap-unduh') === null || document.getElementById('rekap-unduh').disabled"));
  cek("Galat server: pesan ramah + tombol Coba lagi (tanpa tabel)", /Terjadi kesalahan saat menyusun rekap pembayaran/.test(await isi()) && await js("[...document.querySelectorAll('#rekap-isi button')].some((b) => b.textContent.trim() === 'Coba lagi') && !document.querySelector('#rekap-isi table')"));
  skenario = "normal";
  await klikTombolTeks("#rekap-isi", "Coba lagi");
  await tungguSampai("!!document.querySelector('#rekap-isi table')", "pulih setelah Coba lagi");
  cek("  Coba lagi: pulih dan tabel tampil", true);
  skenario = "kosong";
  await klikTombolTeks("#rekap-isi", "Muat ulang");
  await tungguSampai("/Belum ada data 2027/.test(document.getElementById('rekap-isi').textContent)", "keadaan kosong");
  cek("Belum ada data: pesan kosong ramah, tanpa tabel", await js("!document.querySelector('#rekap-isi table')") && /Rekap muncul setelah daftar Pembayaran dibuat/.test(await isi()));
  skenario = "normal";
  await klikTombolTeks("#rekap-isi", "Muat ulang");
  await tungguSampai("!!document.querySelector('#rekap-isi table')", "muat ulang");
  cek("Muat ulang: data kembali tampil", true);

  // ---- keluar sebelum jawaban tiba: jawaban lama tidak menggambar lagi
  await klik("#tools-tab-pembayaran");
  await js("window.djpmRekapPembayaran.kosongkan(); true");
  lambat.set("rekapTahunan", 1500);
  await klik("#tools-tab-rekap");
  await tidur(300);
  await js("window.djpmRekapPembayaran.kosongkan(); true");
  await tidur(2500);
  cek("Jawaban yang tiba SESUDAH layar dikosongkan tidak menggambar apa pun", (await js("document.getElementById('rekap-isi').children.length")) === 0);

  // ---- HP 375px
  await klik("#tools-tab-pembayaran");
  await klik("#tools-tab-rekap");
  await tungguSampai("!!document.querySelector('#rekap-isi table')", "rekap lagi");
  await lebarLayar(375);
  await tidur(800);
  const hp = await js(`(() => {
    const t = document.querySelectorAll('#rekap-isi table')[0]; const w = t.parentElement;
    const sel = t.querySelector('tbody tr td:first-child');
    return { gulir: w.scrollWidth > w.clientWidth, sticky: getComputedStyle(sel).position === 'sticky', halamanMelebar: document.documentElement.scrollWidth > window.innerWidth + 1, kartu: getComputedStyle(document.querySelector('#rekap-isi .grid')).gridTemplateColumns.split(' ').length };
  })()`);
  cek("HP 375px: tabel bergulir horizontal, kolom Bulan menempel (sticky), halaman tidak melebar, kartu 2 kolom", hp.gulir && hp.sticky && !hp.halamanMelebar && hp.kartu === 2, JSON.stringify(hp));
  await foto("rekap_hp.png");
  await lebarLayar(1300, 1100);

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
