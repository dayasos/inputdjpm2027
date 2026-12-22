// Tab "Retur & Kematian" (khusus Admin Utama) -- kode BARU. Menggantikan tombol lama yang membuka aplikasi Retur terpisah lewat SSO.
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

    var isi = buat('div', 'bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600');
    isi.id = 'retur-kematian-isi';
    isi.appendChild(buat('p', '', 'Halaman ini sedang disiapkan. Pengolahan Excel retur dari bank sudah tersedia di Tools > Retur.'));
    var menuju = buat('button', 'mt-3 px-4 py-2 rounded-lg text-xs font-semibold transition min-h-[38px] bg-white border border-slate-300 text-slate-700 hover:bg-slate-100', 'Buka Tools > Retur');
    menuju.type = 'button';
    menuju.id = 'retur-kematian-ke-tools';
    menuju.addEventListener('click', function () {
      var tools = el('tab-tools');
      if (tools) tools.click();
      if (typeof window.bukaSubTools === 'function') window.bukaSubTools('retur');
    });
    isi.appendChild(menuju);
    p.appendChild(isi);
    return p;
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
