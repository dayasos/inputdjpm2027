// Realisasi DJPM Tahap A4: penyusun Excel (plans/plan-realisasi.md bagian 4.2 "Unduh Excel"). DISUSUN DI BROWSER dengan exceljs (server hanya
// mengirim data; menyusun berkas di Edge Function pernah melewati batas CPU, HTTP 546). Dimuat oleh app-realisasi-djpm.js saat tombol unduh diklik.
//  - susunBuktiSalur: "Bukti Salur <LAYANAN> <BULAN> 2027.xlsx": sheet Bukti Salur (penerima: COCOK + LAYANAN BERBEDA, urut kecamatan, kelurahan, nama,
//    + JUMLAH TOTAL), sheet Perlu Diperiksa (LAYANAN BERBEDA, TIDAK DITEMUKAN, nominal beda tarif, rekening ganda), sheet Pembanding Usulan.
//  - susunRekap: "Rekap Realisasi DJPM <BULAN> 2027.xlsx": sheet Rekap per Layanan + sheet Daftar Selisih (semua layanan).
// NIK dan nomor rekening ditulis sebagai TEKS (nol di depan & digit panjang utuh). Teks dari berkas bank/pengguna tidak pernah menjadi rumus
// (nilai string disimpan sebagai string, bukan formula).
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var WARNA_HEADER = 'FFDDE6F0';
  var WARNA_PERIKSA = 'FFFDE2E2';
  var WARNA_BEDA = 'FFFEF3C7';
  var GARIS = { style: 'thin' };
  var KOTAK = { top: GARIS, left: GARIS, bottom: GARIS, right: GARIS };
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

  function tanggalIndo(t) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : String(t || ''); }
  function bandingTeks(a, b) { return String(a || '').localeCompare(String(b || ''), 'id'); }
  function angka(n) { var x = Number(n); return isFinite(x) ? x : 0; }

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
  function catatan(ws, baris, teks, jumlahKolom) {
    ws.mergeCells(baris, 1, baris, jumlahKolom);
    var s = ws.getCell(baris, 1);
    s.value = String(teks);
    s.numFmt = '@';
    s.alignment = { vertical: 'top', wrapText: true };
  }
  function halaman(ws) { ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; }

  function namaAman(s) { return String(s || '').replace(/[\\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim(); }
  function namaBerkasBuktiSalur(layanan, bulan) { return 'Bukti Salur ' + namaAman(layanan) + ' ' + bulan + ' ' + TAHUN + '.xlsx'; }
  function namaBerkasRekap(bulan) { return 'Rekap Realisasi DJPM ' + bulan + ' ' + TAHUN + '.xlsx'; }

  /** Penerima yang dihitung (COCOK + LAYANAN BERBEDA; TIDAK DITEMUKAN bukan penerima, R3), urut kecamatan, kelurahan, nama, rekening. */
  function urutPenerima(baris) {
    return baris.filter(function (b) { return b.hasil !== 'TIDAK DITEMUKAN'; }).sort(function (a, b) {
      return bandingTeks(a.kecamatan, b.kecamatan) || bandingTeks(a.kelurahan, b.kelurahan) || bandingTeks(a.nama, b.nama) || bandingTeks(a.nomorRekening, b.nomorRekening);
    });
  }

  function alasanPeriksa(b) {
    var a = [];
    if (b.hasil === 'LAYANAN BERBEDA') a.push('LAYANAN BERBEDA');
    if (b.hasil === 'TIDAK DITEMUKAN') a.push('TIDAK DITEMUKAN DI DATA ' + TAHUN);
    if (b.bedaTarif) a.push('NOMINAL BEDA DARI TARIF');
    if (b.gandaDiBerkas) a.push('REKENING GANDA DI BERKAS');
    if (b.dariUsulan) a.push('DIKENALI DARI DAFTAR PEMBAYARAN (DATA PENERIMA SEKARANG SUDAH BERUBAH/TIDAK ADA)');
    return a;
  }

  // ---------------------------------------------------------------- bukti salur
  /**
   * @param data {bulan, layanan, kepala:{namaBerkas,totalBerkas,totalTerbaca,tanggalCair,dibuatOleh}, baris[] (dari ambilRealisasiDjpm),
   *              rekap: baris rekap layanan ini dari rekapRealisasiDjpm(bulan, layanan) atau null, daftarPembayaranAda: boolean}
   * Mengembalikan Promise<ArrayBuffer>.
   */
  function susunBuktiSalur(data) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      var k = data.kepala || {};
      var judul = 'BUKTI SALUR REALISASI DJPM ' + data.layanan + ' BULAN ' + data.bulan + ' ' + TAHUN;

      // --- Bukti Salur
      var a = wb.addWorksheet('Bukti Salur');
      var ka = ['NO', 'NAMA REKENING', 'NIK', 'LAYANAN', 'KECAMATAN', 'KELURAHAN', 'NO. REKENING', 'NOMINAL', 'TANGGAL CAIR'];
      judulSel(a, judul, ka.length);
      kepala(a, 3, ka, [6, 34, 20, 30, 22, 22, 20, 16, 16]);
      var penerima = urutPenerima(data.baris);
      var jumlah = 0, n = 4;
      penerima.forEach(function (b, i) {
        isiBaris(a, n++, [i + 1, String(b.nama || ''), String(b.nik || ''), String(b.layananPenerima || ''), String(b.kecamatan || ''), String(b.kelurahan || ''),
          String(b.nomorRekening || ''), angka(b.jumlah), tanggalIndo(k.tanggalCair)], [7], b.hasil === 'LAYANAN BERBEDA' ? WARNA_BEDA : null);
        jumlah += angka(b.jumlah);
      });
      a.mergeCells(n, 1, n, 7);
      a.getCell(n, 1).value = 'JUMLAH TOTAL (' + penerima.length + ' orang)';
      a.getCell(n, 1).alignment = { horizontal: 'right' };
      a.getCell(n, 8).value = jumlah;
      a.getCell(n, 8).numFmt = '#,##0';
      totalBaris(a, n, ka.length);
      n += 2;
      var tdk = data.baris.filter(function (b) { return b.hasil === 'TIDAK DITEMUKAN'; });
      var tdkRp = tdk.reduce(function (s, b) { return s + angka(b.jumlah); }, 0);
      catatan(a, n++, 'Tidak ditemukan di data ' + TAHUN + ' (tidak dihitung sebagai penerima; lihat lembar Perlu Diperiksa): ' + tdk.length + ' baris, Rp ' + tdkRp.toLocaleString('id-ID') + '.', ka.length);
      catatan(a, n++, 'Total di berkas bank: ' + (k.totalBerkas === null || k.totalBerkas === undefined ? 'tidak ada baris total' : 'Rp ' + angka(k.totalBerkas).toLocaleString('id-ID')) + '. Berkas: ' + String(k.namaBerkas || '-') + '.', ka.length);
      if (penerima.some(function (b) { return b.hasil === 'LAYANAN BERBEDA'; })) catatan(a, n++, 'Baris berlatar kuning: penerima yang di data ' + TAHUN + ' berlayanan lain, tetap dihitung pada layanan berkas ini.', ka.length);
      a.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(a);

      // --- Perlu Diperiksa
      var p = wb.addWorksheet('Perlu Diperiksa');
      var kp = ['NO', 'ALASAN', 'NAMA DI BANK', 'NO. REKENING', 'NOMINAL', 'HASIL', 'NAMA REKENING DI DATA ' + TAHUN, 'NIK', 'LAYANAN DI DATA', 'KECAMATAN', 'KELURAHAN'];
      judulSel(p, 'PERLU DIPERIKSA - ' + data.layanan + ' ' + data.bulan + ' ' + TAHUN, kp.length);
      kepala(p, 3, kp, [6, 36, 32, 20, 16, 20, 32, 20, 30, 22, 22]);
      var periksa = data.baris.filter(function (b) { return alasanPeriksa(b).length > 0; });
      periksa.forEach(function (b, i) {
        isiBaris(p, 4 + i, [i + 1, alasanPeriksa(b).join('; '), String(b.namaBank || ''), String(b.nomorRekening || ''), angka(b.jumlah), String(b.hasil || ''),
          String(b.nama || ''), String(b.nik || ''), String(b.layananPenerima || ''), String(b.kecamatan || ''), String(b.kelurahan || '')], [4], b.hasil === 'TIDAK DITEMUKAN' ? WARNA_PERIKSA : (b.hasil === 'LAYANAN BERBEDA' ? WARNA_BEDA : null));
      });
      if (periksa.length === 0) catatan(p, 4, 'Tidak ada baris yang perlu diperiksa.', kp.length);
      p.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(p);

      // --- Pembanding Usulan
      var u = wb.addWorksheet('Pembanding Usulan');
      var ku = ['NO', 'NIK', 'NAMA', 'KECAMATAN', 'KELURAHAN', 'JUMLAH', 'CATATAN'];
      judulSel(u, 'PEMBANDING USULAN (DAFTAR PEMBAYARAN DJPM) DAN REALISASI - ' + data.layanan + ' ' + data.bulan + ' ' + TAHUN, ku.length);
      [6, 22, 34, 22, 22, 16, 40].forEach(function (w, i) { u.getColumn(i + 1).width = w; });
      var r = 3;
      var x = data.rekap;
      if (!data.daftarPembayaranAda || !x) {
        catatan(u, r++, 'Daftar Pembayaran DJPM bulan ' + data.bulan + ' belum dibuat, jadi pembanding usulan tidak tersedia.', ku.length);
      } else {
        if (data.daftarPembayaranPer) { catatan(u, r++, 'Usulan dibaca dari daftar Pembayaran DJPM per ' + data.daftarPembayaranPer + '.', ku.length); r++; }
        var ringkas = [
          ['Usulan', x.usulan.orang, x.usulan.rupiah], ['Realisasi', x.realisasi.orang, x.realisasi.rupiah],
          ['Selisih (realisasi - usulan)', x.selisih.orang, x.selisih.rupiah], ['Tidak ditemukan (tidak dihitung)', x.tidakDitemukan.orang, x.tidakDitemukan.rupiah]
        ];
        kepala(u, r, ['', 'KETERANGAN', 'ORANG', '', '', 'RUPIAH', ''], [6, 22, 34, 22, 22, 16, 40]);
        r++;
        ringkas.forEach(function (s) { isiBaris(u, r++, ['', s[0], s[1], '', '', s[2], ''], [5], null); });
        r++;
        [
          ['DIUSULKAN TETAPI BELUM TEREALISASI', x.daftarDiusulkanTidakTerealisasi || [], true],
          ['TEREALISASI TETAPI TIDAK DIUSULKAN', x.daftarTerealisasiTidakDiusulkan || [], false]
        ].forEach(function (d) {
          u.mergeCells(r, 1, r, ku.length);
          u.getCell(r, 1).value = d[0] + ' (' + d[1].length + ')';
          u.getCell(r, 1).font = { bold: true };
          r++;
          kepala(u, r++, ku, [6, 22, 34, 22, 22, 16, 40]);
          if (d[1].length === 0) catatan(u, r++, 'Tidak ada.', ku.length);
          d[1].forEach(function (o, i) {
            isiBaris(u, r++, [i + 1, String(o.nik || ''), String(o.nama || ''), String(o.kecamatan || ''), String(o.kelurahan || ''), angka(o.jumlah),
              d[2] && o.dibayarDi && o.dibayarDi.length ? 'dibayar di berkas ' + o.dibayarDi.join(', ') : ''], [5], null);
          });
          r++;
        });
      }
      halaman(u);
      return wb.xlsx.writeBuffer();
    });
  }

  // ---------------------------------------------------------------- rekap bulan
  /**
   * @param data {bulan, daftarPembayaranAda, layanan:[baris rekap; yang selisihnya punya daftarDiusulkanTidakTerealisasi/daftarTerealisasiTidakDiusulkan bila rinciannya diambil]}
   * Mengembalikan Promise<ArrayBuffer>.
   */
  function susunRekap(data) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      var bulan = data.bulan;

      var a = wb.addWorksheet('Rekap per Layanan');
      var ka = ['NO', 'LAYANAN', 'STATUS BERKAS', 'USULAN (ORANG)', 'USULAN (RP)', 'REALISASI (ORANG)', 'REALISASI (RP)', 'SELISIH (ORANG)', 'SELISIH (RP)',
        'TIDAK DITEMUKAN (ORANG)', 'TIDAK DITEMUKAN (RP)', 'DIUSULKAN, BELUM TEREALISASI', 'TEREALISASI, TIDAK DIUSULKAN'];
      judulSel(a, 'REKAP REALISASI DJPM BULAN ' + bulan + ' ' + TAHUN, ka.length);
      kepala(a, 3, ka, [6, 36, 18, 14, 18, 14, 18, 14, 18, 16, 18, 18, 18]);
      var tot = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      var n = 4;
      data.layanan.forEach(function (x, i) {
        var nilai = [x.usulan.orang, x.usulan.rupiah, x.realisasi.orang, x.realisasi.rupiah, x.selisih.orang, x.selisih.rupiah, x.tidakDitemukan.orang, x.tidakDitemukan.rupiah,
          x.diusulkanTidakTerealisasi, x.terealisasiTidakDiusulkan].map(angka);
        isiBaris(a, n++, [i + 1, String(x.layanan), x.sudahImport ? 'SUDAH DIIMPORT' : 'BELUM DIIMPORT'].concat(nilai), [4, 6, 8, 10], x.sudahImport ? null : WARNA_BEDA);
        nilai.forEach(function (v, j) { tot[j] += v; });
      });
      a.mergeCells(n, 1, n, 3);
      a.getCell(n, 1).value = 'TOTAL';
      tot.forEach(function (v, j) { var s = a.getCell(n, 4 + j); s.value = v; if ([1, 3, 5, 7].indexOf(j) >= 0) s.numFmt = '#,##0'; });
      totalBaris(a, n, ka.length);
      n += 2;
      if (!data.daftarPembayaranAda) catatan(a, n++, 'Daftar Pembayaran DJPM bulan ' + bulan + ' belum dibuat, jadi kolom usulan kosong.', ka.length);
      if (data.daftarPembayaranAda && data.daftarPembayaranPer) catatan(a, n++, 'Usulan dibaca dari daftar Pembayaran DJPM per ' + data.daftarPembayaranPer + '.', ka.length);
      catatan(a, n++, 'Usulan = daftar Pembayaran DJPM bulan ini; realisasi = COCOK + LAYANAN BERBEDA dari berkas bank; dicocokkan lewat NIK. Baris tidak ditemukan tidak dihitung sebagai realisasi.', ka.length);
      a.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(a);

      var b = wb.addWorksheet('Daftar Selisih');
      var kb = ['NO', 'LAYANAN', 'JENIS SELISIH', 'NIK', 'NAMA', 'KECAMATAN', 'KELURAHAN', 'JUMLAH', 'CATATAN'];
      judulSel(b, 'DAFTAR SELISIH USULAN DAN REALISASI DJPM BULAN ' + bulan + ' ' + TAHUN, kb.length);
      kepala(b, 3, kb, [6, 36, 36, 20, 34, 22, 22, 16, 40]);
      var r = 4, no = 0;
      data.layanan.forEach(function (x) {
        (x.daftarDiusulkanTidakTerealisasi || []).forEach(function (o) {
          isiBaris(b, r++, [++no, String(x.layanan), 'DIUSULKAN, BELUM TEREALISASI', String(o.nik || ''), String(o.nama || ''), String(o.kecamatan || ''), String(o.kelurahan || ''), angka(o.jumlah),
            o.dibayarDi && o.dibayarDi.length ? 'dibayar di berkas ' + o.dibayarDi.join(', ') : ''], [7], null);
        });
        (x.daftarTerealisasiTidakDiusulkan || []).forEach(function (o) {
          isiBaris(b, r++, [++no, String(x.layanan), 'TEREALISASI, TIDAK DIUSULKAN', String(o.nik || ''), String(o.nama || ''), String(o.kecamatan || ''), String(o.kelurahan || ''), angka(o.jumlah), ''], [7], WARNA_BEDA);
        });
      });
      if (no === 0) catatan(b, 4, 'Tidak ada selisih.', kb.length);
      b.views = [{ state: 'frozen', ySplit: 3 }];
      halaman(b);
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

  global.djpmRealisasiExcel = {
    susunBuktiSalur: susunBuktiSalur,
    susunRekap: susunRekap,
    namaBerkasBuktiSalur: namaBerkasBuktiSalur,
    namaBerkasRekap: namaBerkasRekap,
    simpanBerkas: simpanBerkas
  };
})(typeof window !== 'undefined' ? window : globalThis);
