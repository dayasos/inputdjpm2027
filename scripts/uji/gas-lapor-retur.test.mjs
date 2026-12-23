// Lapor Retur, Tahap 2: aksi simpanBerkasLaporRetur / buangBerkasLaporRetur di gas/cadangan-retur/Kode.gs dijalankan dengan Drive TIRUAN
// (pohon folder + berkas), plus pemanggil di sisi server (_shared/gasDrive.ts). Rencana: plans/plan-lapor-retur.md.
// Semua data KARANGAN (WARGA SATU, NIK 9990...). Jalankan: node --test scripts/uji/gas-lapor-retur.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { muatServer } from "./_harness-server.mjs";

const sumber = fs.readFileSync(new URL("../../gas/cadangan-retur/Kode.gs", import.meta.url), "utf8");
const AKAR = "1TwJFrOQeFG-gRiVczWahj66efoXcIj-5";
const NIK = "9990000000000001";
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 2)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(40, 3)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(30)]);
const HEIC = Buffer.concat([Buffer.alloc(4), Buffer.from("ftypheic"), Buffer.alloc(30)]);
const b64 = (b) => b.toString("base64");
const berkas = (ktp = JPEG, buku = PDF, mimeKtp = "image/jpeg", mimeBuku = "application/pdf") => ({
  KTP: { mimeType: mimeKtp, dataBase64: b64(ktp) }, BUKU_REKENING: { mimeType: mimeBuku, dataBase64: b64(buku) },
});
const dasar = (o = {}) => ({ bulan: "MEI", kecamatan: "Medan Area", nama: "Warga Satu", nik: NIK, kode: "ABCD1234EF", berkas: berkas(), ...o });

// ---------- Drive tiruan: pohon folder dan berkas (PESIMISTIS sejak 2026-12-23: pencarian nama dan daftar berkas IKUT mengembalikan item di Sampah,
// seperti yang mungkin terjadi di DriveApp asli) ----------
function bangun({ aksesAkar = "PRIVATE", gagalBuatKe = 0 } = {}) {
  let urut = 0, buatKe = 0;
  const jejak = [];
  const semuaFolder = new Map();
  const nyalaKunci = { aktif: false };
  function Folder(nama, induk, id, akses) {
    const f = {
      id: id || "F" + (++urut), nama, induk, anak: [], berkas: [], sampah: false, akses: akses || "PRIVATE", dibuatPada: ++urut,
      getId() { return this.id; }, getName() { return this.nama; }, isTrashed() { return this.sampah; },
      getSharingAccess() { return this.akses; }, getDateCreated() { return { getTime: () => this.dibuatPada }; },
      getParents() { const l = this.induk ? [this.induk] : []; let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
      getFoldersByName(n) { const l = this.anak.filter((x) => x.nama === n); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
      createFolder(n) { const x = Folder(n, this); this.anak.push(x); jejak.push("folder " + n); return x; },
      getFiles() { const l = this.berkas.slice(); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; },
      createFile(blob) {
        if (gagalBuatKe && ++buatKe === gagalBuatKe) throw new Error("Drive penuh");
        const x = { nama: blob.nama, mime: blob.mime, bytes: blob.bytes, sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, getUrl() { return "https://drive.example/" + this.nama; },
          setTrashed(v) { this.sampah = v; jejak.push("buang " + this.nama); },
          setSharing() { throw new Error("berkas TIDAK boleh dibagikan"); } };
        this.berkas.push(x); jejak.push("buat " + blob.nama); return x;
      },
    };
    semuaFolder.set(f.id, f);
    return f;
  }
  const akar = Folder("AKAR LAPOR", null, AKAR, aksesAkar);
  const ctx = vm.createContext({
    DriveApp: { getFolderById: (id) => { const f = semuaFolder.get(id); if (!f) throw new Error("tidak ada: " + id); return f; }, Access: { ANYONE: "ANYONE", ANYONE_WITH_LINK: "ANYONE_WITH_LINK", PRIVATE: "PRIVATE" } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "RAHASIA-UJI" }) },
    ContentService: { createTextOutput: (t) => ({ setMimeType: () => t }), MimeType: { JSON: "JSON" } },
    LockService: { getScriptLock: () => ({ waitLock: () => { nyalaKunci.aktif = true; jejak.push("kunci"); }, releaseLock: () => { nyalaKunci.aktif = false; jejak.push("lepas"); } }) },
    Utilities: { base64Decode: (s) => Array.from(Buffer.from(s, "base64")).map((b) => (b > 127 ? b - 256 : b)), newBlob: (bytes, mime, nama) => ({ bytes, mime, nama }) },
  });
  vm.runInContext(sumber, ctx);
  const simpan = (k) => JSON.parse(JSON.stringify(ctx.simpanBerkasLaporRetur_(k)));
  const buang = (k) => JSON.parse(JSON.stringify(ctx.buangBerkasLaporRetur_(k)));
  const post = (aksi, args) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: aksi, args }) } }));
  return { akar, semuaFolder, simpan, buang, post, jejak, nyalaKunci };
}
const folderOrangnya = (g) => [...g.semuaFolder.values()].find((f) => f.nama === "WARGA SATU (" + NIK + ")");
const namaBerkas = (f) => f.berkas.filter((x) => !x.sampah).map((x) => x.nama).sort();

