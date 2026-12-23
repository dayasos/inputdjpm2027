/**
 * CADANGAN DATA RETUR DJPM -- proyek Apps Script TERSENDIRI (bukan proyek unggah berkas).
 * Menerima berkas Excel data retur dari server aplikasi lalu menyimpannya di folder Drive.
 * Satu berkas per bulan: Data_Retur_<BULAN>_<TAHUN>.xlsx. Berkas tidak dibagikan: hanya mengikuti akses folder.
 *
 * PASANG: (1) jalankan siapkan() sekali, (2) Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone),
 * (3) isi GAS_CADANGAN_URL dan GAS_CADANGAN_SECRET di Supabase > Edge Functions > Secrets.
 * MEMPERBARUI (URL tetap): tempel kode terbaru, jalankan siapkan() lagi (bila diminta izin baru), lalu Deploy > Manage deployments >
 * ikon pensil > Version: New version > Deploy.
 *
 * AKSI (semua WAJIB menyertakan kata sandi RAHASIA di args[0]; hanya Edge Function yang memegangnya):
 *   simpanCadanganRetur    -> args [rahasia, {namaBerkas, dataBase64}]   : cadangan Excel Data Retur bulanan
 *   simpanBerkasLaporRetur -> args [rahasia, {bulan, kecamatan, nama, nik, kode, berkas:{KTP:{mimeType,dataBase64}, BUKU_REKENING:{...}}}]
 *                             : berkas Lapor Retur ke ROOT/<BULAN>/<KECAMATAN>/<NAMA (NIK)>/ (PRIVAT, tidak dibagikan)
 *   buangBerkasLaporRetur  -> args [rahasia, {folderId, kode}]           : berkas satu laporan (hanya yang bertanda kode itu) ke Sampah
 *   simpanBerkasLaporKematian -> args [rahasia, {kecamatan, nama, nik, kode, berkas:{DOKUMEN:{mimeType,dataBase64}}}]
 *                             : dokumen Lapor Kematian & Tidak Aktif ke ROOT/LAPOR KEMATIAN/<KECAMATAN>/<NAMA (NIK)>/DOKUMEN_<kode>.<ext> (PRIVAT)
 *   buangBerkasLaporKematian -> args [rahasia, {folderId, kode}]         : dokumen satu laporan (hanya DOKUMEN_<kode>) ke Sampah
 * Rencana: plans/plan-lapor-retur.md (Tahap 2), plans/plan-lapor-kematian.md (Tahap 3).
 */
const FOLDER_ID = '1GdzJJtuIoVnWH9f0MLMV5mcDVur6IBQb';
const POLA_NAMA = /^Data_Retur_(JANUARI|FEBRUARI|MARET|APRIL|MEI|JUNI|JULI|AGUSTUS|SEPTEMBER|OKTOBER|NOVEMBER|DESEMBER)_20\d\d\.xlsx$/;
const MAKS_BASE64 = 4 * 1024 * 1024;

// ---- Lapor Retur: berkas KTP + buku rekening penerima (data pribadi: folder harus PRIVAT, berkas tidak dibagikan) ----
const FOLDER_LAPOR_ID = '1TwJFrOQeFG-gRiVczWahj66efoXcIj-5';
const BULAN_SAH = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
const BERKAS_LAPOR = ['KTP', 'BUKU_REKENING'];
const MAKS_BYTE_BERKAS = 2 * 1024 * 1024;                          // 2 MB per berkas (gambar dikompres di browser; PDF tidak)
const MAKS_BASE64_BERKAS = Math.ceil(MAKS_BYTE_BERKAS / 3) * 4 + 8;
const TUNGGU_KUNCI_MS = 20000;
const MIME_LAPOR = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif', 'application/pdf': '.pdf' };

