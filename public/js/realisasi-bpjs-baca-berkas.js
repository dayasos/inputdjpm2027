/**
 * public/js/realisasi-bpjs-baca-berkas.js
 * Pembaca invoice BPJS Ketenagakerjaan ("Detail Iuran Wadah", .xls/.xlsx) untuk Realisasi BPJS TK (plans/plan-realisasi-bpjs.md bagian 3.1).
 * Dijalankan di BROWSER dengan SheetJS (public/js/vendor/xlsx.full.min.js); server hanya menerima hasilnya (larik ringkas per baris)
 * dan MENCOCOKKAN ULANG sendiri. Modul MURNI (tanpa DOM): window.djpmRealisasiBpjsBaca di browser, require() di uji Node.
 *
 * Bentuk berkas asli (diperiksa 2026-12-25): BIFF8 .xls, satu lembar "Detail Iuran Wadah", judul kolom di baris 1, 18 kolom, SEMUA sel teks,
 * tanpa baris total dan tanpa tanggal/periode. Kolom dicari dari JUDUL (bukan posisi), huruf besar/kecil dan spasi diabaikan.
 *
 * Aturan (BR9): tidak ada baris yang dibuang atau diubah diam-diam. Baris rusak (NIK bukan 16 digit, angka tak terbaca, Total Iuran
 * tidak sama dengan JHT + JKK + JKM) membuat pembacaan GAGAL; pesan menyebut nomor baris Excel (maks. 10 contoh) TANPA isi NIK/nama.
 */
