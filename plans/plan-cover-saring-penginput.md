# Rencana: saringan "Penginput" di Unduh Cover PDF (khusus Admin Utama)

Versi 1.1 — 2026-12-04. Status: **T0–T4 SELESAI LOKAL (belum commit/deploy).** User menyetujui rekomendasi K1–K4 dan memberi perintah "mulai" (pembatasan 402 sudah berakhir). Menunggu perintah "tayangkan" untuk T5. Lihat §10 (catatan realisasi).

## 1. Tujuan

Admin Utama bisa mengunduh **satu PDF berisi cover semua data yang diinput akun MUI** (saat ini 39 data), tanpa harus mengklik tombol Cover satu per satu. Saringan baru ini bisa digabung dengan saringan Kecamatan / Kelurahan / Layanan yang sudah ada.

Di luar cakupan (sengaja):
- Akun MUI tetap **tidak** punya tombol Data Detail dan tidak bisa mengunduh cover sendiri (usulan terpisah, belum diputuskan).
- Isi halaman cover **tidak berubah**. Penginput tidak dicetak di cover.
- Tabel Data Detail tidak berubah: tidak ada kolom atau lencana penginput (lihat K2).

## 2. Fakta yang sudah diukur (produksi, 2026-12-04, hanya baca)

| Hal | Hasil |
|---|---|
| Baris Data Detail 2027 | 12.436, semua AKTIF |
| Baris yang tertaut ke `penerima` (`data_detail.penerima_id`) | 12.436 (100%), 0 penerima hilang |
| Baris yang punya penginput (`penerima.dibuat_oleh_akun_id`) | 12.436 (100%) |
| Diinput akun ber-role MUI | **39** (29 Ustadz, 10 Ustadzah), 0 di layanan lain |
| Data Detail 2026 | 12.031 baris, **0 punya penginput** (data impor, tanpa pelacak) |
| Waktu kueri Data Detail sekarang | ±80 ms |
| Waktu kueri + join penginput (hangat) | ±42 ms (rencana hash join, tanpa indeks baru) |

Kesimpulan: data sudah lengkap, jadi **tidak perlu migrasi**. Penginput dibaca lewat `data_detail.penerima_id -> penerima.dibuat_oleh_akun_id -> akun.role`. Ini sumber yang sama dengan penanda "Input MUI" di Lihat Data (`joinPenginput()` + `kategoriPenginput()` di `penerima.ts` / `_shared/akses.ts`), jadi angkanya pasti sama.

## 3. Rancangan

### 3.1 Server: `supabase/functions/api/domains/dataDetail.ts` -> `ambilDataDetail`

- **Hanya bila** `instansiPengguna === "SUPERADMIN"` (Admin Utama), kueri memakai `left join penerima` + `left join akun`, lalu tiap baris diberi satu field baru:
  `penginput: kategoriPenginput(role, listLayananKemenag)` -> `"UTAMA" | "KECAMATAN" | "KEMENAG" | "MUI" | ""`.
- **Peran lain** (Kecamatan, Kemenag, Verifikator, MUI): kueri **tetap persis seperti sekarang** dan field `penginput` **tidak dikirim sama sekali**. Ini menjaga kebijakan yang sudah ada: keterangan penginput hanya untuk Admin Utama (dan MUI di Lihat Data).
- Dua kueri terpisah (bukan potongan SQL bersyarat), supaya jalur peran lain tidak berubah sedikit pun. Komentar lama di fungsi ini melarang mendorong filter akses ke WHERE; rencana ini **tidak** melakukannya, karena filter akses tetap di kode (`lolosAksesBarisLihatData`).
- Hanya nama kategori yang dikirim, **bukan** nama akun atau username penginput (tak dibutuhkan untuk cover).
- Tidak ada aksi baru, jadi gerbang daftar-putih VERIFIKATOR (`gerbangAksi.ts`) tidak berubah.

### 3.2 Layar: `public/js/app-cover-berkas.js` (dialog Unduh Cover PDF)

- Dropdown baru **"Penginput"** di bawah Layanan, **hanya muncul bila** role = UTAMA **dan** ada baris yang membawa field `penginput` tidak kosong.
  - Isinya: `Semua penginput` (bawaan) + kategori yang **ada pada data**, berlabel ramah: `Input MUI`, `Input Kecamatan`, `Input Kemenag`, `Input Admin Utama` (lihat K1).
