/**
 * CADANGAN DATA RETUR DJPM -- proyek Apps Script TERSENDIRI (bukan proyek unggah berkas).
 * Menerima berkas Excel data retur dari server aplikasi lalu menyimpannya di folder Drive.
 * Satu berkas per bulan: Data_Retur_<BULAN>_<TAHUN>.xlsx. Berkas tidak dibagikan: hanya mengikuti akses folder.
 *
 * PASANG: (1) jalankan siapkan() sekali, (2) Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone),
 * (3) isi GAS_CADANGAN_URL dan GAS_CADANGAN_SECRET di Supabase > Edge Functions > Secrets.
 */
const FOLDER_ID = '1GdzJJtuIoVnWH9f0MLMV5mcDVur6IBQb';
const POLA_NAMA = /^Data_Retur_(JANUARI|FEBRUARI|MARET|APRIL|MEI|JUNI|JULI|AGUSTUS|SEPTEMBER|OKTOBER|NOVEMBER|DESEMBER)_20\d\d\.xlsx$/;
const MAKS_BASE64 = 4 * 1024 * 1024;

/** Jalankan SEKALI dari editor: memberi izin Drive, memeriksa folder, dan membuat kata sandi. */
function siapkan() {
    const folder = DriveApp.getFolderById(FOLDER_ID);
    Logger.log('Folder: ' + folder.getName() + ' | akses: ' + folder.getSharingAccess() + '  (harus PRIVATE)');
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
        if (permintaan.action !== 'simpanCadanganRetur') return jawab_({ sukses: false, pesan: 'Aksi tidak dikenali.' });
        return jawab_(simpanCadanganRetur_(args[1] || {}));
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
