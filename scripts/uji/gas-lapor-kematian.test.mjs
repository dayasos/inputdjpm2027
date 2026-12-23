// Lapor Kematian & Tidak Aktif, Tahap 3: aksi simpanBerkasLaporKematian / buangBerkasLaporKematian di gas/cadangan-retur/Kode.gs dijalankan dengan
// Drive TIRUAN (pohon folder + berkas), plus kecocokan dengan pemanggil sisi server. Rencana: plans/plan-lapor-kematian.md.
// Semua data KARANGAN (WARGA SATU, NIK 9990...). Jalankan: node --test scripts/uji/gas-lapor-kematian.test.mjs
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
const dok = (bytes = PDF, mime = "application/pdf") => ({ DOKUMEN: { mimeType: mime, dataBase64: b64(bytes) } });
const dasar = (o = {}) => ({ kecamatan: "Medan Area", nama: "Warga Satu", nik: NIK, kode: "ABCD1234EF", berkas: dok(), ...o });

// ---------- Drive tiruan (PESIMISTIS: pencarian nama dan daftar berkas IKUT mengembalikan item di Sampah, seperti yang mungkin terjadi di DriveApp asli) ----------
function bangun({ aksesAkar = "PRIVATE", gagalBuat = false } = {}) {
  let urut = 0;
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
        if (gagalBuat) throw new Error("Drive penuh");
        const x = { nama: blob.nama, mime: blob.mime, bytes: blob.bytes, sampah: false, uid: ++urut, isTrashed() { return this.sampah; }, getName() { return this.nama; }, getUrl() { return "https://drive.example/" + this.nama + "#" + this.uid; },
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
  const simpan = (k) => JSON.parse(JSON.stringify(ctx.simpanBerkasLaporKematian_(k)));
  const buang = (k) => JSON.parse(JSON.stringify(ctx.buangBerkasLaporKematian_(k)));
  const simpanRetur = (k) => JSON.parse(JSON.stringify(ctx.simpanBerkasLaporRetur_(k)));
  const buangRetur = (k) => JSON.parse(JSON.stringify(ctx.buangBerkasLaporRetur_(k)));
  const post = (aksi, args) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: aksi, args }) } }));
  return { akar, semuaFolder, simpan, buang, simpanRetur, buangRetur, post, jejak, nyalaKunci, Folder };
}
const folderOrangnya = (g) => [...g.semuaFolder.values()].find((f) => f.nama === "WARGA SATU (" + NIK + ")");
const namaBerkas = (f) => f.berkas.filter((x) => !x.sampah).map((x) => x.nama).sort();