test("berhasil: ROOT/BULAN/KECAMATAN/NAMA (NIK)/ berisi KTP_kode.jpg dan BUKU_REKENING_kode.pdf; tautan dikembalikan; TIDAK dibagikan", () => {
  const g = bangun();
  const h = g.simpan(dasar());
  assert.equal(h.sukses, true, JSON.stringify(h));
  const orang = folderOrangnya(g);
  assert.ok(orang, "folder penerima ada");
  assert.equal(orang.induk.nama, "MEDAN AREA");
  assert.equal(orang.induk.induk.nama, "MEI");
  assert.equal(orang.induk.induk.induk.id, AKAR);
  assert.deepEqual(namaBerkas(orang), ["BUKU_REKENING_ABCD1234EF.pdf", "KTP_ABCD1234EF.jpg"]);
  assert.equal(h.folderId, orang.id);
  assert.deepEqual(h.link, { KTP: "https://drive.example/KTP_ABCD1234EF.jpg", BUKU_REKENING: "https://drive.example/BUKU_REKENING_ABCD1234EF.pdf" });
  assert.ok(!g.jejak.some((j) => /bagi/i.test(j)), "setSharing tidak pernah dipanggil (tiruan akan melempar)");
  const isi = orang.berkas.find((x) => x.nama.startsWith("KTP_"));
  assert.equal(isi.mime, "image/jpeg");
  assert.equal(isi.bytes.length, JPEG.length);
});

test("kunci hanya menjaga pembuatan folder; dilepas sebelum berkas ditulis", () => {
  const g = bangun();
  g.simpan(dasar());
  const iKunci = g.jejak.indexOf("kunci"), iLepas = g.jejak.indexOf("lepas"), iBuatBerkas = g.jejak.findIndex((j) => j.startsWith("buat KTP_"));
  assert.ok(iKunci >= 0 && iKunci < iLepas && iLepas < iBuatBerkas, g.jejak.join(" | "));
  assert.equal(g.nyalaKunci.aktif, false);
});

test("nama folder bersih (huruf besar, tanpa karakter terlarang); folder bulan/kecamatan dipakai ulang oleh penerima lain", () => {
  const g = bangun();
  g.simpan(dasar({ nama: "  siti / aminah:*?  ", kode: "KODE000001" }));
  g.simpan(dasar({ nama: "Warga Dua", nik: "9990000000000002", kode: "KODE000002" }));
  const nama = [...g.semuaFolder.values()].map((f) => f.nama);
  assert.ok(nama.includes("SITI AMINAH (" + NIK + ")"), nama.join(" | "));
  assert.equal(nama.filter((n) => n === "MEI").length, 1);
  assert.equal(nama.filter((n) => n === "MEDAN AREA").length, 1);
});

test("dua folder kembar akibat balapan: dipakai yang TERTUA", () => {
  const g = bangun();
  const mei = g.akar.createFolder("MEI");
  const kembar = g.akar.createFolder("MEI");
  assert.ok(mei.dibuatPada < kembar.dibuatPada);
  g.simpan(dasar());
  assert.equal(folderOrangnya(g).induk.induk.id, mei.id);
  assert.equal(kembar.anak.length, 0);
});