/** Jalankan SEKALI dari editor: memberi izin Drive, memeriksa folder, dan membuat kata sandi. */
function siapkan() {
    const folder = DriveApp.getFolderById(FOLDER_ID);
    Logger.log('Folder: ' + folder.getName() + ' | akses: ' + folder.getSharingAccess() + '  (harus PRIVATE)');
    const folderLapor = DriveApp.getFolderById(FOLDER_LAPOR_ID);
    Logger.log('Folder Lapor Retur: ' + folderLapor.getName() + ' | akses: ' + folderLapor.getSharingAccess() + '  (harus PRIVATE)');
    const props = PropertiesService.getScriptProperties();
    let rahasia = props.getProperty('RAHASIA');
    if (!rahasia) {
        rahasia = Utilities.getUuid() + Utilities.getUuid();
        props.setProperty('RAHASIA', rahasia);
    }
    Logger.log('GAS_CADANGAN_SECRET (salin ke Supabase, jangan dikirim ke siapa pun): ' + rahasia);
}

function jawab_(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
    return jawab_({ sukses: true, pesan: 'Cadangan Retur DJPM aktif' });
}

function doPost(e) {
    try {
        const permintaan = JSON.parse((e && e.postData && e.postData.contents) || '{}');
        const args = permintaan.args || [];
        const rahasia = PropertiesService.getScriptProperties().getProperty('RAHASIA');
        if (!rahasia || args[0] !== rahasia) return jawab_({ sukses: false, pesan: 'Akses ditolak.' });
        const aksi = permintaan.action;
        if (aksi === 'simpanCadanganRetur') return jawab_(simpanCadanganRetur_(args[1] || {}));
        if (aksi === 'simpanBerkasLaporRetur') return jawab_(simpanBerkasLaporRetur_(args[1] || {}));
        if (aksi === 'buangBerkasLaporRetur') return jawab_(buangBerkasLaporRetur_(args[1] || {}));
        if (aksi === 'simpanBerkasLaporKematian') return jawab_(simpanBerkasLaporKematian_(args[1] || {}));
        if (aksi === 'buangBerkasLaporKematian') return jawab_(buangBerkasLaporKematian_(args[1] || {}));
        return jawab_({ sukses: false, pesan: 'Aksi tidak dikenali.' });
    } catch (err) {
        return jawab_({ sukses: false, pesan: 'Error skrip cadangan: ' + err });
    }
}

