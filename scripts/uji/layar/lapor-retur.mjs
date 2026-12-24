// Retur & Kematian > Lapor Retur (server TIRUAN; data karangan). Rencana: plans/plan-lapor-retur.md (Tahap 5).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/lapor-retur.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat). Tidak memakai data penerima sungguhan.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9356;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const berkasDir = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-lapor-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,1000", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const aksi = []; const kirimanSimpan = []; const kirimanBatal = [];
let peran = "UTAMA";
let modeKendala = false;     // laporan berstatus KENDALA (Perbaikan ke-1) milik pengguna: uji sel Status + Perbarui laporan
const kirimanPerbarui = [];  // argumen perbaruiLaporRetur
let gagalPerbarui = null;
let sesudahPerbarui = false; // laporan KENDALA sudah diperbarui: DIUSULKAN, masih tertaut Perbaikan ke-1, tidak boleh dibatalkan (server: bolehBatal false)
let sudahLapor = false;       // setelah simpan berhasil: penerima 1 berstatus sudah dilaporkan
let gagalSimpan = null;       // bila diisi: jawaban simpan dibuat gagal
let gagalkanBaca = false;     // putuskan daftarReturWilayahSaya/daftarLaporReturSaya (uji Muat ulang saat sinyal putus)
let tundaPeriksa = 0;          // ms: memperlambat jawaban periksaNikLaporRetur (uji Reset saat Cari NIK masih ditunggu)
let tundaKonteks = 0;          // ms: memperlambat jawaban getKonteksLaporRetur (uji tombol Muat ulang)
let tundaSkripLapor = 0;      // ms: memperlambat pemuatan app-lapor-retur.js (uji Keluar saat skrip masih dimuat)
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

// PNG 1x1 yang sah (kecil); PDF palsu > 2 MB untuk uji penolakan
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const fKtp = path.join(berkasDir, "ktp.png"); fs.writeFileSync(fKtp, PNG);
const fBuku = path.join(berkasDir, "buku.png"); fs.writeFileSync(fBuku, PNG);
const fPdfBesar = path.join(berkasDir, "besar.pdf"); fs.writeFileSync(fPdfBesar, Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2.5 * 1024 * 1024, 65)]));
const fTeks = path.join(berkasDir, "catatan.txt"); fs.writeFileSync(fTeks, "bukan foto");

