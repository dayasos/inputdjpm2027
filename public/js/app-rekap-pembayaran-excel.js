// Rekap Pembayaran R3: penyusun Excel "Rekap Pembayaran DJPM 2027.xlsx" (plans/plan-rekap-pembayaran.md bagian 11.6). DISUSUN DI BROWSER dengan exceljs
// (server hanya mengirim data; menyusun berkas di Edge Function pernah melewati batas CPU, HTTP 546). Dimuat oleh app-rekap-pembayaran.js saat tombol
// Unduh Excel diklik. Masukan = jawaban aksi rekapTahunan dengan rincian "SEMUA" (angka agregat, TANPA NIK/nama/rekening).
//  - Lembar "Rekap Tahunan": kop, Tabel A (DJPM per bulan, judul kolom bertingkat) + JUMLAH, Tabel B (BPJS TK) + JUMLAH, keterangan rumus. Tanpa tanda tangan.
//  - Lembar "Per Layanan": bulan x layanan.
//  - Lembar "Pemeriksaan & Sumber Data": "Perlu perhatian", status dan waktu sumber tiap bulan, catatan sumber.
// Kolom turunan dan JUMLAH memakai RUMUS Excel (disimpan bersama nilai hasilnya dari server, supaya berkas benar di penampil tanpa kalkulasi).
// Persen memakai TRUNC(x*10000/y)/10000: dipotong, bukan dibulatkan (99,996% tidak boleh tampil 100,00%). KALIKAN DULU baru bagi, sama dengan server
// (persenPotong): TRUNC(x/y,4) membagi dulu sehingga mis. 81.300.000/100.000.000 bisa terbaca 0,81299999... lalu terpotong jadi 81,29%. Teks tidak pernah menjadi rumus.
// Bulan tanpa data dikosongkan (bukan 0).
(function (global) {
  'use strict';

  var TAHUN = 2027;   // diganti tahun dari jawaban server (d.tahun) saat susun(); server memakai TAHUN_AKTIF
  var WARNA_HEADER = 'FFEDE9FE';   // violet muda (sama dengan tab Rekap)
  var WARNA_JUMLAH = 'FFF5F3FF';
  var WARNA_PERIKSA = 'FFFDE2E2';
  var WARNA_SEMENTARA = 'FFFEF3C7';
  var GARIS = { style: 'thin' };
  var KOTAK = { top: GARIS, left: GARIS, bottom: GARIS, right: GARIS };
  var MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var JUDUL = 'REKAPITULASI PEMBAYARAN DANA JASA PELAYANAN MASYARAKAT (DJPM) KOTA MEDAN';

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

  function nama(b) { return String(b).charAt(0) + String(b).slice(1).toLowerCase(); }
  function huruf(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function waktuIndo(w) { return w ? new Date(w).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short' }) + ' WIB' : ''; }
  /** Rumus persen (dipotong 2 desimal persen) untuk pembilang `atas` dan penyebut `bawah` (alamat sel). Lihat catatan di kepala berkas. */
  function rumusPersen(atas, bawah) { return 'IF(' + bawah + '>0,TRUNC(' + atas + '*10000/' + bawah + ')/10000,"")'; }
  function namaBerkas() { return 'Rekap Pembayaran DJPM ' + TAHUN + '.xlsx'; }

  function isiTebal(s) { s.font = { bold: true }; }
  function warnai(s, argb) { s.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb } }; }
  function halaman(ws, judulBaris) {
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } };
    if (judulBaris) ws.pageSetup.printTitlesRow = judulBaris;
    ws.headerFooter = { oddFooter: '&LRekap Pembayaran DJPM ' + TAHUN + '&CHalaman &P dari &N&R&D' };
  }
  function kepalaSel(ws, baris, kolom, teks) {
    var s = ws.getCell(baris, kolom);
    s.value = teks;
    s.font = { bold: true };
    warnai(s, WARNA_HEADER);
    s.border = KOTAK;
    s.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    return s;
  }
  function gabungKepala(ws, baris, dari, sampai, teks) {
    for (var k = dari; k <= sampai; k++) kepalaSel(ws, baris, k, k === dari ? teks : null);
    if (sampai > dari) ws.mergeCells(baris, dari, baris, sampai);
  }
  /** Sel angka. `rumus` + `hasil` = rumus Excel dengan nilai tersimpannya; tanpa rumus = angka dari sistem; null/undefined = kosong (bukan 0). */
  function selAngka(ws, baris, kolom, nilai, opsi) {
    opsi = opsi || {};
    var s = ws.getCell(baris, kolom);
    if (opsi.rumus) s.value = { formula: opsi.rumus, result: nilai === null || nilai === undefined ? '' : nilai };
    else if (nilai !== null && nilai !== undefined) s.value = nilai;
    s.numFmt = opsi.persen ? '0.00%' : '#,##0';
    s.border = KOTAK;
    s.alignment = { horizontal: 'right', vertical: 'top' };
    if (opsi.tebal) s.font = { bold: true };
    if (opsi.warna) warnai(s, opsi.warna);
    return s;
  }
  function selTeks(ws, baris, kolom, teks, opsi) {
    opsi = opsi || {};
    var s = ws.getCell(baris, kolom);
    s.value = teks === null || teks === undefined ? null : String(teks);
    s.numFmt = '@';
    s.border = KOTAK;
    s.alignment = { vertical: 'top', wrapText: true, horizontal: opsi.tengah ? 'center' : 'left' };
    if (opsi.tebal) s.font = { bold: true };
    if (opsi.warna) warnai(s, opsi.warna);
    return s;
  }
  function catatan(ws, baris, teks, jumlahKolom, tinggi) {
    ws.mergeCells(baris, 1, baris, jumlahKolom);
    var s = ws.getCell(baris, 1);
    s.value = String(teks);
    s.numFmt = '@';
    s.alignment = { vertical: 'top', wrapText: true };
    s.font = { size: 9, color: { argb: 'FF475569' } };
    if (tinggi) ws.getRow(baris).height = tinggi;
  }
  /** Kop tiap lembar: judul, tahun (+ subjudul), dan "Posisi data" (tiap lembar bisa dicetak terpisah, jadi waktunya ikut di setiap lembar). */
  function judulLembar(ws, jumlahKolom, subjudul, diambilPada) {
    ws.mergeCells(1, 1, 1, jumlahKolom);
    var s = ws.getCell(1, 1);
    s.value = JUDUL;
    s.font = { bold: true, size: 13 };
    s.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    ws.getRow(1).height = 22;
    ws.mergeCells(2, 1, 2, jumlahKolom);
    ws.getCell(2, 1).value = 'TAHUN ' + TAHUN + (subjudul ? ' - ' + subjudul : '');
    ws.getCell(2, 1).font = { bold: true };
    ws.getCell(2, 1).alignment = { horizontal: 'center' };
    ws.mergeCells(3, 1, 3, jumlahKolom);
    ws.getCell(3, 1).value = 'Posisi data: ' + waktuIndo(diambilPada);
    ws.getCell(3, 1).alignment = { horizontal: 'center' };
  }

  // ---------------------------------------------------------------- status teks
  function statusDjpm(b) {
    if (b.status === 'LENGKAP') return 'LENGKAP';
    if (b.status === 'SEBAGIAN') return 'SEBAGIAN' + ((b.layananTanpaBerkas || []).length ? ' (berkas belum ada: ' + b.layananTanpaBerkas.join(', ') + ')' : ' (daftar Pembayaran belum dibuat)');
    if (b.status === 'MENUNGGU_BANK') return 'MENUNGGU BERKAS BANK';
    return 'BELUM ADA';
  }
  function statusBpjs(b) {
    if (!b.bpjs) return 'BELUM ADA';
    return b.bpjs.sudahImpor ? 'INVOICE DIIMPOR' : 'DAFTAR ADA, INVOICE BELUM';
  }
  function adaDaftar(b) { return !!(b.waktu && b.waktu.daftar) || (b.usulan && b.usulan.orang > 0); }
  function adaBank(b) { return b.jumlahBerkas > 0; }

  // ---------------------------------------------------------------- lembar 1: Rekap Tahunan
  // Kolom Tabel A: A Bulan | B-C Usulan (orang, Rp) | D-E Tersalur bank | F-G Retur rek. Dinsos | H-I Retur dibayar ulang | J-K Jumlah tersalur
  //                | L Dasar % (usulan layanan yang berkasnya ada, Rp) | M % | N-O SILPA | P Status data
  var KA = 16;
  function lembarRekap(wb, d) {
    var ws = wb.addWorksheet('Rekap Tahunan');
    judulLembar(ws, KA, null, d.diambilPada);
    var lebar = [14, 9, 15, 9, 15, 9, 15, 9, 15, 9, 15, 16, 9, 9, 15, 34];
    lebar.forEach(function (w, i) { ws.getColumn(i + 1).width = w; });

    // ---- Tabel A
    ws.mergeCells(5, 1, 5, KA);
    ws.getCell(5, 1).value = 'TABEL A. KOMPENSASI DJPM PER BULAN';
    isiTebal(ws.getCell(5, 1));
    var h1 = 6, h2 = 7;
    gabungKepala(ws, h1, 1, 1, 'BULAN'); kepalaSel(ws, h2, 1, null); ws.mergeCells(h1, 1, h2, 1);
    [['USULAN', 2], ['TERSALUR BANK', 4], ['RETUR REK. DINSOS', 6], ['RETUR DIBAYAR ULANG', 8], ['JUMLAH TERSALUR', 10]].forEach(function (g) {
      gabungKepala(ws, h1, g[1], g[1] + 1, g[0]);
      kepalaSel(ws, h2, g[1], 'ORANG'); kepalaSel(ws, h2, g[1] + 1, 'RUPIAH');
    });
    gabungKepala(ws, h1, 12, 12, 'DASAR % (USULAN LAYANAN YANG BERKASNYA ADA)'); kepalaSel(ws, h2, 12, null); ws.mergeCells(h1, 12, h2, 12);
    gabungKepala(ws, h1, 13, 13, '% TERSALUR'); kepalaSel(ws, h2, 13, null); ws.mergeCells(h1, 13, h2, 13);
    gabungKepala(ws, h1, 14, 15, 'SILPA');
    kepalaSel(ws, h2, 14, 'ORANG'); kepalaSel(ws, h2, 15, 'RUPIAH');
    gabungKepala(ws, h1, 16, 16, 'STATUS DATA'); kepalaSel(ws, h2, 16, null); ws.mergeCells(h1, 16, h2, 16);
    ws.getRow(h1).height = 30;

    var r0 = 8;
    d.bulan.forEach(function (b, i) {
      var r = r0 + i, daftar = adaDaftar(b), bank = adaBank(b), sementara = b.status === 'SEBAGIAN';
      var warna = sementara ? WARNA_SEMENTARA : null;
      selTeks(ws, r, 1, nama(b.bulan), { tebal: true, warna: warna });
      if (daftar) { selAngka(ws, r, 2, b.usulan.orang, { warna: warna }); selAngka(ws, r, 3, b.usulan.rupiah, { warna: warna }); } else { selAngka(ws, r, 2, null, { warna: warna }); selAngka(ws, r, 3, null, { warna: warna }); }
      var nilai = bank ? [b.tersalurBank, b.retur, b.returDibayarUlang] : [null, null, null];
      nilai.forEach(function (v, j) { selAngka(ws, r, 4 + j * 2, v ? v.orang : null, { warna: warna }); selAngka(ws, r, 5 + j * 2, v ? v.rupiah : null, { warna: warna }); });
      if (bank) {
        selAngka(ws, r, 10, b.jumlahTersalur.orang, { rumus: 'D' + r + '+H' + r, warna: warna });
        selAngka(ws, r, 11, b.jumlahTersalur.rupiah, { rumus: 'E' + r + '+I' + r, warna: warna });
        selAngka(ws, r, 12, daftar ? b.usulanBasis.rupiah : null, { warna: warna });
        selAngka(ws, r, 13, daftar && b.persen !== null ? b.persen / 100 : null, { rumus: rumusPersen('K' + r, 'L' + r), persen: true, warna: warna });
        selAngka(ws, r, 14, b.silpa.orang, { rumus: 'F' + r + '-H' + r, warna: warna });
        selAngka(ws, r, 15, b.silpa.rupiah, { rumus: 'G' + r + '-I' + r, warna: warna });
      } else {
        for (var k = 10; k <= 15; k++) selAngka(ws, r, k, null, { persen: k === 13, warna: warna });
      }
      selTeks(ws, r, 16, statusDjpm(b), { warna: warna });
    });
    var rj = r0 + 12;
    selTeks(ws, rj, 1, 'JUMLAH', { tebal: true, warna: WARNA_JUMLAH });
    var j = d.jumlah;
    var jum = { 2: j.usulan.orang, 3: j.usulan.rupiah, 4: j.tersalurBank.orang, 5: j.tersalurBank.rupiah, 6: j.retur.orang, 7: j.retur.rupiah, 8: j.returDibayarUlang.orang, 9: j.returDibayarUlang.rupiah,
      10: j.jumlahTersalur.orang, 11: j.jumlahTersalur.rupiah, 12: j.usulanBasis.rupiah, 14: j.silpa.orang, 15: j.silpa.rupiah };
    Object.keys(jum).forEach(function (k) {
      var kol = huruf(Number(k));
      selAngka(ws, rj, Number(k), jum[k], { rumus: 'SUM(' + kol + r0 + ':' + kol + (rj - 1) + ')', tebal: true, warna: WARNA_JUMLAH });
    });
    selAngka(ws, rj, 13, j.persen === null ? null : j.persen / 100, { rumus: rumusPersen('K' + rj, 'L' + rj), persen: true, tebal: true, warna: WARNA_JUMLAH });
    selTeks(ws, rj, 16, null, { warna: WARNA_JUMLAH });
    for (var kk = 1; kk <= KA; kk++) { var sj = ws.getCell(rj, kk); sj.border = { top: { style: 'medium' }, left: GARIS, bottom: GARIS, right: GARIS }; sj.font = { bold: true }; }
    catatan(ws, rj + 1, 'Sel kosong = datanya belum ada (bukan nol). Baris berwarna kuning = bulan SEBAGIAN: angka hasil hanya dari layanan yang berkas banknya sudah diimpor dan persennya masih sementara.', KA, 26);

    // ---- Tabel B
    var rb = rj + 3;
    ws.mergeCells(rb, 1, rb, KA);
    ws.getCell(rb, 1).value = 'TABEL B. IURAN BPJS KETENAGAKERJAAN PER BULAN';
    isiTebal(ws.getCell(rb, 1));
    var hb = rb + 1;
    // Kolom Tabel B: A Bulan | B-C Potongan peserta (orang, Rp) | D-E Tagihan | F-G Tidak dibayarkan | H-I Dibayar | J-K Selisih | L-P Status
    gabungKepala(ws, hb, 1, 1, 'BULAN');
    gabungKepala(ws, hb, 2, 3, 'POTONGAN PESERTA (ORANG | RUPIAH)');
    gabungKepala(ws, hb, 4, 5, 'TAGIHAN (RUPIAH)');
    gabungKepala(ws, hb, 6, 7, 'TIDAK DIBAYARKAN (RUPIAH)');
    gabungKepala(ws, hb, 8, 9, 'DIBAYAR (RUPIAH)');
    gabungKepala(ws, hb, 10, 11, 'SELISIH DIBAYAR - POTONGAN (RUPIAH)');
    gabungKepala(ws, hb, 12, 16, 'STATUS DATA');
    ws.getRow(hb).height = 42;
    var b0 = hb + 1;
    d.bulan.forEach(function (b, i) {
      var r = b0 + i, p = b.bpjs;
      selTeks(ws, r, 1, nama(b.bulan), { tebal: true });
      selAngka(ws, r, 2, p ? p.potongan.orang : null);
      selAngka(ws, r, 3, p ? p.potongan.rupiah : null);
      var punyaTagihan = p && p.tagihan !== null && p.tagihan !== undefined;
      [4, 6, 8, 10].forEach(function (kol) { ws.mergeCells(r, kol, r, kol + 1); });
      selAngka(ws, r, 4, punyaTagihan ? p.tagihan : null); selAngka(ws, r, 5, null);
      selAngka(ws, r, 6, punyaTagihan ? p.tidakDibayarkan : null, punyaTagihan ? { rumus: 'D' + r + '-H' + r } : {}); selAngka(ws, r, 7, null);
      selAngka(ws, r, 8, punyaTagihan ? p.dibayar : null); selAngka(ws, r, 9, null);
      var punyaSelisih = punyaTagihan && p.selisih !== null && p.selisih !== undefined;
      selAngka(ws, r, 10, punyaSelisih ? p.selisih : null, punyaSelisih ? { rumus: 'H' + r + '-C' + r, warna: p.selisih !== 0 ? WARNA_PERIKSA : null } : {}); selAngka(ws, r, 11, null);
      ws.mergeCells(r, 12, r, 16);
      selTeks(ws, r, 12, statusBpjs(b));
      for (var q = 13; q <= 16; q++) ws.getCell(r, q).border = KOTAK;
    });
    var rbj = b0 + 12;
    selTeks(ws, rbj, 1, 'JUMLAH', { tebal: true, warna: WARNA_JUMLAH });
    var jb = j.bpjs;
    var sumB = [[2, null], [3, jb.potongan], [4, jb.tagihan], [6, jb.tidakDibayarkan], [8, jb.dibayar]];
    sumB.forEach(function (x) {
      var kol = huruf(x[0]);
      if (x[0] === 2) { selAngka(ws, rbj, 2, d.bulan.reduce(function (a, b) { return a + (b.bpjs ? b.bpjs.potongan.orang : 0); }, 0), { rumus: 'SUM(B' + b0 + ':B' + (rbj - 1) + ')', tebal: true, warna: WARNA_JUMLAH }); return; }
      if (x[0] !== 3) ws.mergeCells(rbj, x[0], rbj, x[0] + 1);
      selAngka(ws, rbj, x[0], x[1], { rumus: 'SUM(' + kol + b0 + ':' + kol + (rbj - 1) + ')', tebal: true, warna: WARNA_JUMLAH });
    });
    ws.mergeCells(rbj, 10, rbj, 11);
    var selisihTotal = d.bulan.reduce(function (a, b) { return a + (b.bpjs && b.bpjs.selisih !== null && b.bpjs.selisih !== undefined ? b.bpjs.selisih : 0); }, 0);
    selAngka(ws, rbj, 10, selisihTotal, { rumus: 'SUM(J' + b0 + ':J' + (rbj - 1) + ')', tebal: true, warna: WARNA_JUMLAH });
    ws.mergeCells(rbj, 12, rbj, 16);
    selTeks(ws, rbj, 12, null, { warna: WARNA_JUMLAH });
    for (var z = 1; z <= KA; z++) { var sz = ws.getCell(rbj, z); sz.border = { top: { style: 'medium' }, left: GARIS, bottom: GARIS, right: GARIS }; sz.font = { bold: true }; }

    // ---- Keterangan rumus
    var rk = rbj + 2;
    ws.mergeCells(rk, 1, rk, KA);
    ws.getCell(rk, 1).value = 'KETERANGAN RUMUS';
    isiTebal(ws.getCell(rk, 1));
    [
      'Usulan = jumlah diterima pada daftar Pembayaran DJPM bulan itu. Tersalur bank = baris berkas bank yang cocok dengan penerima (termasuk yang dibayar di berkas layanan lain).',
      'Retur rek. Dinsos = baris berkas bank ke Rekening Kas Dinsos; jumlah orang = rupiah / nominal layanan. Retur dibayar ulang = perbaikan retur berstatus Sudah Dibayarkan, dicatat di bulan pembayaran asalnya.',
      'Jumlah tersalur = Tersalur bank + Retur dibayar ulang. SILPA = Retur rek. Dinsos - Retur dibayar ulang (bila negatif ditampilkan apa adanya).',
      '% Tersalur = Jumlah tersalur / Dasar % (usulan layanan yang berkas banknya sudah diimpor), DIPOTONG dua desimal (TRUNC), bukan dibulatkan.',
      'Tabel B: Potongan peserta = jumlah potongan pada daftar Pembayaran BPJS; Tidak dibayarkan = Tagihan - Dibayar; Selisih = Dibayar - Potongan.'
    ].forEach(function (t, i) { catatan(ws, rk + 1 + i, t, KA, 26); });

    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 0 }];
    halaman(ws, null);
    return { ws: ws, barisA: r0, barisJumlahA: rj, barisB: b0, barisJumlahB: rbj };
  }

  // ---------------------------------------------------------------- lembar 2: Per Layanan
  // Kolom: A Bulan | B Layanan | C Berkas bank | D-E Usulan | F-G Tersalur bank | H-I Retur | J-K Dibayar ulang | L-M Jumlah tersalur | N-O SILPA | P-Q Tidak dikenal | R %
  function lembarLayanan(wb, d) {
    var ws = wb.addWorksheet('Per Layanan');
    var K = 18;
    judulLembar(ws, K, 'RINCIAN PER LAYANAN', d.diambilPada);
    [12, 30, 12, 9, 15, 9, 15, 9, 15, 9, 15, 9, 15, 9, 15, 9, 15, 9].forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
    var h1 = 4, h2 = 5;
    gabungKepala(ws, h1, 1, 1, 'BULAN'); kepalaSel(ws, h2, 1, null); ws.mergeCells(h1, 1, h2, 1);
    gabungKepala(ws, h1, 2, 2, 'LAYANAN'); kepalaSel(ws, h2, 2, null); ws.mergeCells(h1, 2, h2, 2);
    gabungKepala(ws, h1, 3, 3, 'BERKAS BANK'); kepalaSel(ws, h2, 3, null); ws.mergeCells(h1, 3, h2, 3);
    [['USULAN', 4], ['TERSALUR BANK', 6], ['RETUR REK. DINSOS', 8], ['RETUR DIBAYAR ULANG', 10], ['JUMLAH TERSALUR', 12], ['SILPA', 14], ['TIDAK DIKENAL', 16]].forEach(function (g) {
      gabungKepala(ws, h1, g[1], g[1] + 1, g[0]);
      kepalaSel(ws, h2, g[1], 'ORANG'); kepalaSel(ws, h2, g[1] + 1, 'RUPIAH');
    });
    gabungKepala(ws, h1, 18, 18, '% TERSALUR'); kepalaSel(ws, h2, 18, null); ws.mergeCells(h1, 18, h2, 18);
    ws.getRow(h1).height = 30;
    var r = 6, awal = 6;
    d.bulan.forEach(function (b) {
      (b.rincian || []).forEach(function (x) {
        var imp = x.sudahImpor, warna = imp ? null : WARNA_SEMENTARA;
        selTeks(ws, r, 1, nama(b.bulan), { tebal: true, warna: warna });
        selTeks(ws, r, 2, x.layanan, { warna: warna });
        selTeks(ws, r, 3, imp ? 'SUDAH DIIMPOR' : 'BELUM DIIMPOR', { tengah: true, warna: warna });
        selAngka(ws, r, 4, x.usulan.orang, { warna: warna }); selAngka(ws, r, 5, x.usulan.rupiah, { warna: warna });
        var v = imp ? [x.tersalurBank, x.retur, x.returDibayarUlang] : [null, null, null];
        v.forEach(function (e, i) { selAngka(ws, r, 6 + i * 2, e ? e.orang : null, { warna: warna }); selAngka(ws, r, 7 + i * 2, e ? e.rupiah : null, { warna: warna }); });
        if (!imp) selAngka(ws, r, 10, x.returDibayarUlang.orang, { warna: warna }), selAngka(ws, r, 11, x.returDibayarUlang.rupiah, { warna: warna });
        if (imp) {
          selAngka(ws, r, 12, x.jumlahTersalur.orang, { rumus: 'F' + r + '+J' + r });
          selAngka(ws, r, 13, x.jumlahTersalur.rupiah, { rumus: 'G' + r + '+K' + r });
          selAngka(ws, r, 14, x.silpa.orang, { rumus: 'H' + r + '-J' + r });
          selAngka(ws, r, 15, x.silpa.rupiah, { rumus: 'I' + r + '-K' + r, warna: x.silpa.rupiah < 0 ? WARNA_PERIKSA : null });
          selAngka(ws, r, 16, x.tidakDikenal.orang, { warna: x.tidakDikenal.orang > 0 ? WARNA_PERIKSA : null });
          selAngka(ws, r, 17, x.tidakDikenal.rupiah, { warna: x.tidakDikenal.orang > 0 ? WARNA_PERIKSA : null });
          selAngka(ws, r, 18, x.persen === null ? null : x.persen / 100, { rumus: rumusPersen('M' + r, 'E' + r), persen: true });
        } else {
          for (var k = 12; k <= 18; k++) selAngka(ws, r, k, null, { persen: k === 18, warna: warna });
        }
        r++;
      });
    });
    if (r === awal) catatan(ws, r++, 'Belum ada data layanan.', K, 18);
    catatan(ws, r + 1, 'Baris kuning = berkas bank layanan itu belum diimpor (kolom hasil dikosongkan; retur dibayar ulang layanan tersebut hanya ditampilkan di sini dan tidak ikut hasil bulan).', K, 26);
    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 5 }];
    halaman(ws, '4:5');
    return { ws: ws, baris: awal, akhir: r - 1 };
  }

  // ---------------------------------------------------------------- lembar 3: Pemeriksaan & Sumber Data
  function lembarPeriksa(wb, d) {
    var ws = wb.addWorksheet('Pemeriksaan & Sumber Data');
    var K = 7;
    judulLembar(ws, K, 'PEMERIKSAAN DAN SUMBER DATA', d.diambilPada);
    [10, 14, 8, 62, 30, 30, 30].forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
    ws.mergeCells(4, 1, 4, K);
    ws.getCell(4, 1).value = 'PERLU PERHATIAN (' + (d.perhatian || []).length + ')';
    isiTebal(ws.getCell(4, 1));
    var r = 5;
    ['TINGKAT', 'BULAN', 'KODE', 'PESAN'].forEach(function (t, i) { kepalaSel(ws, r, i + 1, t); });
    for (var q = 5; q <= K; q++) kepalaSel(ws, r, q, null);
    ws.mergeCells(r, 4, r, K);   // digabung SESUDAH semua sel ditulis (menulis ke sel yang sudah digabung menimpa sel induknya)
    var judulBaris = r;
    r++;
    if (!(d.perhatian || []).length) { catatan(ws, r++, 'Tidak ada yang perlu diperhatikan pada data yang sudah ada.', K, 18); }
    (d.perhatian || []).forEach(function (p) {
      var w = p.tingkat === 'TINGGI' ? WARNA_PERIKSA : null;
      selTeks(ws, r, 1, p.tingkat === 'TINGGI' ? 'TINGGI' : 'SEDANG', { warna: w, tengah: true });
      selTeks(ws, r, 2, nama(p.bulan), { warna: w });
      selTeks(ws, r, 3, p.kode, { warna: w, tengah: true });
      ws.mergeCells(r, 4, r, K);
      selTeks(ws, r, 4, p.pesan, { warna: w });
      for (var z = 5; z <= K; z++) ws.getCell(r, z).border = KOTAK;
      ws.getRow(r).height = String(p.pesan).length > 110 ? 30 : 16;
      r++;
    });
    r++;
    ws.mergeCells(r, 1, r, K);
    ws.getCell(r, 1).value = 'STATUS DAN WAKTU SUMBER DATA PER BULAN';
    isiTebal(ws.getCell(r, 1));
    r++;
    // A Bulan | B-C Status DJPM (merge) ... disederhanakan: A Bulan | B Berkas bank | C - | D Status DJPM | E Daftar Pembayaran diperbarui | F Berkas bank terakhir diimpor | G Data Retur / BPJS
    ['BULAN', 'JUMLAH BERKAS BANK', 'BARIS DATA RETUR', 'STATUS DATA DJPM', 'DAFTAR PEMBAYARAN DIPERBARUI', 'BERKAS BANK TERAKHIR DIIMPOR', 'DATA RETUR DAN INVOICE BPJS DIIMPOR'].forEach(function (t, i) { kepalaSel(ws, r, i + 1, t); });
    ws.getRow(r).height = 42;
    r++;
    d.bulan.forEach(function (b) {
      selTeks(ws, r, 1, nama(b.bulan), { tebal: true });
      selAngka(ws, r, 2, b.jumlahBerkas || null);
      selAngka(ws, r, 3, b.dataRetur || null);
      selTeks(ws, r, 4, statusDjpm(b) + (b.bpjs ? '; BPJS: ' + statusBpjs(b) : ''));
      selTeks(ws, r, 5, waktuIndo(b.waktu && b.waktu.daftar));
      selTeks(ws, r, 6, waktuIndo(b.waktu && b.waktu.berkas));
      var lain = [];
      if (b.waktu && b.waktu.dataRetur) lain.push('Data Retur: ' + waktuIndo(b.waktu.dataRetur));
      if (b.bpjs && b.bpjs.dibuatAt) lain.push('Invoice BPJS: ' + waktuIndo(b.bpjs.dibuatAt));
      selTeks(ws, r, 7, lain.join('; '));
      ws.getRow(r).height = lain.length > 1 || String(statusDjpm(b)).length > 60 ? 30 : 16;
      r++;
    });
    r++;
    ws.mergeCells(r, 1, r, K);
    ws.getCell(r, 1).value = 'CATATAN SUMBER';
    isiTebal(ws.getCell(r, 1));
    [
      'Usulan: daftar Pembayaran DJPM dan BPJS (menu Pembayaran > Pembayaran). Daftar yang dibuat ulang menimpa yang lama; waktu terakhir diperbarui tertera di atas.',
      'Realisasi: berkas Bukti Salur Bank Sumut per layanan per bulan dan invoice BPJS TK (menu Pembayaran > Realisasi). Retur ke rekening kas Dinsos dikenali dari Rekening Kas Dinsos yang disetel di Realisasi DJPM' + (d.posisiData && d.posisiData.kasTerisi ? '.' : ' (SAAT REKAP INI DISUSUN REKENING KAS BELUM DISETEL).'),
      'Retur dibayar ulang: Proses Retur (menu Retur & Kematian) dengan status Sudah Dibayarkan. Data Retur: berkas retur bank bulanan (menu Retur & Kematian > Import Excel), dipakai hanya sebagai pembanding jumlah orang retur.',
      'Berkas ini tidak memuat nama, NIK, maupun nomor rekening penerima; hanya jumlah orang dan rupiah.'
    ].forEach(function (t, i) { catatan(ws, r + 1 + i, t, K, 30); });
    // Tanpa ws.views: beku panel tanpa baris/kolom beku menulis <pane> kosong yang tidak wajar bagi Excel.
    halaman(ws, judulBaris + ':' + judulBaris);
    return { ws: ws };
  }

  /**
   * @param d jawaban rekapTahunan dengan rincian "SEMUA" (+ `diambilPada`: waktu pengambilan, ISO). Mengembalikan Promise<ArrayBuffer>.
   */
  function susun(d) {
    return muatExcelJS().then(function (ExcelJS) {
      TAHUN = Number(d.tahun) > 0 ? Number(d.tahun) : 2027;
      var wb = new ExcelJS.Workbook();
      wb.creator = 'DJPM 2027';
      wb.created = new Date();
      // exceljs tidak menyimpan hasil rumus bernilai 0/kosong; paksa hitung ulang saat dibuka supaya sel tersebut tampil benar.
      wb.calcProperties = { fullCalcOnLoad: true };
      lembarRekap(wb, d);
      lembarLayanan(wb, d);
      lembarPeriksa(wb, d);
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

  global.djpmRekapExcel = { susun: susun, namaBerkas: namaBerkas, simpanBerkas: simpanBerkas };
})(typeof window !== 'undefined' ? window : globalThis);
