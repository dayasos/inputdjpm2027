# Rencana: Perbaikan Berkas Tidak Lengkap tetap dibuka setelah input ditutup

- Dibuat 2026-12-01. **Keputusan K1–K6 disetujui user 2026-12-01 ("setujui semua").**
- **LIVE 2026-12-01:** fungsi api v146 (dideploy 02:30 UTC; v145 sebelumnya diunduh & identik HEAD 79528b9, 0 beda), push main fd236a0,
  situs menyajikan ?v=20271130 (3 berkas JS identik lokal). Log 15 mnt: 710 permintaan, semua 200; 1 edit nyata tersimpan setelah deploy.
  Sisa: T7 pantau 4–5 Des (tutup otomatis jadwal #6) & 11–12 Des (TMS otomatis); user uji klik akun petugas bila mau.
- Status (riwayat): **T1–T3 SELESAI LOKAL 2026-12-01** (kode + uji + tinjauan), belum commit/deploy. Tunggu "tayangkan" untuk T4–T5.
  - Uji: 842/842 (termasuk 6 murni + 10 server PGlite baru, 8/8 mutan tertangkap), uji layar baru 13/13 + 7 uji layar lama lulus,
    deno check sama dengan HEAD (10 galat lama, 0 baru), check-css OK (CSS tak berubah), build OK, baris index.html/app-transaksi.js tetap.
  - Tinjauan ke-2 (2026-12-01): "hari ini WIB" kini `to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD')` (tidak bergantung DateStyle;
    produksi ISO, hasil identik dicek). Hanya 2 gerbang penutupan di server (simpan & edit di penerima.ts, unggah di setelan.ts) -- semua tercakup.
  - Versi skrip ?v=20271130.
  - TAMBAHAN 2026-12-01 (permintaan user, ditayangkan SEKALIAN): banner berjalan merah informasi penutupan `public/js/app-banner-tutup-input.js`
    (dimuat malas lewat SKRIP_PETUGAS di app-pesan-periode.js untuk semua peran penginput; bukan UTAMA/VERIFIKATOR). Teks: ditutup Jum'at
    4 Des 2026 23.59 WIB + BTL masih bisa diperbaiki s.d. 11 Des. Hilang sendiri pada 4 Des 23.59 WIB atau begitu periode ditutup; di akun GMM
    diletakkan di bawah banner koordinat. WAKTU_TUTUP_ISO tertulis di kode -> jadwal TUTUP harus dipasang pada waktu yang sama.
    Uji: murni 4/4 (banner-tutup-input.test.mjs), layar 12/12 (layar/banner-tutup-input.mjs). Total uji 846/846.
    Tinjauan ke-2: banner kini memakai JAM SERVER (window.djpmWaktu.sekarang dari app-pesan-periode.js) dan DISEMBUNYIKAN bila jadwal TUTUP
    yang terpasang berbeda dari 4 Des 23.59 WIB (mis. diundur) -- hitung mundur bawaan yang tampil. Uji 848/848, layar 15/15.
  - **T6 DIKERJAKAN LEBIH DULU (2026-12-01 02:26 UTC, atas permintaan user):** jadwal TUTUP #6 = 2026-12-04 23:59 WIB (16:59Z), status
    MENUNGGU, dibuat_oleh 'admin', tanpa pesan; riwayat_setelan JADWAL_PERIODE_TUTUP tercatat; sinyal realtime terkirim. pg_cron
    terapkan-jadwal-periode sehat (1.440/1.440 sukses 24 jam). AKIBAT: T4–T5 (deploy) WAJIB selesai sebelum 4 Des 23.59 WIB, kalau
    tidak petugas tak bisa memperbaiki BTL setelah tutup. Batalkan: Admin > Jadwal & Pesan Penutupan > Batalkan (atau status DIBATALKAN). Kerangka uji `_harness-pg.mjs` mendapat opsi `asli` (muat modul asli walau biasanya ditiru).
- Tenggat: harus LIVE sebelum user memasang jadwal TUTUP 4 Des 2026 23.59 WIB (target LIVE paling lambat 3 Des).

## 1. Tujuan

| Kegiatan (akun Kecamatan / Kemenag / MUI) setelah 4 Des 23.59 WIB | Hasil |
|---|---|
| Input data baru | Tetap ditolak |
| Edit data Memenuhi Syarat / Proses Verifikasi | Tetap ditolak |
| Edit + ganti berkas data **Berkas Tidak Lengkap** | **Boleh sampai batas perbaikan data itu (11 Des 2026 23.59 WIB)** |
| Tombol "Lapor sudah diperbaiki" | Boleh (tidak berubah) |
| BTL -> TMS otomatis 12 Des 01.00 WIB | Jalan (tidak berubah) |
| Admin Utama, verifikator, verifikasi rekomendasi MUI | Jalan (tidak berubah) |

Data 2026-12-01: 370 BTL (semua `batas_waktu_perbaikan = 2026-12-11`; 361 belum diperbaiki/dilapor), 114 Proses Verifikasi, 11.833 MS. Belum ada jadwal tutup, master BUKA. Fungsi `api` produksi v145.

## 2. Keputusan (disetujui)

| # | Pertanyaan | Keputusan |
|---|---|---|
| K1 | Jam tutup | **4 Des 2026 pukul 23.59 WIB** (dipasang user lewat "Jadwal & Pesan Penutupan" setelah fitur LIVE) |
| K2 | Kolom yang boleh diubah saat perbaikan BTL setelah tutup | **Semua kolom yang biasa boleh diedit petugas** (aturan kunci yang ada tetap berlaku) |
| K3 | Akun yang ditutup KHUSUS oleh Admin Utama | **Tetap terkunci total**, tanpa pengecualian BTL |
| K4 | Alamat tugas GMM bertempat tugas RUMAH pada data BTL | **Ikut bisa diperbaiki** sampai batas |
| K5 | Verifikasi 114 data Proses Verifikasi | **Target selesai 7 Des** (tugas Admin/tim, bukan kode) |
| K6 | Uji produksi dengan jadwal tutup singkat | **Tidak**; cukup uji lokal lengkap + pantau log 4–5 Des |

## 3. Aturan inti (satu sumber kebenaran)

Fungsi murni baru di `supabase/functions/api/_shared/periode.ts`:

```ts
/** BTL yang masih dalam masa perbaikan boleh diedit/diunggah walau periode ditutup (kecuali penutupan KHUSUS akun). */
export function bolehPerbaikiSetelahTutup(p: {
  statusVerifikasi: unknown;
  batasWaktu: Date | string | null;
  hariIniWIB: string;          // "YYYY-MM-DD"
  sumber: SumberAkses;         // "MASTER" | "TIMER" | "KHUSUS"
}): boolean
```

Benar hanya bila SEMUA:
1. `status_verifikasi` tersimpan = `"Berkas Tidak Lengkap"` (dari DB, bukan dari browser);
2. `batas_waktu_perbaikan` terisi dan `>= hariIniWIB` (tanggal dari `(now() at time zone 'Asia/Jakarta')::date`, sama dengan cron penolakan otomatis);
3. `sumber !== "KHUSUS"` (K3).

Memakai batas **per baris**, jadi kalau Admin Utama mengundur batas (konstanta + update kolom, prosedur di `_shared/config.ts`), pengecualian ikut mundur tanpa ubah kode. Pengecualian hilang sendiri setelah batas lewat; tidak perlu dimatikan manual.

Salinan klien (`public/js/app-pesan-periode.js`) mengikuti aturan yang sama hanya untuk tampilan; server penentu akhir. Uji kabel memastikan keduanya sejalan.

## 4. Perubahan server (fungsi `api`) — tanpa migrasi database

### S1. `domains/setelan.ts` — `periksaIzinInput`
- Tambah parameter opsional ke-4 `baris?: { status_verifikasi: unknown; batas_waktu_perbaikan: unknown }`.
- Kueri `BarisKonteksPenutupan` yang sudah ada ditambah satu kolom `(now() at time zone 'Asia/Jakarta')::date::text as hari_ini` (tanpa kueri baru). Untuk `sumber = "KHUSUS"` kueri itu tidak dijalankan -> pengecualian memang tidak berlaku (K3).
- Setelah keputusan "ditutup" dan tidak dalam masa tenggang: bila `konteks` ∈ {`"edit"`, `"unggah"`} dan `baris` ada dan `bolehPerbaikiSetelahTutup(...)` benar -> `{ izin: true, tenggang: false, terbatas: true, perbaikanBtl: true }`.
- `konteks = "simpan"` (data baru) tidak pernah memakai pengecualian.
- Tipe `KeputusanInput` ditambah `perbaikanBtl?: boolean`.

### S2. `domains/penerima.ts` — `editDataPenerimaInti` (~baris 1062)
- `periksaIzinInput(sesi, "edit", listLayananKemenag, rowLama)`; `rowLama` sudah dimuat (tanpa kueri baru).
- Semua pemeriksaan lain tetap: RBAC `lolosAksesBarisLihatData`, MUI hanya data sendiri, NIK arsip/Capil, alamat tugas, tempat tugas terkunci, rumah ibadah (K2).
- `tanggal_berkas_diubah` (baris ~1308) sudah otomatis untuk BTL saat ganti berkas/koordinat/alamat -> data terlindung dari TMS 12 Des seperti biasa.
- Riwayat edit TIDAK diberi penanda/kolom baru (hindari perubahan skema); Admin Utama cukup melihat waktu riwayat > 4 Des.
- Komentar baris ~1081 (alamat GMM RUMAH "berakhir sendiri saat periode ditutup") diperbarui: kini juga terbuka untuk perbaikan BTL sampai batas (K4). Komentar di `_shared/alamatTugas.ts:78` ikut diperbarui. Tak ada perubahan logika alamat.

### S3. `domains/setelan.ts` — `mulaiUnggahBerkas(token, idPenerima?)`
- Argumen kedua opsional `idPenerima` (nomor baris asli).
- Alur: `periksaIzinInput(sesi, "unggah")` seperti sekarang. Bila ditolak, ditutup bukan KHUSUS, dan `idPenerima` valid -> muat baris (`select ... from penerima where id = $1 and tahun = TAHUN_AKTIF`, PK), jalankan RBAC yang SAMA dengan edit (`resolveInstansiPengguna` + `lolosAksesBarisLihatData`, MUI hanya `dibuat_oleh_akun_id` sendiri + layanan boleh MUI), lalu ulangi `periksaIzinInput(sesi, "unggah", undefined, baris)`.
  - Agar tidak menduplikasi RBAC: pindahkan pemeriksaan akses edit di penerima.ts (baris ~1033–1060, termasuk cek MUI ~1053) ke fungsi ekspor `bolehUbahBaris(sesi, row)` di **`_shared/akses.ts`** (tempat `resolveInstansiPengguna`, `lolosAksesBarisLihatData`, `kelurahanTerkunciDari`, `subFilterGsmDari`, `layananBolehDiinputMui` sudah berada), dipakai oleh edit dan mulaiUnggahBerkas. Perilaku edit identik (pesan penolakan kata per kata sama), dijaga uji lama.
  - **JANGAN** menaruhnya di `domains/penerima.ts`: penerima.ts sudah mengimpor `periksaIzinInput` dari setelan.ts, jadi setelan.ts yang mengimpor balik dari penerima.ts membuat impor melingkar (temuan tinjauan).
- Penanda `upload_berkas_dimulai` TIDAK diperbarui untuk jalur perbaikan BTL (tidak perlu masa tenggang).
- `index.ts`: aksi `mulaiUnggahBerkas` meneruskan argumen kedua. `api-bridge.js` tidak perlu diubah bila meneruskan argumen apa adanya (cek saat kerja).
- Kompatibilitas: frontend lama + server baru = perilaku lama; frontend baru + server lama = argumen ekstra diabaikan.

### Tidak diubah
`simpanDataPenerima`, `laporkanPerbaikanBerkas`, verifikasi, verifikasi ulang, cron `cekBatasWaktuVerifikasi`, timer/jadwal periode, pesan admin, tabel apa pun.

## 5. Perubahan frontend

Aturan repo: `index.html` (3.561) dan `app-transaksi.js` (3.714) sudah melewati 3.500 baris, pemecahan ditunda -> **jumlah baris keduanya tidak boleh bertambah**. Logika baru di `public/js/app-pesan-periode.js` (631 baris).

### F1. Fungsi klien (app-pesan-periode.js)
- `window.djpmPerbaikanBtlTerbuka(d)` -> true bila `d[32] === "Berkas Tidak Lengkap"`, `d[36]` (batas, format dibaca dua kemungkinan `YYYY-MM-DD`/`DD-MM-YYYY`) `>=` tanggal hari ini WIB menurut `sekarangServer()`, dan penutupan bukan KHUSUS (dari status periode terakhir yang sudah dibaca modul).
- `window.djpmKotakInfoTutup(d)` -> HTML kotak info (lihat F3).

### F2. Tombol Edit di Detail (app-transaksi.js ~3285)
`!inputDitutupGlobal` diganti `(!inputDitutupGlobal || (window.djpmPerbaikanBtlTerbuka && window.djpmPerbaikanBtlTerbuka(dataAktif)))` pada baris yang sama.

### F3. Kotak info di Detail (app-transaksi.js ~2751–2758)
Blok kuning 8 baris diganti pemanggilan `djpmKotakInfoTutup(d)` (baris berkurang). Isi:
- data BTL masih terbuka: kotak biru "**Periode input sudah ditutup, tetapi data Berkas Tidak Lengkap ini masih bisa diperbaiki sampai Jum'at, 11 Desember 2026 pukul 23.59 WIB.** Setelah memperbaiki, tekan *Lapor Sudah Diperbaiki*." (tanggal dari `d[36]`);
- selain itu: teks kuning lama, **kata per kata sama** (aturan pertahankan UI/UX).
- Cadangan bila app-pesan-periode.js belum termuat: teks lama.

### F4. Unggah berkas saat edit (app-transaksi.js ~3248 + app-pesan-periode.js `mulaiUnggah`)
Objek konteks `{ kecamatan, layanan, nama, nik, folderId }` ditambah `idPenerima: nomorBarisAktif` (baris yang sama). `unggahBerkasDenganIzin` meneruskan `konteks.idPenerima` ke `mulaiUnggahBerkas`. Input data baru tidak mengirim id.

### F5. Jendela & banner "periode ditutup"
Lewat JS (bukan index.html), saat masih ada masa perbaikan berjalan (hari ini WIB <= 2026-12-11; batas dibaca dari status periode/konstanta `BATAS_PERBAIKAN_SERAGAM` klien):
- butir baru ✓ "Memperbaiki data **Berkas Tidak Lengkap** sampai 11 Desember 2026 pukul 23.59 WIB";
- butir ✗ "Mengedit data yang sudah ada" ditampilkan sebagai "Mengedit data lain".
- Banner permanen `#banner-tutup` ("Anda hanya bisa melihat data. Untuk perubahan data, hubungi Admin Utama…") ditambah satu kalimat lewat JS (pola yang sama dengan `banner-tutup-pesan` yang sudah ada): "Data Berkas Tidak Lengkap masih dapat diperbaiki sampai 11 Desember 2026 pukul 23.59 WIB." Teks lama tidak diubah.
- Tidak tampil untuk akun tutup KHUSUS. Hilang sendiri setelah 11 Des.

### F6. Jalan menuju data BTL
Tab Input tersembunyi saat tutup, tetapi daftar data (Rekap) dan saringan status tetap dapat dipakai -> diverifikasi di uji layar; tidak ada perubahan kecuali uji menemukan masalah.

### F7. Versi skrip
Naikkan `?v=` semua skrip inti bersamaan (uji sinkron versi) + perbarui tes yang mengunci versi (`penanda-koordinat-murni`, `pengingat-koordinat-gmm`). VERSI di app-pesan-periode.js ikut.

## 6. Pengujian (semua lokal; K6)

1. **Murni** `scripts/uji/perbaikan-btl-tutup.test.mjs`: `bolehPerbaikiSetelahTutup` — BTL batas hari ini (boleh), batas besok (boleh), batas kemarin (tolak), MS/PV/TMS (tolak), batas null (tolak), KHUSUS (tolak), format tanggal Date/string. Fungsi klien `djpmPerbaikanBtlTerbuka` diuji dengan tabel kasus yang sama (cegah selisih server–klien), termasuk pergantian hari 23.59 -> 00.00 WIB.
2. **Server PGlite** `scripts/uji/server-perbaikan-btl-tutup-pg.test.mjs` (pola `server-*-pg.test.mjs`), periode ditutup lewat MASTER dan lewat TIMER:
   - simpan data baru: ditolak (pesan lama);
   - edit MS / PV milik sendiri: ditolak (pesan lama);
   - edit BTL milik sendiri: diterima, `tanggal_berkas_diubah` terisi bila berkas diganti;
   - edit BTL kecamatan lain: ditolak "tidak berhak";
   - MUI: BTL Ustadz milik sendiri diterima; milik kecamatan ditolak;
   - GMM RUMAH BTL: alamat boleh diubah (K4);
   - `mulaiUnggahBerkas` tanpa id: ditolak; id BTL sendiri: diterima; id BTL orang lain / id MS: ditolak;
   - akun tutup KHUSUS: semua ditolak (K3);
   - jam DB dipalsukan ke 12 Des: edit BTL ditolak;
   - periode BUKA: perilaku identik dengan sekarang.
   - Uji mutasi: hapus tiap syarat (status, batas, KHUSUS, konteks simpan, RBAC unggah) -> minimal satu uji gagal.
3. **Layar** `scripts/uji/layar/perbaikan-btl-tutup.mjs` (Chrome headless, vite :3123, server dipalsukan seperti uji layar lain): akun kecamatan, periode tutup -> Detail BTL tampil tombol Edit + kotak biru; Detail MS tanpa Edit + teks kuning lama; unggah saat edit mengirim id; jendela penutupan memuat butir baru; lebar HP 390px; tanpa galat JS.
4. Regresi: seluruh `node --test scripts/uji/*.test.mjs` (826+) lulus, `npm run check-css`, build, `deno check` tanpa galat baru, jumlah baris index.html & app-transaksi.js tidak bertambah.

## 7. Langkah kerja & urutan tayang

| Langkah | Isi | Pembatalan |
|---|---|---|
| T1 | S1–S3 + uji server (lokal) | - |
| T2 | F1–F7 + uji layar (lokal) | - |
| T3 | Tinjauan ulang menyeluruh + laporan ke user | - |
| **— tunggu "tayangkan" —** | | |
| T4 | Deploy fungsi `api` (master masih BUKA -> perilaku sama untuk semua) ; cek log 5 mnt | Deploy ulang dari commit sebelumnya (setara v145) |
| T5 | Commit + push frontend ke `main` (Cloudflare) ; cek berkas `?v=` baru tersaji | `git revert` + push |
| T6 | User memasang jadwal TUTUP 4 Des 23.59 WIB + pesan admin (draf teks disiapkan, lihat §9) | Batalkan jadwal |
| T7 | Pantau log 4–5 Des (penolakan simpan, edit BTL berhasil) dan 11–12 Des (TMS otomatis) | - |

## 8. Risiko & catatan

- Data Proses Verifikasi yang dinyatakan BTL mendekati 11 Des punya waktu perbaikan pendek -> target verifikasi selesai 7 Des (K5).
- Unggah ke Drive tetap browser -> GAS langsung; gerbangnya hanya `mulaiUnggahBerkas` (keterbatasan lama, tidak memburuk).
- "Lapor tanpa ganti berkas" tetap mungkin (di luar cakupan).
- Cache status periode di klien (hingga 2 menit) hanya memengaruhi tampilan; server selalu memeriksa ulang.
- Setelah input 2027 selesai: bersihkan pengecualian alamat GMM RUMAH sementara (rencana terpisah).

## 9a. Hasil tinjauan ulang (2026-12-01, dicek terhadap kode)

Terbukti benar:
- Di layar, edit hanya dikunci di 2 titik: tombol Edit (`app-transaksi.js:3285`) dan kotak info (`:2751`). `aktifkanModeEdit`/`simpanEdit` tidak memeriksa penutupan lagi; `#fs-container` yang dikunci `terapkanHakAkses` adalah formulir **input baru**, bukan formulir edit di Detail. Jadi F2+F3 cukup.
- Tombol "Laporkan Sudah Diperbaiki" (`:2589`) tidak bergantung pada penutupan. Benar seperti tabel §1.
- Server: edit hanya digerbang `periksaIzinInput` (`penerima.ts:1062`), unggah hanya lewat `mulaiUnggahBerkas`. Tidak ada gerbang penutupan lain di jalur ini. Uji server bisa memakai `scripts/uji/_harness-pg.mjs` / `_harness-server.mjs` yang sudah ada.
- `statusInputKecKem`/`ambilStatusPeriode` sudah mengirim `sumber` (MASTER/TIMER/KHUSUS) ke layar. Salinan klien bisa mengenali tutup KHUSUS tanpa perubahan server.
- `index.ts` meneruskan semua `args` ke fungsi, jadi `mulaiUnggahBerkas(token, idPenerima)` tidak perlu daftar baru. `nomorBarisAktif` berada dalam cakupan yang sama dengan pemanggilan unggah di `:3248`.
- Format batas di layar: dari server `dd-MM-yyyy` (`bersihkanSelUntukArray`); setelah verifikasi di layar yang sama `YYYY-MM-DD` (`:2789`). F1 wajib membaca keduanya (sudah direncanakan).

Diperbaiki di rencana:
- **Impor melingkar** bila `bolehUbahBaris` ditaruh di penerima.ts -> dipindah ke `_shared/akses.ts` (S3).
- Banner permanen ikut diberi kalimat perbaikan BTL (F5).

Ketentuan tambahan:
- "Hari ini WIB" di server diambil dari **jam database** (`now() at time zone 'Asia/Jakarta'`), sama persis dengan cron TMS, bukan jam mesin fungsi.
- Sebelum status periode termuat di layar (beberapa detik setelah login), `sumber` belum diketahui. Tombol Edit pada BTL tetap ditampilkan, dan server yang memutuskan (akun KHUSUS akan ditolak dengan pesan lama).
- Data Detail di layar bisa tersimpan di cache sebentar. Bila status data sudah berubah (mis. baru diverifikasi MS) tetapi tombol Edit masih tampil, server menolak dengan pesan penutupan biasa. Aman, tidak perlu ditangani khusus.
- Simpan yang melewati 11 Des 23.59 (unggah selesai 23.59, simpan 00.00) ditolak dan berkas yang sudah terunggah menjadi yatim di Drive. Tidak ada masa tenggang untuk batas perbaikan, sesuai pengumuman "pukul 23.59".
- Akun tutup KHUSUS tetap melihat pesan admin umum yang menyebut perbaikan BTL. Itu tidak berlaku bagi mereka. Dicek 2026-12-01: **0 akun** dengan sakelar khusus (`INPUT_USER_*`), master BUKA. Dicek ulang sebelum T6.
- `deno check`: pembanding adalah galat yang ada di `main` saat mulai kerja, dan tidak boleh bertambah.

## 9. Draf pesan admin untuk penutupan (dipakai di T6, bisa diubah user)

> Periode input data penerima Dana Jasa Pelayanan 2027 berakhir **Jum'at, 4 Desember 2026 pukul 23.59 WIB**. Setelah itu data baru tidak dapat ditambahkan dan data tidak dapat diubah, **kecuali data berstatus Berkas Tidak Lengkap**, yang masih dapat diperbaiki sampai **Jum'at, 11 Desember 2026 pukul 23.59 WIB**. Setelah memperbaiki, tekan **Lapor Sudah Diperbaiki**. Data Berkas Tidak Lengkap yang tidak diperbaiki sampai batas tersebut otomatis menjadi Tidak Memenuhi Syarat.