test("berhasil: ROOT/LAPOR KEMATIAN/KECAMATAN/NAMA (NIK)/DOKUMEN_kode.pdf; folderId + tautan dikembalikan; TIDAK dibagikan", () => {
  const g = bangun();
  const h = g.simpan(dasar());
  assert.equal(h.sukses, true, JSON.stringify(h));
  const orang = folderOrangnya(g);
  assert.ok(orang, "folder penerima ada");
  assert.equal(orang.induk.nama, "MEDAN AREA");
  assert.equal(orang.induk.induk.nama, "LAPOR KEMATIAN");
  assert.equal(orang.induk.induk.induk.id, AKAR);
  assert.deepEqual(namaBerkas(orang), ["DOKUMEN_ABCD1234EF.pdf"]);
  assert.equal(h.folderId, orang.id);
  assert.match(h.link.DOKUMEN, /^https:\/\/drive\.example\/DOKUMEN_ABCD1234EF\.pdf#\d+$/);
  assert.deepEqual(Object.keys(h.link), ["DOKUMEN"]);
  assert.ok(!g.jejak.some((j) => /bagi/i.test(j)), "setSharing tidak pernah dipanggil (tiruan akan melempar)");
  const isi = orang.berkas[0];
  assert.equal(isi.mime, "application/pdf");
  assert.equal(isi.bytes.length, PDF.length);
});

test("kunci hanya menjaga pembuatan folder; dilepas sebelum berkas ditulis", () => {
  const g = bangun();
  g.simpan(dasar());
  const iKunci = g.jejak.indexOf("kunci"), iLepas = g.jejak.indexOf("lepas"), iBuat = g.jejak.findIndex((j) => j.startsWith("buat DOKUMEN_"));
  assert.ok(iKunci >= 0 && iKunci < iLepas && iLepas < iBuat, g.jejak.join(" | "));
  assert.equal(g.nyalaKunci.aktif, false);
});

test("hanya JPG, PNG, PDF diterima (ekstensi benar); WEBP dan HEIC DITOLAK (K5), juga gif/html/tanpa tipe", () => {
  for (const [bytes, mime, ext] of [[JPEG, "image/jpeg", ".jpg"], [JPEG, "image/jpg", ".jpg"], [PNG, "image/png", ".png"], [PDF, "application/pdf", ".pdf"], [PNG, "IMAGE/PNG", ".png"]]) {
    const g = bangun();
    const h = g.simpan(dasar({ berkas: dok(bytes, mime) }));
    assert.equal(h.sukses, true, mime + " " + JSON.stringify(h));
    assert.ok(namaBerkas(folderOrangnya(g)).includes("DOKUMEN_ABCD1234EF" + ext), mime);
  }
  for (const [bytes, mime] of [[WEBP, "image/webp"], [HEIC, "image/heic"], [HEIC, "image/heif"], [JPEG, "image/gif"], [JPEG, "text/html"], [JPEG, ""]]) {
    const g = bangun();
    const h = g.simpan(dasar({ berkas: dok(bytes, mime) }));
    assert.equal(h.sukses, false, mime);
    assert.match(h.pesan, /^Berkas DOKUMEN memakai format tidak valid\. Gunakan JPG, PNG, atau PDF\.$/, mime);
    assert.equal(g.akar.anak.length, 0, "tidak ada folder dibuat");
  }
});

test("nama folder bersih; folder LAPOR KEMATIAN/kecamatan dipakai ulang oleh penerima lain (satu saja)", () => {
  const g = bangun();
  g.simpan(dasar({ nama: "  siti / aminah:*?  ", kode: "KODE000001" }));
  g.simpan(dasar({ nama: "Warga Dua", nik: "9990000000000002", kode: "KODE000002" }));
  const nama = [...g.semuaFolder.values()].map((f) => f.nama);
  assert.ok(nama.includes("SITI AMINAH (" + NIK + ")"), nama.join(" | "));
  assert.equal(nama.filter((n) => n === "LAPOR KEMATIAN").length, 1);
  assert.equal(nama.filter((n) => n === "MEDAN AREA").length, 1);
});

test("folder LAPOR KEMATIAN kembar akibat balapan: dipakai yang TERTUA", () => {
  const g = bangun();
  const lama = g.akar.createFolder("LAPOR KEMATIAN");
  const kembar = g.akar.createFolder("LAPOR KEMATIAN");
  assert.ok(lama.dibuatPada < kembar.dibuatPada);
  g.simpan(dasar());
  assert.equal(folderOrangnya(g).induk.induk.id, lama.id);
  assert.equal(kembar.anak.length, 0);
});

test("folder Lapor Retur (bulan) tidak terganggu: aksi Retur dan Kematian berdampingan di akar yang sama", () => {
  const g = bangun();
  const r = g.simpanRetur({ bulan: "MEI", kecamatan: "Medan Area", nama: "Warga Satu", nik: NIK, kode: "KODERETUR01",
    berkas: { KTP: { mimeType: "image/jpeg", dataBase64: b64(JPEG) }, BUKU_REKENING: { mimeType: "application/pdf", dataBase64: b64(PDF) } } });
  assert.equal(r.sukses, true, JSON.stringify(r));
  const k = g.simpan(dasar());
  assert.equal(k.sukses, true);
  assert.deepEqual(g.akar.anak.map((f) => f.nama).sort(), ["LAPOR KEMATIAN", "MEI"]);
  assert.notEqual(r.folderId, k.folderId);
});

test("laporan LAIN untuk NIK yang sama (kode berbeda) TIDAK menimpa dokumen pertama", () => {
  const g = bangun();
  g.simpan(dasar({ kode: "KODEPERTAMA" }));
  g.simpan(dasar({ kode: "KODEKEDUA00", berkas: dok(PNG, "image/png") }));
  assert.deepEqual(namaBerkas(folderOrangnya(g)), ["DOKUMEN_KODEKEDUA00.png", "DOKUMEN_KODEPERTAMA.pdf"]);
});

test("kode SAMA diulang (server mengulang; percobaan pertama bisa masih berjalan): berkas yang ada DIPAKAI ULANG -- tautan sama, tidak pernah dibuang, tidak digandakan", () => {
  const g = bangun();
  const a = g.simpan(dasar({ kode: "KODEKEDUA00" }));
  const b = g.simpan(dasar({ kode: "KODEKEDUA00" }));
  assert.equal(b.sukses, true);
  assert.equal(b.link.DOKUMEN, a.link.DOKUMEN, "tautan pertama tetap hidup");
  assert.equal(b.folderId, a.folderId);
  assert.deepEqual(namaBerkas(folderOrangnya(g)), ["DOKUMEN_KODEKEDUA00.pdf"]);
  assert.ok(!g.jejak.some((j) => j.startsWith("buang ")), "tidak ada yang dibuang: " + g.jejak.join(" | "));
});

test("Sampah tidak pernah dipakai: folder LAPOR KEMATIAN / kecamatan / penerima yang ada di Sampah dilewati (dibuat baru); DOKUMEN berkode sama di Sampah tidak dipakai ulang", () => {
  const g = bangun();
  const lkSampah = g.akar.createFolder("LAPOR KEMATIAN"); lkSampah.sampah = true;     // lebih TUA dari yang akan dibuat
  const h = g.simpan(dasar());
  assert.equal(h.sukses, true);
  const orang = g.semuaFolder.get(h.folderId);
  assert.notEqual(orang.induk.induk.id, lkSampah.id, "tidak masuk ke folder di Sampah");
  assert.equal(orang.induk.induk.sampah, false);
  assert.equal(lkSampah.anak.length, 0);
  // kecamatan & penerima di Sampah juga dilewati
  orang.induk.sampah = true;
  const h2 = g.simpan(dasar({ kode: "KODE000002" }));
  const orang2 = g.semuaFolder.get(h2.folderId);
  assert.notEqual(orang2.induk.id, orang.induk.id);
  assert.equal(orang2.induk.sampah, false);
  orang2.sampah = true;
  const h3 = g.simpan(dasar({ kode: "KODE000003" }));
  assert.notEqual(h3.folderId, orang2.id);
  // berkas berkode sama yang sudah di Sampah: dibuat baru, bukan tautan berkas di Sampah
  const f3 = g.semuaFolder.get(h3.folderId);
  f3.berkas[0].sampah = true;
  const h4 = g.simpan(dasar({ kode: "KODE000003" }));
  assert.notEqual(h4.link.DOKUMEN, h3.link.DOKUMEN);
  assert.deepEqual(namaBerkas(f3), ["DOKUMEN_KODE000003.pdf"]);
});

test("privasi SELURUH rantai: folder LAPOR KEMATIAN / kecamatan / penerima yang dibagikan untuk umum -> ditolak, tidak ada berkas ditulis", () => {
  for (const tingkat of [0, 1, 2]) {
    for (const akses of ["ANYONE", "ANYONE_WITH_LINK"]) {
      const g = bangun();
      g.simpan(dasar({ kode: "SIAPKAN001" }));                         // membuat rantai folder
      const orang = folderOrangnya(g);
      [orang.induk.induk, orang.induk, orang][tingkat].akses = akses;
      const sebelum = orang.berkas.length;
      const h = g.simpan(dasar({ kode: "KODEBARU01" }));
      assert.equal(h.sukses, false, tingkat + " " + akses);
      assert.match(h.pesan, /terbuka untuk siapa saja/);              // permanen bagi server (tidak diulang)
      assert.equal(orang.berkas.length, sebelum, "tidak ada berkas baru");
    }
  }
});

const SALAH = [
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
  ["berkas bernama lain (KTP)", { berkas: { KTP: dok().DOKUMEN } }],
  ["berkas kedua ikut dikirim", { berkas: { ...dok(), KTP: dok().DOKUMEN } }],
  ["isi dokumen kosong", { berkas: { DOKUMEN: { mimeType: "application/pdf", dataBase64: "" } } }],
  ["JPEG palsu (isinya PDF)", { berkas: dok(PDF, "image/jpeg") }],
  ["PDF palsu (isinya JPEG)", { berkas: dok(JPEG, "application/pdf") }],
  ["PNG palsu (isinya teks)", { berkas: dok(Buffer.from("<html>bukan gambar sama sekali</html>"), "image/png") }],
  ["terlalu pendek untuk dikenali", { berkas: dok(Buffer.from([0xff, 0xd8, 0xff]), "image/jpeg") }],
  ["melebihi 2 MB", { berkas: dok(Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]), "image/jpeg") }],
];
for (const [nama, ubah] of SALAH) {
  test("ditolak SEBELUM menyentuh Drive: " + nama, () => {
    const g = bangun();
    const h = g.simpan(dasar(ubah));
    assert.equal(h.sukses, false, JSON.stringify(h));
    assert.match(h.pesan, /tidak valid/, h.pesan);       // kata 'tidak valid' membuat server TIDAK mengulang percobaan
    assert.equal(g.akar.anak.length, 0, "tidak ada folder dibuat");
    assert.ok(!g.jejak.some((j) => j.startsWith("buat ") || j === "kunci"), "tidak ada berkas ditulis / kunci diambil");
  });
}

