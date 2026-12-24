/**
 * public/js/realisasi-baca-berkas.js
 * Pembaca Excel "Bukti Salur" Bank Sumut untuk Realisasi DJPM (plans/plan-realisasi.md bagian 3.1). Dijalankan di BROWSER
 * (exceljs); server hanya menerima hasilnya ({rekening, nama, jumlah} per baris + totalBerkas) dan MENCOCOKKAN ULANG sendiri.
 * Modul MURNI (tanpa DOM): dipakai sebagai window.djpmRealisasiBaca di browser, dan lewat require() di uji Node.
 *
 * Bentuk berkas asli (diperiksa pada 16 berkas Oktober 2026, seluruh layanan):
 *  - satu lembar; baris 1-2 kepala laporan; baris 3 judul kolom; data di bawahnya; "Halaman N" dan judul kolom diulang tiap halaman;
 *    di akhir: baris TOTAL (tanpa nomor rekening) lalu "Printed By".
 *  - Judul kolom BERGESER: "Kode Bendahara Total Penghasilan" tergabung dalam satu sel, jadi jumlah (Total Penghasilan) ada
 *    SATU kolom di kanan sel itu; pada berkas Hindu judulnya benar (kolom terpisah). Kolom "Total Gaji" selaras dengan datanya.
 *  - Baris retur "DINSOS MEDAN/RETUR n REK" ikut sebagai baris data (rekening 14 digit, jumlah = n x tarif); kolom Total Gaji-nya
 *    KOSONG, jumlahnya hanya ada di kolom Total Penghasilan. Karena itu jumlah dibaca dari Total Gaji bila ada, kalau tidak dari
 *    Total Penghasilan. Penjumlahan semua baris wajib sama dengan baris total berkas (diperiksa pemanggil, aturan R2).
 *
 * Tidak ada baris yang dibuang diam-diam: baris dengan sel rekening berisi angka tetapi bukan 10-20 digit, atau baris rekening
 * tanpa jumlah, membuat pembacaan GAGAL dengan pesan nomor baris Excel-nya.
 */
