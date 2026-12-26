
import { loginPengguna, logoutPengguna, pulihkanSesi } from "./domains/auth.ts";
// Cek status penerima untuk warga: hanya lewat jalur _secret (Worker /api/cek-status), BUKAN aksi publik di gerbang.
import { cekStatusPublik } from "./domains/cekStatusPublik.ts";
import { AKSI_HANYA_JALUR_SECRET, aksiPublikTanpaGerbang, ditolakTanpaSecret } from "./_shared/gerbangAksi.ts";
import { ambilSesi } from "./_shared/sesi.ts";
import { ditolakUntukVerifikator, PESAN_VERIFIKATOR_DITOLAK } from "./_shared/gerbangPeran.ts";
import {
  ambilDaftarRumahIbadahAdmin,
  cariRumahIbadahPengurus,
  getDataRumahIbadah,
  getKelurahanByKecamatan,
  getKemenagData,
  getMasterLayanan,
  getSheetName,
  getVersiAplikasi,
  hapusRumahIbadah,
  hitungPemakaianRumahIbadah,
  tambahRumahIbadah,
  ubahRumahIbadah,
} from "./domains/master.ts";
import {
  cekKuotaRealtime,
  cekKuotaTersedia,
  cekNikRealtime,
  cekRekeningRealtime,
  cekTempatTugasGandaRealtime,
  validasiDataBaru,
} from "./domains/validasi.ts";
import {
  ambilBarisLihatDataByIds,
  ambilDataLihatDataHakAkses,
  ambilDetailPenerimaPerBaris,
  simpanDataKeSheet,
  editDataPenerima,
  simpanCatatanRekomendasiMui,
  simpanResponAdminMui,
} from "./domains/penerima.ts";
import { eksporDataKeSpreadsheet } from "./domains/ekspor.ts";
import { ambilDataDetail } from "./domains/dataDetail.ts";
import {
  konfirmasiUploadBerkas,
  mintaUrlUploadBerkas,
} from "./domains/upload.ts";
import {
  ambilDaftarBatchPembayaran,
  ambilDataExcelBatch,
  ambilDetailBatchPembayaran,
  ambilPejabatTtd,
  ambilReferensiSkWalikota,
  hapusBatchPembayaran,
  ambilSkLayanan,
  buatBatchPembayaran,
  simpanPejabatTtd,
  simpanReferensiSkWalikota,
  simpanSkLayanan,
  unduhExcelBatch,
} from "./domains/pembayaran.ts";
// Data retur bulanan (Tools > Retur): semua khusus Admin Utama, dicek di domains/returBulanan.ts
import { ambilReturBulanan, cadangkanReturBulanan, daftarReturBulanan, hapusReturBulanan, pratinjauReturBulanan, simpanReturBulanan } from "./domains/returBulanan.ts";
// Realisasi DJPM (menu Pembayaran > Realisasi): semua khusus Admin Utama, dicek di domains/realisasi.ts
import {
  ambilRealisasiDjpm,
  daftarRealisasiDjpm,
  daftarRekeningKasRealisasi,
  hapusRealisasiDjpm,
  hapusRekeningKasRealisasi,
  pratinjauRealisasiDjpm,
  rekapRealisasiDjpm,
  simpanRealisasiDjpm,
  simpanRekeningKasRealisasi,
} from "./domains/realisasi.ts";
// Realisasi BPJS TK (sub-tab BPJS di menu Pembayaran > Realisasi): semua khusus Admin Utama, dicek di domains/realisasiBpjs.ts
import { rekapTahunan } from "./domains/rekapPembayaran.ts";
import { ambilRealisasiBpjs, daftarRealisasiBpjs, hapusRealisasiBpjs, pratinjauRealisasiBpjs, rekapRealisasiBpjs, simpanRealisasiBpjs } from "./domains/realisasiBpjs.ts";
// Lapor Retur (Retur & Kematian): Admin Utama, Kecamatan, Kemenag (MUI dan Verifikator ditolak di domains/laporRetur.ts + gerbang)
import { batalkanLaporRetur, daftarLaporReturSaya, daftarReturWilayahSaya, getKonteksLaporRetur, perbaruiLaporRetur, periksaNikLaporRetur, simpanLaporRetur } from "./domains/laporRetur.ts";
// Proses Retur (plans/plan-proses-retur.md): KHUSUS Admin Utama, dicek di domains/prosesRetur.ts (Verifikator juga ditolak gerbang daftar-putih)
import {
  ambilPerbaikanRetur, batalkanProsesLaporRetur, daftarProsesRetur, hapusPerbaikanRetur, kunciPerbaikanRetur, pratinjauProsesRetur,
  prosesLaporRetur, rekapProsesRetur, ringkasanProsesRetur, tandaiDibayarLaporRetur, tandaiKendalaLaporRetur,
} from "./domains/prosesRetur.ts";
// Lapor Kematian & Tidak Aktif (plans/plan-lapor-kematian.md). Menggantikan aksi lama status* (domains/statusPenerima.ts, dihapus: celah T-2).
import { aktifkanKembaliPenerima, daftarLaporKematian, getKonteksLaporKematian, periksaNikLaporKematian, simpanLaporKematian } from "./domains/laporKematian.ts";
import { ambilDataTahunHakAkses, ambilRiwayatEdit, ambilTahunTersedia } from "./domains/riwayat.ts";
import { getDashboardProgresVerifikasi } from "./domains/dashboard.ts";
import { getAgregatVerifikasi, unduhRekapLemburVerifikasi } from "./domains/agregatVerifikasi.ts";
import {
  batalkanBatchUlang,
  batalkanKoreksiUlang,
  bukaTugasUlang,
  buatBatchUlang,
  catatBerkasDibuka,
  cekPembagianBatchUlang,
  daftarBatchUlang,
  getDaftarKoreksiUlang,
  getRingkasanSasaranUlang,
  getTugasUlangSaya,
  pratinjauBatchUlang,
  simpanHasilUlang,
} from "./domains/verifikasiUlang.ts";
import { unduhRekapPembagianUlang } from "./domains/pembagianUlangExcel.ts";
import { getPenandaKoordinat, getTitikKoordinatData, jalankanCekKoordinatOtomatis } from "./domains/cekKoordinat.ts";
import { aturPembagianAwal, bagiSekarangAwal, getStatusPembagianAwal, getTugasAwalSaya, jalankanPembagianAwalOtomatis, pratinjauPembagianAwal } from "./domains/verifikasiAwal.ts";
import { getCapaianInput, getProgresKuota, getSemuaKuota, simpanKuota } from "./domains/kuota.ts";
import {
  getTemplatAlasan,
  hapusTemplatAlasan,
  simpanTemplatAlasan,
  ubahAktifTemplatAlasan,
  urutkanTemplatAlasan,
} from "./domains/templatAlasan.ts";
import {
  cekBatasWaktuVerifikasi,
  getRingkasanVerifikasiSaya,
  getDaftarBerkasTidakLengkapUntukWA,
  laporkanPerbaikanBerkas,
  tandaiSudahDiperbaiki,
  verifikasiSatuData,
} from "./domains/verifikasi.ts";
import {
  ambilDaftarUserDenganStatus,
  ambilStatusDetailSetelan,
  aturJadwalPeriode,
  batalkanJadwalPeriode,
  bulkSakelarPerKecamatan,
  mulaiUnggahBerkas,
  perpanjangJadwalPeriode,
  resetSakelarUserByAdmin,
  setInputKecKem,
  setSakelarUserByAdmin,
  statusInputKecKem,
} from "./domains/setelan.ts";
import {
  ambilStatistikBacaPesan,
  simpanPesanAdmin,
  tandaiPesanDibaca,
  tarikPesanAdmin,
  terbitkanPesanAdmin,
} from "./domains/pesanAdmin.ts";
import {
  ambilDaftarAkun,
  ambilDaftarAkunLengkap,
  tambahUserBaru,
  ubahDataUserOlehAdmin,
  hapusUser,
  resetPasswordUser,
  simpanProfilUser,
  ubahAkunSendiri,
  ubahProfilUser,
} from "./domains/akun.ts";
import { sinkronDataSheet2026 } from "./domains/sinkronSheet2026.ts";
import {
  adminDaftarData,
  adminDetailData,
  adminHapusBerkasMassal,
  adminHapusData,
  adminHapusDataMassal,
  adminUbahData,
} from "./domains/kelolaData.ts";