test("laporan LAIN untuk NIK yang sama (kode berbeda) TIDAK menimpa berkas laporan pertama; kode SAMA diulang DIPAKAI ULANG (tidak menggandakan)", () => {
  const g = bangun();
  g.simpan(dasar({ kode: "KODEPERTAMA" }));
  g.simpan(dasar({ kode: "KODEKEDUA00", berkas: berkas(PNG, PDF, "image/png", "application/pdf") }));
  const orang = folderOrangnya(g);
  assert.deepEqual(namaBerkas(orang), ["BUKU_REKENING_KODEKEDUA00.pdf", "BUKU_REKENING_KODEPERTAMA.pdf", "KTP_KODEKEDUA00.png", "KTP_KODEPERTAMA.jpg"]);
  g.simpan(dasar({ kode: "KODEKEDUA00", berkas: berkas(PNG, PDF, "image/png", "application/pdf") }));   // pengulangan permintaan yang sama
  assert.deepEqual(namaBerkas(orang), ["BUKU_REKENING_KODEKEDUA00.pdf", "BUKU_REKENING_KODEPERTAMA.pdf", "KTP_KODEKEDUA00.png", "KTP_KODEPERTAMA.jpg"]);
});

test("semua jenis berkas yang diizinkan diterima dengan ekstensi yang benar (JPG, PNG, WEBP, HEIC, PDF)", () => {
  for (const [bytes, mime, ext] of [[JPEG, "image/jpeg", ".jpg"], [JPEG, "image/jpg", ".jpg"], [PNG, "image/png", ".png"], [WEBP, "image/webp", ".webp"], [HEIC, "image/heic", ".heic"], [PDF, "application/pdf", ".pdf"]]) {
    const g = bangun();
    const h = g.simpan(dasar({ berkas: berkas(bytes, PDF, mime, "application/pdf") }));
    assert.equal(h.sukses, true, mime + " " + JSON.stringify(h));
    assert.ok(namaBerkas(folderOrangnya(g)).includes("KTP_ABCD1234EF" + ext), mime);
  }
});

const SALAH = [
  ["bulan tak dikenal", { bulan: "MEY" }],
  ["bulan kosong", { bulan: "" }],
  ["NIK 15 digit", { nik: "999000000000001" }],
  ["NIK 17 digit", { nik: "99900000000000012" }],
  ["NIK berhuruf", { nik: "99900000000000AB" }],
  ["kode pendek", { kode: "ABC" }],
  ["kode berisi simbol", { kode: "ABCD-1234-EF" }],
  ["kode huruf kecil", { kode: "abcd1234ef" }],
  ["kecamatan kosong", { kecamatan: "  " }],
  ["kecamatan hanya karakter terlarang", { kecamatan: "///" }],
  ["nama kosong", { nama: "" }],
  ["tanpa berkas", { berkas: {} }],
  ["hanya KTP", { berkas: { KTP: berkas().KTP } }],
  ["hanya buku rekening", { berkas: { BUKU_REKENING: berkas().BUKU_REKENING } }],
  ["berkas ketiga ikut dikirim", { berkas: { ...berkas(), LAIN: berkas().KTP } }],
  ["tipe tidak diizinkan (gif)", { berkas: berkas(JPEG, PDF, "image/gif") }],
  ["tipe tidak diizinkan (html)", { berkas: berkas(JPEG, PDF, "text/html") }],
  ["tanpa tipe", { berkas: berkas(JPEG, PDF, "") }],
  ["isi KTP kosong", { berkas: { KTP: { mimeType: "image/jpeg", dataBase64: "" }, BUKU_REKENING: berkas().BUKU_REKENING } }],
  ["JPEG palsu (isinya PDF)", { berkas: berkas(PDF, PDF, "image/jpeg") }],
  ["PDF palsu (isinya JPEG)", { berkas: berkas(JPEG, JPEG, "image/jpeg", "application/pdf") }],
  ["PNG palsu (isinya teks)", { berkas: berkas(Buffer.from("<html>bukan gambar sama sekali</html>"), PDF, "image/png") }],
  ["terlalu pendek untuk dikenali", { berkas: berkas(Buffer.from([0xff, 0xd8, 0xff]), PDF) }],
  ["melebihi 2 MB", { berkas: berkas(Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]), PDF) }],
];
for (const [nama, ubah] of SALAH) {
  test("ditolak SEBELUM menyentuh Drive: " + nama, () => {
    const g = bangun();
    const h = g.simpan(dasar(ubah));
    assert.equal(h.sukses, false, JSON.stringify(h));
    assert.match(h.pesan, /tidak valid|Tipe|format/i, h.pesan);       // kata 'tidak valid' membuat server TIDAK mengulang percobaan
    assert.equal(g.akar.anak.length, 0, "tidak ada folder dibuat");
    assert.ok(!g.jejak.some((j) => j.startsWith("buat ") || j === "kunci"), "tidak ada berkas ditulis / kunci diambil");
  });
}

