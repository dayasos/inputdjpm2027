// Retur & Kematian > Lapor Kematian & Tidak Aktif (server TIRUAN; data karangan). Rencana: plans/plan-lapor-kematian.md (Tahap 4).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/lapor-kematian.mjs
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
const berkasDir = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-kematian-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,1000", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const aksi = []; const kirimanSimpan = []; const kirimanAktif = []; const kataDicari = [];
let peran = "UTAMA";
let sudahLapor = false;       // setelah simpan berhasil: WARGA SATU berstatus MENINGGAL DUNIA (laporan id 1)
let gagalSimpan = null;       // bila diisi: jawaban simpan dibuat gagal
let gagalAktif = null;
let tundaSkripKematian = 0;
let tundaSimpan = 0;          // ms: memperlambat jawaban simpan (uji Keluar/ganti akun selagi menunggu)
let paksaTerpotong = false;   // daftar dijawab dengan terpotong=true   // ms: memperlambat pemuatan app-lapor-kematian.js (uji Keluar saat skrip masih dimuat)
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const fPng = path.join(berkasDir, "dokumen.png"); fs.writeFileSync(fPng, PNG);
const fPdf = path.join(berkasDir, "surat.pdf"); fs.writeFileSync(fPdf, Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2000, 65)]));
const fPdfBesar = path.join(berkasDir, "besar.pdf"); fs.writeFileSync(fPdfBesar, Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2.5 * 1024 * 1024, 65)]));
const fTeks = path.join(berkasDir, "catatan.txt"); fs.writeFileSync(fTeks, "bukan foto");
const fPdfPalsu = path.join(berkasDir, "palsu.pdf"); fs.writeFileSync(fPdfPalsu, "ini teks biasa yang diberi nama .pdf");

