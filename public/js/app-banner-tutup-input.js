/**
 * public/js/app-banner-tutup-input.js
 * Banner berjalan "informasi penutupan input" untuk petugas penginput (Kecamatan, Kemenag, MUI) -- permintaan user 2026-12-01.
 * Tampil di bawah header sampai waktu tutup (4 Desember 2026 pukul 23.59 WIB) selama periode masih BUKA; hilang sendiri setelah
 * itu atau begitu periode ditutup (layar terkunci; banner merah "Periode Input Telah Ditutup" yang lama mengambil alih).
 * Hanya tampilan: tidak menutup apa pun. Penutupan sebenarnya tetap lewat jadwal di "Jadwal & Pesan Penutupan" (Admin Utama).
 *
 * Dimuat malas oleh app-pesan-periode.js (SKRIP_PETUGAS) untuk peran penginput. Gaya (termasuk animasi) disuntik skrip ini
 * sendiri, sehingga CSS Tailwind tidak perlu dibangun ulang. Pola sama dengan banner koordinat GMM lama (dihapus 2026-12-01); logika
 * "letakkan di bawah banner GMM bila ada" dipertahankan sebagai pengaman saja (tanpa banner itu, banner ini menempel langsung di bawah header).
 *
 * Dipakai sebagai window.djpmBannerTutupInput di browser, dan lewat require() di uji Node (bagian murni).
 */
