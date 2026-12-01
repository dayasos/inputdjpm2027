import { getMasterLayanan } from "../domains/master.ts";
import type { DataSesi } from "./sesi.ts";

// VERIFIKATOR (tim verifikator): baca SEMUA baris seperti SUPERADMIN, tanpa hak tulis (penulisan dijaga gerbang daftar-putih di index.ts
// dan pemeriksaan role di tiap aksi). Rencana: plans/plan-tim-verifikator.md.
export type Instansi = "SUPERADMIN" | "KECAMATAN" | "KEMENAG" | "MUI" | "VERIFIKATOR";
export type SubFilterGsm = "" | "KATOLIK" | "BUKAN_KATOLIK";

// Layanan yang boleh DIINPUT (dan diedit, bila milik sendiri) oleh akun MUI -- keputusan 2026-10-20
// (plans/plan-akun-mui-bisa-input.md). Satu sumber kebenaran untuk simpan, edit, dan lapor perbaikan.
// Bentuk gabungan lama "USTADZ/USTADZAH" sengaja TIDAK termasuk: hanya untuk membaca data lama.
export const LAYANAN_INPUT_MUI = ["USTADZ", "USTADZAH"];

export function layananBolehDiinputMui(layanan: unknown): boolean {
  const lay = String(layanan ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  return LAYANAN_INPUT_MUI.includes(lay);
}

export type KategoriPenginput = "UTAMA" | "KECAMATAN" | "KEMENAG" | "MUI" | "";

/**
 * Kelompok akun yang menginput sebuah data, dari `akun.role` penginputnya. Dipakai untuk penanda
 * "Input MUI" dsb. di Lihat Data (hanya Admin Utama & MUI yang menerimanya). Peran yang tidak dikenali
 * atau data tanpa pelacak -> "" (tidak ditandai).
 */
export function kategoriPenginput(role: unknown, listLayananKemenag: string[]): KategoriPenginput {
  const r = String(role ?? "").trim().toUpperCase();
  if (r === "UTAMA") return "UTAMA";
  if (r === "MUI") return "MUI";
  if (r === "KECAMATAN") return "KECAMATAN";
  if (r && listLayananKemenag.includes(r)) return "KEMENAG";
  return "";
}

// Port dari daftarLayananKemenagUpper_() di Kode.gs.
export async function daftarLayananKemenagUpper(): Promise<string[]> {
  const master = await getMasterLayanan();
  return master.kemenag.map((v) => v.toUpperCase());
}

/**
 * Port dari resolusi instansiPengguna/layananPengguna yang berulang di banyak fungsi Kode.gs
 * (ambilDataLihatDataHakAkses, ambilDetailPenerimaPerBaris, getDashboardProgresVerifikasi, dst).
 *
 * Selalu ikut mengembalikan `listLayananKemenag` (dihitung sekali di sini) — dulu tiap pemanggil
 * memanggil `daftarLayananKemenagUpper()` LAGI secara terpisah setelah ini untuk dapat list yang
 * SAMA (dibutuhkan `lolosAksesBarisLihatData`), jadi query ke `layanan_master` jalan 2x per
 * request di 4+ fungsi (penerima.ts, riwayat.ts, verifikasi.ts) — ditemukan saat code review.
 * Pemanggil sekarang cukup pakai field ini, jangan panggil `daftarLayananKemenagUpper()` lagi.
 */
export async function resolveInstansiPengguna(
  role: string,
): Promise<{ instansiPengguna: Instansi | null; layananPengguna: string; listLayananKemenag: string[] }> {
  const listLayananKemenag = await daftarLayananKemenagUpper();
  if (role === "UTAMA") return { instansiPengguna: "SUPERADMIN", layananPengguna: "", listLayananKemenag };
  if (role === "VERIFIKATOR") return { instansiPengguna: "VERIFIKATOR", layananPengguna: "", listLayananKemenag };
  if (role === "MUI") return { instansiPengguna: "MUI", layananPengguna: "", listLayananKemenag };
  if (role === "KECAMATAN") return { instansiPengguna: "KECAMATAN", layananPengguna: "", listLayananKemenag };
  if (listLayananKemenag.includes(role)) return { instansiPengguna: "KEMENAG", layananPengguna: role, listLayananKemenag };
  return { instansiPengguna: null, layananPengguna: "", listLayananKemenag };
}

/**
 * Nama kelurahan dari user_id "KELURAHAN <nama>[_<penanda kecamatan>]".
 * Sufiks "_<...>" dipakai kalau nama kelurahan kembar di >1 kecamatan (mis. "KELURAHAN SEI MATI_MAIMUN"
 * & "KELURAHAN SEI MATI_LABUHAN") supaya user_id -- yang juga kunci sakelar per-user -- tetap unik.
 * Sufiks itu BUKAN bagian nama kelurahan di data (penerima.kelurahan = "SEI MATI"), jadi dibuang di sini;
 * pembeda kecamatannya sudah ditangani filter kecamatan akun. Nama di tabel wilayah tidak ada yang memuat "_".
 */
export function kelurahanDariUserId(userId: string): string {
  const u = String(userId || "").toUpperCase().trim();
  if (u.indexOf("KELURAHAN ") !== 0) return "";
  return u.slice("KELURAHAN ".length).split("_")[0].trim();
}

/** Port dari pola "kalau USER_ID diawali 'KELURAHAN '" (ambilDataLihatDataHakAkses baris 1298-1301). */
export function kelurahanTerkunciDari(sesi: DataSesi): string {
  return kelurahanDariUserId((sesi.userId || "").toString());
}

/** Port dari sub-filter GSM Katolik/Kristen (ambilDataLihatDataHakAkses baris 1303-1308). */
export function subFilterGsmDari(sesi: DataSesi): SubFilterGsm {
  const userIdSesi = (sesi.userId || "").toString().toUpperCase().trim();
  if (userIdSesi === "BIMAS KATOLIK") return "KATOLIK";
  if (userIdSesi === "BIMAS KRISTEN") return "BUKAN_KATOLIK";
  return "";
}

export const PESAN_TIDAK_BERHAK_EDIT = "Anda tidak berhak mengedit data ini.";
export const PESAN_MUI_HANYA_MILIK_SENDIRI =
  "Akses ditolak: Akun MUI hanya dapat mengubah data Ustadz/Ustadzah yang diinputnya sendiri.";

/** Kolom penerima yang dibutuhkan pemeriksaan hak ubah. */
export interface BarisHakUbah {
  layanan?: unknown;
  kecamatan?: unknown;
  kelurahan?: unknown;
  tempat_tugas?: unknown;
  dibuat_oleh_akun_id?: unknown;
}

/**
 * Hak MENGUBAH satu baris penerima (edit data & unggah berkas perbaikan): RBAC identik dengan baca
 * (lolosAksesBarisLihatData) + akun MUI hanya data Ustadz/Ustadzah yang diinputnya sendiri.
 * Dipakai editDataPenerimaInti (domains/penerima.ts) dan mulaiUnggahBerkas (domains/setelan.ts) supaya
 * aturannya satu. Pesan penolakan sama persis dengan versi sebelum diekstrak.
 * Sakelar periode input TIDAK diperiksa di sini (itu periksaIzinInput).
 */
export async function periksaHakUbahBaris(
  sesi: DataSesi,
  row: BarisHakUbah,
): Promise<{ boleh: true; listLayananKemenag: string[] } | { boleh: false; pesan: string }> {
  const { instansiPengguna, layananPengguna, listLayananKemenag } = await resolveInstansiPengguna(sesi.role);
  if (!instansiPengguna) return { boleh: false, pesan: PESAN_TIDAK_BERHAK_EDIT };

  const lolos = lolosAksesBarisLihatData({
    instansiPengguna,
    layananPengguna,
    namaKecamatanPengguna: sesi.kecamatan || "",
    kelurahanTerkunci: kelurahanTerkunciDari(sesi),
    subFilterGsm: subFilterGsmDari(sesi),
    listLayananKemenag,
    layananSheet: String(row.layanan || "").toUpperCase(),
    kecamatanSheet: String(row.kecamatan || "").toUpperCase(),
    kelurahanSheet: String(row.kelurahan || "").toUpperCase(),
    tempatTugasSheet: String(row.tempat_tugas || "").toUpperCase(),
  });
  if (!lolos) return { boleh: false, pesan: PESAN_TIDAK_BERHAK_EDIT };

  if ((sesi.role || "").toString().trim().toUpperCase() === "MUI") {
    // MUI hanya boleh mengubah data Ustadz/Ustadzah yang DIA input sendiri (akun yang sama, bukan akun MUI lain).
    // Data milik Kecamatan tetap hanya dilihat + diverifikasi rekomendasinya.
    const milikSendiri = !!row.dibuat_oleh_akun_id && String(row.dibuat_oleh_akun_id) === String(sesi.akunId);
    if (!milikSendiri || !layananBolehDiinputMui(row.layanan)) return { boleh: false, pesan: PESAN_MUI_HANYA_MILIK_SENDIRI };
  }
  return { boleh: true, listLayananKemenag };
}

/**
 * Port 1:1 dari cascade otorisasi baris di ambilDataLihatDataHakAkses() (Kode.gs baris 1347-1380):
 * instansi+layanan+kecamatan -> lapis kelurahan-terkunci -> lapis sub-filter GSM. Diekstrak jadi
 * satu fungsi (bukan disalin-tempel tiap kali dipakai) supaya ke depan tidak berisiko satu fungsi
 * baru "lupa" menerapkan salah satu lapis — persis kelas bug yang ditemukan code review pada
 * `ambilDataDetailByNik` di Kode.gs (lihat memori project-bug-akses-data-detail-gsm).
 */
export function lolosAksesBarisLihatData(params: {
  instansiPengguna: Instansi | null;
  layananPengguna: string;
  namaKecamatanPengguna: string;
  kelurahanTerkunci: string;
  subFilterGsm: SubFilterGsm;
  listLayananKemenag: string[];
  layananSheet: string;
  kecamatanSheet: string;
  kelurahanSheet: string;
  tempatTugasSheet: string;
}): boolean {
  const {
    instansiPengguna, layananPengguna, namaKecamatanPengguna, listLayananKemenag,
    layananSheet, kecamatanSheet, kelurahanSheet, tempatTugasSheet,
  } = params;

  let lolos = false;
  if (instansiPengguna === "KECAMATAN") {
    lolos = kecamatanSheet === namaKecamatanPengguna.toUpperCase() && !listLayananKemenag.includes(layananSheet);
  } else if (instansiPengguna === "KEMENAG") {
    if (listLayananKemenag.includes(layananSheet)) {
      if (layananPengguna) {
        if (layananSheet === layananPengguna.toUpperCase()) {
          lolos = namaKecamatanPengguna ? kecamatanSheet === namaKecamatanPengguna.toUpperCase() : true;
        }
      } else {
        lolos = true;
      }
    }
  } else if (instansiPengguna === "SUPERADMIN" || instansiPengguna === "VERIFIKATOR") {
    lolos = true;
  } else if (instansiPengguna === "MUI") {
    const lay = (layananSheet || "").toUpperCase();
    lolos = lay === "USTADZ" || lay === "USTADZAH" || lay === "USTADZ/USTADZAH";
  }

  if (lolos && params.kelurahanTerkunci) {
    lolos = kelurahanSheet === params.kelurahanTerkunci;
  }

  if (lolos && params.subFilterGsm === "KATOLIK") {
    lolos = tempatTugasSheet.includes("KATOLIK");
  } else if (lolos && params.subFilterGsm === "BUKAN_KATOLIK") {
    lolos = !tempatTugasSheet.includes("KATOLIK");
  }

  return lolos;
}