test("pesan tentang ISI berkas berawalan 'Berkas DOKUMEN ' / 'Isi berkas DOKUMEN ' (satu-satunya yang diteruskan server ke petugas)", () => {
  const g = bangun();
  for (const ubah of [{ berkas: dok(PDF, "image/jpeg") }, { berkas: dok(JPEG, "image/gif") }, { berkas: { DOKUMEN: { mimeType: "application/pdf", dataBase64: "" } } }]) {
    assert.match(g.simpan(dasar(ubah)).pesan, /^(Isi berkas|Berkas) DOKUMEN /);
  }
  // Galat selain isi berkas TIDAK berawalan itu (disembunyikan server).
  assert.doesNotMatch(g.simpan(dasar({ kode: "x" })).pesan, /^(Isi berkas|Berkas) DOKUMEN /);
  assert.doesNotMatch(g.simpan(dasar({ berkas: {} })).pesan, /^(Isi berkas|Berkas) DOKUMEN /);
});

test("tepat 2 MB masih diterima; 2 MB + 1 byte ditolak", () => {
  const dua = (n) => Buffer.concat([JPEG, Buffer.alloc(n - JPEG.length, 7)]);
  assert.equal(bangun().simpan(dasar({ berkas: dok(dua(2 * 1024 * 1024), "image/jpeg") })).sukses, true);
  assert.equal(bangun().simpan(dasar({ berkas: dok(dua(2 * 1024 * 1024 + 1), "image/jpeg") })).sukses, false);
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

test("gagal saat menulis berkas: tidak ada berkas tertinggal; pesan memuat 'Gagal menyimpan' (sementara -> server mengulang); kunci sudah dilepas", () => {
  const g = bangun({ gagalBuat: true });
  const h = g.simpan(dasar());
  assert.equal(h.sukses, false);
  assert.match(h.pesan, /^Gagal menyimpan berkas ke Drive: .*Drive penuh/);
  assert.deepEqual(namaBerkas(folderOrangnya(g)), []);
  assert.equal(g.nyalaKunci.aktif, false);
});

// ---------- buang ----------
test("buang: berkas yang SUDAH di Sampah tidak dihitung lagi; kembar akibat balapan ikut dibuang semua", () => {
  const g = bangun();
  const h = g.simpan(dasar({ kode: "KODEKEDUA00" }));
  const orang = folderOrangnya(g);
  orang.berkas.push({ nama: "DOKUMEN_KODEKEDUA00.pdf", sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  orang.berkas.push({ nama: "DOKUMEN_KODEKEDUA00.pdf", sampah: true, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  assert.deepEqual(g.buang({ folderId: h.folderId, kode: "KODEKEDUA00" }), { sukses: true, jumlah: 2 });
  assert.deepEqual(namaBerkas(orang), []);
});

test("buang: hanya DOKUMEN bertanda kode itu yang ke Sampah; laporan lain untuk NIK yang sama utuh; idempoten", () => {
  const g = bangun();
  g.simpan(dasar({ kode: "KODEPERTAMA" }));
  const h2 = g.simpan(dasar({ kode: "KODEKEDUA00" }));
  assert.deepEqual(g.buang({ folderId: h2.folderId, kode: "KODEKEDUA00" }), { sukses: true, jumlah: 1 });
  assert.deepEqual(namaBerkas(folderOrangnya(g)), ["DOKUMEN_KODEPERTAMA.pdf"]);
  assert.deepEqual(g.buang({ folderId: h2.folderId, kode: "KODEKEDUA00" }), { sukses: true, jumlah: 0 });
});

test("buang: berkas lain di folder yang sama (nama berbeda) tidak tersentuh, termasuk yang namanya MIRIP", () => {
  const g = bangun();
  const h = g.simpan(dasar({ kode: "KODEKEDUA00" }));
  const orang = folderOrangnya(g);
  for (const nama of ["DOKUMEN_KODEKEDUA00X.pdf", "XDOKUMEN_KODEKEDUA00.pdf", "KTP_KODEKEDUA00.jpg", "dokumen_kodekedua00.pdf", "DOKUMEN_KODEKEDUA00 (1).pdf"]) {
    orang.berkas.push({ nama, sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  }
  assert.equal(g.buang({ folderId: h.folderId, kode: "KODEKEDUA00" }).jumlah, 1);
  assert.equal(orang.berkas.filter((x) => !x.sampah).length, 5, "lima berkas lain utuh");
});

test("buang: folder tidak ada / di Sampah -> sukses (tidak ada yang perlu dibuang)", () => {
  const g = bangun();
  assert.deepEqual(g.buang({ folderId: "TIDAK-ADA", kode: "KODEKEDUA00" }), { sukses: true, jumlah: 0, sudahTiada: true });
  const h = g.simpan(dasar());
  folderOrangnya(g).sampah = true;
  assert.equal(g.buang({ folderId: h.folderId, kode: "ABCD1234EF" }).sudahTiada, true);
});

test("buang: HANYA folder ROOT/LAPOR KEMATIAN/kecamatan/penerima; akar, folder Lapor Retur, tingkat lain, dan folder luar ditolak (berkasnya tidak disentuh)", () => {
  const g = bangun();
  const k = g.simpan(dasar());
  const retur = g.simpanRetur({ bulan: "MEI", kecamatan: "Medan Area", nama: "Warga Satu", nik: NIK, kode: "ABCD1234EF",
    berkas: { KTP: { mimeType: "image/jpeg", dataBase64: b64(JPEG) }, BUKU_REKENING: { mimeType: "application/pdf", dataBase64: b64(PDF) } } });
  const taruhDokumen = (folder) => folder.berkas.push({ nama: "DOKUMEN_ABCD1234EF.pdf", sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  const kecKematian = g.semuaFolder.get(k.folderId).induk;
  const lapor = kecKematian.induk;
  const folderRetur = g.semuaFolder.get(retur.folderId);
  const luar = g.Folder("BERKAS LAIN", null, "LUAR");
  const tingkat2 = g.Folder("TINGKAT2", lapor);           // ROOT/LAPOR KEMATIAN/TINGKAT2 (kurang satu tingkat)
  for (const f of [folderRetur, kecKematian, lapor, g.akar, luar, tingkat2]) taruhDokumen(f);
  for (const f of [folderRetur, kecKematian, lapor, g.akar, luar, tingkat2]) {
    const h = g.buang({ folderId: f.id, kode: "ABCD1234EF" });
    assert.equal(h.sukses, false, f.nama);
    assert.match(h.pesan, /tidak valid/, f.nama);
    assert.equal(f.berkas.filter((x) => x.nama === "DOKUMEN_ABCD1234EF.pdf")[0].sampah, false, "tidak disentuh: " + f.nama);
  }
  // Folder yang benar tetap bisa.
  assert.equal(g.buang({ folderId: k.folderId, kode: "ABCD1234EF" }).sukses, true);
});

test("buang: folder yang bentuknya sama (LAPOR KEMATIAN/kecamatan/penerima) tetapi BUKAN di bawah akar Lapor Retur ditolak", () => {
  const g = bangun();
  const luar = g.Folder("DRIVE LAIN", null, "LUAR2");
  const orang = g.Folder("WARGA SATU (" + NIK + ")", g.Folder("MEDAN AREA", g.Folder("LAPOR KEMATIAN", luar)));
  orang.berkas.push({ nama: "DOKUMEN_ABCD1234EF.pdf", sampah: false, isTrashed() { return this.sampah; }, getName() { return this.nama; }, setTrashed(v) { this.sampah = v; } });
  const h = g.buang({ folderId: orang.id, kode: "ABCD1234EF" });
  assert.equal(h.sukses, false);
  assert.match(h.pesan, /tidak valid/);
  assert.equal(orang.berkas[0].sampah, false, "tidak disentuh");
});

test("buang oleh aksi Lapor Retur TIDAK menyentuh DOKUMEN Kematian (nama dasarnya berbeda), dan sebaliknya aksi Kematian tidak menyentuh KTP/BUKU", () => {
  const g = bangun();
  const k = g.simpan(dasar());
  assert.deepEqual(g.buangRetur({ folderId: k.folderId, kode: "ABCD1234EF" }), { sukses: true, jumlah: 0 });
  assert.deepEqual(namaBerkas(folderOrangnya(g)), ["DOKUMEN_ABCD1234EF.pdf"]);
});

test("buang: kode tidak valid / folder kosong ditolak", () => {
  const g = bangun();
  for (const k of [{ folderId: "X", kode: "" }, { folderId: "X", kode: "abc" }, { folderId: "X", kode: "A-B-C-D-1-2-3-4" }, { folderId: "", kode: "KODEKEDUA00" }, {}]) {
    assert.equal(g.buang(k).sukses, false, JSON.stringify(k));
  }
});

// ---------- doPost ----------
test("doPost: tanpa kata sandi yang benar kedua aksi ditolak dan tidak menyentuh Drive; dengan kata sandi benar berjalan; aksi lama tetap berfungsi", () => {
  const g = bangun();
  for (const aksi of ["simpanBerkasLaporKematian", "buangBerkasLaporKematian"]) {
    for (const rahasia of ["salah", "", undefined, null]) {
      assert.deepEqual(g.post(aksi, [rahasia, dasar()]), { sukses: false, pesan: "Akses ditolak." }, aksi);
    }
  }
  assert.equal(g.akar.anak.length, 0);
  const ok = g.post("simpanBerkasLaporKematian", ["RAHASIA-UJI", dasar()]);
  assert.equal(ok.sukses, true, JSON.stringify(ok));
  assert.deepEqual(g.post("buangBerkasLaporKematian", ["RAHASIA-UJI", { folderId: ok.folderId, kode: "ABCD1234EF" }]), { sukses: true, jumlah: 1 });
  assert.match(g.post("hapusFolderDrive", ["RAHASIA-UJI", {}]).pesan, /tidak dikenali/);
  // Aksi Lapor Retur dan cadangan tetap dilayani.
  assert.equal(g.post("simpanBerkasLaporRetur", ["RAHASIA-UJI", { bulan: "MEY" }]).sukses, false);
  assert.match(g.post("simpanBerkasLaporRetur", ["RAHASIA-UJI", { bulan: "MEY" }]).pesan, /Bulan tidak valid/);
  assert.equal(g.post("simpanCadanganRetur", ["RAHASIA-UJI", { namaBerkas: "lain.xlsx", dataBase64: "A" }]).sukses, false);
});

// ---------- sisi server ----------
test("server: pemanggil Lapor Kematian memakai alamat+sandi cadangan, kirim aksi/argumen apa adanya; kegagalan permanen tidak diulang", async () => {
  const S = await muatServer("supabase/functions/api/_shared/gasDrive.ts");
  const env = { GAS_CADANGAN_URL: "https://baru", GAS_CADANGAN_SECRET: "r" };
  const panggilan = [];
  const asliFetch = globalThis.fetch, asliDeno = globalThis.Deno;
  globalThis.Deno = { env: { get: (k) => env[k] } };
  try {
    globalThis.fetch = async (url, init) => { panggilan.push([url, JSON.parse(init.body)]); return new Response(JSON.stringify({ sukses: true, folderId: "F9", link: { DOKUMEN: "u1" } })); };
    const h = await S.panggilGasLaporKematian("simpanBerkasLaporKematian", { kode: "K" });
    assert.deepEqual(h, { sukses: true, folderId: "F9", link: { DOKUMEN: "u1" } });
    assert.deepEqual(panggilan, [["https://baru", { action: "simpanBerkasLaporKematian", args: ["r", { kode: "K" }] }]]);
    for (const pesan of ["Berkas DOKUMEN memakai format tidak valid. Gunakan JPG, PNG, atau PDF.", "Isi berkas DOKUMEN tidak valid: tidak sesuai dengan tipe image/jpeg.",
      "Folder Lapor Retur terbuka untuk siapa saja yang punya tautan.", "Akses ditolak.", "Folder tidak valid (bukan folder Lapor Kematian)."]) {
      let n = 0;
      globalThis.fetch = async () => { n++; return new Response(JSON.stringify({ sukses: false, pesan })); };
      assert.equal((await S.panggilGasLaporKematian("simpanBerkasLaporKematian", {})).sukses, false);
      assert.equal(n, 1, "tidak diulang: " + pesan);
    }
    let n = 0;
    globalThis.fetch = async () => { n++; return new Response(JSON.stringify({ sukses: false, pesan: "Gagal menyimpan berkas ke Drive: Service invoked too many times" })); };
    await S.panggilGasLaporKematian("simpanBerkasLaporKematian", {});
    assert.equal(n, 2, "gangguan sementara diulang satu kali");
  } finally { globalThis.fetch = asliFetch; globalThis.Deno = asliDeno; }
});

test("kecocokan server<->GAS: setiap pesan galat isi-berkas dari GAS lolos penyaring pesan server; pesan lain tidak", () => {
  const src = fs.readFileSync(new URL("../../supabase/functions/api/domains/laporKematian.ts", import.meta.url), "utf8");
  assert.match(src, /\^\(Isi berkas\|Berkas\) DOKUMEN /);
  const bagian = sumber.slice(sumber.indexOf("function periksaLaporKematian_"));
  const pesanIsi = [...bagian.matchAll(/galat: '((?:Isi berkas|Berkas) ' \+ BERKAS_KEMATIAN[^;]*?)' \}/g)];
  assert.ok(pesanIsi.length >= 3, "tiga pesan isi/format/ukuran berkas: " + pesanIsi.length);
});

test("server: tipe berkas yang diterima server sama dengan GAS (JPG/PNG/PDF) -- tidak ada tipe yang lolos server tetapi ditolak GAS", () => {
  const src = fs.readFileSync(new URL("../../supabase/functions/api/domains/laporKematian.ts", import.meta.url), "utf8");
  const server = [...src.match(/const TIPE_BERKAS = new Set\(\[(.*?)\]\)/s)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
  const gas = [...sumber.match(/const MIME_KEMATIAN = \{(.*?)\};/s)[1].matchAll(/'([^']+)':/g)].map((m) => m[1]).sort();
  assert.deepEqual(server, gas);
});