function simpanCadanganRetur_(konteks) {
    const nama = String(konteks.namaBerkas || '');
    const data = String(konteks.dataBase64 || '');
    if (!POLA_NAMA.test(nama)) return { sukses: false, pesan: 'Nama berkas cadangan tidak valid.' };
    if (!data || data.length > MAKS_BASE64) return { sukses: false, pesan: 'Isi berkas cadangan tidak valid (kosong atau terlalu besar).' };

    const kunci = LockService.getScriptLock();
    kunci.waitLock(15000);
    try {
        const folder = DriveApp.getFolderById(FOLDER_ID);
        // Data retur memuat NIK: jangan menulis ke folder yang bisa dibuka siapa saja yang punya tautan.
        const akses = folder.getSharingAccess();
        if (akses === DriveApp.Access.ANYONE || akses === DriveApp.Access.ANYONE_WITH_LINK) {
            return { sukses: false, pesan: 'Folder cadangan terbuka untuk siapa saja yang punya tautan. Ubah aksesnya menjadi Dibatasi, lalu cadangkan lagi.' };
        }

        const lama = [];
        const iter = folder.getFilesByName(nama);
        while (iter.hasNext()) lama.push(iter.next());

        const blob = Utilities.newBlob(Utilities.base64Decode(data), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', nama);
        folder.createFile(blob);
        // Yang lama dibuang SESUDAH yang baru berhasil dibuat: tidak pernah ada saat tanpa cadangan.
        lama.forEach(function (f) { f.setTrashed(true); });
        return { sukses: true };
    } finally {
        kunci.releaseLock();
    }
}


// ===========================================================================
// LAPOR RETUR (Tahap 2)
// ===========================================================================

/** Tanda tangan isi berkas harus cocok dengan tipe yang dinyatakan (mencegah berkas sembarang menyamar sebagai gambar/PDF). */
function bytesCocokMime_(bytes, mime) {
    const b = function (i) { return (bytes[i] || 0) & 0xff; };
    const teks = function (dari, panjang) { let t = ''; for (let i = dari; i < dari + panjang; i++) t += String.fromCharCode(b(i)); return t; };
    if (bytes.length < 12) return false;
    if (mime === 'image/jpeg' || mime === 'image/jpg') return b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff;
    if (mime === 'image/png') return b(0) === 0x89 && teks(1, 3) === 'PNG';
    if (mime === 'application/pdf') return teks(0, 4) === '%PDF';
    if (mime === 'image/webp') return teks(0, 4) === 'RIFF' && teks(8, 4) === 'WEBP';
    if (mime === 'image/heic' || mime === 'image/heif') return teks(4, 4) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(teks(8, 4));
    return false;
}

function bersihNamaDrive_(v) {
    return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().substring(0, 100);
}

/** Memeriksa SEMUA masukan tanpa menyentuh Drive. Mengembalikan {galat} atau {data}. */
function periksaLaporRetur_(k) {
    const bulan = String(k.bulan || '').trim().toUpperCase();
    if (BULAN_SAH.indexOf(bulan) === -1) return { galat: 'Bulan tidak valid.' };
    const nik = String(k.nik || '');
    if (!/^\d{16}$/.test(nik)) return { galat: 'NIK tidak valid (harus 16 digit angka).' };
    const kode = String(k.kode || '');
    if (!/^[A-Z0-9]{8,16}$/.test(kode)) return { galat: 'Kode laporan tidak valid.' };
    const kecamatan = bersihNamaDrive_(k.kecamatan);
    const nama = bersihNamaDrive_(k.nama);
    if (!kecamatan) return { galat: 'Kecamatan tidak valid.' };
    if (!nama) return { galat: 'Nama penerima tidak valid.' };

    const berkas = k.berkas || {};
    const kunci = Object.keys(berkas);
    if (kunci.length !== BERKAS_LAPOR.length || BERKAS_LAPOR.some(function (n) { return !berkas[n]; })) {
        return { galat: 'Berkas tidak valid: wajib tepat Foto KTP dan Foto Buku Rekening.' };
    }
    const siap = {};
    for (let i = 0; i < BERKAS_LAPOR.length; i++) {
        const n = BERKAS_LAPOR[i];
        const mime = String(berkas[n].mimeType || '').trim().toLowerCase();
        const b64 = String(berkas[n].dataBase64 || '');
        if (!MIME_LAPOR[mime]) return { galat: 'Berkas ' + n + ' memakai format tidak valid. Gunakan JPG, PNG, WEBP, HEIC, atau PDF.' };
        if (!b64 || b64.length > MAKS_BASE64_BERKAS) return { galat: 'Berkas ' + n + ' tidak valid (kosong atau melebihi 2 MB).' };
        const bytes = Utilities.base64Decode(b64);
        if (!bytes || bytes.length === 0 || bytes.length > MAKS_BYTE_BERKAS) return { galat: 'Berkas ' + n + ' tidak valid (kosong atau melebihi 2 MB).' };
        if (!bytesCocokMime_(bytes, mime)) return { galat: 'Isi berkas ' + n + ' tidak valid: tidak sesuai dengan tipe ' + mime + '.' };
        siap[n] = { mime: mime, ekstensi: MIME_LAPOR[mime], bytes: bytes };
    }
    return { data: { bulan: bulan, nik: nik, kode: kode, kecamatan: kecamatan, nama: nama, berkas: siap } };
}

// ---- Pembantu BERSAMA Lapor Retur + Lapor Kematian (2026-12-23) ----
// Pencarian DriveApp (getFoldersByName / getFiles) DAPAT ikut mengembalikan item di Sampah: item di Sampah TIDAK PERNAH dipilih atau dipakai ulang.
// (Pembantu lama folderAnak_/folderTertua_/buangBerkasBernamaDasar_ dihapus: memilih folder tertua termasuk yang di Sampah, dan membuang berkas
// berkode sama sebelum membuat ulang -- bisa mematikan tautan yang sudah diterima server bila percobaan pertama masih berjalan.)

function terbukaUntukUmum_(folder) {
    const akses = folder.getSharingAccess();
    return akses === DriveApp.Access.ANYONE || akses === DriveApp.Access.ANYONE_WITH_LINK;
}

/** Anak folder bernama itu yang TIDAK di Sampah (tertua bila kembar akibat balapan); dibuat bila belum ada. */
function folderAnakAktif_(induk, nama) {
    const iter = induk.getFoldersByName(nama);
    let terpilih = null;
    while (iter.hasNext()) {
        const f = iter.next();
        if (f.isTrashed()) continue;
        if (!terpilih || f.getDateCreated().getTime() < terpilih.getDateCreated().getTime()) terpilih = f;
    }
    return terpilih || induk.createFolder(nama);
}

function namaTanpaEkstensi_(nama) {
    const n = String(nama);
    const titik = n.lastIndexOf('.');
    return titik === -1 ? n : n.substring(0, titik);
}

/** Berkas (bukan di Sampah) yang nama tanpa ekstensinya persis `dasar`, atau null. */
function berkasAktifBernamaDasar_(folder, dasar) {
    const iter = folder.getFiles();
    while (iter.hasNext()) {
        const f = iter.next();
        if (!f.isTrashed() && namaTanpaEkstensi_(f.getName()) === dasar) return f;
    }
    return null;
}

/** Folder harus turunan FOLDER_LAPOR_ID (bukan akarnya sendiri), paling dalam 4 tingkat. */
function dalamFolderLapor_(folder) {
    if (folder.getId() === FOLDER_LAPOR_ID) return false;
    let cur = folder;
    for (let i = 0; i < 4; i++) {
        const induk = cur.getParents();
        if (!induk.hasNext()) return false;
        cur = induk.next();
        if (cur.getId() === FOLDER_LAPOR_ID) return true;
    }
    return false;
}

function akarLaporTertutup_() {
    const akar = DriveApp.getFolderById(FOLDER_LAPOR_ID);
    const akses = akar.getSharingAccess();
    if (akses === DriveApp.Access.ANYONE || akses === DriveApp.Access.ANYONE_WITH_LINK) return null;
    return akar;
}

const PESAN_AKAR_TERBUKA = 'Folder Lapor Retur terbuka untuk siapa saja yang punya tautan. Ubah aksesnya menjadi Dibatasi, lalu coba lagi.';

function simpanBerkasLaporRetur_(konteks) {
    const p = periksaLaporRetur_(konteks);
    if (p.galat) return { sukses: false, pesan: p.galat };
    const d = p.data;

    const akar = akarLaporTertutup_();
    if (!akar) return { sukses: false, pesan: PESAN_AKAR_TERBUKA };

    // Folder dipakai bersama banyak pelapor: pembuatannya dikunci (singkat). Penulisan berkas SESUDAH kunci dilepas.
    let rantai;
    const kunci = LockService.getScriptLock();
    kunci.waitLock(TUNGGU_KUNCI_MS);
    try {
        const fBulan = folderAnakAktif_(akar, d.bulan);
        const fKecamatan = folderAnakAktif_(fBulan, d.kecamatan);
        rantai = [fBulan, fKecamatan, folderAnakAktif_(fKecamatan, d.nama + ' (' + d.nik + ')')];
    } finally {
        kunci.releaseLock();
    }
    // Berkas mewarisi akses SEMUA folder di atasnya: satu saja yang dibagikan "siapa saja yang punya tautan" = KTP/buku rekening ikut terbuka.
    if (rantai.some(terbukaUntukUmum_)) return { sukses: false, pesan: PESAN_AKAR_TERBUKA };
    const folder = rantai[2];

    // Nama berkas memuat KODE laporan: laporan lain untuk NIK yang sama (mis. sesudah dibatalkan) tidak pernah saling menimpa.
    // Kode SAMA = pengulangan permintaan yang sama oleh server (percobaan pertama bisa masih berjalan di Google walau server sudah berhenti menunggu):
    // berkas yang sudah ada DIPAKAI ULANG dan tidak dibuang -- membuangnya bisa mematikan tautan yang sudah diterima server.
    // Bila gagal di tengah, HANYA berkas yang dibuat permintaan INI yang dibuang (yang dipakai ulang tidak).
    const dibuat = [];
    try {
        const link = {};
        for (let i = 0; i < BERKAS_LAPOR.length; i++) {
            const n = BERKAS_LAPOR[i];
            const dasar = n + '_' + d.kode;
            const sudahAda = berkasAktifBernamaDasar_(folder, dasar);
            if (sudahAda) { link[n] = sudahAda.getUrl(); continue; }
            const blob = Utilities.newBlob(d.berkas[n].bytes, d.berkas[n].mime, dasar + d.berkas[n].ekstensi);
            const file = folder.createFile(blob);
            dibuat.push(file);
            link[n] = file.getUrl();
        }
        return { sukses: true, folderId: folder.getId(), link: link };
    } catch (err) {
        // Jangan tinggalkan setengah pasang: yang sudah terbuat pada permintaan ini dibuang.
        dibuat.forEach(function (f) { try { f.setTrashed(true); } catch (_e) { } });
        return { sukses: false, pesan: 'Gagal menyimpan berkas ke Drive: ' + err };
    }
}

function buangBerkasLaporRetur_(konteks) {
    const kode = String(konteks.kode || '');
    const idFolder = String(konteks.folderId || '').trim();
    if (!/^[A-Z0-9]{8,16}$/.test(kode)) return { sukses: false, pesan: 'Kode laporan tidak valid.' };
    if (!idFolder) return { sukses: false, pesan: 'Folder tidak valid.' };
    let folder;
    try {
        folder = DriveApp.getFolderById(idFolder);
    } catch (_e) {
        return { sukses: true, jumlah: 0, sudahTiada: true };      // folder sudah tidak ada: tidak ada yang perlu dibuang
    }
    if (folder.isTrashed()) return { sukses: true, jumlah: 0, sudahTiada: true };
    if (!dalamFolderLapor_(folder)) return { sukses: false, pesan: 'Folder tidak valid (bukan folder Lapor Retur).' };
    let jumlah = 0;
    for (let i = 0; i < BERKAS_LAPOR.length; i++) {
        const dasar = BERKAS_LAPOR[i] + '_' + kode;
        const iter = folder.getFiles();
        while (iter.hasNext()) {
            const f = iter.next();
            if (!f.isTrashed() && namaTanpaEkstensi_(f.getName()) === dasar) { f.setTrashed(true); jumlah++; }   // kembar (balapan) ikut dibuang
        }
    }
    return { sukses: true, jumlah: jumlah };
}


// ===========================================================================
// LAPOR KEMATIAN & TIDAK AKTIF (Tahap 3)
// Dokumen pendukung (akta kematian / surat keterangan / surat pengunduran diri, dst.) -- data pribadi: folder PRIVAT, berkas tidak dibagikan.
// Letak: ROOT (FOLDER_LAPOR_ID, sama dengan Lapor Retur) / LAPOR KEMATIAN / <KECAMATAN> / <NAMA (NIK)> / DOKUMEN_<kode>.<ext>
// Memakai pembantu bersama (bytesCocokMime_, bersihNamaDrive_, akarLaporTertutup_, terbukaUntukUmum_, folderAnakAktif_, berkasAktifBernamaDasar_,
// namaTanpaEkstensi_) -- lihat bagian Lapor Retur.
// Pesan galat tentang ISI BERKAS diawali "Berkas DOKUMEN ..." / "Isi berkas DOKUMEN ...": server (domains/laporKematian.ts) hanya meneruskan pesan
// berawalan itu ke petugas; pesan lain disembunyikan dan dicatat untuk Admin.
// ===========================================================================
const NAMA_FOLDER_KEMATIAN = 'LAPOR KEMATIAN';
const BERKAS_KEMATIAN = 'DOKUMEN';
// Lebih sempit dari Lapor Retur: JPG/PNG/PDF saja (keputusan K5; HEIC/WEBP tidak dapat dibuka di semua perangkat Admin).
const MIME_KEMATIAN = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'application/pdf': '.pdf' };

