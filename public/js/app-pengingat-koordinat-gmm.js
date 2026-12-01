/**
 * public/js/app-pengingat-koordinat-gmm.js
 * Pengingat koordinat lokasi untuk petugas Guru Maghrib Mengaji (GMM). Rencana: plans/plan-pengingat-koordinat-gmm.md
 *
 * Latar: koordinat dipakai aplikasi monitoring kegiatan GMM. Koordinat yang salah/perkiraan membuat guru tidak ditemukan saat
 * monitoring dan dapat masuk data monev. Pengingat (hanya tampilan; tidak mengubah/menolak data apa pun):
 *   Kotak "PENTING: Koordinat Lokasi" di bagian foto plank formulir input (wadah #wrapper-foto-plank, yang memang hanya tampil
 *   untuk layanan GMM).
 * Banner berjalan permanen di bawah header DIHAPUS atas permintaan user 2026-12-01 (sisa elemen lama dibuang bila masih ada).
 *
 * Dimuat malas oleh app-pesan-periode.js (SKRIP_PER_PERAN) hanya untuk peran GURU MAGHRIB MENGAJI, dan tetap memeriksa peran
 * di dalam skrip. Logout aplikasi TIDAK memuat ulang halaman, jadi elemen yang disuntik dibuang bila peran/sesi berganti.
 * Gaya disuntik skrip ini sendiri, sehingga CSS Tailwind tidak perlu dibangun ulang.
 *
 * Dipakai sebagai window.djpmPengingatKoordinat di browser, dan lewat require() di uji Node (bagian murni: teks + penentuan sasaran).
 */