- `saringCover(daftar, kec, kel, lay, peng)` mendapat parameter ke-5. Nilai kosong = semua. Nilai tak dikenal = daftar **kosong** (sama dengan aturan kelurahan yang sudah ada: salah nilai tidak boleh mengunduh seluruh data).
- Nama berkas: bila penginput dipilih, ditambah penanda, mis. `Cover-Berkas_SEMUA-KECAMATAN_SEMUA-KELURAHAN_SEMUA-LAYANAN_INPUT-MUI_2026-12-04.pdf` (K4). Bila tidak dipilih, nama berkas **sama persis** dengan sekarang.
- Dropdown ikut dikunci saat pengunduhan berjalan (sama dengan tiga dropdown lain).
- Kasus khusus:
  - **Cache lama** (respons ≤3 menit sebelum tayang, tanpa field): dropdown tidak muncul. Dialog tetap bekerja seperti sekarang, tanpa galat. Setelah Data Detail dimuat ulang, dropdown muncul.
  - **Tahun 2026**: tidak ada penginput, jadi dropdown tidak muncul.
  - Kombinasi yang menghasilkan 0 data: pesan "Tidak ada penerima untuk pilihan ini." dan tombol Unduh nonaktif (perilaku yang sudah ada).
- `app-transaksi.js` (±3.500 baris, dibekukan) **tidak disentuh**. Di `index.html` hanya satu baris yang berubah: `?v=` pada `app-pesan-periode.js` (sekarang `20271202`). Pemuat itu meneruskan nilai yang sama ke skrip cover (`VERSI`, baris 24-25), jadi menaikkannya memaksa peramban mengambil `app-cover-berkas.js` yang baru.
- Kelas Tailwind: pakai kelas yang sudah dipakai dropdown lain, jadi CSS tidak perlu dibangun ulang. Tetap jalankan `npm run check-css` sebelum commit.

## 4. Pertanyaan untuk user (K1–K4), dengan rekomendasi

- **K1. Isi dropdown:** (a) **semua kategori yang ada: Input MUI / Kecamatan / Kemenag / Admin Utama** *(rekomendasi: biayanya sama, data sama, dan berguna bila nanti butuh cover input Kemenag)*; atau (b) hanya "Semua" dan "Input MUI".
- **K2. Tabel Data Detail** ikut diberi saringan atau lencana penginput? *Rekomendasi: tidak, cukup di dialog cover (tabel ada di `app-transaksi.js` yang dibekukan).*
- **K3. Akun VERIFIKATOR** ikut mendapat saringan ini? *Rekomendasi: tidak, khusus Admin Utama sesuai permintaan.*
- **K4. Penanda di nama berkas** (`_INPUT-MUI_`)? *Rekomendasi: ya, supaya berkas tidak tertukar dengan unduhan semua data.*

## 5. Tahapan

| Tahap | Isi | Menyentuh produksi? |
|---|---|---|
| T0 | Pastikan folder kerja sama dengan `origin/main` (`git fetch` + log). Folder ini dipakai bersama sesi lain dan ada perubahan tak ter-commit milik pihak lain (`20261114210000_...sql`, beberapa `plans/`): jangan disentuh, jangan ikut di-commit. | Tidak |
| T1 | Server: kueri bercabang + field `penginput` khusus SUPERADMIN. | Tidak (lokal) |
| T2 | Layar: dropdown, `saringCover` 5 parameter, nama berkas, kunci saat unduh, naikkan `?v=` pemuat di `index.html`. | Tidak (lokal) |
| T3 | Uji (lihat §6). | Tidak |
| T4 | Tinjauan menyeluruh atas diff (tanpa perubahan di luar cakupan). | Tidak |
| T5 | Tayang atas perintah user: (1) deploy fungsi `api` dari salinan bersih (`git archive` + `--workdir`, agar perubahan sesi lain tidak ikut), (2) commit + push layar. Urutan server dulu: layar baru tetap aman bila server lama (dropdown tak muncul). | **Ya** |
| T6 | Uji produksi oleh user: login Admin Utama -> Data Detail -> Unduh Cover PDF -> Penginput = Input MUI -> harus **39** penerima, 1 PDF. Saya cek log fungsi `api` (galat/5xx) 1 hari. | Baca saja |

Prasyarat T5: layanan Supabase sudah pulih dari pembatasan 402 (pemanggilan fungsi diblokir selama pembatasan).

## 6. Uji

