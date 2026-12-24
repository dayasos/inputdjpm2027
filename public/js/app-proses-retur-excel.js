// Proses Retur: penyusun Excel (Tahap 5, plans/plan-proses-retur.md bagian 10). DISUSUN DI BROWSER dengan exceljs (server hanya mengirim data;
// menyusun berkas di Edge Function pernah melewati batas CPU, HTTP 546). Dimuat oleh app-proses-retur.js saat tombol unduh diklik.
//  - susunBendahara: "Perbaikan Rekening Retur ke (N) BULAN 2027.xlsx": sheet REKAP di depan + satu sheet per layanan
//    (NO, NAMA PENERIMA = nama pada rekening, NIK, LAYANAN, NO. REKENING, JUMLAH DIBAYARKAN) + baris total. Dari daftar BEKU gelombang.
//  - susunRekap: "Rekap Proses Retur BULAN 2027.xlsx": sheet Laporan, Belum Diusulkan (per kecamatan, untuk ditagih), Per Kecamatan.
// NIK dan nomor rekening ditulis sebagai TEKS (nol di depan & digit panjang utuh). Teks dari pengguna tidak pernah menjadi rumus
// (nilai string disimpan sebagai string, bukan formula).
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var WARNA_HEADER = 'FFDDE6F0';
  var WARNA_KENDALA = 'FFFDE2E2';
  var GARIS = { style: 'thin' };
  var KOTAK = { top: GARIS, left: GARIS, bottom: GARIS, right: GARIS };
  var HURUF = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  function muatExcelJS() {
    if (global.ExcelJS && global.ExcelJS.Workbook) return Promise.resolve(global.ExcelJS);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var gagal = function () { s.remove(); reject(new Error('Pustaka Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); };
      s.onload = function () { if (global.ExcelJS && global.ExcelJS.Workbook) resolve(global.ExcelJS); else gagal(); };
      s.onerror = gagal;
      s.src = '/js/vendor/exceljs.min.js?v=440';
      document.head.appendChild(s);
    });
  }

  /** Nama sheet Excel: maks 31 karakter, tanpa : \ / ? * [ ], unik (tanpa membedakan huruf besar/kecil). */
  function namaSheet(nama, terpakai) {
    var dasar = String(nama || 'Layanan').replace(/[:\\\/?*\[\]]/g, '-').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Layanan';
    var calon = dasar;
    var n = 2;
    while (terpakai[calon.toUpperCase()]) { var akhir = ' (' + n++ + ')'; calon = dasar.slice(0, 31 - akhir.length) + akhir; }
    terpakai[calon.toUpperCase()] = true;
    return calon;
  }

  function judulSel(ws, judul, jumlahKolom) {
    ws.mergeCells(1, 1, 1, jumlahKolom);
    var s = ws.getCell(1, 1);
    s.value = judul;
    s.font = { bold: true, size: 12 };
    s.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }
  function kepala(ws, baris, kolom, lebar) {
    kolom.forEach(function (k, i) {
      ws.getColumn(i + 1).width = lebar[i];
      var s = ws.getCell(baris, i + 1);
      s.value = k;
      s.font = { bold: true };
      s.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_HEADER } };
      s.border = KOTAK;
      s.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
  }
  /** Tulis satu baris data. `teksKolom`: indeks (0) yang harus TEKS; `uangKolom`: indeks berformat ribuan. */
  function isiBaris(ws, baris, nilai, teksKolom, uangKolom, warna) {
    nilai.forEach(function (v, i) {
      var s = ws.getCell(baris, i + 1);
      s.value = v;
      s.border = KOTAK;
      if (teksKolom.indexOf(i) >= 0 || typeof v === 'string') s.numFmt = '@';
      if (uangKolom.indexOf(i) >= 0) s.numFmt = '#,##0';
      if (warna) s.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: warna } };
    });
  }
  function totalBaris(ws, baris, jumlahKolom) {
    for (var k = 1; k <= jumlahKolom; k++) {
      var s = ws.getCell(baris, k);
      s.font = { bold: true };
      s.border = { top: { style: 'medium' }, left: GARIS, bottom: GARIS, right: GARIS };
    }
  }
  function halaman(ws) { ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; }

  // ---------------------------------------------------------------- bendahara
  function judulBendahara(bulan, ke) { return 'DAFTAR PERBAIKAN RETUR KE (' + ke + ') BULAN ' + bulan + ' ' + TAHUN; }
  function namaBerkasBendahara(bulan, ke) { return 'Perbaikan Rekening Retur ke (' + ke + ') ' + bulan + ' ' + TAHUN + '.xlsx'; }

  /** Kelompokkan baris beku per layanan (urutan layanan = urutan kemunculan alfabetis; urutan baris = nomor beku). */
  function perLayanan(baris) {
    var peta = {};
    baris.slice().sort(function (a, b) { return a.no - b.no; }).forEach(function (b) {
      var k = String(b.layanan || '').trim() || 'LAYANAN TIDAK DIKETAHUI';
      (peta[k] = peta[k] || []).push(b);
    });
    return Object.keys(peta).sort().map(function (k) { return { layanan: k, baris: peta[k] }; });
  }

  /** @param perbaikan {bulan, ke}; @param baris daftar beku dari ambilPerbaikanRetur. Mengembalikan Promise<ArrayBuffer>. */
  function susunBendahara(perbaikan, baris) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      var terpakai = {};
      var kelompok = perLayanan(baris);
      var judul = judulBendahara(perbaikan.bulan, perbaikan.ke);
      var adaKendala = baris.some(function (b) { return b.kendalaKemudian; });

      // REKAP di depan
      var rk = wb.addWorksheet(namaSheet('REKAP', terpakai));
      judulSel(rk, 'REKAP ' + judul, 4);
      kepala(rk, 3, ['NO', 'LAYANAN', 'JUMLAH ORANG', 'JUMLAH DIBAYARKAN'], [6, 40, 16, 22]);
      var totalOrang = 0, totalUang = 0, r = 4;
      kelompok.forEach(function (g, i) {
        var uang = g.baris.reduce(function (a, b) { return a + Number(b.jumlah || 0); }, 0);
        totalOrang += g.baris.length; totalUang += uang;
        isiBaris(rk, r++, [i + 1, g.layanan, g.baris.length, uang], [], [3], null);
      });
      rk.mergeCells(r, 1, r, 2);
      rk.getCell(r, 1).value = 'TOTAL';
      rk.getCell(r, 3).value = totalOrang;
      rk.getCell(r, 4).value = totalUang;
      rk.getCell(r, 4).numFmt = '#,##0';
      totalBaris(rk, r, 4);
      halaman(rk);

      // satu sheet per layanan
      kelompok.forEach(function (g) {
        var ws = wb.addWorksheet(namaSheet(g.layanan, terpakai));
        var kolom = ['NO', 'NAMA PENERIMA', 'NIK', 'LAYANAN', 'NO. REKENING', 'JUMLAH DIBAYARKAN'];
        var lebar = [6, 36, 20, 30, 20, 20];
        if (adaKendala) { kolom.push('KETERANGAN'); lebar.push(30); }
        judulSel(ws, judul, kolom.length);
        kepala(ws, 3, kolom, lebar);
        var jumlah = 0, n = 4;
        g.baris.forEach(function (b, i) {
          var nilai = [i + 1, String(b.namaPadaRekening || ''), String(b.nik || ''), String(b.layanan || ''), String(b.nomorRekening || ''), Number(b.jumlah || 0)];
          if (adaKendala) nilai.push(b.kendalaKemudian ? 'KENDALA: ' + b.kendalaKemudian : '');
          isiBaris(ws, n++, nilai, [1, 2, 3, 4], [5], b.kendalaKemudian ? WARNA_KENDALA : null);
          jumlah += Number(b.jumlah || 0);
        });
        ws.mergeCells(n, 1, n, 5);
        ws.getCell(n, 1).value = 'TOTAL (' + g.baris.length + ' orang)';
        ws.getCell(n, 1).alignment = { horizontal: 'right' };
        ws.getCell(n, 6).value = jumlah;
        ws.getCell(n, 6).numFmt = '#,##0';
        totalBaris(ws, n, kolom.length);
        ws.views = [{ state: 'frozen', ySplit: 3 }];
        halaman(ws);
      });
      return wb.xlsx.writeBuffer();
    });
  }

  // ---------------------------------------------------------------- rekap bulan
  var URUT_STATUS = ['DIUSULKAN', 'DIPROSES', 'KENDALA', 'SUDAH DIBAYARKAN', 'DIBATALKAN'];

  /** @param data jawaban rekapProsesRetur {bulan, laporan[], belumDiusulkan[]}. Mengembalikan Promise<ArrayBuffer>. */
  function susunRekap(data) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      var bulan = data.bulan;

      var a = wb.addWorksheet('Laporan');
      var ka = ['NO', 'TANGGAL LAPOR', 'NAMA PENERIMA', 'NIK', 'LAYANAN', 'KECAMATAN', 'KELURAHAN', 'JENIS PERBAIKAN', 'STATUS', 'PERBAIKAN KE', 'KENDALA', 'CATATAN ADMIN', 'PELAPOR', 'TANGGAL STATUS'];
      judulSel(a, 'REKAP PROSES RETUR BULAN ' + bulan + ' ' + TAHUN, ka.length);
      kepala(a, 3, ka, [6, 18, 32, 20, 28, 20, 20, 28, 18, 12, 30, 30, 24, 18]);
      data.laporan.forEach(function (l, i) {
        isiBaris(a, 4 + i, [i + 1, l.tanggal, l.nama, l.nik, l.layanan, l.kecamatan, l.kelurahan, l.jenisPerbaikan, l.status, l.perbaikanKe == null ? '' : l.perbaikanKe, l.kendala, l.catatanAdmin, l.pelapor, l.statusAt], [1, 2, 3], [], l.status === 'KENDALA' ? WARNA_KENDALA : null);
      });
      a.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(a);

      var b = wb.addWorksheet('Belum Diusulkan');
      var kb = ['NO', 'KECAMATAN', 'KELURAHAN', 'NAMA PADA REKENING', 'NIK', 'LAYANAN', 'NOMOR REKENING', 'NO. KONTAK'];
      judulSel(b, 'DATA RETUR COCOK BULAN ' + bulan + ' ' + TAHUN + ' YANG BELUM DIUSULKAN PERBAIKANNYA', kb.length);
      kepala(b, 3, kb, [6, 22, 22, 34, 20, 28, 20, 18]);
      var urut = data.belumDiusulkan.slice().sort(function (x, y) { return String(x.kecamatan).localeCompare(String(y.kecamatan)) || x.no - y.no; });
      urut.forEach(function (x, i) {
        isiBaris(b, 4 + i, [i + 1, x.kecamatan, x.kelurahan, x.namaRekeningBank, x.nik, x.layanan, x.nomorRekening, x.noKontak], [1, 2, 3, 4, 5, 6, 7], [], null);
      });
      b.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(b);

      var c = wb.addWorksheet('Per Kecamatan');
      var kc = ['NO', 'KECAMATAN', 'BELUM DIUSULKAN'].concat(URUT_STATUS).concat(['JUMLAH LAPORAN']);
      judulSel(c, 'RINGKASAN PER KECAMATAN BULAN ' + bulan + ' ' + TAHUN, kc.length);
      kepala(c, 3, kc, [6, 26, 18, 14, 14, 14, 20, 14, 16]);
      var peta = {};
      function baris(k) { var nama = String(k || '').trim() || '(TANPA KECAMATAN)'; return (peta[nama] = peta[nama] || { belum: 0, status: {}, total: 0 }); }
      data.belumDiusulkan.forEach(function (x) { baris(x.kecamatan).belum++; });
      data.laporan.forEach(function (l) { var p = baris(l.kecamatan); p.status[l.status] = (p.status[l.status] || 0) + 1; p.total++; });
      var jumlahKolom = kc.length, tot = { belum: 0, total: 0, status: {} };
      Object.keys(peta).sort().forEach(function (k, i) {
        var p = peta[k];
        var nilai = [i + 1, k, p.belum].concat(URUT_STATUS.map(function (s) { return p.status[s] || 0; })).concat([p.total]);
        isiBaris(c, 4 + i, nilai, [1], [], null);
        tot.belum += p.belum; tot.total += p.total;
        URUT_STATUS.forEach(function (s) { tot.status[s] = (tot.status[s] || 0) + (p.status[s] || 0); });
      });
      var rt = 4 + Object.keys(peta).length;
      c.mergeCells(rt, 1, rt, 2);
      c.getCell(rt, 1).value = 'TOTAL';
      c.getCell(rt, 3).value = tot.belum;
      URUT_STATUS.forEach(function (s, i) { c.getCell(rt, 4 + i).value = tot.status[s] || 0; });
      c.getCell(rt, jumlahKolom).value = tot.total;
      totalBaris(c, rt, jumlahKolom);
      halaman(c);
      return wb.xlsx.writeBuffer();
    });
  }

  function simpanBerkas(isi, nama) {
    var url = URL.createObjectURL(new Blob([isi], { type: MIME }));
    var a = document.createElement('a');
    a.href = url;
    a.download = nama;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  global.djpmProsesReturExcel = {
    susunBendahara: susunBendahara,
    susunRekap: susunRekap,
    namaBerkasBendahara: namaBerkasBendahara,
    namaBerkasRekap: function (bulan) { return 'Rekap Proses Retur ' + bulan + ' ' + TAHUN + '.xlsx'; },
    simpanBerkas: simpanBerkas
  };
})(typeof window !== 'undefined' ? window : globalThis);
