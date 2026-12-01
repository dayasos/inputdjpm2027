// Periode input DITUTUP: data Berkas Tidak Lengkap masih bisa diperbaiki sampai batasnya (plans/plan-perbaikan-btl-setelah-tutup.md).
// Uji MANUAL di Chrome sungguhan, server TIRUAN.
// Jalankan:  node scripts/uji/layar/perbaikan-btl-tutup.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9343;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,900", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = [];

let sumber = "MASTER";
let detail = null;
let nomorBaris = 500;
const panggilanUnggah = [];
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

function buatDetail({ status, batas = "" }) {
  const d = new Array(60).fill("");
  Object.assign(d, { 0: 1, 1: "SITI AMINAH", 2: "1271010101900001", 3: "PEREMPUAN", 4: "MEDAN", 5: "04-02-1989", 6: "JL X NO 1", 7: "BILAL JENAZAH", 8: "MASJID AL IKHLAS", 9: "JL. MARELAN RAYA NO 5",
    10: "MEDAN MARELAN", 11: "RUGEMUK", 12: "SITI AMINAH", 13: "12345678901234", 14: "SUMUT", 15: "0812345678", 16: "YA",
    32: status, 33: status === "Berkas Tidak Lengkap" ? "BERKAS PENDUKUNG HANYA KARTU KELUARGA" : "", 34: "01-12-2026 08:00", 35: "ADMIN", 36: batas, 51: false });
  return d;
}
const statusPeriode = () => ({ sukses: true, ditutup: true, sumber, nilai: "TUTUP", waktuServer: new Date().toISOString(), jadwalTutup: null, jadwalBuka: null, pesan: null,
  terakhirUbah: { waktu: "04-12-2026 23:59", username: "SISTEM (TIMER)" } });