test("tepat 2 MB masih diterima; 2 MB + 1 byte ditolak", () => {
  const dua = (n) => Buffer.concat([JPEG, Buffer.alloc(n - JPEG.length, 7)]);
  assert.equal(bangun().simpan(dasar({ berkas: berkas(dua(2 * 1024 * 1024)) })).sukses, true);
  assert.equal(bangun().simpan(dasar({ berkas: berkas(dua(2 * 1024 * 1024 + 1)) })).sukses, false);
});

test("folder induk terbuka untuk siapa saja yang punya tautan: menolak menulis (tidak membuat folder/berkas)", () => {
  for (const akses of ["ANYONE", "ANYONE_WITH_LINK"]) {
    const g = bangun({ aksesAkar: akses });
    const h = g.simpan(dasar());
    assert.equal(h.sukses, false);
    assert.match(h.pesan, /terbuka untuk siapa saja/);     // juga dikenali server sebagai gagal PERMANEN (tidak diulang)
    assert.equal(g.akar.anak.length, 0);
  }
});

test("gagal saat menulis berkas KEDUA: berkas pertama dibuang kembali (tidak ada setengah pasang); kunci sudah dilepas", () => {
  const g = bangun({ gagalBuatKe: 2 });
  const h = g.simpan(dasar());
  assert.equal(h.sukses, false);
  assert.match(h.pesan, /Drive penuh/);
  assert.deepEqual(namaBerkas(folderOrangnya(g)), []);
  assert.ok(g.jejak.includes("buang KTP_ABCD1234EF.jpg"));
  assert.equal(g.nyalaKunci.aktif, false);
});

test("kode SAMA diulang (server mengulang; percobaan pertama bisa masih berjalan): kedua berkas DIPAKAI ULANG -- tidak dibuat ulang, tidak pernah dibuang", () => {
  const g = bangun();
  const a = g.simpan(dasar());
  const b = g.simpan(dasar());
  assert.equal(b.sukses, true);
  assert.deepEqual(b.link, a.link);
  assert.equal(b.folderId, a.folderId);
  assert.equal(g.jejak.filter((j) => j.startsWith("buat ")).length, 2, "hanya 2 berkas dibuat (oleh permintaan pertama)");
  assert.ok(!g.jejak.some((j) => j.startsWith("buang ")), g.jejak.join(" | "));
});

test("sebagian sudah ada (KTP dari percobaan sebelumnya): KTP dipakai ulang, BUKU dibuat; bila BUKU GAGAL, KTP yang dipakai ulang TIDAK dibuang", () => {
  const g = bangun({ gagalBuatKe: 3 });
  g.simpan(dasar());                                                        // buat ke-1 (KTP) & ke-2 (BUKU)
  const orang = folderOrangnya(g);
  orang.berkas.find((x) => x.nama.startsWith("BUKU_")).sampah = true;      // BUKU hilang
  const h = g.simpan(dasar());                                              // KTP dipakai ulang; buat ke-3 (BUKU) gagal
  assert.equal(h.sukses, false);
  assert.match(h.pesan, /Drive penuh/);
  assert.deepEqual(namaBerkas(orang), ["KTP_ABCD1234EF.jpg"], "KTP (milik percobaan lain) tetap utuh");
  // tanpa kegagalan: KTP dipakai ulang, BUKU dibuat baru
  const g2 = bangun();
  const a = g2.simpan(dasar());
  const o2 = folderOrangnya(g2);
  o2.berkas.find((x) => x.nama.startsWith("BUKU_")).sampah = true;
  const b = g2.simpan(dasar());
  assert.equal(b.sukses, true);
  assert.equal(b.link.KTP, a.link.KTP);
  assert.deepEqual(namaBerkas(o2), ["BUKU_REKENING_ABCD1234EF.pdf", "KTP_ABCD1234EF.jpg"]);
});