const BARIS = () => [
  { no: 1, nik: "9990000000000001", nikValid: true, nama: "WARGA SATU", namaPenerima: "NAMA KTP SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL A", rekeningLama: "12345678901234", namaRekeningBank: "WARGA SATU", noKontak: "0800", statusPenerima: "AKTIF", aktif: true, laporan: sudahLapor ? { id: 1, status: "DIUSULKAN", pelapor: "PETUGAS UJI", tanggal: "22-12-2026 10:00" } : null },
  { no: 2, nik: "9990000000000002", nikValid: true, nama: "WARGA DUA", namaPenerima: "WARGA DUA", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL B", rekeningLama: "22345678901234", namaRekeningBank: "WARGA DUA", noKontak: "", statusPenerima: "TIDAK AKTIF", aktif: false, laporan: null },
  { no: 3, nik: "9990000000000003", nikValid: true, nama: "WARGA TIGA", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL C", rekeningLama: "32345678901234", namaRekeningBank: "WARGA TIGA", noKontak: "", statusPenerima: "AKTIF", aktif: true, laporan: { id: 9, status: "DIPROSES", pelapor: "LAIN", tanggal: "20-12-2026 08:00" } },
];
const LAPORAN_KENDALA = () => [{ id: 5, nik: "9990000000000001", nama: "WARGA SATU", namaPenerima: "NAMA KTP SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL A", rekeningLama: "12345678901234", namaRekeningBank: "WARGA SATU", jenisPerbaikan: "REKENING SALAH", rekeningBaru: "99999999999999", namaPadaRekening: "WARGA SATU", noKontak: "0800", keterangan: "", pelapor: "PETUGAS UJI", jabatanPelapor: "Staf", status: "KENDALA", perbaikanKe: 1, kendala: "REKENING DALAM STATUS DORMAN", catatanAdmin: "Mohon aktivasi dulu", statusAt: "23-12-2026 09:00", tanggal: "22-12-2026 10:00", berkasKtp: "", berkasBuku: "", milikSaya: true, bolehBatal: false, bolehPerbarui: true }];
const LAPORAN = () => (modeKendala ? LAPORAN_KENDALA() : sesudahPerbarui ? LAPORAN_KENDALA().map((l) => ({ ...l, status: "DIUSULKAN", kendala: "", catatanAdmin: "", statusAt: "", bolehBatal: false, bolehPerbarui: false })) : sudahLapor ? [{ id: 1, nik: "9990000000000001", nama: "WARGA SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL A", rekeningLama: "12345678901234", jenisPerbaikan: "REKENING SALAH", rekeningBaru: "99999999999999", namaPadaRekening: "WARGA SATU", noKontak: "0800", keterangan: "", pelapor: "PETUGAS UJI", jabatanPelapor: "Staf", status: "DIUSULKAN", tanggal: "22-12-2026 10:00", berkasKtp: "https://drive.google.com/file/d/AAA/view", berkasBuku: "https://drive.google.com/file/d/BBB/view", milikSaya: true, bolehBatal: true }] : []);

function jawab(a, args) {
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "daftarReturBulanan") return { sukses: true, daftar: [] };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (a === "getKonteksLaporRetur") return { sukses: true, tahun: 2027, bulan: [{ bulan: "FEBRUARI", cocok: 3 }, { bulan: "MARET", cocok: 3 }], jenisPerbaikan: [{ kode: "REKENING SALAH", rekeningBaru: true }, { kode: "GANTI NOMOR REKENING", rekeningBaru: true }, { kode: "DORMAN ATAU AKTIVASI REKENING", rekeningBaru: false }, { kode: "NAMA PADA REKENING SALAH", rekeningBaru: false }], profil: { nama: "PETUGAS UJI", jabatan: "Staf Kecamatan", noHp: "0800" } };
  if (a === "daftarReturWilayahSaya") return { sukses: true, tahun: 2027, bulan: args[0], baris: BARIS(), ringkasan: { jumlah: 3, sudahDilaporkan: BARIS().filter((x) => x.laporan).length } };
  if (a === "daftarLaporReturSaya") return { sukses: true, tahun: 2027, bulan: args[0], daftar: LAPORAN() };
  if (a === "periksaNikLaporRetur") {
    const nik = args[1];
    if (nik === "9990000000000001") return { sukses: true, boleh: true, bulan: args[0], isian: { nik, nama: "WARGA SATU", namaPenerima: "NAMA KTP SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL A", noKontak: "0800", rekeningLama: "12345678901234", namaRekeningBank: "WARGA SATU" } };
    if (nik === "9990000000000004") return { sukses: true, boleh: true, bulan: args[0], isian: { nik, nama: "WARGA EMPAT", namaPenerima: "WARGA EMPAT", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL D", noKontak: "", rekeningLama: "42345678901234", namaRekeningBank: "WARGA EMPAT" } };
    if (nik === "9990000000000003") return { sukses: true, boleh: false, kode: "SUDAH_DILAPORKAN", pesan: "NIK 9990000000000003 Atas Nama WARGA TIGA sudah dilaporkan pada 20-12-2026 08:00 oleh LAIN.", nama: "WARGA TIGA" };
    return { sukses: true, boleh: false, kode: "BUKAN_RETUR", pesan: "NIK " + nik + " Atas Nama ORANG LAIN tidak termasuk sebagai Data Retur", nama: "ORANG LAIN" };
  }
  if (a === "simpanLaporRetur") { kirimanSimpan.push(args); if (gagalSimpan) return gagalSimpan; sudahLapor = true; return { sukses: true, id: 1, pesan: "Laporan retur untuk WARGA SATU tersimpan." }; }
  if (a === "perbaruiLaporRetur") { kirimanPerbarui.push(args); if (gagalPerbarui) return gagalPerbarui; modeKendala = false; sesudahPerbarui = true; return { sukses: true, pesan: "Laporan diperbarui." }; }
  if (a === "batalkanLaporRetur") { kirimanBatal.push(args); sudahLapor = false; return { sukses: true, pesan: "Laporan dibatalkan." }; }
  return { sukses: true };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (/app-lapor-retur\.js/.test(url) && tundaSkripLapor) await tidur(tundaSkripLapor);
  if (!/supabase\.co|\/api\//.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let a = "?", args = [];
  try { const j = JSON.parse(p.request.postData || "{}"); a = j.action; args = (j.args || []).slice(1); /* argumen pertama = token sesi */ } catch { /* abaikan */ }
  aksi.push(a);
  if (gagalkanBaca && (a === "daftarReturWilayahSaya" || a === "daftarLaporReturSaya")) { await kirim("Fetch.failRequest", { requestId: p.requestId, errorReason: "Failed" }); return; }
  const hasil = jawab(a, args);
  if (a === "periksaNikLaporRetur" && tundaPeriksa) { const ms = tundaPeriksa; tundaPeriksa = 0; await tidur(ms); }
  if (a === "getKonteksLaporRetur" && tundaKonteks) { const ms = tundaKonteks; tundaKonteks = 0; await tidur(ms); }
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
async function pilihBerkas(idInput, file) {
  const doc = await kirim("DOM.getDocument", { depth: 0 });
  const q = await kirim("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "#" + idInput });
  await kirim("DOM.setFileInputFiles", { nodeId: q.result.nodeId, files: [file] });
  // DOM.setFileInputFiles sudah memicu peristiwa change sendiri
  await tidur(300);
}
try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("DOM.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*/api/*" }, { urlPattern: "*app-lapor-retur.js*" }] });

  // ---- Kecamatan
  await masuk("KECAMATAN");
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await tungguSampai("!!document.getElementById('lapor-tabel-retur') && document.querySelectorAll('#lapor-tabel-retur tbody tr').length > 0", "tabel retur terisi");
  cek("Kecamatan: pilihan bulan memuat bulan dari server (2 bulan), bulan terakhir terpilih", await js("document.getElementById('lapor-bulan').options.length === 2 && document.getElementById('lapor-bulan').value === 'MARET'"));
  cek("  NIK di tabel disamarkan (9990********0001)", await js("document.getElementById('lapor-tabel-retur').textContent.includes('9990********0001') && !document.getElementById('lapor-tabel-retur').textContent.includes('9990000000000001')"));
  cek("  yang sudah dilaporkan disembunyikan secara bawaan (2 dari 3 baris tersisa: WARGA SATU & WARGA DUA)", await js("document.querySelectorAll('#lapor-tabel-retur tbody tr').length") === 2);
  cek("  judul kolom nama = 'Nama pada Rekening' (pedoman nama rekening)", await js("[...document.querySelectorAll('#lapor-tabel-retur thead th')].map((x) => x.textContent.trim())[0] === 'Nama pada Rekening'"));
  await js("(() => { const i = document.getElementById('lapor-cari'); i.value = 'KTP SATU'; i.dispatchEvent(new Event('input')); return true; })()");
  cek("  pencarian juga menemukan lewat NAMA KTP (bukan hanya nama rekening): 'KTP SATU' -> 1 baris WARGA SATU", await js("(() => { const tr = document.querySelectorAll('#lapor-tabel-retur tbody tr'); return tr.length === 1 && tr[0].textContent.includes('WARGA SATU'); })()"));
  await js("(() => { const i = document.getElementById('lapor-cari'); i.value = ''; i.dispatchEvent(new Event('input')); return true; })()");
  cek("  WARGA DUA (tidak aktif) tidak punya tombol Laporkan", await js("(() => { const tr = [...document.querySelectorAll('#lapor-tabel-retur tbody tr')].find((r) => r.textContent.includes('WARGA DUA')); return !!tr && !tr.querySelector('button') && tr.textContent.includes('Tidak aktif'); })()"));
  await js("document.getElementById('lapor-tampil-sudah').click(); true");
  cek("  centang 'Tampilkan yang sudah dilaporkan': 3 baris, WARGA TIGA berlencana status, tanpa tombol", await js("(() => { const tr = [...document.querySelectorAll('#lapor-tabel-retur tbody tr')]; const t = tr.find((r) => r.textContent.includes('WARGA TIGA')); return tr.length === 3 && !!t && !t.querySelector('button') && t.textContent.includes('DIPROSES'); })()"));
  await js("document.getElementById('lapor-tampil-sudah').click(); true");
  cek("  Kecamatan tidak melihat tautan Drive; tabel laporan menampilkan pesan kosong", await js("!document.querySelector('#lapor-tabel-laporan a') && document.getElementById('lapor-tabel-laporan').textContent.includes('Belum ada laporan')"));

  // Tombol "Muat ulang": harus terlihat bekerja walau datanya sama
  const konteksSebelum = aksi.filter((a) => a === "getKonteksLaporRetur").length;
  await js("document.getElementById('toast-container').textContent = ''; true");
  tundaKonteks = 1500;
  await js("document.getElementById('lapor-segarkan').click(); true");
  await tidur(400);
  cek("Muat ulang (sedang memuat): tombol berputar 'Memuat...' dan terkunci, tabel laporan menampilkan 'Memuat...'", await js("(() => { const b = document.getElementById('lapor-segarkan'); return b.disabled && /Memuat/.test(b.textContent) && !!b.querySelector('.spinner-tombol') && /Memuat/.test(document.getElementById('lapor-tabel-laporan').textContent); })()"));
  await tungguSampai("/Data diperbarui/.test(document.getElementById('toast-container').textContent)", "pemberitahuan data diperbarui");
  cek("Muat ulang (selesai): tombol kembali 'Muat ulang', pemberitahuan 'Data diperbarui: 3 data retur, 0 laporan bulan MARET', permintaan ke server terkirim", await js("(() => { const b = document.getElementById('lapor-segarkan'); return !b.disabled && b.textContent.trim() === 'Muat ulang'; })()") && /Data diperbarui: 3 data retur, 0 laporan bulan MARET/.test(await teks("toast-container")) && aksi.filter((a) => a === "getKonteksLaporRetur").length === konteksSebelum + 1, await teks("toast-container"));
  // Muat ulang saat sinyal putus (konteks berhasil, dua tabel gagal): cukup SATU pemberitahuan merah, tanpa "Data diperbarui"
  await js("document.getElementById('toast-container').textContent = ''; true");
  gagalkanBaca = true;
  await js("document.getElementById('lapor-segarkan').click(); true");
  await tungguSampai("/Gagal memuat laporan/.test(document.getElementById('lapor-tabel-laporan').textContent) && /Gagal memuat data retur/.test(document.getElementById('lapor-ringkas-retur').textContent)", "kedua tabel gagal", 80);
  await tidur(600);
  gagalkanBaca = false;
  const merah = await js("document.querySelectorAll('#toast-container [data-jenis=gagal]').length");
  cek("Muat ulang saat sinyal putus: tepat 1 pemberitahuan merah (tidak bertumpuk), tanpa 'Data diperbarui', tombol pulih", merah === 1 && !/Data diperbarui/.test(await teks("toast-container")) && await js("!document.getElementById('lapor-segarkan').disabled"), "merah=" + merah + " :: " + await teks("toast-container"));
  await js("document.getElementById('toast-container').textContent = ''; true");
  await js("document.getElementById('lapor-segarkan').click(); true");
  await tungguSampai("/Data diperbarui/.test(document.getElementById('toast-container').textContent)", "pulih setelah sinyal kembali");
  cek("  daftar retur dan laporan terisi kembali", await js("document.querySelectorAll('#lapor-tabel-retur tbody tr').length") === 2 && /Belum ada laporan/.test(await teks("lapor-tabel-laporan")));

  // Cari NIK
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '123'; document.getElementById('lapor-periksa').click(); return true; })()");
  cek("Cari NIK 3 digit: ditolak di layar (16 digit), tanpa permintaan ke server", (await teks("lapor-hasil-periksa")).includes("16 digit") && !aksi.includes("periksaNikLaporRetur"));
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000099'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("document.getElementById('lapor-hasil-periksa').textContent.includes('tidak termasuk')", "pesan bukan retur");
  cek("Cari NIK yang bukan Data Retur: pesan 'NIK ... Atas Nama ... tidak termasuk sebagai Data Retur', formulir tidak terbuka", (await teks("lapor-hasil-periksa")).includes("Atas Nama ORANG LAIN tidak termasuk sebagai Data Retur") && !(await tampil("lapor-form")));
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000003'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("document.getElementById('lapor-hasil-periksa').textContent.includes('sudah dilaporkan')", "pesan sudah dilaporkan");
  cek("Cari NIK yang sudah dilaporkan: pesan dari server, formulir tidak terbuka", !(await tampil("lapor-form")));

  // Buka formulir lewat Cari NIK
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000001'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("!!document.getElementById('lapor-form')", "formulir terbuka");
  cek("NIK sah: formulir terbuka dengan data penerima, pelapor terisi dari profil, Nama pada Rekening terisi", await tampil("lapor-form") && await js("document.getElementById('lapor-form').textContent.includes('WARGA SATU') && document.getElementById('lapor-pelapor').value === 'PETUGAS UJI' && document.getElementById('lapor-jabatan').value === 'Staf Kecamatan' && document.getElementById('lapor-nama-rekening').value === 'WARGA SATU'"));
  cek("  kotak Data Penerima: label 'Nama pada Rekening' = WARGA SATU; 'Nama Penerima (KTP)' = NAMA KTP SATU tampil sebagai keterangan karena BERBEDA", await js("(() => { const k = document.getElementById('lapor-kotak-penerima').textContent; const ktp = document.getElementById('lapor-nama-ktp'); return /Nama pada Rekening/i.test(k) && !!ktp && ktp.textContent.includes('NAMA KTP SATU') && /Nama Penerima \\(KTP\\)/i.test(ktp.textContent); })()"));
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000004'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("document.getElementById('lapor-form') && document.getElementById('lapor-form').textContent.includes('WARGA EMPAT')", "formulir WARGA EMPAT");
  cek("  nama rekening SAMA dengan nama penerima: keterangan 'Nama Penerima (KTP)' TIDAK ditampilkan", await js("!document.getElementById('lapor-nama-ktp') && !/Nama Penerima/.test(document.getElementById('lapor-kotak-penerima').textContent)"));
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000001'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("document.getElementById('lapor-form') && document.getElementById('lapor-form').textContent.includes('NAMA KTP SATU')", "formulir WARGA SATU kembali");
  cek("  Rekening Baru tersembunyi sebelum jenis dipilih; pilihan bulan dikunci", !(await tampil("lapor-rekening-baru")) && await js("document.getElementById('lapor-bulan').disabled === true"));
  cek("Bingkai berwarna: Data Penerima (biru), Isian Perbaikan (kuning), Berkas Pendukung (hijau), masing-masing berjudul", await js("(() => { const t = (id, k, j) => { const e = document.getElementById(id); return !!e && e.classList.contains(k) && e.textContent.includes(j); }; return t('lapor-kotak-penerima', 'border-sky-300', 'Data Penerima') && t('lapor-kotak-isian', 'border-amber-300', 'Isian Perbaikan') && t('lapor-kotak-berkas', 'border-emerald-300', 'Berkas Pendukung'); })()"));
  cek("Unggah jelas: tiap berkas = kotak bergaris putus biru dengan tombol besar 'Pilih / Ambil Foto ...' (input berkas ada di dalam tombol)", await js("(() => ['ktp', 'buku_rekening'].every((k) => { const kt = document.getElementById('lapor-kotak-' + k); const l = kt && kt.querySelector('label'); const i = document.getElementById('lapor-file-' + k); return !!l && l.contains(i) && /Pilih \\/ Ambil Foto/.test(l.textContent) && kt.classList.contains('border-dashed') && kt.classList.contains('border-sky-400') && l.getBoundingClientRect().height >= 36 && l.classList.contains('bg-sky-600'); }))()"));
  await foto("djpm_lapor_form.png");

  // Validasi
  await js("document.getElementById('lapor-kirim').click(); true");
  cek("Kirim tanpa jenis: pesan 'Pilih jenis perbaikan', tidak ada kiriman", (await teks("lapor-form-galat")).includes("Pilih jenis perbaikan") && kirimanSimpan.length === 0);
  await js("(() => { const s = document.getElementById('lapor-jenis'); s.value = 'REKENING SALAH'; s.dispatchEvent(new Event('change')); return true; })()");
  cek("  memilih REKENING SALAH: kolom Rekening Baru tampil", await tampil("lapor-rekening-baru"));
  await js("document.getElementById('lapor-kirim').click(); true");
  cek("  tanpa rekening baru: pesan 14 digit", (await teks("lapor-form-galat")).includes("14 digit"));
  await js("(() => { const r = document.getElementById('lapor-rekening-baru'); r.value = '12ab345'; r.dispatchEvent(new Event('input')); return r.value === '12345'; })()");
  await js("(() => { const r = document.getElementById('lapor-rekening-baru'); r.value = '12345678901234'; r.dispatchEvent(new Event('input')); document.getElementById('lapor-kirim').click(); return true; })()");
  cek("  rekening baru sama dengan rekening lama: ditolak", (await teks("lapor-form-galat")).includes("sama dengan rekening lama"));
  await js("(() => { const r = document.getElementById('lapor-rekening-baru'); r.value = '99999999999999'; r.dispatchEvent(new Event('input')); document.getElementById('lapor-kirim').click(); return true; })()");
  cek("  tanpa foto: pesan 'Foto KTP Penerima wajib diunggah'", (await teks("lapor-form-galat")).includes("Foto KTP Penerima wajib diunggah"));

  // Berkas
  await pilihBerkas("lapor-file-ktp", fTeks);
  cek("Berkas .txt ditolak dengan alasan format", (await teks("lapor-status-ktp")).includes("Format tidak didukung"));
  await pilihBerkas("lapor-file-ktp", fPdfBesar);
  await tungguSampai("document.getElementById('lapor-status-ktp').textContent.includes('melebihi 2 MB')", "PDF besar ditolak");
  cek("PDF 2,5 MB ditolak (melebihi 2 MB)", (await teks("lapor-status-ktp")).includes("melebihi 2 MB"));
  cek("  kotak berwarna merah (garis putus), tombol kembali 'Pilih / Ambil', tanpa pratinjau", await js("(() => { const kt = document.getElementById('lapor-kotak-ktp'); return kt.classList.contains('border-rose-400') && /^Pilih \\/ Ambil/.test(kt.querySelector('label').textContent.trim()) && !kt.querySelector('img'); })()"));
  await pilihBerkas("lapor-file-ktp", fKtp);
  await tungguSampai("document.getElementById('lapor-status-ktp').textContent.includes('siap dikirim')", "KTP siap");
  await pilihBerkas("lapor-file-buku_rekening", fBuku);
  await tungguSampai("document.getElementById('lapor-status-buku_rekening').textContent.includes('siap dikirim')", "buku siap");
  cek("Foto KTP dan Buku Rekening diterima ('siap dikirim')", true);
  cek("  setelah dipilih: kotak jadi garis hijau, tombol berubah 'Ganti ...', pratinjau gambar tampil", await js("(() => ['ktp', 'buku_rekening'].every((k) => { const kt = document.getElementById('lapor-kotak-' + k); const l = kt.querySelector('label'); return kt.classList.contains('border-emerald-500') && kt.classList.contains('border-solid') && /^Ganti /.test(l.textContent.trim()) && !!kt.querySelector('img') && kt.querySelector('img').naturalWidth > 0; }))()"));
  cek("Formulir terbuka dihitung 'sedang diisi' (pembaruan aplikasi tidak memuat ulang halaman diam-diam)", await js("typeof formSedangDiisi === 'function' && formSedangDiisi() === true"));

  // Foto besar TANPA tipe berkas (sebagian galeri Android): tetap dikecilkan, bukan ditolak
  const infoBesar = await js(`(async () => {
    const c = document.createElement('canvas'); c.width = 2600; c.height = 2600;
    const x = c.getContext('2d'); const d = x.createImageData(2600, 2600);
    for (let i = 0; i < d.data.length; i++) d.data[i] = (Math.random() * 256) | 0;
    x.putImageData(d, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 1));
    const file = new File([blob], 'galeri.jpg', { type: '' });
    const dt = new DataTransfer(); dt.items.add(file);
    const inp = document.getElementById('lapor-file-ktp'); inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return { ukuran: file.size, tipe: file.type };
  })()`);
  await tungguSampai("/siap dikirim|melebihi|tidak bisa/.test(document.getElementById('lapor-status-ktp').textContent)", "foto besar tanpa tipe diproses", 120);
  cek("Foto " + (infoBesar.ukuran / 1048576).toFixed(1) + " MB tanpa tipe berkas: dikecilkan di bawah 2 MB dan siap dikirim", infoBesar.ukuran > 2 * 1048576 && infoBesar.tipe === "" && (await teks("lapor-status-ktp")).includes("siap dikirim"), await teks("lapor-status-ktp"));

  // Kirim -> batal di dialog
  await js("document.getElementById('lapor-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog");
  cek("Klik Kirim Laporan: dialog konfirmasi tampil (tombol 'Kirim', menyebut jenis perbaikan), belum ada kiriman", (await teks("modal-konfirm-teks-ya")) === "Kirim" && (await teks("modal-konfirm-pesan")).includes("REKENING SALAH") && kirimanSimpan.length === 0);
  await js("document.getElementById('modal-konfirm-btn-batal').click(); true");
  await tidur(400);
  cek("  menekan Batal: tidak ada kiriman, formulir tetap terbuka", kirimanSimpan.length === 0 && await tampil("lapor-form"));

  // Kirim sungguhan, gagal dulu
  gagalSimpan = { sukses: false, pesan: "Foto Buku Rekening bukan gambar yang sah." };
  await js("document.getElementById('lapor-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog 2");
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("document.getElementById('lapor-form-galat').textContent.includes('bukan gambar')", "pesan gagal tampil");
  cek("Server menolak: pesan server tampil di formulir, formulir tetap terbuka dan bisa dikirim ulang", await tampil("lapor-form") && await js("document.getElementById('lapor-kirim').disabled === false && document.getElementById('lapor-pelapor').disabled === false"));
  cek("  isi kiriman: 1 percobaan, NIK string, rekening baru 14 digit, 2 berkas base64 (KTP = foto besar yang sudah dikecilkan ke JPEG < 2 MB, buku = PNG)", await js("true") && kirimanSimpan.length === 1 && typeof kirimanSimpan[0][0].nik === "string" && kirimanSimpan[0][0].nik === "9990000000000001" && kirimanSimpan[0][0].rekeningBaru === "99999999999999" && kirimanSimpan[0][0].jenisPerbaikan === "REKENING SALAH" && kirimanSimpan[0][1].KTP.mimeType === "image/jpeg" && kirimanSimpan[0][1].BUKU_REKENING.mimeType === "image/png" && kirimanSimpan[0][1].KTP.dataBase64.length < 2.8 * 1048576 && kirimanSimpan[0][1].BUKU_REKENING.dataBase64.length > 20, JSON.stringify(kirimanSimpan[0] || {}).slice(0, 300));

  // Kirim berhasil
  gagalSimpan = null;
  await js("document.getElementById('lapor-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog 3");
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("!document.getElementById('lapor-form')", "formulir tertutup setelah berhasil");
  await tungguSampai("document.querySelectorAll('#lapor-tabel-laporan tbody tr').length === 1", "laporan muncul");
  cek("Berhasil: formulir tertutup, laporan muncul di 'Laporan yang sudah dikirim' (DIUSULKAN) dengan tombol Batalkan", await js("(() => { const t = document.getElementById('lapor-tabel-laporan'); return t.textContent.includes('WARGA SATU') && t.textContent.includes('DIUSULKAN') && [...t.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Batalkan'); })()"));
  cek("  WARGA SATU hilang dari daftar yang belum dilaporkan; pilihan bulan aktif lagi", await js("!document.getElementById('lapor-tabel-retur').textContent.includes('WARGA SATU') && document.getElementById('lapor-bulan').disabled === false"));
  cek("  berkas KTP/Buku TIDAK tampil sebagai tautan untuk Kecamatan", await js("!document.querySelector('#lapor-tabel-laporan a')"));
  await foto("djpm_lapor_daftar.png");

  // Batalkan
  await js(`[...document.querySelectorAll('#lapor-tabel-laporan button')].find((b) => b.textContent.trim() === 'Batalkan').click(); true`);
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog batal");
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("document.querySelectorAll('#lapor-tabel-laporan tbody tr').length === 0", "laporan hilang setelah batal");
  cek("Formulir tertutup: tidak lagi dihitung 'sedang diisi'", await js("formSedangDiisi() === false"));
  cek("Batalkan: server menerima id laporan, daftar laporan kosong lagi dan WARGA SATU kembali bisa dilaporkan", kirimanBatal.length === 1 && kirimanBatal[0][0] === 1 && await js("document.getElementById('lapor-tabel-retur').textContent.includes('WARGA SATU')"));

  // Tombol Reset
  const kosongSemua = "document.getElementById('lapor-nik').value === '' && document.getElementById('lapor-cari').value === '' && document.getElementById('lapor-tampil-sudah').checked === false && document.getElementById('lapor-hasil-periksa').classList.contains('hidden')";
  cek("Tombol Reset ada di samping 'Muat ulang'", await tampil("lapor-reset") && (await teks("lapor-reset")).trim() === "Reset");
  await js("(() => { document.getElementById('lapor-nik').value = '123'; document.getElementById('lapor-periksa').click(); const c = document.getElementById('lapor-cari'); c.value = 'WARGA'; c.dispatchEvent(new Event('input')); const t = document.getElementById('lapor-tampil-sudah'); t.checked = true; t.dispatchEvent(new Event('change')); return true; })()");
  cek("  (prasyarat) kolom terisi: NIK, pencarian, centang, pesan 'NIK harus 16 digit'", !(await js(kosongSemua)));
  const dialogSebelum = await js("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0");
  await js("document.getElementById('toast-container').textContent = ''; true");
  await js("document.getElementById('lapor-reset').click(); true");
  await tidur(300);
  cek("  Reset memberi pemberitahuan 'Halaman Lapor Retur dikosongkan. Bulan MARET tetap dipilih.'", (await teks("toast-container")).includes("Halaman Lapor Retur dikosongkan. Bulan MARET tetap dipilih."), await teks("toast-container"));
  cek("Reset tanpa formulir terbuka: langsung bersih (tanpa dialog), semua kolom kosong, daftar retur kembali penuh", !dialogSebelum && !(await js("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0")) && await js(kosongSemua) && await js("document.querySelectorAll('#lapor-tabel-retur tbody tr').length") === 2);
  cek("  pilihan bulan tidak berubah", await js("document.getElementById('lapor-bulan').value") === "MARET");

  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000001'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("!!document.getElementById('lapor-form')", "formulir untuk uji Reset");
  await pilihBerkas("lapor-file-ktp", fKtp);
  await tungguSampai("document.getElementById('lapor-status-ktp').textContent.includes('siap dikirim')", "KTP siap (uji Reset)");
  const kirimanSebelumReset = kirimanSimpan.length;
  await js("document.getElementById('lapor-reset').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog Reset");
  cek("Reset dengan formulir terbuka: dialog konfirmasi tampil (tombol 'Reset')", (await teks("modal-konfirm-teks-ya")) === "Reset" && await tampil("lapor-form"));
  await js("document.getElementById('modal-konfirm-btn-batal').click(); true");
  await tidur(400);
  cek("  menekan Batal: formulir dan foto tetap ada, NIK tetap terisi", await tampil("lapor-form") && (await teks("lapor-status-ktp")).includes("siap dikirim") && await js("document.getElementById('lapor-nik').value") === "9990000000000001");
  await js("document.getElementById('lapor-reset').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog Reset 2");
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("!document.getElementById('lapor-form')", "formulir tertutup oleh Reset");
  cek("  menekan Reset: formulir tertutup, kolom kosong, pilihan bulan aktif lagi, tidak dihitung 'sedang diisi', tidak ada yang terkirim", await js(kosongSemua) && await js("document.getElementById('lapor-bulan').disabled === false && formSedangDiisi() === false") && kirimanSimpan.length === kirimanSebelumReset);

  tundaPeriksa = 1200;
  await js("(() => { document.getElementById('lapor-nik').value = '9990000000000001'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tidur(300);
  await js("document.getElementById('lapor-reset').click(); true");
  await tidur(1800);
  cek("Reset saat Cari NIK masih ditunggu: jawaban terlambat TIDAK membuka formulir, tombol Periksa pulih, kolom tetap kosong", !(await js("!!document.getElementById('lapor-form')")) && await js("document.getElementById('lapor-periksa').disabled === false") && await js(kosongSemua), await js("document.getElementById('lapor-periksa').textContent"));

  // Ponsel
  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await js("(() => { const i = document.getElementById('lapor-nik'); i.value = '9990000000000001'; document.getElementById('lapor-periksa').click(); return true; })()");
  await tungguSampai("!!document.getElementById('lapor-form')", "formulir (ponsel)");
  await tidur(500);
  cek("Ponsel 375px: halaman tidak melebar (tabel boleh digulir sendiri)", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("djpm_lapor_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // Keluar akun (tanpa muat ulang halaman, seperti tombol Keluar): isi Lapor Retur dikosongkan dari DOM
  await js("document.getElementById('lapor-nik').value = '9990000000000001'; true");
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(400);
  cek("Keluar akun: panel tertutup, isi Lapor Retur dikosongkan (tak ada nama/NIK tersisa di DOM), formulir tak lagi 'sedang diisi'", !(await tampil("panel-retur-kematian")) && await js("!document.getElementById('lapor-form') && !document.getElementById('lapor-nik') && !/WARGA|9990/.test(document.getElementById('retur-isi-lapor').textContent) && formSedangDiisi() === false"));

  // ---- Admin Utama melihat tautan Drive
  sudahLapor = true;
  await masuk("UTAMA");
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await js("document.getElementById('retur-tab-lapor').click(); true");
  await tungguSampai("document.querySelectorAll('#lapor-tabel-laporan tbody tr').length === 1", "laporan (UTAMA)");
  cek("Admin Utama: tautan Drive KTP dan Buku Rekening tampil (rel noopener, tab baru)", await js("(() => { const a = [...document.querySelectorAll('#lapor-tabel-laporan a')]; return a.length === 2 && a.every((x) => x.target === '_blank' && /noopener/.test(x.rel) && x.href.startsWith('https://drive.google.com/')); })()"));

  // ---- Laporan KENDALA: sel Status + Perbarui laporan (plan-proses-retur 7.4, K10)
  modeKendala = true; sudahLapor = false;
  await masuk("KECAMATAN");
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await js("document.getElementById('retur-tab-lapor').click(); true");
  await tungguSampai("document.querySelectorAll('#lapor-tabel-laporan tbody tr').length === 1", "laporan KENDALA");
  cek("KENDALA: lencana status + 'Kendala: REKENING DALAM STATUS DORMAN' + catatan admin + tanggal status tampil", await js("(() => { const t = document.getElementById('lapor-tabel-laporan').textContent; return t.includes('KENDALA') && t.includes('Kendala: REKENING DALAM STATUS DORMAN') && t.includes('Catatan: Mohon aktivasi dulu') && t.includes('23-12-2026 09:00'); })()"));
  cek("  tombol 'Perbarui laporan' ada, tombol Batalkan tidak ada", await js("(() => { const b = [...document.querySelectorAll('#lapor-tabel-laporan button')].map((x) => x.textContent.trim()); return b.includes('Perbarui laporan') && !b.includes('Batalkan'); })()"));
  await foto("djpm_lapor_kendala.png");
  await js("[...document.querySelectorAll('#lapor-tabel-laporan button')].find((x) => x.textContent.trim() === 'Perbarui laporan').click(); true");
  await tungguSampai("!!document.getElementById('lapor-form')", "form perbarui");
  cek("Perbarui: kotak Data Penerima menampilkan Nama pada Rekening (potret laporan) dan keterangan Nama Penerima (KTP) bila berbeda", await js("(() => { const k = document.getElementById('lapor-kotak-penerima').textContent; const ktp = document.getElementById('lapor-nama-ktp'); return k.includes('WARGA SATU') && !!ktp && ktp.textContent.includes('NAMA KTP SATU'); })()"));
  cek("Perbarui: formulir terbuka terisi (jenis, rekening baru, nama rekening), judul 'Perbarui Laporan Retur', tombol 'Kirim Perbaikan', kotak kendala tampil", await js("(() => { const f = document.getElementById('lapor-form'); return f.textContent.includes('Perbarui Laporan Retur') && document.getElementById('lapor-jenis').value === 'REKENING SALAH' && document.getElementById('lapor-rekening-baru').value === '99999999999999' && document.getElementById('lapor-nama-rekening').value === 'WARGA SATU' && /Kirim Perbaikan/.test(document.getElementById('lapor-kirim').textContent) && !!document.getElementById('lapor-form-kendala') && document.getElementById('lapor-form-kendala').textContent.includes('REKENING DALAM STATUS DORMAN'); })()"));
  // satu berkas saja ditolak
  await pilihBerkas("lapor-file-ktp", fKtp);
  await tungguSampai("document.getElementById('lapor-status-ktp').textContent.includes('siap dikirim')", "ktp siap");
  await js("document.getElementById('lapor-kirim').click(); true");
  cek("  hanya satu berkas dipilih: ditolak dengan pesan 'KTP DAN Foto Buku Rekening', tanpa kiriman", (await teks("lapor-form-galat")).includes("Foto KTP DAN Foto Buku Rekening") && kirimanPerbarui.length === 0);
  // keduanya -> kirim dengan berkas
  await pilihBerkas("lapor-file-buku_rekening", fBuku);
  await tungguSampai("document.getElementById('lapor-status-buku_rekening').textContent.includes('siap dikirim')", "buku siap");
  await js("document.getElementById('lapor-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog perbarui");
  cek("  dialog: judul perbaikan, menyebut 'kembali berstatus DIUSULKAN' dan 'Berkas lama dibuang dari Drive'", (await teks("modal-konfirm-pesan")).includes("kembali berstatus DIUSULKAN") && (await teks("modal-konfirm-pesan")).includes("Berkas lama dibuang"));
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("!document.getElementById('lapor-form')", "form tertutup");
  cek("  kirim dengan 2 berkas: perbaruiLaporRetur menerima id 5, isian, dan 2 berkas base64", kirimanPerbarui.length === 1 && kirimanPerbarui[0][0] === 5 && kirimanPerbarui[0][1].nik === "9990000000000001" && !!kirimanPerbarui[0][2] && !!kirimanPerbarui[0][2].KTP && !!kirimanPerbarui[0][2].BUKU_REKENING, JSON.stringify(kirimanPerbarui[0] || {}).slice(0, 200));
  // ulang tanpa berkas -> berkas null
  modeKendala = true; gagalPerbarui = { sukses: false, pesan: "Laporan sudah tidak berstatus KENDALA." };
  await js("document.getElementById('lapor-segarkan').click(); true");
  await tungguSampai("[...document.querySelectorAll('#lapor-tabel-laporan button')].some((x) => x.textContent.trim() === 'Perbarui laporan')", "tombol perbarui lagi");
  await js("[...document.querySelectorAll('#lapor-tabel-laporan button')].find((x) => x.textContent.trim() === 'Perbarui laporan').click(); true");
  await tungguSampai("!!document.getElementById('lapor-form')", "form perbarui 2");
  await js("document.getElementById('lapor-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog perbarui 2");
  cek("Perbarui tanpa berkas: dialog menyebut 'Berkas lama tetap dipakai'", (await teks("modal-konfirm-pesan")).includes("Berkas lama tetap dipakai"));
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("document.getElementById('lapor-form-galat').textContent.includes('sudah tidak berstatus KENDALA')", "pesan gagal perbarui");
  cek("  server menolak: pesan tampil, formulir tetap terbuka; berkas dikirim null", kirimanPerbarui.length === 2 && kirimanPerbarui[1][2] === null && await tampil("lapor-form"));
  gagalPerbarui = null;
  await js("document.getElementById('lapor-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog perbarui 3");
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("!document.getElementById('lapor-form')", "form tertutup 2");
  cek("  kirim ulang berhasil: formulir tertutup, laporan kembali tampil (bukan KENDALA lagi)", kirimanPerbarui.length === 3 && !(await js("document.getElementById('lapor-tabel-laporan').textContent.includes('Kendala:')")));
  await tungguSampai("document.getElementById('lapor-tabel-laporan').textContent.includes('menunggu proses ulang')", "keterangan menunggu proses ulang");
  cek("  sesudah diperbarui: keterangan 'Diperbarui setelah kendala Perbaikan ke-1; menunggu proses ulang.' dan TIDAK ada tombol Batalkan", (await js("document.getElementById('lapor-tabel-laporan').textContent")).includes("Diperbarui setelah kendala Perbaikan ke-1; menunggu proses ulang.") && !(await js("[...document.querySelectorAll('#lapor-tabel-laporan button')].some((x) => x.textContent.trim() === 'Batalkan')")));
  modeKendala = false; sudahLapor = false; sesudahPerbarui = false;

  // ---- Keluar saat skrip Lapor Retur masih dimuat: layar tidak dibangun untuk pengguna yang sudah keluar, tanpa permintaan ke server
  await kirim("Network.enable"); await kirim("Network.setCacheDisabled", { cacheDisabled: true }); await kirim("Network.setBypassServiceWorker", { bypass: true });   // skrip harus benar-benar diambil ulang lewat jaringan (tertunda), bukan dari cache/service worker
  await masuk("KECAMATAN");
  tundaSkripLapor = 1500;
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await tidur(200);
  const sebelumKeluar = await js("!!window.djpmLaporRetur");
  aksi.length = 0;
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(2500);
  tundaSkripLapor = 0;
  const skripTertunda = await js("!!window.djpmLaporRetur");
  cek("  (prasyarat uji) skrip benar-benar tiba SESUDAH Keluar", skripTertunda && !sebelumKeluar, "sebelum=" + sebelumKeluar);
  cek("Keluar saat skrip Lapor Retur masih dimuat: layar tidak dibangun, tidak ada permintaan Lapor Retur", await js("!!window.djpmLaporRetur && !document.getElementById('lapor-bulan') && document.getElementById('panel-retur-kematian').classList.contains('hidden')") && !aksi.some((a) => /LaporRetur|ReturWilayah/.test(a)), JSON.stringify(aksi));

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