/** Memeriksa SEMUA masukan tanpa menyentuh Drive. Mengembalikan {galat} atau {data}. */
function periksaLaporKematian_(k) {
    const nik = String(k.nik || '');
    if (!/^\d{16}$/.test(nik)) return { galat: 'NIK tidak valid (harus 16 digit angka).' };
    const kode = String(k.kode || '');
    if (!/^[A-Z0-9]{8,16}$/.test(kode)) return { galat: 'Kode laporan tidak valid.' };
    const kecamatan = bersihNamaDrive_(k.kecamatan);
    const nama = bersihNamaDrive_(k.nama);
    if (!kecamatan) return { galat: 'Kecamatan tidak valid.' };
    if (!nama) return { galat: 'Nama penerima tidak valid.' };

    const berkas = k.berkas || {};
    const kunci = Object.keys(berkas);
    if (kunci.length !== 1 || kunci[0] !== BERKAS_KEMATIAN || !berkas[BERKAS_KEMATIAN]) {
        return { galat: 'Berkas tidak valid: wajib tepat satu Dokumen pendukung.' };
    }
    const mime = String(berkas[BERKAS_KEMATIAN].mimeType || '').trim().toLowerCase();
    const b64 = String(berkas[BERKAS_KEMATIAN].dataBase64 || '');
    if (!MIME_KEMATIAN[mime]) return { galat: 'Berkas ' + BERKAS_KEMATIAN + ' memakai format tidak valid. Gunakan JPG, PNG, atau PDF.' };
    if (!b64 || b64.length > MAKS_BASE64_BERKAS) return { galat: 'Berkas ' + BERKAS_KEMATIAN + ' tidak valid (kosong atau melebihi 2 MB).' };
    const bytes = Utilities.base64Decode(b64);
    if (!bytes || bytes.length === 0 || bytes.length > MAKS_BYTE_BERKAS) return { galat: 'Berkas ' + BERKAS_KEMATIAN + ' tidak valid (kosong atau melebihi 2 MB).' };
    if (!bytesCocokMime_(bytes, mime)) return { galat: 'Isi berkas ' + BERKAS_KEMATIAN + ' tidak valid: tidak sesuai dengan tipe ' + mime + '.' };
    return { data: { nik: nik, kode: kode, kecamatan: kecamatan, nama: nama, mime: mime, ekstensi: MIME_KEMATIAN[mime], bytes: bytes } };
}

