// Retur & Kematian > Proses Retur (server TIRUAN; data karangan). Rencana: plans/plan-proses-retur.md (Tahap 4).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/proses-retur.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat). Tidak memakai data penerima sungguhan.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9358;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1300,1000", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const aksi = [];
let peran = "UTAMA";
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];
const panggilan = [];          // { a, args } untuk semua aksi Proses Retur
let tundaPratinjau = 0;        // ms: memperlambat jawaban pratinjau (uji jawaban basi)
let gagalProses = null;        // bila diisi: jawaban prosesLaporRetur dibuat gagal

// ---- server tiruan (keadaan hidup: aksi tulis mengubahnya)
const L = [];
const peringatan = (kode, pesan, bisa) => ({ kode, pesan, bisaDikonfirmasi: bisa });
const lap = (id, nama, status, ekstra) => Object.assign({ id, nik: "99900000000000" + String(id).padStart(2, "0"), nama, layanan: "IMAM MASJID", kecamatan: id % 2 ? "MEDAN AREA" : "MEDAN KOTA", kelurahan: "KEL " + id,
  namaPenerima: "KTP " + nama, jenisPerbaikan: "REKENING SALAH", rekeningLama: "1000000000000" + id, rekeningBaru: "9999999999999" + id, rekeningSekarang: "1000000000000" + id, namaRekeningSekarang: nama, namaRekeningBank: nama,
  namaPadaRekening: nama + " BARU", keterangan: "", pelapor: "PETUGAS UJI", jabatanPelapor: "Staf", berkasKtp: "https://drive.google.com/file/d/AAA/view", berkasBuku: "https://drive.google.com/file/d/BBB/view",
  tanggal: "20-12-2026 08:00", status, perbaikanId: null, perbaikanKe: null, kendala: "", catatanAdmin: "", statusOleh: "", statusAt: "", peringatan: [], bolehProses: status === "DIUSULKAN" || status === "KENDALA" }, ekstra || {});
