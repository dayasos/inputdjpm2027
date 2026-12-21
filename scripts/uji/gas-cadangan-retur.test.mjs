// gas/cadangan-retur/Kode.gs (proyek tersendiri) dijalankan dengan DriveApp tiruan. Jalankan: node --test scripts/uji/gas-cadangan-retur.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { muatServer } from "./_harness-server.mjs";

const sumber = fs.readFileSync(new URL("../../gas/cadangan-retur/Kode.gs", import.meta.url), "utf8");
const NAMA = "Data_Retur_FEBRUARI_2027.xlsx";

function muat({ akses = "PRIVATE", gagalBuat = false, rahasia = null } = {}) {
  const berkas = [];
  const jejak = [];
  const folder = {
    getSharingAccess: () => akses,
    getFilesByName: (n) => { const l = berkas.filter((f) => f.nama === n && !f.sampah); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
    createFile: (blob) => {
      if (gagalBuat) throw new Error("Drive penuh");
      const f = { nama: blob.nama, isi: blob.isi, sampah: false, setTrashed(v) { this.sampah = v; jejak.push("buang " + this.isi); } };
      berkas.push(f); jejak.push("buat " + blob.isi); return f;
    },
  };
  const ctx = vm.createContext({
    DriveApp: { getFolderById: (id) => { jejak.push("folder " + id); return folder; }, Access: { ANYONE: "ANYONE", ANYONE_WITH_LINK: "ANYONE_WITH_LINK", PRIVATE: "PRIVATE" } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => rahasia }) },
    ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: "JSON" } },
    LockService: { getScriptLock: () => ({ waitLock: () => jejak.push("kunci"), releaseLock: () => jejak.push("lepas") }) },
    Utilities: { base64Decode: (s) => s, newBlob: (isi, _mime, nama) => ({ isi, nama }) },
  });
  vm.runInContext(sumber, ctx);
  return { simpan: (k) => ctx.simpanCadanganRetur_(k), post: (b) => ctx.doPost({ postData: { contents: JSON.stringify(b) } }), berkas, jejak };
}

test("satu berkas per bulan di folder yang ditentukan; simpan ulang mengganti, yang lama dibuang SESUDAH yang baru ada", () => {
  const g = muat();
  assert.equal(g.simpan({ namaBerkas: NAMA, dataBase64: "A" }).sukses, true);
  assert.equal(g.simpan({ namaBerkas: "Data_Retur_MARET_2027.xlsx", dataBase64: "M" }).sukses, true);
  assert.equal(g.simpan({ namaBerkas: NAMA, dataBase64: "B" }).sukses, true);
  assert.deepEqual(g.berkas.filter((f) => !f.sampah).map((f) => f.isi).sort(), ["B", "M"]);
  assert.ok(g.jejak.includes("folder 1GdzJJtuIoVnWH9f0MLMV5mcDVur6IBQb"));
  assert.ok(g.jejak.indexOf("buat B") < g.jejak.indexOf("buang A"));
});

test("folder terbuka untuk siapa saja, nama tak dikenal, atau isi kosong: tidak menulis apa pun", () => {
  for (const akses of ["ANYONE", "ANYONE_WITH_LINK"]) {
    const g = muat({ akses });
    assert.match(g.simpan({ namaBerkas: NAMA, dataBase64: "A" }).pesan, /terbuka/);
    assert.equal(g.berkas.length, 0);
  }
  const g = muat();
  for (const k of [{ namaBerkas: "lain.xlsx", dataBase64: "A" }, { namaBerkas: "../" + NAMA, dataBase64: "A" }, { namaBerkas: NAMA, dataBase64: "" }, { namaBerkas: NAMA, dataBase64: "A".repeat(4 * 1024 * 1024 + 1) }]) {
    assert.equal(g.simpan(k).sukses, false, k.namaBerkas);
  }
  assert.equal(g.berkas.length, 0);
});

test("gagal membuat berkas baru: cadangan lama tetap ada dan kunci dilepas", () => {
  const g = muat({ gagalBuat: true });
  g.berkas.push({ nama: NAMA, isi: "LAMA", sampah: false, setTrashed() { this.sampah = true; } });
  assert.throws(() => g.simpan({ namaBerkas: NAMA, dataBase64: "A" }), /Drive penuh/);
  assert.equal(g.berkas[0].sampah, false);
  assert.equal(g.jejak.at(-1), "lepas");
});

test("doPost: tanpa kata sandi yang benar (atau sebelum siapkan()) ditolak; aksi lain ditolak", () => {
  const kirim = (rahasiaTersimpan, args, action = "simpanCadanganRetur") => {
    const g = muat({ rahasia: rahasiaTersimpan });
    const h = JSON.parse(g.post({ action, args }));
    return [h, g.berkas.length];
  };
  const isi = { namaBerkas: NAMA, dataBase64: "A" };
  assert.deepEqual(kirim("benar", ["benar", isi]), [{ sukses: true }, 1]);
  for (const [simpan, args] of [["benar", ["salah", isi]], ["benar", [undefined, isi]], [null, [null, isi]], [null, ["", isi]]]) {
    const [h, n] = kirim(simpan, args);
    assert.equal(h.sukses, false);
    assert.equal(n, 0);
  }
  assert.match(kirim("benar", ["benar", isi], "hapusFolderDrive")[0].pesan, /tidak dikenali/);
});

test("server: alamat & kata sandi cadangan terpisah dari skrip unggah berkas; belum diisi = pesan jelas tanpa memanggil apa pun", async () => {
  const S = await muatServer("supabase/functions/api/_shared/gasDrive.ts");
  const env = { GAS_DRIVE_URL: "https://lama", GAS_ADMIN_SECRET: "a" };
  const panggilan = [];
  const asliFetch = globalThis.fetch, asliDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (k) => env[k] } };
  globalThis.fetch = async (url, init) => { panggilan.push([url, JSON.parse(init.body)]); return new Response('{"sukses":true}'); };
  try {
    assert.match((await S.panggilGasCadangan({ namaBerkas: NAMA, dataBase64: "A" })).pesan, /GAS_CADANGAN_URL/);
    assert.equal(panggilan.length, 0);
    Object.assign(env, { GAS_CADANGAN_URL: "https://baru", GAS_CADANGAN_SECRET: "r" });
    assert.equal((await S.panggilGasCadangan({ namaBerkas: NAMA, dataBase64: "A" })).sukses, true);
    assert.deepEqual(panggilan, [["https://baru", { action: "simpanCadanganRetur", args: ["r", { namaBerkas: NAMA, dataBase64: "A" }] }]]);
  } finally {
    globalThis.fetch = asliFetch;
    globalThis.Deno = asliDeno;
  }
});