function jawab(aksi, args) {
  if (aksi === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: "KECAMATAN", kecamatan: "MEDAN MARELAN", userId: "MEDAN MARELAN", inputDitutup: true, profileBelumDiisi: false, profil: { namaLengkap: "PETUGAS UJI", nomorHp: "0800", jabatan: "X" } };
  if (aksi === "getMasterLayanan") return { kecamatan: ["BILAL JENAZAH"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (aksi === "statusInputKecKem" || aksi === "ambilStatusPeriode" || aksi === "ambilStatusDetailSetelan") return statusPeriode();
  if (aksi === "ambilDetailPenerimaPerBaris") return { sukses: true, dataLengkap: detail };
  if (aksi === "ambilRiwayatEdit") return { sukses: true, riwayat: [] };
  if (aksi === "mulaiUnggahBerkas") { panggilanUnggah.push(args); return { sukses: false, pesan: "DITOLAK UJI" }; }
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
const foto = async (nama) => kirim("Page.captureScreenshot", { format: "png" }).then((s) => fs.writeFileSync(path.join(os.tmpdir(), nama), Buffer.from(s.result.data, "base64")));

async function masuk() {
  await kirim("Page.navigate", { url: BASE + "/" });
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap");
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: 'KECAMATAN', kecamatan: 'MEDAN MARELAN', userId: 'MEDAN MARELAN', namaLengkap: 'PETUGAS UJI', inputDitutup: true })); true`);
  await kirim("Page.reload");
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap setelah muat ulang");
  await tungguSampai("document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima", 60);
  await tungguSampai("typeof inputDitutupGlobal !== 'undefined' && inputDitutupGlobal === true", "layar terkunci (periode ditutup)", 80);
}
async function tutupModalTutup() {
  await js("(() => { const m = document.getElementById('modal-notif-tutup'); if (m && !m.classList.contains('hidden')) m.classList.add('hidden'); return true; })()");
}
async function bukaDetail(opsi) {
  detail = buatDetail(opsi);
  await js("window.tampilkanDetailKeModalOnDemand(" + (++nomorBaris) + "); true");
  await tungguSampai("!document.getElementById('modal-detail-penerima').classList.contains('hidden') && /SITI AMINAH/.test(document.getElementById('isi-konten-detail').textContent)", "detail termuat");
  await tidur(200);
  return await js(`(() => {
    const isi = document.getElementById('isi-konten-detail');
    const e = document.getElementById('btn-edit-detail');
    return { edit: !!e && !e.classList.contains('hidden'), teks: isi.textContent.replace(/\\s+/g, ' '), biru: !!isi.querySelector('.bg-sky-50.border-sky-200.rounded-xl'), kuning: /Data ini tidak dapat diubah karena periode input tahun 2027 sudah berakhir/.test(isi.textContent) };
  })()`);
}
async function tutupDetail() { await js("document.getElementById('modal-detail-penerima').classList.add('hidden'); true"); }

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("Network.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*api/gas*" }] });
  await masuk();
  await tungguSampai("!!window.djpmPerbaikanBtlTerbuka && !!document.getElementById('banner-tutup-btl')", "modul perbaikan BTL termuat");
  await tidur(2500);   // sinkron status periode (jeda acak 0,25-1,5 dtk)

  // 1. Banner & modal penutupan
  const b = await js("(() => { const p = document.getElementById('banner-tutup-btl'); const bn = document.getElementById('banner-tutup'); return { banner: !bn.classList.contains('hidden'), tampil: !p.classList.contains('hidden'), teks: p.textContent, lama: /Anda hanya bisa melihat data/.test(bn.textContent) }; })()");
  cek("Banner 'ditutup' tetap tampil + teks lama utuh + kalimat perbaikan BTL sampai 11 Des", b.banner && b.lama && b.tampil && b.teks === "Data Berkas Tidak Lengkap masih dapat diperbaiki sampai Jum'at, 11 Desember 2026 pukul 23.59 WIB.", JSON.stringify(b));
  const m = await js("(() => { const li = document.getElementById('notif-tutup-btl'); const sp = [...document.querySelectorAll('#modal-notif-tutup li span')].map((s) => s.textContent.trim()); return { tampil: !!li && !li.classList.contains('hidden'), sp }; })()");
  cek("Jendela 'periode ditutup': butir ✓ perbaikan BTL tampil, '✗ Mengedit data lain' (bukan 'data yang sudah ada')",
    m.tampil && m.sp.includes("Memperbaiki data Berkas Tidak Lengkap sampai Jum'at, 11 Desember 2026 pukul 23.59 WIB") && m.sp.includes("Mengedit data lain") && !m.sp.includes("Mengedit data yang sudah ada") && m.sp.includes("Menambah data baru"), JSON.stringify(m));
  await js("document.getElementById('modal-notif-tutup').classList.remove('hidden'); true");
  await foto("djpm_btl_tutup_modal.png");
  await tutupModalTutup();
  cek("Tab Input tetap tersembunyi (input data baru tertutup)", await js("document.getElementById('tab-input').classList.contains('hidden')"));

  // 2. Detail
  let k = await bukaDetail({ status: "Berkas Tidak Lengkap", batas: "11-12-2026" });
  cek("Detail BTL (batas 11-12-2026): tombol Edit tampil + kotak biru 'masih bisa diperbaiki sampai Jum'at, 11 Desember 2026'", k.edit && k.biru && !k.kuning && /masih bisa diperbaiki sampai Jum'at, 11 Desember 2026 pukul 23\.59 WIB/.test(k.teks), JSON.stringify(k).slice(0, 300));
  await foto("djpm_btl_tutup_detail.png");
  // Tombol Edit membuka formulir edit.
  await js("document.getElementById('btn-edit-detail').click(); true");
  cek("Klik Edit membuka formulir edit (tombol Simpan Perubahan tampil, isian No. Kontak bisa diisi)",
    await js("!!document.getElementById('btn-simpan-edit') && !document.getElementById('btn-simpan-edit').classList.contains('hidden') && !!document.getElementById('edit-15') && !document.getElementById('edit-15').disabled"));
  await tutupDetail();
  k = await bukaDetail({ status: "Berkas Tidak Lengkap", batas: "2026-12-11" });
  cek("Detail BTL dgn batas format YYYY-MM-DD juga terbuka", k.edit && k.biru, JSON.stringify(k).slice(0, 200));
  await tutupDetail();
  k = await bukaDetail({ status: "Memenuhi Syarat" });
  cek("Detail Memenuhi Syarat: TANPA tombol Edit, kotak kuning lama kata per kata", !k.edit && k.kuning && !k.biru, JSON.stringify(k).slice(0, 200));
  await tutupDetail();
  k = await bukaDetail({ status: "Proses Verifikasi" });
  cek("Detail Proses Verifikasi: TANPA tombol Edit, kotak kuning lama", !k.edit && k.kuning && !k.biru);
  await tutupDetail();
  k = await bukaDetail({ status: "Berkas Tidak Lengkap", batas: "30-11-2026" });
  cek("Detail BTL yang batasnya SUDAH lewat: TANPA tombol Edit, kotak kuning lama", !k.edit && k.kuning && !k.biru);
  await tutupDetail();

  // 3. Unggah saat edit mengirim id data; input baru tidak.
  await js("window.unggahBerkasDenganIzin({ idPenerima: 7777, nama: 'X' }, {}); window.unggahBerkasDenganIzin({ nama: 'BARU' }, {}); true");
  await tungguSampai("true", "x"); await tidur(800);
  cek("Unggah saat edit mengirim id data ke mulaiUnggahBerkas; unggah input baru hanya token", panggilanUnggah.length === 2 && panggilanUnggah.some((a) => a.length === 2 && a[1] === 7777) && panggilanUnggah.some((a) => a.length === 1), JSON.stringify(panggilanUnggah));

  // 4. Tampilan HP 390px
  await kirim("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  k = await bukaDetail({ status: "Berkas Tidak Lengkap", batas: "11-12-2026" });
  const lebar = await js("document.documentElement.scrollWidth <= window.innerWidth + 1");
  cek("HP 390px: kotak biru & tombol Edit tampil, tanpa gulir samping", k.edit && k.biru && lebar);
  await foto("djpm_btl_tutup_detail_hp.png");
  await tutupDetail();
  await kirim("Emulation.clearDeviceMetricsOverride");

  // 5. Akun ditutup KHUSUS: tidak ada pengecualian di layar.
  sumber = "KHUSUS";
  await js("window.dispatchEvent(new Event('online')); true");
  await js("document.dispatchEvent(new Event('visibilitychange')); true");
  await tidur(500);
  // Paksa sinkron ulang (lewati jeda 20 dtk): panggil lewat terapkanHakAkses (pemicu resmi).
  await js("terapkanHakAkses(dataPengguna.role, dataPengguna.kecamatan, true); true");
  await tungguSampai("document.getElementById('banner-tutup-btl').classList.contains('hidden')", "status KHUSUS diterapkan", 40);
  k = await bukaDetail({ status: "Berkas Tidak Lengkap", batas: "11-12-2026" });
  cek("Akun tutup KHUSUS: BTL pun tanpa tombol Edit; banner & butir modal perbaikan BTL disembunyikan; teks 'Mengedit data yang sudah ada' kembali",
    !k.edit && !k.biru && (await js("document.getElementById('notif-tutup-btl').classList.contains('hidden') && [...document.querySelectorAll('#modal-notif-tutup li span')].some((s) => s.textContent.trim() === 'Mengedit data yang sudah ada')")), JSON.stringify(k).slice(0, 200));

  cek("Tidak ada galat JavaScript selama pengujian", galatJs.length === 0, galatJs.slice(0, 3).join(" | "));
} catch (err) { console.log("GALAT HARNESS: " + err.message); gagal++; }
finally { try { ws && ws.close(); } catch { /* abaikan */ } chrome.kill(); await tidur(500); try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* abaikan */ } }
console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