Server (Node test, pola `scripts/uji/server-*.test.mjs` dengan sql tiruan / PGlite):
1. UTAMA: setiap baris punya `penginput`; baris input akun MUI -> `"MUI"`; akun Kemenag -> `"KEMENAG"`.
2. KECAMATAN, KEMENAG, VERIFIKATOR, MUI: **tidak ada** field `penginput` di baris mana pun (`!("penginput" in row)`), dan jumlah/isi baris **identik** dengan sebelum perubahan.
3. Penginput tak dikenal / akun terhapus -> `""` (tidak salah ditandai MUI).

Layar (`npm run uji:cover`, ditambah):
4. `saringCover` dengan peng=`MUI` hanya mengembalikan baris MUI; kosong = semua; nilai asing = `[]`.
5. Gabungan kecamatan + kelurahan + layanan + penginput.
6. Nama berkas: tanpa penginput identik dengan sekarang; dengan penginput memuat `INPUT-MUI`.
7. Dropdown tidak muncul untuk: role selain UTAMA, data tanpa field (cache lama), data 2026.
8. Uji perusakan (mutasi): hapus pengecekan peran, ubah "nilai asing = kosong" menjadi "semua", dsb. Uji harus gagal.
9. Regresi: semua uji cover & pencarian Data Detail lama tetap hijau (`uji:cover`, `uji:pencarian`, `server-verifikator`).

Layar di Chrome (server tiruan, `scripts/uji/layar/cover-dialog-kelurahan.mjs` diperluas): dropdown tampil, angka info berubah, unduh menghasilkan 1 PDF berjumlah halaman benar.

Produksi (T6): cocokkan 39 dengan hitungan SQL hari itu (angka bisa berubah bila ada verifikasi baru).

## 7. Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| Keterangan penginput bocor ke peran lain | Field hanya ditambahkan di cabang SUPERADMIN; uji 2 memeriksa ketiadaan field untuk 4 peran lain. |
| Kueri Admin Utama lebih berat | Terukur ±42 ms hangat untuk 12.436 baris; hanya Admin Utama yang memakai jalur ini. |
| Peramban memakai skrip cover lama | `?v=` pemuat di `index.html` dinaikkan; skrip lama tetap berfungsi (hanya tanpa dropdown). |
| Salah nilai menyebabkan unduh seluruh data | Nilai asing -> 0 data (uji 4 + mutasi). |
| Perubahan sesi lain ikut tayang | Deploy dari salinan bersih; commit hanya berkas rencana ini. |

## 8. Pembatalan (rollback)

- Layar: `git revert <commit>` + push. Dropdown hilang, cover kembali seperti sekarang.
- Server: deploy ulang versi fungsi `api` sebelumnya (catat nomor versi sebelum T5). Field tambahan diabaikan layar lama, jadi urutan pembatalan bebas.
- Tidak ada migrasi dan tidak ada data yang diubah.

## 9. Berkas yang akan diubah

- `supabase/functions/api/domains/dataDetail.ts`
- `public/js/app-cover-berkas.js`
- `index.html` (hanya `?v=` pada baris pemuat `app-pesan-periode.js`)
- `scripts/uji/cover-kelurahan.test.mjs` (+ uji server baru `scripts/uji/server-data-detail-penginput.test.mjs`), `package.json` (skrip uji)
- `plans/plan-cover-saring-penginput.md` (berkas ini, catatan realisasi ditambahkan setelah tayang)

## 10. Catatan realisasi (2026-12-04)

Keputusan user: K1–K4 mengikuti rekomendasi (semua kategori yang ada; tabel tidak diubah; khusus Admin Utama; penanda `_INPUT-MUI_` di nama berkas).

**Yang dikerjakan (lokal):**
- `supabase/functions/api/domains/dataDetail.ts`: kueri bercabang; hanya `SUPERADMIN` memakai join `penerima` + `akun` dan menerima field `penginput` (kategori). Peran lain memakai kueri lama tanpa perubahan.
- `public/js/app-cover-berkas.js`: `KATEGORI_PENGINPUT`, `daftarPenginput`, `saringCover(..., peng)`, `namaDasarBerkas(..., peng)`, dropdown "Penginput" (hanya UTAMA + data berpenginput), dikunci saat mengunduh.
- `index.html`: ke-9 skrip bersama dinaikkan `?v=20271202` -> `?v=20271203`. Alasan: proyek mewajibkan 5 skrip inti berversi SAMA (`tugas-ulang-murni`, `tab-tugas-murni`), jadi tidak bisa hanya `app-pesan-periode.js`. Dua uji yang mengunci angka versi ikut diperbarui (`penanda-koordinat-murni`, `pengingat-koordinat-gmm`).
- Uji baru: `scripts/uji/server-data-detail-penginput.test.mjs` (`npm run uji:data-detail-penginput`, 7 uji); 7 uji tambahan di `scripts/uji/cover-kelurahan.test.mjs` (total 21); fase "PENGINPUT" di `scripts/uji/layar/cover-dialog-kelurahan.mjs` (Chrome sungguhan, 12 pemeriksaan) + kondisi tunggu harness diperkuat (`?.`).