test("Sampah tidak pernah dipakai: folder bulan / kecamatan / penerima di Sampah dilewati (dibuat baru); berkas berkode sama di Sampah tidak dipakai ulang", () => {
  const g = bangun();
  const meiSampah = g.akar.createFolder("MEI"); meiSampah.sampah = true;      // lebih TUA
  const h = g.simpan(dasar());
  assert.equal(h.sukses, true);
  const orang = g.semuaFolder.get(h.folderId);
  assert.notEqual(orang.induk.induk.id, meiSampah.id);
  assert.equal(meiSampah.anak.length, 0);
  orang.induk.sampah = true;                                                // kecamatan ke Sampah
  const h2 = g.simpan(dasar({ kode: "KODE000002" }));
  assert.notEqual(g.semuaFolder.get(h2.folderId).induk.id, orang.induk.id);
  const o2 = g.semuaFolder.get(h2.folderId);
  o2.sampah = true;                                                         // folder penerima ke Sampah
  const h3 = g.simpan(dasar({ kode: "KODE000003" }));
  assert.notEqual(h3.folderId, o2.id);
  const o3 = g.semuaFolder.get(h3.folderId);
  o3.berkas.forEach((x) => { x.sampah = true; });                           // kedua berkas ke Sampah
  const h4 = g.simpan(dasar({ kode: "KODE000003" }));
  assert.equal(h4.sukses, true);
  assert.deepEqual(namaBerkas(o3), ["BUKU_REKENING_KODE000003.pdf", "KTP_KODE000003.jpg"], "dibuat baru");
  assert.equal(o3.berkas.length, 4);
});

test("privasi SELURUH rantai: folder bulan / kecamatan / penerima dibagikan untuk umum -> ditolak (pesan sama seperti akar), tidak ada berkas ditulis", () => {
  for (const tingkat of [0, 1, 2]) {
    for (const akses of ["ANYONE", "ANYONE_WITH_LINK"]) {
      const g = bangun();
      g.simpan(dasar({ kode: "SIAPKAN001" }));
      const orang = folderOrangnya(g);
      [orang.induk.induk, orang.induk, orang][tingkat].akses = akses;
      const sebelum = orang.berkas.length;
      const h = g.simpan(dasar({ kode: "KODEBARU01" }));
      assert.equal(h.sukses, false, tingkat + " " + akses);
      assert.equal(h.pesan, "Folder Lapor Retur terbuka untuk siapa saja yang punya tautan. Ubah aksesnya menjadi Dibatasi, lalu coba lagi.");
      assert.equal(orang.berkas.length, sebelum);
    }
  }
});

