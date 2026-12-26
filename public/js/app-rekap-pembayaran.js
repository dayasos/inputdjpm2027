// Menu Pembayaran > Rekap (khusus Admin Utama): rekapitulasi pembayaran DJPM per bulan (usulan, tersalur lewat bank, retur ke rekening Dinsos,
// retur dibayar ulang, SILPA, persen) dan iuran BPJS TK. Rencana: plans/plan-rekap-pembayaran.md (bagian 11.4, 11.5).
// Dimuat saat tab Rekap dibuka (app-realisasi.js). Semua angka dihitung di server (aksi rekapTahunan: baca saja, tanpa data pribadi); layar ini hanya
// menggambar dan TIDAK menghitung ulang kecuali penjumlahan tampilan yang sudah disediakan server. Teks dari server selalu lewat textContent.
// Tombol Unduh Excel memuat app-rekap-pembayaran-excel.js (dimuat sekali, saat unduh pertama) dan meminta rincian 12 bulan dalam SATU permintaan.
// Warna layar ini = violet (tab lain di bilah Pembayaran: sky dan emerald).
(function (global) {
  'use strict';

  var TAHUN = 2027;
  var BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  var BATAS_PERHATIAN = 6;   // peringatan yang langsung terlihat; sisanya di balik tombol "Tampilkan semua"
  // Tempat memperbaiki tiap jenis peringatan: sub-tab Realisasi yang dibuka bila ada; selain itu hanya petunjuk teks (menu Retur & Kematian).
  var TUJUAN = {
    A1: { teks: 'Buka Realisasi DJPM', tab: 'realisasi', sub: 'djpm' },
    A2: { teks: 'Buka Realisasi DJPM', tab: 'realisasi', sub: 'djpm' },
    A4: { teks: 'Buka Realisasi DJPM', tab: 'realisasi', sub: 'djpm' },
    A6: { teks: 'Buka Realisasi DJPM', tab: 'realisasi', sub: 'djpm' },
    A9: { teks: 'Buka tab Pembayaran', tab: 'pembayaran', sub: '' },
    A7: { teks: 'Buka Realisasi BPJS TK', tab: 'realisasi', sub: 'bpjs' },
    A3: { teks: 'Periksa di menu Retur & Kematian > Import Excel', tab: '', sub: '' },
    A5: { teks: 'Periksa di menu Retur & Kematian > Proses Retur', tab: '', sub: '' },
    A8: { teks: 'Periksa di menu Retur & Kematian > Proses Retur', tab: '', sub: '' }
  };

  var el = {};              // elemen layar
  var data = null;          // jawaban rekapTahunan terakhir yang sah
  var diambilPada = null;   // waktu jawaban diterima
  var rincian = null;       // { bulan, hasil } rincian per layanan yang terbuka
  var semuaPerhatian = false;
  var urutan = 0;           // nomor permintaan rekap: jawaban basi diabaikan
  var urutanRincian = 0;
  var urutanUnduh = 0;
  var modulExcel = null;    // Promise pemuatan app-rekap-pembayaran-excel.js
  // Versi skrip ini (?v=...) dipakai juga untuk memuat penyusun Excel.
  var VERSI = '';
  try { VERSI = ((document.currentScript && /[?&]v=([^&]+)/.exec(document.currentScript.src)) || [])[1] || ''; } catch (_e) { VERSI = ''; }
  var generasi = 0;         // naik saat layar dikosongkan (keluar/ganti akun): pekerjaan lama tidak boleh menggambar lagi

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
  var UTAMA = 'bg-violet-600 hover:bg-violet-700 text-white';
  var GARIS = 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100';

  function server(aksi, args) {
    return new Promise(function (resolve, reject) {
      var run = global.google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      run[aksi].apply(run, [dataPengguna.token].concat(args || []));
    });
  }
  function toast(pesan, jenis) { if (typeof tampilkanToast === 'function') tampilkanToast(pesan, jenis); }
  function pesanGalat(e) { return typeof pesanErrorRamah === 'function' ? pesanErrorRamah(e) : String((e && e.message) || e); }
  function angka(n) { return Number(n || 0).toLocaleString('id-ID'); }
  function rp(n) { var x = Number(n || 0); return (x < 0 ? '-' : '') + 'Rp ' + Math.abs(x).toLocaleString('id-ID'); }
  function nama(b) { return b.charAt(0) + b.slice(1).toLowerCase(); }
  function persen(p) { return p === null || p === undefined ? '–' : Number(p).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%'; }
  function waktuIndo(w) { return w ? new Date(w).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short' }) + ' WIB' : ''; }
  function ada(h, kunci) { return h && h[kunci] !== null && h[kunci] !== undefined; }

  /** Sel angka: rupiah (rata kanan, angka sejajar) + jumlah orang kecil di bawahnya; "–" abu-abu bila belum ada data. */
  function selAngka(rupiah, orang, opsi) {
    opsi = opsi || {};
    var td = buat('td', 'px-3 py-2 text-right align-top whitespace-nowrap tabular-nums' + (opsi.kelas ? ' ' + opsi.kelas : ''));
    if (rupiah === null || rupiah === undefined) { td.appendChild(buat('span', 'text-slate-400', '–')); return td; }
    td.appendChild(buat('div', opsi.merah ? 'text-red-700 font-semibold' : '', rupiah < 0 ? '-' + angka(-rupiah) : angka(rupiah)));
    if (orang !== null && orang !== undefined) td.appendChild(buat('div', 'text-[11px] text-slate-500', angka(orang) + ' orang'));
    if (opsi.catatan) td.appendChild(buat('div', 'text-[11px] text-slate-500', opsi.catatan));
    return td;
  }
  function selTeks(teks, kelas) { return buat('td', 'px-3 py-2 align-top ' + (kelas || ''), teks); }
  function kepalaTabel(judul, akhirKiri) {
    var tr = buat('tr', '');
    judul.forEach(function (j, i) {
      var th = buat('th', 'px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-violet-800 bg-violet-50 border-b border-violet-200 ' + (i === 0 ? 'text-left sticky left-0 z-10' : (i === judul.length - 1 && akhirKiri ? 'text-left' : 'text-right')), j);
      th.scope = 'col';
      tr.appendChild(th);
    });
    var thead = buat('thead', '');
    thead.appendChild(tr);
    return thead;
  }
  function bungkusTabel(tabel) {
    var w = buat('div', 'overflow-x-auto rounded-xl border border-slate-200 bg-white');
    w.appendChild(tabel);
    return w;
  }

  // ---------------------------------------------------------------- status data per bulan
  function adaDaftar(b) { return !!(b.waktu && b.waktu.daftar) || (b.usulan && b.usulan.orang > 0); }
  function adaBank(b) { return b.jumlahBerkas > 0; }
  /** { teks, kelas } status data DJPM bulan itu. */
  function statusDjpm(b) {
    if (b.status === 'LENGKAP') return { teks: '● Lengkap', kelas: 'text-emerald-700', ket: 'Semua layanan di daftar sudah punya berkas bank.' };
    if (b.status === 'SEBAGIAN') {
      var kurang = (b.layananTanpaBerkas || []);
      return { teks: '◐ Sebagian', kelas: 'text-amber-700', ket: kurang.length ? 'Berkas bank belum ada: ' + kurang.join(', ') : (adaDaftar(b) ? '' : 'Berkas bank ada, daftar Pembayaran belum dibuat') };
    }
    if (b.status === 'MENUNGGU_BANK') return { teks: '○ Menunggu berkas bank', kelas: 'text-slate-600', ket: 'Daftar Pembayaran sudah ada.' };
    return { teks: '○ Belum ada', kelas: 'text-slate-400', ket: '' };
  }
  function statusBpjs(b) {
    var p = b.bpjs;
    if (!p) return { teks: '○ Belum ada', kelas: 'text-slate-400', ket: '' };
    if (p.sudahImpor) return { teks: '● Invoice diimpor', kelas: 'text-emerald-700', ket: '' };
    return { teks: '◐ Daftar ada, invoice belum', kelas: 'text-amber-700', ket: '' };
  }

  // ---------------------------------------------------------------- bagian layar
  function barisPerhatian() {
    var daftar = (data.perhatian || []);
    var kotak = buat('section', 'mb-5 rounded-xl border p-4 ' + (daftar.length ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'));
    kotak.setAttribute('aria-label', 'Perlu perhatian');
    if (!daftar.length) {
      kotak.appendChild(buat('p', 'text-sm font-semibold text-emerald-800', data.bulanBerdata > 0 ? '✓ Tidak ada yang perlu diperhatikan pada data yang sudah ada.' : 'Belum ada data untuk diperiksa.'));
      return kotak;
    }
    kotak.appendChild(buat('h3', 'text-sm font-bold text-amber-900 mb-2', '⚠ Perlu perhatian (' + daftar.length + ')'));
    var ul = buat('ul', 'space-y-2');
    var tampil = semuaPerhatian ? daftar : daftar.slice(0, BATAS_PERHATIAN);
    tampil.forEach(function (p) {
      var li = buat('li', 'text-xs text-slate-800 flex flex-wrap items-baseline gap-x-2 gap-y-1');
      li.appendChild(buat('span', 'font-bold ' + (p.tingkat === 'TINGGI' ? 'text-red-700' : 'text-amber-800'), nama(p.bulan) + ' · ' + p.kode));
      li.appendChild(buat('span', 'flex-1 min-w-[12rem]', p.pesan));
      var t = TUJUAN[p.kode];
      if (t && t.tab) li.appendChild(tombol(t.teks, GARIS + ' !min-h-[30px] !py-1', function () { pergi(t); }));
      else if (t) li.appendChild(buat('span', 'text-[11px] text-slate-600', t.teks));
      ul.appendChild(li);
    });
    kotak.appendChild(ul);
    if (daftar.length > BATAS_PERHATIAN) {
      kotak.appendChild(tombol(semuaPerhatian ? 'Ringkas' : 'Tampilkan semua (' + daftar.length + ')', GARIS + ' mt-3', function () { semuaPerhatian = !semuaPerhatian; gambar(); }));
    }
    return kotak;
  }

  /** Pindah ke tab/sub-tab lain di menu Pembayaran dengan menekan tombolnya (logika pemuatan ada di app-realisasi.js). */
  function pergi(t) {
    var tab = document.getElementById('tools-tab-' + t.tab);
    if (tab) tab.click();
    if (t.sub) { var sub = document.getElementById('realisasi-sub-' + t.sub); if (sub) sub.click(); }
    var nav = document.getElementById('tools-tab-nav');
    if (nav && nav.scrollIntoView) nav.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function kartu(judul, nilai, sub, kelasNilai) {
    var k = buat('div', 'rounded-xl border border-violet-200 bg-violet-50/50 p-3.5');
    k.appendChild(buat('div', 'text-[11px] font-bold uppercase tracking-wide text-violet-800', judul));
    k.appendChild(buat('div', 'mt-1 text-lg font-extrabold tabular-nums ' + (kelasNilai || 'text-slate-900'), nilai));
    k.appendChild(buat('div', 'mt-0.5 text-[11px] text-slate-600', sub));
    return k;
  }
  function barisKartu() {
    var j = data.jumlah;
    var grid = buat('div', 'grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5');
    var dari = 'dari ' + data.bulanBerdata + ' bulan berdata';
    grid.appendChild(kartu('Total usulan', rp(j.usulan.rupiah), angka(j.usulan.orang) + ' orang · ' + dari));
    grid.appendChild(kartu('Jumlah tersalur', rp(j.jumlahTersalur.rupiah), j.persen === null ? 'persen belum dapat dihitung (belum ada berkas bank dengan daftar Pembayaran)' : persen(j.persen) + ' dari usulan layanan yang berkasnya sudah diimpor'));
    var negatif = j.silpa.rupiah < 0;
    grid.appendChild(kartu('SILPA (retur belum dibayar ulang)', (negatif ? '⚠ ' : '') + rp(j.silpa.rupiah), angka(j.silpa.orang) + ' orang', negatif ? 'text-red-700' : ''));
    grid.appendChild(kartu('Iuran BPJS TK dibayar', rp(j.bpjs.dibayar), 'tagihan ' + rp(j.bpjs.tagihan)));
    return grid;
  }

  function tabelA() {
    var bagian = buat('section', 'mb-6');
    bagian.appendChild(buat('h3', 'text-sm font-bold text-slate-800 mb-2', 'Tabel A · Kompensasi DJPM per bulan'));
    var tabel = buat('table', 'w-full min-w-[56rem] text-xs');
    tabel.appendChild(kepalaTabel(['Bulan', 'Usulan', 'Tersalur bank', 'Retur rek. Dinsos', 'Retur dibayar ulang', 'Jumlah tersalur', '%', 'SILPA', 'Status data'], true));
    var tbody = buat('tbody', 'divide-y divide-slate-100');
    data.bulan.forEach(function (b) {
      var daftar = adaDaftar(b), bank = adaBank(b), sementara = b.status === 'SEBAGIAN';
      var tr = buat('tr', 'bg-white');
      var tdBulan = buat('td', 'px-3 py-2 align-top font-semibold text-left sticky left-0 z-10 bg-white');
      var tb = buat('button', 'text-violet-700 hover:underline text-left font-semibold', nama(b.bulan));
      tb.type = 'button';
      tb.setAttribute('aria-expanded', String(!!rincian && rincian.bulan === b.bulan));
      tb.addEventListener('click', function () { bukaRincian(b.bulan); });
      tdBulan.appendChild(tb);
      tr.appendChild(tdBulan);
      var catatanBasis = sementara && daftar && b.usulanBasis && b.usulanBasis.rupiah !== b.usulan.rupiah ? 'basis berkas: ' + angka(b.usulanBasis.rupiah) : '';
      tr.appendChild(daftar ? selAngka(b.usulan.rupiah, b.usulan.orang, { catatan: catatanBasis }) : selAngka(null));
      tr.appendChild(bank ? selAngka(b.tersalurBank.rupiah, b.tersalurBank.orang) : selAngka(null));
      tr.appendChild(bank ? selAngka(b.retur.rupiah, b.retur.orang) : selAngka(null));
      tr.appendChild(bank ? selAngka(b.returDibayarUlang.rupiah, b.returDibayarUlang.orang) : selAngka(null));
      tr.appendChild(bank ? selAngka(b.jumlahTersalur.rupiah, b.jumlahTersalur.orang) : selAngka(null));
      var tdPersen = buat('td', 'px-3 py-2 text-right align-top whitespace-nowrap tabular-nums');
      if (!bank || !daftar || b.persen === null) tdPersen.appendChild(buat('span', 'text-slate-400', '–'));
      else { tdPersen.appendChild(buat('div', 'font-semibold', persen(b.persen))); if (sementara) tdPersen.appendChild(buat('div', 'text-[11px] text-amber-700', 'sementara')); }
      tr.appendChild(tdPersen);
      // SILPA hanya bergantung pada berkas bank dan retur dibayar ulang (bukan usulan), jadi tetap tampil walau daftar belum dibuat; sama dengan JUMLAH.
      var negatif = bank && b.silpa.rupiah < 0;
      tr.appendChild(bank ? selAngka(b.silpa.rupiah, b.silpa.orang, { merah: negatif, catatan: negatif ? '⚠ melebihi retur bank' : '' }) : selAngka(null));
      var st = statusDjpm(b);
      var tdSt = buat('td', 'px-3 py-2 align-top text-left');
      tdSt.appendChild(buat('div', 'font-semibold whitespace-nowrap ' + st.kelas, st.teks));
      if (st.ket) tdSt.appendChild(buat('div', 'text-[11px] text-slate-500 max-w-[16rem]', st.ket));
      tr.appendChild(tdSt);
      tbody.appendChild(tr);
    });
    // Baris JUMLAH
    var j = data.jumlah;
    var tf = buat('tr', 'bg-violet-50 font-bold border-t-2 border-violet-200');
    var tdJ = buat('td', 'px-3 py-2 text-left sticky left-0 z-10 bg-violet-50 text-violet-900', 'JUMLAH');
    tf.appendChild(tdJ);
    tf.appendChild(selAngka(j.usulan.rupiah, j.usulan.orang));
    tf.appendChild(selAngka(j.tersalurBank.rupiah, j.tersalurBank.orang));
    tf.appendChild(selAngka(j.retur.rupiah, j.retur.orang));
    tf.appendChild(selAngka(j.returDibayarUlang.rupiah, j.returDibayarUlang.orang));
    tf.appendChild(selAngka(j.jumlahTersalur.rupiah, j.jumlahTersalur.orang));
    var tdP = buat('td', 'px-3 py-2 text-right tabular-nums', persen(j.persen));
    tf.appendChild(tdP);
    tf.appendChild(selAngka(j.silpa.rupiah, j.silpa.orang, { merah: j.silpa.rupiah < 0 }));
    tf.appendChild(selTeks('', ''));
    tbody.appendChild(tf);
    tabel.appendChild(tbody);
    bagian.appendChild(bungkusTabel(tabel));
    bagian.appendChild(buat('p', 'mt-2 text-[11px] text-slate-500', 'Klik nama bulan untuk melihat rincian per layanan. "–" = datanya belum ada (bukan nol). % = jumlah tersalur ÷ usulan layanan yang berkas banknya sudah diimpor (usulan basis ' + rp(j.usulanBasis.rupiah) + '), dipotong dua desimal, bukan dibulatkan.'));
    return bagian;
  }

  function tabelB() {
    var bagian = buat('section', 'mb-6');
    bagian.appendChild(buat('h3', 'text-sm font-bold text-slate-800 mb-2', 'Tabel B · Iuran BPJS Ketenagakerjaan per bulan'));
    var tabel = buat('table', 'w-full min-w-[44rem] text-xs');
    tabel.appendChild(kepalaTabel(['Bulan', 'Potongan peserta', 'Tagihan', 'Tidak dibayarkan', 'Dibayar', 'Selisih', 'Status data'], true));
    var tbody = buat('tbody', 'divide-y divide-slate-100');
    data.bulan.forEach(function (b) {
      var p = b.bpjs, tr = buat('tr', 'bg-white');
      tr.appendChild(buat('td', 'px-3 py-2 align-top font-semibold text-left sticky left-0 z-10 bg-white', nama(b.bulan)));
      tr.appendChild(p ? selAngka(p.potongan.rupiah, p.potongan.orang) : selAngka(null));
      tr.appendChild(p && ada(p, 'tagihan') ? selAngka(p.tagihan) : selAngka(null));
      tr.appendChild(p && ada(p, 'tidakDibayarkan') ? selAngka(p.tidakDibayarkan) : selAngka(null));
      tr.appendChild(p && ada(p, 'dibayar') ? selAngka(p.dibayar) : selAngka(null));
      var beda = p && ada(p, 'selisih') && p.selisih !== 0;
      tr.appendChild(p && ada(p, 'selisih') ? selAngka(p.selisih, null, { merah: beda, catatan: beda ? '⚠ beda dari potongan' : '' }) : selAngka(null));
      var st = statusBpjs(b);
      var td = buat('td', 'px-3 py-2 align-top text-left');
      td.appendChild(buat('div', 'font-semibold whitespace-nowrap ' + st.kelas, st.teks));
      tr.appendChild(td);
      tbody.appendChild(tr);
    });
    var j = data.jumlah.bpjs;
    var tf = buat('tr', 'bg-violet-50 font-bold border-t-2 border-violet-200');
    tf.appendChild(buat('td', 'px-3 py-2 text-left sticky left-0 z-10 bg-violet-50 text-violet-900', 'JUMLAH'));
    tf.appendChild(selAngka(j.potongan));
    tf.appendChild(selAngka(j.tagihan));
    tf.appendChild(selAngka(j.tidakDibayarkan));
    tf.appendChild(selAngka(j.dibayar));
    tf.appendChild(selAngka(null));
    tf.appendChild(selTeks('', ''));
    tbody.appendChild(tf);
    tabel.appendChild(tbody);
    bagian.appendChild(bungkusTabel(tabel));
    bagian.appendChild(buat('p', 'mt-2 text-[11px] text-slate-500', 'Potongan peserta = jumlah potongan di daftar Pembayaran BPJS (sama dengan yang dipakai Realisasi BPJS TK). Tidak dibayarkan = tagihan − dibayar. Selisih = dibayar − potongan; bulan tanpa invoice tampil "–".'));
    return bagian;
  }

  function keterangan() {
    var k = buat('details', 'text-xs text-slate-600 rounded-xl border border-slate-200 bg-slate-50 p-3');
    k.appendChild(buat('summary', 'cursor-pointer font-semibold text-slate-700', 'Keterangan rumus'));
    var ul = buat('ul', 'mt-2 space-y-1 list-disc pl-5');
    [
      'Usulan: jumlah diterima pada daftar Pembayaran DJPM bulan itu.',
      'Tersalur bank: baris berkas bank yang cocok dengan penerima (termasuk yang dibayar di berkas layanan lain).',
      'Retur rek. Dinsos: baris berkas bank ke Rekening Kas Dinsos; jumlah orang = rupiah ÷ nominal layanan.',
      'Retur dibayar ulang: perbaikan retur berstatus Sudah Dibayarkan, dicatat di bulan pembayaran asalnya.',
      'Jumlah tersalur = tersalur bank + retur dibayar ulang. SILPA = retur bank − retur dibayar ulang (negatif ditampilkan apa adanya).',
      'Bulan Sebagian: angka hasil hanya dari layanan yang berkas banknya sudah diimpor, dan % bersifat sementara.'
    ].forEach(function (t) { ul.appendChild(buat('li', '', t)); });
    k.appendChild(ul);
    return k;
  }

  // ---------------------------------------------------------------- rincian per layanan
  function kalimat(b) {
    var n = nama(b.bulan);
    if (!adaBank(b)) return n + ': berkas bank belum diimpor, jadi hasil pembayaran belum bisa dihitung.' + (adaDaftar(b) ? ' Usulan ' + rp(b.usulan.rupiah) + ' (' + angka(b.usulan.orang) + ' orang).' : '');
    var s = n + ': usulan ' + (adaDaftar(b) ? rp(b.usulanBasis.rupiah) + ' (' + angka(b.usulanBasis.orang) + ' orang)' : 'belum diketahui (daftar Pembayaran belum dibuat)') +
      '; tersalur lewat bank ' + rp(b.tersalurBank.rupiah) + ' (' + angka(b.tersalurBank.orang) + ' orang)' +
      '; retur ke rekening Dinsos ' + rp(b.retur.rupiah) + ' (' + angka(b.retur.orang) + ' orang)' +
      '; sudah dibayar ulang ' + angka(b.returDibayarUlang.orang) + ' orang (' + rp(b.returDibayarUlang.rupiah) + ')' +
      '; SILPA ' + rp(b.silpa.rupiah) + ' (' + angka(b.silpa.orang) + ' orang).';
    if (b.status === 'SEBAGIAN') s += ' Angka ini baru sebagian karena sebagian layanan belum punya berkas bank.';
    return s;
  }

  function panelRincian() {
    var w = el.rincian;
    w.textContent = '';
    if (!rincian) { w.classList.add('hidden'); return; }
    w.classList.remove('hidden');
    var b = rincian.bulan;
    var kotak = buat('div', 'rounded-xl border-2 border-violet-300 bg-white p-4');
    var kepala = buat('div', 'flex items-center justify-between gap-3 mb-2');
    kepala.appendChild(buat('h3', 'text-sm font-bold text-violet-900', 'Rincian per layanan · ' + nama(b)));
    kepala.appendChild(tombol('Tutup', GARIS, function () { tutupRincian(); }));
    kotak.appendChild(kepala);
    if (rincian.memuat) { kotak.appendChild(buat('p', 'text-xs text-slate-500', 'Memuat rincian...')); w.appendChild(kotak); return; }
    if (rincian.galat) {
      kotak.appendChild(buat('p', 'text-xs text-red-700', rincian.galat));
      kotak.appendChild(tombol('Coba lagi', UTAMA + ' mt-2', function () { muatRincian(b); }));
      w.appendChild(kotak);
      return;
    }
    var bulanData = rincian.hasil;
    kotak.appendChild(buat('p', 'text-xs text-slate-700 mb-3', kalimat(bulanData)));
    var tabel = buat('table', 'w-full min-w-[56rem] text-xs');
    tabel.appendChild(kepalaTabel(['Layanan', 'Usulan', 'Tersalur bank', 'Retur rek. Dinsos', 'Retur dibayar ulang', 'Jumlah tersalur', '%', 'SILPA', 'Tidak dikenal', 'Berkas bank'], true));
    var tbody = buat('tbody', 'divide-y divide-slate-100');
    (bulanData.rincian || []).forEach(function (r) {
      var tr = buat('tr', 'bg-white');
      tr.appendChild(buat('td', 'px-3 py-2 align-top font-semibold text-left sticky left-0 z-10 bg-white', r.layanan));
      tr.appendChild(selAngka(r.usulan.rupiah, r.usulan.orang));
      var imp = r.sudahImpor;
      tr.appendChild(imp ? selAngka(r.tersalurBank.rupiah, r.tersalurBank.orang) : selAngka(null));
      tr.appendChild(imp ? selAngka(r.retur.rupiah, r.retur.orang, { catatan: r.retur.bulat ? '' : '⚠ bukan kelipatan nominal' }) : selAngka(null));
      // Retur dibayar ulang layanan yang berkasnya belum diimpor tetap ditampilkan di sini (tidak ikut hasil bulan).
      tr.appendChild(selAngka(r.returDibayarUlang.rupiah, r.returDibayarUlang.orang, { catatan: imp ? '' : 'belum ikut hasil' }));
      tr.appendChild(imp ? selAngka(r.jumlahTersalur.rupiah, r.jumlahTersalur.orang) : selAngka(null));
      tr.appendChild(buat('td', 'px-3 py-2 text-right align-top tabular-nums', imp ? persen(r.persen) : '–'));
      tr.appendChild(imp ? selAngka(r.silpa.rupiah, r.silpa.orang, { merah: r.silpa.rupiah < 0 }) : selAngka(null));
      tr.appendChild(imp ? selAngka(r.tidakDikenal.rupiah, r.tidakDikenal.orang, { merah: r.tidakDikenal.orang > 0 }) : selAngka(null));
      tr.appendChild(buat('td', 'px-3 py-2 align-top text-left font-semibold ' + (imp ? 'text-emerald-700' : 'text-slate-400'), imp ? '● Sudah diimpor' : '○ Belum diimpor'));
      tbody.appendChild(tr);
    });
    if (!(bulanData.rincian || []).length) {
      var kosong = buat('tr', '');
      var td = buat('td', 'px-3 py-4 text-center text-slate-500', 'Belum ada data layanan untuk bulan ini.');
      td.colSpan = 10;
      kosong.appendChild(td);
      tbody.appendChild(kosong);
    }
    tabel.appendChild(tbody);
    kotak.appendChild(bungkusTabel(tabel));
    kotak.appendChild(buat('p', 'mt-2 text-[11px] text-slate-500', 'Data Retur bulan ini: ' + angka(bulanData.dataRetur) + ' baris (satu berkas untuk semua layanan), pembanding jumlah orang retur dari berkas bank. Rincian nama dan rekening ada di layar sumbernya (Realisasi DJPM, Retur & Kematian).'));
    w.appendChild(kotak);
    if (w.scrollIntoView && !rincian.digulir) { rincian.digulir = true; w.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }

  function tutupRincian() { urutanRincian++; rincian = null; gambar(); }
  function bukaRincian(b) {
    if (rincian && rincian.bulan === b) { tutupRincian(); return; }
    muatRincian(b);
  }
  function muatRincian(b) {
    var saya = ++urutanRincian, gen = generasi, tag = 'rincian-' + saya;
    rincian = { bulan: b, memuat: true, hasil: null, galat: '' };
    gambar();
    server('rekapTahunan', [b, tag]).then(function (h) {
      if (gen !== generasi || saya !== urutanRincian || !rincian || rincian.bulan !== b) return;
      var bulanData = h && h.sukses !== false && h.bulan ? h.bulan.filter(function (x) { return x.bulan === b; })[0] : null;
      if (!bulanData || h.tag !== tag) { rincian = { bulan: b, memuat: false, hasil: null, galat: (h && h.pesan) || 'Rincian tidak dapat dimuat. Silakan coba lagi.' }; } else { rincian = { bulan: b, memuat: false, hasil: bulanData, galat: '' }; }
      gambar();
    }).catch(function (e) {
      if (gen !== generasi || saya !== urutanRincian || !rincian || rincian.bulan !== b) return;
      rincian = { bulan: b, memuat: false, hasil: null, galat: pesanGalat(e) };
      gambar();
    });
  }

  // ---------------------------------------------------------------- keadaan layar
  function kerangka() {
    var w = buat('div', 'space-y-3 animate-pulse');
    w.setAttribute('aria-busy', 'true');
    for (var i = 0; i < 4; i++) w.appendChild(buat('div', 'h-16 rounded-xl bg-slate-100'));
    return w;
  }
  function bangun(wadah) {
    el.wadah = wadah;
    wadah.textContent = '';
    var kepala = buat('div', 'flex flex-wrap items-start justify-between gap-3 mb-4');
    var kiri = buat('div', '');
    kiri.appendChild(buat('h2', 'text-base font-extrabold text-slate-900 uppercase tracking-wide', 'Rekapitulasi Pembayaran Dana Jasa Pelayanan Masyarakat (DJPM) Kota Medan'));
    el.tahun = buat('p', 'text-xs text-slate-500 mt-0.5', 'Tahun ' + TAHUN);
    kiri.appendChild(el.tahun);
    el.posisi = buat('p', 'text-xs text-slate-500', '');
    kiri.appendChild(el.posisi);
    kepala.appendChild(kiri);
    var aksi = buat('div', 'flex flex-wrap gap-2');
    el.unduh = tombol('Unduh Excel', UTAMA, function () { unduh(); });
    el.unduh.id = 'rekap-unduh';
    el.unduh.disabled = true;
    el.unduh.classList.add('opacity-60');
    aksi.appendChild(el.unduh);
    el.muatUlang = tombol('Muat ulang', GARIS, function () { muat(); });
    el.muatUlang.id = 'rekap-muat-ulang';
    aksi.appendChild(el.muatUlang);
    kepala.appendChild(aksi);
    wadah.appendChild(kepala);
    el.isi = buat('div', '');
    wadah.appendChild(el.isi);
    el.rincian = buat('div', 'mb-6 hidden');
    wadah.appendChild(el.rincian);
  }

  function gambar() {
    if (!el.isi) return;
    el.isi.textContent = '';
    if (el.tahun) el.tahun.textContent = 'Tahun ' + TAHUN;
    if (el.posisi) el.posisi.textContent = diambilPada ? 'Posisi data: ' + waktuIndo(diambilPada) : '';
    if (!data) { el.isi.appendChild(kerangka()); panelRincian(); return; }
    var kosongTotal = data.bulanBerdata === 0 && !data.jumlah.bpjs.potongan && !data.jumlah.bpjs.tagihan;
    if (kosongTotal) {
      var k = buat('div', 'rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center');
      k.appendChild(buat('p', 'text-sm font-semibold text-slate-700', 'Belum ada data ' + TAHUN));
      k.appendChild(buat('p', 'text-xs text-slate-500 mt-1', 'Rekap muncul setelah daftar Pembayaran dibuat dan berkas bank diimpor di tab Realisasi.'));
      el.isi.appendChild(k);
      panelRincian();
      return;
    }
    el.isi.appendChild(barisPerhatian());
    el.isi.appendChild(barisKartu());
    el.isi.appendChild(tabelA());
    // Panel rincian dipindah tepat di bawah Tabel A (wadahnya dibuat sekali di bangun()).
    el.isi.appendChild(el.rincian);
    panelRincian();
    el.isi.appendChild(tabelB());
    el.isi.appendChild(keterangan());
  }

  function tampilkanGalat(pesan) {
    if (!el.isi) return;
    el.isi.textContent = '';
    var k = buat('div', 'rounded-xl border border-red-200 bg-red-50 p-5');
    k.appendChild(buat('p', 'text-sm font-semibold text-red-800', 'Rekap belum dapat dimuat'));
    k.appendChild(buat('p', 'text-xs text-red-700 mt-1', pesan || 'Terjadi kesalahan. Silakan coba lagi.'));
    k.appendChild(tombol('Coba lagi', UTAMA + ' mt-3', function () { muat(); }));
    el.isi.appendChild(k);
  }

  function muat() {
    var saya = ++urutan, gen = generasi, tag = 'rekap-' + saya;
    // Rincian yang sedang terbuka ikut diminta dalam permintaan yang sama (satu permintaan, hemat server).
    var bulanRinci = rincian && !rincian.memuat ? rincian.bulan : '', rinciSaya = urutanRincian;
    if (el.muatUlang) { el.muatUlang.disabled = true; el.muatUlang.classList.add('opacity-60'); }
    if (!data) gambar();
    var pulih = function () { if (el.muatUlang) { el.muatUlang.disabled = false; el.muatUlang.classList.remove('opacity-60'); } };
    server('rekapTahunan', [bulanRinci, tag]).then(function (h) {
      if (gen !== generasi || saya !== urutan) return;
      pulih();
      if (!h || h.sukses === false || !h.bulan || h.tag !== tag) {
        if (!data) tampilkanGalat(h && h.pesan);
        else if (typeof tampilkanToast === 'function') tampilkanToast((h && h.pesan) || 'Rekap gagal diperbarui.', 'gagal');
        return;
      }
      data = h;
      if (Number(h.tahun) > 0) TAHUN = Number(h.tahun);   // tahun mengikuti server (TAHUN_AKTIF), bukan angka tetap
      diambilPada = new Date().toISOString();
      if (el.unduh && !unduhSibuk) { el.unduh.disabled = false; el.unduh.classList.remove('opacity-60'); }
      // Rincian diperbarui hanya bila pengguna tidak membuka/menutup rincian lain selama menunggu.
      if (bulanRinci && rincian && rincian.bulan === bulanRinci && rinciSaya === urutanRincian) {
        var baru = h.bulan.filter(function (x) { return x.bulan === bulanRinci; })[0];
        if (baru && baru.rincian) rincian = { bulan: bulanRinci, memuat: false, hasil: baru, galat: '', digulir: true };
      }
      gambar();
    }).catch(function (e) {
      if (gen !== generasi || saya !== urutan) return;
      pulih();
      if (!data) tampilkanGalat(pesanGalat(e));
      else if (typeof tampilkanToast === 'function') tampilkanToast(pesanGalat(e), 'gagal');
    });
  }

  // ---------------------------------------------------------------- unduh Excel
  var unduhSibuk = false;
  function muatModulExcel() {
    if (global.djpmRekapExcel) return Promise.resolve(global.djpmRekapExcel);
    if (!modulExcel) {
      modulExcel = new Promise(function (resolve, reject) {
        var sk = document.createElement('script');
        var gagal = function () { sk.remove(); modulExcel = null; reject(new Error('Penyusun Excel gagal dimuat. Periksa koneksi, lalu coba lagi.')); };
        sk.src = '/js/app-rekap-pembayaran-excel.js' + (VERSI ? '?v=' + VERSI : '');
        sk.onload = function () { if (global.djpmRekapExcel) resolve(global.djpmRekapExcel); else gagal(); };
        sk.onerror = gagal;
        document.head.appendChild(sk);
      });
    }
    return modulExcel;
  }
  function unduh() {
    if (unduhSibuk || !data) return;
    unduhSibuk = true;
    var gen = generasi, saya = ++urutanUnduh, tag = 'excel-' + saya, btn = el.unduh;
    btn.disabled = true; btn.classList.add('opacity-60'); btn.textContent = 'Menyusun...';
    var pulih = function () { unduhSibuk = false; btn.disabled = false; btn.classList.remove('opacity-60'); btn.textContent = 'Unduh Excel'; };
    // Satu permintaan membawa rincian 12 bulan; berkas disusun dari jawaban yang SAMA (angka di Excel = angka pada saat unduh, bukan tampilan lama).
    server('rekapTahunan', ['SEMUA', tag]).then(function (h) {
      if (gen !== generasi || saya !== urutanUnduh) return null;
      if (!h || h.sukses === false || !h.bulan || h.tag !== tag) throw new Error((h && h.pesan) || 'Rekap tidak dapat dimuat. Silakan coba lagi.');
      return muatModulExcel().then(function (X) {
        h.diambilPada = new Date().toISOString();
        return X.susun(h).then(function (isi) { return { X: X, isi: isi }; });
      });
    }).then(function (x) {
      if (!x || gen !== generasi || saya !== urutanUnduh) { if (gen === generasi) pulih(); return; }
      x.X.simpanBerkas(x.isi, x.X.namaBerkas());
      pulih();
      toast('Rekap Pembayaran DJPM ' + TAHUN + ' diunduh.', 'sukses');
    }).catch(function (e) {
      if (gen !== generasi) return;
      pulih();
      toast(pesanGalat(e), 'gagal');
    });
  }

  function kosongkan() {
    generasi++; urutan++; urutanRincian++; urutanUnduh++; unduhSibuk = false;
    data = null; diambilPada = null; rincian = null; semuaPerhatian = false;
    if (el.wadah) el.wadah.textContent = '';
    el = {};
  }

  global.djpmRekapPembayaran = {
    kosongkan: kosongkan,
    /** Dipanggil tiap tab Rekap dibuka: bangun sekali, lalu muat ulang datanya. */
    buka: function (wadah) {
      if (!el.isi) bangun(wadah);
      muat();
    }
  };
})(window);