// deno-lint-ignore no-explicit-any
type Handler = (...args: any[]) => unknown | Promise<unknown>;

const ALLOWED: Record<string, Handler> = {
  sinkronDataSheet2026,
  cekStatusPublik,
  loginPengguna,
  logoutPengguna,
  pulihkanSesi,
  getMasterLayanan,
  getKelurahanByKecamatan,
  getDataRumahIbadah,
  ambilDaftarRumahIbadahAdmin,
  cariRumahIbadahPengurus,
  tambahRumahIbadah,
  ubahRumahIbadah,
  hapusRumahIbadah,
  hitungPemakaianRumahIbadah,
  getKemenagData,
  getSheetName,
  getVersiAplikasi,
  cekNikRealtime,
  cekRekeningRealtime,
  cekTempatTugasGandaRealtime,
  cekKuotaRealtime,
  cekKuotaTersedia,
  validasiDataBaru,
  ambilDataLihatDataHakAkses,
  ambilBarisLihatDataByIds,
  ambilDetailPenerimaPerBaris,
  simpanDataKeSheet,
  editDataPenerima,
  simpanCatatanRekomendasiMui,
  simpanResponAdminMui,
  ambilDataDetail,
  mintaUrlUploadBerkas,
  konfirmasiUploadBerkas,
  ambilTahunTersedia,
  ambilDataTahunHakAkses,
  ambilRiwayatEdit,
  getDashboardProgresVerifikasi,
  getSemuaKuota,
  simpanKuota,
  getProgresKuota,
  getCapaianInput,
  // Templat "Alasan Cepat" keterangan verifikasi (khusus UTAMA; dicek di domains/templatAlasan.ts)
  getTemplatAlasan,
  simpanTemplatAlasan,
  ubahAktifTemplatAlasan,
  hapusTemplatAlasan,
  urutkanTemplatAlasan,
  verifikasiSatuData,
  getAgregatVerifikasi,
  unduhRekapLemburVerifikasi,
  // Verifikasi ulang: aksi Admin Utama dan verifikator (peran dicek di domains/verifikasiUlang.ts; verifikator juga lewat daftar-putih)
  pratinjauBatchUlang,
  buatBatchUlang,
  daftarBatchUlang,
  getRingkasanSasaranUlang,       // badge sasaran verifikasi ulang: khusus Admin Utama (sesiUtama di domains/verifikasiUlang.ts)
  unduhRekapPembagianUlang,   // Excel pembagian (memuat NIK utuh): khusus Admin Utama, dicek di domains/pembagianUlangExcel.ts
  batalkanBatchUlang,
  cekPembagianBatchUlang,
  getDaftarKoreksiUlang,
  batalkanKoreksiUlang,
  getTugasUlangSaya,
  getTugasAwalSaya,
  getPenandaKoordinat,            // penanda koordinat GMM: hanya baca, Admin Utama dan Verifikator
  getTitikKoordinatData,          // koordinat satu data GMM untuk tombol "Buka titik": hanya baca, Admin Utama dan Verifikator
  jalankanCekKoordinatOtomatis,   // dipanggil pg_cron lewat _secret; dibatasi 1x/30 dtk
  getStatusPembagianAwal,         // Verifikasi Awal bagi rata: aksi Admin dicek di domains/verifikasiAwal.ts (sesiUtama)
  aturPembagianAwal,
  pratinjauPembagianAwal,
  bagiSekarangAwal,
  jalankanPembagianAwalOtomatis,  // dipanggil pg_cron lewat _secret; juga bisa lewat sesi non-Verifikator, tapi aman: idempotent dan dibatasi 1x/30 detik
  bukaTugasUlang,
  catatBerkasDibuka,
  simpanHasilUlang,
  getRingkasanVerifikasiSaya,
  laporkanPerbaikanBerkas,
  tandaiSudahDiperbaiki,
  getDaftarBerkasTidakLengkapUntukWA,
  cekBatasWaktuVerifikasi,
  statusInputKecKem,
  // Alias TANPA cache di browser (tidak ada di SWR_CONFIG): dipakai hitung mundur & pesan Admin Utama
  // yang butuh jam server segar dan status baca yang akurat.
  ambilStatusPeriode: statusInputKecKem,
  setInputKecKem,
  ambilStatusDetailSetelan,
  aturJadwalPeriode,
  batalkanJadwalPeriode,
  perpanjangJadwalPeriode,
  mulaiUnggahBerkas,
  simpanPesanAdmin,
  terbitkanPesanAdmin,
  tarikPesanAdmin,
  tandaiPesanDibaca,
  ambilStatistikBacaPesan,
  setSakelarUserByAdmin,
  resetSakelarUserByAdmin,
  ambilDaftarUserDenganStatus,
  bulkSakelarPerKecamatan,
  ubahAkunSendiri,
  ambilDaftarAkun,
  ambilDaftarAkunLengkap,
  tambahUserBaru,
  ubahDataUserOlehAdmin,
  hapusUser,
  resetPasswordUser,
  simpanProfilUser,
  ubahProfilUser,
  eksporDataKeSpreadsheet,
  pratinjauReturBulanan,
  simpanReturBulanan,
  daftarReturBulanan,
  cadangkanReturBulanan,
  ambilReturBulanan,
  hapusReturBulanan,
  pratinjauRealisasiDjpm,
  simpanRealisasiDjpm,
  daftarRealisasiDjpm,
  ambilRealisasiDjpm,
  hapusRealisasiDjpm,
  rekapRealisasiDjpm,
  daftarRekeningKasRealisasi,
  simpanRekeningKasRealisasi,
  hapusRekeningKasRealisasi,
  pratinjauRealisasiBpjs,
  simpanRealisasiBpjs,
  daftarRealisasiBpjs,
  ambilRealisasiBpjs,
  hapusRealisasiBpjs,
  rekapRealisasiBpjs,
  rekapTahunan,
  getKonteksLaporRetur,
  daftarReturWilayahSaya,
  periksaNikLaporRetur,
  simpanLaporRetur,
  daftarLaporReturSaya,
  batalkanLaporRetur,
  perbaruiLaporRetur,
  ringkasanProsesRetur,
  daftarProsesRetur,
  pratinjauProsesRetur,
  prosesLaporRetur,
  tandaiKendalaLaporRetur,
  tandaiDibayarLaporRetur,
  batalkanProsesLaporRetur,
  ambilPerbaikanRetur,
  kunciPerbaikanRetur,
  hapusPerbaikanRetur,
  rekapProsesRetur,
  getKonteksLaporKematian,
  periksaNikLaporKematian,
  simpanLaporKematian,
  daftarLaporKematian,
  aktifkanKembaliPenerima,
  buatBatchPembayaran,
  ambilDaftarBatchPembayaran,
  ambilDataExcelBatch,
  hapusBatchPembayaran,
  ambilDetailBatchPembayaran,
  ambilPejabatTtd,
  simpanPejabatTtd,
  unduhExcelBatch,
  ambilSkLayanan,
  simpanSkLayanan,
  ambilReferensiSkWalikota,
  simpanReferensiSkWalikota,
  adminDaftarData,
  adminDetailData,
  adminUbahData,
  adminHapusBerkasMassal,
  adminHapusData,
  adminHapusDataMassal,
  ping: () => ({ pong: true, status: "ok", timestamp: new Date().toISOString() }),
};

