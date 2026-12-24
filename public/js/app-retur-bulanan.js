// Retur & Kematian > Import Excel (khusus Admin Utama): olah Excel retur bank menjadi Data Retur bulan N. Rencana: plans/plan-tools-pembayaran-retur.md (T4).
// Dimuat saat tab Import Excel pertama kali dibuka (app-retur-kematian.js). Excel dibaca & disusun DI BROWSER (exceljs); server
// hanya menerima daftar {rekening, nama}, mencocokkan, dan menyimpan (domains/returBulanan.ts).
// Isi berkas bank SELALU ditampilkan lewat textContent. Yang disimpan = persis daftar yang dipratinjau.
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  var JUDUL_KOLOM = ['NO', 'NAMA PADA REKENING', 'NIK', 'JK', 'ALAMAT', 'LAYANAN', 'NOMOR REKENING', 'KECAMATAN', 'KELURAHAN', 'NO. KONTAK', 'STATUS'];
  var LEBAR_KOLOM = [6, 34, 20, 13, 42, 28, 19, 20, 22, 17, 48];
  var LATAR = { 'NAMA BERBEDA': 'bg-amber-50', 'TIDAK DITEMUKAN': 'bg-rose-50' };
  var WARNA_EXCEL = { 'NAMA BERBEDA': 'FFFEF3C7', 'TIDAK DITEMUKAN': 'FFFFE4E6' };

  var el = {};          // elemen layar
  var pratinjau = null; // { bulan, namaBerkas, daftar, baris, sudahAda } -- hasil olahan yang BELUM disimpan
  var tampilan = null;  // { bulan, baris } -- yang sedang ditampilkan di tabel
  var urutan = 0;       // nomor permintaan: jawaban yang basi (bulan/berkas sudah diganti) diabaikan
  var urutanDaftar = 0; // idem untuk daftar tersimpan (bisa diminta ulang sebelum jawaban lama tiba)
  var urutanCadangan = 0; // supaya pengambilan data untuk cadangan tidak digabung dengan permintaan lama
  var generasi = 0;     // naik saat layar dikosongkan (keluar/ganti akun): pekerjaan lama tidak boleh mengunduh, memberi pesan, atau menggambar lagi
  var DIGIT_REKENING = 14; // semua rekening penerima 2027 14 digit; panjang lain hanya diperingatkan

  // ---------------------------------------------------------------- pembantu
  function buat(tag, kelas, teks) {
    var e = document.createElement(tag);
    if (kelas) e.className = kelas;
    if (teks !== undefined && teks !== null) e.textContent = String(teks);
    return e;
  }
  function tombol(teks, kelas, klik) {
    var b = buat('button', 'px-4 py-2 rounded-lg text-xs font-semibold transition min-h-[38px] ' + kelas, teks);
    b.type = 'button';
    if (klik) b.addEventListener('click', klik);
    return b;
  }
  var UTAMA = 'bg-sky-600 hover:bg-sky-700 text-white';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100';
  // Bingkai kolom isian = warna tab Import Excel (violet; lihat TAB_DALAM di app-retur-kematian.js).
  var BINGKAI = 'border-2 border-violet-400 rounded-lg bg-white hover:border-violet-500 focus:ring-2 focus:ring-violet-200 focus:border-violet-600 outline-none';
  var BAHAYA = 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200';

  function server(aksi, args) {
    return new Promise(function (resolve, reject) {
      var run = global.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      run[aksi].apply(run, [dataPengguna.token].concat(args || []));
    });
  }
  function toast(pesan, jenis) { tampilkanToast(pesan, jenis); }
  function toastGalat(e) { toast(typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e), 'gagal'); }

  // ---------------------------------------------------------------- membaca Excel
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
  function teksSel(v) {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'object') return String(v);
    if (v.richText) return v.richText.map(function (p) { return p.text; }).join('');
    if (v.result !== undefined) return teksSel(v.result);
    if (v.text !== undefined) return teksSel(v.text);
    return '';
  }

  /** Baris judul "NO. REK | NAMA" (0 = tidak ada di 10 baris pertama). */
  function cariJudul(ws) {
    for (var i = 1; i <= 10; i++) {
      var a = teksSel(ws.getCell(i, 1).value).toUpperCase().trim();
      var b = teksSel(ws.getCell(i, 2).value).toUpperCase().trim();
      if (/^NO\.?\s*REK/.test(a) && /^NAMA/.test(b)) return i;
    }
    return 0;
  }
  function bulanA1(ws) {
    var a1 = teksSel(ws.getCell(1, 1).value).toUpperCase().trim();
    return BULAN.indexOf(a1) >= 0 ? a1 : '';
  }
  function adaData(ws, barisJudul) {
    for (var r = barisJudul + 1; r <= ws.rowCount; r++) {
      if (teksSel(ws.getCell(r, 1).value).trim() || teksSel(ws.getCell(r, 2).value).trim()) return true;
    }
    return false;
  }

  /** Satu lembar saja yang diolah, dan tidak boleh ada lembar berisi data yang terlewat diam-diam. */
  function pilihLembar(wb, bulanDipilih) {
    var berjudul = [];
    wb.worksheets.forEach(function (ws) {
      if (ws.state === 'hidden' || ws.state === 'veryHidden') return;
      var judul = cariJudul(ws);
      if (judul) berjudul.push({ ws: ws, judul: judul });
    });
    if (berjudul.length === 0) throw new Error('Judul kolom "NO. REK" (kolom A) dan "NAMA" (kolom B) tidak ditemukan di 10 baris pertama.');
    var berisi = berjudul.filter(function (l) { return adaData(l.ws, l.judul); });
    if (berisi.length === 0) throw new Error('Tidak ada baris data di bawah judul kolom.');
    if (berisi.length === 1) return berisi[0];
    var sesuai = berisi.filter(function (l) { return bulanDipilih && bulanA1(l.ws) === bulanDipilih; });
    if (sesuai.length === 1) return sesuai[0];
    var nama = berisi.map(function (l) { return '"' + l.ws.name + '"'; }).join(', ');
    throw new Error('Berkas berisi data di beberapa lembar (' + nama + '). Pilih bulan yang tertulis di A1 lembar yang dimaksud, atau sisakan satu lembar saja.');
  }

  /** Format bank: judul "NO. REK | NAMA" di salah satu dari 10 baris pertama, data di bawahnya; A1 boleh berisi nama bulan (opsional). */
  function bacaBerkas(isi, bulanDipilih) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      return wb.xlsx.load(isi).then(function () { return wb; }, function () {
        throw new Error('Berkas tidak bisa dibaca. Pastikan formatnya Excel .xlsx (bukan .xls atau .csv).');
      });
    }).then(function (wb) {
      var lembar = pilihLembar(wb, bulanDipilih);
      var ws = lembar.ws;
      var daftar = [], berupaAngka = 0, janggal = 0;
      for (var r = lembar.judul + 1; r <= ws.rowCount; r++) {
        var mentah = ws.getCell(r, 1).value;
        var angka = typeof mentah === 'number' || (mentah && typeof mentah === 'object' && typeof mentah.result === 'number');
        var nilaiAngka = typeof mentah === 'number' ? mentah : (angka ? mentah.result : 0);
        var rekening = teksSel(mentah).trim();
        var nama = teksSel(ws.getCell(r, 2).value).trim();
        if (!rekening && !nama) continue;
        if (!rekening) throw new Error('Baris Excel ke-' + r + ' (' + nama + '): nomor rekening kosong.');
        if (angka) {
          // Angka di atas 2^53 sudah kehilangan digit di dalam berkas itu sendiri.
          if (!Number.isSafeInteger(nilaiAngka)) throw new Error('Baris Excel ke-' + r + ': nomor rekening berformat angka dan tidak utuh. Ubah kolomnya menjadi Teks.');
          berupaAngka++;
        }
        if (rekening.replace(/[\s.'’`\-]/g, '').length !== DIGIT_REKENING) janggal++;
        daftar.push({ rekening: rekening, nama: nama });
      }
      return { daftar: daftar, bulanDiBerkas: bulanA1(ws), berupaAngka: berupaAngka, janggal: janggal, lembar: wb.worksheets.length > 1 ? ws.name : '' };
    });
  }

  // ---------------------------------------------------------------- unduh Excel
  function susunExcel(bulan, baris) {
    return muatExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      var garis = { style: 'thin' };
      var kotak = { top: garis, left: garis, bottom: garis, right: garis };
      function lembar(nama, judul, kolom, lebar, isi, warna) {
        var ws = wb.addWorksheet(nama);
        ws.mergeCells(1, 1, 1, kolom.length);
        ws.getCell(1, 1).value = judul;
        ws.getCell(1, 1).font = { bold: true, size: 12 };
        ws.getCell(1, 1).alignment = { horizontal: 'center' };
        kolom.forEach(function (k, i) {
          ws.getColumn(i + 1).width = lebar[i];
          var sel = ws.getCell(3, i + 1);
          sel.value = k;
          sel.font = { bold: true };
          sel.border = kotak;
          sel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDE6F0' } };
        });
        isi.forEach(function (nilai, n) {
          nilai.forEach(function (v, i) {
            var sel = ws.getCell(4 + n, i + 1);
            sel.value = v;
            sel.border = kotak;
            // Rekening, NIK, dan nomor kontak tetap TEKS (nol di depan & digit panjang utuh).
            if (typeof v === 'string') sel.numFmt = '@';
            if (warna[n]) sel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: warna[n] } };
          });
        });
        ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
      }
      var judul = 'DATA RETUR BULAN ' + bulan + ' ' + TAHUN;
      lembar('Data Retur', judul, JUDUL_KOLOM, LEBAR_KOLOM,
        baris.map(function (r) {
          return [r.no, r.namaRekeningBank, r.nik, r.jenisKelamin, r.alamat, r.layanan, r.nomorRekening, r.kecamatan, r.kelurahan, r.noKontak, r.status];
        }),
        baris.map(function (r) { return WARNA_EXCEL[r.hasilCocok] || ''; }));
      var perlu = baris.filter(function (r) { return r.hasilCocok !== 'COCOK'; });
      if (perlu.length > 0) {
        lembar('Perlu Diperbaiki', judul + ' - PERLU DIPERBAIKI',
          ['NO', 'NAMA PADA REKENING', 'NOMOR REKENING', 'KETERANGAN', 'PEMILIK REKENING DI DATA ' + TAHUN], [6, 34, 19, 22, 40],
          perlu.map(function (r) { return [r.no, r.namaRekeningBank, r.nomorRekening, r.hasilCocok, r.namaPemilikRekening]; }),
          perlu.map(function (r) { return WARNA_EXCEL[r.hasilCocok] || ''; }));
      }
      return wb.xlsx.writeBuffer();
    });
  }
  function simpanBerkas(isi, nama) {
    var url = URL.createObjectURL(new Blob([isi], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var a = buat('a');
    a.href = url;
    a.download = nama;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  // ---------------------------------------------------------------- layar
  function bangun(wadah) {
    el.wadah = wadah;
    var kartu = buat('div', 'bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6');
    kartu.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-3', 'Olah Berkas Retur dari Bank'));
    var grid = buat('div', 'grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end');

    var kBulan = buat('label', 'block text-xs font-medium text-slate-600', 'Bulan Retur ' + TAHUN);
    el.bulan = buat('select', 'mt-1 w-full px-3 py-2 text-sm ' + BINGKAI);
    el.bulan.id = 'retur-bulan';
    [''].concat(BULAN).forEach(function (b) { var o = buat('option', '', b || '-- Pilih Bulan --'); o.value = b; el.bulan.appendChild(o); });
    kBulan.appendChild(el.bulan);

    var kBerkas = buat('label', 'block text-xs font-medium text-slate-600', 'Berkas Excel dari bank (.xlsx)');
    el.berkas = buat('input', 'mt-1 w-full px-3 py-2 text-xs ' + BINGKAI);
    el.berkas.id = 'retur-berkas';
    el.berkas.type = 'file';
    el.berkas.accept = '.xlsx';
    kBerkas.appendChild(el.berkas);

    el.proses = tombol('Proses', UTAMA, proses);
    el.proses.id = 'retur-proses';
    el.reset = tombol('Reset', GARIS, resetOlah);
    el.reset.id = 'retur-reset';
    el.reset.title = 'Kosongkan pilihan bulan, berkas, dan pratinjau. Data retur yang sudah tersimpan tidak berubah.';
    var tombolAksi = buat('div', 'flex gap-2');
    tombolAksi.appendChild(el.proses); tombolAksi.appendChild(el.reset);
    grid.appendChild(kBulan); grid.appendChild(kBerkas); grid.appendChild(tombolAksi);
    kartu.appendChild(grid);
    kartu.appendChild(buat('p', 'text-xs text-slate-500 mt-2', 'Format: judul kolom "NO. REK" (kolom A) dan "NAMA" (kolom B) di salah satu dari 10 baris pertama, data di bawahnya. Pilih bulan di atas (bila A1 berisi nama bulan, bulan terisi otomatis). Proses hanya menampilkan pratinjau, belum menyimpan.'));
    el.bulan.addEventListener('change', batalkanPratinjau);
    el.berkas.addEventListener('change', batalkanPratinjau);

    el.hasil = buat('div', 'hidden mb-6');
    el.hasil.id = 'retur-hasil';

    var tersimpan = buat('div', 'mb-6');
    tersimpan.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-3', 'Data Retur Tersimpan'));
    el.daftar = buat('div', '');
    el.daftar.id = 'retur-daftar';
    tersimpan.appendChild(el.daftar);

    wadah.appendChild(kartu);
    wadah.appendChild(el.hasil);
    wadah.appendChild(tersimpan);
  }

  function kosongkanHasil() {
    tampilan = null;
    el.hasil.textContent = '';
    el.hasil.classList.add('hidden');
  }
  function batalkanPratinjau() {
    urutan++;
    pratinjau = null;
    kosongkanHasil();
    pulihkanTombol(el.proses);
  }

  /** Mulai dari awal: bulan, berkas, dan hasil olahan di layar dikosongkan. Data tersimpan tidak disentuh. */
  function resetOlah() {
    batalkanPratinjau(); // juga membuat jawaban server yang masih ditunggu menjadi basi
    el.berkas.value = '';
    el.bulan.value = '';
  }

  function proses() {
    var berkas = el.berkas.files && el.berkas.files[0];
    if (!berkas) { toast('Pilih berkas Excel dari bank dulu.', 'gagal'); return; }
    var nomor = ++urutan;
    pratinjau = null;
    kosongkanHasil();
    setTombolMemuat(el.proses, 'Memproses...');
    var baca;
    var bulanDipilih = el.bulan.value;
    berkas.arrayBuffer().then(function (isi) { return bacaBerkas(isi, bulanDipilih); }).then(function (b) {
      if (nomor !== urutan) return null;
      baca = b;
      // Bulan belum dipilih: pakai yang tertulis di A1.
      if (!el.bulan.value && b.bulanDiBerkas) el.bulan.value = b.bulanDiBerkas;
      if (!el.bulan.value) throw new Error('Pilih bulan retur dulu.');
      return server('pratinjauReturBulanan', [el.bulan.value, b.daftar]);
    }).then(function (res) {
      if (nomor !== urutan) return;
      pulihkanTombol(el.proses);
      if (!res) return;
      if (!res.sukses) { toast(res.pesan || 'Gagal memproses berkas.', 'gagal'); return; }
      var peringatan = [];
      if (baca.bulanDiBerkas && baca.bulanDiBerkas !== res.bulan) peringatan.push('Di dalam berkas tertulis bulan ' + baca.bulanDiBerkas + ', sedangkan yang dipilih ' + res.bulan + '.');
      if (baca.lembar) peringatan.push('Berkas punya lebih dari satu lembar; yang diolah lembar "' + baca.lembar + '".');
      if (baca.janggal) peringatan.push(baca.janggal + ' baris memakai nomor rekening yang tidak ' + DIGIT_REKENING + ' digit; periksa berkasnya.');
      if (baca.berupaAngka) peringatan.push(baca.berupaAngka + ' nomor rekening berformat angka di Excel; angka 0 di depan mungkin hilang.');
      if (res.ringkasan.gandaDiBerkas) peringatan.push(res.ringkasan.gandaDiBerkas + ' baris memakai nomor rekening yang muncul lebih dari sekali di berkas.');
      if (res.sudahAda && res.sudahAda.terproses > 0) peringatan.push('Data retur bulan ' + res.bulan + ' TIDAK DAPAT diganti: ' + res.sudahAda.terproses + ' laporannya sudah diproses, terkendala, atau dibayarkan (tab Proses Retur).');
      else if (res.sudahAda) peringatan.push('Data retur bulan ' + res.bulan + ' sudah ada (' + res.sudahAda.jumlah + ' baris). Menyimpan akan menggantinya.');
      pratinjau = { bulan: res.bulan, namaBerkas: berkas.name, daftar: baca.daftar, baris: res.baris, sudahAda: res.sudahAda, bulanDiBerkas: baca.bulanDiBerkas };
      tampilkanHasil(res.bulan, res.baris, 'Pratinjau (belum disimpan)', peringatan, true);
    }).catch(function (e) {
      if (nomor !== urutan) return;
      pulihkanTombol(el.proses);
      toastGalat(e);
    });
  }

  function tampilkanHasil(bulan, baris, judul, peringatan, bisaSimpan) {
    tampilan = { bulan: bulan, baris: baris };
    el.hasil.textContent = '';
    el.hasil.classList.remove('hidden');
    var n = function (h) { return baris.filter(function (r) { return r.hasilCocok === h; }).length; };
    var perlu = baris.length - n('COCOK');

    el.hasil.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-2', judul + ' - ' + bulan + ' ' + TAHUN));
    var ringkas = buat('p', 'text-sm text-slate-700 mb-2', 'Jumlah ' + baris.length + ' · Cocok ' + n('COCOK') + ' · Nama berbeda ' + n('NAMA BERBEDA') + ' · Tidak ditemukan ' + n('TIDAK DITEMUKAN'));
    ringkas.id = 'retur-ringkasan';
    el.hasil.appendChild(ringkas);
    (peringatan || []).forEach(function (p) {
      el.hasil.appendChild(buat('p', 'retur-peringatan bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2 mb-2', p));
    });

    var aksi = buat('div', 'flex flex-wrap items-center gap-2 mb-3');
    if (bisaSimpan) {
      el.simpan = tombol('Simpan sebagai Data Retur ' + bulan, 'bg-emerald-600 hover:bg-emerald-700 text-white', simpan);
      el.simpan.id = 'retur-simpan';
      aksi.appendChild(el.simpan);
    } else {
      var unduh = tombol('Unduh Excel', UTAMA, function () { unduhTampilan(unduh); });
      unduh.id = 'retur-unduh';
      aksi.appendChild(unduh);
    }
    aksi.appendChild(tombol('Tutup', GARIS, function () { pratinjau = null; urutan++; kosongkanHasil(); }));
    var saring = null;
    if (perlu > 0) {
      var label = buat('label', 'flex items-center gap-2 text-xs text-slate-600');
      saring = buat('input', 'accent-violet-600');
      saring.type = 'checkbox';
      saring.id = 'retur-saring';
      label.appendChild(saring);
      label.appendChild(document.createTextNode('Hanya yang perlu diperiksa (' + perlu + ')'));
      aksi.appendChild(label);
    }
    el.hasil.appendChild(aksi);

    var bungkus = buat('div', 'overflow-x-auto rounded-lg border border-slate-200');
    var tabel = buat('table', 'w-full text-left border-collapse bg-white');
    var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
    JUDUL_KOLOM.forEach(function (k) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap', k)); });
    var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
    var badan = buat('tbody', 'text-xs text-slate-700 divide-y divide-slate-100');
    badan.id = 'retur-isi';
    function isi() {
      badan.textContent = '';
      baris.forEach(function (r) {
        if (saring && saring.checked && r.hasilCocok === 'COCOK') return;
        var tr = buat('tr', LATAR[r.hasilCocok] || '');
        [r.no, r.namaRekeningBank, r.nik, r.jenisKelamin, r.alamat, r.layanan, r.nomorRekening, r.kecamatan, r.kelurahan, r.noKontak, r.status].forEach(function (v, i) {
          var td = buat('td', 'px-3 py-2 align-top' + (i === 4 ? ' min-w-[220px]' : ' whitespace-nowrap'), v);
          if (i === 1 && r.hasilCocok !== 'COCOK') {
            var ket = r.hasilCocok === 'NAMA BERBEDA' ? 'NAMA BERBEDA: rekening ini milik ' + r.namaPemilikRekening : 'TIDAK DITEMUKAN di data ' + TAHUN;
            td.appendChild(buat('div', 'text-[11px] font-semibold text-rose-700', ket));
          }
          tr.appendChild(td);
        });
        badan.appendChild(tr);
      });
    }
    if (saring) saring.addEventListener('change', isi);
    isi();
    tabel.appendChild(badan);
    bungkus.appendChild(tabel);
    el.hasil.appendChild(bungkus);
  }

  // Laporan dari tab Lapor Retur disimpan terpisah (ditautkan lewat bulan + NIK), jadi tidak ikut terhapus saat Data Retur diganti/dihapus.
  function catatanLaporan(n) {
    return n > 0 ? ' Bulan ini sudah punya ' + n + ' laporan retur; laporan tetap tersimpan.' : '';
  }

  function tanyaTimpa(bulan, sudahAda, bulanDiBerkas) {
    var beda = bulanDiBerkas && bulanDiBerkas !== bulan ? ' Perhatian: berkas ini tertulis bulan ' + bulanDiBerkas + '.' : '';
    return konfirmasiAksi({ judul: 'Ganti Data Retur ' + bulan + '?', pesan: 'Data retur bulan ' + bulan + ' sudah ada (' + sudahAda.jumlah + ' baris) dan akan diganti seluruhnya dengan berkas ini.' + beda + catatanLaporan(sudahAda.laporan), tipe: 'warning', teksKonfirmasi: 'Ganti' });
  }

  // K14: bulan yang laporannya sudah diproses/terkendala/dibayarkan tidak boleh diganti atau dihapus (server menolak juga; ini hanya menghemat langkah).
  function pesanTerproses(aksi, bulan, n) {
    return 'Data retur bulan ' + bulan + ' tidak dapat ' + aksi + ': sudah ada ' + n + ' laporan yang diproses, terkendala, atau dibayarkan. Selesaikan atau batalkan prosesnya di tab Proses Retur lebih dulu.';
  }

  function simpan() {
    var p = pratinjau;
    if (!p) return;
    if (p.sudahAda && p.sudahAda.terproses > 0) { toast(pesanTerproses('diganti', p.bulan, p.sudahAda.terproses), 'gagal'); return; }
    var nomor = urutan;
    var tanya = Promise.resolve(true);
    var timpa = false;
    if (p.sudahAda) { timpa = true; tanya = tanyaTimpa(p.bulan, p.sudahAda, p.bulanDiBerkas); }
    else if (p.bulanDiBerkas && p.bulanDiBerkas !== p.bulan) {
      tanya = konfirmasiAksi({ judul: 'Bulan berbeda', pesan: 'Berkas tertulis bulan ' + p.bulanDiBerkas + '. Tetap simpan sebagai ' + p.bulan + '?', tipe: 'warning', teksKonfirmasi: 'Tetap simpan' });
    }
    var btn = el.simpan;
    var gen = generasi;
    var kirim = function (t) {
      setTombolMemuat(btn, 'Menyimpan...');
      return server('simpanReturBulanan', [p.bulan, p.namaBerkas, p.daftar, t]);
    };
    tanya.then(function (ya) {
      if (!ya || nomor !== urutan || gen !== generasi) return null;
      return kirim(timpa).then(function (res) {
        if (!res || !res.perluKonfirmasi) return res;
        // Bulan itu baru saja terisi sejak pratinjau: tanyakan dulu.
        pulihkanTombol(btn);
        if (nomor !== urutan) return { sukses: false, pesan: 'Belum disimpan: bulan atau berkas sudah diganti.' };
        return tanyaTimpa(p.bulan, res.sudahAda, p.bulanDiBerkas).then(function (lagi) { return lagi ? kirim(true) : null; });
      });
    }).then(function (res) {
      pulihkanTombol(btn);
      // Sudah keluar akun saat penyimpanan selesai: data tetap tersimpan di server; cadangan bisa diulang lewat tombol "Cadangkan ke Drive".
      if (!res || gen !== generasi) return;
      if (!res.sukses) { toast(res.pesan || 'Gagal menyimpan data retur.', 'gagal'); return; }
      toast(res.pesan, 'sukses');
      cadangkan(p.bulan); // berjalan di belakang; gagal tidak membatalkan data yang sudah tersimpan
      // Kosongkan formulir hanya bila belum diisi berkas/bulan lain selama penyimpanan berjalan.
      if (nomor === urutan) { el.berkas.value = ''; el.bulan.value = ''; pratinjau = null; urutan++; kosongkanHasil(); }
      muatDaftar();
    }).catch(function (e) { pulihkanTombol(btn); if (gen !== generasi) return; toastGalat(e); muatDaftar(); });
  }

  // ---------------------------------------------------------------- cadangan ke Drive
  function keBase64(isi) {
    var b = new Uint8Array(isi), s = '';
    for (var i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    return btoa(s);
  }
  /** Isi cadangan diambil ulang dari server supaya persis sama dengan yang tersimpan. */
  function cadangkan(bulan, btn) {
    var gagal = function (pesan) { toast('Cadangan Drive bulan ' + bulan + ' GAGAL: ' + pesan + ' Data tetap tersimpan; ulangi lewat tombol "Cadangkan ke Drive".', 'gagal'); };
    var gen = generasi;
    if (btn) setTombolMemuat(btn, 'Mencadangkan...');
    return server('ambilReturBulanan', [bulan, ++urutanCadangan]).then(function (res) {
      if (gen !== generasi) return null;
      if (!res || !res.sukses) return res;
      return susunExcel(res.bulan, res.baris).then(function (isi) { return server('cadangkanReturBulanan', [bulan, keBase64(isi)]); });
    }).then(function (res) {
      if (gen !== generasi) return;
      if (res && res.sukses) toast(res.pesan, 'sukses'); else gagal((res && res.pesan) || 'tidak ada jawaban.');
    }).catch(function (e) {
      if (gen !== generasi) return;
      gagal(String((e && e.message) || e));
    }).then(function () { if (btn) pulihkanTombol(btn); });
  }

  // ---------------------------------------------------------------- data tersimpan
  function muatDaftar() {
    if (!el.daftar) return;   // layar sudah dikosongkan
    var nomor = ++urutanDaftar;
    el.daftar.textContent = '';
    el.daftar.appendChild(buat('p', 'text-xs text-slate-500', 'Memuat...'));
    // Nomor ikut dikirim: api-bridge menggabungkan permintaan berargumen sama, sehingga permintaan baru
    // (sesudah simpan/hapus) bisa menerima jawaban permintaan lama. Server mengabaikan argumen ini.
    server('daftarReturBulanan', [nomor]).then(function (res) {
      if (nomor !== urutanDaftar) return;
      el.daftar.textContent = '';
      if (!res || !res.sukses) { el.daftar.appendChild(buat('p', 'text-xs text-rose-700', (res && res.pesan) || 'Gagal memuat daftar.')); return; }
      if (res.daftar.length === 0) { el.daftar.appendChild(buat('p', 'text-xs text-slate-500', 'Belum ada data retur tersimpan.')); return; }
      var bungkus = buat('div', 'overflow-x-auto rounded-lg border border-slate-200');
      var tabel = buat('table', 'w-full text-left border-collapse bg-white');
      var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
      ['Bulan', 'Jumlah', 'Cocok', 'Nama berbeda', 'Tidak ditemukan', 'Diunggah', 'Aksi'].forEach(function (k) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap', k)); });
      var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
      var badan = buat('tbody', 'text-sm text-slate-700 divide-y divide-slate-100');
      res.daftar.forEach(function (d) {
        var tr = buat('tr');
        var kapan = d.dibuatAt ? new Date(d.dibuatAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '';
        [d.bulan, d.jumlah, d.cocok, d.namaBerbeda, d.tidakDitemukan, kapan + (d.dibuatOleh ? ' · ' + d.dibuatOleh : '')].forEach(function (v) {
          tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', v));
        });
        var sel = buat('td', 'px-3 py-2 whitespace-nowrap');
        var lihat = tombol('Lihat', GARIS, function () { buka(d.bulan, lihat, false); });
        var unduh = tombol('Unduh Excel', GARIS + ' ml-1', function () { buka(d.bulan, unduh, true); });
        var cadang = tombol('Cadangkan ke Drive', GARIS + ' ml-1', function () { cadangkan(d.bulan, cadang); });
        var hapus = tombol('Hapus', BAHAYA + ' ml-1', function () { hapusBulan(d, hapus); });
        sel.appendChild(lihat); sel.appendChild(unduh); sel.appendChild(cadang); sel.appendChild(hapus);
        tr.appendChild(sel);
        badan.appendChild(tr);
      });
      tabel.appendChild(badan);
      bungkus.appendChild(tabel);
      el.daftar.appendChild(bungkus);
    }).catch(function (e) {
      if (nomor !== urutanDaftar) return;
      el.daftar.textContent = '';
      el.daftar.appendChild(tombol('Gagal memuat. Coba lagi', GARIS, muatDaftar));
      toastGalat(e);
    });
  }

  function unduhExcel(bulan, baris, gen) {
    return susunExcel(bulan, baris).then(function (isi) {
      if (gen !== undefined && gen !== generasi) return;   // sudah keluar akun: jangan mengunduh data bank ke perangkat
      simpanBerkas(isi, 'Data_Retur_' + bulan + '_' + TAHUN + '.xlsx');
    });
  }
  function unduhTampilan(btn) {
    if (!tampilan) return;
    setTombolMemuat(btn, 'Menyusun...');
    var gen = generasi;
    unduhExcel(tampilan.bulan, tampilan.baris, gen).then(function () { pulihkanTombol(btn); }, function (e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); });
  }
  function buka(bulan, btn, langsungUnduh) {
    var nomor = langsungUnduh ? urutan : ++urutan;
    // Proses yang masih berjalan jadi basi dan tidak akan memulihkan tombolnya sendiri.
    if (!langsungUnduh) pulihkanTombol(el.proses);
    setTombolMemuat(btn, 'Memuat...');
    var gen = generasi;
    server('ambilReturBulanan', [bulan]).then(function (res) {
      if (gen !== generasi) return null;
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal memuat data retur.', 'gagal'); return null; }
      if (langsungUnduh) return unduhExcel(res.bulan, res.baris, gen);
      if (nomor !== urutan) return null;
      pratinjau = null;
      tampilkanHasil(res.bulan, res.baris, 'Data tersimpan', [], false);
      el.hasil.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return null;
    }).then(function () { pulihkanTombol(btn); }).catch(function (e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); });
  }
  function hapusBulan(d, btn) {
    if (d.terproses > 0) { toast(pesanTerproses('dihapus', d.bulan, d.terproses), 'gagal'); return; }
    var gen = generasi;
    konfirmasiAksi({ judul: 'Hapus Data Retur ' + d.bulan + '?', pesan: d.jumlah + ' baris data retur bulan ' + d.bulan + ' akan dihapus. Tindakan ini tidak bisa dibatalkan. Berkas cadangannya di Drive tidak ikut dihapus.' + catatanLaporan(d.laporan), tipe: 'danger', teksKonfirmasi: 'Hapus' }).then(function (ya) {
      if (!ya || gen !== generasi) return null;   // sudah Keluar/ganti akun selama dialog terbuka
      setTombolMemuat(btn, 'Menghapus...');
      return server('hapusReturBulanan', [d.bulan]).then(function (res) {
        pulihkanTombol(btn);
        if (gen !== generasi) return;
        toast((res && res.pesan) || 'Gagal menghapus.', res && res.sukses ? 'sukses' : 'gagal');
        if (tampilan && tampilan.bulan === d.bulan) { pratinjau = null; urutan++; kosongkanHasil(); pulihkanTombol(el.proses); }
        muatDaftar();
      });
    }).catch(function (e) { pulihkanTombol(btn); if (gen !== generasi) return; toastGalat(e); muatDaftar(); });
  }

  /** Kosongkan layar dan data (dipanggil saat keluar/ganti akun; tombol Keluar tidak memuat ulang halaman): isi berkas bank tidak boleh tersisa. */
  function kosongkan() {
    generasi++; urutan++; urutanDaftar++; urutanCadangan++;
    pratinjau = null; tampilan = null;
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  global.djpmReturBulanan = {
    kosongkan: kosongkan,
    /** Dipanggil tiap sub-halaman Retur dibuka: bangun sekali, segarkan daftar tersimpan. */
    buka: function (wadah) {
      if (!el.daftar) bangun(wadah);
      muatDaftar();
    }
  };
})(window);