(function (akar, pabrik) {
  var api = pabrik(akar);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else akar.djpmPengingatKoordinat = api;
})(typeof self !== 'undefined' ? self : this, function (akar) {
  'use strict';

  var PERAN_SASARAN = 'GURU MAGHRIB MENGAJI';
  var JUDUL_FORMULIR = 'PENTING: Koordinat Lokasi.';
  var ISI_FORMULIR = 'Koordinat dipakai Tim Monitoring untuk menemukan lokasi guru. Koordinat yang salah atau hanya perkiraan membuat guru ' +
    'dianggap tidak ditemukan saat monitoring dan dapat berdampak pada pembayaran Dana Jasa yang bersangkutan.';
  // Penyebaran informasi Cek Status ke guru (permintaan user 2026-11-08): petugas diminta memberi tahu guru.
  var ALAMAT_CEK_STATUS = 'djpmkotamedan.web.id/cek-status';
  var INFO_FORMULIR = 'Informasikan kepada guru bahwa titik lokasinya dapat diperiksa sendiri di halaman Cek Status:';

  var ID_BANNER_LAMA = 'pk-banner';   // banner berjalan yang sudah dihapus: hanya untuk membuang sisa elemen
  var ID_KOTAK = 'pk-kotak-formulir';
  var ID_GAYA = 'pk-gaya';
  var ID_WADAH_FOTO_PLANK = 'wrapper-foto-plank';
  var PERIKSA_BERKALA_MS = 2000;

  function rapi(teks) { return String(teks == null ? '' : teks).replace(/\s+/g, ' ').trim().toUpperCase(); }

  /** Peran sasaran: hanya akun GURU MAGHRIB MENGAJI (huruf besar/kecil dan spasi tambahan diabaikan). */
  function peranSasaran(peran) { return rapi(peran) === PERAN_SASARAN; }

  /** Pengingat dipasang hanya untuk sesi yang masuk (ada token) dengan peran sasaran. */
  function perluDipasang(pengguna) {
    return !!pengguna && !!pengguna.token && peranSasaran(pengguna.role);
  }

  var api = {
    PERAN_SASARAN: PERAN_SASARAN,
    JUDUL_FORMULIR: JUDUL_FORMULIR,
    ISI_FORMULIR: ISI_FORMULIR,
    INFO_FORMULIR: INFO_FORMULIR,
    ALAMAT_CEK_STATUS: ALAMAT_CEK_STATUS,
    peranSasaran: peranSasaran,
    perluDipasang: perluDipasang,
    selaraskan: function () { /* diganti di browser */ }
  };

  var dok = akar && akar.document;
  if (!dok || !dok.createElement) return api;     // Node (uji): hanya bagian murni

  // ---------------------------------------------------------------------------------------------
  // Gaya
  // ---------------------------------------------------------------------------------------------
  var CSS =
    '.pk-kotak{margin-bottom:10px;padding:8px 10px;border:1px solid #f59e0b;border-left-width:4px;background:#fef3c7;color:#78350f;' +
    'border-radius:8px;font-size:12px;line-height:1.45}' +
    '.pk-kotak strong{font-weight:800}' +
    '.pk-info{display:block;margin-top:6px}' +
    '.pk-kotak a{color:#92400e;font-weight:700;text-decoration:underline;display:inline-block;max-width:100%;overflow-wrap:anywhere}';

  function pasangGaya() {
    if (dok.getElementById(ID_GAYA)) return;
    var s = dok.createElement('style');
    s.id = ID_GAYA;
    s.appendChild(dok.createTextNode(CSS));
    (dok.head || dok.documentElement).appendChild(s);
  }

  // ---------------------------------------------------------------------------------------------
  // Kotak peringatan di formulir (foto plank)
  // ---------------------------------------------------------------------------------------------
  function pasangKotak() {
    if (dok.getElementById(ID_KOTAK)) return;
    var wadah = dok.getElementById(ID_WADAH_FOTO_PLANK);
    if (!wadah) return;
    var k = dok.createElement('div');
    k.id = ID_KOTAK;
    k.className = 'pk-kotak';
    k.setAttribute('role', 'note');
    var judul = dok.createElement('strong');
    judul.textContent = JUDUL_FORMULIR;
    k.appendChild(judul);
    k.appendChild(dok.createTextNode(' ' + ISI_FORMULIR));
    // Ajakan memberi tahu guru + tautan ke halaman Cek Status (tab baru; halaman itu terpisah dari aplikasi petugas).
    var info = dok.createElement('span');
    info.className = 'pk-info';
    info.appendChild(dok.createTextNode(INFO_FORMULIR + ' '));
    var tautan = dok.createElement('a');
    tautan.href = '/cek-status';
    tautan.target = '_blank';
    tautan.rel = 'noopener noreferrer';
    tautan.textContent = ALAMAT_CEK_STATUS;
    info.appendChild(tautan);
    k.appendChild(info);
    wadah.insertBefore(k, wadah.firstChild);
  }

  function buang(id) {
    var e = dok.getElementById(id);
    if (e && e.parentNode) e.parentNode.removeChild(e);
  }

  /** Selaraskan tampilan dengan sesi sekarang: pasang untuk peran GMM, buang untuk selainnya (logout tidak memuat ulang halaman). */
  function selaraskan() {
    buang(ID_BANNER_LAMA);   // banner berjalan lama (sudah dihapus) tidak boleh tersisa
    var pengguna = (typeof dataPengguna !== 'undefined') ? dataPengguna : null;
    if (perluDipasang(pengguna)) {
      pasangGaya();
      pasangKotak();
    } else {
      buang(ID_KOTAK);
    }
  }
  api.selaraskan = selaraskan;

  // Setiap kali hak akses diterapkan (login, pulihkan sesi, penyegaran) -> selaraskan.
  if (typeof akar.terapkanHakAkses === 'function' && !akar.terapkanHakAkses.__djpmPengingatKoordinat) {
    var asli = akar.terapkanHakAkses;
    var bungkus = function () {
      var hasil = asli.apply(this, arguments);
      try { selaraskan(); } catch (_e) { /* pengingat bersifat tambahan */ }
      return hasil;
    };
    bungkus.__djpmPengingatKoordinat = true;
    // Salinan penanda dari pembungkus lain (app-pesan-periode.js) dipertahankan.
    for (var nama in asli) { if (Object.prototype.hasOwnProperty.call(asli, nama)) bungkus[nama] = asli[nama]; }
    akar.terapkanHakAkses = bungkus;
  }

  // Pengaman: keluar-masuk akun tanpa muat ulang, atau elemen yang terhapus oleh pengaturan ulang formulir.
  setInterval(function () { try { selaraskan(); } catch (_e) { /* abaikan */ } }, PERIKSA_BERKALA_MS);

  selaraskan();
  return api;
});