const CORS_HEADERS: Record<string, string> = {
  "content-type": "application/json",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, PUT, OPTIONS, GET",
  // x-region: klien menyematkan wilayah fungsi (ap-northeast-1 = sama dengan database) -- lihat _WILAYAH_FUNGSI di public/js/api-bridge.js.
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type, x-session-token, content-range, x-region",
  // Peramban menyimpan hasil pemeriksaan CORS (OPTIONS) selama nilai ini; tanpanya (bawaan Chrome 5 dtk) hampir tiap panggilan didahului OPTIONS --
  // terukur 45,5% dari semua pemanggilan fungsi dan satu bolak-balik ekstra per aksi pengguna. 7200 dtk = batas Chrome. AKIBAT: bila daftar
  // header yang diizinkan di atas diubah, peramban yang sudah menyimpannya baru mengikuti setelah paling lama 2 jam.
  "access-control-max-age": "7200",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: CORS_HEADERS,
  });
}

// ---------------------------------------------------------------------------
// ARSITEKTUR AUTH GANDA (2026-09-17):
//
// MODE 1 — _secret (Vercel Proxy / internal cron):
//   Body JSON wajib punya field _secret yang cocok dengan env var GAS_SECRET_TOKEN.
//   _secret TIDAK PERNAH dikirim ke browser — hanya Vercel yang menyuntikkannya.
//
// MODE 2 — X-Session-Token header (browser langsung):
//   Browser mengirim session token via header "x-session-token" (bukan body).
//   Edge Function memvalidasi token ke tabel sesi_login (sudah punya cache in-memory
//   di _shared/sesi.ts). _secret tidak diperlukan — browser tidak pernah tahu nilainya.
//   Keamanan setara: hanya pengguna yang sudah login (punya token sesi valid) yang bisa akses.
//
// Dua mode ini saling eksklusif tapi TIDAK konflik: request yang punya _secret valid
// diproses sebagai mode 1; yang tidak punya _secret tapi punya X-Session-Token valid
// diproses sebagai mode 2. Kalau keduanya tidak ada → Ditolak.
// ---------------------------------------------------------------------------