(function (akar, pabrik) {
  var api = pabrik(akar);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else akar.djpmBannerTutupInput = api;
})(typeof self !== 'undefined' ? self : this, function (akar) {
  'use strict';

  // Waktu tutup yang diumumkan. Jadwal TUTUP di aplikasi harus dipasang Admin Utama pada waktu yang SAMA (dijaga uji hanya untuk teks).
  var WAKTU_TUTUP_ISO = '2026-12-04T23:59:00+07:00';
  var TEKS_BANNER = 'INFORMASI: Periode input data penerima Dana Jasa Pelayanan tahun 2027 DITUTUP pada Jum\'at, 4 Desember 2026 pukul 23.59 WIB. ' +
    'Segera selesaikan input data sebelum batas waktu tersebut. Setelah ditutup, data Berkas Tidak Lengkap masih dapat diperbaiki sampai ' +
    'Jum\'at, 11 Desember 2026 pukul 23.59 WIB.';

  var ID_BANNER = 'bti-banner';
  var ID_GAYA = 'bti-gaya';
  var ID_BANNER_GMM = 'pk-banner';
  var KECEPATAN_PX_PER_DETIK = 55;
  var DURASI_MIN = 14, DURASI_MAKS = 75;
  var PERIKSA_BERKALA_MS = 2000;

  function rapi(teks) { return String(teks == null ? '' : teks).replace(/\s+/g, ' ').trim().toUpperCase(); }

  /** Peran penginput: semua akun yang masuk kecuali Admin Utama dan tim Verifikator. */
  function peranPenginput(peran) {
    var p = rapi(peran);
    return !!p && p !== 'UTAMA' && p !== 'VERIFIKATOR';
  }

  /**
   * Tampil bila: sesi petugas penginput, periode masih BUKA di layar, dan sekarang sebelum waktu tutup.
   * `jadwalTutupISO` (opsional): jadwal TUTUP yang terpasang di aplikasi. Bila ada dan BERBEDA dari waktu yang diumumkan banner
   * (mis. penutupan diundur), banner disembunyikan agar tidak menyebar waktu yang salah; hitung mundur bawaan (dari jadwal) tetap tampil.
   */
  function perluTampil(pengguna, sekarangMs, ditutup, jadwalTutupISO) {
    if (!pengguna || !pengguna.token || !peranPenginput(pengguna.role)) return false;
    if (ditutup) return false;
    if (jadwalTutupISO) {
      var j = Date.parse(jadwalTutupISO);
      if (!isNaN(j) && j !== Date.parse(WAKTU_TUTUP_ISO)) return false;
    }
    return sekarangMs < Date.parse(WAKTU_TUTUP_ISO);
  }

  var api = {
    WAKTU_TUTUP_ISO: WAKTU_TUTUP_ISO,
    TEKS_BANNER: TEKS_BANNER,
    peranPenginput: peranPenginput,
    perluTampil: perluTampil,
    selaraskan: function () { /* diganti di browser */ }
  };

  var dok = akar && akar.document;
  if (!dok || !dok.createElement) return api;     // Node (uji): hanya bagian murni

  var CSS =
    // Menempel di bawah header saat digulir; "top" diisi skrip. Lapisan 44: di bawah banner GMM (45), header (50), dan semua jendela.
    '.bti-banner{display:flex;align-items:center;gap:8px;position:sticky;top:0;z-index:44;background:#fef2f2;border-bottom:1px solid #fca5a5;color:#7f1d1d;' +
    'padding:6px 12px;font-size:12px;line-height:1.4;font-weight:600}' +
    '.bti-banner:focus-visible{outline:2px solid #dc2626;outline-offset:-2px}' +
    '.bti-ikon{flex:none;width:18px;height:18px;color:#dc2626}' +
    '.bti-jendela{flex:1;min-width:0;overflow:hidden;white-space:nowrap}' +
    '.bti-jalur{display:inline-flex;white-space:nowrap;will-change:transform;animation:bti-geser var(--bti-durasi,30s) linear infinite}' +
    '.bti-teks{display:inline-block;padding-right:56px}' +
    '.bti-banner:hover .bti-jalur{animation-play-state:paused}' +
    '.bti-banner:focus-within .bti-jalur{animation-play-state:paused}' +
    '.bti-banner.bti-jeda .bti-jalur{animation-play-state:paused}' +
    '@keyframes bti-geser{from{transform:translateX(0)}to{transform:translateX(var(--bti-geser,-50%))}}' +
    '@media (prefers-reduced-motion:reduce){' +
    '.bti-jalur{animation:none;display:block;white-space:normal}.bti-jendela{white-space:normal}' +
    '.bti-teks{display:block;padding-right:0}.bti-teks + .bti-teks{display:none}}';

  function pasangGaya() {
    if (dok.getElementById(ID_GAYA)) return;
    var s = dok.createElement('style');
    s.id = ID_GAYA;
    s.appendChild(dok.createTextNode(CSS));
    (dok.head || dok.documentElement).appendChild(s);
  }

  var timerLepasSentuh = null;

  /** Salinan teks secukupnya agar gerak tidak putus di layar selebar apa pun; geseran = tepat satu salinan. */
  function susunSalinan() {
    var b = dok.getElementById(ID_BANNER);
    if (!b) return;
    var jalur = b.querySelector('.bti-jalur'), jendela = b.querySelector('.bti-jendela');
    var pertama = jalur && jalur.querySelector('.bti-teks');
    if (!jalur || !jendela || !pertama) return;
    var lebar = pertama.offsetWidth;
    var lebarJendela = jendela.clientWidth;
    if (!lebar || !lebarJendela) return;
    var perlu = Math.max(2, Math.ceil(lebarJendela / lebar) + 1);
    if (jalur.querySelectorAll('.bti-teks').length !== perlu) {
      while (jalur.children.length > 1) jalur.removeChild(jalur.lastChild);
      for (var i = 1; i < perlu; i++) {
        var salinan = dok.createElement('span');
        salinan.className = 'bti-teks';
        salinan.setAttribute('aria-hidden', 'true');
        salinan.textContent = TEKS_BANNER;
        jalur.appendChild(salinan);
      }
    }
    b.style.setProperty('--bti-geser', (-lebar) + 'px');
    var detik = Math.min(DURASI_MAKS, Math.max(DURASI_MIN, Math.round(lebar / KECEPATAN_PX_PER_DETIK)));
    b.style.setProperty('--bti-durasi', detik + 's');
  }

  /** Letakkan tepat di bawah header (dan di bawah banner GMM bila ada). Diukur ulang karena tinggi keduanya berubah-ubah. */
  function selarasPosisi() {
    var b = dok.getElementById(ID_BANNER);
    var header = dok.querySelector('header');
    if (!b || !header) return;
    var gmm = dok.getElementById(ID_BANNER_GMM);
    // Urutan DOM: header -> [banner GMM] -> banner ini (banner GMM disisipkan tepat sesudah header, jadi bisa muncul belakangan).
    var sebelum = gmm && gmm.parentNode === header.parentNode ? gmm : header;
    if (b.previousSibling !== sebelum && sebelum.parentNode) sebelum.parentNode.insertBefore(b, sebelum.nextSibling);
    var atas = Math.ceil(header.getBoundingClientRect().height) + (sebelum === gmm ? Math.ceil(gmm.getBoundingClientRect().height) : 0);
    atas = Math.max(0, atas - 1);
    if (b.style.top !== atas + 'px') b.style.top = atas + 'px';
  }

  function pasangBanner() {
    if (dok.getElementById(ID_BANNER)) return;
    var header = dok.querySelector('header');
    if (!header || !header.parentNode) return;
    var b = dok.createElement('div');
    b.id = ID_BANNER;
    b.className = 'bti-banner';
    b.setAttribute('role', 'note');
    b.setAttribute('aria-label', 'Informasi penutupan periode input');
    b.setAttribute('tabindex', '0');
    b.innerHTML =
      '<svg class="bti-ikon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
      '<path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>' +
      '<div class="bti-jendela"><div class="bti-jalur"><span class="bti-teks"></span></div></div>';
    b.querySelector('.bti-teks').textContent = TEKS_BANNER;
    b.addEventListener('touchstart', function () { clearTimeout(timerLepasSentuh); b.classList.add('bti-jeda'); }, { passive: true });
    var lepas = function () { clearTimeout(timerLepasSentuh); timerLepasSentuh = setTimeout(function () { b.classList.remove('bti-jeda'); }, 2500); };
    b.addEventListener('touchend', lepas, { passive: true });
    b.addEventListener('touchcancel', lepas, { passive: true });
    header.parentNode.insertBefore(b, header.nextSibling);
    selarasPosisi();
    susunSalinan();
  }

  function bersihkan() {
    clearTimeout(timerLepasSentuh);
    var e = dok.getElementById(ID_BANNER);
    if (e && e.parentNode) e.parentNode.removeChild(e);
  }

  /** Selaraskan dengan sesi & status periode sekarang (logout tidak memuat ulang halaman; periode bisa ditutup tanpa muat ulang). */
  function selaraskan() {
    var pengguna = (typeof dataPengguna !== 'undefined') ? dataPengguna : null;
    var ditutup = (typeof inputDitutupGlobal !== 'undefined') && !!inputDitutupGlobal;
    // Jam server dari app-pesan-periode.js (selalu termuat sebelum skrip ini); jam perangkat hanya cadangan.
    var w = akar.djpmWaktu || {};
    var sekarang = typeof w.sekarang === 'function' ? w.sekarang() : Date.now();
    var jadwal = typeof w.jadwalTutupISO === 'function' ? w.jadwalTutupISO() : '';
    if (perluTampil(pengguna, sekarang, ditutup, jadwal)) {
      pasangGaya();
      pasangBanner();
      selarasPosisi();
      susunSalinan();
    } else {
      bersihkan();
    }
  }
  api.selaraskan = selaraskan;

  if (typeof akar.terapkanHakAkses === 'function' && !akar.terapkanHakAkses.__djpmBannerTutupInput) {
    var asli = akar.terapkanHakAkses;
    var bungkus = function () {
      var hasil = asli.apply(this, arguments);
      try { selaraskan(); } catch (_e) { /* banner bersifat tambahan */ }
      return hasil;
    };
    bungkus.__djpmBannerTutupInput = true;
    for (var nama in asli) { if (Object.prototype.hasOwnProperty.call(asli, nama)) bungkus[nama] = asli[nama]; }
    akar.terapkanHakAkses = bungkus;
  }

  // Pengaman berkala: ganti akun tanpa muat ulang, waktu tutup terlewati, banner GMM muncul belakangan, tinggi header berubah.
  setInterval(function () { try { selaraskan(); } catch (_e) { /* abaikan */ } }, PERIKSA_BERKALA_MS);
  var timerUkur = null;
  akar.addEventListener('resize', function () { selarasPosisi(); clearTimeout(timerUkur); timerUkur = setTimeout(susunSalinan, 250); });
  if (dok.fonts && dok.fonts.ready) dok.fonts.ready.then(function () { selarasPosisi(); susunSalinan(); });

  selaraskan();
  return api;
});