function reset() {
  L.length = 0;
  L.push(lap(1, "WARGA SATU", "DIUSULKAN"));
  L.push(lap(2, "WARGA DUA", "DIUSULKAN", { peringatan: [peringatan("REKENING_BERUBAH", "Nomor rekening penerima sudah berubah sejak dilaporkan.", true)] }));
  L.push(lap(3, "WARGA TIGA", "DIUSULKAN", { peringatan: [peringatan("REKENING_DIPAKAI_LAIN", "Rekening baru sudah dipakai penerima lain.", false)], bolehProses: false }));
  L.push(lap(4, "WARGA EMPAT", "DIPROSES", { perbaikanId: 11, perbaikanKe: 1, statusAt: "22-12-2026 09:00", bolehProses: false }));
  L.push(lap(5, "WARGA LIMA", "KENDALA", { perbaikanId: 11, perbaikanKe: 1, kendala: "REKENING DALAM STATUS DORMAN", catatanAdmin: "Aktivasi dulu", statusAt: "23-12-2026 09:00" }));
  L.push(lap(6, "<img src=x onerror=window.__kena=1>", "SUDAH DIBAYARKAN", { perbaikanId: 12, perbaikanKe: 2, bolehProses: false }));
}
reset();
let GEL = [];
function resetGel() {
  GEL = [
    { id: 11, ke: 1, terkunci: false, dibuatOleh: "admin", dibuatAt: "22-12-2026 08:30", dikunciAt: "", dikunciOleh: "", jumlah: 1, total: 300000 },
    { id: 12, ke: 2, terkunci: true, dibuatOleh: "admin", dibuatAt: "21-12-2026 08:30", dikunciAt: "21-12-2026 15:00", dikunciOleh: "admin", jumlah: 1, total: 300000 },
    { id: 13, ke: 3, terkunci: false, dibuatOleh: "admin", dibuatAt: "23-12-2026 08:30", dikunciAt: "", dikunciOleh: "", jumlah: 0, total: 0 },
  ];
}
resetGel();
const hit = (s) => L.filter((l) => l.status === s).length;
function nilaiProses(ids, kf) {
  const ok = [], ditolak = [];
  for (const i of ids) {
    const l = L.find((x) => x.id === i);
    if (!l) { ditolak.push({ id: i, nama: "", nik: "", kode: "TIDAK_DITEMUKAN", alasan: "Laporan tidak ditemukan.", bisaDikonfirmasi: false }); continue; }
    const t = (kode, alasan, bisa) => ditolak.push({ id: l.id, nama: l.nama, nik: l.nik, kode, alasan, bisaDikonfirmasi: bisa });
    if (l.status === "KENDALA") {
      if (!kf.prosesUlang) { t("PROSES_ULANG", "Laporan berstatus KENDALA. Konfirmasi proses ulang diperlukan.", true); continue; }
      if ((kf.catatan || "").trim().length < 5) { t("CATATAN_WAJIB", "Proses ulang wajib disertai catatan.", true); continue; }
    } else if (l.status !== "DIUSULKAN") { t("STATUS", "Status laporan " + l.status + ": tidak dapat diproses.", false); continue; }
    const blok = l.peringatan.find((w) => !w.bisaDikonfirmasi);
    if (blok) { t(blok.kode, blok.pesan, false); continue; }
    const bel = l.peringatan.find((w) => w.bisaDikonfirmasi && !(w.kode === "REKENING_BERUBAH" ? kf.rekeningBerubah : kf.tidakAktif));
    if (bel) { t(bel.kode, bel.pesan, true); continue; }
    ok.push(l);
  }
  return { ok, ditolak };
}
const keBaru = () => GEL.reduce((m, g) => Math.max(m, g.ke), 0) + 1;
function jawab(a, args) {
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (a === "daftarReturBulanan") return { sukses: true, daftar: [] };
  if (!/ProsesRetur$|LaporRetur$|PerbaikanRetur$/.test(a)) return { sukses: true };
  panggilan.push({ a, args });
  const [bulan, x, y, z] = args;
  if (a === "ringkasanProsesRetur") {
    return { sukses: true, tahun: 2027, bulan: [{ bulan: "FEBRUARI", total: 3, cocok: 3, namaBerbeda: 0, tidakDitemukan: 0, belumDiusulkan: 3, diusulkan: 0, diproses: 0, kendala: 0, sudahDibayarkan: 0, dibatalkan: 0, totalDibayarkan: 0, jumlahGelombang: 0, gelombangTerbuka: 0 },
      { bulan: "MARET", total: 10, cocok: 8, namaBerbeda: 1, tidakDitemukan: 1, belumDiusulkan: 2, diusulkan: hit("DIUSULKAN"), diproses: hit("DIPROSES"), kendala: hit("KENDALA"), sudahDibayarkan: hit("SUDAH DIBAYARKAN"), dibatalkan: 0, totalDibayarkan: 300000 * hit("SUDAH DIBAYARKAN"), jumlahGelombang: GEL.length, gelombangTerbuka: 2 }],
      kendala: { sebelumProses: ["BERKAS TIDAK SESUAI", "LAINNYA"], sesudahProses: ["REKENING DALAM STATUS TUTUP", "REKENING DALAM STATUS DORMAN", "NAMA DI REKENING BERBEDA", "REKENING TIDAK DITEMUKAN", "LAINNYA"] }, batasMassal: 200 };
  }
  if (a === "daftarProsesRetur") return { sukses: true, tahun: 2027, bulan, laporan: JSON.parse(JSON.stringify(L)), gelombang: JSON.parse(JSON.stringify(GEL)), daftarPembayaranBulanIni: 0 };
  if (a === "pratinjauProsesRetur" || a === "prosesLaporRetur") {
    const { ok, ditolak } = nilaiProses(x, z);
    const ke = y.mode === "BARU" ? keBaru() : GEL.find((g) => g.id === y.perbaikanId).ke;
    if (a === "pratinjauProsesRetur") return { sukses: true, pratinjau: true, bulan, ke, akanDiproses: ok.length, ringkasan: { nomorDiganti: ok.length, namaDiperbaiki: ok.length, tanpaPerubahan: 0 }, ditolak };
    if (gagalProses) return gagalProses;
    if (ok.length === 0) return { sukses: false, pesan: "Tidak ada laporan yang dapat diproses.", ditolak };
    let g = GEL.find((q) => q.id === y.perbaikanId);
    if (y.mode === "BARU") { g = { id: 20 + ke, ke, terkunci: false, dibuatOleh: "petugas", dibuatAt: "24-12-2026 10:00", dikunciAt: "", dikunciOleh: "", jumlah: 0, total: 0 }; GEL.push(g); }
    for (const l of ok) { l.status = "DIPROSES"; l.perbaikanId = g.id; l.perbaikanKe = g.ke; l.kendala = ""; l.bolehProses = false; g.jumlah++; g.total += 300000; }
    return { sukses: true, bulan, ke: g.ke, perbaikanId: g.id, diproses: ok.length, ringkasan: {}, ditolak, pesan: ok.length + " laporan diproses ke Perbaikan ke-" + g.ke + "." };
  }
  if (a === "tandaiKendalaLaporRetur") { let n = 0; for (const i of x) { const l = L.find((q) => q.id === i); if (l && (l.status === "DIUSULKAN" || l.status === "DIPROSES")) { l.status = "KENDALA"; l.kendala = y; l.catatanAdmin = z; l.bolehProses = true; n++; } } return { sukses: true, ditandai: n, ditolak: [], pesan: n + " laporan ditandai KENDALA." }; }
  if (a === "tandaiDibayarLaporRetur") { let n = 0; for (const l of L) { if (l.status === "DIPROSES" && (z ? l.perbaikanId === z : x.includes(l.id))) { l.status = "SUDAH DIBAYARKAN"; n++; } } return { sukses: true, ditandai: n, ditolak: [], pesan: n + " laporan ditandai SUDAH DIBAYARKAN." }; }
  if (a === "batalkanProsesLaporRetur") { const l = L.find((q) => q.id === bulan); const g = GEL.find((q) => q.id === l.perbaikanId); g.jumlah--; l.status = "DIUSULKAN"; l.perbaikanId = null; l.perbaikanKe = null; l.bolehProses = true; return { sukses: true, pesan: "Proses dibatalkan. Laporan kembali berstatus DIUSULKAN." }; }
  if (a === "ambilPerbaikanRetur") {
    const g = GEL.find((q) => q.id === bulan);
    const baris = L.filter((l) => l.perbaikanId === g.id).map((l, i) => ({ no: i + 1, laporanId: l.id, nik: l.nik, namaPadaRekening: l.namaPadaRekening, layanan: l.layanan, nomorRekening: l.rekeningBaru, jumlah: 300000, kecamatan: l.kecamatan, kelurahan: l.kelurahan, kendalaKemudian: "", statusLaporan: l.status }));
    return { sukses: true, tahun: 2027, perbaikan: { id: g.id, bulan: "MARET", ke: g.ke, terkunci: g.terkunci }, baris, total: baris.length * 300000 };
  }
  if (a === "rekapProsesRetur") return { sukses: true, tahun: 2027, bulan, laporan: L.map((l) => ({ id: l.id, nik: l.nik, nama: l.nama, layanan: l.layanan, kecamatan: l.kecamatan, kelurahan: l.kelurahan, jenisPerbaikan: l.jenisPerbaikan, status: l.status, perbaikanKe: l.perbaikanKe, kendala: l.kendala, catatanAdmin: l.catatanAdmin, pelapor: l.pelapor, tanggal: l.tanggal, statusAt: l.statusAt })), belumDiusulkan: [{ no: 1, nik: "9990000000009999", namaRekeningBank: "BELUM X", nomorRekening: "00000000000001", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "K", noKontak: "" }] };
  if (a === "kunciPerbaikanRetur") { GEL.find((q) => q.id === bulan).terkunci = true; return { sukses: true, pesan: "Gelombang dikunci." }; }
  if (a === "hapusPerbaikanRetur") { GEL = GEL.filter((q) => q.id !== bulan); return { sukses: true, pesan: "Gelombang dihapus." }; }
  return { sukses: true };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (!/supabase\.co|\/api\//.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let a = "?", args = [];
  try { const j = JSON.parse(p.request.postData || "{}"); a = j.action; args = (j.args || []).slice(1); /* argumen pertama = token sesi */ } catch { /* abaikan */ }
  aksi.push(a);
  const hasil = jawab(a, args);
  if (a === "pratinjauProsesRetur" && tundaPratinjau) { const ms = tundaPratinjau; tundaPratinjau = 0; await tidur(ms); }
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
const tampil = (idEl) => js(`(() => { const e = document.getElementById(${JSON.stringify(idEl)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`);
const teks = (idEl) => js(`(document.getElementById(${JSON.stringify(idEl)}) || {}).textContent || ''`);
const foto = async (nama) => { const s = await kirim("Page.captureScreenshot", { format: "png" }); const f = path.join(os.tmpdir(), nama); fs.writeFileSync(f, Buffer.from(s.result.data, "base64")); console.log("       foto: " + f); };

async function masuk(p) {
  peran = p; aksi.length = 0;
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: ${JSON.stringify(p)}, kecamatan: '', userId: '' })); true`);
  await kirim("Page.reload");
  await tungguSampai("document.readyState==='complete' && !!document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima");
  await tidur(2500);
}

const klik = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const klikTeks = (dalam, t) => js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(dalam + " button")})].find((x) => x.textContent.trim() === ${JSON.stringify(t)}); if (!b) return false; b.click(); return true; })()`);
const baris = () => js("document.querySelectorAll('#proses-tabel tbody tr').length");
const barisDari = (nama) => `[...document.querySelectorAll('#proses-tabel tbody tr')].find((r) => r.textContent.includes(${JSON.stringify(nama)}))`;
const tombolBaris = (nama) => js(`(() => { const r = ${barisDari(nama)}; return r ? [...r.querySelectorAll('button')].map((b) => b.textContent.trim() + (b.disabled ? '(mati)' : '')) : null; })()`);
const klikBaris = (nama, t) => js(`(() => { const r = ${barisDari(nama)}; const b = r && [...r.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(t)}); if (!b) return false; b.click(); return true; })()`);
const cekBaris = (nama) => js(`(() => { const r = ${barisDari(nama)}; const c = r && r.querySelector('input[type=checkbox]'); if (!c) return false; c.click(); return true; })()`);
const dialogAda = () => js("!!document.getElementById('proses-dialog')");
const toastTeks = () => teks("toast-container");
const bersihToast = () => js("document.getElementById('toast-container').textContent = ''; true");
const panggil = (a) => panggilan.filter((p) => p.a === a);
const tungguPratinjau = async (n) => { await tungguSampai(`!document.getElementById('proses-dialog-ya') || (!document.getElementById('proses-pratinjau').textContent.includes('Memeriksa') )`, "pratinjau selesai"); await tidur(150); };

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("DOM.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*/api/*" }] });

  // ---- Kecamatan tidak melihat tab Proses Retur
  await masuk("KECAMATAN");
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await tungguSampai("!!document.getElementById('retur-tab-lapor')", "tab dalam");
  cek("Kecamatan: tombol tab Proses Retur tersembunyi, tidak ada permintaan Proses Retur", await js("document.getElementById('retur-tab-proses').classList.contains('hidden')") && !aksi.some((a) => /ProsesRetur/.test(a)));

  // ---- Admin Utama
  reset(); resetGel(); panggilan.length = 0;
  await masuk("UTAMA");
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await tungguSampai("!!document.getElementById('retur-tab-proses') && !document.getElementById('retur-tab-proses').classList.contains('hidden')", "tab Proses terlihat");
  cek("Admin Utama: tab 'Proses Retur' tampil dan berwarna biru", (await teks("retur-tab-proses")).trim() === "Proses Retur" && await js("(() => { const c = document.getElementById('retur-tab-proses').classList; return c.contains('bg-blue-50') && c.contains('text-blue-700'); })()"));
  cek("Modul Proses Retur belum dimuat sebelum tab dibuka", await js("!window.djpmProsesRetur"));
  await js("document.getElementById('retur-tab-proses').click(); true");
  await tungguSampai("document.querySelectorAll('#proses-tabel tbody tr').length === 6", "tabel terisi");
  cek("Tab dibuka: tab aktif biru penuh, bulan terakhir (MARET) terpilih, 6 laporan tampil", await js("document.getElementById('retur-tab-proses').classList.contains('bg-blue-600') && document.getElementById('proses-bulan').value === 'MARET'"));
  cek("  pilihan bulan hanya bulan yang punya Data Retur (2)", await js("document.getElementById('proses-bulan').options.length") === 2);
  cek("  kartu ringkasan: Data Retur 10, Diusulkan 3, Diproses 1, Kendala 1, Sudah dibayarkan 1, Total dibayarkan Rp300.000", await js("(() => { const t = document.getElementById('proses-kartu').textContent.replace(/\\s+/g, ' '); return /Data Retur\\s*10/.test(t) && /Belum diusulkan\\s*2/.test(t) && /Diusulkan\\s*3/.test(t) && /Diproses\\s*1/.test(t) && /Kendala\\s*1/.test(t) && /Sudah dibayarkan\\s*1/.test(t) && /Total dibayarkan\\s*Rp300\\.000/.test(t); })()"));
  cek("  NIK disamarkan; nama berisi HTML tampil sebagai teks (tidak dieksekusi)", await js("document.getElementById('proses-tabel').textContent.includes('9990********0001') && !document.getElementById('proses-tabel').textContent.includes('99900000000000') && document.getElementById('proses-tabel').textContent.includes('<img src=x') && !window.__kena && !document.querySelector('#proses-tabel img')"));
  cek("  rekening 'sekarang -> baru' tampil, bagian baru tebal", await js("(() => { const r = " + barisDari("WARGA SATU") + "; const t = r.textContent; return t.includes('10000000000001') && t.includes('\\u2192 99999999999991') && !!r.querySelector('.font-bold'); })()"));
  cek("  tautan Drive KTP/Buku: tab baru + noopener", await js("(() => { const a = [...document.querySelectorAll('#proses-tabel a')]; return a.length === 12 && a.every((x) => x.target === '_blank' && /noopener/.test(x.rel) && x.href.startsWith('https://drive.google.com/')); })()"));
  cek("  peringatan: kuning (bisa dikonfirmasi) untuk WARGA DUA, merah (menghalangi) untuk WARGA TIGA", await js("(() => { const a = " + barisDari("WARGA DUA") + ".querySelector('.text-amber-700'); const b = " + barisDari("WARGA TIGA") + ".querySelector('.text-red-700'); return !!a && !!b && /berubah/.test(a.textContent) && /dipakai penerima lain/.test(b.textContent); })()"));
  cek("  WARGA KENDALA: alasan + catatan admin tampil", await js(barisDari("WARGA LIMA") + ".textContent.includes('Kendala: REKENING DALAM STATUS DORMAN') && " + barisDari("WARGA LIMA") + ".textContent.includes('Catatan: Aktivasi dulu')"));
  await foto("djpm_proses_utama.png");

  // tombol per status
  const tb = async (n) => (await tombolBaris(n)).join("|");
  cek("Tombol per status: DIUSULKAN = Proses+Kendala; Proses MATI bila ada penghalang", await tb("WARGA SATU") === "Proses|Kendala" && await tb("WARGA TIGA") === "Proses(mati)|Kendala");
  cek("  DIPROSES = Kendala + Sudah Dibayarkan + Batalkan Proses; KENDALA = Proses ulang; SUDAH DIBAYARKAN = tanpa tombol", await tb("WARGA EMPAT") === "Kendala|Sudah Dibayarkan|Batalkan Proses" && await tb("WARGA LIMA") === "Proses ulang" && await tombolBaris("onerror") && (await tombolBaris("onerror")).length === 0);

  // saringan
  await klikTeks("#proses-saring-status", "Kendala (1)");
  cek("Saringan status 'Kendala': 1 baris", await baris() === 1);
  await klikTeks("#proses-saring-status", "Semua (6)");
  await js("(() => { const c = document.getElementById('proses-cari'); c.value = 'warga dua'; c.dispatchEvent(new Event('input')); return true; })()");
  cek("Cari 'warga dua': 1 baris", await baris() === 1);
  await js("(() => { const c = document.getElementById('proses-cari'); c.value = 'ktp warga dua'; c.dispatchEvent(new Event('input')); return true; })()");
  cek("Cari lewat NAMA KTP ('ktp warga dua'): 1 baris (pencarian memuat nama rekening dan nama penerima)", await baris() === 1);
  await js("(() => { const c = document.getElementById('proses-cari'); c.value = ''; c.dispatchEvent(new Event('input')); const k = document.getElementById('proses-kecamatan'); k.value = 'MEDAN KOTA'; k.dispatchEvent(new Event('change')); return true; })()");
  cek("Saringan kecamatan MEDAN KOTA: hanya id genap (3 baris)", await baris() === 3);
  await js("(() => { const k = document.getElementById('proses-kecamatan'); k.value = ''; k.dispatchEvent(new Event('change')); return true; })()");

  // ---- Proses satu laporan bersih
  await klikBaris("WARGA SATU", "Proses");
  await tungguSampai("!!document.getElementById('proses-dialog-ya') && !document.getElementById('proses-dialog-ya').disabled", "dialog Proses siap");
  cek("Dialog Proses: ringkasan 'akan diproses ke Perbaikan ke-4', tujuan bawaan 'Gelombang baru', pilihan hanya gelombang TERBUKA (ke-1, ke-3), tombol 'Proses 1 laporan'", (await teks("proses-pratinjau")).includes("1 laporan akan diproses ke Perbaikan ke-4") && (await js("[...document.getElementById('proses-tujuan').options].map((o) => o.text).join('|')")).includes("Tambahkan ke Perbaikan ke-1") && !(await js("[...document.getElementById('proses-tujuan').options].map((o) => o.text).join('|')")).includes("ke-2") && (await teks("proses-dialog-ya")).trim() === "Proses 1 laporan");
  cek("  formulir terbuka dihitung 'sedang diisi'", await js("formSedangDiisi() === true"));
  await foto("djpm_proses_dialog.png");
  await klik("#proses-dialog-ya");
  await tungguSampai("!document.getElementById('proses-dialog')", "dialog tertutup");
  const p1 = panggil("prosesLaporRetur")[0];
  cek("  kirim: bulan MARET, id [1], tujuan BARU, konfirmasi kosong", !!p1 && p1.args[0] === "MARET" && JSON.stringify(p1.args[1]) === "[1]" && p1.args[2].mode === "BARU" && p1.args[3].rekeningBerubah === false && p1.args[3].prosesUlang === false, JSON.stringify(p1 || {}));
  await tungguSampai("/Perbaikan ke-4/.test(document.getElementById('toast-container').textContent)", "toast sukses");
  await tungguSampai("document.getElementById('proses-tabel').textContent.includes('Perbaikan ke-4')", "tabel diperbarui");
  cek("  sesudah proses: laporan WARGA SATU berstatus DIPROSES 'Perbaikan ke-4', gelombang ke-4 muncul, kartu Diproses 2", await js(barisDari("WARGA SATU") + ".textContent.includes('DIPROSES')") && await js("!!document.querySelector('#proses-gelombang [data-gelombang=\"4\"]')") && /Diproses\s*2/.test(await teks("proses-kartu")));
  cek("  setelah dialog tertutup: tidak lagi 'sedang diisi'", await js("formSedangDiisi() === false"));

  // ---- Proses massal dengan konfirmasi (WARGA DUA butuh konfirmasi, WARGA TIGA terhalang)
  await cekBaris("WARGA DUA"); await cekBaris("WARGA TIGA");
  cek("Centang 2 baris: bilah aksi massal muncul '2 laporan dipilih' dengan 3 tombol", await js("(() => { const m = document.getElementById('proses-massal'); return !m.classList.contains('hidden') && m.textContent.includes('2 laporan dipilih') && [...m.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|') === 'Proses terpilih|Tandai Sudah Dibayarkan|Tandai Kendala|Hapus pilihan'; })()"));
  await klikTeks("#proses-massal", "Proses terpilih");
  await tungguSampai("!!document.getElementById('proses-konf-rekeningBerubah')", "kotak konfirmasi muncul");
  cek("Dialog: laporan terhalang tercantum merah (WARGA TIGA: rekening baru dipakai penerima lain), kotak konfirmasi 'rekening berubah' muncul, tombol Proses MATI", (await teks("proses-pratinjau")).includes("WARGA TIGA") && (await teks("proses-pratinjau")).includes("dipakai penerima lain") && await js("document.getElementById('proses-dialog-ya').disabled === true") && (await teks("proses-konfirmasi")).includes("SUDAH BERUBAH"));
  await klik("#proses-konf-rekeningBerubah");
  await tungguSampai("!document.getElementById('proses-dialog-ya').disabled", "tombol Proses aktif setelah konfirmasi");
  const pr = panggil("pratinjauProsesRetur").pop();
  cek("  mencentang konfirmasi: pratinjau diulang dengan rekeningBerubah=true; tombol 'Proses 1 laporan'", pr.args[3].rekeningBerubah === true && (await teks("proses-dialog-ya")).trim() === "Proses 1 laporan");
  await js("(() => { const s = document.getElementById('proses-tujuan'); s.value = '11'; s.dispatchEvent(new Event('change')); return true; })()");
  await tungguPratinjau();
  cek("  memilih 'Tambahkan ke Perbaikan ke-1': pratinjau diulang dengan tujuan TAMBAH id 11", (() => { const q = panggil("pratinjauProsesRetur").pop(); return q.args[2].mode === "TAMBAH" && q.args[2].perbaikanId === 11; })() && (await teks("proses-pratinjau")).includes("Perbaikan ke-1"));
  await klik("#proses-dialog-ya");
  await tungguSampai("!document.getElementById('proses-dialog')", "dialog tertutup 2");
  await tungguSampai("document.getElementById('toast-container').textContent.includes('tidak diproses')", "toast menyebut yang tidak diproses");
  cek("  hasil: 1 diproses (WARGA DUA), toast menyebut 1 laporan tidak diproses; pilihan dibersihkan", await js(barisDari("WARGA DUA") + ".textContent.includes('DIPROSES')") && await js("document.getElementById('proses-massal').classList.contains('hidden')") && JSON.stringify(panggil("prosesLaporRetur").pop().args[3].rekeningBerubah) === "true");

  // ---- Proses ulang KENDALA: perlu konfirmasi + catatan
  await bersihToast();
  await klikBaris("WARGA LIMA", "Proses ulang");
  await tungguSampai("!!document.getElementById('proses-konf-prosesUlang')", "konfirmasi proses ulang");
  await klik("#proses-konf-prosesUlang");
  await tungguSampai("!!document.getElementById('proses-catatan')", "kolom catatan muncul");
  cek("Proses ulang: setelah dicentang, kolom catatan wajib muncul dan tombol Proses MATI", await js("document.getElementById('proses-dialog-ya').disabled === true"));
  await js("(() => { const c = document.getElementById('proses-catatan'); c.focus(); c.value = 'Sudah aktif'; c.dispatchEvent(new Event('input')); return true; })()");
  await tidur(900);
  await tungguSampai("!document.getElementById('proses-dialog-ya').disabled", "tombol aktif setelah catatan");
  cek("  mengetik catatan: fokus & isi kolom tidak hilang saat pratinjau diulang; tombol aktif", await js("document.activeElement.id === 'proses-catatan' && document.getElementById('proses-catatan').value === 'Sudah aktif'"));
  await klik("#proses-dialog-ya");
  await tungguSampai("!document.getElementById('proses-dialog')", "dialog tertutup 3");
  const pu = panggil("prosesLaporRetur").pop();
  cek("  kirim: prosesUlang=true dan catatan 'Sudah aktif'", pu.args[3].prosesUlang === true && pu.args[3].catatan === "Sudah aktif" && JSON.stringify(pu.args[1]) === "[5]");

  // ---- Kendala
  await bersihToast();
  await cekBaris("WARGA TIGA"); await cekBaris("WARGA EMPAT");
  await klikTeks("#proses-massal", "Tandai Kendala");
  cek("Kendala: campuran DIUSULKAN + DIPROSES ditolak dengan pesan, tanpa dialog", /statusnya harus sama/.test(await toastTeks()) && !(await dialogAda()));
  await js("(() => { document.querySelectorAll('#proses-tabel tbody input[type=checkbox]:checked').forEach((c) => c.click()); return true; })()");
  await klikBaris("WARGA EMPAT", "Kendala");
  await tungguSampai("!!document.getElementById('proses-kendala')", "dialog kendala");
  cek("Kendala pada DIPROSES: pilihan = 5 kendala dari bank (Tutup, Dorman, Nama berbeda, Tidak ditemukan, Lainnya)", (await js("[...document.getElementById('proses-kendala').options].map((o) => o.value).filter(Boolean).join('|')")) === "REKENING DALAM STATUS TUTUP|REKENING DALAM STATUS DORMAN|NAMA DI REKENING BERBEDA|REKENING TIDAK DITEMUKAN|LAINNYA");
  await klik("#proses-dialog button:last-child");
  cek("  tanpa memilih: pesan 'Pilih jenis kendala', tanpa permintaan", (await teks("proses-kendala-galat")).includes("Pilih jenis kendala") && panggil("tandaiKendalaLaporRetur").length === 0);
  await js("(() => { const s = document.getElementById('proses-kendala'); s.value = 'LAINNYA'; s.dispatchEvent(new Event('change')); return true; })()");
  await klik("#proses-dialog button:last-child");
  cek("  LAINNYA tanpa catatan: ditolak (minimal 5 karakter)", (await teks("proses-kendala-galat")).includes("minimal 5 karakter") && panggil("tandaiKendalaLaporRetur").length === 0);
  await js("(() => { const s = document.getElementById('proses-kendala'); s.value = 'REKENING DALAM STATUS TUTUP'; s.dispatchEvent(new Event('change')); return true; })()");
  await klik("#proses-dialog button:last-child");
  await tungguSampai("!document.getElementById('proses-dialog')", "dialog kendala tertutup");
  const pk = panggil("tandaiKendalaLaporRetur")[0];
  cek("  kirim: id [4], kendala 'REKENING DALAM STATUS TUTUP'; baris berubah KENDALA", JSON.stringify(pk.args[1]) === "[4]" && pk.args[2] === "REKENING DALAM STATUS TUTUP" && await js(barisDari("WARGA EMPAT") + ".textContent.includes('Kendala: REKENING DALAM STATUS TUTUP')"));
  await klikBaris("WARGA TIGA", "Kendala");
  await tungguSampai("!!document.getElementById('proses-kendala')", "dialog kendala 2");
  cek("Kendala pada DIUSULKAN: pilihan hanya BERKAS TIDAK SESUAI dan LAINNYA", (await js("[...document.getElementById('proses-kendala').options].map((o) => o.value).filter(Boolean).join('|')")) === "BERKAS TIDAK SESUAI|LAINNYA");
  await js("document.querySelector('#proses-dialog button').click(); true");

  // ---- Sudah Dibayarkan
  await js("(() => { const g = document.querySelector('#proses-dialog'); if (g) g.remove(); return true; })()");
  await tidur(300);
  await klikBaris("WARGA SATU", "Sudah Dibayarkan");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog konfirmasi bayar");
  cek("Sudah Dibayarkan: dialog konfirmasi menyebut FINAL, belum ada permintaan", (await teks("modal-konfirm-pesan")).includes("FINAL") && panggil("tandaiDibayarLaporRetur").length === 0);
  await klik("#modal-konfirm-btn-batal"); await tidur(500);
  cek("  Batal: tidak ada permintaan", panggil("tandaiDibayarLaporRetur").length === 0);
  await klikBaris("WARGA SATU", "Sudah Dibayarkan");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog konfirmasi bayar 2");
  await klik("#modal-konfirm-btn-ya");
  await tungguSampai("document.getElementById('proses-tabel') && " + barisDari("WARGA SATU") + ".textContent.includes('SUDAH DIBAYARKAN')", "status dibayar");
  const pb = panggil("tandaiDibayarLaporRetur")[0];
  cek("  Ya: id [1], tanpa gelombang; status berubah SUDAH DIBAYARKAN", JSON.stringify(pb.args[1]) === "[1]" && pb.args[2] === null);

  // ---- Batalkan Proses
  await klikBaris("WARGA DUA", "Batalkan Proses");
  await tungguSampai("!!document.getElementById('proses-batal-alasan')", "dialog batal");
  await klik("#proses-dialog button:last-child");
  cek("Batalkan Proses tanpa alasan: ditolak (minimal 10 karakter), tanpa permintaan", (await teks("proses-batal-galat")).includes("minimal 10 karakter") && panggil("batalkanProsesLaporRetur").length === 0);
  await js("(() => { const a = document.getElementById('proses-batal-alasan'); a.value = 'Salah pilih penerima'; a.dispatchEvent(new Event('input')); return true; })()");
  await klik("#proses-dialog button:last-child");
  await tungguSampai("!document.getElementById('proses-dialog')", "dialog batal tertutup");
  cek("  dengan alasan: batalkanProsesLaporRetur(id 2, alasan); baris kembali DIUSULKAN", panggil("batalkanProsesLaporRetur")[0].args[0] === 2 && panggil("batalkanProsesLaporRetur")[0].args[1] === "Salah pilih penerima" && await js(barisDari("WARGA DUA") + ".textContent.includes('DIUSULKAN')"));

  // ---- Gelombang
  cek("Gelombang: 5 kartu (ke-1 terbuka, ke-2 TERKUNCI, ke-3 kosong, ke-4 dan ke-5 hasil proses tadi); yang terkunci tanpa tombol Kunci/Hapus", await js("document.querySelectorAll('#proses-gelombang [data-gelombang]').length") === 5 && await js("(() => { const k = document.querySelector('#proses-gelombang [data-gelombang=\"2\"]'); const t = [...k.querySelectorAll('button')].map((b) => b.textContent.trim()); return k.textContent.includes('Terkunci') && !t.includes('Kunci') && !t.includes('Hapus'); })()"));
  cek("  gelombang kosong (ke-3): tombol Hapus ada, Kunci & 'Tandai seluruh gelombang' MATI", await js("(() => { const k = document.querySelector('#proses-gelombang [data-gelombang=\"3\"]'); const b = [...k.querySelectorAll('button')]; const h = b.find((x) => x.textContent.trim() === 'Hapus'); const ku = b.find((x) => x.textContent.trim() === 'Kunci'); const by = b.find((x) => x.textContent.startsWith('Tandai seluruh')); return !!h && ku.disabled && by.disabled; })()"));
  await js("[...document.querySelectorAll('#proses-gelombang [data-gelombang=\"3\"] button')].find((x) => x.textContent.trim() === 'Hapus').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "konfirmasi hapus");
  await klik("#modal-konfirm-btn-ya");
  await tungguSampai("!document.querySelector('#proses-gelombang [data-gelombang=\"3\"]')", "gelombang ke-3 hilang");
  cek("  Hapus gelombang kosong: hapusPerbaikanRetur(id 13), kartu hilang", panggil("hapusPerbaikanRetur")[0].args[0] === 13);
  // Batalkan Proses pada gelombang terkunci mati: kunci ke-1 dulu
  await js("[...document.querySelectorAll('#proses-gelombang [data-gelombang=\"1\"] button')].find((x) => x.textContent.trim() === 'Kunci').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "konfirmasi kunci");
  cek("Kunci gelombang: dialog menjelaskan tak bisa ditambah/dibatalkan lagi", (await teks("modal-konfirm-pesan")).includes("tidak dapat ditambah"));
  await klik("#modal-konfirm-btn-ya");
  await tungguSampai("document.querySelector('#proses-gelombang [data-gelombang=\"1\"]').textContent.includes('Terkunci')", "ke-1 terkunci");
  cek("  setelah dikunci: kartu ke-1 tanpa tombol Kunci/Hapus", await js("(() => { const t = [...document.querySelectorAll('#proses-gelombang [data-gelombang=\"1\"] button')].map((b) => b.textContent.trim()); return !t.includes('Kunci') && !t.includes('Hapus'); })()"));
  // Tandai seluruh gelombang (ke-4 berisi WARGA SATU? sudah dibayar; pakai ke-4 yang masih DIPROSES: tidak ada) -> gunakan gelombang 1 bila ada DIPROSES
  const adaDiproses = await js("[...document.querySelectorAll('#proses-tabel tbody tr')].some((r) => r.textContent.includes('DIPROSES') && !r.textContent.includes('SUDAH DIBAYARKAN'))");
  if (adaDiproses) {
    const gelDipakai = await js("(() => { const k = [...document.querySelectorAll('#proses-gelombang [data-gelombang]')].find((q) => { const b = [...q.querySelectorAll('button')].find((x) => x.textContent.startsWith('Tandai seluruh')); return b && !b.disabled; }); return k ? k.getAttribute('data-gelombang') : null; })()");
    if (gelDipakai) {
      await js(`[...document.querySelectorAll('#proses-gelombang [data-gelombang="${gelDipakai}"] button')].find((x) => x.textContent.startsWith('Tandai seluruh')).click(); true`);
      await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "konfirmasi seluruh gelombang");
      await klik("#modal-konfirm-btn-ya");
      await tidur(900);
      const pg = panggil("tandaiDibayarLaporRetur").pop();
      cek("Tandai seluruh gelombang: id laporan kosong + id gelombang dikirim", Array.isArray(pg.args[1]) && pg.args[1].length === 0 && typeof pg.args[2] === "number" && pg.args[2] > 0, JSON.stringify(pg));
    }
  }

  // ---- Unduh Excel (disusun di browser)
  await js("window.__unduhan = []; window.__namaUnduh = ''; const asli = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__unduhan.push(b); return asli(b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__namaUnduh = this.download; return; } return HTMLElement.prototype.click.call(this); }; true");
  cek("Modul Excel belum dimuat sebelum tombol unduh diklik", await js("!window.djpmProsesReturExcel"));
  const kartuUnduh = await js("(() => { const k = [...document.querySelectorAll('#proses-gelombang [data-gelombang]')].find((q) => q.textContent.includes('1 penerima') || q.textContent.includes('2 penerima')); return k ? k.getAttribute('data-gelombang') : null; })()");
  await js(`[...document.querySelectorAll('#proses-gelombang [data-gelombang="${kartuUnduh}"] button')].find((x) => x.textContent.trim() === 'Unduh Excel Bendahara').click(); true`);
  await tungguSampai("window.__unduhan.length === 1 && !!window.__namaUnduh", "unduhan bendahara", 80);
  const xb = await js("(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await window.__unduhan.at(-1).arrayBuffer()); return { nama: window.__namaUnduh, sheets: wb.worksheets.map((w) => w.name), judul: wb.worksheets[1].getCell('A1').value }; })()");
  cek("Unduh Excel Bendahara: nama berkas 'Perbaikan Rekening Retur ke (N) MARET 2027.xlsx', sheet REKAP di depan, judul DAFTAR PERBAIKAN RETUR", /^Perbaikan Rekening Retur ke \(\d+\) MARET 2027\.xlsx$/.test(xb.nama) && xb.sheets[0] === "REKAP" && /^DAFTAR PERBAIKAN RETUR KE \(\d+\) BULAN MARET 2027$/.test(xb.judul), JSON.stringify(xb));
  cek("  server dipanggil dengan id gelombang; tombol pulih sesudah unduh", panggil("ambilPerbaikanRetur").length === 1 && await js("[...document.querySelectorAll('#proses-gelombang button')].every((b) => !/Menyiapkan/.test(b.textContent))"));
  await klik("#proses-rekap");
  await tungguSampai("window.__unduhan.length === 2", "unduhan rekap", 80);
  const xr = await js("(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await window.__unduhan.at(-1).arrayBuffer()); return { nama: window.__namaUnduh, sheets: wb.worksheets.map((w) => w.name), baris: wb.getWorksheet('Laporan').rowCount }; })()");
  cek("Unduh Rekap: 'Rekap Proses Retur MARET 2027.xlsx', 3 sheet, 6 laporan", xr.nama === "Rekap Proses Retur MARET 2027.xlsx" && xr.sheets.join("|") === "Laporan|Belum Diusulkan|Per Kecamatan" && xr.baris === 9, JSON.stringify(xr));
  // pemberitahuan sesudah Proses: tombol unduh
  await klikBaris("WARGA TIGA", "Kendala"); await tungguSampai("!!document.getElementById('proses-kendala')", "dialog kendala 3");
  await js("document.querySelector('#proses-dialog button').click(); true");
  await klikBaris("WARGA DUA", "Proses");
  await tungguSampai("!!document.getElementById('proses-konf-rekeningBerubah')", "konfirmasi pasca");
  await klik("#proses-konf-rekeningBerubah");
  await tungguSampai("!!document.getElementById('proses-dialog-ya') && !document.getElementById('proses-dialog-ya').disabled", "dialog proses pasca");
  await klik("#proses-dialog-ya");
  await tungguSampai("!document.getElementById('proses-dialog')", "dialog pasca tertutup");
  await tungguSampai("!document.getElementById('proses-pasca').classList.contains('hidden')", "pemberitahuan pasca");
  cek("Sesudah Proses: pemberitahuan tetap 'diproses ke Perbaikan ke-N. Unduh Excel untuk bendahara?' dengan tombol unduh", /diproses ke Perbaikan ke-\d+\. Unduh Excel untuk bendahara\?/.test(await teks("proses-pasca")) && await tampil("proses-pasca-unduh"));
  await klik("#proses-pasca-unduh");
  await tungguSampai("window.__unduhan.length === 3", "unduhan pasca", 80);
  cek("  tombol itu mengunduh Excel gelombang yang baru dibuat", /^Perbaikan Rekening Retur ke \(\d+\) MARET 2027\.xlsx$/.test(await js("window.__namaUnduh")));
  await js("document.getElementById('proses-pasca').querySelectorAll('button')[1].click(); true");
  cek("  tombol Tutup menyembunyikan pemberitahuan", await js("document.getElementById('proses-pasca').classList.contains('hidden')"));

  // ---- Lapisan dialog, fokus, galat di dalam dialog, Escape (tombol sungguhan)
  await bersihToast();
  await klikBaris("WARGA EMPAT", "Proses ulang");
  await tungguSampai("!!document.getElementById('proses-konf-prosesUlang')", "dialog 4");
  await tidur(150);
  cek("Dialog: fokus pindah ke dalam dialog (modal-a11y), lapisan 460 di bawah toast & modal login (500)",
    await js("(() => { const d = document.getElementById('proses-dialog'); return d.contains(document.activeElement); })()")
    && await js("getComputedStyle(document.getElementById('proses-dialog')).zIndex === '460' && Number(getComputedStyle(document.getElementById('toast-container')).zIndex) > 460 && Number(getComputedStyle(document.getElementById('modal-login')).zIndex) > 460"));
  gagalProses = { sukses: false, pesan: "Data laporan berubah bersamaan. Muat ulang lalu coba lagi." };
  await klik("#proses-konf-prosesUlang");
  await tungguSampai("!!document.getElementById('proses-catatan')", "kolom catatan 4");
  await js("(() => { const c = document.getElementById('proses-catatan'); c.focus(); c.value = 'Cek ulang'; c.dispatchEvent(new Event('input')); return true; })()");
  await tidur(900);
  await tungguSampai("!document.getElementById('proses-dialog-ya').disabled", "tombol aktif 4");
  await klik("#proses-dialog-ya");
  await tungguSampai("!document.getElementById('proses-dialog-galat').classList.contains('hidden')", "galat di dialog");
  await tungguSampai("!document.getElementById('proses-dialog-ya').disabled", "tombol pulih 4");
  cek("Proses gagal: dialog tetap terbuka, galat tampil DI DALAM dialog (role=alert), toast juga muncul, tombol pulih",
    await dialogAda() && /^Gagal memproses: Data laporan berubah bersamaan/.test(await teks("proses-dialog-galat"))
    && await js("document.getElementById('proses-dialog-galat').getAttribute('role') === 'alert'") && (await toastTeks()).includes("berubah bersamaan"));
  gagalProses = null;
  await js("document.getElementById('proses-dialog').focus(); true");
  await kirim("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await kirim("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await tidur(200);
  cek("Escape (tombol sungguhan) menutup dialog", !(await dialogAda()) && await js("formSedangDiisi() === false"));
  await bersihToast();

  // ---- Reset & Muat ulang
  await js("(() => { const c = document.getElementById('proses-cari'); c.value = 'xyz'; c.dispatchEvent(new Event('input')); return true; })()");
  cek("Cari 'xyz': pesan 'Tidak ada laporan yang cocok'", (await teks("proses-tabel")).includes("Tidak ada laporan yang cocok"));
  await klik("#proses-reset"); await tidur(300);
  cek("Reset: pencarian kosong, semua laporan kembali, pemberitahuan bulan tetap MARET", await js("document.getElementById('proses-cari').value === ''") && await baris() === 6 && (await toastTeks()).includes("Bulan MARET tetap dipilih"));
  await bersihToast();
  await klik("#proses-segarkan");
  await tungguSampai("/Data diperbarui: 6 laporan bulan MARET/.test(document.getElementById('toast-container').textContent)", "toast muat ulang");
  cek("Muat ulang: pemberitahuan 'Data diperbarui: 6 laporan bulan MARET'", true);

  // ---- Ganti bulan
  await js("(() => { const s = document.getElementById('proses-bulan'); s.value = 'FEBRUARI'; s.dispatchEvent(new Event('change')); return true; })()");
  await tidur(900);
  cek("Ganti bulan: daftarProsesRetur diminta untuk FEBRUARI", panggil("daftarProsesRetur").pop().args[0] === "FEBRUARI");
  await js("(() => { const s = document.getElementById('proses-bulan'); s.value = 'MARET'; s.dispatchEvent(new Event('change')); return true; })()");
  await tungguSampai("document.querySelectorAll('#proses-tabel tbody tr').length === 6", "kembali MARET");

  // ---- Ponsel
  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await tidur(500);
  cek("Ponsel 375px: halaman tidak melebar (tabel digulir di dalam kotaknya)", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("djpm_proses_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // ---- Keluar akun saat dialog terbuka: isi dan dialog dikosongkan
  await klikBaris("WARGA EMPAT", "Proses ulang");
  await tungguSampai("!!document.getElementById('proses-dialog')", "dialog 5");
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(500);
  cek("Keluar akun: dialog tertutup, layar dikosongkan (tak ada nama/NIK tersisa), tidak lagi 'sedang diisi'", !(await dialogAda()) && await js("!document.getElementById('proses-tabel') && !/WARGA|9990/.test(document.getElementById('retur-isi-proses').textContent) && formSedangDiisi() === false"));

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
