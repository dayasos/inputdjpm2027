// Unduh Excel Pembayaran (halaman Tools, khusus Admin Utama) -- dokumen DISUSUN DI BROWSER.
// Sejak 21 Des 2026: menyusun ±13 ribu baris dengan exceljs di Edge Function melewati batas CPU (HTTP 546), jadi server hanya
// mengirim data batch (aksi ambilDataExcelBatch) dan file .xlsx dibuat di sini dengan exceljs 4.4.0 yang sama (/js/vendor/exceljs.min.js).
// Tata letak = salinan unduhExcelBatch() di supabase/functions/api/domains/pembayaran.ts (+ helper _shared/excelGaya.ts).
// Kesamaannya dijaga scripts/uji/pembayaran-excel-browser.test.mjs: jangan ubah salah satu tanpa yang lain.
(function (global) {
  'use strict';

  var VERSI_PUSTAKA = '440';
  var BATAS_PUSTAKA_MS = 60000;

  // ---- salinan _shared/excelGaya.ts ----
  var HURUF_KOLOM = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  var WARNA_HEADER = 'FFDDE6F0';
  var BORDER_TIPIS = { style: 'thin' };
  var BORDER_SEL_PENUH = { top: BORDER_TIPIS, left: BORDER_TIPIS, bottom: BORDER_TIPIS, right: BORDER_TIPIS };

  function terapkanGayaJudul(ws, baris, jumlahKolom) {
    ws.mergeCells('A' + baris + ':' + HURUF_KOLOM[jumlahKolom - 1] + baris);
    var sel = ws.getCell('A' + baris);
    sel.font = { bold: true, size: 12 };
    sel.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }
  function terapkanMergeLabel(ws, baris, kolomAwal, kolomAkhir) {
    ws.mergeCells(baris, kolomAwal, baris, kolomAkhir);
  }
  function terapkanGayaHeaderKolom(ws, baris, jumlahKolom) {
    for (var kolom = 1; kolom <= jumlahKolom; kolom++) {
      var sel = ws.getCell(baris, kolom);
      sel.font = { bold: true };
      sel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_HEADER } };
      sel.border = BORDER_SEL_PENUH;
      sel.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }
  }
  function terapkanBorderData(ws, barisAwal, barisAkhir, jumlahKolom) {
    for (var baris = barisAwal; baris <= barisAkhir; baris++) {
      for (var kolom = 1; kolom <= jumlahKolom; kolom++) ws.getCell(baris, kolom).border = BORDER_SEL_PENUH;
    }
  }
  function terapkanGayaBarisTotal(ws, baris, jumlahKolom) {
    for (var kolom = 1; kolom <= jumlahKolom; kolom++) {
      var sel = ws.getCell(baris, kolom);
      sel.font = { bold: true };
      sel.border = { top: { style: 'medium' }, left: BORDER_TIPIS, bottom: BORDER_TIPIS, right: BORDER_TIPIS };
    }
  }
  function terapkanFormatUang(ws, barisAwal, barisAkhir, kolomList) {
    for (var baris = barisAwal; baris <= barisAkhir; baris++) {
      for (var i = 0; i < kolomList.length; i++) ws.getCell(baris, kolomList[i]).numFmt = '#,##0';
    }
  }

  // ---- salinan konstanta & helper domains/pembayaran.ts ----
  var MAP_LAYANAN_KODE = {
    'BILAL JENAZAH': 'BILAL', 'GURU MAGHRIB MENGAJI': 'GMM', 'PENGGALI KUBUR': 'P. KUBUR', 'IMAM MASJID': 'IMAM',
    'KHATIB JUMAT': 'KHATIB', 'NAZIR MASJID': 'N. MASJID', 'NAZIR MUSHOLLA': 'N. MUSHOLLA', 'GURU SEKOLAH MINGGU': 'GSM',
    'GURU SEKOLAH BUDDHA': 'GSB', 'GURU SEKOLAH HINDU': 'GSH', 'GURU SEKOLAH KONG HU CHU': 'GSK', 'PENATUA GEREJA': 'PENATUA',
    'PENGURUS GEREJA': 'P. GEREJA', 'PENGURUS VIHARA/KLENTENG/KUIL': 'P. KUIL', 'PETUGAS GEREJA KATOLIK': 'PGK',
    'USTADZ': 'USTADZ', 'USTADZAH': 'USTADZAH',
  };
  var NAMA_LAYANAN_DARI_KODE = {};
  Object.keys(MAP_LAYANAN_KODE).forEach(function (nama) { NAMA_LAYANAN_DARI_KODE[MAP_LAYANAN_KODE[nama]] = nama; });
  var URUTAN_LAYANAN_REKAP = [
    'BILAL', 'GMM', 'GSB', 'GSH', 'GSK', 'GSM', 'IMAM', 'KHATIB', 'N. MASJID', 'N. MUSHOLLA',
    'PENATUA', 'P. KUBUR', 'P. GEREJA', 'P. KUIL', 'PGK', 'USTADZ', 'USTADZAH',
  ];
  var LAYANAN_DISEMBUNYIKAN = ['GSK'];   // di REKAP hanya muncul bila ada datanya
  var BULAN_INDO = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI',
    'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];

  /** tanggal "YYYY-MM-DD" (dari server) -> "20 DESEMBER 2026"; kosong/tak sah -> "(BELUM DITETAPKAN)". */
  function formatTanggalSkIndo(tanggal) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tanggal || ''));
    if (!m) return '(BELUM DITETAPKAN)';
    var bulan = Number(m[2]), hari = Number(m[3]);
    if (bulan < 1 || bulan > 12 || hari < 1 || hari > 31) return '(BELUM DITETAPKAN)';
    return hari + ' ' + BULAN_INDO[bulan - 1] + ' ' + Number(m[1]);
  }

  function bangunBlokTtd(teksTtd, tahun, pejabat) {
    var kosong = { nama: '', jabatan: '', nip: '' };
    var kepala = pejabat.KEPALA_DINAS || kosong, pptk = pejabat.PPTK || kosong, bendahara = pejabat.BENDAHARA || kosong;
    return [
      ['Setuju Dibayar', '', '', '', '', '', '', teksTtd],
      [],
      ['KEPALA DINAS SOSIAL KOTA MEDAN', '', '', 'PEJABAT PELAKSANA TEKNIS KEGIATAN', '', '', '', 'YANG MEMBAYARKAN'],
      ['SELAKU PENGGUNA ANGGARAN', '', '', 'TAHUN ANGGARAN ' + tahun, '', '', '', 'BENDAHARA PENGELUARAN'],
      ['', '', '', '', '', '', '', 'DINAS SOSIAL KOTA MEDAN'],
      [], [], [], [],
      [kepala.nama, '', '', pptk.nama, '', '', '', bendahara.nama],
      [kepala.jabatan, '', '', pptk.jabatan, '', '', '', bendahara.jabatan],
      [kepala.nip, '', '', pptk.nip, '', '', '', bendahara.nip],
    ];
  }
  function bangunBlokTtdRekap(teksTtd, tahun, pptk) {
    return [
      ['', '', '', '', '', '', '', teksTtd],
      [],
      ['', '', '', '', '', '', '', 'PEJABAT PELAKSANA TEKNIS KEGIATAN'],
      ['', '', '', '', '', '', '', 'TAHUN ANGGARAN ' + tahun],
      [], [], [],
      ['', '', '', '', '', '', '', pptk.nama],
      ['', '', '', '', '', '', '', pptk.jabatan],
      ['', '', '', '', '', '', '', pptk.nip],
    ];
  }
  function terapkanMergeBlokTtd(ws, barisMulai, jumlahBaris) {
    for (var i = 0; i < jumlahBaris; i++) {
      var b = barisMulai + i;
      ws.mergeCells('A' + b + ':C' + b);
      ws.mergeCells('D' + b + ':G' + b);
      ws.mergeCells('H' + b + ':J' + b);
    }
  }
  function terapkanMergeBlokTtdRekap(ws, barisMulai, jumlahBaris) {
    for (var i = 0; i < jumlahBaris; i++) ws.mergeCells('H' + (barisMulai + i) + ':I' + (barisMulai + i));
  }
  function jumlahkan(rows, kunci) {
    return rows.reduce(function (s, r) { return s + r[kunci]; }, 0);
  }

  function namaFileBatch(batch) {
    return (batch.jenis === 'DJPM' ? 'Pembayaran Dana Jasa' : 'Pembayaran BPJS Ketenagakerjaan') +
      ' Bulan ' + batch.bulan + ' ' + batch.tahun + '.xlsx';
  }

  /**
   * Menyusun workbook dari jawaban ambilDataExcelBatch. Murni (tanpa DOM/jaringan) -> dapat diuji di Node.
   * `ExcelJS` = pustaka exceljs; `data` = { batch, baris, pejabat, sk, nomorSk, tanggalSk }.
   */
  function susunWorkbook(ExcelJS, data) {
    var batch = data.batch, baris = data.baris || [];
    var wb = new ExcelJS.Workbook();
    var teksHeader = 'BULAN : ' + batch.bulan + ' ' + batch.tahun;
    var teksTtd = 'Medan, ' + batch.bulan + ' ' + batch.tahun;

    if (batch.jenis === 'BPJS') {
      var JUMLAH_KOLOM_BPJS = 7;
      var aoaBpjs = [
        [teksHeader],
        [],
        ['NO', 'NAMA', 'NIK', 'LAYANAN', 'KECAMATAN', 'KELURAHAN', 'USIA'],
      ].concat(baris.map(function (b, i) { return [i + 1, b.nama, b.nik, b.layanan, b.kecamatan, b.kelurahan, b.umur]; }));
      var barisHeaderBpjs = 3;
      var wsB = wb.addWorksheet('BPJS TK');
      wsB.addRows(aoaBpjs);
      wsB.columns = [{ width: 5 }, { width: 28 }, { width: 18 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 8 }];
      terapkanGayaHeaderKolom(wsB, barisHeaderBpjs, JUMLAH_KOLOM_BPJS);
      terapkanBorderData(wsB, barisHeaderBpjs + 1, aoaBpjs.length, JUMLAH_KOLOM_BPJS);
      wsB.views = [{ state: 'frozen', ySplit: barisHeaderBpjs }];
      return wb;
    }

    var pejabat = {};
    (data.pejabat || []).forEach(function (p) { pejabat[p.peran] = { nama: p.nama, jabatan: p.jabatan, nip: p.nip }; });
    var pptk = pejabat.PPTK || { nama: '', jabatan: '', nip: '' };
    var skMap = {};
    (data.sk || []).forEach(function (s) { skMap[s.layanan_kode] = s.jumlah_sk; });
    var baraSkWalikota = 'BERDASARKAN SK WALI KOTA MEDAN NOMOR : ' + (data.nomorSk || '(BELUM DITETAPKAN)') +
      ' TGL ' + formatTanggalSkIndo(data.tanggalSk);

    var grup = {};
    baris.forEach(function (b) { (grup[b.layanan_kode] = grup[b.layanan_kode] || []).push(b); });

    // ---- Sheet REKAP ----
    var JUMLAH_KOLOM_REKAP = 9;
    var rekapAoa = [
      ['REKAP PEMBAYARAN PENERIMA DANA JASA PELAYANAN KEPADA WARGA PELAYAN MASYARAKAT KOTA MEDAN TAHUN ANGGARAN ' + batch.tahun],
      [],
      [teksHeader],
      ['NO', 'LAYANAN', 'SK', 'JLH DATA BAYAR', '< 65', '>= 65',
        'DIBAYARKAN KEPADA WARGA PELAYAN MASYARAKAT', 'TOTAL DIBAYARKAN', 'KETERANGAN'],
    ];
    var barisHeaderRekap = rekapAoa.length;
    var barisDataAwalRekap = barisHeaderRekap + 1;
    var totSk = 0, totBayar = 0, totBwh = 0, totAts = 0, totUang = 0;
    var urutanRekap = URUTAN_LAYANAN_REKAP.filter(function (kode) { return LAYANAN_DISEMBUNYIKAN.indexOf(kode) === -1 || (grup[kode] || []).length > 0; });
    urutanRekap.forEach(function (kode, idx) {
      var rows = grup[kode] || [];
      var bwh65 = rows.filter(function (r) { return r.umur < 65; }).length;
      var ats65 = rows.length - bwh65;
      var uang = jumlahkan(rows, 'jumlah_diterima');
      var sk = skMap[kode] === undefined || skMap[kode] === null ? null : skMap[kode];
      rekapAoa.push([idx + 1, NAMA_LAYANAN_DARI_KODE[kode] || kode, sk === null ? '-' : sk, rows.length, bwh65, ats65, uang, uang, '']);
      totSk += sk === null ? 0 : sk; totBayar += rows.length; totBwh += bwh65; totAts += ats65; totUang += uang;
    });
    var barisJumlahRekap = barisDataAwalRekap + urutanRekap.length;
    rekapAoa.push(['', 'JUMLAH', totSk, totBayar, totBwh, totAts, totUang, totUang, '']);
    rekapAoa.push([]);
    var blokTtdRekap = bangunBlokTtdRekap(teksTtd, batch.tahun, pptk);
    var barisTtdMulaiRekap = barisJumlahRekap + 2;
    rekapAoa = rekapAoa.concat(blokTtdRekap);
    var wsRekap = wb.addWorksheet('REKAP');
    wsRekap.addRows(rekapAoa);
    wsRekap.columns = [{ width: 5 }, { width: 34 }, { width: 10 }, { width: 14 }, { width: 8 }, { width: 8 }, { width: 18 }, { width: 16 }, { width: 20 }];
    terapkanGayaJudul(wsRekap, 1, JUMLAH_KOLOM_REKAP);
    terapkanGayaHeaderKolom(wsRekap, barisHeaderRekap, JUMLAH_KOLOM_REKAP);
    terapkanBorderData(wsRekap, barisDataAwalRekap, barisJumlahRekap, JUMLAH_KOLOM_REKAP);
    terapkanGayaBarisTotal(wsRekap, barisJumlahRekap, JUMLAH_KOLOM_REKAP);
    terapkanFormatUang(wsRekap, barisDataAwalRekap, barisJumlahRekap, [7, 8]);
    terapkanMergeBlokTtdRekap(wsRekap, barisTtdMulaiRekap, blokTtdRekap.length);
    wsRekap.views = [{ state: 'frozen', ySplit: barisHeaderRekap }];

    // ---- Sheet per layanan (hanya yang ada datanya, urutan tetap) ----
    var JUMLAH_KOLOM_LAYANAN = 10;
    var headerLayanan = ['NO', 'NAMA', 'NIK', 'LAYANAN', 'NO REK BANK SUMUT', 'JLH KOTOR', 'JKM', 'JKK', 'JLH JKK + JKM', 'JUMLAH DITERIMA'];
    var judulSheetLayanan = 'DAFTAR PEMBAYARAN DANA JASA PELAYANAN KEPADA WARGA PELAYAN MASYARAKAT KOTA MEDAN TAHUN ' + batch.tahun;
    URUTAN_LAYANAN_REKAP.forEach(function (kode) {
      var rows = grup[kode];
      if (!rows || rows.length === 0) return;
      var dataRows = rows.map(function (b, i) {
        return [i + 1, b.nama, b.nik, b.layanan, b.nomor_rekening, b.jumlah_kotor, b.jkm, b.jkk, b.jumlah_potongan, b.jumlah_diterima];
      });
      var totalBaris = ['JUMLAH TOTAL', '', '', '', '',
        jumlahkan(rows, 'jumlah_kotor'), jumlahkan(rows, 'jkm'), jumlahkan(rows, 'jkk'),
        jumlahkan(rows, 'jumlah_potongan'), jumlahkan(rows, 'jumlah_diterima')];
      var aoaAwal = [[judulSheetLayanan], [baraSkWalikota], [], [teksHeader], [NAMA_LAYANAN_DARI_KODE[kode] || kode], headerLayanan];
      var barisHeaderLayanan = aoaAwal.length;
      var barisDataAwalLayanan = barisHeaderLayanan + 1;
      var barisTotalLayanan = barisDataAwalLayanan + dataRows.length;
      var blokTtd = bangunBlokTtd(teksTtd, batch.tahun, pejabat);
      var barisTtdMulai = barisTotalLayanan + 2;
      var aoa = aoaAwal.concat(dataRows, [totalBaris], [[]], blokTtd);
      var namaSheet = kode.replace(/[\[\]:*?/\\]/g, '').slice(0, 31) || 'LAYANAN';
      var ws = wb.addWorksheet(namaSheet);
      ws.addRows(aoa);
      ws.columns = [{ width: 5 }, { width: 26 }, { width: 18 }, { width: 32 }, { width: 18 }, { width: 14 }, { width: 10 }, { width: 10 }, { width: 14 }, { width: 16 }];
      terapkanGayaJudul(ws, 1, JUMLAH_KOLOM_LAYANAN);
      terapkanGayaJudul(ws, 2, JUMLAH_KOLOM_LAYANAN);
      terapkanGayaHeaderKolom(ws, barisHeaderLayanan, JUMLAH_KOLOM_LAYANAN);
      terapkanBorderData(ws, barisDataAwalLayanan, barisTotalLayanan, JUMLAH_KOLOM_LAYANAN);
      terapkanGayaBarisTotal(ws, barisTotalLayanan, JUMLAH_KOLOM_LAYANAN);
      terapkanFormatUang(ws, barisDataAwalLayanan, barisTotalLayanan, [6, 7, 8, 9, 10]);
      terapkanMergeLabel(ws, barisTotalLayanan, 1, 5);
      terapkanMergeBlokTtd(ws, barisTtdMulai, blokTtd.length);
      ws.views = [{ state: 'frozen', ySplit: barisHeaderLayanan }];
    });
    return wb;
  }

  // ---- bagian browser ----
  function muatExcelJS() {
    if (global.ExcelJS && global.ExcelJS.Workbook) return Promise.resolve(global.ExcelJS);
    return new Promise(function (resolve, reject) {
      var s = global.document.createElement('script');
      var timer = setTimeout(gagal, BATAS_PUSTAKA_MS);
      function gagal() {
        clearTimeout(timer);
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('Pustaka Excel gagal dimuat. Periksa koneksi, lalu coba lagi.'));
      }
      s.onload = function () {
        clearTimeout(timer);
        if (global.ExcelJS && global.ExcelJS.Workbook) resolve(global.ExcelJS); else gagal();
      };
      s.onerror = gagal;
      s.async = true;
      s.src = '/js/vendor/exceljs.min.js?v=' + VERSI_PUSTAKA;
      global.document.head.appendChild(s);
    });
  }

  function ambilHalamanServer(token, batchId, halaman) {
    return new Promise(function (resolve, reject) {
      global.google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler(reject)
        .ambilDataExcelBatch(token, batchId, halaman);
    });
  }

  /**
   * Mengambil SEMUA halaman data batch (server mengirim per halaman, lihat ambilDataExcelBatch) dan menggabungkannya menjadi satu
   * `data` untuk susunWorkbook. Murni: `ambilHalaman(nomor)` -> Promise jawaban server. Gagal bila ada halaman gagal, versi batch
   * berubah di tengah jalan (dibuat ulang), atau jumlah baris tidak cocok. `kabar(nomor, jumlah)` opsional, untuk pesan kemajuan.
   */
  function kumpulkanHalaman(ambilHalaman, kabar) {
    return ambilHalaman(0).then(function (awal) {
      if (!awal || !awal.sukses) return awal;
      var data = {
        sukses: true, batch: awal.batch, pejabat: awal.pejabat, sk: awal.sk, nomorSk: awal.nomorSk, tanggalSk: awal.tanggalSk,
        baris: (awal.baris || []).slice(),
      };
      var berikut = function (nomor) {
        if (nomor >= awal.jumlahHalaman) {
          if (data.baris.length !== awal.totalBaris) {
            return { sukses: false, pesan: 'Data Excel tidak lengkap (' + data.baris.length + ' dari ' + awal.totalBaris + ' baris). Silakan coba lagi.' };
          }
          return data;
        }
        if (kabar) kabar(nomor + 1, awal.jumlahHalaman);
        return ambilHalaman(nomor).then(function (res) {
          if (!res || !res.sukses) return res;
          if (res.versiBatch !== awal.versiBatch || res.totalBaris !== awal.totalBaris || res.halaman !== nomor) {
            return { sukses: false, pesan: 'Data pembayaran ini baru saja dibuat ulang. Silakan klik Excel sekali lagi.' };
          }
          Array.prototype.push.apply(data.baris, res.baris || []);
          return berikut(nomor + 1);
        });
      };
      return berikut(1);
    });
  }

  function simpanFile(isi, namaFile) {
    var blob = new Blob([isi], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = global.URL.createObjectURL(blob);
    var a = global.document.createElement('a');
    a.href = url;
    a.download = namaFile;
    global.document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { global.URL.revokeObjectURL(url); }, 10000);
  }

  var sedangJalan = false;
  /** Dipanggil tombol Excel di daftar batch (window.toolsDownloadBatch di app-transaksi.js). */
  function unduh(token, batchId) {
    if (sedangJalan) { global.tampilkanToast('File Excel sedang disiapkan, tunggu sebentar.', 'info'); return; }
    sedangJalan = true;
    global.tampilkanToast('Menyiapkan file Excel...', 'info');
    var ambil = function (nomor) { return ambilHalamanServer(token, batchId, nomor); };
    Promise.all([kumpulkanHalaman(ambil), muatExcelJS()])
      .then(function (hasil) {
        var res = hasil[0], ExcelJS = hasil[1];
        if (!res || !res.sukses) {
          global.tampilkanToast('Gagal: ' + (res ? res.pesan : 'tidak diketahui'), 'gagal', { durasi: 6000 });
          return null;
        }
        var wb = susunWorkbook(ExcelJS, res);
        return wb.xlsx.writeBuffer().then(function (buf) { simpanFile(buf, namaFileBatch(res.batch)); });
      })
      .catch(function (err) {
        global.tampilkanToast(typeof global.pesanErrorRamah === 'function' ? global.pesanErrorRamah(err) : String(err && err.message || err), 'gagal', { durasi: 6000 });
      })
      .then(function () { sedangJalan = false; });
  }

  var sedangHapus = false;
  /**
   * Dipanggil tombol Hapus di daftar batch (window.toolsHapusBatch di app-transaksi.js). Minta konfirmasi dulu; server memeriksa
   * ulang hak Admin Utama. `sesudah` (opsional) dipanggil setelah berhasil, mis. memuat ulang daftar batch.
   */
  function hapus(token, batchId, label, sesudah) {
    if (sedangHapus || sedangJalan) {
      global.tampilkanToast(sedangHapus ? 'Penghapusan sedang diproses, tunggu sebentar.' : 'File Excel sedang disiapkan, tunggu sampai selesai.', 'info');
      return Promise.resolve(false);
    }
    return Promise.resolve(global.konfirmasiAksi({
      judul: 'Hapus Data Pembayaran',
      pesan: 'Data pembayaran ' + (label || 'ini') + ' akan dihapus permanen dari aplikasi, termasuk seluruh daftar penerimanya.\n\n'
        + 'Data penerima tidak berubah, dan file Excel yang sudah diunduh tidak terpengaruh. Bila perlu, data pembayaran bisa dibuat lagi '
        + 'lewat Buat Batch (dihitung dari data saat itu).\n\nLanjutkan menghapus?',
      tipe: 'danger',
      teksBatal: 'Batal',
      teksKonfirmasi: 'Ya, Hapus',
    })).then(function (setuju) {
      if (!setuju) return false;
      if (sedangHapus) return false;   // dua dialog sempat terbuka (klik sangat cepat): hanya satu permintaan yang dikirim
      sedangHapus = true;
      return new Promise(function (selesai) {
        global.google.script.run
          .withSuccessHandler(function (res) {
            sedangHapus = false;
            if (!res || !res.sukses) {
              global.tampilkanToast('Gagal: ' + (res ? res.pesan : 'tidak diketahui'), 'gagal', { durasi: 6000 });
              selesai(false);
              return;
            }
            global.tampilkanToast(res.pesan || 'Data pembayaran berhasil dihapus.', 'sukses');
            var pratinjau = global.document.getElementById('tools-preview-rekap');
            if (pratinjau) pratinjau.innerHTML = '';
            if (typeof sesudah === 'function') sesudah();
            selesai(true);
          })
          .withFailureHandler(function (err) {
            sedangHapus = false;
            global.tampilkanToast(typeof global.pesanErrorRamah === 'function' ? global.pesanErrorRamah(err) : String(err && err.message || err), 'gagal', { durasi: 6000 });
            selesai(false);
          })
          .hapusBatchPembayaran(token, batchId);
      });
    });
  }

  global.DJPMPembayaranExcel = {
    susunWorkbook: susunWorkbook, kumpulkanHalaman: kumpulkanHalaman, namaFileBatch: namaFileBatch,
    formatTanggalSkIndo: formatTanggalSkIndo, unduh: unduh, hapus: hapus,
  };
})(typeof window !== 'undefined' ? window : globalThis);
