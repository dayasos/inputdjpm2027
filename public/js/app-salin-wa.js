// Salin daftar "Berkas Tidak Lengkap" ke WhatsApp (tombol Salin WA Kecamatan / Kemenag; khusus Admin Utama).
//
// Latar (2026-11-29): daftar Kecamatan sudah sekitar 65 ribu karakter sehingga WhatsApp menolak ditempel ("Pesan Terlalu Panjang").
// Maka (1) format dipersingkat: batas waktu yang SERAGAM ditulis sekali di kepala pesan, bukan diulang di setiap data, dan baris
// kelurahan/layanan digabung; (2) bila masih melebihi BATAS_BAGIAN karakter, pesan dibagi menjadi beberapa bagian yang disalin satu per satu
// lewat jendela kecil. Satu data tidak pernah terpotong di antara dua bagian.
//
// Bagian murni (susunBagian, tglIndo) diuji di Node: scripts/uji/salin-wa.test.mjs.
(function (akar) {
  'use strict';

  // WhatsApp menolak pesan sekitar 65 ribu karakter; dibuat jauh di bawahnya supaya aman di WhatsApp Web maupun HP.
  var BATAS_BAGIAN = 32000;
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var GARIS = '━━━━━━━━━━━━━━━';
  var PERHATIAN = '⚠️ *Perhatian:* Mohon perbaikan berkas dilakukan sebelum batas waktu di atas. Apabila hingga batas waktu tersebut berkas ' +
    'belum diperbaiki, sistem akan secara otomatis mengubah status data menjadi *Tidak Memenuhi Syarat*.';

  /** "2026-12-11" -> "Jum'at, 11 Desember 2026" (tanpa jam). Nilai tak dikenali dikembalikan apa adanya; kosong -> "-". */
  function tglIndo(iso) {
    var s = String(iso || '').trim();
    if (!s) return '-';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return s;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(d.getTime()) || d.getDate() !== Number(m[3])) return s;
    return HARI[d.getDay()] + ', ' + String(d.getDate()).padStart(2, '0') + ' ' + BULAN[d.getMonth()] + ' ' + d.getFullYear();
  }
  function batasTeks(iso) { return tglIndo(iso) + ' pukul 23.59 WIB'; }

  function waktuSekarang(d) {
    try {
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }) + ', ' +
        d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
    } catch (_e) { return String(d); }
  }

  /**
   * Susun pesan WhatsApp; kembalikan DAFTAR bagian (satu elemen bila muat). Setiap bagian punya kepala sendiri ("Bagian i dari n"),
   * kelompok yang berlanjut ke bagian berikutnya diberi tanda "(lanjutan)", dan catatan Perhatian hanya di bagian terakhir.
   * opsi: { batas: angka karakter per bagian, sekarang: Date } (untuk uji).
   */
  function susunBagian(data, kelompok, opsi) {
    opsi = opsi || {};
    var batas = Number(opsi.batas) > 0 ? Number(opsi.batas) : BATAS_BAGIAN;
    var untukKemenag = kelompok === 'KEMENAG';
    var daftar = Array.isArray(data) ? data : [];
    var grup = {};
    daftar.forEach(function (d) {
      var kunci = untukKemenag ? (d.layanan || 'TANPA LAYANAN') : (d.kecamatan || 'TANPA KECAMATAN');
      (grup[kunci] = grup[kunci] || []).push(d);
    });
    var namaGrup = Object.keys(grup).sort();
    var batasSemua = daftar.map(function (d) { return String(d.batasWaktu || ''); });
    var seragam = batasSemua.length > 0 && batasSemua[0] !== '' && batasSemua.every(function (b) { return b === batasSemua[0]; });

    function blokData(d, no) {
      var t = no + '. *' + (d.nama || '-') + '* — NIK ' + (d.nik || '-') + '\n';
      t += untukKemenag
        ? '   Kec. ' + (d.kecamatan || '-') + ' · Kel. ' + (d.kelurahan || '-') + '\n'
        : '   Kel. ' + (d.kelurahan || '-') + ' · ' + (d.layanan || '-') + '\n';
      t += '   Alasan: ' + (d.keterangan || '-') + '\n';
      if (!seragam) t += '   ⏰ Batas: ' + (d.batasWaktu ? batasTeks(d.batasWaktu) : '-') + '\n';
      return t + '\n';
    }
    function kepalaGrup(nama, jumlah, lanjutan) {
      return GARIS + '\n📍 *' + String(nama).toUpperCase() + '* (' + jumlah + ' data)' + (lanjutan ? ' _(lanjutan)_' : '') + '\n' + GARIS + '\n\n';
    }
    function kepala(i, n) {
      var t = '📋 *DAFTAR BERKAS TIDAK LENGKAP — LAYANAN ' + (untukKemenag ? 'KEMENAG' : 'KECAMATAN') + '*' + (n > 1 ? ' — Bagian ' + i + ' dari ' + n : '') + '\n';
      t += '_Diperbarui: ' + waktuSekarang(opsi.sekarang instanceof Date ? opsi.sekarang : new Date()) + '_\n';
      t += '_Total: ' + daftar.length + ' data_\n';
      if (seragam) t += '⏰ *Batas perbaikan: ' + batasTeks(batasSemua[0]) + '*\n';
      return t + '\n';
    }
    var penutup = GARIS + '\n' + PERHATIAN;
    var sambung = GARIS + '\n_Bersambung ke bagian berikutnya..._';
    // Cadangan ruang untuk kepala (termasuk "Bagian i dari n") dan penutup, supaya bagian akhir tetap di bawah batas.
    var cadangan = kepala(99, 99).length + Math.max(penutup.length, sambung.length) + 20;

    var badan = [];       // isi tiap bagian (tanpa kepala/penutup)
    var kini = '';
    namaGrup.forEach(function (nama) {
      var list = grup[nama];
      var adaGrupDiBagianIni = false;
      list.forEach(function (d, idx) {
        var blok = blokData(d, idx + 1);
        var kg = adaGrupDiBagianIni ? '' : kepalaGrup(nama, list.length, idx > 0);
        if (kini !== '' && kini.length + kg.length + blok.length + cadangan > batas) {
          badan.push(kini);
          kini = '';
          kg = kepalaGrup(nama, list.length, idx > 0);
        }
        kini += kg + blok;
        adaGrupDiBagianIni = true;
      });
      // Kelompok berikutnya selalu memulai kepala sendiri.
    });
    if (kini !== '' || badan.length === 0) badan.push(kini);

    var n = badan.length;
    return badan.map(function (isi, i) {
      return (kepala(i + 1, n) + isi + (i === n - 1 ? penutup : sambung)).trim();
    });
  }

  /** Banyak data (baris "1. *NAMA*") dalam satu bagian -- untuk label tombol. */
  function hitungData(teks) { return (String(teks).match(/^\d+\. \*/gm) || []).length; }

  // ------------------------------------------------------------------ bagian layar
  function toast(pesan, jenis, durasi) {
    try { if (typeof akar.tampilkanToast === 'function') akar.tampilkanToast(pesan, jenis || 'info', { durasi: durasi || 5000 }); } catch (_e) { /* abaikan */ }
  }
  function salinTeks(teks) {
    if (akar.navigator && akar.navigator.clipboard && akar.navigator.clipboard.writeText) return akar.navigator.clipboard.writeText(teks);
    return Promise.reject(new Error('clipboard tidak tersedia'));
  }
  function salinAtauManual(teks, berhasil) {
    return salinTeks(teks).then(berhasil).catch(function () {
      try { akar.prompt('Browser tidak izinkan salin otomatis. Salin manual teks ini (Ctrl+A lalu Ctrl+C):', teks); } catch (_e) { /* abaikan */ }
    });
  }

  var ID_JENDELA = 'djpm-salin-wa-bagian';
  function tutupJendela() { var j = akar.document.getElementById(ID_JENDELA); if (j && j.parentNode) j.parentNode.removeChild(j); }

  /** Jendela kecil berisi satu tombol Salin per bagian (setiap klik = satu salin, sehingga diizinkan peramban). */
  function tampilkanJendelaBagian(bagian, namaKelompok, total) {
    var dok = akar.document;
    tutupJendela();
    var latar = dok.createElement('div');
    latar.id = ID_JENDELA;
    // role/aria-modal SENGAJA tidak dipasang di sini: modal-a11y.js memasangnya sendiri. Bila sudah ada role, modal-a11y menganggap
    // pop-up ini mengatur ESC sendiri dan tidak menutupnya.
    // Kelas 'fixed inset-0' + id membuat modal-a11y.js mengenalinya sebagai pop-up (ESC menutup lewat tombol "Tutup", fokus dipindah
    // ke dalam, gulir halaman dikunci). z-index 450: di atas pop-up lain (maks 410) tetapi DI BAWAH wadah notifikasi (z 500), supaya
    // notifikasi "Bagian i tersalin" terlihat jelas.
    latar.className = 'fixed inset-0';
    latar.style.cssText = 'position:fixed;inset:0;z-index:450;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px';
    var kotak = dok.createElement('div');
    kotak.style.cssText = 'background:#fff;border-radius:16px;max-width:420px;width:100%;padding:20px;box-shadow:0 20px 40px rgba(0,0,0,.25);font-family:inherit;color:#0f172a';
    var judul = dok.createElement('h3');
    judul.textContent = 'Salin ke WhatsApp — Layanan ' + namaKelompok;
    judul.style.cssText = 'margin:0 0 6px;font-size:1rem;font-weight:700';
    var ket = dok.createElement('p');
    ket.textContent = 'Daftar ini (' + total + ' data) terlalu panjang untuk satu pesan WhatsApp, jadi dibagi menjadi ' + bagian.length +
      ' bagian. Salin dan kirim satu per satu, berurutan.';
    ket.style.cssText = 'margin:0 0 14px;font-size:.85rem;color:#475569;line-height:1.45';
    kotak.appendChild(judul);
    kotak.appendChild(ket);
    bagian.forEach(function (teks, i) {
      var b = dok.createElement('button');
      b.type = 'button';
      var label = 'Salin Bagian ' + (i + 1) + ' (' + hitungData(teks) + ' data)';
      b.textContent = label;
      b.setAttribute('data-bagian', String(i + 1));
      b.style.cssText = 'display:block;width:100%;margin:0 0 8px;padding:10px 12px;border-radius:10px;border:1px solid #16a34a;background:#16a34a;color:#fff;font-weight:700;font-size:.85rem;cursor:pointer;text-align:left';
      b.addEventListener('click', function () {
        salinAtauManual(teks, function () {
          b.textContent = '✓ ' + label + ' — tersalin';
          b.style.background = '#fff';
          b.style.color = '#15803d';
          toast('Bagian ' + (i + 1) + ' dari ' + bagian.length + ' tersalin. Tempel di WhatsApp, lalu salin bagian berikutnya.', 'sukses');
        });
      });
      kotak.appendChild(b);
    });
    var tutup = dok.createElement('button');
    tutup.type = 'button';
    tutup.textContent = 'Tutup';
    tutup.style.cssText = 'display:block;width:100%;margin-top:6px;padding:9px 12px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-weight:600;font-size:.85rem;cursor:pointer';
    tutup.addEventListener('click', tutupJendela);
    kotak.appendChild(tutup);
    latar.appendChild(kotak);
    latar.addEventListener('click', function (e) { if (e.target === latar) tutupJendela(); });
    dok.body.appendChild(latar);
  }

  /** Dipanggil app-transaksi.js setelah data diterima dari server. */
  function salinDaftar(data, kelompok, namaKelompok) {
    var bagian = susunBagian(data, kelompok);
    if (bagian.length === 1) {
      salinAtauManual(bagian[0], function () {
        toast('Tersalin ke clipboard! Layanan ' + namaKelompok + ' (' + data.length + ' data). Buka WhatsApp lalu tempel di chat/grup tujuan.', 'sukses');
      });
      return;
    }
    tampilkanJendelaBagian(bagian, namaKelompok, data.length);
  }

  var api = { BATAS_BAGIAN: BATAS_BAGIAN, tglIndo: tglIndo, susunBagian: susunBagian, hitungData: hitungData, salinDaftar: salinDaftar };
  akar.djpmSalinWa = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
