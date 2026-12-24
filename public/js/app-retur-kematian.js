// Tab "Retur & Kematian" -- kode BARU. Menggantikan tombol lama yang membuka aplikasi Retur terpisah lewat SSO.
// Isinya bertab (dibuat satu per satu): "Import Excel" (khusus Admin Utama; olah Excel retur dari bank -> Data Retur bulanan; modul
// app-retur-bulanan.js), "Lapor Retur" (Admin Utama, Kecamatan, Kemenag; MUI dan Verifikator TIDAK; modul app-lapor-retur.js) dan
// "Lapor Kematian & Tidak Aktif" (peran yang sama; modul app-lapor-kematian.js) dan "Proses Retur" (khusus Admin Utama; modul app-proses-retur.js).
// Dimuat malas lewat SKRIP_PER_PERAN (UTAMA) dan SKRIP_LAPOR_RETUR (Kecamatan/Kemenag) di app-pesan-periode.js; panelnya dibuat di sini
// supaya index.html tidak bertambah baris. Tombolnya bawaan khusus Admin Utama (kelas utama-show); untuk peran yang diizinkan, kelas itu
// dicabut di sini (tanpa membangun ulang CSS) dan dipasang lagi saat keluar/ganti ke peran yang tidak diizinkan.
// Berdampingan dengan tab lain TANPA mengubah app-core.js atau modul Kelola: berkas ini menyembunyikan panel lain saat dibuka dan
// menutup dirinya saat tab/tombol lain diklik. Hak akses tetap ditegakkan tombolnya (kelas utama-show) dan pemeriksaan peran di bawah.
(function () {
  'use strict';

  var ID_TAB = 'tab-retur-kematian';
  var ID_PANEL = 'panel-retur-kematian';
  var PANEL_LAIN = ['panel-input', 'panel-rekap', 'panel-tools', 'panel-kelola-user', 'panel-kelola-data', 'panel-kelola-ibadah'];
  var PEMICU_LAIN = ['tab-input', 'tab-rekap', 'tab-tools', 'tab-kelola-data', 'btn-kelola-user', 'btn-kelola-rumah-ibadah'];
  var TAB_BIASA = ['tab-input', 'tab-rekap', 'tab-tools'];
  // Tab di dalam halaman ini (dibuat satu per satu). Tambah tab baru: tambah baris di sini + fungsi buka di BUKA_TAB.
  // [kunci, judul, warna]. Keputusan user: tiap tab punya warna SENDIRI (berbeda dari tab lain); kolom isian di halamannya ikut warna itu.
  // Tab baru nanti: pilih warna yang belum dipakai (mis. orange, fuchsia, cyan) dan tambahkan kelasnya di WARNA_TAB di bawah
  // (tulis lengkap, jangan dirangkai, agar terbaca oleh pembangun CSS Tailwind).
  var TAB_DALAM = [['import', 'Import Excel', 'violet'], ['lapor', 'Lapor Retur', 'teal'], ['kematian', 'Lapor Kematian & Tidak Aktif', 'orange'], ['proses', 'Proses Retur', 'blue']];
  var ADMIN_SAJA = { import: true, proses: true };   // tab yang hanya untuk Admin Utama
  var PERAN_DITOLAK = ['MUI', 'VERIFIKATOR'];   // keputusan user (K1): MUI melapor lewat akun Kecamatan wilayah tugasnya
  var WARNA_TAB = {
    violet: { aktif: ['bg-violet-600', 'text-white', 'border-violet-600', 'shadow-sm'], diam: ['bg-violet-50', 'text-violet-700', 'border-violet-200', 'hover:bg-violet-100'] },
    teal: { aktif: ['bg-teal-600', 'text-white', 'border-teal-600', 'shadow-sm'], diam: ['bg-teal-50', 'text-teal-700', 'border-teal-200', 'hover:bg-teal-100'] },
    orange: { aktif: ['bg-orange-600', 'text-white', 'border-orange-600', 'shadow-sm'], diam: ['bg-orange-50', 'text-orange-700', 'border-orange-200', 'hover:bg-orange-100'] },
    blue: { aktif: ['bg-blue-600', 'text-white', 'border-blue-600', 'shadow-sm'], diam: ['bg-blue-50', 'text-blue-700', 'border-blue-200', 'hover:bg-blue-100'] }
  };
  var PENUTUP_KELOLA = ['nonaktifkanTabKelolaUser', 'nonaktifkanTabKelolaData', 'nonaktifkanTabKelolaIbadah'];

  var tab = null;
  var panel = null;
  var panelSebelumnya = null;

  function el(id) { return document.getElementById(id); }
  function buat(tag, kelas, teks) {
    var e = document.createElement(tag);
    if (kelas) e.className = kelas;
    if (teks) e.textContent = teks;
    return e;
  }

  function peranUtama() { return typeof dataPengguna !== 'undefined' && !!dataPengguna && dataPengguna.role === 'UTAMA'; }
  // Penjaga di layar saja; server menegakkan aturan yang sama (wajibPelapor di domains/laporRetur.ts).
  function peranBoleh() {
    if (typeof dataPengguna === 'undefined' || !dataPengguna || !dataPengguna.token || !dataPengguna.role) return false;
    if (!document.documentElement.classList.contains('is-logged-in')) return false;
    return PERAN_DITOLAK.indexOf(dataPengguna.role) < 0;
  }
  function sidikAkun() { return typeof dataPengguna === 'undefined' || !dataPengguna ? '' : String(dataPengguna.role) + '|' + String(dataPengguna.token) + '|' + document.documentElement.classList.contains('is-logged-in'); }
  function tabBoleh(nama) { return !ADMIN_SAJA[nama] || peranUtama(); }

  /** Tombol utama + subjudul + tombol tab dalam mengikuti peran yang sedang masuk. */
  function sinkronPeran() {
    var boleh = peranBoleh();
    if (tab) {
      // Admin Utama: dikendalikan CSS (role-utama). Peran lain yang diizinkan: kelas utama-show dicabut agar tombol tampil.
      var lepas = boleh && !peranUtama();
      tab.classList.toggle('utama-show', !lepas);
      tab.title = peranUtama() ? 'Retur & Kematian (Admin Utama)' : 'Retur & Kematian';
    }
    var sub = el('retur-subjudul');
    if (sub) sub.textContent = peranUtama() ? 'Khusus Admin Utama dan petugas yang berwenang.' : 'Laporkan penerima yang berstatus retur, atau yang meninggal dunia / tidak aktif lagi.';
    TAB_DALAM.forEach(function (t) {
      var b = el('retur-tab-' + t[0]);
      if (b) b.classList.toggle('hidden', !tabBoleh(t[0]));
    });
    if (!tabBoleh(tabDalamAktif)) tabDalamAktif = pertamaBoleh();
  }
  function pertamaBoleh() {
    for (var i = 0; i < TAB_DALAM.length; i++) if (tabBoleh(TAB_DALAM[i][0])) return TAB_DALAM[i][0];
    return TAB_DALAM[0][0];
  }

  function bangunPanel() {
    var p = buat('section', 'hidden');
    p.id = ID_PANEL;
    var kepala = buat('div', 'flex flex-col gap-1 mb-6 border-b border-slate-100 pb-4');
    kepala.appendChild(buat('h2', 'text-xl font-bold text-slate-800', 'Retur & Kematian'));
    var sub = buat('p', 'text-xs text-slate-500 mt-1', 'Khusus Admin Utama dan petugas yang berwenang.');
    sub.id = 'retur-subjudul';
    kepala.appendChild(sub);
    p.appendChild(kepala);

    var nav = buat('div', 'inline-flex flex-wrap gap-2 mb-4');
    nav.id = 'retur-tab-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Halaman Retur & Kematian');
    TAB_DALAM.forEach(function (t) {
      var tombol = buat('button', 'px-4 py-2 rounded-lg border-2 text-xs font-semibold transition min-h-[38px]', t[1]);
      tombol.type = 'button';
      tombol.id = 'retur-tab-' + t[0];
      tombol.setAttribute('aria-controls', 'retur-halaman-' + t[0]);
      tombol.addEventListener('click', function () { bukaTabDalam(t[0]); });
      nav.appendChild(tombol);
    });
    p.appendChild(nav);
    TAB_DALAM.forEach(function (t) {
      var h = buat('div', 'hidden');
      h.id = 'retur-halaman-' + t[0];
      var isi = buat('div', 'text-sm text-slate-600');
      isi.id = 'retur-isi-' + t[0];
      h.appendChild(isi);
      p.appendChild(h);
    });
    return p;
  }

  // Versi skrip ini (?v=...) dipakai juga untuk memuat modul Import Excel.
  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }
  var memuatImport = false;
  var memuatLapor = false;
  var memuatKematian = false;
  var memuatProses = false;
  var tabDalamAktif = TAB_DALAM[0][0];

  function bukaImport() {
    var wadah = el('retur-isi-import');
    if (!wadah) return;
    if (window.djpmReturBulanan) { window.djpmReturBulanan.buka(wadah); return; }
    if (memuatImport) return;
    memuatImport = true;
    wadah.textContent = 'Memuat...';
    var sk = document.createElement('script');
    sk.src = '/js/app-retur-bulanan.js' + (VERSI ? '?v=' + VERSI : '');
    sk.onload = function () { memuatImport = false; wadah.textContent = ''; if (window.djpmReturBulanan && masihDibuka('import')) window.djpmReturBulanan.buka(wadah); };
    sk.onerror = function () { memuatImport = false; sk.remove(); wadah.textContent = 'Gagal memuat halaman Import Excel. Periksa koneksi, lalu klik tombol Import Excel lagi.'; };
    document.head.appendChild(sk);
  }

  function bukaLapor() {
    var wadah = el('retur-isi-lapor');
    if (!wadah) return;
    if (window.djpmLaporRetur) { window.djpmLaporRetur.buka(wadah); return; }
    if (memuatLapor) return;
    memuatLapor = true;
    wadah.textContent = 'Memuat...';
    var sk = document.createElement('script');
    sk.src = '/js/app-lapor-retur.js' + (VERSI ? '?v=' + VERSI : '');
    sk.onload = function () { memuatLapor = false; wadah.textContent = ''; if (window.djpmLaporRetur && masihDibuka('lapor')) window.djpmLaporRetur.buka(wadah); };
    sk.onerror = function () { memuatLapor = false; sk.remove(); wadah.textContent = 'Gagal memuat halaman Lapor Retur. Periksa koneksi, lalu klik tombol Lapor Retur lagi.'; };
    document.head.appendChild(sk);
  }

  function bukaKematian() {
    var wadah = el('retur-isi-kematian');
    if (!wadah) return;
    if (window.djpmLaporKematian) { window.djpmLaporKematian.buka(wadah); return; }
    if (memuatKematian) return;
    memuatKematian = true;
    wadah.textContent = 'Memuat...';
    var sk = document.createElement('script');
    sk.src = '/js/app-lapor-kematian.js' + (VERSI ? '?v=' + VERSI : '');
    sk.onload = function () { memuatKematian = false; wadah.textContent = ''; if (window.djpmLaporKematian && masihDibuka('kematian')) window.djpmLaporKematian.buka(wadah); };
    sk.onerror = function () { memuatKematian = false; sk.remove(); wadah.textContent = 'Gagal memuat halaman Lapor Kematian & Tidak Aktif. Periksa koneksi, lalu klik tombolnya lagi.'; };
    document.head.appendChild(sk);
  }

  function bukaProses() {
    var wadah = el('retur-isi-proses');
    if (!wadah) return;
    if (window.djpmProsesRetur) { window.djpmProsesRetur.buka(wadah); return; }
    if (memuatProses) return;
    memuatProses = true;
    wadah.textContent = 'Memuat...';
    var sk = document.createElement('script');
    sk.src = '/js/app-proses-retur.js' + (VERSI ? '?v=' + VERSI : '');
    sk.onload = function () { memuatProses = false; wadah.textContent = ''; if (window.djpmProsesRetur && masihDibuka('proses')) window.djpmProsesRetur.buka(wadah); };
    sk.onerror = function () { memuatProses = false; sk.remove(); wadah.textContent = 'Gagal memuat halaman Proses Retur. Periksa koneksi, lalu klik tombol Proses Retur lagi.'; };
    document.head.appendChild(sk);
  }

  // Skrip modul selesai dimuat: bangun layarnya hanya bila tab itu MASIH dibuka oleh akun yang berhak (bisa saja sudah Keluar atau pindah
  // tab selama skrip dimuat). Kalau tidak, layar dibangun saat tab dibuka lagi.
  function masihDibuka(nama) { return peranBoleh() && tabBoleh(nama) && tabDalamAktif === nama && !!panel && !panel.classList.contains('hidden'); }

  var BUKA_TAB = { import: bukaImport, lapor: bukaLapor, kematian: bukaKematian, proses: bukaProses };

  function bukaTabDalam(nama) {
    if (!TAB_DALAM.some(function (t) { return t[0] === nama; }) || !tabBoleh(nama)) return;
    tabDalamAktif = nama;
    TAB_DALAM.forEach(function (t) {
      var halaman = el('retur-halaman-' + t[0]);
      var tombol = el('retur-tab-' + t[0]);
      var aktif = t[0] === nama;
      if (halaman) halaman.classList.toggle('hidden', !aktif);
      if (!tombol) return;
      tombol.setAttribute('aria-pressed', String(aktif));
      var warna = WARNA_TAB[t[2]];
      warna.diam.forEach(function (k) { tombol.classList.toggle(k, !aktif); });
      warna.aktif.forEach(function (k) { tombol.classList.toggle(k, aktif); });
    });
    if (BUKA_TAB[nama]) BUKA_TAB[nama]();
  }

  function buka() {
    sinkronPeran();
    if (!peranBoleh()) return;   // penjaga tambahan; tombolnya juga tersembunyi
    TAB_BIASA.forEach(function (id) { if (typeof window.setTabTidakAktif === 'function') window.setTabTidakAktif(el(id)); });
    PENUTUP_KELOLA.forEach(function (nama) { if (typeof window[nama] === 'function') window[nama](); });
    PANEL_LAIN.forEach(function (id) { var e = el(id); if (e) e.classList.add('hidden'); });
    var segarkan = el('btn-refresh-data');
    if (segarkan) segarkan.classList.add('hidden');
    if (typeof window.setTabAktif === 'function') window.setTabAktif(tab);
    if (typeof panelAktif !== 'undefined' && panelAktif !== 'retur-kematian') { panelSebelumnya = panelAktif; panelAktif = 'retur-kematian'; }
    panel.classList.remove('hidden');
    if (!tabBoleh(tabDalamAktif)) tabDalamAktif = pertamaBoleh();
    bukaTabDalam(tabDalamAktif);
  }

  function tutup() {
    if (!panel || panel.classList.contains('hidden')) return;
    panel.classList.add('hidden');
    if (typeof window.setTabTidakAktif === 'function') window.setTabTidakAktif(tab);
    // Tab biasa mengatur panelAktif sendiri; hanya tombol Kelola yang membiarkannya, maka dikembalikan ke keadaan sebelum dibuka.
    if (typeof panelAktif !== 'undefined' && panelAktif === 'retur-kematian' && panelSebelumnya) panelAktif = panelSebelumnya;
  }

  function pasang() {
    tab = el(ID_TAB);
    var panelTools = el('panel-tools');
    if (!tab || !panelTools || el(ID_PANEL)) return;
    panel = bangunPanel();
    panelTools.parentNode.insertBefore(panel, panelTools.nextSibling);
    tab.addEventListener('click', buka);
    PEMICU_LAIN.forEach(function (id) { var e = el(id); if (e) e.addEventListener('click', tutup); });
    // Keluar/ganti akun: tombol/tab disesuaikan lagi dan panel ditutup bila peran baru tidak diizinkan (atau sudah keluar).
    var sidikTerakhir = sidikAkun();
    sinkronPeran();
    new MutationObserver(function () {
      var sidik = sidikAkun();
      if (sidik !== sidikTerakhir) {   // keluar/ganti akun/peran: isi lama tidak boleh tersisa
        sidikTerakhir = sidik; tutup(); tabDalamAktif = pertamaBoleh();
        ['djpmLaporRetur', 'djpmLaporKematian', 'djpmReturBulanan', 'djpmProsesRetur'].forEach(function (m) { if (window[m] && typeof window[m].kosongkan === 'function') window[m].kosongkan(); });
      }
      sinkronPeran();
      if (!peranBoleh()) tutup();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  pasang();
})();
