// Menu "Pembayaran" bertab (khusus Admin Utama): tab "Pembayaran" (isi lama halaman Tools, dipindah UTUH) dan tab "Realisasi" (BARU) yang punya
// sub-tab "Realisasi DJPM" dan "Realisasi BPJS TK". Rencana: plans/plan-realisasi.md (bagian 4.1, 6.3).
// Tab ketiga "Rekap" (violet) memuat app-rekap-pembayaran.js saat dibuka. Rencana: plans/plan-rekap-pembayaran.md (bagian 11.5).
// Dimuat malas untuk Admin Utama lewat SKRIP_PER_PERAN di app-pesan-periode.js. Bilah tab dibangun di sini supaya index.html tidak bertambah baris.
// Anak panel #panel-tools yang sudah ada DIPINDAHKAN (bukan disalin) ke wadah tab Pembayaran: id `tools-*`, onclick, dan referensi elemen di
// app-transaksi.js tetap berlaku, dan pembaruan realtime bagian Pembayaran (app-admin.js) tetap bekerja. app-transaksi.js / app-core.js tidak diubah.
// Isi tab Realisasi DJPM ada di app-realisasi-djpm.js, Realisasi BPJS TK di app-realisasi-bpjs.js (masing-masing dimuat saat sub-tabnya dibuka;
// BPJS TK juga memuat pustaka SheetJS vendor/xlsx.full.min.js dan realisasi-bpjs-baca-berkas.js lebih dulu).
(function () {
  'use strict';

  var ID_PANEL = 'panel-tools';
  // [kunci, judul, warna]. Warna (keputusan R9): Pembayaran = sky, Realisasi = emerald; sub-tab DJPM = emerald, BPJS TK = cyan.
  // Kelasnya ditulis LENGKAP (jangan dirangkai) agar terbaca oleh pembangun CSS Tailwind.
  var TAB = [['pembayaran', 'Pembayaran', 'sky'], ['realisasi', 'Realisasi', 'emerald'], ['rekap', 'Rekap', 'violet']];
  var SUB = [['djpm', 'Realisasi DJPM', 'emerald'], ['bpjs', 'Realisasi BPJS TK', 'cyan']];
  var WARNA = {
    sky: { aktif: ['bg-sky-600', 'text-white', 'border-sky-600', 'shadow-sm'], diam: ['bg-sky-50', 'text-sky-700', 'border-sky-200', 'hover:bg-sky-100'] },
    emerald: { aktif: ['bg-emerald-600', 'text-white', 'border-emerald-600', 'shadow-sm'], diam: ['bg-emerald-50', 'text-emerald-700', 'border-emerald-200', 'hover:bg-emerald-100'] },
    violet: { aktif: ['bg-violet-600', 'text-white', 'border-violet-600', 'shadow-sm'], diam: ['bg-violet-50', 'text-violet-700', 'border-violet-200', 'hover:bg-violet-100'] },
    cyan: { aktif: ['bg-cyan-600', 'text-white', 'border-cyan-600', 'shadow-sm'], diam: ['bg-cyan-50', 'text-cyan-700', 'border-cyan-200', 'hover:bg-cyan-100'] }
  };
  var SUBJUDUL = {
    pembayaran: 'Khusus Admin Utama. Buat & unduh data pembayaran per bulan, kelola pejabat penandatangan.',
    realisasi: 'Khusus Admin Utama. Impor bukti salur dari bank atau invoice BPJS TK, lalu bandingkan dengan data yang diusulkan.',
    rekap: 'Khusus Admin Utama. Rekapitulasi pembayaran DJPM dan iuran BPJS TK per bulan, lengkap dengan pemeriksaan otomatis.'
  };

  var panel = null;
  var tabAktif = 'pembayaran';
  var subAktif = 'djpm';
  var memuatDjpm = false;
  var memuatBpjs = false;
  var memuatRekap = false;
  var subjudul = null;
  var adaPanelRealisasi = false;

  function el(id) { return document.getElementById(id); }
  function buat(tag, kelas, teks) {
    var e = document.createElement(tag);
    if (kelas) e.className = kelas;
    if (teks) e.textContent = teks;
    return e;
  }
  function peranUtama() { return typeof dataPengguna !== 'undefined' && !!dataPengguna && dataPengguna.role === 'UTAMA' && !!dataPengguna.token; }
  function sidikAkun() { return typeof dataPengguna === 'undefined' || !dataPengguna ? '' : String(dataPengguna.role) + '|' + String(dataPengguna.token) + '|' + document.documentElement.classList.contains('is-logged-in'); }
  function panelTerbuka() { return !!panel && !panel.classList.contains('hidden'); }

  // Versi skrip ini (?v=...) dipakai juga untuk memuat modul layar Realisasi.
  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }

  function warnai(tombol, warna, aktif) {
    var w = WARNA[warna];
    w.diam.forEach(function (k) { tombol.classList.toggle(k, !aktif); });
    w.aktif.forEach(function (k) { tombol.classList.toggle(k, aktif); });
    tombol.setAttribute('aria-pressed', String(aktif));
  }
  function tombolTab(kunci, judul, awalan, klik) {
    var t = buat('button', 'px-4 py-2 rounded-lg border-2 text-xs font-semibold transition min-h-[38px]', judul);
    t.type = 'button';
    t.id = awalan + kunci;
    t.addEventListener('click', klik);
    return t;
  }

  function muatSkrip(url, siap, gagal) {
    var sk = document.createElement('script');
    sk.src = url + (VERSI ? '?v=' + VERSI : '');
    sk.onload = siap;
    sk.onerror = function () { sk.remove(); gagal(); };
    document.head.appendChild(sk);
  }

  function bukaDjpm() {
    var wadah = el('realisasi-isi-djpm');
    if (!wadah) return;
    if (window.djpmRealisasiDjpm) { window.djpmRealisasiDjpm.buka(wadah); return; }
    if (memuatDjpm) return;
    memuatDjpm = true;
    wadah.textContent = 'Memuat...';
    var selesai = function () {
      memuatDjpm = false;
      wadah.textContent = '';
      if (window.djpmRealisasiDjpm && peranUtama() && panelTerbuka() && tabAktif === 'realisasi' && subAktif === 'djpm') window.djpmRealisasiDjpm.buka(wadah);
    };
    var gagal = function () { memuatDjpm = false; wadah.textContent = 'Gagal memuat halaman Realisasi DJPM. Periksa koneksi, lalu klik tombol Realisasi DJPM lagi.'; };
    var pembaca = function () { muatSkrip('/js/app-realisasi-djpm.js', selesai, gagal); };
    if (window.djpmRealisasiBaca) pembaca(); else muatSkrip('/js/realisasi-baca-berkas.js', pembaca, gagal);
  }

  function bukaBpjs() {
    var wadah = el('realisasi-isi-bpjs');
    if (!wadah) return;
    if (window.djpmRealisasiBpjs) { window.djpmRealisasiBpjs.buka(wadah); return; }
    if (memuatBpjs) return;
    memuatBpjs = true;
    wadah.textContent = 'Memuat...';
    var selesai = function () {
      memuatBpjs = false;
      wadah.textContent = '';
      if (window.djpmRealisasiBpjs && peranUtama() && panelTerbuka() && tabAktif === 'realisasi' && subAktif === 'bpjs') window.djpmRealisasiBpjs.buka(wadah);
    };
    var gagal = function () { memuatBpjs = false; wadah.textContent = 'Gagal memuat halaman Realisasi BPJS TK. Periksa koneksi, lalu klik tombol Realisasi BPJS TK lagi.'; };
    // Urutan: pustaka SheetJS (membaca .xls/.xlsx) -> pembaca invoice -> layar.
    var layar = function () { muatSkrip('/js/app-realisasi-bpjs.js', selesai, gagal); };
    var pembaca = function () { if (window.djpmRealisasiBpjsBaca) layar(); else muatSkrip('/js/realisasi-bpjs-baca-berkas.js', layar, gagal); };
    if (window.XLSX) pembaca(); else muatSkrip('/js/vendor/xlsx.full.min.js', pembaca, gagal);
  }

  function bukaRekap() {
    var wadah = el('rekap-isi');
    if (!wadah) return;
    if (window.djpmRekapPembayaran) { window.djpmRekapPembayaran.buka(wadah); return; }
    if (memuatRekap) return;
    memuatRekap = true;
    wadah.textContent = 'Memuat...';
    muatSkrip('/js/app-rekap-pembayaran.js', function () {
      memuatRekap = false;
      wadah.textContent = '';
      if (window.djpmRekapPembayaran && peranUtama() && panelTerbuka() && tabAktif === 'rekap') window.djpmRekapPembayaran.buka(wadah);
    }, function () { memuatRekap = false; wadah.textContent = 'Gagal memuat halaman Rekap. Periksa koneksi, lalu klik tombol Rekap lagi.'; });
  }

  function pilihSub(kunci, tanpaBuka) {
    subAktif = kunci;
    SUB.forEach(function (s) {
      var tombol = el('realisasi-sub-' + s[0]);
      var halaman = el('realisasi-halaman-' + s[0]);
      var aktif = s[0] === kunci;
      if (halaman) halaman.classList.toggle('hidden', !aktif);
      if (tombol) warnai(tombol, s[2], aktif);
    });
    if (kunci === 'djpm' && !tanpaBuka) bukaDjpm();
    if (kunci === 'bpjs' && !tanpaBuka) bukaBpjs();
  }

  function pilihTab(kunci) {
    tabAktif = kunci;
    TAB.forEach(function (t) {
      var tombol = el('tools-tab-' + t[0]);
      var halaman = el('tools-halaman-' + t[0]);
      var aktif = t[0] === kunci;
      if (halaman) halaman.classList.toggle('hidden', !aktif);
      if (tombol) warnai(tombol, t[2], aktif);
    });
    if (subjudul) subjudul.textContent = SUBJUDUL[kunci];
    if (kunci === 'realisasi') pilihSub(subAktif);
    if (kunci === 'rekap') bukaRekap();
  }

  function bangun() {
    var kepala = panel.firstElementChild;
    var anak = Array.prototype.slice.call(panel.children, 1);

    var nav = buat('div', 'inline-flex flex-wrap gap-2 mb-5');
    nav.id = 'tools-tab-nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Halaman Pembayaran');
    TAB.forEach(function (t) { nav.appendChild(tombolTab(t[0], t[1], 'tools-tab-', function () { pilihTab(t[0]); })); });

    // Isi lama halaman: dipindah utuh (urutan dan id tetap).
    var pembayaran = buat('div', '');
    pembayaran.id = 'tools-halaman-pembayaran';
    anak.forEach(function (a) { pembayaran.appendChild(a); });

    var realisasi = buat('div', 'hidden');
    realisasi.id = 'tools-halaman-realisasi';
    var subNav = buat('div', 'inline-flex flex-wrap gap-2 mb-4');
    subNav.id = 'realisasi-sub-nav';
    subNav.setAttribute('role', 'group');
    subNav.setAttribute('aria-label', 'Jenis realisasi');
    SUB.forEach(function (s) { subNav.appendChild(tombolTab(s[0], s[1], 'realisasi-sub-', function () { pilihSub(s[0]); })); });
    realisasi.appendChild(subNav);
    var djpm = buat('div', 'hidden');
    djpm.id = 'realisasi-halaman-djpm';
    var isiDjpm = buat('div', 'text-sm text-slate-600');
    isiDjpm.id = 'realisasi-isi-djpm';
    djpm.appendChild(isiDjpm);
    var bpjs = buat('div', 'hidden');
    bpjs.id = 'realisasi-halaman-bpjs';
    var isiBpjs = buat('div', 'text-sm text-slate-600');
    isiBpjs.id = 'realisasi-isi-bpjs';
    bpjs.appendChild(isiBpjs);
    realisasi.appendChild(djpm);
    realisasi.appendChild(bpjs);

    var rekap = buat('div', 'hidden');
    rekap.id = 'tools-halaman-rekap';
    var isiRekap = buat('div', 'text-sm text-slate-600');
    isiRekap.id = 'rekap-isi';
    rekap.appendChild(isiRekap);

    panel.appendChild(nav);
    panel.appendChild(pembayaran);
    panel.appendChild(realisasi);
    panel.appendChild(rekap);
    adaPanelRealisasi = true;

    // Subjudul di kepala halaman mengikuti tab yang dibuka.
    var p = kepala ? kepala.querySelector('p') : null;
    subjudul = p;
    pilihSub(subAktif, true);   // hanya mewarnai; halaman Realisasi dimuat saat tabnya benar-benar dibuka
    pilihTab(tabAktif);
  }

  /** Keluar/ganti akun: isi Realisasi (data bank) dikosongkan dan tampilan kembali ke tab Pembayaran. */
  function kosongkan() {
    if (window.djpmRealisasiDjpm && typeof window.djpmRealisasiDjpm.kosongkan === 'function') window.djpmRealisasiDjpm.kosongkan();
    if (window.djpmRealisasiBpjs && typeof window.djpmRealisasiBpjs.kosongkan === 'function') window.djpmRealisasiBpjs.kosongkan();
    if (window.djpmRekapPembayaran && typeof window.djpmRekapPembayaran.kosongkan === 'function') window.djpmRekapPembayaran.kosongkan();
    tabAktif = 'pembayaran';
    subAktif = 'djpm';
    if (adaPanelRealisasi) { pilihSub('djpm', true); pilihTab('pembayaran'); }
  }

  function pasang() {
    panel = el(ID_PANEL);
    if (!panel || el('tools-tab-nav')) return;
    bangun();
    // Panel dibuka dari tombol menu: bila tab Realisasi yang aktif, segarkan datanya (bagian Pembayaran dimuat oleh app-transaksi.js seperti biasa).
    var terbukaSebelumnya = panelTerbuka();
    new MutationObserver(function () {
      var terbuka = panelTerbuka();
      if (terbuka && !terbukaSebelumnya && peranUtama() && tabAktif === 'realisasi' && subAktif === 'djpm') bukaDjpm();
      if (terbuka && !terbukaSebelumnya && peranUtama() && tabAktif === 'realisasi' && subAktif === 'bpjs') bukaBpjs();
      if (terbuka && !terbukaSebelumnya && peranUtama() && tabAktif === 'rekap') bukaRekap();
      terbukaSebelumnya = terbuka;
    }).observe(panel, { attributes: true, attributeFilter: ['class'] });
    var sidikTerakhir = sidikAkun();
    new MutationObserver(function () {
      var sidik = sidikAkun();
      if (sidik !== sidikTerakhir) { sidikTerakhir = sidik; kosongkan(); }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  pasang();
})();