(function (akar, pabrik) {
  if (typeof module === 'object' && module.exports) module.exports = pabrik();
  else akar.djpmRealisasiBpjsBaca = pabrik();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BATAS_BARIS = 25000;      // per bulan (semua berkas); sama dengan BATAS_BARIS_BPJS di server
  var BATAS_BYTE = 15 * 1024 * 1024;
  var BARIS_JUDUL_MAKS = 10;    // judul kolom dicari di sekian baris pertama
  var MAKS_CONTOH_GALAT = 10;
  var MAKS_NAMA = 150, MAKS_KODE = 20, MAKS_PAKET = 60, MAKS_CATATAN = 300;
  var BATAS_IURAN = 10000000;   // sama dengan server

  // Kolom wajib dan opsional: kunci -> pola judul (sudah dinormalkan: huruf besar, spasi tunggal).
  var KOLOM = {
    nik: /^NIK$/,
    nama: /^NAMA( LENGKAP)?$/,
    jht: /^IURAN JHT$/,
    jkk: /^IURAN JKK$/,
    jkm: /^IURAN JKM$/,
    total: /^TOTAL IURAN$/,
    kode: /^JENIS PEKERJAAN$/,
    paket: /^PAKET$/,
    bulanProgram: /^BULAN PROGRAM$/
  };
  var WAJIB = [['nik', 'NIK'], ['nama', 'Nama Lengkap'], ['jkk', 'Iuran JKK'], ['jkm', 'Iuran JKM'], ['total', 'Total Iuran']];
  // Kolom tanda yang, bila terisi, dicatat sebagai keterangan (urutan = urutan di catatan).
  var TANDA = [
    ['meninggal', 'Meninggal Dunia', /^MENINGGAL DUNIA$/],
    ['klaim', 'Klaim', /^KLAIM( |$)/],
    ['aktifNpw', 'Aktif di NPW', /^AKTIF DI NPW$/],
    ['tagihNpw', 'Tagihan di NPW', /^TAGIHAN DI NPW$/],
    ['kur', 'Terdaftar KUR', /^TERDAFTAR KUR$/],
    ['usia', 'Usia', /^USIA$/]
  ];

  function teks(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    if (v instanceof Date) return '';
    return String(v);
  }
  function tegas(s) { return teks(s).toUpperCase().replace(/\s+/g, ' ').trim(); }
  function rapikanSpasi(s) { return teks(s).replace(/\s+/g, ' ').trim(); }

  /** Buang spasi, titik, tanda petik, dan karakter tak terlihat. Mengembalikan teks digit, atau null bila sel angka tak utuh. */
  function rapikanNik(v) {
    return teks(v).replace(/[\s.'\u2018\u2019`\u200B-\u200D\u00A0]/g, '');
  }

  /**
   * Teks/angka iuran -> bilangan bulat >= 0, atau null bila bukan uang / bukan bilangan bulat.
   * Dikenali: 16800, "16800", "16.800", "16,800", "16.800,00", "16,800.00", "Rp 16.800". Sel KOSONG -> null (pemanggil menentukan).
   */
  function parseJumlah(v) {
    if (typeof v === 'number') return Number.isFinite(v) && Math.floor(v) === v && v >= 0 ? v : null;
    var s = teks(v).replace(/^\s*Rp\.?\s*/i, '').replace(/[\s\u00A0]+/g, '');
    if (!s) return null;
    var angka;
    if (/^\d+$/.test(s)) angka = s;
    else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) angka = s.replace(/,/g, '');
    else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) angka = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d+\.\d+$/.test(s)) angka = s;
    else if (/^\d+,\d+$/.test(s)) angka = s.replace(',', '.');
    else return null;
    var n = Number(angka);
    return Number.isFinite(n) && Math.floor(n) === n && n >= 0 && n <= Number.MAX_SAFE_INTEGER ? n : null;
  }

  /** Nomor wadah dari nama berkas "DETIL_IURAN_WADAH_<nomor>_000 (2).xls"; kosong bila tidak ada. */
  function nomorWadahDariNama(nama) {
    var m = /DETIL_IURAN_WADAH_(\d+)_/i.exec(teks(nama));
    return m ? m[1] : '';
  }

  /** Cari baris judul (dari 10 baris pertama) yang memuat "NIK" dan "TOTAL IURAN". Mengembalikan {baris(indeks 0), kolom{}, tanda{}}, atau null. */
  function cariJudul(rows) {
    var maks = Math.min(BARIS_JUDUL_MAKS, rows.length);
    for (var r = 0; r < maks; r++) {
      var sel = rows[r] || [];
      var kolom = {}, tanda = {};
      for (var c = 0; c < sel.length; c++) {
        var t = tegas(sel[c]);
        if (!t) continue;
        for (var k in KOLOM) if (kolom[k] === undefined && KOLOM[k].test(t)) { kolom[k] = c; break; }
        for (var i = 0; i < TANDA.length; i++) if (tanda[TANDA[i][0]] === undefined && TANDA[i][2].test(t)) { tanda[TANDA[i][0]] = c; break; }
      }
      if (kolom.nik !== undefined && kolom.total !== undefined) return { baris: r, kolom: kolom, tanda: tanda };
    }
    return null;
  }

  function bulatKecil(v) {
    var s = rapikanSpasi(v);
    if (!s) return 1;
    return /^\d{1,3}$/.test(s) ? Number(s) : null;
  }

  /**
   * Baca SATU lembar (larik baris -> larik sel). Mengembalikan {daftar, jumlahBaris, totalIuran, barisPertamaData} atau melempar Error berpesan Indonesia.
   * `rows` = hasil sheet_to_json(header:1, raw:true, defval:'').
   */
  function bacaLembar(rows, judul) {
    var j = judul || cariJudul(rows);
    var kolom = j.kolom, tanda = j.tanda;
    var kurang = WAJIB.filter(function (w) { return kolom[w[0]] === undefined; }).map(function (w) { return w[1]; });
    if (kurang.length) throw new Error('Kolom wajib tidak ditemukan pada baris judul: ' + kurang.join(', ') + '.');

    var daftar = [], galat = [], jumlahGalat = 0, jumlahTotal = 0, barisTerakhir = j.baris;
    function catat(nomor, pesan) {
      jumlahGalat++;
      if (galat.length < MAKS_CONTOH_GALAT) galat.push('Baris Excel ke-' + nomor + ': ' + pesan);
    }

    for (var r = j.baris + 1; r < rows.length; r++) {
      var sel = rows[r] || [];
      var mentahNik = sel[kolom.nik];
      var nik = rapikanNik(mentahNik);
      if (!nik) continue;                                       // baris kosong / tanpa NIK dilewati
      var nomor = r + 1;
      // Baris total berjaga-jaga di kolom NIK ("TOTAL", "JUMLAH"): bukan data, diperiksa terpisah di bawah.
      if (!/\d/.test(nik) && /^(SUB ?)?(TOTAL|JUMLAH)/i.test(nik)) continue;
      if (typeof mentahNik === 'number' && !Number.isSafeInteger(mentahNik)) {
        catat(nomor, 'NIK berformat angka dan tidak utuh. Ubah kolom NIK menjadi Teks.');
        continue;
      }
      if (!/^\d{16}$/.test(nik)) {
        catat(nomor, 'NIK harus tepat 16 digit angka (terbaca ' + nik.length + ' karakter).');
        continue;
      }
      var jht = kolom.jht === undefined || rapikanSpasi(sel[kolom.jht]) === '' ? 0 : parseJumlah(sel[kolom.jht]);
      var jkk = parseJumlah(sel[kolom.jkk]);
      var jkm = parseJumlah(sel[kolom.jkm]);
      var total = parseJumlah(sel[kolom.total]);
      var rusak = [];
      if (jht === null) rusak.push('Iuran JHT');
      if (jkk === null) rusak.push('Iuran JKK');
      if (jkm === null) rusak.push('Iuran JKM');
      if (total === null) rusak.push('Total Iuran');
      if (rusak.length) { catat(nomor, rusak.join(', ') + ' bukan bilangan bulat nol atau lebih.'); continue; }
      if (jht > BATAS_IURAN || jkk > BATAS_IURAN || jkm > BATAS_IURAN || total > BATAS_IURAN) { catat(nomor, 'nilai iuran melebihi batas wajar (10 juta).'); continue; }
      if (total === 0) { catat(nomor, 'Total Iuran nol.'); continue; }
      if (total !== jht + jkk + jkm) { catat(nomor, 'Total Iuran tidak sama dengan Iuran JHT + JKK + JKM.'); continue; }
      var bp = kolom.bulanProgram === undefined ? 1 : bulatKecil(sel[kolom.bulanProgram]);
      if (bp === null || bp < 1 || bp > 24) { catat(nomor, 'Bulan Program tidak terbaca (harus 1 sampai 24).'); continue; }
      var nama = rapikanSpasi(sel[kolom.nama]);
      if (!nama) { catat(nomor, 'Nama Lengkap kosong.'); continue; }
      var catatan = [];
      TANDA.forEach(function (t) {
        if (tanda[t[0]] === undefined) return;
        var isi = rapikanSpasi(sel[tanda[t[0]]]);
        if (isi) catatan.push(t[1] + ': ' + isi);
      });
      daftar.push([
        nik,
        nama.slice(0, MAKS_NAMA),
        kolom.kode === undefined ? '' : rapikanSpasi(sel[kolom.kode]).slice(0, MAKS_KODE),
        kolom.paket === undefined ? '' : rapikanSpasi(sel[kolom.paket]).slice(0, MAKS_PAKET),
        bp, jht, jkk, jkm, total,
        catatan.join('; ').slice(0, MAKS_CATATAN)
      ]);
      jumlahTotal += total;
      barisTerakhir = r;
      if (daftar.length > BATAS_BARIS) throw new Error('Terlalu banyak baris data (maksimal ' + BATAS_BARIS + ' per bulan).');
    }

    if (jumlahGalat > 0) {
      throw new Error(galat.join(' ') + (jumlahGalat > galat.length ? ' (dan ' + (jumlahGalat - galat.length) + ' masalah lain.)' : '') + ' Berkas tidak diproses.');
    }

    // Baris total berjaga-jaga (format sekarang tidak punya): baris SESUDAH data terakhir yang memuat kata total/jumlah dan angka. Angkanya wajib
    // memuat jumlah Total Iuran terbaca; baris yang angkanya hanya jumlah peserta (mis. "Jumlah peserta: 10.102") diterima sebagai baris hitungan.
    for (var rr = barisTerakhir + 1; rr < rows.length; rr++) {
      var s2 = rows[rr] || [];
      var adaKata = false, angka = [];
      for (var c = 0; c < s2.length; c++) {
        var t2 = tegas(s2[c]);
        if (/(^| )(TOTAL|JUMLAH)( |$)/.test(t2)) adaKata = true;
        var n = parseJumlah(s2[c]);
        if (n !== null && n > 0) angka.push(n);
      }
      if (adaKata && angka.length) {
        var hitungan = angka.every(function (x) { return x === daftar.length; });
        if (angka.indexOf(jumlahTotal) < 0 && !hitungan) {
          throw new Error('Baris total di berkas (baris Excel ke-' + (rr + 1) + ') tidak sama dengan jumlah Total Iuran yang terbaca (Rp ' + jumlahTotal.toLocaleString('id-ID') + '). Berkas tidak diproses.');
        }
      }
    }
    return { daftar: daftar, jumlahBaris: daftar.length, totalIuran: jumlahTotal };
  }

  /**
   * Pilih lembar yang dipakai dari daftar {nama, baris, tersembunyi}. Satu-satunya lembar berjudul yang berisi data; lebih dari satu = ditolak.
   */
  function pilihLembar(lembarLembar) {
    var berjudul = [];
    lembarLembar.forEach(function (l) {
      if (l.tersembunyi) return;
      var j = cariJudul(l.baris);
      if (j) berjudul.push({ nama: l.nama, baris: l.baris, judul: j });
    });
    if (berjudul.length === 0) throw new Error('Judul kolom "NIK" dan "Total Iuran" tidak ditemukan di 10 baris pertama. Pastikan ini berkas Detail Iuran Wadah dari BPJS Ketenagakerjaan.');
    var berisi = berjudul.filter(function (l) {
      for (var r = l.judul.baris + 1; r < l.baris.length; r++) {
        var sel = l.baris[r] || [];
        if (rapikanNik(sel[l.judul.kolom.nik])) return true;
      }
      return false;
    });
    if (berisi.length === 0) throw new Error('Tidak ada baris data (kolom NIK terisi) di bawah judul kolom.');
    if (berisi.length > 1) throw new Error('Berkas berisi data di beberapa lembar (' + berisi.map(function (l) { return '"' + l.nama + '"'; }).join(', ') + '). Sisakan satu lembar saja.');
    return berisi[0];
  }

  /**
   * Baca isi berkas (ArrayBuffer/Uint8Array/Buffer). `XLSX` = SheetJS yang sudah dimuat pemanggil. Mengembalikan hasil satu berkas, atau
   * melempar Error berpesan Indonesia. SheetJS hanya dipakai MEMBACA, tanpa rumus/HTML/gaya.
   */
  function bacaBerkas(isi, XLSX, namaBerkas) {
    var ukuran = isi && (isi.byteLength !== undefined ? isi.byteLength : isi.length);
    if (!ukuran) throw new Error('Berkas kosong.');
    if (ukuran > BATAS_BYTE) throw new Error('Berkas terlalu besar (maksimal 15 MB).');
    var wb;
    try {
      // TANPA sheetRows: opsi itu memotong baris DIAM-DIAM (melanggar BR9). Pengaman ukuran = batas 15 MB di atas + batas 25.000 baris data.
      wb = XLSX.read(isi, { type: 'array', cellFormula: false, cellHTML: false, cellStyles: false, cellDates: false, cellNF: false });
    } catch (e) {
      throw new Error('Berkas tidak bisa dibaca. Pastikan formatnya Excel (.xls atau .xlsx) dari BPJS Ketenagakerjaan.');
    }
    var infoLembar = (wb.Workbook && wb.Workbook.Sheets) || [];
    var lembarLembar = wb.SheetNames.map(function (nama, i) {
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[nama], { header: 1, raw: true, defval: '', blankrows: true });
      return { nama: nama, baris: rows, tersembunyi: !!(infoLembar[i] && infoLembar[i].Hidden) };
    });
    var l = pilihLembar(lembarLembar);
    var hasil = bacaLembar(l.baris, l.judul);
    hasil.namaLembar = l.nama;
    hasil.namaBerkas = teks(namaBerkas).slice(0, 200);
    hasil.nomorWadah = nomorWadahDariNama(namaBerkas);
    return hasil;
  }

  /**
   * Gabungkan hasil beberapa berkas untuk SATU bulan (BR8; pengaman bila BPJS memecah invoice). Urutan berkas dipertahankan.
   * Melempar Error bila jumlah baris seluruhnya melebihi batas.
   */
  function gabungkan(hasilHasil) {
    var daftar = [], total = 0, nama = [], wadah = [];
    hasilHasil.forEach(function (h) {
      Array.prototype.push.apply(daftar, h.daftar);
      total += h.totalIuran;
      if (h.namaBerkas) nama.push(h.namaBerkas);
      if (h.nomorWadah && wadah.indexOf(h.nomorWadah) < 0) wadah.push(h.nomorWadah);
    });
    if (daftar.length > BATAS_BARIS) throw new Error('Terlalu banyak baris data (maksimal ' + BATAS_BARIS + ' per bulan).');
    return {
      daftar: daftar, jumlahBaris: daftar.length, totalIuran: total,
      namaBerkas: nama.join(' + ').slice(0, 500), nomorWadah: wadah.join(', ').slice(0, 100), jumlahBerkas: hasilHasil.length,
      wadahBerbeda: wadah.length > 1
    };
  }

  return {
    bacaBerkas: bacaBerkas,
    bacaLembar: bacaLembar,
    pilihLembar: pilihLembar,
    gabungkan: gabungkan,
    parseJumlah: parseJumlah,
    nomorWadahDariNama: nomorWadahDariNama,
    BATAS_BARIS: BATAS_BARIS,
    BATAS_BYTE: BATAS_BYTE
  };
});