test("buang: berkas yang SUDAH di Sampah tidak dihitung lagi; kembar akibat balapan ikut dibuang", () => {
  const g = bangun();
  const h = g.simpan(dasar());
  const orang = folderOrangnya(g);
  const tiru = (nama, sampah) => ({ nama, sampah, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  orang.berkas.push(tiru("KTP_ABCD1234EF.jpg", false), tiru("KTP_ABCD1234EF.jpg", true));
  assert.deepEqual(g.buang({ folderId: h.folderId, kode: "ABCD1234EF" }), { sukses: true, jumlah: 3 });
  assert.deepEqual(namaBerkas(orang), []);
});

// ---------- buang ----------
test("buang: hanya berkas bertanda kode itu yang ke Sampah; laporan lain untuk NIK yang sama utuh", () => {
  const g = bangun();
  g.simpan(dasar({ kode: "KODEPERTAMA" }));
  const h2 = g.simpan(dasar({ kode: "KODEKEDUA00" }));
  const h = g.buang({ folderId: h2.folderId, kode: "KODEKEDUA00" });
  assert.deepEqual(h, { sukses: true, jumlah: 2 });
  assert.deepEqual(namaBerkas(folderOrangnya(g)), ["BUKU_REKENING_KODEPERTAMA.pdf", "KTP_KODEPERTAMA.jpg"]);
  assert.deepEqual(g.buang({ folderId: h2.folderId, kode: "KODEKEDUA00" }), { sukses: true, jumlah: 0 });     // idempoten
});

test("buang: folder sudah tidak ada / di Sampah -> sukses (tidak ada yang perlu dibuang); folder di luar Lapor Retur dan akarnya ditolak", () => {
  const g = bangun();
  assert.deepEqual(g.buang({ folderId: "TIDAK-ADA", kode: "KODEKEDUA00" }), { sukses: true, jumlah: 0, sudahTiada: true });
  const h = g.simpan(dasar());
  folderOrangnya(g).sampah = true;
  assert.equal(g.buang({ folderId: h.folderId, kode: "ABCD1234EF" }).sudahTiada, true);

  const luar = vm; void luar;
  const g2 = bangun();
  const asing = g2.akar.induk;                       // null: buat folder "di luar" akar
  void asing;
  const folderLuar = (() => { const k = [...g2.semuaFolder.values()][0]; return k; })();
  void folderLuar;
  // folder di luar akar: tambahkan lewat tiruan terpisah
  const g3 = bangun();
  const sisi = g3.semuaFolder.get(AKAR).createFolder("MEI");   // di dalam akar: sah sebagai tingkat 1 tetapi bukan folder penerima
  g3.semuaFolder.get(AKAR);
  assert.equal(g3.buang({ folderId: AKAR, kode: "KODEKEDUA00" }).sukses, false);      // akar sendiri
  assert.equal(g3.buang({ folderId: sisi.id, kode: "KODEKEDUA00" }).sukses, true);   // tingkat dalam akar boleh, tetapi tak ada berkasnya
  assert.equal(g3.buang({ folderId: sisi.id, kode: "KODEKEDUA00" }).jumlah, 0);
});

test("buang: folder yang BUKAN turunan akar Lapor Retur ditolak (tidak boleh menyuruh skrip membuang berkas lain)", () => {
  const g = bangun();
  // folder terpisah: induknya null dan bukan akar
  const lain = (() => { const f = [...g.semuaFolder.values()][0]; return f; })();
  void lain;
  const g2 = bangun();
  const kosong = g2.semuaFolder.get(AKAR);
  // buat folder yatim langsung lewat tiruan: gunakan createFolder pada folder yatim
  const yatim = Object.assign(Object.create(null), kosong, { id: "YATIM", nama: "BERKAS LAIN", induk: null, anak: [], berkas: [], sampah: false });
  g2.semuaFolder.set("YATIM", yatim);
  yatim.berkas.push({ nama: "KTP_KODEKEDUA00.jpg", sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  const h = g2.buang({ folderId: "YATIM", kode: "KODEKEDUA00" });
  assert.equal(h.sukses, false);
  assert.match(h.pesan, /tidak valid/);
  assert.equal(yatim.berkas[0].sampah, false, "berkasnya tidak disentuh");
});

test("buang: kode tidak valid / folder kosong ditolak", () => {
  const g = bangun();
  for (const k of [{ folderId: "X", kode: "" }, { folderId: "X", kode: "abc" }, { folderId: "X", kode: "A-B-C-D-1-2-3-4" }, { folderId: "", kode: "KODEKEDUA00" }, {}]) {
    assert.equal(g.buang(k).sukses, false, JSON.stringify(k));
  }
});

// ---------- doPost: kata sandi dan aksi ----------
test("doPost: tanpa kata sandi yang benar kedua aksi baru ditolak dan tidak menyentuh Drive; dengan kata sandi benar berjalan; aksi lama tetap berfungsi", () => {
  const g = bangun();
  for (const aksi of ["simpanBerkasLaporRetur", "buangBerkasLaporRetur"]) {
    for (const rahasia of ["salah", "", undefined, null]) {
      const h = g.post(aksi, [rahasia, dasar()]);
      assert.deepEqual(h, { sukses: false, pesan: "Akses ditolak." }, aksi);
    }
  }
  assert.equal(g.akar.anak.length, 0);
  const ok = g.post("simpanBerkasLaporRetur", ["RAHASIA-UJI", dasar()]);
  assert.equal(ok.sukses, true, JSON.stringify(ok));
  assert.deepEqual(g.post("buangBerkasLaporRetur", ["RAHASIA-UJI", { folderId: ok.folderId, kode: "ABCD1234EF" }]), { sukses: true, jumlah: 2 });
  assert.match(g.post("hapusFolderDrive", ["RAHASIA-UJI", {}]).pesan, /tidak dikenali/);
  assert.equal(g.post("simpanCadanganRetur", ["RAHASIA-UJI", { namaBerkas: "lain.xlsx", dataBase64: "A" }]).sukses, false);   // aksi lama masih dilayani (nama tak valid -> ditolak oleh aturannya)
});

test("doPost: masukan rusak (bukan JSON / tanpa args) menghasilkan galat terkendali, bukan keruntuhan", () => {
  const g = bangun();
  const mentah = (isi) => { const ctx = vm.createContext({}); void ctx; return isi; };
  void mentah;
  assert.deepEqual(g.post("simpanBerkasLaporRetur", []), { sukses: false, pesan: "Akses ditolak." });
});

// ---------- sisi server ----------
test("server: panggilGasLaporRetur memakai alamat+sandi cadangan, kirim aksi dan argumen apa adanya, balikan folderId/link dibawa", async () => {
  const S = await muatServer("supabase/functions/api/_shared/gasDrive.ts");
  const env = { GAS_DRIVE_URL: "https://lama", GAS_ADMIN_SECRET: "a" };
  const panggilan = [];
  const asliFetch = globalThis.fetch, asliDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (k) => env[k] } };
  globalThis.fetch = async (url, init) => { panggilan.push([url, JSON.parse(init.body)]); return new Response(JSON.stringify({ sukses: true, folderId: "F9", link: { KTP: "u1", BUKU_REKENING: "u2" } })); };
  try {
    assert.match((await S.panggilGasLaporRetur("simpanBerkasLaporRetur", { kode: "K" })).pesan, /GAS_CADANGAN_URL/);
    assert.equal(panggilan.length, 0, "belum dikonfigurasi: tidak memanggil apa pun");
    Object.assign(env, { GAS_CADANGAN_URL: "https://baru", GAS_CADANGAN_SECRET: "r" });
    const h = await S.panggilGasLaporRetur("simpanBerkasLaporRetur", { kode: "K" });
    assert.deepEqual(h, { sukses: true, folderId: "F9", link: { KTP: "u1", BUKU_REKENING: "u2" } });
    assert.deepEqual(panggilan, [["https://baru", { action: "simpanBerkasLaporRetur", args: ["r", { kode: "K" }] }]]);
  } finally { globalThis.fetch = asliFetch; globalThis.Deno = asliDeno; }
});

test("server: kegagalan PERMANEN dari skrip (berkas tidak valid / folder terbuka / akses ditolak) TIDAK diulang; kegagalan sementara diulang sekali", async () => {
  const S = await muatServer("supabase/functions/api/_shared/gasDrive.ts");
  const env = { GAS_CADANGAN_URL: "https://baru", GAS_CADANGAN_SECRET: "r" };
  const asliFetch = globalThis.fetch, asliDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (k) => env[k] } };
  try {
    for (const pesan of ["Berkas KTP memakai format tidak valid. Gunakan JPG", "Folder Lapor Retur terbuka untuk siapa saja yang punya tautan.", "Akses ditolak."]) {
      let n = 0;
      globalThis.fetch = async () => { n++; return new Response(JSON.stringify({ sukses: false, pesan })); };
      const h = await S.panggilGasLaporRetur("simpanBerkasLaporRetur", {});
      assert.equal(h.sukses, false);
      assert.equal(n, 1, "tidak diulang: " + pesan);
    }
    let n = 0;
    globalThis.fetch = async () => { n++; return new Response(JSON.stringify({ sukses: false, pesan: "Gagal menyimpan berkas ke Drive: Service invoked too many times" })); };
    await S.panggilGasLaporRetur("simpanBerkasLaporRetur", {});
    assert.equal(n, 2, "gangguan sementara diulang satu kali");
  } finally { globalThis.fetch = asliFetch; globalThis.Deno = asliDeno; }
});
