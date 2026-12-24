// Retur & Kematian > Lapor Kematian & Tidak Aktif (Admin Utama, Kecamatan, Kemenag; MUI dan Verifikator tidak).
// Rencana: plans/plan-lapor-kematian.md (Tahap 4). Server: supabase/functions/api/domains/laporKematian.ts (5 aksi).
// Dimuat saat tab ini pertama kali dibuka (app-retur-kematian.js). Semua aturan ditegakkan di SERVER; layar hanya kenyamanan.
// Semua teks dari server ditulis lewat textContent (bukan HTML). Dokumen pendukung (1 berkas, JPG/PNG/PDF, maks. 2 MB) dikecilkan/diubah ke
// JPG di browser lalu dikirim sebagai base64 lewat satu aksi simpanLaporKematian. File Excel daftar laporan DISUSUN DI BROWSER (exceljs),
// bukan di server (pelajaran HTTP 546 di Pembayaran).
(function (global) {
  'use strict';

  var MAKS_BYTE = 2 * 1024 * 1024;   // sama dengan server dan skrip Drive
  var MAKS_TAMPIL = 200;             // baris tabel yang digambar sekaligus
  var MIN_ALASAN = 10;               // sama dengan server (Aktifkan Kembali)
  var MIN_KETERANGAN_LAINNYA = 5;    // sama dengan server (status LAINNYA)
  var MIN_CARI = 3;                  // pencarian daftar: minimal 3 huruf (server mengabaikan yang lebih pendek)
  var BATAS_GAMBAR = 400 * 1024;     // JPG/PNG di bawah ini dikirim apa adanya
  var VERSI_PUSTAKA = '440';
  var BATAS_PUSTAKA_MS = 60000;
  var MIME_GAMBAR = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  var EKSTENSI_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' };
  var MIME_LANGSUNG = ['image/jpeg', 'image/png', 'application/pdf'];   // boleh dikirim tanpa diubah (K5)

  var el = {};              // elemen layar
  var tokenDipakai = '';    // token sesi saat layar dibangun: ganti akun = bangun ulang
  var konteks = null;       // { tahun, utama, hariIni, status:[{kode,khususUtama,wajibKeterangan}], profil }
  var daftar = null;        // laporan dari server
  var terpotong = false;
  var kataDimuat = '';      // kata pencarian milik daftar yang sedang tampil (bukan isi kolom saat ini)
  var BATAS_DAFTAR = 2000;  // sama dengan BATAS_TAMPIL di server
  var urutanKonteks = 0, urutanDaftar = 0, urutanPeriksa = 0;
  var formAktif = null;     // { sumber, berkas:{DOKUMEN}, memproses, nomor, mengirim, kontrol, urlPratinjau }
  var aktifAktif = null;    // { l, mengirim, kartu, alasan, ... } kartu Aktifkan Kembali
  var waktuCari = null;
  var mengunduh = false;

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
  var UTAMA = 'bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50 disabled:cursor-not-allowed';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed';
  var BAHAYA = 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200';
  // Bingkai kolom isian = warna tab Lapor Kematian & Tidak Aktif (oranye; lihat TAB_DALAM di app-retur-kematian.js).
  var KOTAK = 'w-full px-3 py-2 border-2 border-orange-400 rounded-lg text-sm bg-white hover:border-orange-500 focus:ring-2 focus:ring-orange-200 focus:border-orange-600 outline-none';

  function server(aksi, args) {
    return new Promise(function (resolve, reject) {
      var run = global.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      run[aksi].apply(run, [dataPengguna.token].concat(args || []));
    });
  }
  function toast(pesan, jenis) { tampilkanToast(pesan, jenis); }
  var galatTerakhir = { pesan: '', waktu: 0 };
  function toastGalat(e) {
    var pesan = typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e);
    var kini = Date.now();
    if (pesan === galatTerakhir.pesan && kini - galatTerakhir.waktu < 2000) return;
    galatTerakhir = { pesan: pesan, waktu: kini };
    toast(pesan, 'gagal');
  }
  function pesanGalat(e) { return typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e); }
  function adalahUtama() { return !!(dataPengguna && dataPengguna.role === 'UTAMA'); }

  function samarkanNik(nik) {
    var n = String(nik || '');
    return n.length === 16 ? n.slice(0, 4) + '********' + n.slice(-4) : n;
  }
  function ukuranTeks(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function lencana(teks, kelas) { return buat('span', 'inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ' + kelas, teks); }
  function ddmmyyyy(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(8, 10) + '-' + iso.slice(5, 7) + '-' + iso.slice(0, 4) : String(iso || ''); }
  // Sama dengan statusAktif di server: mengandung AKTIF dan tidak mengandung TIDAK.
  function statusAktif(s) { var u = String(s || '').toUpperCase(); return u.indexOf('AKTIF') >= 0 && u.indexOf('TIDAK') < 0; }
  function statusDari(kode) {
    var l = (konteks && konteks.status) || [];
    for (var i = 0; i < l.length; i++) if (l[i].kode === kode) return l[i];
    return null;
  }

  // ---------------------------------------------------------------- kerangka layar
  function bangun(wadah) {
    wadah.textContent = '';
    el = { wadah: wadah };
    var akar = buat('div', 'space-y-5');
    el.akar = akar;

    var baris1 = buat('div', 'flex flex-wrap items-center gap-3');
    el.segarkan = tombol('Muat ulang', GARIS, function () { muatKonteks(true); });
    el.segarkan.id = 'kematian-segarkan';
    baris1.appendChild(el.segarkan);
    el.reset = tombol('Reset', GARIS, resetHalaman);
    el.reset.id = 'kematian-reset';
    el.reset.title = 'Kosongkan kolom Cari NIK, pencarian, dan formulir yang terbuka. Laporan yang sudah dikirim tidak berubah.';
    baris1.appendChild(el.reset);
    akar.appendChild(baris1);

    el.pesanUtama = buat('p', 'hidden text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3');
    el.pesanUtama.id = 'kematian-pesan';
    akar.appendChild(el.pesanUtama);

    el.isi = buat('div', 'space-y-5');
    akar.appendChild(el.isi);

    // Cari NIK
    var cari = buat('div', 'bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2');
    cari.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Cari NIK'));
    cari.appendChild(buat('p', 'text-xs text-slate-500', 'Ketik NIK 16 digit penerima yang meninggal dunia atau tidak aktif lagi. Status penerima akan langsung berubah setelah laporan dikirim.'));
    var baris = buat('div', 'flex flex-wrap gap-2');
    el.nik = buat('input', KOTAK + ' !w-auto flex-1 min-w-[220px]');
    el.nik.id = 'kematian-nik'; el.nik.type = 'text'; el.nik.inputMode = 'numeric'; el.nik.maxLength = 20; el.nik.autocomplete = 'off';
    el.nik.placeholder = 'NIK 16 digit';
    el.nik.setAttribute('aria-label', 'NIK penerima');
    el.nik.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); periksaNik(); } });
    el.periksa = tombol('Periksa', UTAMA, periksaNik);
    el.periksa.id = 'kematian-periksa';
    baris.appendChild(el.nik); baris.appendChild(el.periksa);
    cari.appendChild(baris);
    el.hasilPeriksa = buat('div', 'hidden text-sm rounded-lg p-3 border');
    el.hasilPeriksa.id = 'kematian-hasil-periksa';
    el.hasilPeriksa.setAttribute('role', 'status');
    cari.appendChild(el.hasilPeriksa);
    el.isi.appendChild(cari);

    // Info sesudah laporan tersimpan (diisi saat berhasil)
    el.infoSesudah = buat('div', 'hidden');
    el.infoSesudah.id = 'kematian-info-sesudah';
    el.isi.appendChild(el.infoSesudah);

    // Formulir (diisi saat dibuka)
    el.formWadah = buat('div', 'hidden');
    el.formWadah.id = 'kematian-form-wadah';
    el.isi.appendChild(el.formWadah);

    // Daftar laporan
    var bagian = buat('div', 'space-y-2');
    bagian.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Laporan Status Penerima'));
    var alat = buat('div', 'flex flex-wrap items-center gap-3');
    el.cari = buat('input', KOTAK + ' !w-auto flex-1 min-w-[200px]');
    el.cari.id = 'kematian-cari'; el.cari.type = 'search'; el.cari.placeholder = 'Cari nama / NIK (minimal ' + MIN_CARI + ' huruf)'; el.cari.setAttribute('aria-label', 'Cari di daftar laporan');
    el.cari.addEventListener('input', jadwalkanCari);
    el.cari.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); cariSekarang(); } });
    el.unduh = tombol('Unduh Excel', GARIS, unduhExcel);
    el.unduh.id = 'kematian-unduh';
    el.unduh.title = 'Mengunduh daftar yang sedang tampil (mengikuti pencarian).';
    alat.appendChild(el.cari); alat.appendChild(el.unduh);
    bagian.appendChild(alat);
    el.ringkas = buat('p', 'text-xs text-slate-500');
    el.ringkas.id = 'kematian-ringkas';
    bagian.appendChild(el.ringkas);
    el.tabel = buat('div', 'overflow-x-auto rounded-lg border border-slate-200');
    el.tabel.id = 'kematian-tabel';
    bagian.appendChild(el.tabel);
    el.isi.appendChild(bagian);

    // Kartu Aktifkan Kembali (Admin Utama) -- di BAWAH daftar laporan (permintaan user 2026-12-23)
    el.aktifWadah = buat('div', 'hidden');
    el.aktifWadah.id = 'kematian-aktif-wadah';
    el.isi.appendChild(el.aktifWadah);

    wadah.appendChild(akar);
  }

  function pesanUtama(teks) {
    el.pesanUtama.textContent = teks || '';
    el.pesanUtama.classList.toggle('hidden', !teks);
  }

  // ---------------------------------------------------------------- memuat data
  function muatKonteks(paksa) {
    var nomor = ++urutanKonteks;
    if (paksa) { setTombolMemuat(el.segarkan, 'Memuat...'); el.tabel.textContent = ''; el.tabel.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Memuat...')); }
    else el.segarkan.disabled = true;
    return server('getKonteksLaporKematian', []).then(function (res) {
      if (nomor !== urutanKonteks) return;
      pulihkanTombol(el.segarkan);
      if (!res || !res.sukses) { el.isi.classList.add('hidden'); pesanUtama((res && res.pesan) || 'Gagal memuat Lapor Kematian & Tidak Aktif.'); return; }
      konteks = res;
      pesanUtama('');
      el.isi.classList.remove('hidden');
      return muatDaftar().then(function () {
        if (!paksa || nomor !== urutanKonteks || !daftar) return;
        toast('Data diperbarui: ' + daftar.length + ' laporan.', 'sukses');
      });
    }).catch(function (e) {
      if (nomor !== urutanKonteks) return;
      pulihkanTombol(el.segarkan);
      if (paksa) { el.tabel.textContent = ''; el.tabel.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Gagal memuat laporan. Klik "Muat ulang".')); }
      pesanUtama('Gagal memuat Lapor Kematian & Tidak Aktif. Periksa koneksi, lalu klik "Muat ulang".');
      if (paksa) toastGalat(e);
    });
  }

  function kataCari() {
    var k = String((el.cari && el.cari.value) || '').trim();
    return k.length >= MIN_CARI ? k : '';
  }

  function muatDaftar() {
    if (!el.akar) return Promise.resolve();
    var nomor = ++urutanDaftar;
    var kata = kataCari();
    el.ringkas.textContent = 'Memuat...';
    return server('daftarLaporKematian', [kata]).then(function (res) {
      if (nomor !== urutanDaftar) return;
      if (!res || !res.sukses) { daftar = null; terpotong = false; el.tabel.textContent = ''; el.ringkas.textContent = (res && res.pesan) || 'Gagal memuat laporan.'; return; }
      daftar = res.daftar || [];
      terpotong = !!res.terpotong;
      kataDimuat = kata;
      gambarDaftar();
    }).catch(function (e) {
      if (nomor !== urutanDaftar) return;
      daftar = null; el.tabel.textContent = '';
      el.ringkas.textContent = 'Gagal memuat laporan. Klik "Muat ulang".';
      toastGalat(e);
    });
  }

  function jadwalkanCari() {
    clearTimeout(waktuCari);
    var k = String(el.cari.value || '').trim();
    if (k.length > 0 && k.length < MIN_CARI) { el.ringkas.textContent = 'Ketik minimal ' + MIN_CARI + ' huruf untuk mencari.'; return; }
    waktuCari = setTimeout(muatDaftar, 450);
  }
  function cariSekarang() { clearTimeout(waktuCari); var k = String(el.cari.value || '').trim(); if (k.length === 0 || k.length >= MIN_CARI) muatDaftar(); }

  // ---------------------------------------------------------------- tabel
  function bangunTabel(judul) {
    var tabel = buat('table', 'w-full text-left border-collapse bg-white');
    var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
    judul.forEach(function (j) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap', j)); });
    var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
    var badan = buat('tbody', 'text-sm text-slate-700 divide-y divide-slate-100');
    tabel.appendChild(badan);
    return { tabel: tabel, badan: badan };
  }
  function sel(tr, isi, kelas) {
    var td = buat('td', 'px-3 py-2 ' + (kelas || 'whitespace-nowrap'));
    if (typeof isi === 'string' || typeof isi === 'number') td.textContent = String(isi); else if (isi) td.appendChild(isi);
    tr.appendChild(td);
    return td;
  }
  function tautanDrive(url, teks) {
    if (typeof url !== 'string' || url.indexOf('https://drive.google.com/') !== 0) return null;
    var a = buat('a', 'text-orange-700 underline mr-2', teks);
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }

  function gambarDaftar() {
    el.tabel.textContent = '';
    if (!daftar) return;
    var cari = kataDimuat;
    var ringkas = daftar.length + ' laporan' + (cari ? ' untuk pencarian "' + cari + '"' : '') + ' pada akses Anda.';
    if (daftar.length > MAKS_TAMPIL) ringkas += ' Tabel menampilkan ' + MAKS_TAMPIL + ' terbaru (Excel memuat semua ' + daftar.length + '); gunakan pencarian untuk mempersempit.';
    if (terpotong) ringkas += ' PERHATIAN: laporan lebih dari ' + BATAS_DAFTAR + '; daftar dan Excel hanya memuat ' + BATAS_DAFTAR + ' terbaru. Gunakan pencarian.';
    el.ringkas.textContent = ringkas;
    if (!mengunduh) el.unduh.disabled = daftar.length === 0;   // jangan membuka tombol yang sedang menyusun Excel
    if (daftar.length === 0) {
      el.tabel.appendChild(buat('p', 'p-3 text-xs text-slate-500', cari ? 'Tidak ada laporan yang cocok dengan pencarian.' : 'Belum ada laporan status penerima.'));
      return;
    }
    var utama = adalahUtama();
    var judul = ['Tanggal', 'Penerima', 'Status', 'Pelapor', 'Dicatat'].concat(utama ? ['Dokumen', 'Aksi'] : []);
    var t = bangunTabel(judul);
    daftar.slice(0, MAKS_TAMPIL).forEach(function (l) {
      var tr = buat('tr');
      sel(tr, l.tanggal);
      var penerima = buat('div');
      penerima.appendChild(buat('div', 'font-semibold', l.nama));
      penerima.appendChild(buat('div', 'text-xs text-slate-500', samarkanNik(l.nik) + ' · ' + l.layanan));
      penerima.appendChild(buat('div', 'text-xs text-slate-500', (l.kecamatan || '-') + ' / ' + (l.kelurahan || '-')));
      if (l.jenis === 'NONAKTIF' && l.statusKini && statusAktif(l.statusKini)) penerima.appendChild(buat('div', 'text-xs text-emerald-700 font-semibold', 'Kini sudah AKTIF kembali'));
      sel(tr, penerima);
      var status = buat('div');
      if (l.jenis === 'AKTIVASI') status.appendChild(lencana('AKTIF KEMBALI', 'bg-emerald-100 text-emerald-800'));
      else status.appendChild(lencana(l.status, 'bg-rose-100 text-rose-800'));
      if (l.statusSebelum) status.appendChild(buat('div', 'text-[11px] text-slate-500 mt-1', 'Sebelumnya: ' + l.statusSebelum));
      if (l.keterangan) status.appendChild(buat('div', 'text-[11px] text-slate-600 mt-1 max-w-[260px] whitespace-normal break-words', l.keterangan));
      sel(tr, status, 'whitespace-nowrap align-top');
      var pel = buat('div');
      pel.appendChild(buat('div', null, l.pelapor));
      if (l.jabatan) pel.appendChild(buat('div', 'text-xs text-slate-500', l.jabatan));
      sel(tr, pel);
      sel(tr, l.dicatat);
      if (utama) {
        var td = sel(tr, '');
        var a = tautanDrive(l.dokumen, 'Dokumen');
        if (a) td.appendChild(a);
        var aksi = l.bolehAktifkan ? tombol('Aktifkan Kembali', BAHAYA + ' !py-1 !min-h-[32px]', function () { bukaAktifkan(l); }) : '';
        sel(tr, aksi);
      }
      t.badan.appendChild(tr);
    });
    el.tabel.appendChild(t.tabel);
  }

  // ---------------------------------------------------------------- Cari NIK
  var GAYA_HASIL = {
    info: ['bg-sky-50', 'border-sky-200', 'text-sky-800'],
    peringatan: ['bg-amber-50', 'border-amber-200', 'text-amber-900'],
    galat: ['bg-rose-50', 'border-rose-200', 'text-rose-800'],
    sukses: ['bg-emerald-50', 'border-emerald-200', 'text-emerald-800']
  };
  function hasilPeriksa(teks, jenis) {
    var h = el.hasilPeriksa;
    h.textContent = teks || '';
    h.classList.toggle('hidden', !teks);
    Object.keys(GAYA_HASIL).forEach(function (j) { GAYA_HASIL[j].forEach(function (k) { h.classList.remove(k); }); });
    GAYA_HASIL[jenis || 'info'].forEach(function (k) { h.classList.add(k); });
  }

  function periksaNik() {
    var nik = String(el.nik.value || '').replace(/\s+/g, '');
    if (!/^[0-9]{16}$/.test(nik)) { hasilPeriksa('NIK harus 16 digit angka.', 'galat'); el.nik.focus(); return; }
    if (formAktif && formAktif.mengirim) { toast('Laporan sedang dikirim. Tunggu sampai selesai.', 'peringatan'); return; }
    var nomor = ++urutanPeriksa;
    setTombolMemuat(el.periksa, 'Memeriksa...');
    server('periksaNikLaporKematian', [nik]).then(function (res) {
      if (nomor !== urutanPeriksa) return;
      if (!res || !res.sukses) { hasilPeriksa((res && res.pesan) || 'Gagal memeriksa NIK.', 'galat'); return; }
      if (!res.boleh) { hasilPeriksa(res.pesan, res.kode === 'TIDAK_AKTIF' ? 'info' : 'peringatan'); return; }
      var p = res.penerima;
      hasilPeriksa('NIK ' + nik + ' Atas Nama ' + p.nama + ' berstatus ' + (p.status || 'AKTIF') + ' dan dapat dilaporkan.', 'sukses');
      bukaForm(p);
    }).catch(function (e) {
      if (nomor === urutanPeriksa) toastGalat(e);
    }).then(function () { if (nomor === urutanPeriksa) pulihkanTombol(el.periksa); });
  }

  // ---------------------------------------------------------------- formulir
  function baca(teks, nilai) {
    var d = buat('div', 'min-w-0');
    d.appendChild(buat('div', 'text-[11px] font-semibold text-slate-500 uppercase', teks));
    d.appendChild(buat('div', 'text-sm text-slate-800 break-words', nilai || '-'));
    return d;
  }
  function kolom(label, kontrol, id, catatan) {
    var k = buat('div', 'flex flex-col gap-1 min-w-0');
    var l = buat('label', 'text-xs font-semibold text-slate-600', label);
    l.htmlFor = id; kontrol.id = id;
    k.appendChild(l); k.appendChild(kontrol);
    if (catatan) k.appendChild(buat('p', 'text-[11px] text-slate-500', catatan));
    k.labelEl = l;
    return k;
  }
  function masukan(tipe, maks) {
    var i = buat('input', KOTAK);
    i.type = tipe; i.maxLength = maks; i.autocomplete = 'off';
    return i;
  }

  function bukaForm(sumber) {
    if (formAktif && formAktif.mengirim) { toast('Laporan sedang dikirim. Tunggu sampai selesai.', 'peringatan'); return; }
    lepasPratinjau(formAktif);
    tutupInfoSesudah();
    var f = { sumber: sumber, berkas: {}, memproses: 0, nomor: 0, mengirim: false, kontrol: {}, urlPratinjau: null };
    formAktif = f;
    var w = el.formWadah;
    w.textContent = '';
    w.classList.remove('hidden');
    var kartu = buat('form', 'bg-white border-2 border-orange-300 rounded-xl p-4 space-y-4');
    kartu.id = 'kematian-form';
    kartu.noValidate = true;
    kartu.addEventListener('submit', function (e) { e.preventDefault(); kirimForm(); });
    kartu.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Lapor Kematian & Tidak Aktif'));

    var info = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
    info.appendChild(baca('Nama', sumber.nama));
    info.appendChild(baca('NIK', sumber.nik));
    info.appendChild(baca('Layanan', sumber.layanan));
    info.appendChild(baca('Kecamatan / Kelurahan', (sumber.kecamatan || '-') + ' / ' + (sumber.kelurahan || '-')));
    info.appendChild(baca('Tempat Tugas', sumber.tempatTugas));
    info.appendChild(baca('Status Saat Ini', sumber.status));
    var kotakInfo = buat('div', 'rounded-xl border-2 border-sky-300 bg-sky-50 p-3 space-y-2');
    kotakInfo.id = 'kematian-kotak-penerima';
    kotakInfo.appendChild(buat('h4', 'text-xs font-bold text-sky-800 uppercase tracking-wide', 'Data Penerima (dari database, tidak dapat diubah)'));
    kotakInfo.appendChild(info);
    kartu.appendChild(kotakInfo);

    var kotakIsi = buat('div', 'rounded-xl border-2 border-amber-300 bg-amber-50 p-3 space-y-3');
    kotakIsi.id = 'kematian-kotak-isian';
    kotakIsi.appendChild(buat('h4', 'text-xs font-bold text-amber-800 uppercase tracking-wide', 'Isian Laporan (diisi pelapor)'));
    var kisi = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');

    var status = buat('select', KOTAK);
    var o0 = buat('option', null, 'Pilih status'); o0.value = '';
    status.appendChild(o0);
    ((konteks && konteks.status) || []).forEach(function (s) { var o = buat('option', null, s.kode); o.value = s.kode; status.appendChild(o); });
    f.kontrol.status = status;
    kisi.appendChild(kolom('Status Laporan *', status, 'kematian-status'));

    var tanggal = buat('input', KOTAK);
    tanggal.type = 'date'; tanggal.min = '2000-01-01';
    if (konteks && konteks.hariIni) tanggal.max = konteks.hariIni;
    f.kontrol.tanggal = tanggal;
    kisi.appendChild(kolom('Tanggal Peristiwa / Efektif *', tanggal, 'kematian-tanggal', 'Tanggal meninggal dunia atau tanggal status berlaku. Tidak boleh melewati hari ini.'));
    kotakIsi.appendChild(kisi);

    var ket = buat('textarea', KOTAK); ket.rows = 2; ket.maxLength = 500;
    f.kontrol.keterangan = ket;
    var kKet = kolom('Keterangan', ket, 'kematian-keterangan');
    f.labelKet = kKet.labelEl;
    kotakIsi.appendChild(kKet);
    status.addEventListener('change', function () {
      var s = statusDari(status.value);
      f.labelKet.textContent = s && s.wajibKeterangan ? 'Keterangan * (wajib untuk status ini)' : 'Keterangan';
    });

    var kisi2 = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
    var profil = (konteks && konteks.profil) || {};
    var pelapor = masukan('text', 100); pelapor.value = profil.nama || '';
    f.kontrol.pelapor = pelapor;
    kisi2.appendChild(kolom('Nama Pelapor *', pelapor, 'kematian-pelapor'));
    var jabatan = masukan('text', 100); jabatan.value = profil.jabatan || '';
    f.kontrol.jabatan = jabatan;
    kisi2.appendChild(kolom('Jabatan Pelapor *', jabatan, 'kematian-jabatan'));
    kotakIsi.appendChild(kisi2);
    kartu.appendChild(kotakIsi);

    // Dokumen pendukung (satu berkas)
    var kotak = buat('div', 'rounded-xl p-3 flex flex-col gap-2');
    kotak.appendChild(buat('div', 'text-sm font-bold text-slate-800', 'Dokumen Pendukung * (surat kematian / SK / bukti lainnya)'));
    var tombolPilih = buat('label', 'cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-orange-500');
    var inp = buat('input', 'sr-only');
    inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.id = 'kematian-file';
    inp.addEventListener('change', function () { pilihBerkas(f, inp); });
    var ikon = buat('span', 'w-5 h-5 shrink-0 inline-flex');
    ikon.innerHTML = '<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>';   // teks tetap, bukan dari server
    var teksPilih = buat('span', null, 'Pilih / Ambil Dokumen');
    tombolPilih.appendChild(inp); tombolPilih.appendChild(ikon); tombolPilih.appendChild(teksPilih);
    kotak.appendChild(tombolPilih);
    var pratinjau = buat('div', 'hidden');
    kotak.appendChild(pratinjau);
    var statusBerkasEl = buat('p', 'text-xs break-words');
    statusBerkasEl.id = 'kematian-status-berkas';
    statusBerkasEl.setAttribute('aria-live', 'polite');
    kotak.appendChild(statusBerkasEl);
    kotak.appendChild(buat('p', 'text-[11px] text-slate-500', 'Foto (JPG/PNG) atau PDF, maksimal 2 MB. Foto dikecilkan otomatis.'));
    f.kontrol.fileStatus = statusBerkasEl; f.kontrol.kotakBerkas = kotak; f.kontrol.tombolPilih = tombolPilih; f.kontrol.teksPilih = teksPilih; f.kontrol.pratinjau = pratinjau;
    var kotakDok = buat('div', 'rounded-xl border-2 border-emerald-300 bg-emerald-50 p-3 space-y-2');
    kotakDok.id = 'kematian-kotak-berkas';
    kotakDok.appendChild(buat('h4', 'text-xs font-bold text-emerald-800 uppercase tracking-wide', 'Berkas Pendukung (wajib)'));
    kotakDok.appendChild(kotak);
    kartu.appendChild(kotakDok);
    gayaBerkas(f);

    f.galat = buat('p', 'hidden text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2');
    f.galat.id = 'kematian-form-galat';
    f.galat.setAttribute('role', 'alert');
    kartu.appendChild(f.galat);
    f.info = buat('p', 'hidden text-xs text-slate-600');
    f.info.id = 'kematian-form-info';
    f.info.setAttribute('aria-live', 'polite');
    kartu.appendChild(f.info);

    var aksi = buat('div', 'flex flex-wrap gap-2');
    f.kirim = tombol('Kirim Laporan', UTAMA, null);
    f.kirim.type = 'submit'; f.kirim.id = 'kematian-kirim';
    f.batal = tombol('Tutup Formulir', GARIS, function () { tutupForm(); });
    f.batal.id = 'kematian-tutup';
    aksi.appendChild(f.kirim); aksi.appendChild(f.batal);
    kartu.appendChild(aksi);
    f.kartu = kartu;
    w.appendChild(kartu);
    w.scrollIntoView({ block: 'start', behavior: 'smooth' });
    status.focus({ preventScroll: true });
  }

  function tutupForm() {
    if (formAktif && formAktif.mengirim) return;
    lepasPratinjau(formAktif);
    formAktif = null;
    el.formWadah.textContent = '';
    el.formWadah.classList.add('hidden');
  }

  function tampilGalat(f, teks) {
    f.galat.textContent = teks || '';
    f.galat.classList.toggle('hidden', !teks);
  }
  function tampilInfo(f, teks) {
    f.info.textContent = teks || '';
    f.info.classList.toggle('hidden', !teks);
  }

  var KELAS_KOTAK = {
    kosong: 'bg-white border-2 border-dashed border-orange-400',
    siap: 'bg-white border-2 border-solid border-emerald-500',
    galat: 'bg-rose-50 border-2 border-dashed border-rose-400'
  };
  var KELAS_TOMBOL = {
    kosong: 'bg-orange-600 hover:bg-orange-700 text-white',
    siap: 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300',
    galat: 'bg-orange-600 hover:bg-orange-700 text-white'
  };
  /** Rupa kotak unggah: kosong (garis putus oranye), siap (garis hijau, tombol jadi "Ganti"), galat (merah). */
  function gayaBerkas(f, galat) {
    var keadaan = galat ? 'galat' : (f.berkas.DOKUMEN ? 'siap' : 'kosong');
    f.kontrol.kotakBerkas.className = 'rounded-xl p-3 flex flex-col gap-2 ' + KELAS_KOTAK[keadaan];
    f.kontrol.tombolPilih.className = 'cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-orange-500 ' + KELAS_TOMBOL[keadaan];
    f.kontrol.teksPilih.textContent = (keadaan === 'siap' ? 'Ganti' : 'Pilih / Ambil') + ' Dokumen';
  }
  function lepasPratinjau(f) {
    if (!f) return;
    if (f.urlPratinjau) { try { URL.revokeObjectURL(f.urlPratinjau); } catch (_e) { /* abaikan */ } f.urlPratinjau = null; }
    var wadah = f.kontrol && f.kontrol.pratinjau;
    if (wadah) { wadah.textContent = ''; wadah.classList.add('hidden'); }
  }
  /** Gambar kecil dari berkas yang akan dikirim (PDF: tanda "PDF"), supaya petugas yakin berkas yang dipilih benar. */
  function tampilPratinjau(f, file, mime) {
    lepasPratinjau(f);
    var wadah = f.kontrol.pratinjau;
    wadah.classList.remove('hidden');
    if (mime === 'application/pdf') { wadah.appendChild(buat('div', 'inline-block px-3 py-2 rounded-lg bg-slate-100 text-xs font-bold text-slate-600', 'PDF')); return; }
    var url = URL.createObjectURL(file);
    f.urlPratinjau = url;
    var gambar = buat('img', 'max-h-28 rounded-lg border border-slate-200 object-contain bg-slate-50');
    gambar.alt = 'Pratinjau dokumen';
    gambar.src = url;
    wadah.appendChild(gambar);
  }
  function statusBerkas(f, teks, galat) {
    var p = f.kontrol.fileStatus;
    p.textContent = teks || '';
    p.classList.toggle('text-rose-700', !!galat);
    p.classList.toggle('font-semibold', !!galat);
    p.classList.toggle('text-slate-600', !galat);
    if (!f.berkas.DOKUMEN) lepasPratinjau(f);
    gayaBerkas(f, galat);
  }
  function perbaruiKirim(f) {
    if (f !== formAktif) return;
    f.kirim.disabled = f.memproses > 0 || f.mengirim;
  }

  function mimeBerkas(file) {
    var t = String(file.type || '').toLowerCase();
    if (t === 'application/pdf' || MIME_GAMBAR.indexOf(t) >= 0) return t === 'image/jpg' ? 'image/jpeg' : t;
    var m = /\.([a-z0-9]+)$/i.exec(file.name || '');
    return (m && EKSTENSI_MIME[m[1].toLowerCase()]) || '';
  }

  /** Gambar -> JPG (latar putih) dengan sisi terpanjang <= maks. Gagal dibaca peramban (mis. HEIC di Chrome) -> menolak. */
  function gambarKeJpg(file, maks, kualitas) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        var w = img.width, h = img.height;
        if (!w || !h) { reject(new Error('Foto tidak bisa dibaca.')); return; }
        if (w > maks || h > maks) {
          if (w >= h) { h = Math.round(h * (maks / w)); w = maks; } else { w = Math.round(w * (maks / h)); h = maks; }
        }
        var canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        var c = canvas.getContext('2d');
        c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);   // PNG transparan: latar putih, bukan hitam
        c.drawImage(img, 0, 0, w, h);
        canvas.toBlob(function (blob) {
          if (!blob) { reject(new Error('Foto tidak bisa dibaca.')); return; }
          resolve(new File([blob], (file.name || 'dokumen').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', kualitas);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Foto tidak bisa dibaca. Gunakan foto format JPG atau PNG, atau PDF.')); };
      img.src = url;
    });
  }

  /** 12 byte pertama berkas (tanda tangan isi). */
  function bacaAwal(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(new Uint8Array(r.result || new ArrayBuffer(0))); };
      r.onerror = function () { reject(new Error('Berkas tidak bisa dibaca.')); };
      r.readAsArrayBuffer(file.slice(0, 12));
    });
  }
  /** Sama dengan pemeriksaan isi berkas di Apps Script (bytesCocokMime_): isi harus benar-benar JPG/PNG/PDF, bukan sekadar nama/tipenya. */
  function isiCocok(b, mime) {
    if (b.length < 12) return false;
    if (mime === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (mime === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    if (mime === 'application/pdf') return b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;
    return false;
  }

  /** K5: hanya JPG/PNG/PDF. JPG/PNG kecil yang isinya sah dikirim apa adanya; foto besar, format lain (WEBP/HEIC), dan foto yang
   *  isinya tidak sesuai namanya diubah ke JPG. PDF yang isinya bukan PDF ditolak (tidak bisa diubah). */
  function siapkanBerkas(file, mime) {
    return bacaAwal(file).then(function (awal) {
      if (mime === 'application/pdf') {
        if (!isiCocok(awal, mime)) throw new Error('Berkas ini bukan PDF yang sah. Pilih berkas lain atau gunakan foto.');
        return { file: file, mime: mime };
      }
      if ((mime === 'image/jpeg' || mime === 'image/png') && file.size <= BATAS_GAMBAR && isiCocok(awal, mime)) return { file: file, mime: mime };
      return ubahKeJpg(file);
    });
  }
  function ubahKeJpg(file) {
    return gambarKeJpg(file, 1600, 0.75).then(function (hasil) {
      return hasil.size <= MAKS_BYTE ? hasil : gambarKeJpg(file, 1200, 0.6);
    }).then(function (hasil) { return { file: hasil, mime: 'image/jpeg' }; });
  }

  function pilihBerkas(f, input) {
    var file = input.files && input.files[0];
    var nomor = ++f.nomor;
    f.berkas.DOKUMEN = null;
    statusBerkas(f, '', false);
    if (!file) return;
    var mime = mimeBerkas(file);
    if (!mime) { statusBerkas(f, 'Format tidak didukung. Gunakan foto JPG/PNG atau PDF.', true); input.value = ''; return; }
    f.memproses++; perbaruiKirim(f);
    statusBerkas(f, 'Memproses berkas...', false);
    siapkanBerkas(file, mime).then(function (hasil) {
      if (f !== formAktif || nomor !== f.nomor) return;
      var berkas = hasil.file;
      if (!berkas.size) { statusBerkas(f, 'Berkas kosong. Pilih berkas lain.', true); input.value = ''; return; }
      if (MIME_LANGSUNG.indexOf(hasil.mime) < 0) { statusBerkas(f, 'Format tidak didukung. Gunakan foto JPG/PNG atau PDF.', true); input.value = ''; return; }
      if (berkas.size > MAKS_BYTE) {
        statusBerkas(f, (hasil.mime === 'application/pdf' ? 'PDF' : 'Foto') + ' berukuran ' + ukuranTeks(berkas.size) + ', melebihi 2 MB.' + (hasil.mime === 'application/pdf' ? ' Kecilkan PDF atau gunakan foto.' : ' Foto ulang dengan resolusi lebih rendah.'), true);
        input.value = '';
        return;
      }
      f.berkas.DOKUMEN = { file: berkas, mime: hasil.mime };
      statusBerkas(f, (berkas.name || 'dokumen') + ' · ' + ukuranTeks(berkas.size) + ' · siap dikirim', false);
      tampilPratinjau(f, berkas, hasil.mime);
    }).catch(function (e) {
      if (f === formAktif && nomor === f.nomor) { statusBerkas(f, (e && e.message) || 'Berkas tidak bisa dibaca. Pilih berkas lain.', true); input.value = ''; }
    }).then(function () { f.memproses--; perbaruiKirim(f); });
  }

  function keBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result || ''); var i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : s); };   // buang awalan "data:...;base64,"
      r.onerror = function () { reject(new Error('Berkas tidak bisa dibaca.')); };
      r.readAsDataURL(file);
    });
  }

  /** Pemeriksaan isian di layar (cermin aturan server); mengembalikan { pesan, kontrol } untuk isian pertama yang salah. */
  function periksaIsian(f) {
    var c = f.kontrol, s = statusDari(c.status.value);
    if (!s) return { pesan: 'Pilih status laporan.', kontrol: c.status };
    var tgl = c.tanggal.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) return { pesan: 'Tanggal peristiwa wajib diisi.', kontrol: c.tanggal };
    if (tgl < '2000-01-01' || (konteks && konteks.hariIni && tgl > konteks.hariIni)) return { pesan: 'Tanggal peristiwa tidak boleh melewati hari ini atau sebelum tahun 2000.', kontrol: c.tanggal };
    if (s.wajibKeterangan && c.keterangan.value.replace(/\s+/g, ' ').trim().length < MIN_KETERANGAN_LAINNYA) return { pesan: 'Keterangan wajib diisi untuk status ' + s.kode + ' (minimal ' + MIN_KETERANGAN_LAINNYA + ' karakter).', kontrol: c.keterangan };
    if (c.pelapor.value.trim().length < 2) return { pesan: 'Nama pelapor wajib diisi.', kontrol: c.pelapor };
    if (c.jabatan.value.trim().length < 2) return { pesan: 'Jabatan pelapor wajib diisi.', kontrol: c.jabatan };
    if (f.memproses > 0) return { pesan: 'Berkas masih diproses. Tunggu sebentar.', kontrol: null };
    if (!f.berkas.DOKUMEN) return { pesan: 'Dokumen pendukung wajib diunggah.', kontrol: document.getElementById('kematian-file') };
    return null;
  }

  function kunciForm(f, kunci) {
    f.kartu.querySelectorAll('input, select, textarea, button').forEach(function (e) { e.disabled = kunci; });
    if (!kunci) perbaruiKirim(f);
  }

  function kirimForm() {
    var f = formAktif;
    if (!f || f.mengirim) return;
    tampilGalat(f, '');
    var salah = periksaIsian(f);
    if (salah) { tampilGalat(f, salah.pesan); if (salah.kontrol) salah.kontrol.focus(); return; }
    var c = f.kontrol, status = c.status.value, tgl = c.tanggal.value;
    konfirmasiAksi({
      judul: 'Kirim Laporan?',
      pesan: 'Status ' + f.sumber.nama + ' (' + samarkanNik(f.sumber.nik) + ') akan LANGSUNG berubah menjadi ' + status + ' (tanggal ' + ddmmyyyy(tgl) + ') dan tidak akan masuk daftar pembayaran yang dibuat sesudah ini. Perubahan hanya bisa dikembalikan oleh Admin Utama. Dokumen pendukung akan diunggah ke Drive.',
      tipe: 'danger', teksKonfirmasi: 'Ubah Status & Kirim'
    }).then(function (ya) {
      if (!ya || f !== formAktif || f.mengirim || dataPengguna.token !== tokenDipakai) return null;
      var tokenKirim = tokenDipakai;
      // Keluar lalu masuk dengan akun lain (tanpa memuat ulang halaman) selagi menunggu: nama penerima, pop-up JKM, dan info
      // laporan ini TIDAK boleh tampil untuk pengguna berikutnya.
      function masihAkunSama() { return !!el.akar && tokenDipakai === tokenKirim; }
      f.mengirim = true;
      kunciForm(f, true);
      setTombolMemuat(f.kirim, 'Mengirim...');
      tampilInfo(f, 'Mengirim laporan dan dokumen. Mohon tunggu (bisa sampai 30 detik) dan jangan tutup halaman ini.');
      var isian = {
        nik: f.sumber.nik, status: status, tanggal: tgl, keterangan: c.keterangan.value,
        namaPelapor: c.pelapor.value, jabatanPelapor: c.jabatan.value
      };
      return keBase64(f.berkas.DOKUMEN.file).then(function (isi) {
        return server('simpanLaporKematian', [isian, { mimeType: f.berkas.DOKUMEN.mime, dataBase64: isi }]);
      }).then(function (res) {
        f.mengirim = false;
        if (!masihAkunSama()) return null;
        if (res && res.sukses) {
          toast(res.pesan || 'Laporan tersimpan.', 'sukses');
          lepasPratinjau(f);
          if (f === formAktif) { formAktif = null; el.formWadah.textContent = ''; el.formWadah.classList.add('hidden'); }
          hasilPeriksa(null); el.nik.value = ''; tampilInfoSesudah(res);
        } else if (f === formAktif) {
          kunciForm(f, false); pulihkanTombol(f.kirim); tampilInfo(f, ''); tampilGalat(f, (res && res.pesan) || 'Gagal mengirim laporan.');
        }
        return muatDaftar();
      }).catch(function (e) {
        // Gagal di jalan (koneksi putus/batas waktu): laporan MUNGKIN sudah tersimpan. Jangan dikirim ulang sebelum daftar diperiksa.
        f.mengirim = false;
        if (!masihAkunSama()) return null;
        if (f === formAktif) { kunciForm(f, false); pulihkanTombol(f.kirim); tampilInfo(f, ''); tampilGalat(f, pesanGalat(e) + ' Periksa dulu daftar laporan di bawah sebelum mengirim ulang.'); }
        return muatDaftar();
      });
    });
  }

  // ---------------------------------------------------------------- info sesudah laporan tersimpan (plan 6.4)
  function tutupInfoSesudah() {
    if (!el.infoSesudah) return;
    el.infoSesudah.textContent = '';
    el.infoSesudah.classList.add('hidden');
  }
  function tampilInfoSesudah(res) {
    var info = (res && res.info) || {};
    var baris = [];
    if (info.returAktif && info.returAktif.length > 0) baris.push('Penerima ini juga punya laporan retur yang belum diproses (bulan ' + info.returAktif.join(', ') + ').');
    (info.pembayaran || []).forEach(function (p) {
      baris.push('Daftar pembayaran ' + p.jenis + ' bulan ' + p.bulan + ' sudah dibuat sebelum laporan ini dan masih memuat penerima ini. Buat ulang daftar tersebut bila penerima ini harus dikeluarkan.');
    });
    if (baris.length > 0) {
      var w = el.infoSesudah;
      w.textContent = '';
      var kotak = buat('div', 'rounded-xl border-2 border-amber-300 bg-amber-50 p-3 space-y-2');
      kotak.setAttribute('role', 'status');
      kotak.appendChild(buat('h4', 'text-xs font-bold text-amber-800 uppercase tracking-wide', 'Perlu diperhatikan'));
      baris.forEach(function (b) { kotak.appendChild(buat('p', 'text-sm text-amber-900', b)); });
      var tutup = tombol('Mengerti', GARIS, tutupInfoSesudah);
      tutup.id = 'kematian-info-tutup';
      kotak.appendChild(tutup);
      w.appendChild(kotak);
      w.classList.remove('hidden');
    }
    if (info.bpjs && info.bpjs.ditemukan) tampilJkm(info.bpjs);
  }

  // Pop-up Jaminan Kematian BPJS Ketenagakerjaan (K12; teks dari aplikasi Retur lama).
  function tampilJkm(bpjs) {
    var lama = document.getElementById('kematian-modal-jkm');
    if (lama) lama.remove();
    // Lapisan 460: di atas konfirmasi (450), DI BAWAH toast & layar login (500) agar login saat sesi berakhir tidak tertutup
    // (sama dengan dialog Proses Retur). modal-a11y.js mengurus role/fokus/ESC untuk overlay `fixed inset-0` ber-id.
    var lapisan = buat('div', 'fixed inset-0 z-[460] flex items-center justify-center bg-slate-900/60 p-4');
    lapisan.id = 'kematian-modal-jkm';
    var kotak = buat('div', 'bg-white rounded-2xl shadow-xl max-w-md w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto');
    kotak.appendChild(buat('h3', 'text-base font-bold text-slate-800', 'Jaminan Kematian (JKM) BPJS Ketenagakerjaan'));
    var p1 = buat('p', 'text-sm text-slate-700');
    p1.appendChild(document.createTextNode('NIK ini '));
    p1.appendChild(buat('b', null, 'SUDAH DIBAYARKAN'));
    p1.appendChild(document.createTextNode(' oleh Pemerintah Kota Medan untuk iuran JKM BPJS Ketenagakerjaan (data bulan '));
    p1.appendChild(buat('b', null, (bpjs.bulan || '') + (bpjs.tahun ? ' ' + bpjs.tahun : '')));
    p1.appendChild(document.createTextNode(').'));
    kotak.appendChild(p1);
    kotak.appendChild(buat('p', 'text-sm font-semibold text-slate-700', 'Syarat yang perlu disiapkan Ahli Waris untuk Klaim JKM:'));
    var ol = buat('ol', 'list-decimal pl-5 space-y-1 text-sm text-slate-700');
    ['Akta Kematian dari Disdukcapil', 'Surat Pernyataan Ahli Waris dari Kelurahan', 'Surat Kuasa Ahli Waris', 'Formulir Klaim BPJS Ketenagakerjaan'].forEach(function (s) { ol.appendChild(buat('li', null, s)); });
    kotak.appendChild(ol);
    var ok = tombol('Mengerti', UTAMA + ' w-full', function () { lapisan.remove(); });
    ok.id = 'kematian-jkm-tutup';
    ok.setAttribute('data-modal-close', '');   // ESC menutup lewat tombol ini (modal-a11y.js)
    kotak.appendChild(ok);
    lapisan.appendChild(kotak);
    document.body.appendChild(lapisan);
    try { ok.focus({ preventScroll: true }); } catch (_e) { /* abaikan */ }
  }

  // ---------------------------------------------------------------- Aktifkan Kembali (Admin Utama)
  function tutupAktifkan() {
    if (aktifAktif && aktifAktif.mengirim) return;
    aktifAktif = null;
    if (!el.aktifWadah) return;
    el.aktifWadah.textContent = '';
    el.aktifWadah.classList.add('hidden');
  }

  function bukaAktifkan(l) {
    if (!adalahUtama()) return;
    if (aktifAktif && aktifAktif.mengirim) { toast('Permintaan sedang diproses. Tunggu sampai selesai.', 'peringatan'); return; }
    var a = { l: l, mengirim: false };
    aktifAktif = a;
    var w = el.aktifWadah;
    w.textContent = '';
    w.classList.remove('hidden');
    var kartu = buat('form', 'bg-white border-2 border-rose-300 rounded-xl p-4 space-y-3');
    kartu.id = 'kematian-aktif-form';
    kartu.noValidate = true;
    kartu.addEventListener('submit', function (e) { e.preventDefault(); kirimAktifkan(a); });
    kartu.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Aktifkan Kembali - ' + l.nama));
    kartu.appendChild(buat('p', 'text-xs text-slate-600', 'NIK ' + l.nik + '. Berstatus ' + (l.statusKini || l.status) + ' (laporan ' + l.tanggal + '). Setelah diaktifkan, status kembali AKTIF dan tanggal status = saat ini. Riwayat laporan tidak dihapus.'));
    a.alasan = buat('textarea', KOTAK); a.alasan.rows = 3; a.alasan.maxLength = 500;
    kartu.appendChild(kolom('Alasan * (minimal ' + MIN_ALASAN + ' karakter)', a.alasan, 'kematian-aktif-alasan'));
    a.galat = buat('p', 'hidden text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2');
    a.galat.id = 'kematian-aktif-galat';
    a.galat.setAttribute('role', 'alert');
    kartu.appendChild(a.galat);
    var aksi = buat('div', 'flex flex-wrap gap-2');
    a.kirim = tombol('Aktifkan Kembali', BAHAYA, null);
    a.kirim.type = 'submit'; a.kirim.id = 'kematian-aktif-kirim';
    a.batal = tombol('Batal', GARIS, tutupAktifkan);
    a.batal.id = 'kematian-aktif-batal';
    aksi.appendChild(a.kirim); aksi.appendChild(a.batal);
    kartu.appendChild(aksi);
    a.kartu = kartu;
    w.appendChild(kartu);
    w.scrollIntoView({ block: 'start', behavior: 'smooth' });
    a.alasan.focus({ preventScroll: true });
  }

  function kirimAktifkan(a) {
    if (aktifAktif !== a || a.mengirim) return;
    var alasan = String(a.alasan.value || '').replace(/\s+/g, ' ').trim();
    a.galat.classList.add('hidden');
    if (alasan.length < MIN_ALASAN) { a.galat.textContent = 'Alasan wajib diisi (minimal ' + MIN_ALASAN + ' karakter).'; a.galat.classList.remove('hidden'); a.alasan.focus(); return; }
    var l = a.l;
    konfirmasiAksi({
      judul: 'Aktifkan Kembali?',
      pesan: l.nama + ' (' + samarkanNik(l.nik) + ') akan kembali berstatus AKTIF dan ikut dalam daftar pembayaran yang dibuat sesudah ini. Laporan sebelumnya tetap tersimpan sebagai riwayat.',
      tipe: 'warning', teksKonfirmasi: 'Aktifkan Kembali'
    }).then(function (ya) {
      if (!ya || aktifAktif !== a || a.mengirim || dataPengguna.token !== tokenDipakai) return null;
      var tokenKirim = tokenDipakai;
      function masihAkunSama() { return !!el.akar && tokenDipakai === tokenKirim; }
      a.mengirim = true;
      a.kartu.querySelectorAll('input, select, textarea, button').forEach(function (e) { e.disabled = true; });
      setTombolMemuat(a.kirim, 'Memproses...');
      return server('aktifkanKembaliPenerima', [l.id, alasan]).then(function (res) {
        a.mengirim = false;
        if (!masihAkunSama()) return null;
        if (res && res.sukses) {
          toast(res.pesan || 'Penerima diaktifkan kembali.', 'sukses');
          if (aktifAktif === a) { aktifAktif = null; el.aktifWadah.textContent = ''; el.aktifWadah.classList.add('hidden'); }
        } else if (aktifAktif === a) {
          a.kartu.querySelectorAll('input, select, textarea, button').forEach(function (e) { e.disabled = false; });
          pulihkanTombol(a.kirim);
          a.galat.textContent = (res && res.pesan) || 'Gagal mengaktifkan kembali.'; a.galat.classList.remove('hidden');
        }
        return muatDaftar();
      }).catch(function (e) {
        a.mengirim = false;
        if (!masihAkunSama()) return null;
        if (aktifAktif === a) {
          a.kartu.querySelectorAll('input, select, textarea, button').forEach(function (x) { x.disabled = false; });
          pulihkanTombol(a.kirim);
          a.galat.textContent = pesanGalat(e) + ' Periksa dulu daftar laporan sebelum mencoba lagi.'; a.galat.classList.remove('hidden');
        }
        return muatDaftar();
      });
    });
  }

  // ---------------------------------------------------------------- Excel (disusun di browser)
  var JUDUL_EXCEL = ['NO', 'TANGGAL', 'NAMA', 'NIK', 'LAYANAN', 'KECAMATAN', 'KELURAHAN', 'JENIS', 'STATUS', 'STATUS SEBELUMNYA', 'KETERANGAN', 'PELAPOR', 'JABATAN', 'DICATAT'];
  var LEBAR_EXCEL = [6, 12, 30, 20, 26, 20, 22, 18, 24, 22, 40, 24, 22, 20];

  function muatExcelJS() {
    if (global.ExcelJS && global.ExcelJS.Workbook) return Promise.resolve(global.ExcelJS);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var timer = setTimeout(gagal, BATAS_PUSTAKA_MS);
      function gagal() { clearTimeout(timer); if (s.parentNode) s.parentNode.removeChild(s); reject(new Error('Pustaka Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); }
      s.onload = function () { clearTimeout(timer); if (global.ExcelJS && global.ExcelJS.Workbook) resolve(global.ExcelJS); else gagal(); };
      s.onerror = gagal;
      s.async = true;
      s.src = '/js/vendor/exceljs.min.js?v=' + VERSI_PUSTAKA;
      document.head.appendChild(s);
    });
  }

  function susunExcel(ExcelJS, baris, denganDokumen) {
    var wb = new ExcelJS.Workbook();
    var ws = wb.addWorksheet('DATA TIDAK AKTIF');
    var judul = JUDUL_EXCEL.concat(denganDokumen ? ['DOKUMEN'] : []);
    var lebar = LEBAR_EXCEL.concat(denganDokumen ? [40] : []);
    ws.addRow(judul);
    baris.forEach(function (l, i) {
      var isi = [i + 1, l.tanggal, l.nama, l.nik, l.layanan, l.kecamatan, l.kelurahan, l.jenis === 'AKTIVASI' ? 'AKTIVASI KEMBALI' : 'NONAKTIF', l.status, l.statusSebelum || '', l.keterangan || '', l.pelapor || '', l.jabatan || '', l.dicatat || ''];
      if (denganDokumen) isi.push(l.dokumen || '');
      ws.addRow(isi);
    });
    ws.columns = lebar.map(function (w) { return { width: w }; });
    var tipis = { style: 'thin' };
    var garis = { top: tipis, left: tipis, bottom: tipis, right: tipis };
    for (var r = 1; r <= baris.length + 1; r++) {
      for (var k = 1; k <= judul.length; k++) {
        var c = ws.getCell(r, k);
        c.border = garis;
        if (r > 1 && k === 4) c.numFmt = '@';   // NIK tetap teks
        if (r === 1) {
          c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC2410C' } };
          c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        }
      }
    }
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return wb;
  }

  function simpanFile(isi, nama) {
    var url = URL.createObjectURL(new Blob([isi], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var a = buat('a');
    a.href = url; a.download = nama;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
  }

  function unduhExcel() {
    if (mengunduh) return;
    if (!daftar || daftar.length === 0) { toast('Belum ada laporan untuk diunduh.', 'peringatan'); return; }
    var data = daftar.slice();
    var utama = adalahUtama();
    var tahun = (konteks && konteks.tahun) || '';
    mengunduh = true;
    setTombolMemuat(el.unduh, 'Menyusun Excel...');
    muatExcelJS().then(function (ExcelJS) {
      return susunExcel(ExcelJS, data, utama).xlsx.writeBuffer();
    }).then(function (buf) {
      simpanFile(buf, 'Data Tidak Aktif dan Meninggal Dunia' + (tahun ? ' ' + tahun : '') + '.xlsx');
      toast('Excel diunduh (' + data.length + ' laporan).', 'sukses');
    }).catch(function (e) {
      toast((e && e.message) || 'Gagal menyusun Excel.', 'gagal');
    }).then(function () { mengunduh = false; if (el.unduh) pulihkanTombol(el.unduh); });
  }

  // ---------------------------------------------------------------- Reset
  // Kosongkan NIK, hasil periksa, pencarian, formulir, kartu Aktifkan Kembali, dan info. Tidak menyentuh data di server.
  function resetHalaman() {
    if ((formAktif && formAktif.mengirim) || (aktifAktif && aktifAktif.mengirim)) { toast('Permintaan sedang dikirim. Tunggu sampai selesai.', 'peringatan'); return; }
    var token = tokenDipakai;
    function bersihkan() {
      if (!el.akar || dataPengguna.token !== token || (formAktif && formAktif.mengirim) || (aktifAktif && aktifAktif.mengirim)) return;
      urutanPeriksa++;                 // jawaban Cari NIK yang masih ditunggu menjadi basi
      pulihkanTombol(el.periksa);
      el.nik.value = '';
      hasilPeriksa(null);
      tutupInfoSesudah();
      tutupForm();
      tutupAktifkan();
      var adaCari = !!el.cari.value;
      el.cari.value = '';
      if (adaCari) muatDaftar();
      toast('Halaman Lapor Kematian & Tidak Aktif dikosongkan.', 'info');
    }
    if (!formAktif && !aktifAktif) { bersihkan(); return; }
    konfirmasiAksi({
      judul: 'Reset halaman?',
      pesan: 'Formulir yang sedang terbuka akan ditutup dan isiannya, termasuk dokumen yang sudah dipilih, dibuang. Laporan yang sudah dikirim tidak berubah.',
      tipe: 'warning', teksKonfirmasi: 'Reset'
    }).then(function (ya) { if (ya) bersihkan(); });
  }

  /** Kosongkan layar dan semua data (dipanggil saat keluar/ganti akun): isi tidak boleh tersisa di DOM untuk pengguna berikutnya. */
  function kosongkan() {
    urutanKonteks++; urutanDaftar++; urutanPeriksa++;
    clearTimeout(waktuCari);
    lepasPratinjau(formAktif);
    var jkm = document.getElementById('kematian-modal-jkm');
    if (jkm) jkm.remove();
    konteks = null; daftar = null; terpotong = false; kataDimuat = ''; formAktif = null; aktifAktif = null; tokenDipakai = ''; mengunduh = false;
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  // Pembaruan aplikasi (service worker) menunda muat ulang otomatis selama formSedangDiisi() benar. Formulir/kartu yang sedang terbuka
  // (berisi dokumen/alasan) ikut dihitung agar tidak hilang. Rantai dengan pembungkus modul Lapor Retur bila sudah ada.
  var formSedangDiisiAsli = typeof global.formSedangDiisi === 'function' ? global.formSedangDiisi : null;
  global.formSedangDiisi = function () {
    if (formAktif || aktifAktif) return true;
    return formSedangDiisiAsli ? formSedangDiisiAsli.apply(this, arguments) : false;
  };

  global.djpmLaporKematian = {
    kosongkan: kosongkan,
    /** Dipanggil tiap tab ini dibuka: bangun sekali (per akun), segarkan data. */
    buka: function (wadah) {
      var token = (dataPengguna && dataPengguna.token) || '';
      if (!el.akar || el.wadah !== wadah || token !== tokenDipakai) {
        lepasPratinjau(formAktif);
        tokenDipakai = token; konteks = null; daftar = null; terpotong = false; kataDimuat = ''; formAktif = null; aktifAktif = null;
        urutanKonteks++; urutanDaftar++; urutanPeriksa++;
        bangun(wadah);
      }
      muatKonteks(false);
    }
  };
})(window);
