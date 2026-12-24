// Retur & Kematian > Proses Retur (khusus Admin Utama). Rencana: plans/plan-proses-retur.md (Tahap 4).
// Dimuat saat tab Proses Retur pertama kali dibuka (app-retur-kematian.js). Semua aturan ditegakkan di SERVER (domains/prosesRetur.ts);
// layar hanya kenyamanan. Semua teks dari server ditulis lewat textContent (bukan HTML). Warna tab: biru (bingkai isian ikut biru).
// Alur: pilih bulan -> kartu ringkasan -> saringan -> tabel laporan (centang) -> Proses / Kendala / Sudah Dibayarkan / Batalkan Proses
// -> bagian Gelombang (kunci, hapus, tandai seluruh gelombang dibayarkan, unduh Excel bendahara). Excel disusun DI BROWSER oleh
// app-proses-retur-excel.js (dimuat saat tombol unduh pertama kali diklik); server hanya mengirim data beku (ambilPerbaikanRetur, rekapProsesRetur).
(function (global) {
  'use strict';

  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }
  var MAKS_TAMPIL = 300;   // baris tabel yang digambar sekaligus
  var STATUS_URUT = ['DIUSULKAN', 'DIPROSES', 'KENDALA', 'SUDAH DIBAYARKAN', 'DIBATALKAN'];
  var LABEL_STATUS = { 'DIUSULKAN': 'bg-sky-100 text-sky-800', 'DIPROSES': 'bg-amber-100 text-amber-800', 'KENDALA': 'bg-rose-100 text-rose-800', 'SUDAH DIBAYARKAN': 'bg-emerald-100 text-emerald-800', 'DIBATALKAN': 'bg-slate-200 text-slate-600' };
  var UTAMA = 'bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed';
  var BAHAYA = 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 disabled:opacity-50 disabled:cursor-not-allowed';
  var HIJAU = 'bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 disabled:cursor-not-allowed';
  var AMBER = 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 disabled:opacity-50 disabled:cursor-not-allowed';
  // Bingkai kolom isian = warna tab Proses Retur (biru; lihat TAB_DALAM di app-retur-kematian.js).
  var KOTAK = 'w-full px-3 py-2 border-2 border-blue-400 rounded-lg text-sm bg-white hover:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:border-blue-600 outline-none';

  var el = {};              // elemen layar
  var tokenDipakai = '';    // token sesi saat layar dibangun: ganti akun = bangun ulang
  var ringkasan = null;     // jawaban ringkasanProsesRetur
  var bulan = '';
  var data = null;          // jawaban daftarProsesRetur untuk `bulan`
  var saring = { status: '', cari: '', kecamatan: '' };
  var dipilih = {};         // id laporan -> true
  var urutanRingkasan = 0, urutanDaftar = 0, urutanPratinjau = 0;
  var dialog = null;        // { akar, tutup } bila dialog sedang terbuka
  var sibuk = false;        // aksi tulis sedang berjalan (mencegah klik ganda)

  // ---------------------------------------------------------------- pembantu
  function buat(tag, kelas, teks) {
    var e = document.createElement(tag);
    if (kelas) e.className = kelas;
    if (teks !== undefined && teks !== null) e.textContent = String(teks);
    return e;
  }
  function tombol(teks, kelas, klik) {
    var b = buat('button', 'px-3 py-2 rounded-lg text-xs font-semibold transition min-h-[36px] ' + kelas, teks);
    b.type = 'button';
    if (klik) b.addEventListener('click', klik);
    return b;
  }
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
  function adalahUtama() { return !!dataPengguna && dataPengguna.role === 'UTAMA'; }
  function samarkanNik(nik) {
    var n = String(nik || '');
    return n.length === 16 ? n.slice(0, 4) + '********' + n.slice(-4) : n;
  }
  function rupiah(n) { return 'Rp' + Number(n || 0).toLocaleString('id-ID'); }
  function lencana(teks, kelas) { return buat('span', 'inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ' + kelas, teks); }
  function masihSah(token) { return !!el.akar && token === tokenDipakai && !!dataPengguna && dataPengguna.token === token; }
  function nilaiBulan() { return ringkasan && ringkasan.bulan ? ringkasan.bulan.filter(function (b) { return b.bulan === bulan; })[0] || null : null; }
  function laporanDipilih() {
    if (!data) return [];
    return data.laporan.filter(function (l) { return dipilih[l.id]; });
  }
  function jumlahDipilih() { return laporanDipilih().length; }
  function gelombangDari(id) {
    var g = data ? data.gelombang : [];
    for (var i = 0; i < g.length; i++) if (g[i].id === id) return g[i];
    return null;
  }

  // ---------------------------------------------------------------- kerangka layar
  function bangun(wadah) {
    wadah.textContent = '';
    el = { wadah: wadah };
    var akar = buat('div', 'space-y-5');
    el.akar = akar;

    var barisBulan = buat('div', 'flex flex-wrap items-end gap-3');
    var kolomBulan = buat('div', 'flex flex-col gap-1');
    var lb = buat('label', 'text-xs font-semibold text-slate-600', 'Bulan Retur');
    lb.htmlFor = 'proses-bulan';
    el.bulan = buat('select', KOTAK + ' !w-auto min-w-[200px]');
    el.bulan.id = 'proses-bulan';
    el.bulan.addEventListener('change', function () { bulan = el.bulan.value; dipilih = {}; saring.kecamatan = ''; tampilPasca(null); muatDaftar(false); gambarRingkasan(); });
    kolomBulan.appendChild(lb); kolomBulan.appendChild(el.bulan);
    barisBulan.appendChild(kolomBulan);
    el.segarkan = tombol('Muat ulang', GARIS, function () { muatRingkasan(true); });
    el.segarkan.id = 'proses-segarkan';
    barisBulan.appendChild(el.segarkan);
    el.reset = tombol('Reset', GARIS, resetHalaman);
    el.reset.id = 'proses-reset';
    el.reset.title = 'Kosongkan pencarian, saringan, dan centang. Pilihan bulan tidak berubah.';
    barisBulan.appendChild(el.reset);
    el.rekap = tombol('Unduh Rekap', GARIS, function () { unduhRekap(el.rekap); });
    el.rekap.id = 'proses-rekap';
    el.rekap.title = 'Excel: semua laporan bulan ini beserta statusnya, penerima yang belum diusulkan (untuk ditagih ke petugas), dan ringkasan per kecamatan.';
    barisBulan.appendChild(el.rekap);
    akar.appendChild(barisBulan);

    el.pesanUtama = buat('p', 'hidden text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3');
    el.pesanUtama.id = 'proses-pesan';
    akar.appendChild(el.pesanUtama);

    el.isi = buat('div', 'space-y-5');
    akar.appendChild(el.isi);

    el.pasca = buat('div', 'hidden flex flex-wrap items-center gap-3 rounded-xl border-2 border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900');
    el.pasca.id = 'proses-pasca';
    el.isi.appendChild(el.pasca);

    el.kartu = buat('div', 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2');
    el.kartu.id = 'proses-kartu';
    el.isi.appendChild(el.kartu);

    // Saringan
    var alat = buat('div', 'flex flex-wrap items-center gap-2');
    el.statusWadah = buat('div', 'inline-flex flex-wrap gap-1');
    el.statusWadah.id = 'proses-saring-status';
    alat.appendChild(el.statusWadah);
    el.cari = buat('input', KOTAK + ' !w-auto flex-1 min-w-[200px]');
    el.cari.id = 'proses-cari'; el.cari.type = 'search'; el.cari.placeholder = 'Cari nama / NIK / rekening'; el.cari.setAttribute('aria-label', 'Cari laporan');
    el.cari.addEventListener('input', function () { saring.cari = el.cari.value; gambarTabel(); });
    alat.appendChild(el.cari);
    el.kec = buat('select', KOTAK + ' !w-auto min-w-[170px]');
    el.kec.id = 'proses-kecamatan'; el.kec.setAttribute('aria-label', 'Saring kecamatan');
    el.kec.addEventListener('change', function () { saring.kecamatan = el.kec.value; gambarTabel(); });
    alat.appendChild(el.kec);
    el.isi.appendChild(alat);

    // Bilah aksi massal
    el.massal = buat('div', 'hidden flex flex-wrap items-center gap-2 bg-blue-50 border-2 border-blue-300 rounded-xl p-3');
    el.massal.id = 'proses-massal';
    el.isi.appendChild(el.massal);

    el.tabelWadah = buat('div', 'overflow-x-auto rounded-xl border border-slate-200');
    el.tabelWadah.id = 'proses-tabel';
    el.isi.appendChild(el.tabelWadah);
    el.catatanTabel = buat('p', 'text-xs text-slate-500');
    el.isi.appendChild(el.catatanTabel);

    // Gelombang
    var bg = buat('div', 'space-y-2');
    bg.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Gelombang bulan ini'));
    bg.appendChild(buat('p', 'text-xs text-slate-500', 'Tiap gelombang = satu berkas untuk bendahara. Gelombang yang sudah dikunci tidak dapat diubah lagi.'));
    el.gelombang = buat('div', 'space-y-2');
    el.gelombang.id = 'proses-gelombang';
    bg.appendChild(el.gelombang);
    el.isi.appendChild(bg);

    wadah.appendChild(akar);
  }

  function pesanUtama(teks) {
    el.pesanUtama.textContent = teks || '';
    el.pesanUtama.classList.toggle('hidden', !teks);
  }

  // ---------------------------------------------------------------- memuat data
  function muatRingkasan(paksa) {
    var nomor = ++urutanRingkasan;
    var token = tokenDipakai;
    if (paksa) setTombolMemuat(el.segarkan, 'Memuat...'); else el.segarkan.disabled = true;
    return server('ringkasanProsesRetur', []).then(function (res) {
      if (nomor !== urutanRingkasan || !masihSah(token)) return;
      pulihkanTombol(el.segarkan);
      if (!res || !res.sukses) { el.isi.classList.add('hidden'); pesanUtama((res && res.pesan) || 'Gagal memuat Proses Retur.'); return; }
      ringkasan = res;
      var daftar = res.bulan || [];
      el.bulan.textContent = '';
      daftar.forEach(function (b) {
        var o = buat('option', null, b.bulan + ' (' + b.total + ' data retur)');
        o.value = b.bulan;
        el.bulan.appendChild(o);
      });
      if (daftar.length === 0) { el.isi.classList.add('hidden'); pesanUtama('Belum ada Data Retur yang diimpor. Impor dulu di tab Import Excel.'); return; }
      pesanUtama('');
      el.isi.classList.remove('hidden');
      var ada = daftar.some(function (b) { return b.bulan === bulan; });
      bulan = ada ? bulan : daftar[daftar.length - 1].bulan;
      el.bulan.value = bulan;
      gambarRingkasan();
      var bulanDimuat = bulan;
      return muatDaftar(false).then(function () {
        if (paksa && nomor === urutanRingkasan && bulan === bulanDimuat && data) toast('Data diperbarui: ' + data.laporan.length + ' laporan bulan ' + bulan + '.', 'sukses');
      });
    }).catch(function (e) {
      if (nomor !== urutanRingkasan || !masihSah(token)) return;
      pulihkanTombol(el.segarkan);
      pesanUtama('Gagal memuat Proses Retur. Periksa koneksi, lalu klik "Muat ulang".');
      if (paksa) toastGalat(e);
    });
  }

  function muatDaftar(sembunyiTabel) {
    var nomor = ++urutanDaftar;
    var token = tokenDipakai;
    var b = bulan;
    if (!b) return Promise.resolve();
    if (sembunyiTabel !== true) { data = null; gambarTabel(); gambarGelombang(); }
    return server('daftarProsesRetur', [b]).then(function (res) {
      if (nomor !== urutanDaftar || !masihSah(token)) return;
      if (!res || !res.sukses) { el.tabelWadah.textContent = ''; el.tabelWadah.appendChild(buat('p', 'p-3 text-xs text-rose-700', (res && res.pesan) || 'Gagal memuat laporan.')); return; }
      data = res;
      var ada = {};
      data.laporan.forEach(function (l) { ada[l.id] = true; });
      Object.keys(dipilih).forEach(function (k) { if (!ada[k]) delete dipilih[k]; });
      isiKecamatan();
      gambarKartu();
      gambarTabel();
      gambarGelombang();
    }).catch(function (e) {
      if (nomor !== urutanDaftar || !masihSah(token)) return;
      el.tabelWadah.textContent = '';
      el.tabelWadah.appendChild(buat('p', 'p-3 text-xs text-rose-700', 'Gagal memuat laporan. Klik "Muat ulang".'));
      toastGalat(e);
    });
  }

  /** Muat ulang angka ringkasan + daftar tanpa mengosongkan tabel (setelah aksi tulis). */
  function segarkanSetelahAksi() {
    var token = tokenDipakai;
    return server('ringkasanProsesRetur', []).then(function (res) {
      if (!masihSah(token)) return;
      if (res && res.sukses) { ringkasan = res; gambarKartu(); }
    }).catch(function () { /* angka ringkasan menyusul saat Muat ulang */ }).then(function () {
      if (!masihSah(token)) return;
      return muatDaftar(true);
    });
  }

  function isiKecamatan() {
    var set = {};
    data.laporan.forEach(function (l) { if (l.kecamatan) set[l.kecamatan] = true; });
    var daftar = Object.keys(set).sort();
    el.kec.textContent = '';
    var semua = buat('option', null, 'Semua kecamatan'); semua.value = '';
    el.kec.appendChild(semua);
    daftar.forEach(function (k) { var o = buat('option', null, k); o.value = k; el.kec.appendChild(o); });
    if (daftar.indexOf(saring.kecamatan) < 0) saring.kecamatan = '';
    el.kec.value = saring.kecamatan;
  }

  // ---------------------------------------------------------------- kartu ringkasan
  function gambarRingkasan() { gambarKartu(); }
  function gambarKartu() {
    el.kartu.textContent = '';
    var r = nilaiBulan();
    if (!r) return;
    function kartu(judul, nilai, kelas, sub) {
      var k = buat('div', 'rounded-xl border p-2 ' + kelas);
      k.appendChild(buat('div', 'text-[11px] font-semibold uppercase opacity-80', judul));
      k.appendChild(buat('div', 'text-lg font-bold', nilai));
      if (sub) k.appendChild(buat('div', 'text-[11px] opacity-80', sub));
      el.kartu.appendChild(k);
    }
    kartu('Data Retur', r.total, 'bg-slate-50 border-slate-200 text-slate-800', r.cocok + ' cocok, ' + r.namaBerbeda + ' beda nama, ' + r.tidakDitemukan + ' tak ditemukan');
    kartu('Belum diusulkan', r.belumDiusulkan, 'bg-slate-50 border-slate-200 text-slate-800', 'cocok, belum dilaporkan');
    kartu('Diusulkan', r.diusulkan, 'bg-sky-50 border-sky-200 text-sky-800');
    kartu('Diproses', r.diproses, 'bg-amber-50 border-amber-200 text-amber-800');
    kartu('Kendala', r.kendala, 'bg-rose-50 border-rose-200 text-rose-800');
    kartu('Sudah dibayarkan', r.sudahDibayarkan, 'bg-emerald-50 border-emerald-200 text-emerald-800');
    kartu('Total dibayarkan', rupiah(r.totalDibayarkan), 'bg-emerald-50 border-emerald-200 text-emerald-800');
  }

  // ---------------------------------------------------------------- saringan + tabel
  function gambarSaringStatus() {
    el.statusWadah.textContent = '';
    var hit = {};
    if (data) data.laporan.forEach(function (l) { hit[l.status] = (hit[l.status] || 0) + 1; });
    [''].concat(STATUS_URUT).forEach(function (s) {
      var aktif = saring.status === s;
      var jml = s ? (hit[s] || 0) : (data ? data.laporan.length : 0);
      var b = tombol((s ? s.charAt(0) + s.slice(1).toLowerCase() : 'Semua') + ' (' + jml + ')', aktif ? UTAMA : GARIS, function () { saring.status = s; gambarTabel(); });
      b.setAttribute('aria-pressed', String(aktif));
      el.statusWadah.appendChild(b);
    });
  }

  function lolosSaring(l) {
    if (saring.status && l.status !== saring.status) return false;
    if (saring.kecamatan && l.kecamatan !== saring.kecamatan) return false;
    var q = saring.cari.trim().toUpperCase();
    if (q) {
      var isi = (l.nama + ' ' + (l.namaPenerima || '') + ' ' + l.nik + ' ' + l.rekeningLama + ' ' + l.rekeningBaru + ' ' + l.rekeningSekarang).toUpperCase();   // nama rekening ATAU nama KTP
      if (isi.indexOf(q) < 0) return false;
    }
    return true;
  }

  function sel(tr, isi, kelas) {
    var td = buat('td', 'px-3 py-2 align-top ' + (kelas || ''));
    if (typeof isi === 'string' || typeof isi === 'number') td.textContent = String(isi); else if (isi) td.appendChild(isi);
    tr.appendChild(td);
    return td;
  }
  function tautanDrive(url, teks) {
    if (typeof url !== 'string' || url.indexOf('https://drive.google.com/') !== 0) return null;
    var a = buat('a', 'text-blue-700 underline mr-2', teks);
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  /** "sekarang -> baru"; bagian yang berubah ditebalkan. */
  function selisih(lama, baru, adaBaru) {
    var d = buat('div', 'text-xs space-y-0.5');
    d.appendChild(buat('div', 'text-slate-500', lama || '-'));
    if (adaBaru && baru && baru !== lama) d.appendChild(buat('div', 'font-bold text-blue-800', '\u2192 ' + baru));
    return d;
  }

  function gambarTabel() {
    gambarSaringStatus();
    el.tabelWadah.textContent = '';
    el.catatanTabel.textContent = '';
    if (!data) { el.tabelWadah.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Memuat...')); gambarMassal(); return; }
    var daftar = data.laporan.filter(lolosSaring);
    if (data.laporan.length === 0) { el.tabelWadah.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Belum ada laporan untuk bulan ini.')); gambarMassal(); return; }
    if (daftar.length === 0) { el.tabelWadah.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Tidak ada laporan yang cocok dengan saringan.')); gambarMassal(); return; }
    var tampil = daftar.slice(0, MAKS_TAMPIL);

    var tabel = buat('table', 'w-full text-left border-collapse bg-white');
    var kepala = buat('tr', 'bg-slate-800 text-white text-xs font-semibold uppercase');
    var thCek = buat('th', 'px-3 py-2');
    var cekSemua = buat('input', 'accent-blue-600'); cekSemua.type = 'checkbox'; cekSemua.id = 'proses-cek-semua'; cekSemua.setAttribute('aria-label', 'Pilih semua yang tampil');
    cekSemua.checked = tampil.length > 0 && tampil.every(function (l) { return dipilih[l.id]; });
    cekSemua.addEventListener('change', function () {
      tampil.forEach(function (l) { if (cekSemua.checked) dipilih[l.id] = true; else delete dipilih[l.id]; });
      gambarTabel();
    });
    thCek.appendChild(cekSemua); kepala.appendChild(thCek);
    ['Penerima', 'Rekening', 'Nama Rekening', 'Pelapor / Berkas', 'Status', 'Aksi'].forEach(function (j) { kepala.appendChild(buat('th', 'px-3 py-2 whitespace-nowrap', j)); });
    var thead = buat('thead'); thead.appendChild(kepala); tabel.appendChild(thead);
    var badan = buat('tbody', 'text-sm text-slate-700 divide-y divide-slate-100');
    tampil.forEach(function (l) { badan.appendChild(barisLaporan(l)); });
    tabel.appendChild(badan);
    el.tabelWadah.appendChild(tabel);
    if (daftar.length > tampil.length) el.catatanTabel.textContent = 'Menampilkan ' + tampil.length + ' dari ' + daftar.length + ' laporan. Persempit dengan pencarian atau saringan.';
    gambarMassal();
  }

  function barisLaporan(l) {
    var tr = buat('tr', dipilih[l.id] ? 'bg-blue-50' : '');
    var cek = buat('input', 'accent-blue-600'); cek.type = 'checkbox'; cek.checked = !!dipilih[l.id]; cek.setAttribute('aria-label', 'Pilih ' + l.nama);
    cek.addEventListener('change', function () { if (cek.checked) dipilih[l.id] = true; else delete dipilih[l.id]; tr.className = cek.checked ? 'bg-blue-50' : ''; gambarMassal(); });
    sel(tr, cek);

    var p = buat('div', 'min-w-[160px]');
    p.appendChild(buat('div', 'font-semibold', l.nama));
    p.appendChild(buat('div', 'text-xs text-slate-500', samarkanNik(l.nik)));
    p.appendChild(buat('div', 'text-xs text-slate-500', l.layanan));
    p.appendChild(buat('div', 'text-xs text-slate-500', l.kecamatan + (l.kelurahan ? ' / ' + l.kelurahan : '')));
    p.appendChild(buat('div', 'text-xs font-semibold text-blue-800 mt-0.5', l.jenisPerbaikan));
    sel(tr, p);

    var adaRekBaru = !!l.rekeningBaru;
    sel(tr, selisih(l.rekeningSekarang || l.rekeningLama, l.rekeningBaru, adaRekBaru), 'whitespace-nowrap');
    var namaSekarang = l.namaRekeningSekarang || l.namaRekeningBank;
    sel(tr, selisih(namaSekarang, l.namaPadaRekening, true), 'min-w-[140px]');

    var pel = buat('div', 'text-xs min-w-[110px]');
    pel.appendChild(buat('div', null, l.pelapor));
    pel.appendChild(buat('div', 'text-slate-500', l.tanggal));
    var berkas = buat('div', 'mt-0.5');
    [tautanDrive(l.berkasKtp, 'KTP'), tautanDrive(l.berkasBuku, 'Buku Rekening')].forEach(function (a) { if (a) berkas.appendChild(a); });
    pel.appendChild(berkas);
    sel(tr, pel);

    var st = buat('div', 'space-y-0.5 min-w-[150px]');
    st.appendChild(lencana(l.status, LABEL_STATUS[l.status] || 'bg-slate-200 text-slate-600'));
    if (l.perbaikanKe) st.appendChild(buat('div', 'text-[11px] font-semibold text-slate-600', 'Perbaikan ke-' + l.perbaikanKe));
    if (l.status === 'KENDALA') {
      st.appendChild(buat('div', 'text-[11px] font-semibold text-rose-700 break-words', 'Kendala: ' + (l.kendala || '-')));
      if (l.catatanAdmin) st.appendChild(buat('div', 'text-[11px] text-slate-600 break-words', 'Catatan: ' + l.catatanAdmin));
    }
    (l.peringatan || []).forEach(function (w) {
      st.appendChild(buat('div', 'text-[11px] font-semibold break-words ' + (w.bisaDikonfirmasi ? 'text-amber-700' : 'text-red-700'), (w.bisaDikonfirmasi ? '\u26A0 ' : '\u26D4 ') + w.pesan));
    });
    sel(tr, st, 'whitespace-normal');

    var aksi = buat('div', 'flex flex-wrap gap-1 min-w-[120px]');
    if (l.status === 'DIUSULKAN' || l.status === 'KENDALA') {
      var pr = tombol(l.status === 'KENDALA' ? 'Proses ulang' : 'Proses', UTAMA + ' !py-1 !min-h-[30px]', function () { bukaDialogProses([l.id]); });
      if (!l.bolehProses) { pr.disabled = true; pr.title = 'Ada masalah yang menghalangi (lihat peringatan di kolom Status).'; }
      aksi.appendChild(pr);
    }
    if (l.status === 'DIUSULKAN' || l.status === 'DIPROSES') aksi.appendChild(tombol('Kendala', AMBER + ' !py-1 !min-h-[30px]', function () { bukaDialogKendala([l.id]); }));
    if (l.status === 'DIPROSES') {
      aksi.appendChild(tombol('Sudah Dibayarkan', HIJAU + ' !py-1 !min-h-[30px]', function () { tandaiDibayar([l.id], null); }));
      var g = gelombangDari(l.perbaikanId);
      var bt = tombol('Batalkan Proses', BAHAYA + ' !py-1 !min-h-[30px]', function () { bukaDialogBatal(l); });
      if (g && g.terkunci) { bt.disabled = true; bt.title = 'Gelombang sudah dikunci (sudah diserahkan ke bendahara). Gunakan Kendala.'; }
      aksi.appendChild(bt);
    }
    sel(tr, aksi);
    return tr;
  }

  // ---------------------------------------------------------------- aksi massal
  function gambarMassal() {
    var n = jumlahDipilih();
    el.massal.textContent = '';
    el.massal.classList.toggle('hidden', n === 0);
    if (n === 0) return;
    var batas = (ringkasan && ringkasan.batasMassal) || 200;
    el.massal.appendChild(buat('span', 'text-xs font-bold text-blue-900', n + ' laporan dipilih' + (n > batas ? ' (maksimal ' + batas + ' per kiriman)' : '')));
    el.massal.appendChild(tombol('Proses terpilih', UTAMA, function () { bukaDialogProses(laporanDipilih().map(function (l) { return l.id; })); }));
    el.massal.appendChild(tombol('Tandai Sudah Dibayarkan', HIJAU, function () { tandaiDibayar(laporanDipilih().map(function (l) { return l.id; }), null); }));
    el.massal.appendChild(tombol('Tandai Kendala', AMBER, function () { bukaDialogKendala(laporanDipilih().map(function (l) { return l.id; })); }));
    el.massal.appendChild(tombol('Hapus pilihan', GARIS, function () { dipilih = {}; gambarTabel(); }));
  }

  // ---------------------------------------------------------------- dialog sederhana (dibangun sendiri agar bisa berisi kolom isian)
  function tutupDialog() {
    if (dialog) { urutanPratinjau++; dialog.akar.remove(); dialog = null; }
  }
  function bukaDialog(judul, isi, tombolBawah) {
    tutupDialog();
    // Lapisan 460: di atas modal aplikasi (<= 450), DI BAWAH toast (500) dan modal login (500) agar pesan & login ulang tetap terlihat.
    // Fokus, kunci gulir, dan jebakan Tab diurus modal-a11y.js (mengenali overlay "fixed inset-0" ber-id); ESC ditangani di sini.
    var akar = buat('div', 'fixed inset-0 z-[460] flex items-center justify-center bg-slate-900/50 p-3');
    akar.id = 'proses-dialog';
    akar.setAttribute('role', 'dialog'); akar.setAttribute('aria-modal', 'true'); akar.setAttribute('aria-label', judul);
    var kartu = buat('div', 'bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-3');
    kartu.appendChild(buat('h3', 'text-base font-bold text-slate-800', judul));
    kartu.appendChild(isi);
    var bawah = buat('div', 'flex flex-wrap justify-end gap-2 pt-2');
    tombolBawah.forEach(function (t) { bawah.appendChild(t); });
    kartu.appendChild(bawah);
    akar.appendChild(kartu);
    akar.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sibuk) tutupDialog(); });
    document.body.appendChild(akar);
    dialog = { akar: akar };
    return akar;
  }
  function kotakTeks(id, label, tinggi) {
    var w = buat('div', 'space-y-1');
    var lb = buat('label', 'text-xs font-semibold text-slate-600', label); lb.htmlFor = id; w.appendChild(lb);
    var t = buat('textarea', KOTAK); t.id = id; t.rows = tinggi || 3; t.maxLength = 300;
    w.appendChild(t);
    return { wadah: w, input: t };
  }

  // ---------------------------------------------------------------- dialog Proses (pratinjau -> konfirmasi -> tulis)
  function bukaDialogProses(ids) {
    var batas = (ringkasan && ringkasan.batasMassal) || 200;
    if (ids.length === 0) { toast('Pilih setidaknya satu laporan.', 'peringatan'); return; }
    if (ids.length > batas) { toast('Maksimal ' + batas + ' laporan per kiriman. Kurangi pilihan, lalu ulangi.', 'peringatan'); return; }
    var terbuka = data.gelombang.filter(function (g) { return !g.terkunci; });
    var kf = { rekeningBerubah: false, tidakAktif: false, prosesUlang: false, catatan: '' };
    var tujuan = { mode: 'BARU' };

    var isi = buat('div', 'space-y-3 text-sm text-slate-700');
    var kotakTujuan = buat('div', 'space-y-1');
    var lt = buat('label', 'text-xs font-semibold text-slate-600', 'Masukkan ke gelombang'); lt.htmlFor = 'proses-tujuan'; kotakTujuan.appendChild(lt);
    var pilih = buat('select', KOTAK); pilih.id = 'proses-tujuan';
    var oBaru = buat('option', null, 'Gelombang baru (Perbaikan ke-' + (data.gelombang.reduce(function (m, g) { return Math.max(m, g.ke); }, 0) + 1) + ')'); oBaru.value = 'BARU'; pilih.appendChild(oBaru);
    terbuka.forEach(function (g) { var o = buat('option', null, 'Tambahkan ke Perbaikan ke-' + g.ke + ' (' + g.jumlah + ' penerima)'); o.value = String(g.id); pilih.appendChild(o); });
    kotakTujuan.appendChild(pilih);
    isi.appendChild(kotakTujuan);
    var hasil = buat('div', 'space-y-2'); hasil.id = 'proses-pratinjau';
    isi.appendChild(hasil);
    var konfWadah = buat('div', 'space-y-2'); konfWadah.id = 'proses-konfirmasi';
    isi.appendChild(konfWadah);
    // Galat saat menekan Proses ditampilkan DI DALAM dialog (toast juga muncul, tetapi bisa luput dari perhatian).
    var galatProses = buat('p', 'hidden text-sm font-semibold text-rose-700 break-words'); galatProses.id = 'proses-dialog-galat';
    galatProses.setAttribute('role', 'alert');
    isi.appendChild(galatProses);

    var btnBatal = tombol('Batal', GARIS, function () { if (!sibuk) tutupDialog(); });
    var btnYa = tombol('Proses', UTAMA, jalankan);
    btnYa.id = 'proses-dialog-ya'; btnYa.disabled = true;
    bukaDialog('Proses ' + ids.length + ' laporan', isi, [btnBatal, btnYa]);

    var akarDialog = dialog && dialog.akar;
    var token = tokenDipakai;
    var bulanIni = bulan;
    var ctlCat = null;      // kolom catatan proses ulang: dibuat sekali, dipasang ulang (nilai & kursor tidak hilang saat pratinjau diulang)
    var tundaCatatan = 0;
    var kodeTampil = {};
    var kotakCat = null;

    pilih.addEventListener('change', function () {
      tujuan = pilih.value === 'BARU' ? { mode: 'BARU' } : { mode: 'TAMBAH', perbaikanId: Number(pilih.value) };
      periksa();
    });

    function nama(d) { return (d.nama || 'Laporan #' + d.id) + (d.nik ? ' (' + samarkanNik(d.nik) + ')' : ''); }
    function periksa() {
      var nomor = ++urutanPratinjau;
      btnYa.disabled = true;
      hasil.textContent = ''; hasil.appendChild(buat('p', 'text-xs text-slate-500', 'Memeriksa...'));
      server('pratinjauProsesRetur', [bulanIni, ids, tujuan, kf]).then(function (res) {
        if (nomor !== urutanPratinjau || !dialog || dialog.akar !== akarDialog || !masihSah(token)) return;
        gambarPratinjau(res);
      }).catch(function (e) {
        if (nomor !== urutanPratinjau || !dialog || dialog.akar !== akarDialog) return;
        hasil.textContent = ''; hasil.appendChild(buat('p', 'text-xs text-rose-700', 'Gagal memeriksa. Tutup dialog lalu coba lagi.'));
        toastGalat(e);
      });
    }
    function gambarPratinjau(res) {
      hasil.textContent = '';
      if (!res || !res.sukses) { hasil.appendChild(buat('p', 'text-sm text-rose-700 font-semibold', (res && res.pesan) || 'Gagal memeriksa.')); return; }
      var r = res.ringkasan || {};
      var ringkas = buat('div', 'rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-1');
      ringkas.appendChild(buat('div', 'font-bold text-blue-900', res.akanDiproses + ' laporan akan diproses ke Perbaikan ke-' + res.ke + ' bulan ' + res.bulan + '.'));
      ringkas.appendChild(buat('div', 'text-xs', r.nomorDiganti + ' nomor rekening diganti, ' + r.namaDiperbaiki + ' nama rekening diperbaiki, ' + r.tanpaPerubahan + ' tanpa perubahan data (mis. dorman).'));
      ringkas.appendChild(buat('div', 'text-xs text-slate-600', 'Data penerima langsung diperbarui dan tercatat di Riwayat Edit. Daftar pembayaran yang dibuat SESUDAH ini memakai rekening baru; daftar yang sudah dibuat tidak berubah.'));
      if (data.daftarPembayaranBulanIni > 0) ringkas.appendChild(buat('div', 'text-xs font-semibold text-amber-800', 'Perhatian: bulan ini sudah ada ' + data.daftarPembayaranBulanIni + ' daftar pembayaran. Daftar itu tidak ikut berubah; buat ulang bila perlu.'));
      hasil.appendChild(ringkas);

      var tolak = res.ditolak || [];
      var perluKonf = {};
      var tidakBisa = [];
      tolak.forEach(function (d) {
        if (d.bisaDikonfirmasi) { (perluKonf[d.kode] = perluKonf[d.kode] || []).push(d); } else tidakBisa.push(d);
      });
      if (tidakBisa.length) {
        var k = buat('div', 'rounded-lg border border-red-200 bg-red-50 p-3 space-y-1');
        k.appendChild(buat('div', 'font-bold text-red-800', tidakBisa.length + ' laporan TIDAK dapat diproses:'));
        var ul = buat('ul', 'list-disc pl-5 text-xs text-red-800 space-y-0.5');
        tidakBisa.slice(0, 20).forEach(function (d) { ul.appendChild(buat('li', null, nama(d) + ': ' + d.alasan)); });
        if (tidakBisa.length > 20) ul.appendChild(buat('li', null, '... dan ' + (tidakBisa.length - 20) + ' lainnya.'));
        k.appendChild(ul);
        hasil.appendChild(k);
      }
      gambarKonfirmasi(perluKonf);
      btnYa.disabled = res.akanDiproses === 0;
      btnYa.textContent = res.akanDiproses > 0 ? 'Proses ' + res.akanDiproses + ' laporan' : 'Tidak ada yang dapat diproses';
    }
    /** Kotak centang konfirmasi untuk yang bisa dikonfirmasi; mencentang menjalankan pratinjau ulang. */
    function gambarKonfirmasi(perluKonf) {
      var fokus = document.activeElement && document.activeElement.id;
      var kursor = ctlCat && document.activeElement === ctlCat ? ctlCat.selectionStart : null;
      konfWadah.textContent = '';
      var butir = [
        ['REKENING_BERUBAH', 'rekeningBerubah', 'laporan nomor rekening penerimanya SUDAH BERUBAH sejak dilaporkan. Saya sudah memeriksanya dan tetap ingin memproses.'],
        ['TIDAK_AKTIF', 'tidakAktif', 'laporan penerimanya berstatus TIDAK AKTIF. Tetap proses.'],
        ['PROSES_ULANG', 'prosesUlang', 'laporan berstatus KENDALA. Saya ingin memprosesnya ulang.']
      ];
      var perluCatatan = kf.prosesUlang || !!perluKonf.CATATAN_WAJIB;
      butir.forEach(function (b) {
        var n = (perluKonf[b[0]] || []).length;
        var sudah = kf[b[1]];
        if (n === 0 && !sudah) return;
        if (n > 0) kodeTampil[b[0]] = n;
        var jml = n > 0 ? n : kodeTampil[b[0]] || 0;
        var baris = buat('label', 'flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900');
        var cek = buat('input', 'accent-amber-600 mt-0.5'); cek.type = 'checkbox'; cek.checked = sudah; cek.id = 'proses-konf-' + b[1];
        cek.addEventListener('change', function () { kf[b[1]] = cek.checked; periksa(); });
        baris.appendChild(cek);
        baris.appendChild(buat('span', null, jml + ' ' + b[2]));
        konfWadah.appendChild(baris);
      });
      if (perluCatatan) {
        if (!kotakCat) {
          kotakCat = kotakTeks('proses-catatan', 'Catatan proses ulang (wajib, minimal 5 karakter)', 2);
          kotakCat.input.value = kf.catatan || '';
          // Pratinjau diulang setelah berhenti mengetik (bukan saat 'change'): klik tombol Proses tidak boleh hilang karena tombol dinonaktifkan di tengah klik.
          kotakCat.input.addEventListener('input', function () {
            kf.catatan = kotakCat.input.value;
            btnYa.disabled = true;
            clearTimeout(tundaCatatan);
            tundaCatatan = setTimeout(function () { if (dialog && dialog.akar === akarDialog) periksa(); }, 500);
          });
          ctlCat = kotakCat.input;
        }
        konfWadah.appendChild(kotakCat.wadah);
      }
      if (fokus) { var f = document.getElementById(fokus); if (f) { f.focus(); if (kursor != null && f.setSelectionRange) f.setSelectionRange(kursor, kursor); } }
    }
    function jalankan() {
      if (sibuk) return;
      clearTimeout(tundaCatatan);
      if (ctlCat) kf.catatan = ctlCat.value;
      sibuk = true;
      galatProses.textContent = ''; galatProses.classList.add('hidden');
      setTombolMemuat(btnYa, 'Memproses...');
      btnBatal.disabled = true; pilih.disabled = true;
      konfWadah.querySelectorAll('input,textarea').forEach(function (x) { x.disabled = true; });
      server('prosesLaporRetur', [bulanIni, ids, tujuan, kf]).then(function (res) {
        sibuk = false;
        if (!masihSah(token)) return;
        if (res && res.sukses) {
          var t = res.pesan || 'Laporan diproses.';
          if (res.ditolak && res.ditolak.length) t += ' ' + res.ditolak.length + ' laporan tidak diproses (lihat peringatan di tabel).';
          toast(t, 'sukses');
          tutupDialog();
          dipilih = {};
          tampilPasca({ perbaikanId: res.perbaikanId, ke: res.ke, jumlah: res.diproses });
          return segarkanSetelahAksi();
        }
        toast((res && res.pesan) || 'Gagal memproses.', 'gagal');
        if (dialog && dialog.akar === akarDialog) {
          galatProses.textContent = 'Gagal memproses: ' + ((res && res.pesan) || 'silakan coba lagi.');
          galatProses.classList.remove('hidden');
          pulihkanTombol(btnYa); btnBatal.disabled = false; pilih.disabled = false; konfWadah.querySelectorAll('input,textarea').forEach(function (x) { x.disabled = false; }); periksa(); }
      }).catch(function (e) {
        sibuk = false;
        toastGalat(e);
        // Gagal di jalan: mungkin sudah tertulis. Daftar dimuat ulang agar keadaan sebenarnya terlihat.
        if (masihSah(token)) { tutupDialog(); return segarkanSetelahAksi(); }
      });
    }
    periksa();
  }

  // ---------------------------------------------------------------- Kendala
  function bukaDialogKendala(ids) {
    if (ids.length === 0) { toast('Pilih setidaknya satu laporan.', 'peringatan'); return; }
    var pilihan = data.laporan.filter(function (l) { return ids.indexOf(l.id) >= 0; });
    var statuses = {};
    pilihan.forEach(function (l) { statuses[l.status] = true; });
    var daftarStatus = Object.keys(statuses);
    if (daftarStatus.length !== 1 || (daftarStatus[0] !== 'DIUSULKAN' && daftarStatus[0] !== 'DIPROSES')) {
      toast('Tandai Kendala hanya untuk laporan DIUSULKAN atau DIPROSES, dan statusnya harus sama dalam satu kiriman.', 'peringatan');
      return;
    }
    var sebelum = daftarStatus[0] === 'DIUSULKAN';
    var opsi = (ringkasan && ringkasan.kendala) ? (sebelum ? ringkasan.kendala.sebelumProses : ringkasan.kendala.sesudahProses) : [];
    var isi = buat('div', 'space-y-3');
    isi.appendChild(buat('p', 'text-xs text-slate-600', sebelum
      ? 'Kendala sebelum diproses (berkas atau isian laporan bermasalah). Petugas akan melihat alasannya dan dapat memperbarui laporan.'
      : 'Kendala dari bank sesudah diproses. Petugas akan melihat alasannya dan dapat memperbarui laporan; laporan lalu diproses ulang.'));
    var w = buat('div', 'space-y-1');
    var lb = buat('label', 'text-xs font-semibold text-slate-600', 'Jenis kendala'); lb.htmlFor = 'proses-kendala'; w.appendChild(lb);
    var s = buat('select', KOTAK); s.id = 'proses-kendala';
    var o0 = buat('option', null, '- pilih -'); o0.value = ''; s.appendChild(o0);
    opsi.forEach(function (k) { var o = buat('option', null, k); o.value = k; s.appendChild(o); });
    w.appendChild(s); isi.appendChild(w);
    var cat = kotakTeks('proses-kendala-catatan', 'Catatan untuk petugas (wajib bila "LAINNYA", minimal 5 karakter)', 3);
    isi.appendChild(cat.wadah);
    var galat = buat('p', 'text-xs text-rose-700 min-h-[1rem]'); galat.id = 'proses-kendala-galat'; isi.appendChild(galat);
    var btnBatal = tombol('Batal', GARIS, function () { if (!sibuk) tutupDialog(); });
    var btnYa = tombol('Tandai ' + ids.length + ' laporan Kendala', AMBER, function () {
      if (sibuk) return;
      galat.textContent = '';
      if (!s.value) { galat.textContent = 'Pilih jenis kendala.'; s.focus(); return; }
      if (s.value === 'LAINNYA' && cat.input.value.trim().length < 5) { galat.textContent = 'Kendala LAINNYA wajib disertai catatan (minimal 5 karakter).'; cat.input.focus(); return; }
      sibuk = true; setTombolMemuat(btnYa, 'Menyimpan...'); btnBatal.disabled = true;
      var token = tokenDipakai;
      server('tandaiKendalaLaporRetur', [bulan, ids, s.value, cat.input.value]).then(function (res) {
        sibuk = false;
        if (!masihSah(token)) return;
        if (res && res.sukses) {
          toast(res.pesan + (res.ditolak && res.ditolak.length ? ' ' + res.ditolak.length + ' laporan tidak berubah.' : ''), 'sukses');
          tutupDialog(); dipilih = {};
          return segarkanSetelahAksi();
        }
        galat.textContent = (res && res.pesan) || 'Gagal menyimpan.';
        pulihkanTombol(btnYa); btnBatal.disabled = false;
      }).catch(function (e) { sibuk = false; toastGalat(e); if (masihSah(token)) { tutupDialog(); return segarkanSetelahAksi(); } });
    });
    bukaDialog('Tandai Kendala', isi, [btnBatal, btnYa]);
  }

  // ---------------------------------------------------------------- Sudah Dibayarkan
  function tandaiDibayar(ids, perbaikanId) {
    if (!perbaikanId && ids.length === 0) { toast('Pilih setidaknya satu laporan.', 'peringatan'); return; }
    if (sibuk) return;
    var token = tokenDipakai;
    var n = perbaikanId ? (function () { var g = gelombangDari(perbaikanId); return g ? g.jumlah : 0; })() : ids.length;
    konfirmasiAksi({
      judul: perbaikanId ? 'Tandai seluruh gelombang Sudah Dibayarkan?' : 'Tandai Sudah Dibayarkan?',
      pesan: (perbaikanId ? 'Semua laporan berstatus DIPROSES pada gelombang ini (' + n + ' penerima)' : ids.length + ' laporan') + ' akan ditandai SUDAH DIBAYARKAN. Status ini FINAL dan tidak dapat dibatalkan.',
      tipe: 'warning', teksKonfirmasi: 'Tandai Dibayarkan'
    }).then(function (ya) {
      if (!ya || !masihSah(token)) return null;
      sibuk = true;
      return server('tandaiDibayarLaporRetur', [bulan, perbaikanId ? [] : ids, perbaikanId || null]).then(function (res) {
        sibuk = false;
        if (!masihSah(token)) return;
        if (res && res.sukses) { toast(res.pesan + (res.ditolak && res.ditolak.length ? ' ' + res.ditolak.length + ' laporan dilewati.' : ''), 'sukses'); dipilih = {}; }
        else toast((res && res.pesan) || 'Gagal menyimpan.', 'gagal');
        return segarkanSetelahAksi();
      });
    }).catch(function (e) { sibuk = false; toastGalat(e); if (masihSah(token)) return segarkanSetelahAksi(); });
  }

  // ---------------------------------------------------------------- Batalkan Proses
  function bukaDialogBatal(l) {
    var isi = buat('div', 'space-y-3');
    isi.appendChild(buat('p', 'text-sm text-slate-700', 'Batalkan proses ' + l.nama + ' (' + samarkanNik(l.nik) + ') dari Perbaikan ke-' + l.perbaikanKe + '? Laporan kembali DIUSULKAN dan dikeluarkan dari gelombang. Rekening penerima dikembalikan ke keadaan sebelum diproses bila belum diubah sesudahnya.'));
    var a = kotakTeks('proses-batal-alasan', 'Alasan pembatalan (wajib, minimal 10 karakter)', 3);
    isi.appendChild(a.wadah);
    var galat = buat('p', 'text-xs text-rose-700 min-h-[1rem]'); galat.id = 'proses-batal-galat'; isi.appendChild(galat);
    var btnBatal = tombol('Kembali', GARIS, function () { if (!sibuk) tutupDialog(); });
    var btnYa = tombol('Batalkan Proses', BAHAYA, function () {
      if (sibuk) return;
      galat.textContent = '';
      if (a.input.value.trim().length < 10) { galat.textContent = 'Alasan wajib diisi (minimal 10 karakter).'; a.input.focus(); return; }
      sibuk = true; setTombolMemuat(btnYa, 'Membatalkan...'); btnBatal.disabled = true;
      var token = tokenDipakai;
      server('batalkanProsesLaporRetur', [l.id, a.input.value]).then(function (res) {
        sibuk = false;
        if (!masihSah(token)) return;
        if (res && res.sukses) { toast(res.pesan || 'Proses dibatalkan.', 'sukses'); tutupDialog(); return segarkanSetelahAksi(); }
        galat.textContent = (res && res.pesan) || 'Gagal membatalkan.';
        pulihkanTombol(btnYa); btnBatal.disabled = false;
      }).catch(function (e) { sibuk = false; toastGalat(e); if (masihSah(token)) { tutupDialog(); return segarkanSetelahAksi(); } });
    });
    bukaDialog('Batalkan Proses', isi, [btnBatal, btnYa]);
  }

  // ---------------------------------------------------------------- Gelombang
  function gambarGelombang() {
    el.gelombang.textContent = '';
    if (!data) return;
    if (data.gelombang.length === 0) { el.gelombang.appendChild(buat('p', 'text-xs text-slate-500', 'Belum ada gelombang. Gelombang dibuat otomatis saat laporan pertama diproses.')); return; }
    data.gelombang.forEach(function (g) {
      var k = buat('div', 'rounded-xl border-2 p-3 flex flex-wrap items-center gap-3 ' + (g.terkunci ? 'border-slate-300 bg-slate-50' : 'border-blue-300 bg-blue-50'));
      k.setAttribute('data-gelombang', String(g.ke));
      var info = buat('div', 'flex-1 min-w-[200px] space-y-0.5');
      var judul = buat('div', 'flex items-center gap-2');
      judul.appendChild(buat('span', 'font-bold text-slate-800', 'Perbaikan ke-' + g.ke));
      judul.appendChild(lencana(g.terkunci ? 'Terkunci' : 'Terbuka', g.terkunci ? 'bg-slate-200 text-slate-700' : 'bg-blue-100 text-blue-800'));
      info.appendChild(judul);
      info.appendChild(buat('div', 'text-xs text-slate-600', g.jumlah + ' penerima, total ' + rupiah(g.total)));
      info.appendChild(buat('div', 'text-xs text-slate-500', 'Dibuat ' + g.dibuatOleh + ' pada ' + g.dibuatAt + (g.terkunci ? '; dikunci ' + g.dikunciOleh + ' pada ' + g.dikunciAt : '')));
      k.appendChild(info);
      var aksi = buat('div', 'flex flex-wrap gap-2');
      var unduh = tombol('Unduh Excel Bendahara', UTAMA, function () { unduhBendahara(g.id, g.ke, unduh); });
      unduh.disabled = g.jumlah === 0; if (g.jumlah === 0) unduh.title = 'Gelombang masih kosong.';
      aksi.appendChild(unduh);
      var diproses = data.laporan.filter(function (l) { return l.perbaikanId === g.id && l.status === 'DIPROSES'; }).length;
      var bayar = tombol('Tandai seluruh gelombang Sudah Dibayarkan', HIJAU, function () { tandaiDibayar([], g.id); });
      bayar.disabled = diproses === 0; if (diproses === 0) bayar.title = 'Tidak ada laporan berstatus DIPROSES di gelombang ini.';
      aksi.appendChild(bayar);
      if (!g.terkunci) {
        var kunci = tombol('Kunci', GARIS, function () { kunciGelombang(g); });
        kunci.disabled = g.jumlah === 0; if (g.jumlah === 0) kunci.title = 'Gelombang masih kosong.';
        aksi.appendChild(kunci);
        if (g.jumlah === 0) aksi.appendChild(tombol('Hapus', BAHAYA, function () { hapusGelombang(g); }));
      }
      k.appendChild(aksi);
      el.gelombang.appendChild(k);
    });
  }

  function kunciGelombang(g) {
    var token = tokenDipakai;
    konfirmasiAksi({
      judul: 'Kunci Perbaikan ke-' + g.ke + '?',
      pesan: 'Gelombang ini berisi ' + g.jumlah + ' penerima. Sesudah dikunci tidak dapat ditambah dan prosesnya tidak dapat dibatalkan lagi (gunakan Kendala bila ada masalah). Kunci setelah berkas diserahkan ke bendahara.',
      tipe: 'warning', teksKonfirmasi: 'Kunci'
    }).then(function (ya) {
      if (!ya || !masihSah(token)) return null;
      return server('kunciPerbaikanRetur', [g.id]).then(function (res) {
        if (!masihSah(token)) return;
        toast((res && res.pesan) || 'Selesai.', res && res.sukses ? 'sukses' : 'gagal');
        return segarkanSetelahAksi();
      });
    }).catch(function (e) { toastGalat(e); if (masihSah(token)) return segarkanSetelahAksi(); });
  }
  function hapusGelombang(g) {
    var token = tokenDipakai;
    konfirmasiAksi({ judul: 'Hapus Perbaikan ke-' + g.ke + '?', pesan: 'Gelombang kosong ini akan dihapus.', tipe: 'danger', teksKonfirmasi: 'Hapus' }).then(function (ya) {
      if (!ya || !masihSah(token)) return null;
      return server('hapusPerbaikanRetur', [g.id]).then(function (res) {
        if (!masihSah(token)) return;
        toast((res && res.pesan) || 'Selesai.', res && res.sukses ? 'sukses' : 'gagal');
        return segarkanSetelahAksi();
      });
    }).catch(function (e) { toastGalat(e); if (masihSah(token)) return segarkanSetelahAksi(); });
  }

  // ---------------------------------------------------------------- unduh Excel (disusun di browser)
  var muatModulExcel = null;
  function modulExcel() {
    if (global.djpmProsesReturExcel) return Promise.resolve(global.djpmProsesReturExcel);
    if (muatModulExcel) return muatModulExcel;
    muatModulExcel = new Promise(function (resolve, reject) {
      var sk = document.createElement('script');
      sk.src = '/js/app-proses-retur-excel.js' + (VERSI ? '?v=' + VERSI : '');
      sk.onload = function () { muatModulExcel = null; if (global.djpmProsesReturExcel) resolve(global.djpmProsesReturExcel); else reject(new Error('Modul Excel gagal dimuat.')); };
      sk.onerror = function () { muatModulExcel = null; sk.remove(); reject(new Error('Modul Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); };
      document.head.appendChild(sk);
    });
    return muatModulExcel;
  }
  /** Ambil data (server) + susun berkas (browser) + unduh. Berhenti diam-diam bila sudah keluar/ganti akun selama menunggu. */
  function unduhDengan(btn, ambil, susun, namaBerkas) {
    if (btn.disabled) return;
    var token = tokenDipakai;
    var tekAwal = btn.textContent;
    setTombolMemuat(btn, 'Menyiapkan...');
    return Promise.all([ambil(), modulExcel()]).then(function (h) {
      if (!masihSah(token)) return;
      var res = h[0], modul = h[1];
      if (!res || !res.sukses) { toast((res && res.pesan) || 'Gagal mengambil data.', 'gagal'); return; }
      return susun(modul, res).then(function (isi) {
        if (!masihSah(token)) return;   // jangan mengunduh data penerima ke perangkat pengguna berikutnya
        modul.simpanBerkas(isi, namaBerkas(modul, res));
        toast('Berkas ' + namaBerkas(modul, res) + ' diunduh.', 'sukses');
      });
    }).catch(toastGalat).then(function () { if (btn.isConnected) { pulihkanTombol(btn); btn.textContent = tekAwal; } });
  }
  function unduhBendahara(perbaikanId, ke, btn) {
    return unduhDengan(btn, function () { return server('ambilPerbaikanRetur', [perbaikanId]); },
      function (modul, res) { return modul.susunBendahara(res.perbaikan, res.baris); },
      function (modul, res) { return modul.namaBerkasBendahara(res.perbaikan.bulan, res.perbaikan.ke); });
  }
  function unduhRekap(btn) {
    var b = bulan;
    return unduhDengan(btn, function () { return server('rekapProsesRetur', [b]); },
      function (modul, res) { return modul.susunRekap(res); },
      function (modul, res) { return modul.namaBerkasRekap(res.bulan); });
  }
  /** Pemberitahuan tetap sesudah Proses berhasil, dengan tombol unduh Excel bendahara gelombang itu. */
  function tampilPasca(info) {
    if (!el.pasca) return;
    el.pasca.textContent = '';
    el.pasca.classList.toggle('hidden', !info);
    if (!info) return;
    el.pasca.appendChild(buat('span', 'font-semibold', info.jumlah + ' laporan diproses ke Perbaikan ke-' + info.ke + '. Unduh Excel untuk bendahara?'));
    var u = tombol('Unduh Excel Bendahara', UTAMA, function () { unduhBendahara(info.perbaikanId, info.ke, u); });
    u.id = 'proses-pasca-unduh';
    el.pasca.appendChild(u);
    el.pasca.appendChild(tombol('Tutup', GARIS, function () { tampilPasca(null); }));
  }

  // ---------------------------------------------------------------- reset / kosongkan / buka
  function resetHalaman() {
    saring = { status: '', cari: '', kecamatan: '' };
    dipilih = {};
    tampilPasca(null);
    el.cari.value = ''; el.kec.value = '';
    gambarTabel();
    toast('Halaman Proses Retur dikosongkan. Bulan ' + bulan + ' tetap dipilih.', 'sukses');
  }

  /** Kosongkan layar dan semua data (dipanggil saat keluar/ganti akun): isi tidak boleh tersisa di DOM untuk pengguna berikutnya. */
  function kosongkan() {
    urutanRingkasan++; urutanDaftar++; urutanPratinjau++;
    tutupDialog();
    ringkasan = null; bulan = ''; data = null; dipilih = {}; saring = { status: '', cari: '', kecamatan: '' }; tokenDipakai = ''; sibuk = false;
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  // Pembaruan aplikasi menunda muat ulang otomatis selama formSedangDiisi() benar: dialog yang terbuka ikut dihitung.
  var formSedangDiisiAsli = typeof global.formSedangDiisi === 'function' ? global.formSedangDiisi : null;
  global.formSedangDiisi = function () {
    if (dialog) return true;
    return formSedangDiisiAsli ? formSedangDiisiAsli.apply(this, arguments) : false;
  };

  global.djpmProsesRetur = {
    kosongkan: kosongkan,
    /** Dipanggil tiap tab Proses Retur dibuka: bangun sekali (per akun), segarkan data. */
    buka: function (wadah) {
      if (!adalahUtama()) return;
      var token = (dataPengguna && dataPengguna.token) || '';
      if (!el.akar || el.wadah !== wadah || token !== tokenDipakai) {
        tutupDialog();
        tokenDipakai = token; ringkasan = null; bulan = ''; data = null; dipilih = {}; saring = { status: '', cari: '', kecamatan: '' };
        urutanDaftar++; urutanPratinjau++;
        bangun(wadah);
      }
      muatRingkasan(false);
    }
  };
})(window);
