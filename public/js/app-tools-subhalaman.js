// Halaman Tools (khusus Admin Utama) dibagi dua sub-halaman: Pembayaran | Retur. Rencana: plans/plan-tools-pembayaran-retur.md (T1).
// Dimuat malas HANYA untuk peran UTAMA (SKRIP_PER_PERAN di app-pesan-periode.js); index.html tidak ditambah.
// Isi Pembayaran yang sudah ada dipindahkan utuh (id dan pendengar tetap) ke dalam pembungkusnya.
// Berkas ini hanya mengatur tampilan. Hak akses tetap ditegakkan oleh tab Tools (app-core.js) dan oleh server.
(function () {
  'use strict';

  var SUB = [['pembayaran', 'Pembayaran'], ['retur', 'Retur']];
  var KELAS_AKTIF = ['bg-white', 'text-slate-900', 'shadow-sm'];
  var KELAS_DIAM = ['text-slate-500', 'hover:text-slate-800'];

  function buat(tag, kelas, teks) {
    var el = document.createElement(tag);
    if (kelas) el.className = kelas;
    if (teks) el.textContent = teks;
    return el;
  }

  // Versi skrip ini (?v=...) dipakai juga untuk modul Retur.
  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }
  var memuatRetur = false;

  function bukaRetur() {
    var wadah = document.getElementById('tools-retur-isi');
    if (!wadah) return;
    if (window.djpmReturBulanan) { window.djpmReturBulanan.buka(wadah); return; }
    if (memuatRetur) return;
    memuatRetur = true;
    wadah.textContent = 'Memuat...';
    var s = document.createElement('script');
    s.src = '/js/app-retur-bulanan.js' + (VERSI ? '?v=' + VERSI : '');
    s.onload = function () { memuatRetur = false; wadah.textContent = ''; if (window.djpmReturBulanan) window.djpmReturBulanan.buka(wadah); };
    s.onerror = function () { memuatRetur = false; s.remove(); wadah.textContent = 'Gagal memuat halaman Retur. Periksa koneksi, lalu klik tombol Retur lagi.'; };
    document.head.appendChild(s);
  }

  function bukaSubTools(nama) {
    if (!SUB.some(function (s) { return s[0] === nama; })) return;
    SUB.forEach(function (s) {
      var halaman = document.getElementById('tools-halaman-' + s[0]);
      var tombol = document.getElementById('tools-sub-' + s[0]);
      var aktif = s[0] === nama;
      if (halaman) halaman.classList.toggle('hidden', !aktif);
      if (!tombol) return;
      tombol.setAttribute('aria-pressed', String(aktif));
      KELAS_AKTIF.forEach(function (k) { tombol.classList.toggle(k, aktif); });
      KELAS_DIAM.forEach(function (k) { tombol.classList.toggle(k, !aktif); });
    });
    if (nama === 'retur') bukaRetur();
  }

  function pasang() {
    var panel = document.getElementById('panel-tools');
    if (!panel || document.getElementById('tools-sub-nav')) return;   // sekali saja

    var pembayaran = buat('div');
    pembayaran.id = 'tools-halaman-pembayaran';
    while (panel.firstChild) pembayaran.appendChild(panel.firstChild);

    var retur = buat('div', 'hidden');
    retur.id = 'tools-halaman-retur';
    var kepala = buat('div', 'flex flex-col gap-1 mb-6 border-b border-slate-100 pb-4');
    kepala.appendChild(buat('h2', 'text-xl font-bold text-slate-800', 'Retur'));
    kepala.appendChild(buat('p', 'text-xs text-slate-500 mt-1', 'Khusus Admin Utama. Olah data retur bulanan dari bank.'));
    retur.appendChild(kepala);
    var isiRetur = buat('div', 'text-sm text-slate-600');
    isiRetur.id = 'tools-retur-isi';
    retur.appendChild(isiRetur);

    var nav = buat('div', 'inline-flex gap-1 p-1 mb-4 bg-slate-200 rounded-xl');
    nav.id = 'tools-sub-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Halaman Tools');
    SUB.forEach(function (s) {
      var tombol = buat('button', 'px-4 py-2 rounded-lg text-xs font-semibold transition min-h-[38px]', s[1]);
      tombol.type = 'button';
      tombol.id = 'tools-sub-' + s[0];
      tombol.setAttribute('aria-controls', 'tools-halaman-' + s[0]);
      tombol.addEventListener('click', function () { bukaSubTools(s[0]); });
      nav.appendChild(tombol);
    });

    panel.appendChild(nav);
    panel.appendChild(pembayaran);
    panel.appendChild(retur);
    bukaSubTools('pembayaran');
  }

  window.bukaSubTools = bukaSubTools;
  pasang();
})();
