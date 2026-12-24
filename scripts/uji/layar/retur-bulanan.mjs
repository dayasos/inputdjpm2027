// Retur & Kematian > Import Excel di layar (server TIRUAN yang memakai aturan pencocokan ASLI returCocok.ts). Rencana: plans/plan-tools-pembayaran-retur.md (T4).
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/retur-bulanan.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cocokkan, periksaMasukan, ringkasan } from "../../../supabase/functions/api/_shared/returCocok.ts";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9353;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1200,1100", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const panggilan = [];
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

// ---- server tiruan
const calon = (id, rek, nama, alamat) => ({ id, nomorRekening: rek, nama, namaRekening: nama, nik: "1271000000000" + String(id).padStart(3, "0"), jenisKelamin: "PEREMPUAN", alamat, layanan: "BILAL JENAZAH", kecamatan: "MEDAN SELAYANG", kelurahan: "ASAM KUMBANG", noKontak: "081200000000" });
const MASTER = [calon(1, "99900000000001", "WARGA DUA", "JL. SATU <b>x</b>"), calon(2, "99900000000002", "WARGA TIGA", "=HYPERLINK(\"x\")"), calon(3, "00123456789012", "WARGA LIMA", "JL. TIGA")];
const simpanan = new Map();
const laporanBulan = new Map(); // bulan -> jumlah laporan Lapor Retur aktif (server asli menghitungnya dari tabel lapor_retur)
const terprosesBulan = new Map(); // bulan -> jumlah laporan DIPROSES/KENDALA/SUDAH DIBAYARKAN (K14: bulan itu tak boleh diganti/dihapus)
let gagalDrive = false;
let paksaKonfirmasi = false, tundaPratinjau = 0, gagalDaftar = false, gagalAmbil = false;
const lambat = new Map(); // aksi -> jeda (ms) sekali pakai; jawabannya sudah disusun SEBELUM jeda (jadi basi)
function jawab(a, args) {
  if (a === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: "UTAMA", kecamatan: "", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "UJI", nomorHp: "0800", jabatan: "Uji" } };
  if (a === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (!/ReturBulanan$/.test(a)) return { sukses: true };
  panggilan.push({ a, args });
  const [, bulan, x, y, timpa] = args;
  const sudahAda = () => simpanan.has(bulan) ? { jumlah: simpanan.get(bulan).baris.length, laporan: laporanBulan.get(bulan) || 0, terproses: terprosesBulan.get(bulan) || 0 } : null;
  if (a === "pratinjauReturBulanan") {
    const m = periksaMasukan(x); if (m.pesan) return { sukses: false, pesan: m.pesan };
    const baris = cocokkan(m.daftar, MASTER);
    return { sukses: true, tahun: 2027, bulan, baris, ringkasan: ringkasan(baris), sudahAda: sudahAda() };
  }
  if (a === "simpanReturBulanan") {
    if ((simpanan.has(bulan) || paksaKonfirmasi) && timpa !== true) { return { sukses: false, perluKonfirmasi: true, sudahAda: { jumlah: 9, laporan: laporanBulan.get(bulan) || 0 }, pesan: "sudah ada" }; }
    simpanan.set(bulan, { namaBerkas: x, baris: cocokkan(periksaMasukan(y).daftar, MASTER) });
    return { sukses: true, bulan, pesan: "Data retur bulan " + bulan + " tersimpan (" + y.length + " baris)." };
  }
  if (a === "daftarReturBulanan") {
    if (gagalDaftar) return { sukses: false, pesan: "galat uji daftar" };
    return { sukses: true, tahun: 2027, daftar: [...simpanan].map(([b, v]) => { const r = ringkasan(v.baris); return { bulan: b, jumlah: r.jumlah, cocok: r.cocok, namaBerbeda: r.namaBerbeda, tidakDitemukan: r.tidakDitemukan, namaBerkas: v.namaBerkas, dibuatOleh: "petugas", dibuatAt: "2026-12-21T15:00:00Z", laporan: laporanBulan.get(b) || 0, terproses: terprosesBulan.get(b) || 0 }; }) };
  }
  if (a === "ambilReturBulanan") return simpanan.has(bulan) && !gagalAmbil ? { sukses: true, tahun: 2027, bulan, baris: simpanan.get(bulan).baris } : { sukses: false, pesan: "belum ada" };
  if (a === "cadangkanReturBulanan") return gagalDrive ? { sukses: false, pesan: "galat uji drive" } : { sukses: true, pesan: "Cadangan " + bulan + " tersimpan di Drive." };
  if (a === "hapusReturBulanan") { const ada = simpanan.delete(bulan); return { sukses: ada, pesan: ada ? "Data retur bulan " + bulan + " dihapus." : "tidak ditemukan" }; }
}
async function dialihkan(p) {
  const url = p.request.url;
  if (!/supabase\.co|\/api\//.test(url)) { await kirim("Fetch.continueRequest", { requestId: p.requestId }); return; }
  if (p.request.method === "OPTIONS") { await kirim("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 204, responseHeaders: CORS, body: "" }); return; }
  let a = "?", args = []; try { const b = JSON.parse(p.request.postData || "{}"); a = b.action; args = b.args || []; } catch { /* abaikan */ }
  const hasil = jawab(a, args);
  if (a === "pratinjauReturBulanan" && tundaPratinjau) await tidur(tundaPratinjau);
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
const foto = async (nama) => { await tidur(600); const s = await kirim("Page.captureScreenshot", { format: "png" }); const f = path.join(os.tmpdir(), nama); fs.writeFileSync(f, Buffer.from(s.result.data, "base64")); console.log("       foto: " + f); };
const klik = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
const teks = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
const klikTombolTeks = (dalam, t) => js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(dalam + " button")})].find((x) => x.textContent.trim() === ${JSON.stringify(t)}); if (!b) return false; b.click(); return true; })()`);
const dialogTampil = () => js("!document.getElementById('modal-konfirmasi-universal').classList.contains('hidden')");

/** Susun .xlsx di browser lalu pasang ke input berkas (seperti pengguna memilih berkas). */
async function pilihBerkas({ a1 = "FEBRUARI", judul = ["NO. REK", "NAMA"], baris, nama = "retur.xlsx", mentah = null, lembar = null }) {
  await js(`(async () => {
    if (!window.ExcelJS) await new Promise((r, j) => { const s = document.createElement('script'); s.src = '/js/vendor/exceljs.min.js?v=440'; s.onload = r; s.onerror = j; document.head.appendChild(s); });
    let isi = ${JSON.stringify(mentah)};
    if (isi === null) {
      const wb = new ExcelJS.Workbook();
      for (const l of ${JSON.stringify(lembar || [{ nama: "Sheet1", a1, judul, baris: baris || [] }])}) {
        const ws = wb.addWorksheet(l.nama, l.tersembunyi ? { state: 'hidden' } : {});
        const bj = l.barisJudul || 3;
        if (bj > 1) ws.getCell('A1').value = l.a1;
        ws.getRow(bj).values = l.judul || ['NO. REK', 'NAMA'];
        l.baris.forEach((b, i) => { ws.getCell(bj + 1 + i, 1).value = b[0]; ws.getCell(bj + 1 + i, 2).value = b[1]; });
      }
      isi = await wb.xlsx.writeBuffer();
    }
    const dt = new DataTransfer(); dt.items.add(new File([isi], ${JSON.stringify(nama)}));
    const inp = document.getElementById('retur-berkas'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true; })()`);
}
const pilihBulan = (b) => js(`(() => { const s = document.getElementById('retur-bulan'); s.value = ${JSON.stringify(b)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const proses = async () => { await klik("#retur-proses"); await tungguSampai("!document.getElementById('retur-proses').disabled", "proses selesai"); await tidur(300); };
const BERKAS = [["99900000000001", "WARGA SATU"], ["99900000000001", "WARGA DUA"], ["99900000000002", "WARGA TIGA"], ["00123456789012", "WARGA LIMA"], ["999", "<img src=x onerror=window.__kena=1>"]];

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*/api/*" }] });
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("document.readyState==='complete'", "halaman siap");
  await js("sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: 'UTAMA', kecamatan: '', userId: '' })); true");
  await kirim("Page.reload");
  await tungguSampai("document.readyState==='complete' && !!document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima");
  await tidur(2500);
  await js("window.__unduhan = []; const asli = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__unduhan.push(b); return asli(b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__namaUnduh = this.download; return; } return HTMLElement.prototype.click.call(this); }; true");

  await tidur(800);
  cek("Modul Import Excel TIDAK dimuat sebelum halaman Retur & Kematian dibuka", await js("!window.djpmReturBulanan"));
  await klik("#tab-retur-kematian");
  await tungguSampai("!!document.getElementById('retur-proses') && /Belum ada data retur/.test(document.getElementById('retur-daftar').textContent)", "layar Retur siap");
  cek("Layar Retur: pilih bulan, berkas, Proses, dan daftar tersimpan (kosong)", true);

  // ---- pratinjau
  await pilihBerkas({ baris: BERKAS }); await proses();
  cek("Bulan terisi otomatis dari A1 bila belum dipilih", await js("document.getElementById('retur-bulan').value === 'FEBRUARI'"));
  const kirim1 = panggilan.find((p) => p.a === "pratinjauReturBulanan");
  cek("Rekening dikirim sebagai TEKS dengan nol di depan utuh", !!kirim1 && kirim1.args[2].length === 5 && kirim1.args[2][3].rekening === "00123456789012" && kirim1.args[2].every((x) => typeof x.rekening === "string"), JSON.stringify(kirim1 && kirim1.args[2]));
  cek("Ringkasan: 5 baris, 3 cocok, 1 nama berbeda, 1 tidak ditemukan", (await teks("#retur-ringkasan")) === "Jumlah 5 · Cocok 3 · Nama berbeda 1 · Tidak ditemukan 1", await teks("#retur-ringkasan"));
  cek("Pratinjau BELUM menyimpan", !panggilan.some((p) => p.a === "simpanReturBulanan") && simpanan.size === 0);
  cek("11 kolom sesuai urutan yang diminta", await js("[...document.querySelectorAll('#retur-hasil th')].map((t) => t.textContent).join('|') === 'NO|NAMA PADA REKENING|NIK|JK|ALAMAT|LAYANAN|NOMOR REKENING|KECAMATAN|KELURAHAN|NO. KONTAK|STATUS'"));
  const barisLayar = await js("[...document.querySelectorAll('#retur-isi tr')].map((tr) => [...tr.children].map((td) => td.textContent))");
  cek("Baris nama berbeda: tanpa NIK/alamat, dengan petunjuk pemilik rekening", barisLayar[0][2] === "" && barisLayar[0][4] === "" && /milik WARGA DUA/.test(barisLayar[0][1]), JSON.stringify(barisLayar[0]));
  cek("Status bawaan di setiap baris", barisLayar.every((b) => b[10] === "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR"));
  cek("Isi berkas/data tidak dijalankan sebagai HTML", await js("!window.__kena && !document.querySelector('#retur-hasil img') && !document.querySelector('#retur-hasil b')"));
  cek("Peringatan rekening ganda tampil", /lebih dari sekali/.test(await teks("#retur-hasil")));
  await foto("djpm_retur_pratinjau.png");
  await klik("#retur-saring");
  cek("Saringan 'perlu diperiksa' menampilkan 2 baris, lalu kembali 5", (await js("document.querySelectorAll('#retur-isi tr').length")) === 2);
  await klik("#retur-saring");
  cek("  saringan dilepas: 5 baris", (await js("document.querySelectorAll('#retur-isi tr').length")) === 5);

  // ---- ganti berkas / bulan membatalkan pratinjau
  await pilihBulan("MARET");
  cek("Ganti bulan: pratinjau dikosongkan (tidak bisa menyimpan hasil lama)", await js("!document.getElementById('retur-simpan') && document.getElementById('retur-hasil').classList.contains('hidden')"));
  await proses();
  cek("Bulan dipilih beda dengan A1: muncul peringatan", /tertulis bulan FEBRUARI/.test(await teks("#retur-hasil")));
  await klik("#retur-simpan"); await tidur(500);
  cek("Simpan dengan bulan beda dengan A1: minta konfirmasi; Batal = tidak tersimpan", await dialogTampil() && (await klik("#modal-konfirm-btn-batal")) && !simpanan.has("MARET"));
  await tidur(600);
  await pilihBulan("FEBRUARI");
  tundaPratinjau = 1500; await klik("#retur-proses"); await tidur(400); await pilihBulan("APRIL"); await tidur(2000); tundaPratinjau = 0;
  cek("Jawaban pratinjau yang basi (bulan sudah diganti) diabaikan; tombol Proses pulih", await js("!document.getElementById('retur-simpan') && !document.getElementById('retur-proses').disabled"));

  // ---- simpan
  await pilihBulan("FEBRUARI"); await proses();
  await klik("#retur-simpan");
  await tungguSampai("/FEBRUARI/.test(document.getElementById('retur-daftar').textContent)", "daftar memuat FEBRUARI");
  const s1 = panggilan.filter((p) => p.a === "simpanReturBulanan");
  cek("Simpan: mengirim bulan, nama berkas, daftar yang dipratinjau, timpa=false", s1.length === 1 && s1[0].args[1] === "FEBRUARI" && s1[0].args[2] === "retur.xlsx" && s1[0].args[3].length === 5 && s1[0].args[4] === false, JSON.stringify(s1.map((p) => p.args.slice(1, 3).concat(p.args[4]))));
  cek("Sesudah simpan: pratinjau ditutup, pilihan berkas dikosongkan", await js("!document.getElementById('retur-simpan') && document.getElementById('retur-berkas').value === ''"));

  await tungguSampai("/tersimpan di Drive/.test(document.getElementById('toast-container').textContent)", "cadangan otomatis", 80);
  const c1 = panggilan.filter((p) => p.a === "cadangkanReturBulanan");
  cek("Sesudah simpan: cadangan Excel otomatis dikirim untuk bulan itu", c1.length === 1 && c1[0].args[1] === "FEBRUARI" && c1[0].args[2].startsWith("UEsDB"), JSON.stringify(c1.map((p) => [p.args[1], String(p.args[2]).slice(0, 12)])));
  const isiCadangan = await js(`(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Uint8Array.from(atob(${JSON.stringify(c1[0].args[2])}), (c) => c.charCodeAt(0)).buffer); const ws = wb.worksheets[0]; return { judul: ws.getCell('A1').value, isi: ws.rowCount - 3, rek: ws.getCell('G7').value }; })()`);
  cek("  isi cadangan = data tersimpan (judul, 5 baris, nol di depan utuh)", isiCadangan.judul === "DATA RETUR BULAN FEBRUARI 2027" && isiCadangan.isi === 5 && isiCadangan.rek === "00123456789012", JSON.stringify(isiCadangan));

  gagalDrive = true;
  await js("document.getElementById('toast-container').textContent = ''; true");
  await klikTombolTeks("#retur-daftar tbody tr:nth-child(1)", "Cadangkan ke Drive"); await tidur(1500);
  cek("Cadangan gagal: pesan jelas bahwa data tetap tersimpan, tombol pulih", /GAGAL: galat uji drive/.test(await teks("#toast-container")) && /tetap tersimpan/.test(await teks("#toast-container")) && await js("[...document.querySelectorAll('#retur-daftar button')].every((b) => !b.disabled)"), await teks("#toast-container"));
  gagalDrive = false;

  // ---- timpa
  await pilihBerkas({ baris: BERKAS.slice(1, 3), nama: "baru.xlsx" }); await proses();
  cek("Bulan sudah ada: peringatan akan diganti", /sudah ada \(5 baris\)/.test(await teks("#retur-hasil")));
  await klik("#retur-simpan"); await tidur(500);
  cek("Timpa: minta konfirmasi dulu", await dialogTampil() && /akan diganti/.test(await teks("#modal-konfirm-pesan")));
  cek("  bulan tanpa laporan retur: konfirmasi tidak menyebut laporan", !/laporan retur/.test(await teks("#modal-konfirm-pesan")), await teks("#modal-konfirm-pesan"));
  await klik("#modal-konfirm-btn-batal"); await tidur(600);
  cek("  Batal: data lama utuh", simpanan.get("FEBRUARI").baris.length === 5);
  await klik("#retur-simpan"); await tidur(500); await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  Ganti: data diganti (2 baris)", simpanan.get("FEBRUARI").baris.length === 2 && panggilan.filter((p) => p.a === "simpanReturBulanan").pop().args[4] === true);

  // ---- K14: bulan yang laporannya sudah diproses tidak boleh diganti / dihapus (plan-proses-retur 7.7)
  terprosesBulan.set("FEBRUARI", 3);
  await pilihBulan("FEBRUARI"); await pilihBerkas({ baris: BERKAS.slice(0, 2), nama: "k14.xlsx" }); await proses();
  cek("K14 pratinjau: peringatan 'TIDAK DAPAT diganti' menyebut 3 laporan sudah diproses", /TIDAK DAPAT diganti: 3 laporannya sudah diproses/.test(await teks("#retur-hasil")), await teks("#retur-hasil"));
  const simpanSebelum = panggilan.filter((p) => p.a === "simpanReturBulanan").length;
  await js("document.getElementById('toast-container').textContent = ''; true");
  await klik("#retur-simpan"); await tidur(600);
  cek("  klik Simpan: toast merah 'tidak dapat diganti' + arahan ke tab Proses Retur, TANPA dialog dan TANPA permintaan simpan", /tidak dapat diganti: sudah ada 3 laporan/.test(await teks("#toast-container")) && /tab Proses Retur/.test(await teks("#toast-container")) && !(await dialogTampil()) && panggilan.filter((p) => p.a === "simpanReturBulanan").length === simpanSebelum, await teks("#toast-container"));
  // muat ulang daftar lewat penyimpanan bulan lain, agar baris FEBRUARI membawa 'terproses'
  await pilihBulan("JUNI"); await pilihBerkas({ a1: "JUNI", baris: BERKAS.slice(0, 1), nama: "juni.xlsx" }); await proses();
  await klik("#retur-simpan");
  await tungguSampai("/JUNI/.test(document.getElementById('retur-daftar').textContent)", "daftar memuat JUNI");
  await js("document.getElementById('toast-container').textContent = ''; true");
  const hapusSebelum = panggilan.filter((p) => p.a === "hapusReturBulanan").length;
  await klikTombolTeks("#retur-daftar tbody tr:nth-child(1)", "Hapus"); await tidur(600);
  cek("K14 daftar: klik Hapus bulan terproses -> toast 'tidak dapat dihapus', TANPA dialog dan TANPA permintaan hapus", /tidak dapat dihapus: sudah ada 3 laporan/.test(await teks("#toast-container")) && !(await dialogTampil()) && panggilan.filter((p) => p.a === "hapusReturBulanan").length === hapusSebelum && simpanan.has("FEBRUARI"), await teks("#toast-container"));
  terprosesBulan.clear(); simpanan.delete("JUNI");

  // ---- server baru tahu bulan sudah terisi saat menyimpan
  paksaKonfirmasi = true;
  laporanBulan.set("MEI", 2);
  await pilihBulan("MEI"); await pilihBerkas({ a1: "MEI", baris: BERKAS }); await proses();
  await klik("#retur-simpan"); await tidur(900);
  cek("Bulan terisi oleh sesi lain: konfirmasi muncul sesudah server menjawab", await dialogTampil());
  cek("  konfirmasi menyebut laporan retur yang tetap tersimpan", /sudah punya 2 laporan retur; laporan tetap tersimpan/.test(await teks("#modal-konfirm-pesan")), await teks("#modal-konfirm-pesan"));
  await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  setuju: dikirim ulang dengan timpa=true dan tersimpan", simpanan.has("MEI"));
  paksaKonfirmasi = false;

  // ---- lihat, unduh, hapus
  await klikTombolTeks("#retur-daftar tbody tr:nth-child(2)", "Lihat");
  await tungguSampai("/Data tersimpan - MEI/.test(document.getElementById('retur-hasil').textContent)", "lihat MEI");
  cek("Lihat: menampilkan data tersimpan tanpa tombol Simpan", await js("!document.getElementById('retur-simpan') && !!document.getElementById('retur-unduh')"));
  await klik("#retur-unduh");
  await tungguSampai("window.__unduhan.length > 0 && !!window.__namaUnduh", "unduhan", 80);
  const x = await js(`(async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await window.__unduhan.at(-1).arrayBuffer());
    const ws = wb.worksheets[0], p = wb.worksheets[1];
    return { nama: window.__namaUnduh, judul: ws.getCell('A1').value, kepala: ws.getRow(3).values.slice(1), isi: ws.rowCount - 3, rek: ws.getCell('G7').value, tipeRek: typeof ws.getCell('G7').value, nik: ws.getCell('C5').value,
      rumus: ws.getCell('E6').value, warna: ws.getCell('A4').fill.fgColor && ws.getCell('A4').fill.fgColor.argb, lembar2: p && p.name, perlu: p && p.rowCount - 3 }; })()`);
  cek("Excel: nama berkas, judul, dan 11 kolom benar", x.nama === "Data_Retur_MEI_2027.xlsx" && x.judul === "DATA RETUR BULAN MEI 2027" && x.kepala.length === 11 && x.kepala[1] === "NAMA PADA REKENING" && x.isi === 5, JSON.stringify(x));
  cek("Excel: rekening & NIK tetap teks (nol di depan utuh); teks mirip rumus tidak menjadi rumus", x.rek === "00123456789012" && x.tipeRek === "string" && x.nik === "1271000000000001" && x.rumus === "=HYPERLINK(\"x\")", JSON.stringify(x));
  cek("Excel: baris bermasalah diberi warna dan dikumpulkan di lembar 'Perlu Diperbaiki'", x.warna === "FFFEF3C7" && x.lembar2 === "Perlu Diperbaiki" && x.perlu === 2, JSON.stringify(x));

  await klikTombolTeks("#retur-daftar tbody tr:nth-child(2)", "Hapus"); await tidur(500);
  cek("Hapus: minta konfirmasi", await dialogTampil() && /tidak bisa dibatalkan/.test(await teks("#modal-konfirm-pesan")));
  cek("  konfirmasi Hapus menyebut laporan retur yang tetap tersimpan", /sudah punya 2 laporan retur; laporan tetap tersimpan/.test(await teks("#modal-konfirm-pesan")), await teks("#modal-konfirm-pesan"));
  await klik("#modal-konfirm-btn-batal"); await tidur(600);
  cek("  Batal: data tetap", simpanan.has("MEI"));
  await klikTombolTeks("#retur-daftar tbody tr:nth-child(2)", "Hapus"); await tidur(500); await klik("#modal-konfirm-btn-ya"); await tidur(1200);
  cek("  Hapus: data terhapus, daftar diperbarui, tampilan bulan itu ditutup", !simpanan.has("MEI") && !/MEI/.test(await teks("#retur-daftar")) && await js("document.getElementById('retur-hasil').classList.contains('hidden')"));
  await foto("djpm_retur_daftar.png");

  // ---- berkas salah
  const jumlahSebelum = panggilan.filter((p) => p.a === "pratinjauReturBulanan").length;
  for (const [ket, opsi] of [
    ["bukan xlsx", { mentah: "no.rek;nama", nama: "a.csv" }],
    ["judul kolom tidak ada", { judul: ["REKENING", "PEMILIK"], baris: BERKAS }],
    ["rekening kosong di tengah", { baris: [["1", "A"], ["", "BUDI"]] }],
    ["tanpa baris data", { baris: [] }],
  ]) {
    await js("document.getElementById('toast-container').textContent = ''; true");
    await pilihBerkas(opsi); await proses(); await tidur(300);
    cek("Berkas salah (" + ket + "): pesan jelas, tidak dikirim ke server", (await teks("#toast-container")).length > 10 && await js("!document.getElementById('retur-simpan')"), await teks("#toast-container"));
  }
  cek("  tidak ada permintaan pratinjau untuk berkas salah", panggilan.filter((p) => p.a === "pratinjauReturBulanan").length === jumlahSebelum);
  await pilihBerkas({ baris: [[99900000000001, "WARGA DUA"]] }); await proses();
  cek("Rekening berformat angka: tetap diolah dengan peringatan nol di depan", /berformat angka/.test(await teks("#retur-hasil")) && /Cocok 1/.test(await teks("#retur-ringkasan")));

  // ---- temuan review
  const jumlahPratinjau = () => panggilan.filter((p) => p.a === "pratinjauReturBulanan").length;
  const siapkan = async (bulan, opsi) => { await pilihBulan(bulan); await pilihBerkas(opsi); await proses(); };
  const BARIS14 = [["99900000000001", "WARGA DUA"]];

  lambat.set("pratinjauReturBulanan", 1500); gagalAmbil = true;
  await pilihBulan("FEBRUARI"); await pilihBerkas({ baris: BARIS14 }); await klik("#retur-proses"); await tidur(300);
  await klikTombolTeks("#retur-daftar tbody tr:nth-child(1)", "Lihat"); await tidur(2200); gagalAmbil = false;
  cek("Lihat gagal saat Proses masih berjalan: tombol Proses tidak macet", await js("!document.getElementById('retur-proses').disabled"));
  await js("(() => { const b = document.getElementById('retur-proses'); if (b.disabled) pulihkanTombol(b); return true; })()");

  await siapkan("APRIL", { a1: "APRIL", baris: BARIS14 });
  lambat.set("simpanReturBulanan", 1500); await klik("#retur-simpan"); await tidur(300);
  await pilihBerkas({ a1: "JUNI", baris: BARIS14, nama: "lanjut.xlsx" }); await tidur(2200);
  cek("Berkas baru yang dipilih saat penyimpanan berjalan tidak ikut terhapus", await js("(document.getElementById('retur-berkas').files[0] || {}).name === 'lanjut.xlsx'"));

  await siapkan("JUNI", { a1: "JUNI", baris: BARIS14 }); await klik("#retur-simpan"); await tidur(1200);
  cek("Sesudah simpan: pilihan bulan dikosongkan (berkas berikutnya tidak ikut bulan lama)", await js("document.getElementById('retur-bulan').value === ''"));

  laporanBulan.set("FEBRUARI", 3);
  await siapkan("FEBRUARI", { a1: "MARET", baris: BARIS14 }); await klik("#retur-simpan"); await tidur(500);
  cek("Konfirmasi ganti menyebut jumlah laporan retur bulan itu", /sudah punya 3 laporan retur; laporan tetap tersimpan/.test(await teks("#modal-konfirm-pesan")), await teks("#modal-konfirm-pesan"));
  cek("Konfirmasi ganti juga menyebut bulan yang tertulis di berkas bila berbeda", /akan diganti/.test(await teks("#modal-konfirm-pesan")) && /MARET/.test(await teks("#modal-konfirm-pesan")), await teks("#modal-konfirm-pesan"));
  await klik("#modal-konfirm-btn-batal"); await tidur(600);

  await siapkan("MARET", { lembar: [{ nama: "Lama", a1: "APRIL", baris: [["99900000000002", "WARGA TIGA"]] }, { nama: "Baru", a1: "MARET", baris: BARIS14 }] });
  const kirimanLembar = panggilan.filter((p) => p.a === "pratinjauReturBulanan").pop();
  cek("Beberapa lembar: dipakai lembar yang A1-nya sesuai bulan, dan namanya ditampilkan", kirimanLembar.args[2].length === 1 && kirimanLembar.args[2][0].rekening === "99900000000001" && /lembar "Baru"/.test(await teks("#retur-hasil")), JSON.stringify(kirimanLembar.args.slice(1)));

  let sebelum2 = 0;
  const sebelum = jumlahPratinjau(); await js("document.getElementById('toast-container').textContent = ''; true");
  await siapkan("JULI", { lembar: [{ nama: "A", a1: "JULI", baris: BARIS14 }, { nama: "B", a1: "JULI", baris: BARIS14 }] }); await tidur(300);
  cek("Beberapa lembar berisi data yang tidak bisa dibedakan: ditolak, nama lembar disebut", jumlahPratinjau() === sebelum && /"A", "B"/.test(await teks("#toast-container")), await teks("#toast-container"));

  await siapkan("JULI", { lembar: [{ nama: "Kosong", a1: "JULI", baris: [] }, { nama: "Isi", a1: "", baris: BARIS14 }, { nama: "Sembunyi", a1: "JULI", baris: BARIS14.concat(BARIS14), tersembunyi: true }] });
  cek("Lembar kosong & tersembunyi dilewati, lembar berisi data yang dipakai", /Jumlah 1 /.test((await teks("#retur-ringkasan")) || ""), await teks("#retur-ringkasan"));

  await siapkan("JULI", { a1: "JULI", baris: [["9990000000001", "WARGA DUA"]] });
  cek("Rekening bukan 14 digit: diperingatkan", /tidak 14 digit/.test(await teks("#retur-hasil")), await teks("#retur-hasil"));
  await siapkan("JULI", { a1: "JULI", baris: [["9990-0000 000001", "WARGA DUA"]] });
  cek("  rekening 14 digit berpemisah: tanpa peringatan", !/14 digit/.test(await teks("#retur-hasil")));

  lambat.set("daftarReturBulanan", 1500);
  await klik("#tab-tools"); await klik("#tab-retur-kematian"); await tidur(300);
  simpanan.delete("APRIL");
  await klik("#tab-tools"); await klik("#tab-retur-kematian"); await tidur(2200);
  cek("Jawaban daftar yang basi tidak menimpa daftar terbaru", !/APRIL/.test(await teks("#retur-daftar")), await teks("#retur-daftar"));

  cek("Keterangan format sesuai kenyataan (tidak lagi menyebut baris 3)", await js("(() => { const t = document.getElementById('retur-proses').closest('div.bg-slate-50').textContent; return /10 baris pertama/.test(t) && /Pilih bulan di atas/.test(t) && !/baris 3/.test(t); })()"));

  // ---- Reset
  await siapkan("JUNI", { a1: "JUNI", baris: BARIS14 });
  const dataSebelumReset = JSON.stringify([...simpanan.keys()]);
  cek("Reset: tombol ada di samping Proses", await js("!!document.getElementById('retur-reset') && document.getElementById('retur-reset').parentElement === document.getElementById('retur-proses').parentElement"));
  await klik("#retur-reset");
  cek("Reset: pratinjau, berkas, dan bulan dikosongkan; Proses siap dipakai", await js("document.getElementById('retur-hasil').classList.contains('hidden') && !document.getElementById('retur-simpan') && document.getElementById('retur-berkas').value === '' && document.getElementById('retur-bulan').value === '' && !document.getElementById('retur-proses').disabled"));
  cek("  data tersimpan tidak berubah (tidak ada permintaan simpan/hapus)", JSON.stringify([...simpanan.keys()]) === dataSebelumReset);
  await klik("#retur-proses"); await tidur(400);
  cek("  Proses sesudah Reset tanpa berkas: diminta memilih berkas", /Pilih berkas/.test(await teks("#toast-container")) && !(await js("!!document.getElementById('retur-simpan')")));
  await pilihBulan("JUNI"); await pilihBerkas({ a1: "JUNI", baris: BARIS14 });
  lambat.set("pratinjauReturBulanan", 1500); await klik("#retur-proses"); await tidur(300);
  await klik("#retur-reset"); await tidur(2200);
  cek("Reset saat Proses masih berjalan: jawaban yang terlambat tidak memunculkan pratinjau; tombol Proses tidak macet", await js("document.getElementById('retur-hasil').classList.contains('hidden') && !document.getElementById('retur-simpan') && !document.getElementById('retur-proses').disabled"));
  await klik("#retur-daftar tbody tr:nth-child(1) button");
  await tidur(800); await klik("#retur-reset");
  cek("Reset juga menutup tampilan 'Lihat' data tersimpan", await js("document.getElementById('retur-hasil').classList.contains('hidden')"));

  // Reset ditekan SESUDAH Simpan diklik tetapi sebelum server menjawab: permintaan tidak bisa dibatalkan, jadi data tetap
  // tersimpan, cadangan tetap berjalan, dan layar tetap kosong (tidak terisi kembali).
  await siapkan("NOVEMBER", { a1: "NOVEMBER", baris: BARIS14 });
  const cadanganSebelum = panggilan.filter((p) => p.a === "cadangkanReturBulanan").length;
  await js("document.getElementById('toast-container').textContent = ''; true");
  lambat.set("simpanReturBulanan", 1500); await klik("#retur-simpan"); await tidur(300);
  await klik("#retur-reset"); await tidur(2800);
  cek("Reset di tengah penyimpanan: data tetap tersimpan dan pemberitahuan tampil", simpanan.has("NOVEMBER") && /tersimpan/.test(await teks("#toast-container")), await teks("#toast-container"));
  cek("  cadangan Drive tetap dikirim untuk bulan itu, dan daftar tersimpan diperbarui", panggilan.filter((p) => p.a === "cadangkanReturBulanan").length === cadanganSebelum + 1 && /NOVEMBER/.test(await teks("#retur-daftar")));
  cek("  layar tetap kosong dan siap dipakai (tidak terisi kembali)", await js("document.getElementById('retur-hasil').classList.contains('hidden') && document.getElementById('retur-bulan').value === '' && !document.getElementById('retur-proses').disabled"));
  simpanan.delete("NOVEMBER");

  // ---- format tanpa nama bulan di A1: judul di baris 1, data mulai baris 2
  const FORMAT_BARU = [{ nama: "Sheet1", barisJudul: 1, baris: [["99900000000001", "WARGA DUA"], ["10302030019234", "BANK SUMUT"]] }];
  await pilihBulan(""); sebelum2 = jumlahPratinjau(); await js("document.getElementById('toast-container').textContent = ''; true");
  await pilihBerkas({ lembar: FORMAT_BARU }); await proses(); await tidur(300);
  cek("Tanpa bulan di A1 dan bulan belum dipilih: diminta memilih bulan, tidak dikirim ke server", /Pilih bulan/.test(await teks("#toast-container")) && jumlahPratinjau() === sebelum2, await teks("#toast-container"));
  await pilihBulan("AGUSTUS"); await proses();
  cek("Setelah bulan dipilih: berkas judul-di-baris-1 terbaca (2 baris), tanpa peringatan bulan berbeda", /Jumlah 2 /.test(await teks("#retur-ringkasan")) && !/tertulis bulan/.test(await teks("#retur-hasil")), await teks("#retur-ringkasan"));
  await klik("#retur-simpan"); await tungguSampai("/AGUSTUS/.test(document.getElementById('retur-daftar').textContent)", "AGUSTUS tersimpan");
  cek("  disimpan tanpa konfirmasi 'bulan berbeda' sebagai AGUSTUS", simpanan.has("AGUSTUS") && !(await dialogTampil()));
  simpanan.delete("AGUSTUS");

  gagalDaftar = true;
  await klik("#tab-tools"); await klik("#tab-retur-kematian"); await tidur(900);
  cek("Daftar gagal dimuat: pesan tampil, layar tidak rusak", /galat uji daftar/.test(await teks("#retur-daftar")));
  gagalDaftar = false;
  await klik("#tab-tools"); await klik("#tab-retur-kematian"); await tidur(900);
  cek("Buka ulang Retur: tidak membangun layar dua kali", (await js("document.querySelectorAll('#retur-proses').length")) === 1);

  await kirim("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  await pilihBerkas({ baris: BERKAS }); await proses();
  cek("Ponsel 375px: halaman tidak melebar (tabel digulir di dalam kotaknya)", await js("document.documentElement.scrollWidth <= window.innerWidth + 1"), await js("document.documentElement.scrollWidth + ' > ' + window.innerWidth"));
  await foto("djpm_retur_hp.png");
  await kirim("Emulation.clearDeviceMetricsOverride");

  // ---- Keluar akun (tombol Keluar TIDAK memuat ulang halaman) di tengah penyimpanan: isi berkas bank tidak boleh tersisa di DOM,
  // dan jawaban/cadangan yang datang sesudahnya tidak memberi pesan ke pengguna berikutnya.
  await siapkan("OKTOBER", { a1: "OKTOBER", baris: BARIS14 });
  const cadanganSebelumKeluar = panggilan.filter((p) => p.a === "cadangkanReturBulanan").length;
  await js("document.getElementById('toast-container').textContent = ''; window.__sesiUji = JSON.stringify(dataPengguna); true");
  lambat.set("simpanReturBulanan", 1500); await klik("#retur-simpan"); await tidur(300);
  await js("dataPengguna = { username: '', role: '', kecamatan: '', token: '', userId: '', kelurahanTerkunci: '' }; document.documentElement.classList.remove('is-logged-in', 'role-utama'); true");
  await tidur(2800);
  cek("Keluar akun di tengah penyimpanan: isi Import Excel dikosongkan (tak ada nama/rekening di DOM), panel tertutup",
    await js("(() => { const w = document.getElementById('retur-isi-import'); return !!w && w.childElementCount === 0 && !/WARGA|9990/.test(w.textContent) && !document.getElementById('retur-proses') && document.getElementById('panel-retur-kematian').classList.contains('hidden'); })()"));
  cek("  penyimpanan yang telanjur terkirim tetap tersimpan di server, tetapi tanpa pesan ke layar dan tanpa cadangan susulan",
    simpanan.has("OKTOBER") && !/tersimpan|GAGAL/.test(await teks("#toast-container")) && panggilan.filter((p) => p.a === "cadangkanReturBulanan").length === cadanganSebelumKeluar, await teks("#toast-container"));
  simpanan.delete("OKTOBER");
  await js("dataPengguna = JSON.parse(window.__sesiUji); document.documentElement.classList.add('is-logged-in', 'role-utama'); true");
  await tidur(300);
  await klik("#tab-retur-kematian"); await tidur(1200);
  cek("Masuk lagi: layar Import Excel dibangun ulang (satu kali) dan daftar tersimpan dimuat", (await js("document.querySelectorAll('#retur-proses').length")) === 1 && await js("!!document.querySelector('#retur-daftar table') && document.getElementById('retur-bulan').value === ''"));

  cek("Tidak ada galat JavaScript", galatJs.length === 0, JSON.stringify(galatJs));
} catch (e) {
  cek("uji berjalan sampai selesai", false, e.message);
} finally {
  chrome.kill();
  console.log(gagal === 0 ? "SEMUA LULUS" : gagal + " GAGAL");
  process.exit(gagal === 0 ? 0 : 1);
}
