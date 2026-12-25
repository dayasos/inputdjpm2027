// Realisasi BPJS TK Tahap B4: penyusun Excel "Realisasi BPJS TK <BULAN> 2027.xlsx" (plans/plan-realisasi-bpjs.md bagian 4.7). DISUSUN DI BROWSER
// dengan exceljs (server hanya mengirim data). Dimuat oleh app-realisasi-bpjs.js saat tombol Unduh Excel diklik. Lembar:
//  1. BPJS TK Bayar          : SAMA dengan sheet lama: NO | NAMA | NIK | LAYANAN | KECAMATAN | KELURAHAN; judul kolom baris 1, data mulai baris 2;
//                              tanpa judul laporan, tanpa iuran, tanpa total; hanya peserta DIBAYAR, urutan invoice; NAMA = nama penerima (P4/BR11).
//  2. Tidak Dibayarkan       : tidak ada di data 2027 + status bukan AKTIF, dengan alasan dan jumlah (bahan untuk BPJS TK).
//  3. Rekap per Layanan      : usulan vs dibayar per layanan + baris tidak dibayarkan/total invoice + ringkas BR13.
//  4. Ditagih Tidak Diusulkan, 5. Diusulkan Tidak Ditagih, 6. Catatan BPJS (ganda, nama berbeda, tanda BPJS, iuran bukan 16.800,
//     status bukan AKTIF yang berubah dalam bulan invoice sehingga masih dibayar, P6a).
// NIK ditulis sebagai TEKS. Teks dari invoice/pengguna tidak pernah menjadi rumus (string disimpan sebagai string).
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var IURAN_STANDAR = 16800;
  var WARNA_HEADER = 'FFDDE6F0';
  var WARNA_TIDAK = 'FFFDE2E2';
  var GARIS = { style: 'thin' };
  var KOTAK = { top: GARIS, left: GARIS, bottom: GARIS, right: GARIS };
  var MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var TIDAK_ADA = 'TIDAK ADA DI 2027';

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

  function tanggalIndo(t) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(t || ''); }
  function angka(n) { var x = Number(n); return isFinite(x) ? x : 0; }
  function teks(v) { return v === null || v === undefined ? '' : String(v); }
  function rpTeks(n) { var x = angka(n); return (x < 0 ? '-' : '') + 'Rp ' + Math.abs(x).toLocaleString('id-ID'); }

  function judulSel(ws, judul, jumlahKolom) {
    ws.mergeCells(1, 1, 1, jumlahKolom);
    var s = ws.getCell(1, 1);
    s.value = judul;
    s.font = { bold: true, size: 12 };
    s.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }
  function kepala(ws, baris, kolom, lebar) {
    kolom.forEach(function (k, i) {
      if (lebar) ws.getColumn(i + 1).width = lebar[i];
      var s = ws.getCell(baris, i + 1);
      s.value = k;
      s.font = { bold: true };
      s.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_HEADER } };
      s.border = KOTAK;
      s.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
  }
  /** Tulis satu baris data. Teks (string) selalu berformat '@'; `uangKolom`: indeks (0) berformat ribuan. */
  function isiBaris(ws, baris, nilai, uangKolom, warna) {
    nilai.forEach(function (v, i) {
      var s = ws.getCell(baris, i + 1);
      s.value = v;
      s.border = KOTAK;
      if (typeof v === 'string') s.numFmt = '@';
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
  function catatan(ws, baris, isi, jumlahKolom) {
    ws.mergeCells(baris, 1, baris, jumlahKolom);
    var s = ws.getCell(baris, 1);
    s.value = String(isi);
    s.numFmt = '@';
    s.alignment = { vertical: 'top', wrapText: true };
    // Sel gabungan tidak menyesuaikan tingginya sendiri di Excel: perkirakan jumlah baris teks dari lebar kolom yang digabung.
    var lebar = 0;
    for (var i = 1; i <= jumlahKolom; i++) lebar += ws.getColumn(i).width || 9;
    var garis = Math.max(1, Math.ceil(String(isi).length / Math.max(20, lebar * 1.1)));
    if (garis > 1) ws.getRow(baris).height = 15 * garis;
  }
  function halaman(ws) { ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; }

  function namaBerkas(bulan) { return 'Realisasi BPJS TK ' + String(bulan || '').replace(/[^A-Z]/gi, '') + ' ' + TAHUN + '.xlsx'; }

  /** Nama untuk lembar: nama penerima di data (P4/BR11); peserta yang tidak ada di data 2027 memakai nama di invoice. */
  function namaTampil(b) { return teks(b.nama) || teks(b.namaBpjs); }
  function urutInvoice(baris) { return baris.slice().sort(function (a, b) { return angka(a.urutan) - angka(b.urutan); }); }

  /** Alasan tidak dibayarkan (lembar Tidak Dibayarkan). */
  function alasanTidakDibayar(b) {
    if (b.hasil === TIDAK_ADA) return b.adaDi2026 ? 'Tidak ada di data ' + TAHUN + ' (ada di data 2026)' : 'Tidak ada di data ' + TAHUN;
    return 'Status di data ' + TAHUN + ': ' + teks(b.statusData) + (b.tglStatus ? ' sejak ' + tanggalIndo(b.tglStatus) : ' (tanpa tanggal)');
  }

  /** Tafsir AKTIF yang sama dengan server (statusAktif di realisasiBpjsCocok.ts): mengandung AKTIF dan tidak mengandung TIDAK. */
  function statusAktif(v) { var x = teks(v).toUpperCase(); return x.indexOf('AKTIF') >= 0 && x.indexOf('TIDAK') < 0; }

  /** Catatan per baris untuk lembar Catatan BPJS; kosong = baris tidak masuk lembar itu. */
  function catatanBaris(b) {
    var c = [];
    if (b.gandaDiBerkas) c.push('NIK ganda di invoice');
    if (b.namaBerbeda) c.push('nama di invoice berbeda dengan nama penerima');
    if (teks(b.catatanBpjs)) c.push('BPJS: ' + teks(b.catatanBpjs));
    if (angka(b.totalIuran) !== IURAN_STANDAR) c.push('iuran bukan ' + IURAN_STANDAR.toLocaleString('id-ID'));
    // P6a: status berubah DALAM/SESUDAH awal bulan invoice -> tetap dibayar bulan ini, tetapi perlu diketahui (bulan berikutnya tidak dibayarkan).
    if (b.dibayar === true && b.hasil !== TIDAK_ADA && teks(b.statusData) && !statusAktif(b.statusData)) {
      c.push('status di data ' + TAHUN + ': ' + teks(b.statusData) + (b.tglStatus ? ' sejak ' + tanggalIndo(b.tglStatus) : '') + ' (masih dibayar: aktif pada awal bulan invoice)');
    }
    return c;
  }

  /**
   * @param data {bulan, kepala:{namaBerkas,nomorWadah,jumlahBaris,totalIuran,totalDibayar,dibuatOleh,dibuatAt}, baris[] (SEMUA baris dari ambilRealisasiBpjs),
   *              rekap: jawaban rekapRealisasiBpjs(bulan, '*') {layanan[] dengan daftar rinci, ringkas}, daftarPembayaranAda, daftarPembayaranPer (teks waktu)}
   * Mengembalikan Promise<ArrayBuffer>.
   */
  function susun(data) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      var bulan = data.bulan;
      var semua = urutInvoice(data.baris || []);
      var k = data.kepala || {};
      var rekap = data.rekap || { layanan: [], ringkas: null };

      // --- 1. BPJS TK Bayar (sama dengan sheet lama)
      var a = wb.addWorksheet('BPJS TK Bayar');
      var ka = ['NO', 'NAMA', 'NIK', 'LAYANAN', 'KECAMATAN', 'KELURAHAN'];
      [6, 34, 20, 30, 22, 22].forEach(function (w, i) { a.getColumn(i + 1).width = w; });
      ka.forEach(function (j, i) { var s = a.getCell(1, i + 1); s.value = j; s.font = { bold: true }; });
      var bayar = semua.filter(function (b) { return b.dibayar === true; });
      bayar.forEach(function (b, i) {
        var r = i + 2;
        a.getCell(r, 1).value = i + 1;
        [namaTampil(b), teks(b.nik), teks(b.layanan), teks(b.kecamatan), teks(b.kelurahan)].forEach(function (v, j) {
          var s = a.getCell(r, j + 2);
          s.value = v;
          s.numFmt = '@';
        });
      });
      a.views = [{ state: 'frozen', ySplit: 1 }];

      // --- 2. Tidak Dibayarkan
      var t = wb.addWorksheet('Tidak Dibayarkan');
      var kt = ['NO', 'NIK', 'NAMA', 'LAYANAN', 'TOTAL IURAN', 'ALASAN'];
      judulSel(t, 'PESERTA BPJS TK YANG TIDAK DIBAYARKAN - INVOICE BULAN ' + bulan + ' ' + TAHUN, kt.length);
      kepala(t, 3, kt, [6, 20, 34, 30, 16, 60]);
      var tidak = semua.filter(function (b) { return b.dibayar !== true; });
      var n = 4, jumlahTidak = 0;
      tidak.forEach(function (b, i) {
        isiBaris(t, n++, [i + 1, teks(b.nik), namaTampil(b), teks(b.layanan), angka(b.totalIuran), alasanTidakDibayar(b)], [4], b.hasil === TIDAK_ADA ? WARNA_TIDAK : null);
        jumlahTidak += angka(b.totalIuran);
      });
      if (tidak.length === 0) { catatan(t, n++, 'Tidak ada peserta yang tidak dibayarkan.', kt.length); }
      else {
        t.mergeCells(n, 1, n, 4);
        t.getCell(n, 1).value = 'JUMLAH (' + tidak.length + ' peserta)';
        t.getCell(n, 1).alignment = { horizontal: 'right' };
        t.getCell(n, 5).value = jumlahTidak;
        t.getCell(n, 5).numFmt = '#,##0';
        totalBaris(t, n, kt.length);
        n += 2;
        catatan(t, n++, 'Status dinilai pada tanggal 1 bulan invoice: peserta yang berstatus bukan AKTIF sejak sebelum tanggal itu (atau tanpa tanggal) tidak dibayarkan. Baris berlatar merah muda: tidak ada di data penerima ' + TAHUN + '.', kt.length);
      }
      t.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(t);

      // --- 3. Rekap per Layanan
      var p = wb.addWorksheet('Rekap per Layanan');
      var kp = ['NO', 'LAYANAN', 'USULAN (ORANG)', 'USULAN (RP)', 'DIBAYAR (ORANG)', 'DIBAYAR (RP)', 'SELISIH (ORANG)', 'SELISIH (RP)', 'DIUSULKAN, TIDAK DITAGIH', 'DITAGIH, TIDAK DIUSULKAN'];
      judulSel(p, 'REKAP REALISASI BPJS TK BULAN ' + bulan + ' ' + TAHUN, kp.length);
      kepala(p, 3, kp, [6, 36, 14, 18, 14, 18, 14, 18, 16, 16]);
      var tot = [0, 0, 0, 0, 0, 0, 0, 0];
      n = 4;
      rekap.layanan.forEach(function (x, i) {
        var v = [x.usulan.orang, x.usulan.rupiah, x.dibayar.orang, x.dibayar.rupiah, x.selisih.orang, x.selisih.rupiah, x.diusulkanTidakDitagih, x.ditagihTidakDiusulkan].map(angka);
        isiBaris(p, n++, [i + 1, teks(x.layanan) || '(tanpa layanan)'].concat(v), [3, 5, 7], null);
        v.forEach(function (y, j) { tot[j] += y; });
      });
      p.mergeCells(n, 1, n, 2);
      p.getCell(n, 1).value = 'TOTAL DIBAYAR';
      tot.forEach(function (y, j) { var s = p.getCell(n, 3 + j); s.value = y; if ([1, 3, 5].indexOf(j) >= 0) s.numFmt = '#,##0'; });
      totalBaris(p, n, kp.length);
      n += 1;
      var tdkAda = semua.filter(function (b) { return b.hasil === TIDAK_ADA; });
      var nonaktif = semua.filter(function (b) { return b.hasil !== TIDAK_ADA && b.dibayar !== true; });
      var jml = function (d) { return d.reduce(function (s, b) { return s + angka(b.totalIuran); }, 0); };
      n++;
      p.mergeCells(n, 1, n, 4);
      [[1, 'PESERTA INVOICE'], [5, 'ORANG'], [6, 'RUPIAH']].forEach(function (x) {
        var sel = p.getCell(n, x[0]);
        sel.value = x[1];
        sel.font = { bold: true };
        sel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WARNA_HEADER } };
        sel.border = KOTAK;
        sel.alignment = { horizontal: 'center' };
      });
      n++;
      [['TIDAK DIBAYARKAN: tidak ada di data ' + TAHUN, tdkAda], ['TIDAK DIBAYARKAN: status bukan AKTIF', nonaktif], ['TOTAL INVOICE', semua]].forEach(function (x) {
        p.mergeCells(n, 1, n, 4);
        p.getCell(n, 1).value = x[0];
        p.getCell(n, 5).value = x[1].length;
        p.getCell(n, 6).value = jml(x[1]);
        p.getCell(n, 6).numFmt = '#,##0';
        for (var c = 1; c <= kp.length; c++) p.getCell(n, c).border = KOTAK;
        if (x[0] === 'TOTAL INVOICE') totalBaris(p, n, kp.length);
        n++;
      });
      n++;
      var s = rekap.ringkas;
      if (s) {
        [['Total invoice', s.totalInvoice.rupiah], ['Tidak dibayarkan', s.tidakDibayarkan.rupiah], ['Dibayar ke BPJS TK (total invoice - tidak dibayarkan)', s.dibayar.rupiah],
          ['Potongan JKM + JKK dari penerima (daftar usulan, ' + s.potongan.orang + ' orang)', s.potongan.rupiah], ['Selisih (dibayar - potongan)', s.selisih]].forEach(function (x) {
          p.mergeCells(n, 1, n, 4);
          p.getCell(n, 1).value = x[0];
          p.getCell(n, 5).value = angka(x[1]);
          p.getCell(n, 5).numFmt = '#,##0';
          n++;
        });
        n++;
      }
      if (!data.daftarPembayaranAda) catatan(p, n++, 'Daftar Pembayaran BPJS bulan ' + bulan + ' belum dibuat, jadi kolom usulan kosong.', kp.length);
      if (data.daftarPembayaranAda && data.daftarPembayaranPer) catatan(p, n++, 'Usulan dibaca dari daftar Pembayaran BPJS per ' + data.daftarPembayaranPer + '.', kp.length);
      catatan(p, n++, 'Usulan = daftar Pembayaran BPJS bulan ini (rupiah = potongan JKM + JKK). Dibayar = peserta invoice yang dibayarkan (rupiah = Total Iuran invoice). Dicocokkan lewat NIK. Peserta berusia 65 tahun ke atas yang ditagih tidak dipotong dari penerimanya, jadi selisih wajar ada.', kp.length);
      catatan(p, n++, 'Berkas invoice: ' + teks(k.namaBerkas || '-') + (k.nomorWadah ? ' (wadah ' + teks(k.nomorWadah) + ')' : '') + '. Total invoice ' + rpTeks(k.totalIuran) + ', dibayar ' + rpTeks(k.totalDibayar) + '.', kp.length);
      p.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(p);

      // --- 4. Ditagih Tidak Diusulkan
      var d = wb.addWorksheet('Ditagih Tidak Diusulkan');
      var kd = ['NO', 'NIK', 'NAMA', 'LAYANAN', 'KECAMATAN', 'KELURAHAN', 'UMUR', 'STATUS DATA', 'TOTAL IURAN', 'DIBAYAR'];
      judulSel(d, 'DITAGIH DI INVOICE TETAPI TIDAK ADA DI DAFTAR PEMBAYARAN BPJS - ' + bulan + ' ' + TAHUN, kd.length);
      kepala(d, 3, kd, [6, 20, 34, 30, 22, 22, 8, 26, 16, 10]);
      var tdu = semua.filter(function (b) { return b.hasil === 'TIDAK DIUSULKAN'; });
      tdu.forEach(function (b, i) {
        isiBaris(d, 4 + i, [i + 1, teks(b.nik), namaTampil(b), teks(b.layanan), teks(b.kecamatan), teks(b.kelurahan), b.umur === null || b.umur === undefined ? '' : angka(b.umur),
          teks(b.statusData), angka(b.totalIuran), b.dibayar ? 'YA' : 'TIDAK'], [8], b.dibayar ? null : WARNA_TIDAK);
      });
      if (tdu.length === 0) catatan(d, 4, data.daftarPembayaranAda ? 'Tidak ada.' : 'Daftar Pembayaran BPJS bulan ' + bulan + ' belum dibuat.', kd.length);
      d.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(d);

      // --- 5. Diusulkan Tidak Ditagih
      var u = wb.addWorksheet('Diusulkan Tidak Ditagih');
      var ku = ['NO', 'LAYANAN', 'NIK', 'NAMA', 'KECAMATAN', 'KELURAHAN', 'POTONGAN', 'STATUS DATA SEKARANG'];
      judulSel(u, 'ADA DI DAFTAR PEMBAYARAN BPJS TETAPI TIDAK DITAGIH DI INVOICE - ' + bulan + ' ' + TAHUN, ku.length);
      kepala(u, 3, ku, [6, 30, 20, 34, 22, 22, 14, 26]);
      var no = 0;
      rekap.layanan.forEach(function (x) {
        (x.daftarDiusulkanTidakDitagih || []).forEach(function (o) {
          no++;
          isiBaris(u, 3 + no, [no, teks(x.layanan), teks(o.nik), teks(o.nama), teks(o.kecamatan), teks(o.kelurahan), angka(o.potongan), teks(o.statusSekarang)], [6], null);
        });
      });
      if (no === 0) catatan(u, 4, data.daftarPembayaranAda ? 'Tidak ada.' : 'Daftar Pembayaran BPJS bulan ' + bulan + ' belum dibuat.', ku.length);
      u.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(u);

      // --- 6. Catatan BPJS
      var c = wb.addWorksheet('Catatan BPJS');
      var kc = ['NO INVOICE', 'NIK', 'NAMA DI INVOICE', 'NAMA PENERIMA', 'KODE PEKERJAAN', 'PAKET', 'BULAN PROGRAM', 'IURAN JHT', 'IURAN JKK', 'IURAN JKM', 'TOTAL IURAN', 'CATATAN'];
      judulSel(c, 'CATATAN DARI INVOICE BPJS TK - ' + bulan + ' ' + TAHUN, kc.length);
      kepala(c, 3, kc, [10, 20, 32, 32, 12, 16, 10, 12, 12, 12, 14, 60]);
      var r = 4;
      semua.forEach(function (b) {
        var cat = catatanBaris(b);
        if (cat.length === 0) return;
        isiBaris(c, r++, [angka(b.urutan), teks(b.nik), teks(b.namaBpjs), teks(b.nama), teks(b.kodePekerjaan), teks(b.paket), angka(b.bulanProgram),
          angka(b.iuranJht), angka(b.iuranJkk), angka(b.iuranJkm), angka(b.totalIuran), cat.join('; ')], [7, 8, 9, 10], null);
      });
      if (r === 4) catatan(c, 4, 'Tidak ada catatan.', kc.length);
      c.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(c);

      return wb.xlsx.writeBuffer();
    });
  }

  function simpanBerkas(isi, nama) {
    var url = URL.createObjectURL(new Blob([isi], { type: MIME }));
    var el = document.createElement('a');
    el.href = url;
    el.download = nama;
    document.body.appendChild(el);
    el.click();
    el.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  global.djpmRealisasiBpjsExcel = {
    susun: susun,
    namaBerkas: namaBerkas,
    alasanTidakDibayar: alasanTidakDibayar,
    simpanBerkas: simpanBerkas
  };
})(typeof window !== 'undefined' ? window : globalThis);
