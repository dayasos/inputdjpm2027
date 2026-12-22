// Detail > Edit Data: NIK wajib 16 digit angka dan Nomor Rekening 14 digit angka bila DIUBAH (server TIRUAN). Latar: NIK sempat menjadi 17 digit lewat Edit.
// Uji MANUAL di Chrome sungguhan (BUKAN bagian dari "npm run uji:*").
// Jalankan:  node scripts/uji/layar/edit-format-nik-rekening.mjs
// Syarat: Chrome terpasang (atau CHROME_PATH), dan server lokal berjalan:  npx vite --port 3123 --strictPort
// Aman: tidak ada permintaan ke server asli (jaringan dicegat), WebSocket realtime dimatikan.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.env.BASE_URL || "http://localhost:3123";
const PORT = 9357;
const profil = fs.mkdtempSync(path.join(os.tmpdir(), "djpm-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, "--window-size=1100,900", "about:blank"], { stdio: "ignore" });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, id = 0; const tunggu = new Map(); const galatJs = []; const panggilan = [];

let peran = "GURU MAGHRIB MENGAJI";
let detail = null;           // dataLengkap yang dikembalikan server tiruan
let nomorBaris = 100;        // nomor baris berbeda tiap skenario: jawaban detail di-cache klien 2 menit per nomor baris
const CORS = [{ name: "Access-Control-Allow-Origin", value: "*" }, { name: "Access-Control-Allow-Headers", value: "*" }, { name: "Access-Control-Allow-Methods", value: "*" }];

// Indeks dataLengkap: 0 no, 1 nama, 2 nik, 3 jk, 4 tempat lahir, 5 tgl lahir, 6 alamat, 7 layanan, 8 tempat tugas, 9 alamat tugas, 10 kecamatan,
// 11 kelurahan, 12 nama rek, 13 no rek, 14 kantor, 15 kontak, 16 bpjs, 31 koordinat, 32 status, 51 milik sendiri (MUI).
function buatDetail({ layanan = "GURU MAGHRIB MENGAJI", tempat = "RUMAH", alamat = "JL. MARELAN RAYA NO 5", status = "Memenuhi Syarat", nik = "9990000000000001", rek = "99900000000001" } = {}) {
  const d = new Array(60).fill("");
  Object.assign(d, { 0: 1, 1: "WARGA SATU", 2: nik, 3: "PEREMPUAN", 4: "MEDAN", 5: "04-02-1989", 6: "JL X NO 1", 7: layanan, 8: tempat, 9: alamat,
    10: "MEDAN MARELAN", 11: "RUGEMUK", 12: "WARGA SATU", 13: rek, 14: "SUMUT", 15: "0812345678", 16: "YA",
    31: "https://www.google.com/maps?q=3.595200,98.672200", 32: status, 51: false });
  return d;
}
function jawab(aksi, args) {
  if (aksi === "pulihkanSesi") return { sukses: true, token: "TOKEN-UJI", username: "petugas", role: peran, kecamatan: "MEDAN MARELAN", userId: "", profileBelumDiisi: false, profil: { namaLengkap: "PETUGAS UJI", nomorHp: "0800", jabatan: "X" } };
  if (aksi === "getMasterLayanan") return { kecamatan: ["IMAM MASJID"], kemenag: ["GURU MAGHRIB MENGAJI"] };
  if (aksi === "ambilDetailPenerimaPerBaris") return { sukses: true, dataLengkap: detail };
  if (aksi === "ambilRiwayatEdit") return { sukses: true, riwayat: [] };
  if (aksi === "editDataPenerima") { panggilan.push({ aksi, args }); return { sukses: true, pesan: "Data berhasil diperbarui (1 kolom diubah).", berkasDiubah: 0 }; }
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
  await js(`sessionStorage.setItem('dana_jasa_sesi', JSON.stringify({ token: 'TOKEN-UJI', username: 'petugas', role: ${JSON.stringify(peranBaru)}, kecamatan: 'MEDAN MARELAN', userId: '', namaLengkap: 'PETUGAS UJI' })); true`);
  await kirim("Page.reload");
  await tungguSampai("!!document.getElementById('tab-rekap') && document.readyState==='complete'", "halaman siap setelah muat ulang");
  await tungguSampai("document.getElementById('modal-login') && document.getElementById('modal-login').classList.contains('hidden')", "sesi tiruan diterima", 60);
}
// Buka detail baris 1 lalu (bila tombol ada) masuk mode edit. Mengembalikan keadaan kolom Alamat Tugas.
async function bukaEdit(peranBaru, opsiDetail, { ditutup = false } = {}) {
  await masuk(peranBaru);
  detail = buatDetail(opsiDetail);
  await js(`inputDitutupGlobal = ${ditutup ? "true" : "false"}; true`);
  await js("window.tampilkanDetailKeModalOnDemand(" + (++nomorBaris) + "); true");
  await tungguSampai("!document.getElementById('modal-detail-penerima').classList.contains('hidden') && /WARGA SATU/.test(document.getElementById('isi-konten-detail').textContent)", "detail termuat");
  const adaTombol = await js("!document.getElementById('btn-edit-detail').classList.contains('hidden')");
  if (!adaTombol) return { adaTombol };
  await js("document.getElementById('btn-edit-detail').click(); true");
  await tungguSampai("!!document.getElementById('edit-1')", "mode edit aktif");
  return await js(`(() => { const e = document.getElementById('edit-9'); return {
    adaTombol: true, adaKolom: !!e, nilai: e ? e.value : null, bolehDiketik: !!e && !e.disabled && !e.readOnly,
    catatanTautan: /Alamat Tugas masih berupa tautan/.test(document.getElementById('isi-konten-detail').textContent) }; })()`);
}

try {
  await sambung();
  await kirim("Runtime.enable"); await kirim("Page.enable"); await kirim("Network.enable");
  await kirim("Fetch.enable", { patterns: [{ urlPattern: "*supabase.co*" }, { urlPattern: "*api/gas*" }] });

  const isi = (idKolom, nilai) => js(`(() => { const e = document.getElementById(${JSON.stringify(idKolom)}); e.value = ${JSON.stringify(nilai)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const simpan = async () => { panggilan.length = 0; await js("document.querySelectorAll('#toast-container > *').forEach((t) => t.remove()); document.getElementById('btn-simpan-edit').click(); true"); await tidur(900); };
  const toast = () => js("(document.getElementById('toast-container') || { textContent: '' }).textContent");
  const kirimanTeks = () => (panggilan[0] && panggilan[0].args && panggilan[0].args[2] && panggilan[0].args[2].teks) || null;

  for (const peranUji of ["UTAMA", "KECAMATAN"]) {
    await bukaEdit(peranUji, {});
    cek(`[${peranUji}] kotak NIK dibatasi 16 karakter dan kotak Nomor Rekening 14 karakter`, await js("document.getElementById('edit-2').maxLength === 16 && document.getElementById('edit-13').maxLength === 14"));

    for (const [nama, nilai] of [["17 digit", "99900000000000012"], ["15 digit", "999000000000001"], ["berisi huruf", "99900000000000AB"], ["dikosongkan", ""]]) {
      await isi("edit-2", nilai); await simpan();
      cek(`[${peranUji}] NIK ${nama} ditolak di layar: tidak dikirim ke server, pesan tampil, kotak NIK difokuskan`,
        panggilan.length === 0 && /NIK harus 16 digit angka/.test(await toast()) && (await js("document.activeElement && document.activeElement.id")) === "edit-2", JSON.stringify({ n: panggilan.length, t: await toast() }));
      await isi("edit-2", "9990000000000001");   // kembalikan
    }
    for (const [nama, nilai] of [["13 digit", "9990000000001"], ["15 digit", "999000000000011"], ["berisi huruf", "9990000000000A"], ["dikosongkan", ""]]) {
      await isi("edit-13", nilai); await simpan();
      cek(`[${peranUji}] rekening ${nama} ditolak di layar: tidak dikirim ke server, pesan tampil, kotak rekening difokuskan`,
        panggilan.length === 0 && /Nomor rekening harus 14 digit angka/.test(await toast()) && (await js("document.activeElement && document.activeElement.id")) === "edit-13", JSON.stringify({ n: panggilan.length, t: await toast() }));
      await isi("edit-13", "99900000000001");
    }
  }

  // NIK dan rekening benar: dikirim, dan HANYA kolom yang berubah
  await bukaEdit("UTAMA", {});
  await isi("edit-2", "9990000000000002"); await isi("edit-13", "99900000000002"); await simpan();
  let teks = kirimanTeks();
  cek("NIK 16 digit + rekening 14 digit yang benar: dikirim, tepat dua kolom (2 dan 13)", !!teks && Object.keys(teks).sort().join(",") === "13,2" && teks[2] === "9990000000000002" && teks[13] === "99900000000002", JSON.stringify(panggilan[0]));

  // Data warisan salah (NIK 17 digit, rekening pendek): mengubah kolom lain TIDAK terhalang; hanya kolom yang berubah dikirim
  await bukaEdit("UTAMA", {});    // (muat ulang tampilan bersih)
  detail = buatDetail({ nik: "99900000000000012", rek: "123" });
  await js("window.tampilkanDetailKeModalOnDemand(" + (++nomorBaris) + "); true");
  await tungguSampai("!document.getElementById('modal-detail-penerima').classList.contains('hidden') && /WARGA SATU/.test(document.getElementById('isi-konten-detail').textContent)", "detail warisan termuat");
  await js("document.getElementById('btn-edit-detail').click(); true");
  await tungguSampai("!!document.getElementById('edit-1')", "mode edit (data warisan)");
  cek("Data warisan: kotak NIK memuat 17 digit apa adanya (bisa dilihat dan diperbaiki)", (await js("document.getElementById('edit-2').value")) === "99900000000000012");
  await isi("edit-1", "warga satu baru"); await simpan();
  teks = kirimanTeks();
  cek("Data warisan salah: mengubah NAMA saja tetap terkirim (hanya kolom 1), tidak terhalang NIK/rekening lama", !!teks && Object.keys(teks).join(",") === "1", JSON.stringify(panggilan[0]));
  await js("document.getElementById('btn-edit-detail') && document.getElementById('btn-edit-detail').click(); true").catch(() => {});
  await isi("edit-2", "9990000000000001"); await simpan();
  teks = kirimanTeks();
  cek("Data warisan: NIK 17 digit diperbaiki menjadi 16 digit lewat Edit -> terkirim", !!teks && teks[2] === "9990000000000001", JSON.stringify(panggilan[0]));

  cek("Tidak ada galat JavaScript selama pengujian", galatJs.length === 0, galatJs.slice(0, 3).join(" | "));
} catch (err) { console.log("GALAT HARNESS: " + err.message); gagal++; }
finally { try { ws && ws.close(); } catch { /* abaikan */ } chrome.kill(); await tidur(500); try { fs.rmSync(profil, { recursive: true, force: true }); } catch { /* abaikan */ } }
console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
