// Menu Pembayaran > Realisasi > Realisasi DJPM (khusus Admin Utama): impor Excel Bukti Salur Bank Sumut (1 berkas = 1 layanan = 1 bulan),
// pratinjau, simpan, daftar tersimpan, dan rekap pembanding usulan. Rencana: plans/plan-realisasi.md (bagian 4.2, 6.3).
// Dimuat saat sub-tab dibuka (app-realisasi.js). Excel dibaca DI BROWSER (realisasi-baca-berkas.js + exceljs); server menerima {rekening, nama, jumlah}
// per baris + total di berkas, MENCOCOKKAN ULANG sendiri, dan menyimpan salinannya (domains/realisasi.ts). Yang disimpan = berkas yang dipratinjau.
// Isi berkas bank SELALU ditampilkan lewat textContent. Warna layar ini = emerald (keputusan R9).
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  var JUDUL_KOLOM = ['NO', 'NAMA DI BANK', 'NO. REKENING', 'JUMLAH', 'HASIL', 'NAMA REKENING DI DATA ' + TAHUN, 'NIK', 'LAYANAN', 'KECAMATAN', 'KELURAHAN'];
  var LATAR = { 'LAYANAN BERBEDA': 'bg-amber-50', 'TIDAK DITEMUKAN': 'bg-rose-50', 'RETUR': 'bg-sky-50' };
  var TEKS_HASIL = { 'COCOK': 'text-emerald-700', 'LAYANAN BERBEDA': 'text-amber-700', 'TIDAK DITEMUKAN': 'text-rose-700', 'RETUR': 'text-sky-700' };
  var TEKS_DARI_USULAN = 'dikenali dari daftar Pembayaran (data penerima sekarang sudah berubah/tidak ada)';   // R11
  var TANGGAL_MIN = TAHUN + '-01-01';
  var TANGGAL_MAKS = (TAHUN + 1) + '-03-31';   // pembayaran Desember bisa cair awal tahun berikutnya (sama dengan server)

  var el = {};            // elemen layar
  var pratinjau = null;   // { bulan, layanan, namaBerkas, daftar, totalBerkas, sudahAda } -- hasil olahan yang BELUM disimpan
  var tampilan = null;    // yang sedang tampil di tabel hasil
  var layananData = [];   // layanan yang ada di data penerima (dari server)
  var urutan = 0;         // nomor permintaan olah: jawaban yang basi (bulan/berkas sudah diganti) diabaikan
  var urutanDaftar = 0;
  var urutanRekap = 0;
  var urutanRincian = 0;
  var urutanUnduh = 0;
  var urutanKas = 0;
  var kasSibuk = false;   // satu ubahan rekening kas pada satu waktu (jawaban server tidak tertukar urutannya)
  var kasList = null;     // nomor rekening kas Dinsos yang sudah disetel (null = belum dimuat)
  var generasi = 0;       // naik saat layar dikosongkan (keluar/ganti akun): pekerjaan lama tidak boleh menggambar/memberi pesan lagi

  // Versi skrip ini (?v=...) dipakai juga untuk memuat penyusun Excel.
  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }
  var modulExcel = null;  // Promise pemuatan app-realisasi-excel.js (dimuat sekali, saat unduh pertama)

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
  var UTAMA = 'bg-emerald-600 hover:bg-emerald-700 text-white';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100';
  var BAHAYA = 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200';
  // Bingkai kolom isian = warna sub-tab Realisasi DJPM (emerald).
  var BINGKAI = 'border-2 border-emerald-400 rounded-lg bg-white hover:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:border-emerald-600 outline-none';

  function server(aksi, args) {
    return new Promise(function (resolve, reject) {
      var run = global.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      run[aksi].apply(run, [dataPengguna.token].concat(args || []));
    });
  }
  function toast(pesan, jenis) { tampilkanToast(pesan, jenis); }
  function toastGalat(e) { toast(typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e), 'gagal'); }
  function rp(n) { var x = Number(n || 0); return (x < 0 ? '-' : '') + 'Rp ' + Math.abs(x).toLocaleString('id-ID'); }
  function tanggalIndo(t) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : (t || ''); }
  function bulanSekarang() {
    var n = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta', month: 'numeric' }));
    return BULAN[(n >= 1 && n <= 12 ? n : 1) - 1];
  }
  function waktuIndo(w) { return w ? new Date(w).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : ''; }
  function huruf(s) { return String(s || '').toUpperCase().replace(/[^A-Z]/g, ''); }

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

  function muatModulExcel() {
    if (global.djpmRealisasiExcel) return Promise.resolve(global.djpmRealisasiExcel);
    if (!modulExcel) {
      modulExcel = new Promise(function (resolve, reject) {
        var sk = document.createElement('script');
        sk.src = '/js/app-realisasi-excel.js' + (VERSI ? '?v=' + VERSI : '');
        sk.onload = function () { if (global.djpmRealisasiExcel) resolve(global.djpmRealisasiExcel); else { modulExcel = null; reject(new Error('Penyusun Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); } };
        sk.onerror = function () { sk.remove(); modulExcel = null; reject(new Error('Penyusun Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); };
        document.head.appendChild(sk);
      });
    }
    return modulExcel;
  }

  function opsiBulan(select, nilai) {
    BULAN.forEach(function (b) { var o = buat('option', '', b); o.value = b; select.appendChild(o); });
    select.value = nilai;
  }
  function isiLayanan() {
    if (!el.layanan) return;
    var dipilih = el.layanan.value;
    el.layanan.textContent = '';
    var kosong = buat('option', '', layananData.length ? '-- Pilih Layanan --' : 'Memuat layanan...');
    kosong.value = '';
    el.layanan.appendChild(kosong);
    layananData.forEach(function (l) { var o = buat('option', '', l); o.value = l; el.layanan.appendChild(o); });
    if (dipilih && layananData.indexOf(dipilih) >= 0) el.layanan.value = dipilih;
  }

  // ---------------------------------------------------------------- layar
  function bangun(wadah) {
    el.wadah = wadah;
    var kartu = buat('div', 'bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6');
    kartu.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-3', 'Import Data Realisasi DJPM'));
    var grid = buat('div', 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end');

    var kBulan = buat('label', 'block text-xs font-medium text-slate-600', 'Bulan Pembayaran ' + TAHUN);
    el.bulan = buat('select', 'mt-1 w-full px-3 py-2 text-sm ' + BINGKAI);
    el.bulan.id = 'realisasi-bulan';
    opsiBulan(el.bulan, bulanSekarang());
    kBulan.appendChild(el.bulan);

    var kLayanan = buat('label', 'block text-xs font-medium text-slate-600', 'Layanan (1 berkas = 1 layanan)');
    el.layanan = buat('select', 'mt-1 w-full px-3 py-2 text-sm ' + BINGKAI);
    el.layanan.id = 'realisasi-layanan';
    kLayanan.appendChild(el.layanan);
    isiLayanan();

    var kTanggal = buat('label', 'block text-xs font-medium text-slate-600', 'Tanggal Cair (diketik admin)');
    el.tanggal = buat('input', 'mt-1 w-full px-3 py-2 text-sm ' + BINGKAI);
    el.tanggal.id = 'realisasi-tanggal';
    el.tanggal.type = 'date';
    el.tanggal.min = TANGGAL_MIN;
    el.tanggal.max = TANGGAL_MAKS;
    kTanggal.appendChild(el.tanggal);

    var kBerkas = buat('label', 'block text-xs font-medium text-slate-600', 'Berkas Bukti Salur dari bank (.xlsx)');
    el.berkas = buat('input', 'mt-1 w-full px-3 py-2 text-xs ' + BINGKAI);
    el.berkas.id = 'realisasi-berkas';
    el.berkas.type = 'file';
    el.berkas.accept = '.xlsx';
    kBerkas.appendChild(el.berkas);

    grid.appendChild(kBulan); grid.appendChild(kLayanan); grid.appendChild(kTanggal); grid.appendChild(kBerkas);
    kartu.appendChild(grid);

    el.proses = tombol('Proses', UTAMA, proses);
    el.proses.id = 'realisasi-proses';
    el.reset = tombol('Reset', GARIS, resetOlah);
    el.reset.id = 'realisasi-reset';
    el.reset.title = 'Kosongkan pilihan, berkas, dan pratinjau. Realisasi yang sudah tersimpan tidak berubah.';
    var aksi = buat('div', 'flex gap-2 mt-3');
    aksi.appendChild(el.proses); aksi.appendChild(el.reset);
    kartu.appendChild(aksi);
    kartu.appendChild(buat('p', 'text-xs text-slate-500 mt-2', 'Berkas "Bukti Salur" dari Bank Sumut, 1 berkas = 1 layanan. Proses hanya menampilkan pratinjau, BELUM menyimpan. Jumlah yang terbaca harus sama dengan total di akhir berkas; bila tidak, berkas tidak bisa disimpan. Jumlah diambil dari berkas bank, bukan dari tarif.'));
    el.bulan.addEventListener('change', batalkanPratinjau);
    el.layanan.addEventListener('change', batalkanPratinjau);
    el.berkas.addEventListener('change', batalkanPratinjau);

    el.hasil = buat('div', 'hidden mb-6');
    el.hasil.id = 'realisasi-hasil';

    var tersimpan = buat('div', 'mb-6');
    tersimpan.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-3', 'Realisasi Tersimpan & Rekap'));
    var baris = buat('div', 'flex flex-wrap items-end gap-3 mb-3');
    var kLihat = buat('label', 'block text-xs font-medium text-slate-600', 'Bulan');
    el.bulanLihat = buat('select', 'mt-1 block px-3 py-2 text-sm ' + BINGKAI);
    el.bulanLihat.id = 'realisasi-bulan-lihat';
    opsiBulan(el.bulanLihat, bulanSekarang());
    kLihat.appendChild(el.bulanLihat);
    el.bulanLihat.addEventListener('change', function () { muatDaftar(); muatRekap(); });
    var muat = tombol('Muat ulang', GARIS, function () { muatDaftar(); muatRekap(); if (!kasSibuk) muatKas(); });
    muat.id = 'realisasi-muat-ulang';
    baris.appendChild(kLihat); baris.appendChild(muat);
    tersimpan.appendChild(baris);
    el.daftar = buat('div', '');
    el.daftar.id = 'realisasi-daftar';
    tersimpan.appendChild(el.daftar);

    var rekap = buat('div', 'mt-6');
    rekap.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-1', 'Rekap Bulan: Usulan vs Realisasi'));
    rekap.appendChild(buat('p', 'text-xs text-slate-500 mb-3', 'Usulan = daftar Pembayaran DJPM bulan itu. Dicocokkan lewat NIK (bukan rekening), jadi rekening yang diperbaiki lewat Proses Retur tidak dianggap berbeda.'));
    el.rekap = buat('div', '');
    el.rekap.id = 'realisasi-rekap';
    rekap.appendChild(el.rekap);
    el.rincian = buat('div', 'mt-4');
    el.rincian.id = 'realisasi-rincian';
    rekap.appendChild(el.rincian);
    tersimpan.appendChild(rekap);

    wadah.appendChild(kartu);
    wadah.appendChild(el.hasil);
    wadah.appendChild(tersimpan);
    wadah.appendChild(bangunKas());
  }

  // ---------------------------------------------------------------- rekening kas Dinsos (retur)
  function bangunKas() {
    var k = buat('div', 'bg-sky-50 border border-sky-200 rounded-xl p-4 mt-6');
    k.id = 'realisasi-kas';
    k.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-1', 'Rekening Kas Dinsos (tujuan retur)'));
    k.appendChild(buat('p', 'text-xs text-slate-600 mb-3', 'Transfer yang gagal dikembalikan bank ke satu rekening kas Dinsos dan tampil sebagai satu baris di berkas bank (mis. "DINSOS MEDAN/RETUR 4 REK"). Jumlahnya = jumlah retur layanan itu (Rp1.600.000 di Bilal Jenazah = 4 orang). Isi nomor rekening kas itu agar barisnya dikenali sebagai Retur, bukan "Tidak ditemukan". Namanya tidak dipakai karena tidak tetap. Berlaku untuk Proses dan Simpan berikutnya; realisasi yang sudah tersimpan tidak berubah (import ulang bila perlu).'));
    el.kasDaftar = buat('div', 'mb-3');
    el.kasDaftar.id = 'realisasi-kas-daftar';
    k.appendChild(el.kasDaftar);
    var baris = buat('div', 'flex flex-wrap items-end gap-3');
    var kNomor = buat('label', 'block text-xs font-medium text-slate-600', 'Nomor rekening kas');
    el.kasNomor = buat('input', 'mt-1 block w-48 px-3 py-2 text-sm ' + BINGKAI);
    el.kasNomor.id = 'realisasi-kas-nomor';
    el.kasNomor.type = 'text';
    el.kasNomor.inputMode = 'numeric';
    el.kasNomor.maxLength = 30;
    el.kasNomor.autocomplete = 'off';
    kNomor.appendChild(el.kasNomor);
    var kKet = buat('label', 'block text-xs font-medium text-slate-600', 'Keterangan (opsional)');
    el.kasKet = buat('input', 'mt-1 block w-48 px-3 py-2 text-sm ' + BINGKAI);
    el.kasKet.id = 'realisasi-kas-ket';
    el.kasKet.type = 'text';
    el.kasKet.maxLength = 100;
    el.kasKet.autocomplete = 'off';
    kKet.appendChild(el.kasKet);
    el.kasTambah = tombol('Tambah', UTAMA, tambahKas);
    el.kasTambah.id = 'realisasi-kas-tambah';
    baris.appendChild(kNomor); baris.appendChild(kKet); baris.appendChild(el.kasTambah);
    k.appendChild(baris);
    return k;
  }

  function gambarKas(daftar, batas) {
    if (!el.kasDaftar) return;
    kasList = daftar.map(function (x) { return x.nomorRekening; });
    el.kasDaftar.textContent = '';
    if (daftar.length === 0) {
      el.kasDaftar.appendChild(buat('p', 'text-xs text-slate-500 italic', 'Belum ada rekening kas. Baris retur di berkas bank akan terbaca sebagai TIDAK DITEMUKAN.'));
    }
    daftar.forEach(function (x) {
      var b = buat('div', 'flex flex-wrap items-center gap-2 mb-1 realisasi-kas-baris');
      b.appendChild(buat('span', 'text-sm font-semibold text-slate-800', x.nomorRekening));
      if (x.keterangan) b.appendChild(buat('span', 'text-xs text-slate-600', '· ' + x.keterangan));
      var hapus = tombol('Hapus', BAHAYA, function () { hapusKas(x.nomorRekening, hapus); });
      b.appendChild(hapus);
      el.kasDaftar.appendChild(b);
    });
    if (el.kasTambah) el.kasTambah.disabled = daftar.length >= (batas || 5);
  }

  function muatKas() {
    if (!el.kasDaftar) return;
    var nomor = ++urutanKas;
    var gen = generasi;
    server('daftarRekeningKasRealisasi', [nomor]).then(function (res) {
      if (nomor !== urutanKas || gen !== generasi) return;
      if (!res || !res.sukses) { el.kasDaftar.textContent = ''; el.kasDaftar.appendChild(buat('p', 'text-xs text-rose-700', (res && res.pesan) || 'Gagal memuat rekening kas.')); return; }
      gambarKas(res.daftar, res.batas);
    }).catch(function (e) {
      if (nomor !== urutanKas || gen !== generasi) return;
      el.kasDaftar.textContent = '';
      el.kasDaftar.appendChild(tombol('Gagal memuat rekening kas. Coba lagi', GARIS, muatKas));
      toastGalat(e);
    });
  }

  /** Pencocokan memakai rekening kas yang berlaku SAAT Proses/Simpan, jadi pratinjau yang sedang tampil dibuang bila pengaturannya berubah. */
  function setelahKasBerubah(res) {
    gambarKas(res.daftar, res.batas);
    if (pratinjau) { batalkanPratinjau(); toast('Pengaturan berubah: pratinjau dikosongkan. Klik Proses lagi.', 'info'); }
  }

  function kasMasihSibuk() {
    if (kasSibuk) toast('Tunggu, perubahan rekening kas sebelumnya belum selesai.', 'info');
    return kasSibuk;
  }

  function tambahKas() {
    if (kasMasihSibuk()) return;
    var nomorIsi = (el.kasNomor.value || '').replace(/[\s.\-]/g, '');
    if (!/^[0-9]{10,20}$/.test(nomorIsi)) { toast('Nomor rekening kas harus 10-20 digit angka.', 'gagal'); el.kasNomor.focus(); return; }
    var gen = generasi;
    kasSibuk = true;
    urutanKas++;   // daftar yang sedang dimuat (bila ada) sudah usang
    setTombolMemuat(el.kasTambah, 'Menyimpan...');
    server('simpanRekeningKasRealisasi', [nomorIsi, el.kasKet.value]).then(function (res) {
      if (gen !== generasi) return;
      kasSibuk = false;
      pulihkanTombol(el.kasTambah);
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal menyimpan rekening kas.', 'gagal'); muatKas(); return; }
      toast(res.pesan, 'sukses');
      el.kasNomor.value = '';
      el.kasKet.value = '';
      setelahKasBerubah(res);
    }).catch(function (e) { if (gen !== generasi) return; kasSibuk = false; if (el.kasTambah) pulihkanTombol(el.kasTambah); toastGalat(e); muatKas(); });
  }

  function hapusKas(nomorRek, btn) {
    if (kasMasihSibuk()) return;
    var gen = generasi;
    konfirmasiAksi({
      judul: 'Hapus rekening kas?',
      pesan: 'Rekening kas ' + nomorRek + ' dihapus dari pengaturan. Realisasi yang sudah tersimpan tidak berubah. Proses/Simpan berikutnya akan membaca baris rekening itu sebagai TIDAK DITEMUKAN.',
      tipe: 'danger', teksKonfirmasi: 'Ya, hapus'
    }).then(function (ya) {
      if (!ya || gen !== generasi || kasMasihSibuk()) return null;
      kasSibuk = true;
      urutanKas++;
      setTombolMemuat(btn, 'Menghapus...');
      return server('hapusRekeningKasRealisasi', [nomorRek]).then(function (res) {
        if (gen !== generasi) return;
        kasSibuk = false;
        pulihkanTombol(btn);
        if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal menghapus rekening kas.', 'gagal'); muatKas(); return; }
        toast(res.pesan, 'sukses');
        setelahKasBerubah(res);
      }, function (e) { if (gen !== generasi) return; kasSibuk = false; pulihkanTombol(btn); toastGalat(e); muatKas(); });
    }).catch(function (e) { if (gen !== generasi) return; toastGalat(e); });
  }

  function kosongkanHasil() {
    tampilan = null;
    if (!el.hasil) return;
    el.hasil.textContent = '';
    el.hasil.classList.add('hidden');
  }
  function batalkanPratinjau() {
    urutan++;
    pratinjau = null;
    kosongkanHasil();
    if (el.proses) pulihkanTombol(el.proses);
  }
  /** Mulai dari awal: pilihan, berkas, dan hasil olahan di layar dikosongkan. Data tersimpan tidak disentuh. */
  function resetOlah() {
    batalkanPratinjau();
    el.berkas.value = '';
    el.layanan.value = '';
    el.tanggal.value = '';
    el.bulan.value = bulanSekarang();
  }

  // ---------------------------------------------------------------- proses (pratinjau)
  function proses() {
    var berkas = el.berkas.files && el.berkas.files[0];
    var bulan = el.bulan.value, layanan = el.layanan.value;
    if (!bulan) { toast('Pilih bulan pembayaran dulu.', 'gagal'); return; }
    if (!layanan) { toast('Pilih layanan dulu. Satu berkas hanya untuk satu layanan.', 'gagal'); return; }
    if (!berkas) { toast('Pilih berkas Excel dari bank dulu.', 'gagal'); return; }
    var nomor = ++urutan;
    var gen = generasi;
    pratinjau = null;
    kosongkanHasil();
    setTombolMemuat(el.proses, 'Memproses...');
    var baca;
    Promise.all([berkas.arrayBuffer(), muatExcelJS()]).then(function (h) {
      return global.djpmRealisasiBaca.bacaBerkas(h[0], h[1]);
    }).then(function (b) {
      if (nomor !== urutan || gen !== generasi) return null;
      baca = b;
      var daftar = b.daftar.map(function (d) { return { rekening: d.rekening, nama: d.nama, jumlah: d.jumlah }; });
      return server('pratinjauRealisasiDjpm', [bulan, layanan, daftar, b.totalBerkas]).then(function (res) { return { res: res, daftar: daftar }; });
    }).then(function (h) {
      if (nomor !== urutan || gen !== generasi) return;
      pulihkanTombol(el.proses);
      if (!h) return;
      var res = h.res;
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal memproses berkas.', 'gagal'); return; }
      pratinjau = { bulan: res.bulan, layanan: res.layanan, namaBerkas: berkas.name, daftar: h.daftar, totalBerkas: baca.totalBerkas, sudahAda: res.sudahAda };
      var baris = res.baris;
      tampilkanHasil({
        judul: 'Pratinjau (belum disimpan)', bulan: res.bulan, layanan: res.layanan, baris: baris, totalBerkas: baca.totalBerkas, bisaSimpan: true, retur: res.ringkasan.retur,
        peringatan: susunPeringatan(res, baca, berkas.name, layanan)
      });
    }).catch(function (e) {
      if (nomor !== urutan || gen !== generasi) return;
      pulihkanTombol(el.proses);
      toastGalat(e);
    });
  }

  /** Nama berkas/lembar menyebut layanan lain daripada yang dipilih? Hanya diperingatkan bila yang disebut jelas layanan lain (tanpa tebakan lain). */
  function layananLainDiNama(dipilih, namaBerkas, namaLembar) {
    var teks = huruf(namaBerkas) + '|' + huruf(namaLembar);
    var milik = huruf(dipilih);
    if (milik && teks.indexOf(milik) >= 0) return '';
    for (var i = 0; i < layananData.length; i++) {
      var l = huruf(layananData[i]);
      if (l && l !== milik && teks.indexOf(l) >= 0) return layananData[i];
    }
    return '';
  }

  function susunPeringatan(res, baca, namaBerkas, layananDipilih) {
    var p = [];
    var r = res.ringkasan;
    // Kepala laporan bank hanya memuat tanggal CETAK (bukan bulan pembayaran): ditampilkan apa adanya sebagai bahan periksa bulan.
    if (baca.tanggalKepala) p.push('Tanggal cetak laporan di kepala berkas bank: ' + baca.tanggalKepala + '. Pastikan Bulan Pembayaran yang dipilih (' + res.bulan + ') sudah benar.');
    var lain = layananLainDiNama(layananDipilih, namaBerkas, baca.namaLembar);
    if (lain) p.push('Nama berkas menyebut layanan ' + lain + ', sedangkan yang dipilih ' + res.layanan + '. Pastikan layanannya benar sebelum menyimpan.');
    if (baca.totalBerkas === null) p.push('Total di akhir berkas TIDAK ditemukan, jadi jumlah terbaca tidak bisa diperiksa. Menyimpan meminta konfirmasi.');
    else if (baca.totalBerkas !== r.totalTerbaca) p.push('Jumlah terbaca ' + rp(r.totalTerbaca) + ' TIDAK SAMA dengan total di berkas ' + rp(baca.totalBerkas) + '. Berkas tidak bisa disimpan; periksa berkasnya.');
    if (r.layananBerbeda.orang) p.push(r.layananBerbeda.orang + ' penerima terdaftar di layanan lain (LAYANAN BERBEDA); tetap dihitung pada layanan ' + res.layanan + '.');
    if (r.tidakDitemukan.orang) p.push(r.tidakDitemukan.orang + ' baris (' + rp(r.tidakDitemukan.rupiah) + ') rekeningnya tidak ada di data ' + TAHUN + ' (TIDAK DITEMUKAN). Tidak dihitung sebagai penerima, hanya ikut total berkas.');
    if (r.retur && r.retur.baris) {
      p.push(r.retur.orang + ' orang retur (' + rp(r.retur.rupiah) + ') dikembalikan bank ke rekening kas Dinsos (' + r.retur.baris + ' baris). Bukan penerima: tidak dihitung sebagai realisasi, tetapi ikut total berkas.' +
        (r.retur.bulat ? '' : ' Jumlahnya BUKAN kelipatan nominal layanan: periksa barisnya.'));
      var periksaKas = res.baris.filter(function (b) { return b.hasil === 'RETUR' && /PERIKSA/.test(b.keterangan || ''); }).length;
      if (periksaKas) p.push(periksaKas + ' baris retur: nomor rekening kas itu juga tercatat sebagai rekening penerima. Periksa pengaturan Rekening Kas Dinsos.');
    }
    if (r.tidakDitemukan.orang && kasList && kasList.length === 0) p.push('Bila salah satu baris TIDAK DITEMUKAN adalah uang kembali ke kas Dinsos (retur), isi "Rekening Kas Dinsos" di bagian bawah halaman, lalu Proses lagi.');
    if (r.bedaTarif) p.push(r.bedaTarif + ' baris jumlahnya tidak sama dengan tarif layanan.');
    if (r.gandaDiBerkas) p.push(r.gandaDiBerkas + ' baris memakai nomor rekening yang muncul lebih dari sekali di berkas.');
    if (r.namaBerbeda) p.push(r.namaBerbeda + ' baris namanya di bank berbeda dengan nama rekening di data (informasi saja).');
    if (r.dariUsulan) p.push(r.dariUsulan + ' baris rekeningnya tidak ada lagi di data penerima sekarang (diarsip, dihapus, atau rekeningnya diganti), tetapi dikenali dari daftar Pembayaran DJPM bulan ' + res.bulan + '. Tetap dihitung sebagai penerima; periksa bila perlu.');
    if (baca.bedaGajiPenghasilan) p.push(baca.bedaGajiPenghasilan + ' baris: Total Gaji berbeda dengan Total Penghasilan; yang dipakai Total Gaji.');
    if (baca.berupaAngka) p.push(baca.berupaAngka + ' nomor rekening berformat angka di Excel; angka 0 di depan mungkin hilang.');
    if (res.sudahAda) p.push('Realisasi ' + res.layanan + ' bulan ' + res.bulan + ' sudah ada (' + res.sudahAda.jumlahBaris + ' baris, cair ' + tanggalIndo(res.sudahAda.tanggalCair) + '). Menyimpan akan menggantinya.');
    if (!res.daftarPembayaranAda) p.push('Daftar Pembayaran DJPM bulan ' + res.bulan + ' belum dibuat, jadi pembanding dengan usulan belum tersedia, dan rekening yang tidak ada di data penerima sekarang tidak bisa dicari di daftar itu.');
    return p;
  }

  // ---------------------------------------------------------------- hasil (pratinjau atau tersimpan)
  function hitung(baris) {
    var per = function (h) { var b = baris.filter(function (x) { return x.hasil === h; }); return { orang: b.length, rupiah: b.reduce(function (s, x) { return s + x.jumlah; }, 0) }; };
    var c = per('COCOK'), l = per('LAYANAN BERBEDA'), t = per('TIDAK DITEMUKAN'), rt = per('RETUR');
    return { cocok: c, berbeda: l, tidak: t, retur: rt, total: c.rupiah + l.rupiah + t.rupiah + rt.rupiah };
  }
  function perluPeriksaRetur(r) { return r.hasil === 'RETUR' && (r.bedaTarif || r.gandaDiBerkas || /PERIKSA/.test(r.keterangan || '')); }
  function perluDiperiksa(r) { return (r.hasil !== 'COCOK' && r.hasil !== 'RETUR') || r.bedaTarif || r.gandaDiBerkas || r.namaBerbeda || r.dariUsulan || perluPeriksaRetur(r); }

  function kotakRingkas(judul, isi, kelas) {
    var k = buat('div', 'rounded-lg border px-3 py-2 ' + kelas);
    k.appendChild(buat('div', 'text-[11px] font-semibold uppercase tracking-wide', judul));
    k.appendChild(buat('div', 'text-sm font-bold', isi));
    return k;
  }

  function tampilkanHasil(o) {
    tampilan = o;
    el.hasil.textContent = '';
    el.hasil.classList.remove('hidden');
    var h = hitung(o.baris);
    var sama = o.totalBerkas !== null && o.totalBerkas === h.total;

    el.hasil.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-2', o.judul + ' - ' + o.layanan + ' - ' + o.bulan + ' ' + TAHUN));
    var adaRetur = h.retur.orang > 0;
    var kotak = buat('div', 'grid grid-cols-2 gap-2 mb-3 ' + (adaRetur ? 'lg:grid-cols-5' : 'lg:grid-cols-4'));
    kotak.id = 'realisasi-ringkasan';
    kotak.appendChild(kotakRingkas('Cocok', h.cocok.orang + ' orang · ' + rp(h.cocok.rupiah), 'bg-emerald-50 border-emerald-200 text-emerald-800'));
    kotak.appendChild(kotakRingkas('Layanan berbeda', h.berbeda.orang + ' orang · ' + rp(h.berbeda.rupiah), 'bg-amber-50 border-amber-200 text-amber-800'));
    kotak.appendChild(kotakRingkas('Tidak ditemukan', h.tidak.orang + ' baris · ' + rp(h.tidak.rupiah), 'bg-rose-50 border-rose-200 text-rose-800'));
    if (adaRetur) {
      var kRetur = kotakRingkas('Retur (rek. Dinsos)', (o.retur ? o.retur.orang : 0) + ' orang · ' + rp(h.retur.rupiah), 'bg-sky-50 border-sky-200 text-sky-800');
      kRetur.id = 'realisasi-retur';
      kotak.appendChild(kRetur);
    }
    var teksTotal = 'Terbaca ' + rp(h.total) + (o.totalBerkas === null ? ' · total berkas tidak ada' : ' · berkas ' + rp(o.totalBerkas));
    var kTotal = kotakRingkas(sama ? 'Total sama' : (o.totalBerkas === null ? 'Total berkas tidak ada' : 'Total TIDAK sama'), teksTotal,
      sama ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : (o.totalBerkas === null ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-red-50 border-red-300 text-red-800'));
    kTotal.id = 'realisasi-total';
    kotak.appendChild(kTotal);
    el.hasil.appendChild(kotak);
    (o.peringatan || []).forEach(function (p) {
      el.hasil.appendChild(buat('p', 'realisasi-peringatan bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2 mb-2', p));
    });

    var aksi = buat('div', 'flex flex-wrap items-center gap-2 mb-3');
    el.simpan = null;
    if (o.bisaSimpan) {
      var bolehSimpan = o.totalBerkas === null || sama;
      el.simpan = tombol('Simpan sebagai Realisasi ' + o.layanan + ' ' + o.bulan, UTAMA, simpan);
      el.simpan.id = 'realisasi-simpan';
      if (!bolehSimpan) { el.simpan.disabled = true; el.simpan.classList.add('opacity-60', 'cursor-not-allowed'); el.simpan.title = 'Jumlah terbaca tidak sama dengan total di berkas.'; }
      aksi.appendChild(el.simpan);
    }
    aksi.appendChild(tombol('Tutup', GARIS, function () { pratinjau = null; urutan++; kosongkanHasil(); if (el.proses) pulihkanTombol(el.proses); }));
    var perlu = o.baris.filter(perluDiperiksa).length;
    var saring = null;
    if (perlu > 0) {
      var label = buat('label', 'flex items-center gap-2 text-xs text-slate-600');
      saring = buat('input', 'accent-emerald-600');
      saring.type = 'checkbox';
      saring.id = 'realisasi-saring';
      label.appendChild(saring);
      label.appendChild(document.createTextNode('Hanya yang perlu diperiksa (' + perlu + ')'));
      aksi.appendChild(label);
    }
    el.hasil.appendChild(aksi);

    var bungkus = buat('div', 'overflow-x-auto rounded-lg border border-slate-200 max-h-[70vh] overflow-y-auto');
    var tabel = buat('table', 'w-full text-left border-collapse bg-white');
    var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
    JUDUL_KOLOM.forEach(function (k) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap sticky top-0 bg-slate-800', k)); });
    var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
    var badan = buat('tbody', 'text-xs text-slate-700 divide-y divide-slate-100');
    badan.id = 'realisasi-isi';
    function isi() {
      badan.textContent = '';
      o.baris.forEach(function (r) {
        if (saring && saring.checked && !perluDiperiksa(r)) return;
        var tr = buat('tr', LATAR[r.hasil] || '');
        var nama = buat('td', 'px-3 py-2 align-top min-w-[180px]', r.namaBank);
        var tanda = [];
        if (r.gandaDiBerkas) tanda.push('rekening ganda di berkas');
        if (r.bedaTarif) tanda.push('jumlah ≠ tarif');
        if (r.namaBerbeda) tanda.push('nama beda dengan data');
        if (r.dariUsulan) tanda.push(TEKS_DARI_USULAN);
        else if (r.keterangan) tanda.push(r.keterangan);
        if (tanda.length) nama.appendChild(buat('div', 'text-[11px] font-semibold ' + (r.hasil === 'RETUR' && !perluPeriksaRetur(r) ? 'text-sky-700' : 'text-rose-700'), tanda.join(' · ')));
        var hasil = buat('td', 'px-3 py-2 align-top whitespace-nowrap font-semibold ' + (TEKS_HASIL[r.hasil] || ''), r.hasil);
        var jumlah = buat('td', 'px-3 py-2 align-top whitespace-nowrap text-right', Number(r.jumlah).toLocaleString('id-ID'));
        [buat('td', 'px-3 py-2 align-top', r.urutan), nama, buat('td', 'px-3 py-2 align-top whitespace-nowrap', r.nomorRekening), jumlah, hasil,
          buat('td', 'px-3 py-2 align-top min-w-[160px]', r.nama), buat('td', 'px-3 py-2 align-top whitespace-nowrap', r.nik),
          buat('td', 'px-3 py-2 align-top whitespace-nowrap', r.layananPenerima), buat('td', 'px-3 py-2 align-top whitespace-nowrap', r.kecamatan),
          buat('td', 'px-3 py-2 align-top whitespace-nowrap', r.kelurahan)].forEach(function (td) { tr.appendChild(td); });
        badan.appendChild(tr);
      });
    }
    if (saring) saring.addEventListener('change', isi);
    isi();
    tabel.appendChild(badan);
    bungkus.appendChild(tabel);
    el.hasil.appendChild(bungkus);
  }

  // ---------------------------------------------------------------- simpan
  function tanyaGanti(layanan, bulan, sudahAda) {
    return konfirmasiAksi({
      judul: 'Ganti Realisasi ' + layanan + ' ' + bulan + '?',
      pesan: 'Realisasi ' + layanan + ' bulan ' + bulan + ' sudah ada (' + sudahAda.jumlahBaris + ' baris, cair ' + tanggalIndo(sudahAda.tanggalCair) + ') dan akan diganti seluruhnya dengan berkas ini.',
      tipe: 'warning', teksKonfirmasi: 'Ya, ganti'
    });
  }

  function simpan() {
    var p = pratinjau;
    if (!p) return;
    var tanggal = el.tanggal.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || tanggal < TANGGAL_MIN || tanggal > TANGGAL_MAKS) {
      toast('Isi Tanggal Cair dulu (antara ' + tanggalIndo(TANGGAL_MIN) + ' dan ' + tanggalIndo(TANGGAL_MAKS) + ').', 'gagal');
      el.tanggal.focus();
      return;
    }
    var nomor = urutan;
    var gen = generasi;
    var btn = el.simpan;
    var tanya = Promise.resolve(true);
    if (p.totalBerkas === null) {
      tanya = konfirmasiAksi({ judul: 'Total berkas tidak ditemukan', pesan: 'Berkas ini tidak punya baris total, jadi jumlah terbaca tidak bisa dicocokkan. Tetap simpan?', tipe: 'warning', teksKonfirmasi: 'Tetap simpan' });
    }
    var ganti = false;
    tanya = tanya.then(function (ya) {
      if (!ya) return false;
      if (!p.sudahAda) return true;
      ganti = true;
      return tanyaGanti(p.layanan, p.bulan, p.sudahAda);
    });
    var kirim = function (g) {
      setTombolMemuat(btn, 'Menyimpan...');
      return server('simpanRealisasiDjpm', [p.bulan, p.layanan, tanggal, p.namaBerkas, p.daftar, p.totalBerkas, g]);
    };
    tanya.then(function (ya) {
      if (!ya || nomor !== urutan || gen !== generasi) return null;
      return kirim(ganti).then(function (res) {
        if (!res || !res.perluKonfirmasi) return res;
        // Bulan+layanan itu baru saja terisi sejak pratinjau: tanyakan dulu.
        pulihkanTombol(btn);
        if (nomor !== urutan) return { sukses: false, pesan: 'Belum disimpan: bulan, layanan, atau berkas sudah diganti.' };
        return tanyaGanti(p.layanan, p.bulan, res.sudahAda).then(function (lagi) { return lagi ? kirim(true) : null; });
      });
    }).then(function (res) {
      pulihkanTombol(btn);
      if (!res || gen !== generasi) return;
      if (!res.sukses) { toast(res.pesan || 'Gagal menyimpan realisasi.', 'gagal'); return; }
      toast(res.pesan, 'sukses');
      if (nomor === urutan) { el.berkas.value = ''; el.layanan.value = ''; el.tanggal.value = ''; pratinjau = null; urutan++; kosongkanHasil(); }
      el.bulanLihat.value = p.bulan;
      muatDaftar();
      muatRekap();
    }).catch(function (e) { pulihkanTombol(btn); if (gen !== generasi) return; toastGalat(e); muatDaftar(); });
  }

  // ---------------------------------------------------------------- tersimpan
  function tabelDasar(judul) {
    var bungkus = buat('div', 'overflow-x-auto rounded-lg border border-slate-200');
    var tabel = buat('table', 'w-full text-left border-collapse bg-white');
    var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
    judul.forEach(function (k) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap', k)); });
    var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
    var badan = buat('tbody', 'text-sm text-slate-700 divide-y divide-slate-100');
    tabel.appendChild(badan);
    bungkus.appendChild(tabel);
    return { bungkus: bungkus, badan: badan };
  }

  function muatDaftar() {
    if (!el.daftar) return;   // layar sudah dikosongkan
    var nomor = ++urutanDaftar;
    var gen = generasi;
    var bulan = el.bulanLihat.value;
    el.daftar.textContent = '';
    el.daftar.appendChild(buat('p', 'text-xs text-slate-500', 'Memuat...'));
    // Nomor ikut dikirim: api-bridge menggabungkan permintaan berargumen sama; server mengabaikan argumen ini.
    server('daftarRealisasiDjpm', [bulan, nomor]).then(function (res) {
      if (nomor !== urutanDaftar || gen !== generasi) return;
      el.daftar.textContent = '';
      if (!res || !res.sukses) { el.daftar.appendChild(buat('p', 'text-xs text-rose-700', (res && res.pesan) || 'Gagal memuat daftar.')); return; }
      layananData = res.layananData || [];
      isiLayanan();
      var ada = {};
      res.daftar.forEach(function (d) { ada[d.layanan] = d; });
      var semua = layananData.slice();
      res.daftar.forEach(function (d) { if (semua.indexOf(d.layanan) < 0) semua.push(d.layanan); });
      var t = tabelDasar(['Layanan', 'Orang', 'Rupiah', 'Retur (rek. Dinsos)', 'Tidak ditemukan', 'Total berkas', 'Tanggal cair', 'Diunggah', 'Aksi']);
      semua.forEach(function (l) {
        var d = ada[l];
        var tr = buat('tr', d ? '' : 'text-slate-400');
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap font-medium', l));
        if (!d) {
          var kosong = buat('td', 'px-3 py-2 text-xs italic', 'belum diimport');
          kosong.colSpan = 8;
          tr.appendChild(kosong);
          t.badan.appendChild(tr);
          return;
        }
        var kapan = d.dibuatAt ? new Date(d.dibuatAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '';
        var tdkTeks = d.tidakDitemukan.orang ? d.tidakDitemukan.orang + ' / ' + rp(d.tidakDitemukan.rupiah) : '-';
        var returTeks = d.retur && d.retur.baris ? d.retur.orang + ' orang / ' + rp(d.retur.rupiah) : '-';
        [d.penerima.orang, rp(d.penerima.rupiah), returTeks, tdkTeks, d.totalBerkas === null ? 'tidak ada' : rp(d.totalBerkas), tanggalIndo(d.tanggalCair), kapan + (d.dibuatOleh ? ' · ' + d.dibuatOleh : '')].forEach(function (v) {
          tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', v));
        });
        var sel = buat('td', 'px-3 py-2 whitespace-nowrap');
        var lihat = tombol('Lihat', GARIS, function () { lihatTersimpan(res.bulan, l, lihat); });
        lihat.dataset.layanan = l;
        var hapus = tombol('Hapus', BAHAYA + ' ml-1', function () { hapusTersimpan(res.bulan, d, hapus); });
        hapus.dataset.layanan = l;
        var unduh = tombol('Unduh Excel', GARIS + ' ml-1', function () { unduhBuktiSalur(res.bulan, l, unduh); });
        unduh.dataset.layanan = l;
        sel.appendChild(lihat); sel.appendChild(unduh); sel.appendChild(hapus);
        tr.appendChild(sel);
        t.badan.appendChild(tr);
      });
      el.daftar.appendChild(t.bungkus);
    }).catch(function (e) {
      if (nomor !== urutanDaftar || gen !== generasi) return;
      el.daftar.textContent = '';
      el.daftar.appendChild(tombol('Gagal memuat. Coba lagi', GARIS, muatDaftar));
      toastGalat(e);
    });
  }

  function lihatTersimpan(bulan, layanan, btn) {
    var nomor = ++urutan;
    var gen = generasi;
    if (el.proses) pulihkanTombol(el.proses);   // proses yang masih berjalan jadi basi dan tidak memulihkan tombolnya sendiri
    setTombolMemuat(btn, 'Memuat...');
    server('ambilRealisasiDjpm', [bulan, layanan, nomor]).then(function (res) {
      pulihkanTombol(btn);
      if (gen !== generasi || nomor !== urutan) return;
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal memuat realisasi.', 'gagal'); return; }
      pratinjau = null;
      var k = res.kepala;
      tampilkanHasil({
        judul: 'Tersimpan', bulan: res.bulan, layanan: res.layanan, baris: res.baris, totalBerkas: k.totalBerkas, bisaSimpan: false, retur: res.retur,
        peringatan: ['Berkas: ' + (k.namaBerkas || '-') + ' · cair ' + tanggalIndo(k.tanggalCair) + ' · diunggah ' + k.dibuatOleh + '.']
      });
      el.hasil.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }).catch(function (e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); });
  }

  function hapusTersimpan(bulan, d, btn) {
    var gen = generasi;
    konfirmasiAksi({
      judul: 'Hapus Realisasi ' + d.layanan + ' ' + bulan + '?',
      pesan: d.jumlahBaris + ' baris realisasi ' + d.layanan + ' bulan ' + bulan + ' akan dihapus. Tindakan ini tidak bisa dibatalkan; berkas Excel aslinya tidak terpengaruh dan bisa diimport lagi.',
      tipe: 'danger', teksKonfirmasi: 'Ya, hapus'
    }).then(function (ya) {
      if (!ya || gen !== generasi) return null;   // sudah Keluar/ganti akun selama dialog terbuka
      setTombolMemuat(btn, 'Menghapus...');
      return server('hapusRealisasiDjpm', [bulan, d.layanan]).then(function (res) {
        pulihkanTombol(btn);
        if (gen !== generasi) return;
        toast((res && res.pesan) || 'Gagal menghapus.', res && res.sukses ? 'sukses' : 'gagal');
        if (tampilan && !tampilan.bisaSimpan && tampilan.bulan === bulan && tampilan.layanan === d.layanan) { urutan++; kosongkanHasil(); }
        muatDaftar();
        muatRekap();
      });
    }).catch(function (e) { pulihkanTombol(btn); if (gen !== generasi) return; toastGalat(e); muatDaftar(); });
  }

  // ---------------------------------------------------------------- unduh Excel
  function unduhGalat(btn, gen, e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); }

  /** "Bukti Salur <LAYANAN> <BULAN> 2027.xlsx": isi tersimpan + pembanding usulan layanan itu. */
  function unduhBuktiSalur(bulan, layanan, btn) {
    var gen = generasi;
    var nomor = ++urutanUnduh;
    setTombolMemuat(btn, 'Menyusun...');
    Promise.all([server('ambilRealisasiDjpm', [bulan, layanan, 'x' + nomor]), server('rekapRealisasiDjpm', [bulan, layanan, 'x' + nomor]), muatModulExcel()]).then(function (h) {
      var ambil = h[0], rekap = h[1], X = h[2];
      if (gen !== generasi) return null;
      if (!ambil || !ambil.sukses) throw new Error((ambil && ambil.pesan) || 'Gagal memuat realisasi.');
      if (!rekap || !rekap.sukses) throw new Error((rekap && rekap.pesan) || 'Gagal memuat pembanding usulan.');
      var x = rekap.layanan.filter(function (l) { return l.layanan === layanan; })[0] || null;
      return X.susunBuktiSalur({ bulan: ambil.bulan, layanan: ambil.layanan, kepala: ambil.kepala, baris: ambil.baris, retur: ambil.retur, rekap: x, daftarPembayaranAda: !!rekap.daftarPembayaranAda, daftarPembayaranPer: waktuIndo(rekap.daftarPembayaranPer) }).then(function (isi) {
        if (gen !== generasi) return null;
        X.simpanBerkas(isi, X.namaBerkasBuktiSalur(ambil.layanan, ambil.bulan));
        pulihkanTombol(btn);
        toast('Bukti Salur ' + ambil.layanan + ' ' + ambil.bulan + ' diunduh.', 'sukses');
      });
    }).catch(function (e) { unduhGalat(btn, gen, e); });
  }

  /** "Rekap Realisasi DJPM <BULAN> 2027.xlsx": rekap semua layanan + daftar selisih (rincian diambil per layanan yang punya selisih). */
  function unduhRekapBulan(bulan, btn) {
    var gen = generasi;
    var nomor = ++urutanUnduh;
    setTombolMemuat(btn, 'Menyusun...');
    var X = null;
    Promise.all([server('rekapRealisasiDjpm', [bulan, '', 'r' + nomor]), muatModulExcel()]).then(function (h) {
      X = h[1];
      var rekap = h[0];
      if (gen !== generasi) return null;
      if (!rekap || !rekap.sukses) throw new Error((rekap && rekap.pesan) || 'Gagal memuat rekap.');
      var perlu = rekap.layanan.filter(function (l) { return l.diusulkanTidakTerealisasi || l.terealisasiTidakDiusulkan; });
      // Satu permintaan per layanan yang punya selisih, berurutan (ringan bagi server).
      var rantai = Promise.resolve();
      perlu.forEach(function (p) {
        rantai = rantai.then(function () {
          if (gen !== generasi) return null;
          return server('rekapRealisasiDjpm', [bulan, p.layanan, 'r' + nomor]).then(function (r) {
            if (!r || !r.sukses) throw new Error((r && r.pesan) || 'Gagal memuat rincian ' + p.layanan + '.');
            var rinci = r.layanan.filter(function (l) { return l.layanan === p.layanan; })[0];
            if (rinci) { p.daftarDiusulkanTidakTerealisasi = rinci.daftarDiusulkanTidakTerealisasi || []; p.daftarTerealisasiTidakDiusulkan = rinci.daftarTerealisasiTidakDiusulkan || []; }
          });
        });
      });
      return rantai.then(function () {
        if (gen !== generasi) return null;
        return X.susunRekap({ bulan: rekap.bulan, daftarPembayaranAda: !!rekap.daftarPembayaranAda, daftarPembayaranPer: waktuIndo(rekap.daftarPembayaranPer), layanan: rekap.layanan });
      }).then(function (isi) {
        if (!isi || gen !== generasi) return;
        X.simpanBerkas(isi, X.namaBerkasRekap(rekap.bulan));
        pulihkanTombol(btn);
        toast('Rekap Realisasi DJPM ' + rekap.bulan + ' diunduh.', 'sukses');
      });
    }).catch(function (e) { unduhGalat(btn, gen, e); });
  }

  // ---------------------------------------------------------------- rekap
  function muatRekap() {
    if (!el.rekap) return;
    var nomor = ++urutanRekap;
    var gen = generasi;
    var bulan = el.bulanLihat.value;
    urutanRincian++;
    el.rekap.textContent = '';
    el.rincian.textContent = '';
    el.rekap.appendChild(buat('p', 'text-xs text-slate-500', 'Memuat...'));
    server('rekapRealisasiDjpm', [bulan, '', nomor]).then(function (res) {
      if (nomor !== urutanRekap || gen !== generasi) return;
      el.rekap.textContent = '';
      if (!res || !res.sukses) { el.rekap.appendChild(buat('p', 'text-xs text-rose-700', (res && res.pesan) || 'Gagal memuat rekap.')); return; }
      if (!res.daftarPembayaranAda) el.rekap.appendChild(buat('p', 'bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2 mb-2', 'Daftar Pembayaran DJPM bulan ' + res.bulan + ' belum dibuat, jadi kolom usulan kosong.'));
      if (res.daftarPembayaranAda && res.daftarPembayaranPer) el.rekap.appendChild(buat('p', 'text-xs text-slate-500 mb-2', 'Usulan = daftar Pembayaran DJPM per ' + waktuIndo(res.daftarPembayaranPer) + ' (bila daftar itu dibuat ulang, rekap ikut daftar terbaru).'));
      if (res.layanan.length === 0) { el.rekap.appendChild(buat('p', 'text-xs text-slate-500', 'Belum ada usulan maupun realisasi untuk bulan ini.')); return; }
      var bar = buat('div', 'flex justify-end mb-2');
      var unduhRekap = tombol('Unduh Excel Rekap', GARIS, function () { unduhRekapBulan(res.bulan, unduhRekap); });
      unduhRekap.id = 'realisasi-unduh-rekap';
      bar.appendChild(unduhRekap);
      el.rekap.appendChild(bar);
      el.rekap.appendChild(buat('p', 'text-xs text-slate-500 mb-2', 'Pemeriksaan: Usulan − Realisasi − Retur = 0 berarti seluruh selisih terjelaskan oleh retur ke rekening kas Dinsos. Selain itu perlu diperiksa lewat Rincian.'));
      var t = tabelDasar(['Layanan', 'Usulan', 'Realisasi', 'Selisih', 'Retur (rek. Dinsos)', 'Tidak ditemukan', 'Pemeriksaan', 'Diusulkan, belum terealisasi', 'Terealisasi, tidak diusulkan', 'Aksi']);
      res.layanan.forEach(function (x) {
        var tr = buat('tr', x.sudahImport ? '' : 'text-slate-500');
        var selisihKelas = x.selisih.orang === 0 && x.selisih.rupiah === 0 ? '' : 'text-rose-700 font-semibold';
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap font-medium', x.layanan + (x.sudahImport ? '' : ' (belum diimport)')));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', x.usulan.orang + ' / ' + rp(x.usulan.rupiah)));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', x.realisasi.orang + ' / ' + rp(x.realisasi.rupiah)));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap ' + selisihKelas, (x.selisih.orang > 0 ? '+' : '') + x.selisih.orang + ' / ' + (x.selisih.rupiah > 0 ? '+' : '') + rp(x.selisih.rupiah)));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-sky-700', x.retur && x.retur.baris ? x.retur.orang + ' / ' + rp(x.retur.rupiah) : '-'));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', x.tidakDitemukan.orang ? x.tidakDitemukan.orang + ' / ' + rp(x.tidakDitemukan.rupiah) : '-'));
        var cek = cekRekap(x, res.daftarPembayaranAda);
        var tdCek = buat('td', 'px-3 py-2 text-xs font-semibold ' + cek.kelas, cek.teks);
        tdCek.className += ' realisasi-cek';
        tr.appendChild(tdCek);
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-right', x.diusulkanTidakTerealisasi));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-right', x.terealisasiTidakDiusulkan));
        var sel = buat('td', 'px-3 py-2 whitespace-nowrap');
        if (x.diusulkanTidakTerealisasi || x.terealisasiTidakDiusulkan) {
          var rinci = tombol('Rincian', GARIS, function () { muatRincian(res.bulan, x.layanan, rinci); });
          rinci.dataset.layanan = x.layanan;
          sel.appendChild(rinci);
        }
        tr.appendChild(sel);
        t.badan.appendChild(tr);
      });
      el.rekap.appendChild(t.bungkus);
    }).catch(function (e) {
      if (nomor !== urutanRekap || gen !== generasi) return;
      el.rekap.textContent = '';
      el.rekap.appendChild(tombol('Gagal memuat. Coba lagi', GARIS, muatRekap));
      toastGalat(e);
    });
  }

  /**
   * Pemeriksaan satu baris rekap. Jumlah: usulan - realisasi - retur harus 0. Orang: jumlah bisa kebetulan sama padahal orangnya berbeda
   * (1 orang diusulkan tidak cair + 1 orang cair tanpa usulan), jadi ✓ hanya bila "terealisasi tidak diusulkan" = 0 dan
   * "diusulkan belum terealisasi" = jumlah orang retur. Tanpa daftar Pembayaran atau tanpa berkas bank, tidak ada yang diperiksa.
   */
  function cekRekap(x, daftarAda) {
    if (!x.sudahImport || !daftarAda || !x.sisaTanpaPenjelasan) return { teks: '-', kelas: 'text-slate-400', excel: '-' };
    var s = x.sisaTanpaPenjelasan;
    var rt = x.retur || { baris: 0, orang: 0, rupiah: 0, bulat: true };
    if (s.orang !== 0 || s.rupiah !== 0) {
      return { teks: '⚠ ' + (s.orang > 0 ? '+' : '') + s.orang + ' orang / ' + (s.rupiah > 0 ? '+' : '') + rp(s.rupiah) + ' belum terjelaskan' + (rt.bulat ? '' : '; jumlah retur bukan kelipatan nominal'), kelas: 'text-rose-700',
        excel: 'PERIKSA: ' + (s.orang > 0 ? '+' : '') + s.orang + ' orang / ' + (s.rupiah > 0 ? '+' : '') + rp(s.rupiah) + ' belum terjelaskan' + (rt.bulat ? '' : '; jumlah retur bukan kelipatan nominal') };
    }
    var orangPas = x.terealisasiTidakDiusulkan === 0 && x.diusulkanTidakTerealisasi === rt.orang;
    if (!orangPas) return { teks: '◐ jumlah sesuai, tetapi orangnya berbeda: lihat Rincian', kelas: 'text-amber-700', excel: 'PERIKSA: jumlah sesuai, tetapi orangnya berbeda (lihat Daftar Selisih)' };
    if (!rt.bulat) return { teks: '◐ jumlah sesuai, tetapi jumlah retur bukan kelipatan nominal', kelas: 'text-amber-700', excel: 'PERIKSA: jumlah sesuai, tetapi jumlah retur bukan kelipatan nominal' };
    return rt.baris ? { teks: '✓ selisih = retur (' + rt.orang + ' orang)', kelas: 'text-emerald-700', excel: 'SESUAI: selisih = retur (' + rt.orang + ' orang)' } : { teks: '✓ sesuai', kelas: 'text-emerald-700', excel: 'SESUAI' };
  }

  /** Status retur seorang penerima yang diusulkan tetapi tidak ada di berkas bank layanan ini (D4). */
  function teksStatusRetur(o) {
    var s = o.retur;
    if (!s) return { teks: '', kelas: '' };
    if (s.laporan === 'SUDAH DIBAYARKAN') return { teks: 'Retur: sudah dibayar ulang', kelas: 'text-emerald-700' };
    if (s.laporan) return { teks: 'Retur: laporan ' + s.laporan, kelas: 'text-sky-700' };
    if (s.dataRetur) return { teks: 'Retur: tercatat di Data Retur, belum dilaporkan', kelas: 'text-sky-700' };
    if (o.dibayarDi && o.dibayarDi.length) return { teks: 'Bukan retur: dibayar di berkas layanan lain', kelas: 'text-amber-700' };
    return { teks: 'Tidak ada di Data Retur: periksa', kelas: 'text-rose-700' };
  }

  function muatRincian(bulan, layanan, btn) {
    var nomor = ++urutanRincian;
    var gen = generasi;
    setTombolMemuat(btn, 'Memuat...');
    server('rekapRealisasiDjpm', [bulan, layanan, nomor]).then(function (res) {
      pulihkanTombol(btn);
      if (gen !== generasi || nomor !== urutanRincian) return;
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal memuat rincian.', 'gagal'); return; }
      var x = res.layanan.filter(function (l) { return l.layanan === layanan; })[0];
      el.rincian.textContent = '';
      if (!x) return;
      el.rincian.appendChild(buat('h4', 'text-sm font-bold text-slate-700 mb-2', 'Rincian ' + layanan + ' - ' + bulan));
      if (x.retur && x.retur.baris) el.rincian.appendChild(buat('p', 'text-xs text-sky-800 mb-1', 'Retur menurut berkas bank: ' + x.retur.orang + ' orang (' + rp(x.retur.rupiah) + ') kembali ke rekening kas Dinsos.'));
      daftarOrang('Diusulkan tetapi belum terealisasi', x.daftarDiusulkanTidakTerealisasi || [], true);
      daftarOrang('Terealisasi tetapi tidak diusulkan', x.daftarTerealisasiTidakDiusulkan || [], false);
      el.rincian.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); });
  }

  function daftarOrang(judul, orang, denganCatatan) {
    el.rincian.appendChild(buat('p', 'text-xs font-semibold text-slate-600 mt-3 mb-1', judul + ' (' + orang.length + ')'));
    if (orang.length === 0) { el.rincian.appendChild(buat('p', 'text-xs text-slate-500', 'Tidak ada.')); return; }
    var t = tabelDasar(['NIK', 'Nama', 'Kecamatan', 'Kelurahan', 'Jumlah'].concat(denganCatatan ? ['Status Retur', 'Catatan'] : []));
    orang.forEach(function (o) {
      var tr = buat('tr');
      [o.nik, o.nama, o.kecamatan, o.kelurahan, rp(o.jumlah)].forEach(function (v) { tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-xs', v)); });
      if (denganCatatan) {
        var sr = teksStatusRetur(o);
        tr.appendChild(buat('td', 'px-3 py-2 text-xs font-semibold whitespace-nowrap ' + sr.kelas, sr.teks));
        tr.appendChild(buat('td', 'px-3 py-2 text-xs', o.dibayarDi && o.dibayarDi.length ? 'dibayar di berkas ' + o.dibayarDi.join(', ') : ''));
      }
      t.badan.appendChild(tr);
    });
    el.rincian.appendChild(t.bungkus);
  }

  /** Kosongkan layar dan data (keluar/ganti akun; tombol Keluar tidak memuat ulang halaman): isi berkas bank tidak boleh tersisa. */
  function kosongkan() {
    generasi++; urutan++; urutanDaftar++; urutanRekap++; urutanRincian++; urutanUnduh++; urutanKas++;
    pratinjau = null; tampilan = null; layananData = []; kasList = null; kasSibuk = false;
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  global.djpmRealisasiDjpm = {
    kosongkan: kosongkan,
    // Dipakai penyusun Excel supaya aturan pemeriksaan retur SAMA dengan layar.
    cekRekap: cekRekap,
    teksStatusRetur: teksStatusRetur,
    /** Dipanggil tiap sub-tab dibuka: bangun sekali, segarkan daftar tersimpan dan rekap. */
    buka: function (wadah) {
      if (!el.daftar) bangun(wadah);
      muatDaftar();
      muatRekap();
      muatKas();
    }
  };
})(window);