(function (akar, pabrik) {
  if (typeof module === 'object' && module.exports) module.exports = pabrik();
  else akar.djpmRealisasiBaca = pabrik();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BATAS_BARIS = 5000;     // sama dengan BATAS_BARIS_REALISASI di server
  var BARIS_JUDUL_MAKS = 15;  // judul kolom dicari di sekian baris pertama
  var KOLOM_TOTAL_MAKS = 14;  // baris total dipindai sampai kolom ini
  var MAKS_NAMA = 150;

  function teksSel(v) {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'object') return String(v);
    if (v.richText) return v.richText.map(function (p) { return p.text; }).join('');
    if (v.result !== undefined) return teksSel(v.result);
    if (v.text !== undefined) return teksSel(v.text);
    return '';
  }
  /** Nilai sel ASLI (angka tetap angka); rumus -> hasilnya. */
  function nilaiSel(v) {
    if (v && typeof v === 'object' && !v.richText && v.result !== undefined) return v.result;
    return v;
  }
  function tegas(s) { return String(s).toUpperCase().replace(/\s+/g, ' ').trim(); }
  /** Buang spasi, titik, strip, tanda petik, dan karakter tak terlihat (sisa format sel). Nol di depan DIPERTAHANKAN. */
  function rapikanRekening(v) { return String(v === null || v === undefined ? '' : v).replace(/[\s.'\u2018\u2019`\-\u200B-\u200D]/g, ''); }

  /**
   * Teks/angka jumlah uang -> bilangan bulat, atau null bila bukan uang / bukan bilangan bulat.
   * Dikenali: 300000, "300000", "300000.00", "1,600,000.00" (gaya Amerika), "1.600.000,00" (gaya Indonesia), "Rp 300.000".
   */
  function parseJumlah(v) {
    var x = nilaiSel(v);
    if (typeof x === 'number') return Number.isFinite(x) && Math.floor(x) === x ? x : null;
    var s = teksSel(x).replace(/^\s*Rp\.?\s*/i, '').replace(/\s+/g, '');
    if (!s) return null;
    var angka;
    if (/^\d+$/.test(s)) angka = s;
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) angka = s.replace(/,/g, '');
    else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) angka = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d+\.\d+$/.test(s)) angka = s;
    else if (/^\d+,\d+$/.test(s)) angka = s.replace(',', '.');
    else return null;
    var n = Number(angka);
    return Number.isFinite(n) && Math.floor(n) === n ? n : null;
  }

  function lembarTampak(ws) { return ws.state !== 'hidden' && ws.state !== 'veryHidden'; }

  /** Judul kolom: baris pertama (dari 15 baris awal) yang memuat "No Rekening". Mengembalikan peta kolom, atau null. */
  function cariJudul(ws) {
    var maks = Math.min(BARIS_JUDUL_MAKS, ws.rowCount || 0);
    for (var r = 1; r <= maks; r++) {
      var kolomRek = 0, kolomNama = 0, kolomGaji = 0, kolomPenghasilan = 0;
      for (var c = 1; c <= KOLOM_TOTAL_MAKS; c++) {
        var t = tegas(teksSel(ws.getCell(r, c).value)).replace(/\./g, '');
        if (!t) continue;
        if (!kolomRek && /(^|\s)NO ?REK/.test(t)) kolomRek = c;
        else if (!kolomNama && /^NAMA/.test(t)) kolomNama = c;
        if (!kolomGaji && t.indexOf('TOTAL GAJI') >= 0) kolomGaji = c;
        if (!kolomPenghasilan && t.indexOf('TOTAL PENGHASILAN') >= 0) {
          // Sel gabungan "Kode Bendahara Total Penghasilan": datanya ada SATU kolom di kanan sel itu.
          kolomPenghasilan = t.indexOf('KODE BENDAHARA') >= 0 ? c + 1 : c;
        }
      }
      if (kolomRek) {
        if (!kolomGaji && !kolomPenghasilan) return { galat: 'Kolom jumlah ("Total Gaji" atau "Total Penghasilan") tidak ditemukan pada baris judul.' };
        return { baris: r, rekening: kolomRek, nama: kolomNama || kolomRek + 1, gaji: kolomGaji, penghasilan: kolomPenghasilan };
      }
    }
    return null;
  }

  /**
   * Tanggal cetak di kepala laporan bank (baris-baris di atas judul kolom), mis. "11/23/26" dari ": rpt-UM020600 : 11/23/26 12:00 AM".
   * Dikembalikan APA ADANYA (teks; tidak ditafsirkan bulan/tanggal) hanya sebagai info agar admin bisa memeriksa bulan yang dipilih.
   */
  function tanggalKepala(ws, barisJudul) {
    for (var r = 1; r < barisJudul; r++) {
      for (var c = 1; c <= KOLOM_TOTAL_MAKS; c++) {
        var m = /(^|[^0-9])(\d{1,2}\/\d{1,2}\/\d{2,4})([^0-9]|$)/.exec(teksSel(ws.getCell(r, c).value));
        if (m) return m[2];
      }
    }
    return '';
  }

  function adaRekening(ws, j) {
    for (var r = j.baris + 1; r <= ws.rowCount; r++) {
      if (/^\d{10,20}$/.test(rapikanRekening(teksSel(ws.getCell(r, j.rekening).value)))) return true;
    }
    return false;
  }

  function pilihLembar(wb) {
    var berjudul = [];
    var galatJudul = '';
    wb.worksheets.forEach(function (ws) {
      if (!lembarTampak(ws)) return;
      var j = cariJudul(ws);
      if (j && j.galat) galatJudul = j.galat;
      else if (j) berjudul.push({ ws: ws, judul: j });
    });
    if (berjudul.length === 0) throw new Error(galatJudul || 'Judul kolom "No Rekening" tidak ditemukan di 15 baris pertama. Pastikan ini berkas Bukti Salur dari Bank Sumut.');
    var berisi = berjudul.filter(function (l) { return adaRekening(l.ws, l.judul); });
    if (berisi.length === 0) throw new Error('Tidak ada baris data (nomor rekening 10-20 digit) di bawah judul kolom.');
    if (berisi.length > 1) {
      throw new Error('Berkas berisi data di beberapa lembar (' + berisi.map(function (l) { return '"' + l.ws.name + '"'; }).join(', ') + '). Sisakan satu lembar saja.');
    }
    return berisi[0];
  }

  /** Baca satu workbook exceljs yang sudah dimuat. Melempar Error berpesan bahasa Indonesia bila berkas tidak bisa dipercaya. */
  function bacaWorkbook(wb) {
    var lembar = pilihLembar(wb);
    var ws = lembar.ws, j = lembar.judul;
    var daftar = [], berupaAngka = 0, bedaGajiPenghasilan = 0, jumlahTerbaca = 0, barisTerakhir = j.baris;

    for (var r = j.baris + 1; r <= ws.rowCount; r++) {
      var mentah = nilaiSel(ws.getCell(r, j.rekening).value);
      var teks = rapikanRekening(teksSel(mentah));
      if (!teks) continue;
      if (!/^\d+$/.test(teks)) continue;                       // "Halaman N", "No Rekening" (judul berulang), "Printed By"
      if (teks.length < 10 || teks.length > 20) {
        throw new Error('Baris Excel ke-' + r + ': nomor rekening berisi angka tetapi panjangnya ' + teks.length + ' digit (seharusnya 10-20). Periksa berkasnya.');
      }
      if (typeof mentah === 'number') {
        // Angka di atas 2^53 sudah kehilangan digit di dalam berkas itu sendiri.
        if (!Number.isSafeInteger(mentah)) throw new Error('Baris Excel ke-' + r + ': nomor rekening berformat angka dan tidak utuh. Ubah kolomnya menjadi Teks.');
        berupaAngka++;
      }
      var gaji = j.gaji ? parseJumlah(ws.getCell(r, j.gaji).value) : null;
      var penghasilan = j.penghasilan ? parseJumlah(ws.getCell(r, j.penghasilan).value) : null;
      var jumlah = gaji !== null && gaji > 0 ? gaji : (penghasilan !== null && penghasilan > 0 ? penghasilan : null);
      if (jumlah === null) throw new Error('Baris Excel ke-' + r + ': jumlah tidak terbaca (kosong, nol, atau bukan bilangan bulat).');
      if (gaji !== null && gaji > 0 && penghasilan !== null && penghasilan > 0 && gaji !== penghasilan) bedaGajiPenghasilan++;
      daftar.push({ rekening: teks, nama: teksSel(ws.getCell(r, j.nama).value).replace(/\s+/g, ' ').trim().slice(0, MAKS_NAMA), jumlah: jumlah, baris: r });
      jumlahTerbaca += jumlah;
      barisTerakhir = r;
      if (daftar.length > BATAS_BARIS) throw new Error('Terlalu banyak baris data (maksimal ' + BATAS_BARIS + ' per berkas).');
    }

    // Baris total = sel berisi uang di baris-baris SESUDAH baris data terakhir (tanpa nomor rekening). Dipakai angka yang SAMA dengan
    // jumlah terbaca bila ada; jika tidak ada yang sama, angka terbesar (supaya pesan selisih menunjuk total yang dimaksud).
    var kandidat = [];
    for (var rr = barisTerakhir + 1; rr <= ws.rowCount; rr++) {
      for (var c = 1; c <= KOLOM_TOTAL_MAKS; c++) {
        var n = parseJumlah(ws.getCell(rr, c).value);
        if (n !== null && n > 0 && kandidat.indexOf(n) < 0) kandidat.push(n);
      }
    }
    var totalBerkas = kandidat.length === 0 ? null : (kandidat.indexOf(jumlahTerbaca) >= 0 ? jumlahTerbaca : Math.max.apply(null, kandidat));

    return {
      daftar: daftar,
      jumlahBaris: daftar.length,
      jumlahTerbaca: jumlahTerbaca,
      totalBerkas: totalBerkas,
      totalKandidat: kandidat,
      namaLembar: ws.name,
      tanggalKepala: tanggalKepala(ws, j.baris),
      berupaAngka: berupaAngka,
      bedaGajiPenghasilan: bedaGajiPenghasilan
    };
  }

  /** Baca isi berkas .xlsx (ArrayBuffer/Buffer). `ExcelJS` = pustaka exceljs yang sudah dimuat pemanggil. */
  function bacaBerkas(isi, ExcelJS) {
    var wb = new ExcelJS.Workbook();
    return wb.xlsx.load(isi).then(function () { return wb; }, function () {
      throw new Error('Berkas tidak bisa dibaca. Pastikan formatnya Excel .xlsx (bukan .xls, .csv, atau PDF).');
    }).then(bacaWorkbook);
  }

  return {
    bacaBerkas: bacaBerkas,
    bacaWorkbook: bacaWorkbook,
    parseJumlah: parseJumlah,
    rapikanRekening: rapikanRekening,
    BATAS_BARIS: BATAS_BARIS
  };
});