**Hasil uji:**
- Server 7/7, cover 21/21. Seluruh `scripts/uji/*.test.mjs`: 774 lulus, 88 dilewati, 1 gagal = `server-agregat-pg` ("PGlite is not a constructor": pustaka PGlite tidak terpasang di mesin ini, tidak terkait perubahan; uji ini butuh `PGLITE_DIR`).
- Uji perusakan: 9 dari 9 perusakan kode terdeteksi (penginput bocor ke semua peran, bocor ke MUI, kategori salah, join tanpa tahun, filter dihapus, penanda nama dihapus, daftar pilihan = semua, tanpa trim, nilai asing = semua). Catatan: penjaga "nilai asing -> kosong" di `saringCover` bersifat pertahanan ganda (filter baris sendiri sudah mengosongkan nilai asing), jadi perusakan penjaga saja tidak terdeteksi; perusakan penjaga + filter terdeteksi.
- Chrome (server tiruan): 37/37 lulus (25 lama + 12 baru), termasuk HP 390x800, 360x560, 640x360 dengan empat dropdown.
- Database produksi (hanya baca): kueri persis seperti di kode valid; hasil per kategori 2027: Kecamatan 7.035, Kemenag 5.362, MUI 39, Admin Utama 0 (total 12.436). Dropdown akan menampilkan 3 pilihan (Admin Utama tidak ada datanya).
- `npm run check-css` OK (tidak ada kelas Tailwind baru). `check-lines`: `index.html` (3.562) dan `app-transaksi.js` (3.715) memang sudah melebihi 3.500 sebelumnya (ditunda); tidak ada baris ditambahkan ke dua berkas itu.

**Sisa:** T5 (tayang) dan T6 (uji produksi oleh user: harus muncul 39 untuk "Input MUI"). Catat nomor versi fungsi `api` yang sedang tayang SEBELUM deploy (untuk rollback). Folder kerja dipakai bersama sesi lain: commit hanya berkas milik rencana ini (daftar di bawah), jangan ikut `20261114210000_pindah_helnova_ke_tim_iii.sql` dan `plans/` lain.

Berkas milik rencana ini: `supabase/functions/api/domains/dataDetail.ts`, `public/js/app-cover-berkas.js`, `index.html`, `package.json`, `scripts/uji/cover-kelurahan.test.mjs`, `scripts/uji/server-data-detail-penginput.test.mjs`, `scripts/uji/penanda-koordinat-murni.test.mjs`, `scripts/uji/pengingat-koordinat-gmm.test.mjs`, `scripts/uji/layar/cover-dialog-kelurahan.mjs`, `plans/plan-cover-saring-penginput.md`.

## 11. Status tayang (2026-12-04)

- **Fungsi `api`: v147 -> v148** dideploy 22:47 WIB dari salinan bersih (`git archive HEAD` + satu berkas `dataDetail.ts`; selisih terhadap HEAD hanya 3 bagian milik rencana ini, diperiksa dengan `diff`). Perintah: `npx supabase functions deploy api --project-ref wwqxbscumaakvziwzwjx --no-verify-jwt --use-api --workdir <salinan>`.
- Setelah deploy: isolate baru boot normal (54 ms), permintaan berikutnya 200, tidak ada galat di log fungsi. Uji asap tanpa login tidak dapat menjangkau kode yang diubah (gerbang memeriksa sesi ke database), jadi jalur Admin Utama diverifikasi oleh T6 (klik user).
- **Rollback fungsi:** deploy ulang HEAD sebelumnya (commit f608f73 = isi v147) dengan perintah yang sama dari salinan `git archive f608f73`. Field `penginput` yang tersisa di respons diabaikan layar lama, jadi urutan rollback bebas.
- Frontend: commit + push ke `main`; Workers Builds menayangkan otomatis (`?v=20271203`).
