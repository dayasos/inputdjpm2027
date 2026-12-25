// Menu Pembayaran > Realisasi > Realisasi BPJS TK (khusus Admin Utama): impor invoice BPJS TK (.xls/.xlsx, 1 bulan = 1 invoice, boleh beberapa berkas),
// pratinjau, simpan, daftar 12 bulan, Lihat, dan rekap pembanding usulan. Rencana: plans/plan-realisasi-bpjs.md (bagian 4.2-4.6).
// Dimuat saat sub-tab dibuka (app-realisasi.js) bersama SheetJS (vendor/xlsx.full.min.js) dan realisasi-bpjs-baca-berkas.js.
// Invoice dibaca DI BROWSER; server menerima baris [nik, nama, kode, paket, bulanProgram, jht, jkk, jkm, total, catatan], MENCOCOKKAN ULANG sendiri,
// dan menyimpan salinannya (domains/realisasiBpjs.ts). Yang disimpan = berkas yang dipratinjau. Isi berkas SELALU ditampilkan lewat textContent.
// Warna layar ini = cyan (sub-tab Realisasi BPJS TK).
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  var IURAN_STANDAR = 16800;
  var BARIS_PER_LAMAN = 500;   // halaman tampilan "Lihat" di layar (server mengirim 5.000/halaman)
  var JUDUL_KOLOM = ['NO', 'NIK', 'NAMA DI INVOICE', 'NAMA DI DATA', 'LAYANAN', 'KECAMATAN', 'KELURAHAN', 'UMUR', 'TOTAL IURAN', 'HASIL', 'DIBAYAR', 'KETERANGAN'];
  var LATAR = { 'TIDAK ADA DI 2027': 'bg-rose-50', 'TIDAK DIUSULKAN': 'bg-amber-50' };
  var TEKS_HASIL = { 'DIUSULKAN': 'text-emerald-700', 'TIDAK DIUSULKAN': 'text-amber-700', 'TIDAK ADA DI 2027': 'text-rose-700' };

  var el = {};            // elemen layar
  var pratinjau = null;   // { bulan, namaBerkas, nomorWadah, daftar, sudahAda } -- hasil olahan yang BELUM disimpan
  var urutan = 0;         // nomor permintaan olah (pratinjau/simpan): jawaban yang basi (bulan/berkas sudah diganti) diabaikan
  var urutanLihat = 0;    // nomor permintaan Lihat: terpisah dari olah, jadi membuka Lihat TIDAK membuang pratinjau yang sedang tampil
  var urutanDaftar = 0;
  var urutanRekap = 0;
  var urutanRincian = 0;
  var urutanUnduh = 0;
  var generasi = 0;       // naik saat layar dikosongkan (keluar/ganti akun): pekerjaan lama tidak boleh menggambar/memberi pesan lagi
  var lihat = null;       // { bulan, kepala, baris, hasilSaring, cari, halaman } -- isi "Lihat" yang sedang tampil

  // Versi skrip ini (?v=...) dipakai juga untuk memuat penyusun Excel.
  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }
  var modulExcel = null;  // Promise pemuatan app-realisasi-bpjs-excel.js (dimuat sekali, saat unduh pertama)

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
  var UTAMA = 'bg-cyan-600 hover:bg-cyan-700 text-white';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100';
  var BAHAYA = 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200';
  // Bingkai kolom isian = warna sub-tab Realisasi BPJS TK (cyan).
  var BINGKAI = 'border-2 border-cyan-400 rounded-lg bg-white hover:border-cyan-500 focus:ring-2 focus:ring-cyan-200 focus:border-cyan-600 outline-none';

  function server(aksi, args) {
    return new Promise(function (resolve, reject) {
      var run = global.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      run[aksi].apply(run, [dataPengguna.token].concat(args || []));
    });
  }
  function toast(pesan, jenis) { tampilkanToast(pesan, jenis); }
  function toastGalat(e) { toast(typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e), 'gagal'); }
  function rp(n) { var x = Number(n || 0); return (x < 0 ? '-' : '') + 'Rp ' + Math.abs(x).toLocaleString('id-ID'); }
  function orangRp(o) { return (o ? o.orang : 0) + ' orang · ' + rp(o ? o.rupiah : 0); }
  function bulanSekarang() {
    var n = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta', month: 'numeric' }));
    return BULAN[(n >= 1 && n <= 12 ? n : 1) - 1];
  }
  function waktuIndo(w) { return w ? new Date(w).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : ''; }
  function tanggalIndo(t) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : (t || ''); }
  function muatModulExcel() {
    if (global.djpmRealisasiBpjsExcel) return Promise.resolve(global.djpmRealisasiBpjsExcel);
    if (!modulExcel) {
      modulExcel = new Promise(function (resolve, reject) {
        var sk = document.createElement('script');
        var gagal = function () { sk.remove(); modulExcel = null; reject(new Error('Penyusun Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); };
        sk.src = '/js/app-realisasi-bpjs-excel.js' + (VERSI ? '?v=' + VERSI : '');
        sk.onload = function () { if (global.djpmRealisasiBpjsExcel) resolve(global.djpmRealisasiBpjsExcel); else gagal(); };
        sk.onerror = gagal;
        document.head.appendChild(sk);
      });
    }
    return modulExcel;
  }

  function opsiBulan(select, nilai) {
    BULAN.forEach(function (b) { var o = buat('option', '', b); o.value = b; select.appendChild(o); });
    select.value = nilai;
  }

  // ---------------------------------------------------------------- layar
  function bangun(wadah) {
    el.wadah = wadah;
    var kartu = buat('div', 'bg-slate-50 border border-slate-200 rounded-xl p-4 mb-6');
    kartu.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-3', 'Import Invoice BPJS TK'));
    var grid = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end');

    var kBulan = buat('label', 'block text-xs font-medium text-slate-600', 'Bulan Invoice ' + TAHUN);
    el.bulan = buat('select', 'mt-1 w-full px-3 py-2 text-sm ' + BINGKAI);
    el.bulan.id = 'bpjs-bulan';
    opsiBulan(el.bulan, bulanSekarang());
    kBulan.appendChild(el.bulan);

    var kBerkas = buat('label', 'block text-xs font-medium text-slate-600', 'Berkas invoice dari BPJS TK (.xls / .xlsx, boleh lebih dari satu)');
    el.berkas = buat('input', 'mt-1 w-full px-3 py-2 text-xs ' + BINGKAI);
    el.berkas.id = 'bpjs-berkas';
    el.berkas.type = 'file';
    el.berkas.accept = '.xls,.xlsx';
    el.berkas.multiple = true;
    kBerkas.appendChild(el.berkas);
    grid.appendChild(kBulan); grid.appendChild(kBerkas);
    kartu.appendChild(grid);

    el.proses = tombol('Proses', UTAMA, proses);
    el.proses.id = 'bpjs-proses';
    el.reset = tombol('Reset', GARIS, resetOlah);
    el.reset.id = 'bpjs-reset';
    el.reset.title = 'Kosongkan pilihan, berkas, dan pratinjau. Realisasi yang sudah tersimpan tidak berubah.';
    var aksi = buat('div', 'flex gap-2 mt-3');
    aksi.appendChild(el.proses); aksi.appendChild(el.reset);
    kartu.appendChild(aksi);
    kartu.appendChild(buat('p', 'text-xs text-slate-500 mt-2', 'Satu bulan = satu invoice (boleh beberapa berkas bila BPJS TK memecahnya). Proses hanya menampilkan pratinjau, BELUM menyimpan. Peserta dicocokkan lewat NIK dengan daftar Pembayaran BPJS bulan itu dan data penerima ' + TAHUN + '; yang tidak ada di data ' + TAHUN + ' atau berstatus bukan AKTIF tidak dibayarkan. Jumlah rupiah diambil dari Total Iuran di invoice.'));
    el.bulan.addEventListener('change', batalkanPratinjau);
    el.berkas.addEventListener('change', batalkanPratinjau);

    el.hasil = buat('div', 'hidden mb-6');
    el.hasil.id = 'bpjs-hasil';

    var tersimpan = buat('div', 'mb-6');
    tersimpan.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-3', 'Realisasi Tersimpan & Rekap'));
    var baris = buat('div', 'flex flex-wrap items-end gap-3 mb-3');
    var kLihat = buat('label', 'block text-xs font-medium text-slate-600', 'Bulan rekap');
    el.bulanLihat = buat('select', 'mt-1 block px-3 py-2 text-sm ' + BINGKAI);
    el.bulanLihat.id = 'bpjs-bulan-lihat';
    opsiBulan(el.bulanLihat, bulanSekarang());
    kLihat.appendChild(el.bulanLihat);
    el.bulanLihat.addEventListener('change', muatRekap);
    var muat = tombol('Muat ulang', GARIS, function () { muatDaftar(); muatRekap(); });
    muat.id = 'bpjs-muat-ulang';
    baris.appendChild(kLihat); baris.appendChild(muat);
    tersimpan.appendChild(baris);
    el.daftar = buat('div', '');
    el.daftar.id = 'bpjs-daftar';
    tersimpan.appendChild(el.daftar);

    var rekap = buat('div', 'mt-6');
    rekap.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-1', 'Rekap Bulan: Usulan vs Dibayar'));
    rekap.appendChild(buat('p', 'text-xs text-slate-500 mb-3', 'Usulan = daftar Pembayaran BPJS bulan itu (rupiah = potongan JKM + JKK). Dibayar = peserta invoice yang dibayarkan (rupiah = Total Iuran invoice). Dicocokkan lewat NIK.'));
    el.rekap = buat('div', '');
    el.rekap.id = 'bpjs-rekap';
    rekap.appendChild(el.rekap);
    el.rincian = buat('div', 'mt-4');
    el.rincian.id = 'bpjs-rincian';
    rekap.appendChild(el.rincian);
    tersimpan.appendChild(rekap);

    el.lihat = buat('div', 'mt-6');
    el.lihat.id = 'bpjs-lihat';

    wadah.appendChild(kartu);
    wadah.appendChild(el.hasil);
    wadah.appendChild(tersimpan);
    wadah.appendChild(el.lihat);
  }

  function kosongkanHasil() {
    if (!el.hasil) return;
    el.hasil.textContent = '';
    el.hasil.classList.add('hidden');
  }
  function kosongkanLihat() {
    urutanLihat++;   // Lihat yang masih memuat jadi basi
    lihat = null;
    if (el.lihat) el.lihat.textContent = '';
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
    el.bulan.value = bulanSekarang();
  }

  // ---------------------------------------------------------------- baca berkas (di browser)
  function bacaSemua(files) {
    var B = global.djpmRealisasiBpjsBaca;
    var X = global.XLSX;
    if (!B || !X) return Promise.reject(new Error('Pembaca invoice belum termuat. Tutup lalu buka lagi halaman ini.'));
    var hasil = [];
    var rantai = Promise.resolve();
    files.forEach(function (f) {
      // Berurutan: satu berkas besar dibaca sekali, memori tidak berlipat.
      rantai = rantai.then(function () { return f.arrayBuffer(); }).then(function (isi) {
        hasil.push(B.bacaBerkas(isi, X, f.name));
      });
    });
    return rantai.then(function () { return B.gabungkan(hasil); });
  }

  // ---------------------------------------------------------------- proses (pratinjau)
  function proses() {
    var files = el.berkas.files ? Array.prototype.slice.call(el.berkas.files) : [];
    var bulan = el.bulan.value;
    if (!bulan) { toast('Pilih bulan invoice dulu.', 'gagal'); return; }
    if (files.length === 0) { toast('Pilih berkas invoice BPJS TK dulu.', 'gagal'); return; }
    var nomor = ++urutan;
    var gen = generasi;
    pratinjau = null;
    kosongkanHasil();
    setTombolMemuat(el.proses, 'Memproses...');
    var baca;
    bacaSemua(files).then(function (b) {
      if (nomor !== urutan || gen !== generasi) return null;
      baca = b;
      return server('pratinjauRealisasiBpjs', [bulan, b.daftar]);
    }).then(function (res) {
      if (nomor !== urutan || gen !== generasi) return;
      pulihkanTombol(el.proses);
      if (res === null || res === undefined) return;
      if (!res.sukses) { toast(res.pesan || 'Gagal memproses invoice.', 'gagal'); return; }
      pratinjau = { bulan: res.bulan, namaBerkas: baca.namaBerkas, nomorWadah: baca.nomorWadah, daftar: baca.daftar, sudahAda: res.sudahAda };
      tampilkanHasil({
        judul: 'Pratinjau (belum disimpan)', bulan: res.bulan, ringkasan: res.ringkasan, baris: res.perluDiperiksa, jumlahBaris: res.jumlahPerluDiperiksa, bisaSimpan: true,
        peringatan: susunPeringatan(res, baca)
      });
    }).catch(function (e) {
      if (nomor !== urutan || gen !== generasi) return;
      pulihkanTombol(el.proses);
      toastGalat(e);
    });
  }

  function susunPeringatan(res, baca) {
    var p = [];
    var r = res.ringkasan;
    if (!res.daftarPembayaranAda) p.push('Daftar Pembayaran BPJS bulan ' + res.bulan + ' belum dibuat, jadi semua peserta yang dikenal jatuh ke TIDAK DIUSULKAN dan pembanding dengan usulan belum tersedia.');
    if (r.kecocokanRendah) p.push('Hanya ' + r.persenCocok + '% baris invoice yang ada di daftar Pembayaran BPJS bulan ' + res.bulan + ' (batas wajar 80%). Periksa: mungkin bulan yang dipilih salah atau berkas ini milik bulan/tahun lain.');
    if (res.sudahAda) p.push('Realisasi BPJS TK bulan ' + res.bulan + ' sudah ada (' + res.sudahAda.jumlahBaris + ' baris, berkas ' + (res.sudahAda.namaBerkas || '-') + '). Menyimpan akan menggantinya.');
    if (baca.wadahBerbeda) p.push('Berkas-berkas ini memakai nomor wadah yang berbeda (' + baca.nomorWadah + '). Pastikan semuanya invoice bulan yang sama.');
    if (baca.jumlahBerkas > 1) p.push(baca.jumlahBerkas + ' berkas digabung menjadi satu invoice bulan ' + res.bulan + '.');
    if (r.gandaDiBerkas) p.push(r.gandaDiBerkas + ' baris memakai NIK yang muncul lebih dari sekali di invoice. Semuanya tetap dihitung; periksa bila perlu.');
    if (r.namaBerbeda) p.push(r.namaBerbeda + ' baris namanya di invoice berbeda dengan nama penerima di data (informasi saja; nama penerima yang dipakai).');
    if (r.bertandaBpjs) p.push(r.bertandaBpjs + ' baris bertanda dari BPJS TK (mis. Meninggal Dunia, Klaim, NPW, KUR); lihat kolom keterangan.');
    if (r.bedaIuran) p.push(r.bedaIuran + ' baris Total Iuran-nya bukan ' + rp(IURAN_STANDAR) + ' (mis. tunggakan atau paket lain). Informasi saja.');
    if (r.diusulkanTidakDitagih && r.diusulkanTidakDitagih.orang) p.push(r.diusulkanTidakDitagih.orang + ' orang ada di daftar Pembayaran BPJS bulan ' + res.bulan + ' tetapi TIDAK ditagih di invoice (' + rp(r.diusulkanTidakDitagih.rupiah) + ' potongan). Daftarnya ada di Rekap sesudah disimpan.');
    if (res.jumlahPerluDiperiksa > res.perluDiperiksa.length) p.push('Hanya ' + res.perluDiperiksa.length + ' dari ' + res.jumlahPerluDiperiksa + ' baris yang perlu diperiksa ditampilkan. Selengkapnya ada di Realisasi Tersimpan (Lihat) sesudah disimpan.');
    return p;
  }

  // ---------------------------------------------------------------- hasil (pratinjau)
  function kotakRingkas(judul, isi, kelas, idEl) {
    var k = buat('div', 'rounded-lg border px-3 py-2 ' + kelas);
    if (idEl) k.id = idEl;
    k.appendChild(buat('div', 'text-[11px] font-semibold uppercase tracking-wide', judul));
    k.appendChild(buat('div', 'text-sm font-bold', isi));
    return k;
  }

  /** Tanda dari BPJS yang bukan sekadar "Usia: ..." (Meninggal Dunia, Klaim, NPW, KUR). */
  function tandaBpjs(catatan) {
    return String(catatan || '').split('; ').filter(function (s) { return s !== '' && s.indexOf('Usia:') !== 0; }).join('; ');
  }
  /** Keterangan satu baris: dari server (pratinjau) atau disusun dari kolom tersimpan, ditambah tanda ganda/nama berbeda/BPJS/iuran. */
  function keterangan(r) {
    var t = [];
    if (r.keterangan) t.push(r.keterangan);
    else if (r.hasil === 'TIDAK ADA DI 2027') t.push(r.adaDi2026 ? 'tidak ada di data 2027 (ada di data 2026)' : 'tidak ada di data 2027');
    else if (r.statusData && !(/AKTIF/i.test(r.statusData) && !/TIDAK/i.test(r.statusData))) t.push('status di data 2027: ' + r.statusData + (r.tglStatus ? ' sejak ' + tanggalIndo(r.tglStatus) : ' (tanpa tanggal)') + (r.dibayar ? ' (masih dibayar: aktif pada awal bulan invoice)' : ''));
    if (r.gandaDiBerkas) t.push('NIK ganda di invoice');
    if (r.namaBerbeda) t.push('nama beda dengan data');
    var tb = tandaBpjs(r.catatanBpjs);
    if (tb) t.push('BPJS: ' + tb);
    if (r.totalIuran !== IURAN_STANDAR) t.push('iuran ≠ ' + Number(IURAN_STANDAR).toLocaleString('id-ID'));
    return t.join(' · ');
  }

  function barisTabel(r) {
    var tr = buat('tr', LATAR[r.hasil] || '');
    var nilai = [
      [r.urutan, ''], [r.nik, 'whitespace-nowrap'], [r.namaBpjs, 'min-w-[160px]'], [r.nama, 'min-w-[160px]'], [r.layanan, 'whitespace-nowrap'],
      [r.kecamatan, 'whitespace-nowrap'], [r.kelurahan, 'whitespace-nowrap'], [r.umur === null || r.umur === undefined ? '' : r.umur, 'text-right'],
      [Number(r.totalIuran).toLocaleString('id-ID'), 'whitespace-nowrap text-right']
    ];
    nilai.forEach(function (v) { tr.appendChild(buat('td', 'px-3 py-2 align-top ' + v[1], v[0])); });
    tr.appendChild(buat('td', 'px-3 py-2 align-top whitespace-nowrap font-semibold ' + (TEKS_HASIL[r.hasil] || ''), r.hasil));
    tr.appendChild(buat('td', 'px-3 py-2 align-top whitespace-nowrap font-semibold ' + (r.dibayar ? 'text-emerald-700' : 'text-rose-700'), r.dibayar ? 'YA' : 'TIDAK'));
    tr.appendChild(buat('td', 'px-3 py-2 align-top min-w-[220px] text-[11px]', keterangan(r)));
    return tr;
  }

  function tabelBaris() {
    var bungkus = buat('div', 'overflow-x-auto rounded-lg border border-slate-200 max-h-[70vh] overflow-y-auto');
    var tabel = buat('table', 'w-full text-left border-collapse bg-white');
    var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
    JUDUL_KOLOM.forEach(function (k) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap sticky top-0 bg-slate-800', k)); });
    var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
    var badan = buat('tbody', 'text-xs text-slate-700 divide-y divide-slate-100');
    tabel.appendChild(badan);
    bungkus.appendChild(tabel);
    return { bungkus: bungkus, badan: badan };
  }

  function tampilkanHasil(o) {
    el.hasil.textContent = '';
    el.hasil.classList.remove('hidden');
    var r = o.ringkasan;
    el.hasil.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-2', o.judul + ' - Realisasi BPJS TK ' + o.bulan + ' ' + TAHUN));

    var kotak = buat('div', 'grid grid-cols-2 lg:grid-cols-3 gap-2 mb-3');
    kotak.id = 'bpjs-ringkasan';
    kotak.appendChild(kotakRingkas('Total invoice (' + r.jumlahBaris + ' baris)', orangRp(r.totalInvoice), 'bg-slate-50 border-slate-300 text-slate-800'));
    kotak.appendChild(kotakRingkas('Diusulkan', orangRp(r.diusulkan), 'bg-emerald-50 border-emerald-200 text-emerald-800'));
    kotak.appendChild(kotakRingkas('Tidak diusulkan', orangRp(r.tidakDiusulkan), 'bg-amber-50 border-amber-200 text-amber-800'));
    kotak.appendChild(kotakRingkas('Dibayar', orangRp(r.dibayar), 'bg-emerald-50 border-emerald-300 text-emerald-800', 'bpjs-kotak-dibayar'));
    kotak.appendChild(kotakRingkas('Tidak dibayarkan', orangRp(r.tidakDibayarkan), r.tidakDibayarkan.orang ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-600', 'bpjs-kotak-tidak-dibayar'));
    kotak.appendChild(kotakRingkas('Diusulkan, tidak ditagih', orangRp(r.diusulkanTidakDitagih), 'bg-slate-50 border-slate-200 text-slate-700'));
    el.hasil.appendChild(kotak);

    if (r.tidakDibayarkan.orang > 0) {
      var td = r.tidakDibayarkan;
      var kalimat = [];
      if (td.tidakAda.orang) kalimat.push(td.tidakAda.orang + ' peserta di invoice tidak ada di data penerima ' + TAHUN + (td.tidakAda.adaDi2026 ? ' (' + td.tidakAda.adaDi2026 + ' di antaranya ada di data 2026)' : ''));
      if (td.nonaktif.orang) kalimat.push(td.nonaktif.orang + ' peserta berstatus bukan AKTIF di data ' + TAHUN);
      var p = buat('div', 'rounded-lg border-2 border-rose-400 bg-rose-50 text-rose-900 px-4 py-3 mb-3');
      p.id = 'bpjs-tidak-dibayar';
      p.appendChild(buat('div', 'text-sm font-bold uppercase tracking-wide', 'Tidak dibayarkan: ' + td.orang + ' peserta · ' + rp(td.rupiah)));
      p.appendChild(buat('div', 'text-xs mt-1', kalimat.join('; ') + '. Mereka TIDAK DIBAYARKAN. Daftarnya ada di tabel di bawah dan di lembar Excel "Tidak Dibayarkan" sesudah disimpan. Ini tidak menghalangi Simpan.'));
      el.hasil.appendChild(p);
    }
    (o.peringatan || []).forEach(function (t) {
      el.hasil.appendChild(buat('p', 'bpjs-peringatan bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2 mb-2', t));
    });

    var aksi = buat('div', 'flex flex-wrap items-center gap-2 mb-3');
    el.simpan = null;
    if (o.bisaSimpan) {
      el.simpan = tombol('Simpan sebagai Realisasi BPJS TK ' + o.bulan, UTAMA, simpan);
      el.simpan.id = 'bpjs-simpan';
      aksi.appendChild(el.simpan);
    }
    aksi.appendChild(tombol('Tutup', GARIS, function () { pratinjau = null; urutan++; kosongkanHasil(); if (el.proses) pulihkanTombol(el.proses); }));
    el.hasil.appendChild(aksi);

    el.hasil.appendChild(buat('h4', 'text-xs font-bold text-slate-700 uppercase tracking-wide mb-1', 'Perlu diperiksa (' + o.jumlahBaris + ' baris)'));
    if (o.baris.length === 0) { el.hasil.appendChild(buat('p', 'text-xs text-slate-500', 'Tidak ada baris yang perlu diperiksa.')); return; }
    var t = tabelBaris();
    t.badan.id = 'bpjs-isi';
    o.baris.forEach(function (b) { t.badan.appendChild(barisTabel(b)); });
    el.hasil.appendChild(t.bungkus);
  }

  // ---------------------------------------------------------------- simpan
  function tanyaGanti(bulan, sudahAda) {
    return konfirmasiAksi({
      judul: 'Ganti Realisasi BPJS TK ' + bulan + '?',
      pesan: 'Realisasi BPJS TK bulan ' + bulan + ' sudah ada (' + sudahAda.jumlahBaris + ' baris, berkas ' + (sudahAda.namaBerkas || '-') + ') dan akan diganti seluruhnya dengan invoice ini.',
      tipe: 'warning', teksKonfirmasi: 'Ya, ganti'
    });
  }

  function simpan() {
    var p = pratinjau;
    if (!p) return;
    var nomor = urutan;
    var gen = generasi;
    var btn = el.simpan;
    var ganti = !!p.sudahAda;
    var tanya = ganti ? tanyaGanti(p.bulan, p.sudahAda) : Promise.resolve(true);
    var kirim = function (g) {
      setTombolMemuat(btn, 'Menyimpan...');
      return server('simpanRealisasiBpjs', [p.bulan, p.namaBerkas, p.nomorWadah, p.daftar, g]);
    };
    tanya.then(function (ya) {
      if (!ya || nomor !== urutan || gen !== generasi) return null;
      return kirim(ganti).then(function (res) {
        if (!res || !res.perluKonfirmasi) return res;
        // Bulan itu baru saja terisi sejak pratinjau: tanyakan dulu.
        pulihkanTombol(btn);
        if (nomor !== urutan) return { sukses: false, pesan: 'Belum disimpan: bulan atau berkas sudah diganti.' };
        return tanyaGanti(p.bulan, res.sudahAda).then(function (lagi) { return lagi ? kirim(true) : null; });
      });
    }).then(function (res) {
      pulihkanTombol(btn);
      if (!res || gen !== generasi) return;
      if (!res.sukses) { toast(res.pesan || 'Gagal menyimpan realisasi.', 'gagal'); return; }
      toast(res.pesan, 'sukses');
      if (nomor === urutan) { el.berkas.value = ''; pratinjau = null; urutan++; kosongkanHasil(); }
      el.bulanLihat.value = p.bulan;
      if (lihat && lihat.bulan === p.bulan) kosongkanLihat();   // isi bulan itu baru saja diganti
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
    el.daftar.textContent = '';
    el.daftar.appendChild(buat('p', 'text-xs text-slate-500', 'Memuat...'));
    // Nomor ikut dikirim: api-bridge menggabungkan permintaan berargumen sama; server mengabaikan argumen ini.
    server('daftarRealisasiBpjs', [nomor]).then(function (res) {
      if (nomor !== urutanDaftar || gen !== generasi) return;
      el.daftar.textContent = '';
      if (!res || !res.sukses) { el.daftar.appendChild(buat('p', 'text-xs text-rose-700', (res && res.pesan) || 'Gagal memuat daftar.')); return; }
      var ada = {};
      res.daftar.forEach(function (d) { ada[d.bulan] = d; });
      var t = tabelDasar(['Bulan', 'Total invoice', 'Dibayar', 'Diusulkan', 'Tidak diusulkan', 'Tidak dibayarkan', 'Diusulkan, tidak ditagih', 'Berkas', 'Diunggah', 'Aksi']);
      BULAN.forEach(function (b) {
        var d = ada[b];
        var tr = buat('tr', d ? '' : 'text-slate-400');
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap font-medium', b));
        if (!d) {
          var kosong = buat('td', 'px-3 py-2 text-xs italic', 'belum diimport');
          kosong.colSpan = 9;
          tr.appendChild(kosong);
          t.badan.appendChild(tr);
          return;
        }
        var tdb = d.tidakDibayarkan;
        var tdbTeks = tdb.orang ? orangRp(tdb) : '-';
        var berkas = (d.namaBerkas || '-') + (d.nomorWadah ? ' · wadah ' + d.nomorWadah : '');
        [orangRp(d.totalInvoice), orangRp(d.dibayar), orangRp(d.diusulkan), orangRp(d.tidakDiusulkan)].forEach(function (v) {
          tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', v));
        });
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap' + (tdb.orang ? ' text-rose-700 font-semibold' : ''), tdbTeks));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', d.diusulkanTidakDitagih.orang ? orangRp(d.diusulkanTidakDitagih) : '-'));
        tr.appendChild(buat('td', 'px-3 py-2 text-xs min-w-[180px]', berkas));
        tr.appendChild(buat('td', 'px-3 py-2 text-xs whitespace-nowrap', waktuIndo(d.dibuatAt) + (d.dibuatOleh ? ' · ' + d.dibuatOleh : '')));
        var sel = buat('td', 'px-3 py-2 whitespace-nowrap');
        var btnLihat = tombol('Lihat', GARIS, function () { lihatTersimpan(b, btnLihat); });
        btnLihat.dataset.bulan = b;
        var hapus = tombol('Hapus', BAHAYA + ' ml-1', function () { hapusTersimpan(b, d, hapus); });
        hapus.dataset.bulan = b;
        var unduh = tombol('Unduh Excel', GARIS + ' ml-1', function () { unduhExcel(b, unduh); });
        unduh.dataset.bulan = b;
        sel.appendChild(btnLihat); sel.appendChild(unduh); sel.appendChild(hapus);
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

  /** Ambil semua halaman server (5.000 baris/halaman) berurutan. `masih()` = permintaan ini belum basi; `kode` membedakan permintaan (api-bridge menggabungkan yang berargumen sama). */
  function ambilSemua(bulan, kode, masih) {
    var kepala = null, semua = [];
    function halaman(h) {
      return server('ambilRealisasiBpjs', [bulan, h, kode + '-' + h]).then(function (res) {
        if (!masih()) return null;
        if (!res || !res.sukses) throw new Error((res && res.pesan) || 'Gagal memuat realisasi.');
        // Diganti admin lain di sela halaman: jangan campur isi lama dan baru.
        if (kepala && String(kepala.dibuatAt) !== String(res.kepala.dibuatAt)) throw new Error('Realisasi bulan ' + bulan + ' baru saja diganti. Klik Lihat lagi.');
        kepala = res.kepala;
        semua = semua.concat(res.baris);
        if (h < res.totalHalaman) return halaman(h + 1);
        return { kepala: kepala, baris: semua };
      });
    }
    return halaman(1);
  }

  function lihatTersimpan(bulan, btn) {
    var nomor = ++urutanLihat;
    var gen = generasi;
    setTombolMemuat(btn, 'Memuat...');
    ambilSemua(bulan, 'l' + nomor, function () { return gen === generasi && nomor === urutanLihat; }).then(function (h) {
      pulihkanTombol(btn);
      if (!h || gen !== generasi || nomor !== urutanLihat) return;
      lihat = { bulan: bulan, kepala: h.kepala, baris: h.baris, hasil: '', cari: '', halaman: 1 };
      gambarLihat();
      el.lihat.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }).catch(function (e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); });
  }

  var SARINGAN = [['', 'Semua'], ['DIBAYAR', 'Dibayar'], ['TIDAK DIBAYAR', 'Tidak dibayarkan'], ['DIUSULKAN', 'Diusulkan'], ['TIDAK DIUSULKAN', 'Tidak diusulkan'], ['TIDAK ADA DI 2027', 'Tidak ada di 2027']];
  function cocokSaring(r, s) {
    if (s === 'DIBAYAR') return r.dibayar;
    if (s === 'TIDAK DIBAYAR') return !r.dibayar;
    return !s || r.hasil === s;
  }

  function gambarLihat() {
    if (!el.lihat || !lihat) return;
    var L = lihat;
    el.lihat.textContent = '';
    var k = L.kepala;
    el.lihat.appendChild(buat('h3', 'text-sm font-bold text-slate-700 uppercase tracking-wide mb-1', 'Tersimpan - Realisasi BPJS TK ' + L.bulan + ' ' + TAHUN));
    el.lihat.appendChild(buat('p', 'bpjs-keterangan-berkas bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs rounded-lg px-3 py-2 mb-3',
      'Berkas: ' + (k.namaBerkas || '-') + (k.nomorWadah ? ' · wadah ' + k.nomorWadah : '') + ' · ' + k.jumlahBaris + ' baris · total invoice ' + rp(k.totalIuran) + ' · dibayar ' + rp(k.totalDibayar) + ' · diunggah ' + waktuIndo(k.dibuatAt) + (k.dibuatOleh ? ' oleh ' + k.dibuatOleh : '') + '.'));

    var bar = buat('div', 'flex flex-wrap items-end gap-3 mb-3');
    var kS = buat('label', 'block text-xs font-medium text-slate-600', 'Tampilkan');
    var pilih = buat('select', 'mt-1 block px-3 py-2 text-sm ' + BINGKAI);
    pilih.id = 'bpjs-saring';
    SARINGAN.forEach(function (s) { var o = buat('option', '', s[1]); o.value = s[0]; pilih.appendChild(o); });
    pilih.value = L.hasil;
    kS.appendChild(pilih);
    var kC = buat('label', 'block text-xs font-medium text-slate-600', 'Cari NIK / nama');
    var cari = buat('input', 'mt-1 block px-3 py-2 text-sm ' + BINGKAI);
    cari.id = 'bpjs-cari';
    cari.type = 'text';
    cari.value = L.cari;
    cari.autocomplete = 'off';
    kC.appendChild(cari);
    var tutup = tombol('Tutup', GARIS, kosongkanLihat);
    tutup.id = 'bpjs-lihat-tutup';
    bar.appendChild(kS); bar.appendChild(kC); bar.appendChild(tutup);
    el.lihat.appendChild(bar);
    var info = buat('p', 'text-xs text-slate-500 mb-2');
    info.id = 'bpjs-lihat-info';
    el.lihat.appendChild(info);
    var t = tabelBaris();
    t.badan.id = 'bpjs-lihat-isi';
    el.lihat.appendChild(t.bungkus);
    var nav = buat('div', 'flex items-center gap-2 mt-2');
    el.lihat.appendChild(nav);

    function isi() {
      var q = L.cari.trim().toUpperCase();
      var cocok = L.baris.filter(function (r) {
        if (!cocokSaring(r, L.hasil)) return false;
        return !q || String(r.nik).indexOf(q) >= 0 || String(r.namaBpjs).toUpperCase().indexOf(q) >= 0 || String(r.nama).toUpperCase().indexOf(q) >= 0;
      });
      var halamanMaks = Math.max(1, Math.ceil(cocok.length / BARIS_PER_LAMAN));
      if (L.halaman > halamanMaks) L.halaman = halamanMaks;
      var mulai = (L.halaman - 1) * BARIS_PER_LAMAN;
      t.badan.textContent = '';
      cocok.slice(mulai, mulai + BARIS_PER_LAMAN).forEach(function (r) { t.badan.appendChild(barisTabel(r)); });
      info.textContent = cocok.length + ' dari ' + L.baris.length + ' baris' + (cocok.length ? ' · menampilkan ' + (mulai + 1) + '-' + Math.min(mulai + BARIS_PER_LAMAN, cocok.length) : '');
      nav.textContent = '';
      if (halamanMaks > 1) {
        var sebelum = tombol('‹ Sebelumnya', GARIS, function () { L.halaman--; isi(); });
        sebelum.disabled = L.halaman <= 1;
        var berikut = tombol('Berikutnya ›', GARIS, function () { L.halaman++; isi(); });
        berikut.disabled = L.halaman >= halamanMaks;
        nav.appendChild(sebelum);
        nav.appendChild(buat('span', 'text-xs text-slate-600', 'Halaman ' + L.halaman + ' dari ' + halamanMaks));
        nav.appendChild(berikut);
      }
    }
    pilih.addEventListener('change', function () { L.hasil = pilih.value; L.halaman = 1; isi(); });
    cari.addEventListener('input', function () { L.cari = cari.value; L.halaman = 1; isi(); });
    isi();
  }

  /** "Realisasi BPJS TK <BULAN> 2027.xlsx": semua baris tersimpan + rekap (dengan rincian semua layanan). Disusun di browser. */
  function unduhExcel(bulan, btn) {
    var gen = generasi;
    var nomor = ++urutanUnduh;
    var masih = function () { return gen === generasi; };
    setTombolMemuat(btn, 'Menyusun...');
    var X = null;
    Promise.all([ambilSemua(bulan, 'u' + nomor, masih), server('rekapRealisasiBpjs', [bulan, '*', 'u' + nomor]), muatModulExcel()]).then(function (h) {
      var isi = h[0], rekap = h[1];
      X = h[2];
      if (!masih() || !isi) return null;
      if (!rekap || !rekap.sukses) throw new Error((rekap && rekap.pesan) || 'Gagal memuat rekap.');
      // Rekap harus dari realisasi yang sama dengan baris yang diambil (bisa diganti admin lain di sela permintaan).
      var rupiahBaris = isi.baris.reduce(function (t, b) { return t + Number(b.totalIuran || 0); }, 0);
      if (!rekap.ringkas || rekap.ringkas.totalInvoice.orang !== isi.baris.length || rekap.ringkas.totalInvoice.rupiah !== rupiahBaris) throw new Error('Realisasi bulan ' + bulan + ' baru saja diganti. Klik Unduh Excel lagi.');
      return X.susun({ bulan: bulan, kepala: isi.kepala, baris: isi.baris, rekap: rekap, daftarPembayaranAda: !!rekap.daftarPembayaranAda, daftarPembayaranPer: waktuIndo(rekap.daftarPembayaranPer) });
    }).then(function (berkas) {
      if (!berkas || !masih()) return;
      X.simpanBerkas(berkas, X.namaBerkas(bulan));
      pulihkanTombol(btn);
      toast('Realisasi BPJS TK ' + bulan + ' diunduh.', 'sukses');
    }).catch(function (e) { pulihkanTombol(btn); if (masih()) toastGalat(e); });
  }

  function hapusTersimpan(bulan, d, btn) {
    var gen = generasi;
    konfirmasiAksi({
      judul: 'Hapus Realisasi BPJS TK ' + bulan + '?',
      pesan: d.jumlahBaris + ' baris realisasi BPJS TK bulan ' + bulan + ' akan dihapus. Tindakan ini tidak bisa dibatalkan; berkas invoice aslinya tidak terpengaruh dan bisa diimport lagi.',
      tipe: 'danger', teksKonfirmasi: 'Ya, hapus'
    }).then(function (ya) {
      if (!ya || gen !== generasi) return null;   // sudah Keluar/ganti akun selama dialog terbuka
      setTombolMemuat(btn, 'Menghapus...');
      return server('hapusRealisasiBpjs', [bulan]).then(function (res) {
        pulihkanTombol(btn);
        if (gen !== generasi) return;
        toast((res && res.pesan) || 'Gagal menghapus.', res && res.sukses ? 'sukses' : 'gagal');
        if (lihat && lihat.bulan === bulan) kosongkanLihat();
        muatDaftar();
        muatRekap();
      });
    }).catch(function (e) { pulihkanTombol(btn); if (gen !== generasi) return; toastGalat(e); muatDaftar(); });
  }

  // ---------------------------------------------------------------- rekap
  function kotakRekap(judul, isi, kelas) { return kotakRingkas(judul, isi, kelas); }

  function muatRekap() {
    if (!el.rekap) return;
    var nomor = ++urutanRekap;
    var gen = generasi;
    var bulan = el.bulanLihat.value;
    urutanRincian++;
    el.rekap.textContent = '';
    el.rincian.textContent = '';
    el.rekap.appendChild(buat('p', 'text-xs text-slate-500', 'Memuat...'));
    server('rekapRealisasiBpjs', [bulan, '', nomor]).then(function (res) {
      if (nomor !== urutanRekap || gen !== generasi) return;
      el.rekap.textContent = '';
      if (!res || !res.sukses) { el.rekap.appendChild(buat('p', 'text-xs text-slate-500', (res && res.pesan) || 'Gagal memuat rekap.')); return; }
      if (!res.daftarPembayaranAda) el.rekap.appendChild(buat('p', 'bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg px-3 py-2 mb-2', 'Daftar Pembayaran BPJS bulan ' + res.bulan + ' belum dibuat, jadi kolom usulan kosong.'));
      if (res.daftarPembayaranAda && res.daftarPembayaranPer) el.rekap.appendChild(buat('p', 'text-xs text-slate-500 mb-2', 'Usulan = daftar Pembayaran BPJS per ' + waktuIndo(res.daftarPembayaranPer) + ' (bila daftar itu dibuat ulang, rekap ikut daftar terbaru).'));
      var s = res.ringkas;
      var kotak = buat('div', 'grid grid-cols-2 lg:grid-cols-5 gap-2 mb-3');
      kotak.id = 'bpjs-rekap-ringkas';
      kotak.appendChild(kotakRekap('Total invoice', orangRp(s.totalInvoice), 'bg-slate-50 border-slate-300 text-slate-800'));
      kotak.appendChild(kotakRekap('Tidak dibayarkan', orangRp(s.tidakDibayarkan), s.tidakDibayarkan.orang ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-600'));
      kotak.appendChild(kotakRekap('Dibayar ke BPJS TK', orangRp(s.dibayar), 'bg-emerald-50 border-emerald-300 text-emerald-800'));
      kotak.appendChild(kotakRekap('Potongan JKM+JKK (usulan)', orangRp(s.potongan), 'bg-cyan-50 border-cyan-200 text-cyan-800'));
      kotak.appendChild(kotakRekap('Selisih dibayar − potongan', rp(s.selisih), 'bg-amber-50 border-amber-200 text-amber-800'));
      el.rekap.appendChild(kotak);
      el.rekap.appendChild(buat('p', 'text-[11px] text-slate-500 mb-3', 'Peserta berusia 65 tahun ke atas yang ditagih tidak dipotong dari penerimanya, jadi selisih ini wajar ada.'));
      if (res.layanan.length === 0) { el.rekap.appendChild(buat('p', 'text-xs text-slate-500', 'Belum ada usulan maupun peserta dibayar untuk bulan ini.')); return; }
      var t = tabelDasar(['Layanan', 'Usulan', 'Dibayar', 'Selisih', 'Diusulkan, tidak ditagih', 'Ditagih, tidak diusulkan', 'Aksi']);
      res.layanan.forEach(function (x) {
        var tr = buat('tr');
        var selisihKelas = x.selisih.orang === 0 && x.selisih.rupiah === 0 ? '' : 'text-rose-700 font-semibold';
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap font-medium', x.layanan || '(tanpa layanan)'));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', x.usulan.orang + ' / ' + rp(x.usulan.rupiah)));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap', x.dibayar.orang + ' / ' + rp(x.dibayar.rupiah)));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap ' + selisihKelas, (x.selisih.orang > 0 ? '+' : '') + x.selisih.orang + ' / ' + (x.selisih.rupiah > 0 ? '+' : '') + rp(x.selisih.rupiah)));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-right', x.diusulkanTidakDitagih));
        tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-right', x.ditagihTidakDiusulkan));
        var sel = buat('td', 'px-3 py-2 whitespace-nowrap');
        if (x.diusulkanTidakDitagih || x.ditagihTidakDiusulkan) {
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

  function muatRincian(bulan, layanan, btn) {
    var nomor = ++urutanRincian;
    var gen = generasi;
    setTombolMemuat(btn, 'Memuat...');
    // Layanan kosong tidak bisa diminta lewat namanya ('' = tanpa rincian): minta semua lalu pilih yang kosong.
    server('rekapRealisasiBpjs', [bulan, layanan === '' ? '*' : layanan, 'r' + nomor]).then(function (res) {
      pulihkanTombol(btn);
      if (gen !== generasi || nomor !== urutanRincian) return;
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal memuat rincian.', 'gagal'); return; }
      var x = res.layanan.filter(function (l) { return l.layanan === layanan; })[0];
      el.rincian.textContent = '';
      if (!x) return;
      el.rincian.appendChild(buat('h4', 'text-sm font-bold text-slate-700 mb-2', 'Rincian ' + (layanan || '(tanpa layanan)') + ' - ' + bulan));
      daftarTakDitagih(x.daftarDiusulkanTidakDitagih || []);
      daftarTakDiusulkan(x.daftarDitagihTidakDiusulkan || []);
      el.rincian.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }).catch(function (e) { pulihkanTombol(btn); if (gen === generasi) toastGalat(e); });
  }

  function daftarTakDitagih(orang) {
    el.rincian.appendChild(buat('p', 'text-xs font-semibold text-slate-600 mt-3 mb-1', 'Diusulkan tetapi tidak ditagih (' + orang.length + ')'));
    if (orang.length === 0) { el.rincian.appendChild(buat('p', 'text-xs text-slate-500', 'Tidak ada.')); return; }
    var t = tabelDasar(['NIK', 'Nama', 'Kecamatan', 'Kelurahan', 'Potongan', 'Status data sekarang']);
    orang.forEach(function (o) {
      var tr = buat('tr');
      [o.nik, o.nama, o.kecamatan, o.kelurahan, rp(o.potongan), o.statusSekarang].forEach(function (v) { tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-xs', v)); });
      t.badan.appendChild(tr);
    });
    el.rincian.appendChild(t.bungkus);
  }

  function daftarTakDiusulkan(orang) {
    el.rincian.appendChild(buat('p', 'text-xs font-semibold text-slate-600 mt-3 mb-1', 'Ditagih tetapi tidak diusulkan (' + orang.length + ')'));
    if (orang.length === 0) { el.rincian.appendChild(buat('p', 'text-xs text-slate-500', 'Tidak ada.')); return; }
    var t = tabelDasar(['NIK', 'Nama', 'Kecamatan', 'Kelurahan', 'Umur', 'Status data', 'Total iuran', 'Dibayar']);
    orang.forEach(function (o) {
      var tr = buat('tr');
      [o.nik, o.nama, o.kecamatan, o.kelurahan, o.umur === null || o.umur === undefined ? '' : o.umur, o.statusData, rp(o.totalIuran), o.dibayar ? 'YA' : 'TIDAK'].forEach(function (v) { tr.appendChild(buat('td', 'px-3 py-2 whitespace-nowrap text-xs', v)); });
      t.badan.appendChild(tr);
    });
    el.rincian.appendChild(t.bungkus);
  }

  /** Kosongkan layar dan data (keluar/ganti akun; tombol Keluar tidak memuat ulang halaman): isi invoice tidak boleh tersisa. */
  function kosongkan() {
    generasi++; urutan++; urutanLihat++; urutanDaftar++; urutanRekap++; urutanRincian++; urutanUnduh++;
    pratinjau = null; lihat = null;
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  global.djpmRealisasiBpjs = {
    kosongkan: kosongkan,
    /** Dipanggil tiap sub-tab dibuka: bangun sekali, segarkan daftar tersimpan dan rekap. */
    buka: function (wadah) {
      if (!el.daftar) bangun(wadah);
      muatDaftar();
      muatRekap();
    }
  };
})(window);
