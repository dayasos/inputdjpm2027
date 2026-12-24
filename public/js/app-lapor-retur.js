// Retur & Kematian > Lapor Retur (Admin Utama, Kecamatan, Kemenag; MUI dan Verifikator tidak). Rencana: plans/plan-lapor-retur.md (Tahap 5).
// Dimuat saat tab Lapor Retur pertama kali dibuka (app-retur-kematian.js). Semua aturan ditegakkan di SERVER (domains/laporRetur.ts);
// layar hanya kenyamanan. Semua teks dari server ditulis lewat textContent (bukan HTML). Foto dikompres di browser (kompresGambar dari
// app-transaksi.js), lalu dikirim sebagai base64 lewat satu aksi simpanLaporRetur. Tidak memakai unggahBerkasDenganIzin: laporan retur
// tidak terikat periode input.
(function (global) {
  'use strict';

  var MAKS_BYTE = 2 * 1024 * 1024;   // sama dengan server dan skrip Drive
  var MAKS_TAMPIL = 200;             // baris tabel retur yang digambar sekaligus (Admin Utama bisa memegang ribuan)
  var MIME_OK = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
  var EKSTENSI_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' };
  var BERKAS = [['KTP', 'Foto KTP Penerima'], ['BUKU_REKENING', 'Foto Buku Rekening']];
  var LABEL_STATUS = { 'DIUSULKAN': 'bg-sky-100 text-sky-800', 'DIPROSES': 'bg-amber-100 text-amber-800', 'KENDALA': 'bg-rose-100 text-rose-800', 'SUDAH DIBAYARKAN': 'bg-emerald-100 text-emerald-800', 'DIBATALKAN': 'bg-slate-200 text-slate-600' };

  var el = {};              // elemen layar
  var tokenDipakai = '';    // token sesi saat layar dibangun: ganti akun = bangun ulang (data akun lama tidak boleh tersisa)
  var konteks = null;       // { bulan:[{bulan,cocok}], jenisPerbaikan:[{kode,rekeningBaru}], profil }
  var bulan = '';
  var dataRetur = null;     // baris retur dalam akses (dari server)
  var dataLaporan = null;   // laporan dalam akses (dari server)
  var urutanKonteks = 0, urutanRetur = 0, urutanLaporan = 0, urutanPeriksa = 0;
  var formAktif = null;     // { sumber, bulan, berkas:{KTP,BUKU_REKENING}, memproses, nomor, mengirim }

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
  var UTAMA = 'bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50 disabled:cursor-not-allowed';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100';
  var BAHAYA = 'bg-red-50 hover:bg-red-100 text-red-700 border border-red-200';
  // Bingkai kolom isian = warna tab Lapor Retur (teal; lihat TAB_DALAM di app-retur-kematian.js).
  var KOTAK = 'w-full px-3 py-2 border-2 border-teal-400 rounded-lg text-sm bg-white hover:border-teal-500 focus:ring-2 focus:ring-teal-200 focus:border-teal-600 outline-none';

  function server(aksi, args) {
    return new Promise(function (resolve, reject) {
      var run = global.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      run[aksi].apply(run, [dataPengguna.token].concat(args || []));
    });
  }
  function toast(pesan, jenis) { tampilkanToast(pesan, jenis); }
  // Tabel retur & laporan dimuat bersamaan: saat sinyal putus keduanya gagal dengan pesan yang sama. Tampilkan sekali saja.
  var galatTerakhir = { pesan: '', waktu: 0 };
  function toastGalat(e) {
    var pesan = typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e);
    var kini = Date.now();
    if (pesan === galatTerakhir.pesan && kini - galatTerakhir.waktu < 2000) return;
    galatTerakhir = { pesan: pesan, waktu: kini };
    toast(pesan, 'gagal');
  }
  function adalahUtama() { return dataPengguna && dataPengguna.role === 'UTAMA'; }

  function samarkanNik(nik) {
    var n = String(nik || '');
    return n.length === 16 ? n.slice(0, 4) + '********' + n.slice(-4) : n;
  }
  function ukuranTeks(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function jenisDari(kode) {
    var daftar = (konteks && konteks.jenisPerbaikan) || [];
    for (var i = 0; i < daftar.length; i++) if (daftar[i].kode === kode) return daftar[i];
    return null;
  }
  function lencana(teks, kelas) { return buat('span', 'inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ' + kelas, teks); }

  // ---------------------------------------------------------------- kerangka layar
  function bangun(wadah) {
    wadah.textContent = '';
    el = { wadah: wadah };
    var akar = buat('div', 'space-y-5');
    el.akar = akar;

    // Pilih bulan
    var barisBulan = buat('div', 'flex flex-wrap items-end gap-3');
    var kolomBulan = buat('div', 'flex flex-col gap-1');
    var lb = buat('label', 'text-xs font-semibold text-slate-600', 'Bulan Retur');
    lb.htmlFor = 'lapor-bulan';
    el.bulan = buat('select', KOTAK + ' !w-auto min-w-[200px]');
    el.bulan.id = 'lapor-bulan';
    el.bulan.addEventListener('change', function () { bulan = el.bulan.value; hasilPeriksa(null); muatSemua(); });
    kolomBulan.appendChild(lb); kolomBulan.appendChild(el.bulan);
    barisBulan.appendChild(kolomBulan);
    el.segarkan = tombol('Muat ulang', GARIS, function () { muatKonteks(true); });
    el.segarkan.id = 'lapor-segarkan';
    barisBulan.appendChild(el.segarkan);
    el.reset = tombol('Reset', GARIS, resetHalaman);
    el.reset.id = 'lapor-reset';
    el.reset.title = 'Kosongkan kolom Cari NIK, pencarian, pilihan tampilan, dan formulir yang terbuka. Laporan yang sudah dikirim dan pilihan bulan tidak berubah.';
    barisBulan.appendChild(el.reset);
    akar.appendChild(barisBulan);

    el.pesanUtama = buat('p', 'hidden text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3');
    el.pesanUtama.id = 'lapor-pesan';
    akar.appendChild(el.pesanUtama);

    el.isi = buat('div', 'space-y-5');
    akar.appendChild(el.isi);

    // Cari NIK
    var cari = buat('div', 'bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2');
    cari.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Cari NIK'));
    cari.appendChild(buat('p', 'text-xs text-slate-500', 'Ketik NIK 16 digit untuk memeriksa apakah penerima termasuk Data Retur bulan ini dan dapat dilaporkan.'));
    var baris = buat('div', 'flex flex-wrap gap-2');
    el.nik = buat('input', KOTAK + ' !w-auto flex-1 min-w-[220px]');
    el.nik.id = 'lapor-nik'; el.nik.type = 'text'; el.nik.inputMode = 'numeric'; el.nik.maxLength = 20; el.nik.autocomplete = 'off';
    el.nik.placeholder = 'NIK 16 digit';
    el.nik.setAttribute('aria-label', 'NIK penerima');
    el.nik.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); periksaNik(); } });
    el.periksa = tombol('Periksa', UTAMA, periksaNik);
    el.periksa.id = 'lapor-periksa';
    baris.appendChild(el.nik); baris.appendChild(el.periksa);
    cari.appendChild(baris);
    el.hasilPeriksa = buat('div', 'hidden text-sm rounded-lg p-3 border');
    el.hasilPeriksa.id = 'lapor-hasil-periksa';
    el.hasilPeriksa.setAttribute('role', 'status');
    cari.appendChild(el.hasilPeriksa);
    el.isi.appendChild(cari);

    // Formulir (diisi saat dibuka)
    el.formWadah = buat('div', 'hidden');
    el.formWadah.id = 'lapor-form-wadah';
    el.isi.appendChild(el.formWadah);

    // Daftar retur wilayah
    var bagianRetur = buat('div', 'space-y-2');
    bagianRetur.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Data Retur di wilayah Anda'));
    var alat = buat('div', 'flex flex-wrap items-center gap-3');
    el.cari = buat('input', KOTAK + ' !w-auto flex-1 min-w-[200px]');
    el.cari.id = 'lapor-cari'; el.cari.type = 'search'; el.cari.placeholder = 'Cari nama / NIK / rekening'; el.cari.setAttribute('aria-label', 'Cari di daftar retur');
    el.cari.addEventListener('input', gambarRetur);
    var labelSemua = buat('label', 'flex items-center gap-2 text-xs text-slate-600 cursor-pointer');
    el.tampilSudah = buat('input', 'accent-teal-600'); el.tampilSudah.type = 'checkbox'; el.tampilSudah.id = 'lapor-tampil-sudah';
    el.tampilSudah.addEventListener('change', gambarRetur);
    labelSemua.appendChild(el.tampilSudah); labelSemua.appendChild(buat('span', null, 'Tampilkan yang sudah dilaporkan'));
    alat.appendChild(el.cari); alat.appendChild(labelSemua);
    bagianRetur.appendChild(alat);
    el.ringkasRetur = buat('p', 'text-xs text-slate-500');
    el.ringkasRetur.id = 'lapor-ringkas-retur';
    bagianRetur.appendChild(el.ringkasRetur);
    el.tabelRetur = buat('div', 'overflow-x-auto rounded-lg border border-slate-200');
    el.tabelRetur.id = 'lapor-tabel-retur';
    bagianRetur.appendChild(el.tabelRetur);
    el.isi.appendChild(bagianRetur);

    // Laporan
    var bagianLaporan = buat('div', 'space-y-2');
    bagianLaporan.appendChild(buat('h3', 'text-sm font-bold text-slate-800', 'Laporan yang sudah dikirim'));
    el.tabelLaporan = buat('div', 'overflow-x-auto rounded-lg border border-slate-200');
    el.tabelLaporan.id = 'lapor-tabel-laporan';
    bagianLaporan.appendChild(el.tabelLaporan);
    el.isi.appendChild(bagianLaporan);

    wadah.appendChild(akar);
  }

  function pesanUtama(teks) {
    el.pesanUtama.textContent = teks || '';
    el.pesanUtama.classList.toggle('hidden', !teks);
  }

  // ---------------------------------------------------------------- memuat data
  function muatKonteks(paksa) {
    // Penanda urutan: jawaban lama (tab dibuka berkali-kali, atau milik akun sebelumnya) tidak boleh menimpa yang baru,
    // mis. profil pelapor akun lama terisi di formulir akun baru.
    var nomor = ++urutanKonteks;
    // Klik manual "Muat ulang" harus terlihat bekerja walau datanya tidak berubah: tombol berputar, tabel "Memuat...", lalu pemberitahuan hasil.
    if (paksa) { setTombolMemuat(el.segarkan, 'Memuat...'); el.tabelLaporan.textContent = ''; el.tabelLaporan.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Memuat...')); }
    else el.segarkan.disabled = true;
    return server('getKonteksLaporRetur', []).then(function (res) {
      if (nomor !== urutanKonteks) return;
      pulihkanTombol(el.segarkan);
      if (!res || !res.sukses) { el.isi.classList.add('hidden'); pesanUtama((res && res.pesan) || 'Gagal memuat Lapor Retur.'); return; }
      konteks = res;
      var daftar = res.bulan || [];
      el.bulan.textContent = '';
      daftar.forEach(function (b) {
        var o = buat('option', null, b.bulan + ' (' + b.cocok + ' data)');
        o.value = b.bulan;
        el.bulan.appendChild(o);
      });
      if (daftar.length === 0) {
        el.isi.classList.add('hidden');
        pesanUtama('Belum ada Data Retur yang diimpor. Hubungi Admin Utama.');
        return;
      }
      pesanUtama('');
      el.isi.classList.remove('hidden');
      var ada = daftar.some(function (b) { return b.bulan === bulan; });
      bulan = ada ? bulan : daftar[daftar.length - 1].bulan;
      el.bulan.value = bulan;
      var bulanDimuat = bulan;
      return muatSemua().then(function () {
        // Gagal sebagian sudah diberi tahu muatRetur/muatLaporan (teks di tabel + pemberitahuan): jangan ditumpuk lagi.
        // Bulan diganti selagi memuat: angka di sini milik bulan lama, jadi diam saja.
        if (!paksa || nomor !== urutanKonteks || bulan !== bulanDimuat || !dataRetur || !dataLaporan) return;
        toast('Data diperbarui: ' + dataRetur.length + ' data retur, ' + dataLaporan.length + ' laporan bulan ' + bulan + '.', 'sukses');
      });
    }).catch(function (e) {
      if (nomor !== urutanKonteks) return;
      pulihkanTombol(el.segarkan);
      if (paksa) { el.tabelLaporan.textContent = ''; el.tabelLaporan.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Gagal memuat laporan. Klik "Muat ulang".')); }
      pesanUtama('Gagal memuat Lapor Retur. Periksa koneksi, lalu klik "Muat ulang".');
      if (paksa) toastGalat(e);
    });
  }

  // Layar sudah dikosongkan (keluar/ganti akun) saat kiriman/pembatalan lama selesai: jangan memuat apa pun lagi.
  function muatSemua() { return el.akar ? Promise.all([muatRetur(), muatLaporan()]) : Promise.resolve(); }

  function muatRetur() {
    var nomor = ++urutanRetur;
    var b = bulan;
    el.ringkasRetur.textContent = 'Memuat...';
    return server('daftarReturWilayahSaya', [b]).then(function (res) {
      if (nomor !== urutanRetur) return;
      if (!res || !res.sukses) { dataRetur = null; el.tabelRetur.textContent = ''; el.ringkasRetur.textContent = (res && res.pesan) || 'Gagal memuat data retur.'; return; }
      dataRetur = res.baris || [];
      gambarRetur();
      periksaFormMasihSah();
    }).catch(function (e) {
      if (nomor !== urutanRetur) return;
      dataRetur = null; el.tabelRetur.textContent = '';
      el.ringkasRetur.textContent = 'Gagal memuat data retur. Klik "Muat ulang".';
      toastGalat(e);
    });
  }

  function muatLaporan() {
    var nomor = ++urutanLaporan;
    return server('daftarLaporReturSaya', [bulan]).then(function (res) {
      if (nomor !== urutanLaporan) return;
      if (!res || !res.sukses) { dataLaporan = null; el.tabelLaporan.textContent = ''; el.tabelLaporan.appendChild(buat('p', 'p-3 text-xs text-slate-500', (res && res.pesan) || 'Gagal memuat laporan.')); return; }
      dataLaporan = res.daftar || [];
      gambarLaporan();
    }).catch(function (e) {
      if (nomor !== urutanLaporan) return;
      dataLaporan = null; el.tabelLaporan.textContent = '';
      el.tabelLaporan.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Gagal memuat laporan. Klik "Muat ulang".'));
      toastGalat(e);
    });
  }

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

  function gambarRetur() {
    el.tabelRetur.textContent = '';
    if (!dataRetur) return;
    var kata = String(el.cari.value || '').trim().toUpperCase();
    var tampilSemua = el.tampilSudah.checked;
    var cocok = dataRetur.filter(function (r) {
      if (!tampilSemua && r.laporan) return false;
      if (!kata) return true;
      return (r.nama + ' ' + (r.namaPenerima || '') + ' ' + r.nik + ' ' + r.rekeningLama).toUpperCase().indexOf(kata) >= 0;   // cari lewat nama rekening ATAU nama KTP
    });
    var sudah = dataRetur.filter(function (r) { return r.laporan; }).length;
    var ringkas = dataRetur.length + ' data retur dalam akses Anda, ' + sudah + ' sudah dilaporkan.';
    if (cocok.length > MAKS_TAMPIL) ringkas += ' Menampilkan ' + MAKS_TAMPIL + ' dari ' + cocok.length + '; gunakan pencarian untuk mempersempit.';
    el.ringkasRetur.textContent = ringkas;
    if (cocok.length === 0) {
      el.tabelRetur.appendChild(buat('p', 'p-3 text-xs text-slate-500', dataRetur.length === 0 ? 'Tidak ada Data Retur bulan ini dalam akses Anda.' : 'Tidak ada data yang cocok. Ubah pencarian, atau centang "Tampilkan yang sudah dilaporkan".'));
      return;
    }
    var t = bangunTabel(['Nama pada Rekening', 'NIK', 'Layanan', 'Kelurahan', 'Rekening Lama', 'Aksi']);
    cocok.slice(0, MAKS_TAMPIL).forEach(function (r) {
      var tr = buat('tr');
      sel(tr, r.nama, 'font-semibold');
      sel(tr, samarkanNik(r.nik));
      sel(tr, r.layanan);
      sel(tr, r.kelurahan);
      sel(tr, r.rekeningLama);
      var aksi;
      if (r.laporan) aksi = lencana(r.laporan.status === 'DIUSULKAN' ? 'Sudah diusulkan' : r.laporan.status, LABEL_STATUS[r.laporan.status] || 'bg-slate-200 text-slate-600');
      else if (!r.aktif) { aksi = lencana('Tidak aktif', 'bg-slate-200 text-slate-600'); aksi.title = 'Penerima berstatus ' + (r.statusPenerima || 'tidak aktif') + '; tidak dapat dilaporkan retur.'; }
      else if (!r.nikValid) { aksi = lencana('NIK tidak 16 digit', 'bg-amber-100 text-amber-800'); aksi.title = 'Perbaiki data penerima lebih dahulu.'; }
      else aksi = tombol('Laporkan', UTAMA + ' !py-1 !min-h-[32px]', function () { bukaForm(r); });
      sel(tr, aksi);
      t.badan.appendChild(tr);
    });
    el.tabelRetur.appendChild(t.tabel);
  }

  function tautanDrive(url, teks) {
    if (typeof url !== 'string' || url.indexOf('https://drive.google.com/') !== 0) return null;
    var a = buat('a', 'text-sky-700 underline mr-2', teks);
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }

  /** Sel Status: lencana + "Perbaikan ke-N" + alasan kendala + catatan admin + tanggal status (plan-proses-retur 7.4). Semua teks lewat textContent. */
  function selStatus(l) {
    var d = buat('div', 'space-y-0.5');
    d.appendChild(lencana(l.status, LABEL_STATUS[l.status] || 'bg-slate-200 text-slate-600'));
    if (l.perbaikanKe && (l.status === 'DIPROSES' || l.status === 'SUDAH DIBAYARKAN')) d.appendChild(buat('div', 'text-[11px] font-semibold text-slate-600', 'Perbaikan ke-' + l.perbaikanKe));
    if (l.status === 'KENDALA') {
      var k = buat('div', 'text-[11px] font-semibold text-rose-700 break-words', 'Kendala: ' + (l.kendala || '-'));
      k.className += ' kendala-laporan';
      d.appendChild(k);
      if (l.catatanAdmin) d.appendChild(buat('div', 'text-[11px] text-slate-600 break-words', 'Catatan: ' + l.catatanAdmin));
      if (l.bolehPerbarui) d.appendChild(buat('div', 'text-[11px] text-slate-500', 'Perbarui laporan bila rekening, nama, atau berkas perlu diganti.'));
    }
    // Sudah diperbarui setelah kendala (masih tertaut ke gelombang lama): menunggu proses ulang, tidak dapat dibatalkan (bolehBatal false dari server).
    if (l.status === 'DIUSULKAN' && l.perbaikanKe) d.appendChild(buat('div', 'text-[11px] text-slate-500', 'Diperbarui setelah kendala Perbaikan ke-' + l.perbaikanKe + '; menunggu proses ulang.'));
    if (l.statusAt && l.status !== 'DIUSULKAN') d.appendChild(buat('div', 'text-[11px] text-slate-500', l.statusAt));
    return d;
  }

  function gambarLaporan() {
    el.tabelLaporan.textContent = '';
    if (!dataLaporan) return;
    if (dataLaporan.length === 0) { el.tabelLaporan.appendChild(buat('p', 'p-3 text-xs text-slate-500', 'Belum ada laporan untuk bulan ini.')); return; }
    var utama = adalahUtama();
    var judul = ['Tanggal', 'Penerima', 'Jenis Perbaikan', 'Status', 'Pelapor'].concat(utama ? ['Berkas'] : []).concat(['Aksi']);
    var t = bangunTabel(judul);
    dataLaporan.forEach(function (l) {
      var tr = buat('tr');
      sel(tr, l.tanggal);
      var penerima = buat('div');
      penerima.appendChild(buat('div', 'font-semibold', l.nama));
      penerima.appendChild(buat('div', 'text-xs text-slate-500', samarkanNik(l.nik)));
      sel(tr, penerima);
      sel(tr, l.jenisPerbaikan);
      sel(tr, selStatus(l), 'whitespace-normal min-w-[150px]');
      sel(tr, l.pelapor);
      if (utama) {
        var td = sel(tr, '');
        [tautanDrive(l.berkasKtp, 'KTP'), tautanDrive(l.berkasBuku, 'Buku Rekening')].forEach(function (a) { if (a) td.appendChild(a); });
      }
      var aksi = buat('div', 'flex flex-wrap gap-1');
      if (l.bolehPerbarui) aksi.appendChild(tombol('Perbarui laporan', UTAMA + ' !py-1 !min-h-[32px]', function () { bukaFormPerbarui(l); }));
      if (l.bolehBatal) { var tb = tombol('Batalkan', BAHAYA + ' !py-1 !min-h-[32px]', function () { batalkan(l, tb); }); aksi.appendChild(tb); }
      sel(tr, aksi);
      t.badan.appendChild(tr);
    });
    el.tabelLaporan.appendChild(t.tabel);
  }

  function batalkan(l, btn) {
    var tokenAwal = dataPengguna.token;
    konfirmasiAksi({
      judul: 'Batalkan Laporan?',
      pesan: 'Laporan retur untuk ' + l.nama + ' (' + samarkanNik(l.nik) + ') akan dibatalkan dan berkasnya dibuang dari Drive. Penerima ini dapat dilaporkan lagi sesudahnya.',
      tipe: 'danger', teksKonfirmasi: 'Batalkan Laporan'
    }).then(function (ya) {
      if (!ya || dataPengguna.token !== tokenAwal) return null;   // sudah Keluar/ganti akun selama dialog terbuka
      setTombolMemuat(btn, 'Membatalkan...');
      return server('batalkanLaporRetur', [l.id, '']).then(function (res) {
        toast((res && res.pesan) || 'Gagal membatalkan.', res && res.sukses ? 'sukses' : 'gagal');
        return muatSemua();
      });
    }).catch(function (e) { toastGalat(e); return muatSemua(); }).then(function () { pulihkanTombol(btn); });
  }

  // ---------------------------------------------------------------- Cari NIK
  function hasilPeriksa(teks, jenis) {
    var h = el.hasilPeriksa;
    h.textContent = teks || '';
    h.classList.toggle('hidden', !teks);
    ['bg-sky-50', 'border-sky-200', 'text-sky-800', 'bg-amber-50', 'border-amber-200', 'text-amber-900', 'bg-rose-50', 'border-rose-200', 'text-rose-800', 'bg-emerald-50', 'border-emerald-200', 'text-emerald-800'].forEach(function (k) { h.classList.remove(k); });
    var gaya = { info: ['bg-sky-50', 'border-sky-200', 'text-sky-800'], peringatan: ['bg-amber-50', 'border-amber-200', 'text-amber-900'], galat: ['bg-rose-50', 'border-rose-200', 'text-rose-800'], sukses: ['bg-emerald-50', 'border-emerald-200', 'text-emerald-800'] }[jenis || 'info'];
    gaya.forEach(function (k) { h.classList.add(k); });
  }

  function periksaNik() {
    var nik = String(el.nik.value || '').replace(/\s+/g, '');
    if (!/^[0-9]{16}$/.test(nik)) { hasilPeriksa('NIK harus 16 digit angka.', 'galat'); el.nik.focus(); return; }
    var nomor = ++urutanPeriksa;
    var b = bulan;
    setTombolMemuat(el.periksa, 'Memeriksa...');
    server('periksaNikLaporRetur', [b, nik]).then(function (res) {
      if (nomor !== urutanPeriksa || b !== bulan) return;
      if (!res || !res.sukses) { hasilPeriksa((res && res.pesan) || 'Gagal memeriksa NIK.', 'galat'); return; }
      if (!res.boleh) { hasilPeriksa(res.pesan, res.kode === 'SUDAH_DILAPORKAN' ? 'info' : 'peringatan'); return; }
      hasilPeriksa('NIK ' + nik + ' Atas Nama ' + res.isian.nama + ' termasuk Data Retur bulan ' + b + ' dan dapat dilaporkan.', 'sukses');
      bukaForm(res.isian);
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
    return k;
  }
  function masukan(tipe, maks) {
    var i = buat('input', KOTAK);
    i.type = tipe; i.maxLength = maks; i.autocomplete = 'off';
    return i;
  }

  /** Perbarui laporan berstatus KENDALA (K10): formulir yang sama, terisi data laporan; berkas boleh dibiarkan (keduanya) atau diganti (keduanya). */
  function bukaFormPerbarui(l) {
    bukaForm({
      nama: l.nama, namaPenerima: l.namaPenerima, nik: l.nik, layanan: l.layanan, kecamatan: l.kecamatan, kelurahan: l.kelurahan, rekeningLama: l.rekeningLama,
      namaRekeningBank: l.namaRekeningBank, noKontak: l.noKontak,
      perbarui: { id: l.id, jenisPerbaikan: l.jenisPerbaikan, rekeningBaru: l.rekeningBaru, namaPadaRekening: l.namaPadaRekening,
        keterangan: l.keterangan, pelapor: l.pelapor, jabatanPelapor: l.jabatanPelapor, kendala: l.kendala, catatanAdmin: l.catatanAdmin }
    });
  }

  function bukaForm(sumber) {
    if (formAktif && formAktif.mengirim) { toast('Laporan sedang dikirim. Tunggu sampai selesai.', 'peringatan'); return; }
    lepasSemuaPratinjau(formAktif);
    var p = sumber.perbarui || null;
    var f = { sumber: sumber, perbarui: p, bulan: bulan, berkas: {}, memproses: 0, nomor: {}, mengirim: false, kontrol: {}, urlPratinjau: {} };
    formAktif = f;
    el.bulan.disabled = true;
    var w = el.formWadah;
    w.textContent = '';
    w.classList.remove('hidden');
    var kartu = buat('form', 'bg-white border-2 border-sky-300 rounded-xl p-4 space-y-4');
    kartu.id = 'lapor-form';
    kartu.noValidate = true;
    kartu.addEventListener('submit', function (e) { e.preventDefault(); kirimForm(); });
    kartu.appendChild(buat('h3', 'text-sm font-bold text-slate-800', (p ? 'Perbarui Laporan Retur - ' : 'Laporan Retur - ') + f.bulan));
    if (p) {
      var kotakKendala = buat('div', 'rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800');
      kotakKendala.id = 'lapor-form-kendala';
      kotakKendala.textContent = 'Laporan ini terkendala: ' + (p.kendala || '-') + (p.catatanAdmin ? ' (' + p.catatanAdmin + ')' : '') + '. Perbaiki isian di bawah. Setelah dikirim, laporan kembali berstatus DIUSULKAN dan diproses ulang oleh Admin Utama.';
      kartu.appendChild(kotakKendala);
    }

    var info = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
    // Nama acuan = NAMA PADA REKENING (pedoman 2026-12-24); nama penerima (KTP) hanya keterangan bila berbeda (untuk mencocokkan Foto KTP).
    info.appendChild(baca('Nama pada Rekening', sumber.nama));
    if (sumber.namaPenerima && sumber.namaPenerima !== sumber.nama) {
      var ktp = baca('Nama Penerima (KTP)', sumber.namaPenerima); ktp.id = 'lapor-nama-ktp';
      info.appendChild(ktp);
    }
    info.appendChild(baca('NIK', sumber.nik));
    info.appendChild(baca('Layanan', sumber.layanan));
    info.appendChild(baca('Kecamatan / Kelurahan', sumber.kecamatan + ' / ' + (sumber.kelurahan || '-')));
    info.appendChild(baca('Rekening Lama', sumber.rekeningLama));
    info.appendChild(baca('Nama di Rekening Bank', sumber.namaRekeningBank));
    var kotakInfo = buat('div', 'rounded-xl border-2 border-sky-300 bg-sky-50 p-3 space-y-2');
    kotakInfo.id = 'lapor-kotak-penerima';
    kotakInfo.appendChild(buat('h4', 'text-xs font-bold text-sky-800 uppercase tracking-wide', 'Data Penerima (sesuai Data Retur)'));
    kotakInfo.appendChild(info);
    kartu.appendChild(kotakInfo);
    var kotakIsi = buat('div', 'rounded-xl border-2 border-amber-300 bg-amber-50 p-3 space-y-3');
    kotakIsi.id = 'lapor-kotak-isian';
    kotakIsi.appendChild(buat('h4', 'text-xs font-bold text-amber-800 uppercase tracking-wide', 'Isian Perbaikan (diisi pelapor)'));

    var kisi = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
    var jenis = buat('select', KOTAK);
    var o0 = buat('option', null, 'Pilih jenis perbaikan'); o0.value = '';
    jenis.appendChild(o0);
    ((konteks && konteks.jenisPerbaikan) || []).forEach(function (j) { var o = buat('option', null, j.kode); o.value = j.kode; jenis.appendChild(o); });
    if (p) jenis.value = p.jenisPerbaikan;
    f.kontrol.jenis = jenis;
    kisi.appendChild(kolom('Jenis Perbaikan *', jenis, 'lapor-jenis'));

    var rekBaru = masukan('text', 14);
    rekBaru.inputMode = 'numeric'; rekBaru.placeholder = '14 digit angka';
    rekBaru.addEventListener('input', function () { rekBaru.value = rekBaru.value.replace(/[^0-9]/g, ''); });
    f.kontrol.rekBaru = rekBaru;
    f.kolomRekBaru = kolom('Rekening Baru *', rekBaru, 'lapor-rekening-baru', 'Nomor rekening yang benar, 14 digit.');
    f.kolomRekBaru.classList.add('hidden');
    if (p) { rekBaru.value = p.rekeningBaru || ''; var j0 = jenisDari(p.jenisPerbaikan); f.kolomRekBaru.classList.toggle('hidden', !(j0 && j0.rekeningBaru)); }
    kisi.appendChild(f.kolomRekBaru);
    jenis.addEventListener('change', function () {
      var j = jenisDari(jenis.value);
      f.kolomRekBaru.classList.toggle('hidden', !(j && j.rekeningBaru));
    });

    var namaRek = masukan('text', 100); namaRek.value = p ? (p.namaPadaRekening || '') : (sumber.nama || '');
    f.kontrol.namaRek = namaRek;
    kisi.appendChild(kolom('Nama pada Rekening *', namaRek, 'lapor-nama-rekening', 'Nama yang seharusnya tertulis di rekening.'));
    var kontak = masukan('tel', 20); kontak.value = sumber.noKontak || ''; kontak.inputMode = 'tel';
    f.kontrol.kontak = kontak;
    kisi.appendChild(kolom('No. Kontak Penerima', kontak, 'lapor-kontak'));
    var profil = (konteks && konteks.profil) || {};
    var pelapor = masukan('text', 100); pelapor.value = p ? (p.pelapor || '') : (profil.nama || '');
    f.kontrol.pelapor = pelapor;
    kisi.appendChild(kolom('Nama Pelapor *', pelapor, 'lapor-pelapor'));
    var jabatan = masukan('text', 100); jabatan.value = p ? (p.jabatanPelapor || '') : (profil.jabatan || '');
    f.kontrol.jabatan = jabatan;
    kisi.appendChild(kolom('Jabatan Pelapor', jabatan, 'lapor-jabatan'));
    kotakIsi.appendChild(kisi);

    var ket = buat('textarea', KOTAK); ket.rows = 2; ket.maxLength = 500;
    if (p) ket.value = p.keterangan || '';
    f.kontrol.keterangan = ket;
    kotakIsi.appendChild(kolom('Keterangan', ket, 'lapor-keterangan'));
    kartu.appendChild(kotakIsi);

    var kberkas = buat('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
    BERKAS.forEach(function (b) {
      var kotak = buat('div', 'rounded-xl p-3 flex flex-col gap-2');
      kotak.id = 'lapor-kotak-' + b[0].toLowerCase();
      kotak.appendChild(buat('div', 'text-sm font-bold text-slate-800', b[1] + (p ? '' : ' *')));
      // Seluruh tombol adalah label dari input berkas: klik di mana pun pada tombol membuka pemilih foto/kamera.
      var tombolPilih = buat('label', 'cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-sky-500');
      var inp = buat('input', 'sr-only');
      inp.type = 'file'; inp.accept = 'image/*,application/pdf'; inp.id = 'lapor-file-' + b[0].toLowerCase();
      inp.addEventListener('change', function () { pilihBerkas(f, b[0], inp); });
      var ikon = buat('span', 'w-5 h-5 shrink-0 inline-flex');
      ikon.innerHTML = '<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path stroke-linecap="round" stroke-linejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"/></svg>';   // teks tetap, bukan dari server
      var teksPilih = buat('span', null, 'Pilih / Ambil ' + b[1]);
      tombolPilih.appendChild(inp); tombolPilih.appendChild(ikon); tombolPilih.appendChild(teksPilih);
      kotak.appendChild(tombolPilih);
      var pratinjau = buat('div', 'hidden');
      kotak.appendChild(pratinjau);
      var status = buat('p', 'text-xs break-words');
      status.id = 'lapor-status-' + b[0].toLowerCase();
      status.setAttribute('aria-live', 'polite');
      kotak.appendChild(status);
      kotak.appendChild(buat('p', 'text-[11px] text-slate-500', 'Foto atau PDF, maksimal 2 MB. Foto dikecilkan otomatis.'));
      f.kontrol['file' + b[0]] = status;
      f.kontrol['kotak' + b[0]] = kotak;
      f.kontrol['tombol' + b[0]] = tombolPilih;
      f.kontrol['teksTombol' + b[0]] = teksPilih;
      f.kontrol['pratinjau' + b[0]] = pratinjau;
      kberkas.appendChild(kotak);
      gayaBerkas(f, b[0]);
    });
    var kotakBerkas = buat('div', 'rounded-xl border-2 border-emerald-300 bg-emerald-50 p-3 space-y-2');
    kotakBerkas.id = 'lapor-kotak-berkas';
    kotakBerkas.appendChild(buat('h4', 'text-xs font-bold text-emerald-800 uppercase tracking-wide', p ? 'Berkas Pendukung (kosongkan bila tidak diganti)' : 'Berkas Pendukung (wajib dua-duanya)'));
    if (p) kotakBerkas.appendChild(buat('p', 'text-[11px] text-emerald-900', 'Berkas yang sudah terkirim tetap dipakai bila kolom ini dikosongkan. Bila ingin mengganti, pilih KEDUA berkas (KTP dan Buku Rekening); berkas lama dibuang dari Drive.'));
    kotakBerkas.appendChild(kberkas);
    kartu.appendChild(kotakBerkas);

    f.galat = buat('p', 'hidden text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2');
    f.galat.id = 'lapor-form-galat';
    f.galat.setAttribute('role', 'alert');
    kartu.appendChild(f.galat);
    f.info = buat('p', 'hidden text-xs text-slate-600');
    f.info.id = 'lapor-form-info';
    f.info.setAttribute('aria-live', 'polite');
    kartu.appendChild(f.info);

    var aksi = buat('div', 'flex flex-wrap gap-2');
    f.kirim = tombol(p ? 'Kirim Perbaikan' : 'Kirim Laporan', UTAMA, null);
    f.kirim.type = 'submit'; f.kirim.id = 'lapor-kirim';
    f.batal = tombol('Tutup Formulir', GARIS, function () { tutupForm(); });
    f.batal.id = 'lapor-tutup';
    aksi.appendChild(f.kirim); aksi.appendChild(f.batal);
    kartu.appendChild(aksi);
    f.kartu = kartu;
    w.appendChild(kartu);
    w.scrollIntoView({ block: 'start', behavior: 'smooth' });
    jenis.focus({ preventScroll: true });
  }

  // Tombol Reset: kembalikan halaman ke keadaan bersih (NIK, pencarian, centang, hasil periksa, formulir). Tidak menyentuh data di server,
  // dan pilihan bulan dibiarkan (bulan menentukan data yang tampil, bukan isian).
  function resetHalaman() {
    if (formAktif && formAktif.mengirim) { toast('Laporan sedang dikirim. Tunggu sampai selesai.', 'peringatan'); return; }
    var token = tokenDipakai;
    function bersihkan() {
      if (!el.akar || dataPengguna.token !== token || (formAktif && formAktif.mengirim)) return;
      urutanPeriksa++;                 // jawaban Cari NIK yang masih ditunggu menjadi basi (tidak boleh membuka formulir sesudah Reset)
      pulihkanTombol(el.periksa);
      el.nik.value = '';
      hasilPeriksa(null);
      el.cari.value = '';
      el.tampilSudah.checked = false;
      tutupForm();
      gambarRetur();
      // Selalu beri tanda: bila kolom sudah kosong, tanpa pemberitahuan klik Reset terasa tidak berbuat apa-apa (pelajaran dari "Muat ulang").
      toast('Halaman Lapor Retur dikosongkan.' + (bulan ? ' Bulan ' + bulan + ' tetap dipilih.' : ''), 'info');
    }
    if (!formAktif) { bersihkan(); return; }
    konfirmasiAksi({
      judul: 'Reset halaman?',
      pesan: 'Formulir laporan yang sedang terbuka akan ditutup dan isiannya, termasuk foto yang sudah dipilih, dibuang. Laporan yang sudah dikirim tidak berubah.',
      tipe: 'warning', teksKonfirmasi: 'Reset'
    }).then(function (ya) { if (ya) bersihkan(); });
  }

  function tutupForm() {
    if (formAktif && formAktif.mengirim) return;
    lepasSemuaPratinjau(formAktif);
    formAktif = null;
    el.formWadah.textContent = '';
    el.formWadah.classList.add('hidden');
    el.bulan.disabled = false;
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
    kosong: 'bg-white border-2 border-dashed border-sky-400',
    siap: 'bg-white border-2 border-solid border-emerald-500',
    galat: 'bg-rose-50 border-2 border-dashed border-rose-400'
  };
  var KELAS_TOMBOL = {
    kosong: 'bg-sky-600 hover:bg-sky-700 text-white',
    siap: 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300',
    galat: 'bg-sky-600 hover:bg-sky-700 text-white'
  };
  /** Rupa kotak unggah: kosong (garis putus biru), siap (garis hijau, tombol jadi "Ganti"), galat (merah). */
  function gayaBerkas(f, k, galat) {
    var keadaan = galat ? 'galat' : (f.berkas[k] ? 'siap' : 'kosong');
    var kotak = f.kontrol['kotak' + k], tombolPilih = f.kontrol['tombol' + k];
    if (!kotak || !tombolPilih) return;
    kotak.className = 'rounded-xl p-3 flex flex-col gap-2 ' + KELAS_KOTAK[keadaan];
    tombolPilih.className = 'cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold transition focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-sky-500 ' + KELAS_TOMBOL[keadaan];
    f.kontrol['teksTombol' + k].textContent = (keadaan === 'siap' ? 'Ganti ' : 'Pilih / Ambil ') + BERKAS.filter(function (b) { return b[0] === k; })[0][1];
  }
  function lepasPratinjau(f, k) {
    var wadah = f.kontrol['pratinjau' + k];
    if (f.urlPratinjau && f.urlPratinjau[k]) { try { URL.revokeObjectURL(f.urlPratinjau[k]); } catch (_e) { /* abaikan */ } f.urlPratinjau[k] = null; }
    if (wadah) { wadah.textContent = ''; wadah.classList.add('hidden'); }
  }
  function lepasSemuaPratinjau(f) { if (f) BERKAS.forEach(function (b) { lepasPratinjau(f, b[0]); }); }
  /** Gambar kecil dari berkas yang akan dikirim (PDF: tanda "PDF"), supaya petugas yakin foto yang dipilih benar. */
  function tampilPratinjau(f, k, file, mime) {
    lepasPratinjau(f, k);
    var wadah = f.kontrol['pratinjau' + k];
    if (!wadah) return;
    wadah.classList.remove('hidden');
    if (mime === 'application/pdf' || mime === 'image/heic' || mime === 'image/heif') {
      wadah.appendChild(buat('div', 'inline-block px-3 py-2 rounded-lg bg-slate-100 text-xs font-bold text-slate-600', mime === 'application/pdf' ? 'PDF' : 'FOTO HEIC'));
      return;
    }
    var url = URL.createObjectURL(file);
    (f.urlPratinjau = f.urlPratinjau || {})[k] = url;
    var gambar = buat('img', 'max-h-28 rounded-lg border border-slate-200 object-contain bg-slate-50');
    gambar.alt = 'Pratinjau ' + k;
    gambar.src = url;
    wadah.appendChild(gambar);
  }
  function statusBerkas(f, k, teks, galat) {
    var p = f.kontrol['file' + k];
    p.textContent = teks || '';
    p.classList.toggle('text-rose-700', !!galat);
    p.classList.toggle('font-semibold', !!galat);
    p.classList.toggle('text-slate-600', !galat);
    if (!f.berkas[k]) lepasPratinjau(f, k);
    gayaBerkas(f, k, galat);
  }
  function perbaruiKirim(f) {
    if (f !== formAktif) return;
    f.kirim.disabled = f.memproses > 0 || f.mengirim || f.terkunciSudahLapor === true;
  }

  function mimeBerkas(file) {
    var t = String(file.type || '').toLowerCase();
    if (MIME_OK.indexOf(t) >= 0) return t;
    var m = /\.([a-z0-9]+)$/i.exec(file.name || '');
    return (m && EKSTENSI_MIME[m[1].toLowerCase()]) || '';
  }
  function kecilkan(file, mime) {
    if (mime === 'application/pdf' || typeof global.kompresGambar !== 'function') return Promise.resolve(file);
    // Sebagian galeri Android memberi berkas TANPA tipe (file.type kosong); kompresGambar melewatinya tanpa dikecilkan.
    // Tipe dari ekstensi dipasang lebih dulu supaya foto besar tetap dikecilkan, bukan langsung ditolak karena > 2 MB.
    if (!file.type) { try { file = new File([file], file.name || 'foto', { type: mime }); } catch (_e) { /* browser lama: kirim apa adanya */ } }
    return global.kompresGambar(file, 1600, 0.75).then(function (hasil) {
      return hasil.size <= MAKS_BYTE ? hasil : global.kompresGambar(hasil, 1200, 0.6);
    });
  }

  function pilihBerkas(f, k, input) {
    var file = input.files && input.files[0];
    var nomor = (f.nomor[k] = (f.nomor[k] || 0) + 1);
    f.berkas[k] = null;
    statusBerkas(f, k, '', false);
    if (!file) return;
    var mime = mimeBerkas(file);
    if (!mime) { statusBerkas(f, k, 'Format tidak didukung. Gunakan foto JPG, PNG, WEBP, HEIC, atau PDF.', true); input.value = ''; return; }
    f.memproses++; perbaruiKirim(f);
    statusBerkas(f, k, 'Memproses berkas...', false);
    kecilkan(file, mime).then(function (hasil) {
      if (f !== formAktif || nomor !== f.nomor[k]) return;
      var mimeAkhir = mimeBerkas(hasil) || mime;
      if (!hasil.size) { statusBerkas(f, k, 'Berkas kosong. Pilih berkas lain.', true); input.value = ''; return; }
      if (hasil.size > MAKS_BYTE) {
        statusBerkas(f, k, (mimeAkhir === 'application/pdf' ? 'PDF' : 'Foto') + ' berukuran ' + ukuranTeks(hasil.size) + ', melebihi 2 MB.' + (mimeAkhir === 'application/pdf' ? ' Kecilkan PDF atau gunakan foto.' : ' Gunakan foto format JPG/PNG atau foto ulang.'), true);
        input.value = '';
        return;
      }
      f.berkas[k] = { file: hasil, mime: mimeAkhir };
      statusBerkas(f, k, (hasil.name || 'berkas') + ' · ' + ukuranTeks(hasil.size) + ' · siap dikirim', false);
      tampilPratinjau(f, k, hasil, mimeAkhir);
    }).catch(function () {
      if (f === formAktif && nomor === f.nomor[k]) { statusBerkas(f, k, 'Berkas tidak bisa dibaca. Pilih berkas lain.', true); input.value = ''; }
    }).then(function () { f.memproses--; perbaruiKirim(f); });
  }

  function keBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result || ''); var i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : s); };
      r.onerror = function () { reject(new Error('Berkas tidak bisa dibaca.')); };
      r.readAsDataURL(file);
    });
  }

  /** Pemeriksaan isian di layar (cermin aturan server); mengembalikan { pesan, kontrol } untuk isian pertama yang salah. */
  function periksaIsian(f) {
    var c = f.kontrol, j = jenisDari(c.jenis.value);
    if (!j) return { pesan: 'Pilih jenis perbaikan.', kontrol: c.jenis };
    if (j.rekeningBaru) {
      var rb = c.rekBaru.value.replace(/\s+/g, '');
      if (!/^[0-9]{14}$/.test(rb)) return { pesan: 'Rekening baru harus 14 digit angka.', kontrol: c.rekBaru };
      if (rb === String(f.sumber.rekeningLama || '').replace(/\s+/g, '')) return { pesan: 'Rekening baru sama dengan rekening lama.', kontrol: c.rekBaru };
    }
    if (!c.namaRek.value.trim()) return { pesan: 'Nama pada rekening wajib diisi.', kontrol: c.namaRek };
    if (!c.pelapor.value.trim()) return { pesan: 'Nama pelapor wajib diisi.', kontrol: c.pelapor };
    if (f.memproses > 0) return { pesan: 'Berkas masih diproses. Tunggu sebentar.', kontrol: null };
    if (f.perbarui) {
      // Berkas opsional, tetapi tidak boleh sebagian: server mengganti kedua berkas sekaligus.
      var dipilih = BERKAS.filter(function (b) { return f.berkas[b[0]]; }).length;
      if (dipilih === 1) return { pesan: 'Untuk mengganti berkas, pilih Foto KTP DAN Foto Buku Rekening. Atau kosongkan keduanya agar berkas lama tetap dipakai.', kontrol: null };
      return null;
    }
    for (var i = 0; i < BERKAS.length; i++) {
      if (!f.berkas[BERKAS[i][0]]) return { pesan: BERKAS[i][1] + ' wajib diunggah.', kontrol: document.getElementById('lapor-file-' + BERKAS[i][0].toLowerCase()) };
    }
    return null;
  }

  function kunciForm(f, kunci) {
    f.kartu.querySelectorAll('input, select, textarea, button').forEach(function (e) { e.disabled = kunci; });
    if (!kunci) perbaruiKirim(f);
  }

  function kirimForm() {
    var f = formAktif;
    if (!f || f.mengirim || f.terkunciSudahLapor) return;
    tampilGalat(f, '');
    var salah = periksaIsian(f);
    if (salah) { tampilGalat(f, salah.pesan); if (salah.kontrol) salah.kontrol.focus(); return; }
    var j = f.kontrol.jenis.value;
    konfirmasiAksi({
      judul: f.perbarui ? 'Kirim Perbaikan Laporan?' : 'Kirim Laporan Retur?',
      pesan: f.perbarui
        ? 'Perbarui laporan ' + f.sumber.nama + ' (' + samarkanNik(f.sumber.nik) + ') bulan ' + f.bulan + ' untuk perbaikan: ' + j + '. Laporan kembali berstatus DIUSULKAN dan menunggu diproses ulang.' + (f.berkas.KTP ? ' Berkas lama dibuang dari Drive.' : ' Berkas lama tetap dipakai.')
        : 'Laporkan ' + f.sumber.nama + ' (' + samarkanNik(f.sumber.nik) + ') bulan ' + f.bulan + ' untuk perbaikan: ' + j + '. Foto KTP dan Foto Buku Rekening akan diunggah ke Drive.',
      tipe: 'info', teksKonfirmasi: 'Kirim'
    }).then(function (ya) {
      if (!ya || f !== formAktif || f.mengirim || dataPengguna.token !== tokenDipakai) return null;
      f.mengirim = true;
      kunciForm(f, true);
      setTombolMemuat(f.kirim, 'Mengirim...');
      tampilInfo(f, 'Mengirim laporan dan berkas. Mohon tunggu (bisa sampai 30 detik) dan jangan tutup halaman ini.');
      var c = f.kontrol, jn = jenisDari(j);
      var isian = {
        bulan: f.bulan, nik: f.sumber.nik, jenisPerbaikan: j,
        rekeningBaru: jn && jn.rekeningBaru ? c.rekBaru.value.replace(/\s+/g, '') : '',
        namaPadaRekening: c.namaRek.value, noKontak: c.kontak.value, keterangan: c.keterangan.value,
        namaPelapor: c.pelapor.value, jabatanPelapor: c.jabatan.value
      };
      if (f.perbarui && !f.berkas.KTP && !f.berkas.BUKU_REKENING) {
        return server('perbaruiLaporRetur', [f.perbarui.id, isian, null]).then(selesaiKirim).catch(gagalKirim);
      }
      return Promise.all(BERKAS.map(function (b) { return keBase64(f.berkas[b[0]].file); })).then(function (isi) {
        var berkas = {};
        BERKAS.forEach(function (b, i) { berkas[b[0]] = { mimeType: f.berkas[b[0]].mime, dataBase64: isi[i] }; });
        return f.perbarui ? server('perbaruiLaporRetur', [f.perbarui.id, isian, berkas]) : server('simpanLaporRetur', [isian, berkas]);
      }).then(selesaiKirim).catch(gagalKirim);

      function selesaiKirim(res) {
        f.mengirim = false;
        if (res && res.sukses) {
          toast(res.pesan || 'Laporan tersimpan.', 'sukses');
          lepasSemuaPratinjau(f);
          if (f === formAktif) { formAktif = null; el.formWadah.textContent = ''; el.formWadah.classList.add('hidden'); el.bulan.disabled = false; }
          if (el.akar) { hasilPeriksa(null); el.nik.value = ''; }
        } else {
          if (f === formAktif) { kunciForm(f, false); pulihkanTombol(f.kirim); tampilInfo(f, ''); tampilGalat(f, (res && res.pesan) || 'Gagal mengirim laporan.'); }
        }
        return muatSemua();
      }
      function gagalKirim(e) {
        // Gagal di jalan (koneksi putus/batas waktu): laporan MUNGKIN sudah tersimpan. Jangan dikirim ulang sebelum daftar diperiksa.
        f.mengirim = false;
        if (f === formAktif) { kunciForm(f, false); pulihkanTombol(f.kirim); tampilInfo(f, ''); tampilGalat(f, (typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e)) + ' Periksa dulu daftar "Laporan yang sudah dikirim" sebelum mengirim ulang.'); }
        return muatSemua();
      }
    });
  }

  /** Setelah daftar dimuat ulang: bila penerima di formulir ternyata sudah dilaporkan (mis. kiriman sebelumnya berhasil), kunci formulir. */
  function periksaFormMasihSah() {
    var f = formAktif;
    if (!f || f.perbarui || f.mengirim || !dataRetur || f.bulan !== bulan) return;
    var baris = dataRetur.filter(function (r) { return r.nik === f.sumber.nik; })[0];
    if (baris && baris.laporan) {
      f.terkunciSudahLapor = true;
      tampilGalat(f, 'NIK ini sudah dilaporkan (' + baris.laporan.tanggal + ' oleh ' + baris.laporan.pelapor + '). Tutup formulir ini.');
      perbaruiKirim(f);
    }
  }

  /** Kosongkan layar dan semua data (dipanggil saat keluar/ganti akun): isi tidak boleh tersisa di DOM untuk pengguna berikutnya. */
  function kosongkan() {
    urutanKonteks++; urutanRetur++; urutanLaporan++; urutanPeriksa++;
    lepasSemuaPratinjau(formAktif);
    konteks = null; bulan = ''; dataRetur = null; dataLaporan = null; formAktif = null; tokenDipakai = '';
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  // Pembaruan aplikasi (service worker) menunda muat ulang otomatis selama formSedangDiisi() benar (app-core.js amanUntukReload,
  // app-admin.js tampilkanModalUpdate). Formulir Lapor Retur yang sedang terbuka (berisi foto) ikut dihitung agar tidak hilang.
  var formSedangDiisiAsli = typeof global.formSedangDiisi === 'function' ? global.formSedangDiisi : null;
  global.formSedangDiisi = function () {
    if (formAktif) return true;
    return formSedangDiisiAsli ? formSedangDiisiAsli.apply(this, arguments) : false;
  };

  global.djpmLaporRetur = {
    kosongkan: kosongkan,
    /** Dipanggil tiap tab Lapor Retur dibuka: bangun sekali (per akun), segarkan data. */
    buka: function (wadah) {
      var token = (dataPengguna && dataPengguna.token) || '';
      if (!el.akar || el.wadah !== wadah || token !== tokenDipakai) {
        tokenDipakai = token; konteks = null; bulan = ''; dataRetur = null; dataLaporan = null; formAktif = null;
        urutanRetur++; urutanLaporan++; urutanPeriksa++;
        bangun(wadah);
      }
      muatKonteks(false);
    }
  };
})(window);