function simpanBerkasLaporKematian_(konteks) {
    const p = periksaLaporKematian_(konteks);
    if (p.galat) return { sukses: false, pesan: p.galat };
    const d = p.data;

    const akar = akarLaporTertutup_();
    if (!akar) return { sukses: false, pesan: PESAN_AKAR_TERBUKA };

    // Folder dipakai bersama banyak pelapor: pembuatannya dikunci (singkat). Penulisan berkas SESUDAH kunci dilepas.
    let rantai;
    const kunci = LockService.getScriptLock();
    kunci.waitLock(TUNGGU_KUNCI_MS);
    try {
        const fKematian = folderAnakAktif_(akar, NAMA_FOLDER_KEMATIAN);
        const fKecamatan = folderAnakAktif_(fKematian, d.kecamatan);
        rantai = [fKematian, fKecamatan, folderAnakAktif_(fKecamatan, d.nama + ' (' + d.nik + ')')];
    } finally {
        kunci.releaseLock();
    }
    // Berkas mewarisi akses SEMUA folder di atasnya: satu saja yang dibagikan "siapa saja yang punya tautan" = dokumen ikut terbuka.
    if (rantai.some(terbukaUntukUmum_)) return { sukses: false, pesan: PESAN_KEMATIAN_TERBUKA };
    const folder = rantai[2];

    // Nama berkas memuat KODE laporan: laporan lain untuk NIK yang sama (mis. sesudah Aktifkan Kembali lalu dilaporkan lagi) tidak saling menimpa.
    // Kode SAMA = pengulangan permintaan yang sama oleh server (percobaan pertama bisa masih berjalan di Google walau server sudah berhenti menunggu):
    // berkas yang sudah ada DIPAKAI ULANG dan TIDAK PERNAH dibuang di sini -- membuangnya bisa mematikan tautan yang sudah diterima server.
    let file = null;
    try {
        const dasar = BERKAS_KEMATIAN + '_' + d.kode;
        const sudahAda = berkasAktifBernamaDasar_(folder, dasar);
        if (sudahAda) return { sukses: true, folderId: folder.getId(), link: { DOKUMEN: sudahAda.getUrl() } };
        file = folder.createFile(Utilities.newBlob(d.bytes, d.mime, dasar + d.ekstensi));
        const link = {};
        link[BERKAS_KEMATIAN] = file.getUrl();
        return { sukses: true, folderId: folder.getId(), link: link };
    } catch (err) {
        if (file) { try { file.setTrashed(true); } catch (_e) { } }
        return { sukses: false, pesan: 'Gagal menyimpan berkas ke Drive: ' + err };
    }
}

