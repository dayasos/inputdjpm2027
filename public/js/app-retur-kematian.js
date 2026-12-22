// Tab "Retur & Kematian" (khusus Admin Utama) -- kode BARU. Menggantikan tombol lama yang membuka aplikasi Retur terpisah lewat SSO.
// Isinya bertab (dibuat satu per satu): saat ini "Import Excel" (olah Excel retur dari bank -> Data Retur bulanan; modul app-retur-bulanan.js).
// Dimuat malas hanya untuk UTAMA (SKRIP_PER_PERAN di app-pesan-periode.js); panelnya dibuat di sini supaya index.html tidak bertambah baris.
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
  var TAB_DALAM = [['import', 'Import Excel']];
  var KELAS_AKTIF = ['bg-white', 'text-slate-900', 'shadow-sm'];
  var KELAS_DIAM = ['text-slate-500', 'hover:text-slate-800'];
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

  function bangunPanel() {
    var p = buat('section', 'hidden');
    p.id = ID_PANEL;
    var kepala = buat('div', 'flex flex-col gap-1 mb-6 border-b border-slate-100 pb-4');
    kepala.appendChild(buat('h2', 'text-xl font-bold text-slate-800', 'Retur & Kematian'));
    kepala.appendChild(buat('p', 'text-xs text-slate-500 mt-1', 'Khusus Admin Utama.'));
    p.appendChild(kepala);

    var nav = buat('div', 'inline-flex gap-1 p-1 mb-4 bg-slate-200 rounded-xl');
    nav.id = 'retur-tab-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Halaman Retur & Kematian');
    TAB_DALAM.forEach(function (t) {
      var tombol = buat('button', 'px-4 py-2 rounded-lg text-xs font-semibold transition min-h-[38px]', t[1]);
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
    sk.onload = function () { memuatImport = false; wadah.textContent = ''; if (window.djpmReturBulanan) window.djpmReturBulanan.buka(wadah); };
    sk.onerror = function () { memuatImport = false; sk.remove(); wadah.textContent = 'Gagal memuat halaman Import Excel. Periksa koneksi, lalu klik tombol Import Excel lagi.'; };
    document.head.appendChild(sk);
  }

  var BUKA_TAB = { import: bukaImport };

  function bukaTabDalam(nama) {
    if (!TAB_DALAM.some(function (t) { return t[0] === nama; })) return;
    tabDalamAktif = nama;
    TAB_DALAM.forEach(function (t) {
      var halaman = el('retur-halaman-' + t[0]);
      var tombol = el('retur-tab-' + t[0]);
      var aktif = t[0] === nama;
      if (halaman) halaman.classList.toggle('hidden', !aktif);
      if (!tombol) return;
      tombol.setAttribute('aria-pressed', String(aktif));
      KELAS_AKTIF.forEach(function (k) { tombol.classList.toggle(k, aktif); });
      KELAS_DIAM.forEach(function (k) { tombol.classList.toggle(k, !aktif); });
    });
    if (BUKA_TAB[nama]) BUKA_TAB[nama]();
  }

  function buka() {
    if (typeof dataPengguna === 'undefined' || dataPengguna.role !== 'UTAMA') return;   // penjaga tambahan; tombolnya juga tersembunyi
    TAB_BIASA.forEach(function (id) { if (typeof window.setTabTidakAktif === 'function') window.setTabTidakAktif(el(id)); });
    PENUTUP_KELOLA.forEach(function (nama) { if (typeof window[nama] === 'function') window[nama](); });
    PANEL_LAIN.forEach(function (id) { var e = el(id); if (e) e.classList.add('hidden'); });
    var segarkan = el('btn-refresh-data');
    if (segarkan) segarkan.classList.add('hidden');
    if (typeof window.setTabAktif === 'function') window.setTabAktif(tab);
    if (typeof panelAktif !== 'undefined' && panelAktif !== 'retur-kematian') { panelSebelumnya = panelAktif; panelAktif = 'retur-kematian'; }
    panel.classList.remove('hidden');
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
    // Keluar/ganti akun: tombol disembunyikan CSS (kelas role-utama dicabut), panel ikut ditutup.
    new MutationObserver(function () {
      if (!document.documentElement.classList.contains('role-utama')) tutup();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  pasang();
})();