Deno.serve(async (req: Request) => {
  // Tangani CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return json({
      status: "ok",
      pesan:
        "API Edge Function Supabase untuk Sistem Layanan Data Penerima Dana Jasa Pelayanan Kota Medan 2027. " +
        "Endpoint ini melayani permintaan POST dari proxy Vercel maupun langsung dari browser (via X-Session-Token).",
    });
  }

  let body: { action?: string; args?: unknown[]; _secret?: string } | null = null;
  try {
    body = await req.json();
  } catch (_e) {
    return json({
      error: "Payload JSON tidak valid",
      sukses: false,
      pesan: "Payload JSON tidak valid",
    });
  }

  if (!body || typeof body !== "object") {
    return json({
      error: "Payload JSON harus berupa objek",
      sukses: false,
      pesan: "Payload JSON harus berupa objek",
    });
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  const args = Array.isArray(body.args) ? body.args : [];

  // ── Mode 1: Autentikasi via _secret (Vercel / cron internal) ──────────────
  const expectedSecret = Deno.env.get("GAS_SECRET_TOKEN");
  const syncSecret = Deno.env.get("SYNC_WORKER_SECRET");
  const isValidSecret =
    (Boolean(expectedSecret) && body._secret === expectedSecret) ||
    (Boolean(syncSecret) && body._secret === syncSecret);

  // ── Mode 2: Autentikasi via X-Session-Token header (browser langsung) ─────
  // Header ini dikirim browser ketika memanggil Edge Function langsung (bypass Vercel).
  // _secret tidak ada di payload, tapi token sesi user yang valid cukup untuk autentikasi.
  // Catatan: args[0] untuk fungsi-fungsi yang membutuhkan token (mis. simpanDataKeSheet,
  // cekNikRealtime, dll.) TETAP dikirim sebagai args[0] — tidak perlu ubah kontrak frontend.
  // Header hanya dipakai untuk memverifikasi boleh-tidaknya request ini masuk.
  let isValidSessionHeader = false;
  const sessionTokenFromHeader = req.headers.get("x-session-token");
  if (!isValidSecret && sessionTokenFromHeader) {
    const sesiDariHeader = await ambilSesi(sessionTokenFromHeader);
    isValidSessionHeader = Boolean(sesiDariHeader && sesiDariHeader.role);
  }

  // ── Mode 3: Aksi publik tanpa gerbang (2026-09-18) ─────────────────────────
  // loginPengguna belum punya _secret maupun sesi saat dipanggil (ayam-telur: sesi baru ADA
  // setelah login berhasil) -- selama ini dipaksa lewat proxy Vercel supaya bisa bawa _secret,
  // menambah 1 hop (~100-500ms) yg TIDAK memberi proteksi user-facing nyata: _secret cuma
  // proteksi internal Vercel<->Supabase, bukan rahasia yg mencegah orang mencoba login (siapa
  // saja sudah bisa memanggil loginPengguna via /api/gas hari ini tanpa kredensial khusus).
  // Proteksi asli login ada di APLIKASI: hash password (auth.ts) + rate-limit brute-force per
  // username (bruteforce.ts, 5x gagal/15 menit) -- keduanya tetap jalan penuh lewat jalur ini.
  // Sengaja HANYA loginPengguna yg dibuka di sini (bukan pulihkanSesi/logoutPengguna) supaya
  // permukaan perubahan tetap kecil & mudah diaudit.
  // 2026-11-04: + getMasterLayanan (daftar NAMA layanan saja; dipanggil saat halaman dibuka, SEBELUM login). Sebelumnya lewat proxy Worker yang
  // memotong di 30 dtk -> toast "Gagal mengambil data master". Daftar aksi publik ada di _shared/gerbangAksi.ts (harus sama dengan api-bridge.js).
  const isAksiPublikTanpaGerbang = aksiPublikTanpaGerbang(action);

  if (!isValidSecret && !isValidSessionHeader && !isAksiPublikTanpaGerbang) {
    return json({
      error: "Akses Ditolak: Kredensial API tidak sah",
      sukses: false,
      pesan: "Akses Ditolak",
    });
  }

  // Aksi khusus jalur _secret (cekStatusPublik): token sesi dan jalur publik tidak cukup.
  if (ditolakTanpaSecret(action, isValidSecret)) {
    return json({
      error: "Akses Ditolak: Kredensial API tidak sah",
      sukses: false,
      pesan: "Akses Ditolak",
    });
  }

  const fn = ALLOWED[action];
  if (!fn) {
    const pesan = "Aksi tidak diizinkan: " + action;
    return json({ error: pesan, sukses: false, pesan });
  }

  // Gerbang DAFTAR-PUTIH role VERIFIKATOR (default tolak; plans/plan-tim-verifikator.md): akun Verifikator hanya boleh memanggil
  // aksi di _shared/gerbangPeran.ts. Dicek untuk token header DAN token yang dipakai fungsi (args[0]), supaya tidak bisa dilewati
  // dengan menukar salah satunya. Aksi publik tanpa sesi (login, master layanan) dan aksi khusus jalur _secret (cekStatusPublik: args[0] = NIK,
  // bukan token) dilewati agar tidak menambah kueri.
  if (!aksiPublikTanpaGerbang(action) && !AKSI_HANYA_JALUR_SECRET.has(action)) {
    for (const tk of [sessionTokenFromHeader, typeof args[0] === "string" ? args[0] : null]) {
      if (!tk) continue;
      const sesiGerbang = await ambilSesi(tk);
      if (sesiGerbang && ditolakUntukVerifikator(sesiGerbang.role, action)) {
        return json({ error: PESAN_VERIFIKATOR_DITOLAK, sukses: false, pesan: PESAN_VERIFIKATOR_DITOLAK });
      }
    }
  }

  try {
    const hasil = await fn(...args);
    return json({ result: hasil });
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    return json({ error: pesan, sukses: false, pesan });
  }
});