const PESAN_KEMATIAN_TERBUKA = 'Folder Lapor Kematian terbuka untuk siapa saja yang punya tautan. Ubah aksesnya menjadi Dibatasi, lalu coba lagi.';

/** Folder penerima harus tepat: ROOT / LAPOR KEMATIAN / <kecamatan> / <folder ini>. (Folder Lapor Retur atau tingkat lain ditolak.) */
function dalamFolderKematian_(folder) {
    const p1 = folder.getParents();
    if (!p1.hasNext()) return false;
    const p2 = p1.next().getParents();                  // induk = folder kecamatan
    if (!p2.hasNext()) return false;
    const folderKematian = p2.next();                   // induknya harus "LAPOR KEMATIAN"
    if (folderKematian.getName() !== NAMA_FOLDER_KEMATIAN) return false;
    const p3 = folderKematian.getParents();
    return p3.hasNext() && p3.next().getId() === FOLDER_LAPOR_ID;
}

function buangBerkasLaporKematian_(konteks) {
    const kode = String(konteks.kode || '');
    const idFolder = String(konteks.folderId || '').trim();
    if (!/^[A-Z0-9]{8,16}$/.test(kode)) return { sukses: false, pesan: 'Kode laporan tidak valid.' };
    if (!idFolder) return { sukses: false, pesan: 'Folder tidak valid.' };
    let folder;
    try {
        folder = DriveApp.getFolderById(idFolder);
    } catch (_e) {
        return { sukses: true, jumlah: 0, sudahTiada: true };      // folder sudah tidak ada: tidak ada yang perlu dibuang
    }
    if (folder.isTrashed()) return { sukses: true, jumlah: 0, sudahTiada: true };
    if (!dalamFolderKematian_(folder)) return { sukses: false, pesan: 'Folder tidak valid (bukan folder Lapor Kematian).' };
    const dasar = BERKAS_KEMATIAN + '_' + kode;
    let jumlah = 0;
    const iter = folder.getFiles();
    while (iter.hasNext()) {
        const f = iter.next();
        if (!f.isTrashed() && namaTanpaEkstensi_(f.getName()) === dasar) { f.setTrashed(true); jumlah++; }   // kembar (balapan) ikut dibuang
    }
    return { sukses: true, jumlah: jumlah };
}