const STATUS_SEMUA = [
  { kode: "MENINGGAL DUNIA", khususUtama: false, wajibKeterangan: false },
  { kode: "PINDAH DOMISILI", khususUtama: false, wajibKeterangan: false },
  { kode: "LAINNYA", khususUtama: false, wajibKeterangan: true },
  { kode: "HASIL MONEV TAHUN 2027", khususUtama: true, wajibKeterangan: false },
];
const lapLama = () => ({ id: 5, nik: "9990000000000002", nama: "WARGA DUA", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL B", jenis: "NONAKTIF", status: "MENINGGAL DUNIA", statusSebelum: "AKTIF", statusKini: "MENINGGAL DUNIA", tanggal: "01-03-2027", keterangan: "Surat kematian diterima", pelapor: "LAIN", jabatan: "STAF", dicatat: "02-03-2027 08:00", dokumen: peran === "UTAMA" ? "https://drive.google.com/file/d/LAMA/view" : "", bolehAktifkan: false });
const lapBaru = () => ({ id: 6, nik: "9990000000000001", nama: "WARGA SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL A", jenis: "NONAKTIF", status: "MENINGGAL DUNIA", statusSebelum: "AKTIF", statusKini: "MENINGGAL DUNIA", tanggal: "10-03-2027", keterangan: "", pelapor: "PETUGAS UJI", jabatan: "Staf Kecamatan", dicatat: "15-03-2027 09:00", dokumen: peran === "UTAMA" ? "https://drive.google.com/file/d/BARU/view" : "", bolehAktifkan: peran === "UTAMA" });
const DAFTAR = (kata) => [...(sudahLapor ? [lapBaru()] : []), lapLama()].filter((x) => !kata || (x.nama + " " + x.nik).toUpperCase().includes(String(kata).toUpperCase()));

function jawab(a, args) {
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "daftarReturBulanan") return { sukses: true, daftar: [] };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (a === "getKonteksLaporRetur") return { sukses: true, tahun: 2027, bulan: [], jenisPerbaikan: [], profil: { nama: "PETUGAS UJI", jabatan: "Staf Kecamatan", noHp: "0800" } };
  if (a === "getKonteksLaporKematian") return { sukses: true, tahun: 2027, utama: peran === "UTAMA", hariIni: "2027-03-15", status: STATUS_SEMUA.filter((s) => peran === "UTAMA" || !s.khususUtama), profil: { nama: "PETUGAS UJI", jabatan: "Staf Kecamatan" } };
  if (a === "daftarLaporKematian") { kataDicari.push(args[0]); return { sukses: true, tahun: 2027, daftar: DAFTAR(args[0]), terpotong: paksaTerpotong }; }
  if (a === "periksaNikLaporKematian") {
    const nik = args[0];
    if (nik === "9990000000000001" && !sudahLapor) return { sukses: true, boleh: true, penerima: { nik, nama: "WARGA SATU", layanan: "IMAM MASJID", kecamatan: "MEDAN AREA", kelurahan: "KEL A", tempatTugas: "MASJID UJI", status: "AKTIF" } };
    if (nik === "9990000000000001" || nik === "9990000000000002") return { sukses: true, boleh: false, kode: "TIDAK_AKTIF", pesan: "NIK " + nik + " Atas Nama WARGA " + (nik.endsWith("1") ? "SATU" : "DUA") + " sudah berstatus MENINGGAL DUNIA sejak 01-03-2027 (dilaporkan oleh LAIN). Hubungi Admin Utama bila keliru.", nama: "WARGA" };
    return { sukses: true, boleh: false, kode: "DI_LUAR_AKSES", pesan: "NIK " + nik + " tidak terdaftar sebagai penerima tahun 2027 atau berada di luar akses Anda." };
  }
  if (a === "simpanLaporKematian") {
    kirimanSimpan.push(args);
    if (gagalSimpan) return gagalSimpan;
    sudahLapor = true;
    return { sukses: true, id: 6, pesan: "Status WARGA SATU diubah menjadi MENINGGAL DUNIA (tanggal 10-03-2027).", info: { bpjs: { ditemukan: true, bulan: "FEBRUARI", tahun: 2027 }, returAktif: ["MARET"], pembayaran: peran === "UTAMA" ? [{ bulan: "MARET", jenis: "DJPM" }] : [] } };
  }
  if (a === "aktifkanKembaliPenerima") { kirimanAktif.push(args); if (gagalAktif) return gagalAktif; sudahLapor = false; return { sukses: true, pesan: "WARGA SATU kembali berstatus AKTIF (sebelumnya MENINGGAL DUNIA)." }; }
  return { sukses: true };
}
async function dialihkan(p) {
  const url = p.request.url;
  if (/app-lapor-kematian\.js/.test(url) && tundaSkripKematian) await tidur(tundaSkripKematian);
  if (!/supabase\.co|\/api\//.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let a = "?", args = [];
  try { const j = JSON.parse(p.request.postData || "{}"); a = j.action; args = (j.args || []).slice(1); /* argumen pertama = token sesi */ } catch { /* abaikan */ }
  aksi.push(a);
  const hasil = jawab(a, args);
  if (a === "simpanLaporKematian" && tundaSimpan) { const ms = tundaSimpan; tundaSimpan = 0; await tidur(ms); }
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
const dialogTampil = () => js("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0");
const klikYa = async (label) => { await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", label); await js("document.getElementById('modal-konfirm-btn-ya').click(); true"); };
const isiNik = (nik) => js(`(() => { const i = document.getElementById('kematian-nik'); i.value = ${JSON.stringify(nik)}; document.getElementById('kematian-periksa').click(); return true; })()`);
const isi = (idEl, nilai) => js(`(() => { const e = document.getElementById(${JSON.stringify(idEl)}); e.value = ${JSON.stringify(nilai)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);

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
  await tidur(300);
}
async function bukaTabKematian() {
  await js("document.getElementById('tab-retur-kematian').click(); true");
  await js("document.getElementById('retur-tab-kematian').click(); true");
}
const sudahDiSiapkan = "document.getElementById('kematian-status-berkas').textContent.includes('siap dikirim')";

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("DOM.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*/api/*" }, { urlPattern: "*app-lapor-kematian.js*" }] });

  // ---- Kecamatan
  await masuk("KECAMATAN");
  await bukaTabKematian();
  await tungguSampai("!!document.getElementById('kematian-tabel') && document.querySelectorAll('#kematian-tabel tbody tr').length > 0", "daftar laporan terisi");
  cek("Tab ke-3 'Lapor Kematian & Tidak Aktif' ada, aktif, berwarna oranye; tab lain tidak aktif", await js("(() => { const t = document.getElementById('retur-tab-kematian'); return !!t && t.textContent.trim() === 'Lapor Kematian & Tidak Aktif' && t.classList.contains('bg-orange-600') && t.getAttribute('aria-pressed') === 'true' && document.getElementById('retur-tab-lapor').getAttribute('aria-pressed') === 'false'; })()"));
  cek("Kecamatan: daftar memuat laporan dalam akses (WARGA DUA), NIK disamarkan, tanpa tautan dokumen dan tanpa kolom Aksi", await js("(() => { const t = document.getElementById('kematian-tabel'); const h = [...t.querySelectorAll('th')].map((x) => x.textContent); return t.textContent.includes('WARGA DUA') && t.textContent.includes('9990********0002') && !t.textContent.includes('9990000000000002') && !t.querySelector('a') && !h.includes('Aksi') && !h.includes('Dokumen'); })()"));
  cek("  pencarian lewat server dicatat kosong (semua) pada pemuatan pertama", kataDicari[0] === "", JSON.stringify(kataDicari));
  cek("  kolom Cari NIK/pencarian berbingkai oranye", await js("document.getElementById('kematian-nik').classList.contains('border-orange-400') && document.getElementById('kematian-cari').classList.contains('border-orange-400')"));

  // Muat ulang
  await js("document.getElementById('toast-container').textContent = ''; true");
  await js("document.getElementById('kematian-segarkan').click(); true");
  await tungguSampai("/Data diperbarui/.test(document.getElementById('toast-container').textContent)", "pemberitahuan data diperbarui");
  cek("Muat ulang: pemberitahuan 'Data diperbarui: 1 laporan.' dan tombol pulih", /Data diperbarui: 1 laporan\./.test(await teks("toast-container")) && await js("!document.getElementById('kematian-segarkan').disabled"), await teks("toast-container"));

  paksaTerpotong = true;
  await js("document.getElementById('toast-container').textContent = ''; document.getElementById('kematian-segarkan').click(); true");
  await tungguSampai("/PERHATIAN/.test(document.getElementById('kematian-ringkas').textContent)", "peringatan terpotong");
  cek("Server menandai daftar terpotong: peringatan 'lebih dari 2000 ... daftar dan Excel hanya memuat 2000 terbaru'", /lebih dari 2000; daftar dan Excel hanya memuat 2000 terbaru/.test(await teks("kematian-ringkas")), await teks("kematian-ringkas"));
  paksaTerpotong = false;
  await js("document.getElementById('kematian-segarkan').click(); true");
  await tungguSampai("!/PERHATIAN/.test(document.getElementById('kematian-ringkas').textContent) && /1 laporan/.test(document.getElementById('kematian-ringkas').textContent)", "peringatan hilang");

  // Cari NIK
  await isiNik("123");
  cek("Cari NIK 3 digit: ditolak di layar, tanpa permintaan ke server", (await teks("kematian-hasil-periksa")).includes("16 digit") && !aksi.includes("periksaNikLaporKematian"));
  await isiNik("9990000000000099");
  await tungguSampai("document.getElementById('kematian-hasil-periksa').textContent.includes('tidak terdaftar')", "pesan di luar akses");
  cek("NIK di luar akses: pesan tanpa nama, formulir tidak terbuka", !(await teks("kematian-hasil-periksa")).includes("Atas Nama") && !(await tampil("kematian-form")));
  await isiNik("9990000000000002");
  await tungguSampai("document.getElementById('kematian-hasil-periksa').textContent.includes('sudah berstatus')", "pesan sudah tidak aktif");
  cek("NIK yang sudah tidak aktif: pesan dari server (status + sejak + pelapor), formulir tidak terbuka", (await teks("kematian-hasil-periksa")).includes("sejak 01-03-2027") && !(await tampil("kematian-form")));
  await isiNik("9990000000000001");
  await tungguSampai("!!document.getElementById('kematian-form')", "formulir terbuka");
  cek("NIK sah: formulir terbuka berisi data penerima (nama, tempat tugas, status AKTIF), pelapor dan jabatan terisi dari profil", await js("document.getElementById('kematian-form').textContent.includes('WARGA SATU') && document.getElementById('kematian-form').textContent.includes('MASJID UJI') && document.getElementById('kematian-pelapor').value === 'PETUGAS UJI' && document.getElementById('kematian-jabatan').value === 'Staf Kecamatan'"));
  cek("Bingkai berwarna: Data Penerima (biru), Isian Laporan (kuning), Berkas Pendukung (hijau); kolom isian oranye", await js("(() => { const t = (id, k, j) => { const e = document.getElementById(id); return !!e && e.classList.contains(k) && e.textContent.includes(j); }; return t('kematian-kotak-penerima', 'border-sky-300', 'Data Penerima') && t('kematian-kotak-isian', 'border-amber-300', 'Isian Laporan') && t('kematian-kotak-berkas', 'border-emerald-300', 'Berkas Pendukung') && document.getElementById('kematian-status').classList.contains('border-orange-400') && document.getElementById('kematian-tanggal').classList.contains('border-orange-400'); })()"));
  cek("Pilihan status: Kecamatan TIDAK melihat status khusus Admin Utama; tanggal dibatasi sampai hari ini (2027-03-15)", await js("(() => { const o = [...document.getElementById('kematian-status').options].map((x) => x.value); return o.includes('MENINGGAL DUNIA') && o.includes('LAINNYA') && !o.includes('HASIL MONEV TAHUN 2027') && document.getElementById('kematian-tanggal').max === '2027-03-15'; })()"), await js("[...document.getElementById('kematian-status').options].map((x) => x.value).join('|')"));
  await foto("djpm_kematian_form.png");

  // Validasi
  await js("document.getElementById('kematian-kirim').click(); true");
  cek("Kirim tanpa status: 'Pilih status laporan', tidak ada kiriman", (await teks("kematian-form-galat")).includes("Pilih status laporan") && kirimanSimpan.length === 0);
  await isi("kematian-status", "MENINGGAL DUNIA");
  await js("document.getElementById('kematian-kirim').click(); true");
  cek("  tanpa tanggal: 'Tanggal peristiwa wajib diisi'", (await teks("kematian-form-galat")).includes("Tanggal peristiwa wajib diisi"));
  await isi("kematian-tanggal", "2027-03-16");
  await js("document.getElementById('kematian-kirim').click(); true");
  cek("  tanggal besok (melewati hari ini): ditolak", (await teks("kematian-form-galat")).includes("tidak boleh melewati hari ini"));
  await isi("kematian-tanggal", "2027-03-10");
  await isi("kematian-status", "LAINNYA");
  cek("  status LAINNYA: label Keterangan jadi wajib", (await teks("kematian-form")).includes("wajib untuk status ini"));
  await js("document.getElementById('kematian-kirim').click(); true");
  cek("  LAINNYA tanpa keterangan: ditolak", (await teks("kematian-form-galat")).includes("Keterangan wajib diisi untuk status LAINNYA"));
  await isi("kematian-status", "MENINGGAL DUNIA");
  await js("document.getElementById('kematian-jabatan').value = ''; document.getElementById('kematian-kirim').click(); true");
  cek("  jabatan pelapor kosong: ditolak", (await teks("kematian-form-galat")).includes("Jabatan pelapor wajib diisi"));
  await isi("kematian-jabatan", "Staf Kecamatan");
  await js("document.getElementById('kematian-kirim').click(); true");
  cek("  tanpa dokumen: 'Dokumen pendukung wajib diunggah'", (await teks("kematian-form-galat")).includes("Dokumen pendukung wajib diunggah") && kirimanSimpan.length === 0);

  // Berkas
  await pilihBerkas("kematian-file", fTeks);
  cek("Berkas .txt ditolak dengan alasan format", (await teks("kematian-status-berkas")).includes("Format tidak didukung"));
  await pilihBerkas("kematian-file", fPdfBesar);
  await tungguSampai("document.getElementById('kematian-status-berkas').textContent.includes('melebihi 2 MB')", "PDF besar ditolak");
  cek("PDF 2,5 MB ditolak; kotak merah garis putus, tanpa pratinjau", await js("(() => { const kt = document.querySelector('#kematian-kotak-berkas > div:last-child'); return kt.classList.contains('border-rose-400') && !kt.querySelector('img'); })()"));
  await pilihBerkas("kematian-file", fPdfPalsu);
  await tungguSampai("document.getElementById('kematian-status-berkas').textContent.includes('bukan PDF')", "PDF palsu ditolak");
  cek("Berkas bernama .pdf yang isinya bukan PDF: ditolak di layar (tidak menunggu penolakan server)", (await teks("kematian-status-berkas")).includes("bukan PDF yang sah"));
  // Isi JPG tetapi bernama/bertipe PNG (mis. disimpan ulang dari WhatsApp): Apps Script akan menolak -> layar mengubahnya ke JPG
  await js(`(async () => {
    const c = document.createElement('canvas'); c.width = 120; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#aa3300'; x.fillRect(0, 0, 120, 80);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'salah-nama.png', { type: 'image/png' }));
    const inp = document.getElementById('kematian-file'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); return true;
  })()`);
  await tungguSampai(sudahDiSiapkan, "JPG bernama .png diproses");
  cek("Isi JPG bernama .png: diubah menjadi JPG sungguhan (salah-nama.jpg), bukan dikirim sebagai PNG palsu", (await teks("kematian-status-berkas")).includes("salah-nama.jpg"), await teks("kematian-status-berkas"));
  // WEBP kecil: format K5 hanya JPG/PNG/PDF -> diubah ke JPG
  await js(`(async () => {
    const c = document.createElement('canvas'); c.width = 200; c.height = 120; const x = c.getContext('2d'); x.fillStyle = '#336699'; x.fillRect(0, 0, 200, 120);
    const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.8));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'dokumen.webp', { type: 'image/webp' }));
    const inp = document.getElementById('kematian-file'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); return blob.type;
  })()`);
  await tungguSampai(sudahDiSiapkan, "WEBP diubah");
  cek("Foto WEBP diubah ke JPG (nama .jpg), siap dikirim", (await teks("kematian-status-berkas")).includes(".jpg"), await teks("kematian-status-berkas"));
  // Foto besar tanpa tipe berkas (sebagian galeri Android): dikecilkan ke JPG < 2 MB
  const infoBesar = await js(`(async () => {
    const c = document.createElement('canvas'); c.width = 2600; c.height = 2600;
    const x = c.getContext('2d'); const d = x.createImageData(2600, 2600);
    for (let i = 0; i < d.data.length; i++) d.data[i] = (Math.random() * 256) | 0;
    x.putImageData(d, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 1));
    const file = new File([blob], 'galeri.jpg', { type: '' });
    const dt = new DataTransfer(); dt.items.add(file);
    const inp = document.getElementById('kematian-file'); inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return { ukuran: file.size, tipe: file.type };
  })()`);
  await tungguSampai("/siap dikirim|melebihi|tidak bisa/.test(document.getElementById('kematian-status-berkas').textContent)", "foto besar diproses", 120);
  cek("Foto " + (infoBesar.ukuran / 1048576).toFixed(1) + " MB tanpa tipe berkas: dikecilkan di bawah 2 MB dan siap dikirim", infoBesar.ukuran > 2 * 1048576 && infoBesar.tipe === "" && (await teks("kematian-status-berkas")).includes("siap dikirim"), await teks("kematian-status-berkas"));
  await pilihBerkas("kematian-file", fPng);
  await tungguSampai(sudahDiSiapkan, "PNG siap");
  cek("PNG kecil dikirim apa adanya: kotak hijau, tombol 'Ganti Dokumen', pratinjau gambar tampil", await js("(() => { const kt = document.querySelector('#kematian-kotak-berkas > div:last-child'); const l = kt.querySelector('label'); return kt.classList.contains('border-emerald-500') && /^Ganti Dokumen/.test(l.textContent.trim()) && !!kt.querySelector('img') && kt.querySelector('img').naturalWidth > 0; })()"));
  cek("Formulir terbuka dihitung 'sedang diisi' (pembaruan aplikasi tidak memuat ulang halaman diam-diam)", await js("typeof formSedangDiisi === 'function' && formSedangDiisi() === true"));

  // Kirim -> batal di dialog
  await js("document.getElementById('kematian-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog");
  cek("Klik Kirim: dialog tegas (tombol 'Ubah Status & Kirim'; menyebut MENINGGAL DUNIA, tanggal 10-03-2027, hanya Admin Utama yang bisa mengembalikan), belum ada kiriman", (await teks("modal-konfirm-teks-ya")) === "Ubah Status & Kirim" && /MENINGGAL DUNIA \(tanggal 10-03-2027\)/.test(await teks("modal-konfirm-pesan")) && /hanya bisa dikembalikan oleh Admin Utama/.test(await teks("modal-konfirm-pesan")) && !(await teks("modal-konfirm-pesan")).includes("9990000000000001") && kirimanSimpan.length === 0, await teks("modal-konfirm-pesan"));
  await js("document.getElementById('modal-konfirm-btn-batal').click(); true");
  await tidur(400);
  cek("  menekan Batal: tidak ada kiriman, formulir tetap terbuka", kirimanSimpan.length === 0 && await tampil("kematian-form"));

  // Kirim, ditolak server
  gagalSimpan = { sukses: false, pesan: "Dokumen pendukung: isi berkas tidak valid." };
  await js("document.getElementById('kematian-kirim').click(); true");
  await klikYa("dialog 2");
  await tungguSampai("document.getElementById('kematian-form-galat').textContent.includes('isi berkas tidak valid')", "pesan gagal tampil");
  cek("Server menolak: pesan server tampil di formulir, formulir tetap terbuka dan bisa dikirim ulang", await tampil("kematian-form") && await js("document.getElementById('kematian-kirim').disabled === false && document.getElementById('kematian-pelapor').disabled === false"));
  const k0 = kirimanSimpan[0] || [];
  cek("  isi kiriman: NIK string, status, tanggal 2027-03-10, pelapor & jabatan, dokumen = PNG base64 TANPA awalan 'data:'", kirimanSimpan.length === 1 && k0[0].nik === "9990000000000001" && k0[0].status === "MENINGGAL DUNIA" && k0[0].tanggal === "2027-03-10" && k0[0].namaPelapor === "PETUGAS UJI" && k0[0].jabatanPelapor === "Staf Kecamatan" && k0[1].mimeType === "image/png" && !/^data:/.test(k0[1].dataBase64) && /^[A-Za-z0-9+/]+={0,2}$/.test(k0[1].dataBase64), JSON.stringify(k0).slice(0, 300));

  // Kirim berhasil
  gagalSimpan = null;
  await js("document.getElementById('toast-container').textContent = ''; document.getElementById('kematian-kirim').click(); true");
  await klikYa("dialog 3");
  await tungguSampai("!document.getElementById('kematian-form')", "formulir tertutup");
  await tungguSampai("!!document.getElementById('kematian-modal-jkm')", "pop-up JKM");
  cek("Berhasil: formulir tertutup, kolom NIK kosong, pemberitahuan sukses dari server", await js("document.getElementById('kematian-nik').value === ''") && /diubah menjadi MENINGGAL DUNIA \(tanggal 10-03-2027\)/.test(await teks("toast-container")), await teks("toast-container"));
  cek("Pop-up JKM BPJS (K12): menyebut 'SUDAH DIBAYARKAN' bulan FEBRUARI 2027 dan 4 syarat klaim", await js("(() => { const m = document.getElementById('kematian-modal-jkm'); return m.textContent.includes('Jaminan Kematian (JKM) BPJS Ketenagakerjaan') && m.textContent.includes('SUDAH DIBAYARKAN') && m.textContent.includes('FEBRUARI 2027') && m.querySelectorAll('ol li').length === 4 && m.textContent.includes('Akta Kematian dari Disdukcapil'); })()"));
  cek("  pop-up diperlakukan sebagai dialog (role=dialog dari modal-a11y)", await js("document.getElementById('kematian-modal-jkm').getAttribute('role') === 'dialog'"));
  {
    const lapis = await js("(() => { const z = (id) => Number(getComputedStyle(document.getElementById(id)).zIndex); return { jkm: z('kematian-modal-jkm'), toast: z('toast-container'), login: z('modal-login'), konfirmasi: z('modal-konfirmasi-universal') }; })()");
    cek("  lapisan pop-up JKM 460: di atas konfirmasi (450), di bawah toast & layar login (500) agar login saat sesi berakhir tetap terlihat",
      lapis.jkm === 460 && lapis.toast > lapis.jkm && lapis.login > lapis.jkm && lapis.konfirmasi < lapis.jkm, JSON.stringify(lapis));
  }
  await js("document.getElementById('kematian-jkm-tutup').click(); true");
  await tidur(300);
  cek("  tombol 'Mengerti' menutup pop-up", !(await js("!!document.getElementById('kematian-modal-jkm')")));
  cek("Info 'Perlu diperhatikan': laporan retur MARET belum diproses; Kecamatan TIDAK melihat info daftar pembayaran (khusus Admin Utama)", await js("(() => { const t = document.getElementById('kematian-info-sesudah').textContent; return t.includes('laporan retur yang belum diproses (bulan MARET)') && !t.includes('daftar pembayaran'.toLowerCase()) && !/Daftar pembayaran/.test(t); })()"));
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 2", "laporan baru muncul");
  cek("Laporan baru muncul di daftar (terbaru dulu): WARGA SATU berlencana MENINGGAL DUNIA, tanpa tombol Aktifkan Kembali dan tanpa tautan dokumen (Kecamatan)", await js("(() => { const tr = document.querySelector('#kematian-tabel tbody tr'); return tr.textContent.includes('WARGA SATU') && tr.textContent.includes('MENINGGAL DUNIA') && !tr.querySelector('button') && !tr.querySelector('a'); })()"));
  cek("Formulir tertutup: tidak lagi dihitung 'sedang diisi'", await js("formSedangDiisi() === false"));
  await foto("djpm_kematian_daftar.png");
  await js("document.getElementById('kematian-info-tutup').click(); true");
  cek("  tombol 'Mengerti' pada info menutup kotaknya", !(await tampil("kematian-info-sesudah")));

  // Pencarian
  kataDicari.length = 0;
  await isi("kematian-cari", "SATU");
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 1", "hasil pencarian");
  cek("Pencarian 'SATU': permintaan ke server memuat kata itu, hanya WARGA SATU tampil", kataDicari.includes("SATU") && (await teks("kematian-tabel")).includes("WARGA SATU") && !(await teks("kematian-tabel")).includes("WARGA DUA"), JSON.stringify(kataDicari));
  kataDicari.length = 0;
  await isi("kematian-cari", "SA");
  await tidur(900);
  cek("Pencarian 2 huruf: petunjuk 'minimal 3 huruf', tanpa permintaan baru ke server", (await teks("kematian-ringkas")).includes("minimal 3 huruf") && kataDicari.length === 0, JSON.stringify(kataDicari));
  await isi("kematian-cari", "");
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 2", "daftar penuh lagi");

  // Excel (disusun di browser)
  await js("(() => { const o = URL.createObjectURL.bind(URL); window.__blobs = []; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; return true; })()");
  await js("document.getElementById('toast-container').textContent = ''; document.getElementById('kematian-unduh').click(); true");
  await tungguSampai("/Excel diunduh/.test(document.getElementById('toast-container').textContent)", "excel diunduh", 120);
  const xl = await js(`(async () => {
    const b = window.__blobs.filter((x) => /spreadsheetml/.test(x.type)).pop();
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await b.arrayBuffer());
    const w = wb.worksheets[0];
    return { nama: w.name, judul: w.getRow(1).values.slice(1), baris: w.rowCount, nik: w.getRow(2).getCell(4).value, status: w.getRow(2).getCell(9).value, jenis: w.getRow(2).getCell(8).value };
  })()`);
  cek("Excel dari browser: sheet 'DATA TIDAK AKTIF', 14 kolom (tanpa DOKUMEN untuk Kecamatan), 2 baris data, NIK utuh sebagai teks, jenis NONAKTIF", xl.nama === "DATA TIDAK AKTIF" && xl.judul.length === 14 && !xl.judul.includes("DOKUMEN") && xl.baris === 3 && xl.nik === "9990000000000001" && xl.status === "MENINGGAL DUNIA" && xl.jenis === "NONAKTIF", JSON.stringify(xl));
  cek("  tombol Unduh Excel pulih", await js("!document.getElementById('kematian-unduh').disabled && document.getElementById('kematian-unduh').textContent.trim() === 'Unduh Excel'"));

  // Reset
  await isiNik("9990000000000002");
  await tungguSampai("document.getElementById('kematian-hasil-periksa').textContent.includes('sudah berstatus')", "hasil periksa untuk Reset");
  await isi("kematian-cari", "DUA");
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 1", "pencarian DUA");
  await js("document.getElementById('toast-container').textContent = ''; document.getElementById('kematian-reset').click(); true");
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 2", "daftar penuh setelah Reset");
  cek("Reset tanpa formulir: langsung bersih (tanpa dialog), NIK/hasil/pencarian kosong, daftar penuh lagi, ada pemberitahuan", !(await dialogTampil()) && await js("document.getElementById('kematian-nik').value === '' && document.getElementById('kematian-cari').value === '' && document.getElementById('kematian-hasil-periksa').classList.contains('hidden')") && (await teks("toast-container")).includes("dikosongkan"), await teks("toast-container"));
  sudahLapor = false;
  await isiNik("9990000000000001");
  await tungguSampai("!!document.getElementById('kematian-form')", "formulir untuk Reset");
  await pilihBerkas("kematian-file", fPdf);
  await tungguSampai(sudahDiSiapkan, "PDF siap");
  cek("PDF kecil diterima (lencana PDF di pratinjau)", await js("document.querySelector('#kematian-kotak-berkas').textContent.includes('PDF')"));
  const kirimanSebelumReset = kirimanSimpan.length;
  await js("document.getElementById('kematian-reset').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0", "dialog Reset");
  cek("Reset dengan formulir terbuka: dialog konfirmasi (tombol 'Reset')", (await teks("modal-konfirm-teks-ya")) === "Reset" && await tampil("kematian-form"));
  await js("document.getElementById('modal-konfirm-btn-batal').click(); true");
  await tidur(400);
  cek("  Batal: formulir dan dokumen tetap ada", await tampil("kematian-form") && (await teks("kematian-status-berkas")).includes("siap dikirim"));
  await js("document.getElementById('kematian-reset').click(); true");
  await klikYa("dialog Reset 2");
  await tungguSampai("!document.getElementById('kematian-form')", "formulir tertutup oleh Reset");
  cek("  menekan Reset: formulir tertutup, tidak dihitung 'sedang diisi', tidak ada yang terkirim", await js("formSedangDiisi() === false") && kirimanSimpan.length === kirimanSebelumReset);

  // Berpindah antar tab dalam: Lapor Retur tetap berfungsi
  await js("document.getElementById('retur-tab-lapor').click(); true");
  await tungguSampai("!!document.getElementById('lapor-bulan') || !!document.getElementById('lapor-pesan')", "tab Lapor Retur tetap memuat");
  cek("Pindah ke tab Lapor Retur: layarnya tampil, halaman Lapor Kematian tersembunyi", await js("!document.getElementById('retur-halaman-kematian').classList.contains('hidden') === false && !document.getElementById('retur-halaman-lapor').classList.contains('hidden')"));
  await js("document.getElementById('retur-tab-kematian').click(); true");

  // Ponsel
  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await isiNik("9990000000000001");
  await tungguSampai("!!document.getElementById('kematian-form')", "formulir (ponsel)");
  await tidur(500);
  cek("Ponsel 375px: halaman tidak melebar", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("djpm_kematian_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // Keluar lalu masuk akun LAIN (tanpa memuat ulang halaman) selagi laporan masih dikirim: jawaban lama tidak boleh tampil untuk akun baru
  await isi("kematian-status", "MENINGGAL DUNIA"); await isi("kematian-tanggal", "2027-03-10");
  await pilihBerkas("kematian-file", fPng);
  await tungguSampai(sudahDiSiapkan, "dokumen siap (uji ganti akun)");
  tundaSimpan = 2500;
  await js("document.getElementById('kematian-kirim').click(); true");
  await klikYa("dialog (uji ganti akun)");
  await tidur(300);
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(300);
  await js("dataPengguna = { username: 'lain', role: 'KECAMATAN', kecamatan: '', token: 'TOKEN-LAIN', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.add('is-logged-in'); true");
  await tidur(300);
  await bukaTabKematian();
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length > 0", "layar akun baru");
  await js("document.getElementById('toast-container').textContent = ''; true");
  await tidur(3200);
  cek("Jawaban kiriman akun LAMA tiba sesudah ganti akun: tidak ada pop-up JKM, kotak info, maupun pemberitahuan berisi nama penerima untuk akun baru", !(await js("!!document.getElementById('kematian-modal-jkm')")) && (await js("document.getElementById('kematian-info-sesudah').classList.contains('hidden')")) && !(await teks("toast-container")).includes("WARGA SATU") && kirimanSimpan.length > 0, await teks("toast-container"));

  // Keluar akun: isi dikosongkan dari DOM (termasuk pop-up JKM bila terbuka)
  sudahLapor = false;
  await js("window.__kematianUji = true; true");
  await js("(() => { document.getElementById('kematian-nik').value = '9990000000000001'; return true; })()");
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(400);
  cek("Keluar akun: panel tertutup, isi Lapor Kematian dikosongkan (tak ada nama/NIK tersisa di DOM), tidak lagi 'sedang diisi'", !(await tampil("panel-retur-kematian")) && await js("!document.getElementById('kematian-form') && !document.getElementById('kematian-nik') && !/WARGA|9990/.test(document.getElementById('retur-isi-kematian').textContent) && formSedangDiisi() === false"));

  // ---- Admin Utama
  sudahLapor = true;
  await masuk("UTAMA");
  await bukaTabKematian();
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 2", "daftar (UTAMA)");
  cek("Admin Utama: kolom Dokumen + Aksi; tautan Drive (tab baru, noopener); 'Aktifkan Kembali' hanya pada laporan terakhir yang masih tidak aktif", await js("(() => { const t = document.getElementById('kematian-tabel'); const h = [...t.querySelectorAll('th')].map((x) => x.textContent); const a = [...t.querySelectorAll('a')]; const tombol = [...t.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Aktifkan Kembali'); return h.includes('Dokumen') && h.includes('Aksi') && a.length === 2 && a.every((x) => x.target === '_blank' && /noopener/.test(x.rel) && x.href.startsWith('https://drive.google.com/')) && tombol.length === 1 && tombol[0].closest('tr').textContent.includes('WARGA SATU'); })()"));
  sudahLapor = false;
  await isiNik("9990000000000001");
  await tungguSampai("!!document.getElementById('kematian-form')", "formulir UTAMA");
  cek("  pilihan status Admin Utama memuat 'HASIL MONEV TAHUN 2027'", await js("[...document.getElementById('kematian-status').options].some((o) => o.value === 'HASIL MONEV TAHUN 2027')"));
  // kirim sebagai UTAMA -> info pembayaran
  await isi("kematian-status", "PINDAH DOMISILI"); await isi("kematian-tanggal", "2027-03-12");
  await pilihBerkas("kematian-file", fPng);
  await tungguSampai(sudahDiSiapkan, "PNG siap (UTAMA)");
  await js("document.getElementById('kematian-kirim').click(); true");
  await klikYa("dialog UTAMA");
  await tungguSampai("!document.getElementById('kematian-form') && document.getElementById('kematian-info-sesudah').textContent.includes('Daftar pembayaran')", "info pembayaran");
  cek("Admin Utama: info 'Daftar pembayaran DJPM bulan MARET sudah dibuat sebelum laporan ini ... Buat ulang' (K9) tampil", (await teks("kematian-info-sesudah")).includes("Daftar pembayaran DJPM bulan MARET sudah dibuat sebelum laporan ini") && (await teks("kematian-info-sesudah")).includes("Buat ulang"), await teks("kematian-info-sesudah"));
  await tungguSampai("!!document.getElementById('kematian-modal-jkm')", "pop-up JKM (UTAMA)");
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true");
  await tidur(300);
  cek("Tombol ESC menutup pop-up JKM dan kunci gulir halaman dilepas", !(await js("!!document.getElementById('kematian-modal-jkm')")) && await js("window.__modalA11y.tumpukan() === 0"), await js("window.__modalA11y.tumpukan()"));

  // Aktifkan Kembali
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 2", "daftar setelah kirim (UTAMA)");
  await js("[...document.querySelectorAll('#kematian-tabel button')].find((b) => b.textContent.trim() === 'Aktifkan Kembali').click(); true");
  await tungguSampai("!!document.getElementById('kematian-aktif-form')", "kartu Aktifkan Kembali");
  cek("Klik Aktifkan Kembali: kartu terbuka menyebut nama penerima, dihitung 'sedang diisi'", (await teks("kematian-aktif-form")).includes("WARGA SATU") && await js("formSedangDiisi() === true"));
  cek("Kartu Aktifkan Kembali berada DI BAWAH tabel daftar laporan (permintaan user 2026-12-23)", await js("(() => { const t = document.getElementById('kematian-tabel'), k = document.getElementById('kematian-aktif-form'); return !!(t.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING) && k.getBoundingClientRect().top >= t.getBoundingClientRect().bottom; })()"));
  await isi("kematian-aktif-alasan", "pendek");
  await js("document.getElementById('kematian-aktif-kirim').click(); true");
  cek("  alasan < 10 karakter: ditolak di layar, tanpa dialog dan tanpa kiriman", (await teks("kematian-aktif-galat")).includes("minimal 10 karakter") && kirimanAktif.length === 0 && !(await dialogTampil()));
  await isi("kematian-aktif-alasan", "Laporan keliru, penerima masih hidup");
  gagalAktif = { sukses: false, pesan: "Ada laporan yang lebih baru untuk penerima ini. Muat ulang daftar." };
  await js("document.getElementById('kematian-aktif-kirim').click(); true");
  await klikYa("dialog aktifkan 1");
  await tungguSampai("document.getElementById('kematian-aktif-galat').textContent.includes('laporan yang lebih baru')", "pesan gagal aktifkan");
  cek("  server menolak: pesan tampil di kartu, kartu tetap terbuka dan bisa dicoba lagi", await tampil("kematian-aktif-form") && await js("document.getElementById('kematian-aktif-kirim').disabled === false"));
  gagalAktif = null;
  await js("document.getElementById('toast-container').textContent = ''; document.getElementById('kematian-aktif-kirim').click(); true");
  await tungguSampai("document.getElementById('modal-konfirm-btn-ya').getBoundingClientRect().width > 0 && /Aktifkan Kembali/.test(document.getElementById('modal-konfirm-teks-ya').textContent)", "dialog aktifkan 2");
  await js("document.getElementById('modal-konfirm-btn-ya').click(); true");
  await tungguSampai("!document.getElementById('kematian-aktif-form')", "kartu tertutup");
  cek("Aktifkan Kembali berhasil: server menerima id laporan (6) dan alasan; kartu tertutup; pemberitahuan tampil", kirimanAktif.length === 2 && kirimanAktif[1][0] === 6 && kirimanAktif[1][1] === "Laporan keliru, penerima masih hidup" && /kembali berstatus AKTIF/.test(await teks("toast-container")), JSON.stringify(kirimanAktif));
  await tungguSampai("document.querySelectorAll('#kematian-tabel tbody tr').length === 1", "daftar disegarkan");
  cek("  daftar disegarkan (laporan WARGA SATU tak lagi aktif-kembali-able) dan tidak lagi 'sedang diisi'", await js("!document.querySelector('#kematian-tabel button') && formSedangDiisi() === false"));

  // Excel Admin Utama memuat kolom DOKUMEN (halaman dimuat ulang saat masuk sebagai UTAMA: pengait pencatat unduhan dipasang lagi)
  await js("(() => { const o = URL.createObjectURL.bind(URL); window.__blobs = []; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; return true; })()");
  await js("document.getElementById('toast-container').textContent = ''; document.getElementById('kematian-unduh').click(); true");
  await tungguSampai("/Excel diunduh/.test(document.getElementById('toast-container').textContent)", "excel UTAMA", 120);
  const xl2 = await js(`(async () => { const b = window.__blobs.filter((x) => /spreadsheetml/.test(x.type)).pop(); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await b.arrayBuffer()); return wb.worksheets[0].getRow(1).values.slice(1); })()`).catch(() => null);
  cek("Excel Admin Utama memuat kolom DOKUMEN (15 kolom)", Array.isArray(xl2) && xl2.length === 15 && xl2[14] === "DOKUMEN", JSON.stringify(xl2));

  // ---- Keluar saat skrip modul masih dimuat
  await kirim("Network.enable"); await kirim("Network.setCacheDisabled", { cacheDisabled: true }); await kirim("Network.setBypassServiceWorker", { bypass: true });
  await masuk("KECAMATAN");
  tundaSkripKematian = 1500;
  await bukaTabKematian();
  await tidur(200);
  const sebelumKeluar = await js("!!window.djpmLaporKematian");
  aksi.length = 0;
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(2500);
  tundaSkripKematian = 0;
  const skripTertunda = await js("!!window.djpmLaporKematian");
  cek("  (prasyarat uji) skrip benar-benar tiba SESUDAH Keluar", skripTertunda && !sebelumKeluar, "sebelum=" + sebelumKeluar);
  cek("Keluar saat skrip Lapor Kematian masih dimuat: layar tidak dibangun, tidak ada permintaan Lapor Kematian", await js("!!window.djpmLaporKematian && !document.getElementById('kematian-nik') && document.getElementById('panel-retur-kematian').classList.contains('hidden')") && !aksi.some((a) => /Kematian/.test(a)), JSON.stringify(aksi));

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
