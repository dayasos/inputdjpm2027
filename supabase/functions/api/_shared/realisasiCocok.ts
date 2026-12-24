// Pencocokan Excel Bukti Salur (Bank Sumut) ke data penerima 2027 untuk Realisasi DJPM. Modul MURNI (tanpa Deno/database) supaya bisa diuji.
// Rencana: plans/plan-realisasi.md (bagian 6.2). Pembaca berkasnya ada di browser: public/js/realisasi-baca-berkas.js.
//
// Aturan (keputusan R1-R4):
//  - Pencocokan lewat NOMOR REKENING (14 digit, sama dengan Data Detail 2027). Nominal diambil dari berkas bank, bukan dari tarif (R1);
//    selisih terhadap tarif layanan hanya DITANDAI (beda_tarif).
//  - Rekening dikenali & layanannya sama dengan layanan berkas = COCOK; layanannya lain = LAYANAN BERBEDA (tetap dihitung, diberi tanda; R4).
//  - Rekening tak dikenal = TIDAK DITEMUKAN (R3): bukan penerima, dihitung hanya pada total berkas. Termasuk baris
//    "DINSOS MEDAN/RETUR n REK" (transfer gagal yang kembali ke kas): TIDAK dikenali dari namanya, polanya tidak tetap.
//  - Satu rekening dipakai >1 penerima: bila tepat satu yang layanannya = layanan berkas, itu yang dipilih; selain itu TIDAK DITEMUKAN
//    (tidak ditebak) dengan keterangan.
import { nominalDiterimaPerLayanan } from "./nominalLayanan.ts";
import { rapikanNama, rapikanRekening } from "./returCocok.ts";

export const HASIL_COCOK = "COCOK";
export const HASIL_LAYANAN_BERBEDA = "LAYANAN BERBEDA";
export const HASIL_TIDAK_DITEMUKAN = "TIDAK DITEMUKAN";

export const BATAS_BARIS_REALISASI = 5000;
export const BATAS_JUMLAH_REALISASI = 100_000_000;
const BATAS_TOTAL_BERKAS = 1_000_000_000_000;

export interface MasukanRealisasi {
  rekening: string;
  nama: string;
  jumlah: number;
}

export interface CalonRealisasi {
  id: number;            // data_detail.id
  penerimaId: number | null;
  nama: string;
  namaRekening: string;
  nomorRekening: string;
  nik: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
}

export interface BarisRealisasi {
  urutan: number;
  nomorRekening: string;
  namaBank: string;
  jumlah: number;
  hasil: string;
  dataDetailId: number | null;
  penerimaId: number | null;
  nik: string;
  nama: string;
  layananPenerima: string;
  kecamatan: string;
  kelurahan: string;
  gandaDiBerkas: boolean;
  bedaTarif: boolean;
  namaBerbeda: boolean;
  /** Hanya untuk pratinjau (TIDAK disimpan): mis. "rekening dipakai lebih dari satu penerima". */
  keterangan: string;
}

export const rapikanLayanan = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Periksa masukan dari browser. Mengembalikan daftar rapi + totalBerkas, atau pesan galat (tidak ada baris yang dibuang diam-diam).
 * Rekening WAJIB teks (angka bisa kehilangan digit/nol di depan); jumlah bilangan bulat 1 s.d. 100 juta.
 */
export function periksaMasukanRealisasi(
  daftar: unknown,
  totalBerkas: unknown,
): { daftar: MasukanRealisasi[]; totalBerkas: number | null } | { pesan: string } {
  if (!Array.isArray(daftar) || daftar.length === 0) return { pesan: "Berkas tidak berisi data realisasi." };
  if (daftar.length > BATAS_BARIS_REALISASI) return { pesan: `Terlalu banyak baris (maksimal ${BATAS_BARIS_REALISASI}).` };
  let total: number | null = null;
  if (totalBerkas !== null && totalBerkas !== undefined) {
    if (typeof totalBerkas !== "number" || !Number.isSafeInteger(totalBerkas) || totalBerkas <= 0 || totalBerkas > BATAS_TOTAL_BERKAS) {
      return { pesan: "Total di berkas tidak valid." };
    }
    total = totalBerkas;
  }
  const rapi: MasukanRealisasi[] = [];
  for (let i = 0; i < daftar.length; i++) {
    const b = daftar[i] as { rekening?: unknown; nama?: unknown; jumlah?: unknown } | null;
    const no = `Baris data ke-${i + 1}`;
    if (!b || typeof b.rekening !== "string") return { pesan: `${no}: nomor rekening harus berupa teks.` };
    const rekening = rapikanRekening(b.rekening);
    if (!/^[0-9]{10,20}$/.test(rekening)) return { pesan: `${no}: nomor rekening harus 10-20 digit angka.` };
    const jumlah = b.jumlah;
    if (typeof jumlah !== "number" || !Number.isSafeInteger(jumlah) || jumlah < 1 || jumlah > BATAS_JUMLAH_REALISASI) {
      return { pesan: `${no}: jumlah harus bilangan bulat antara 1 dan ${BATAS_JUMLAH_REALISASI.toLocaleString("id-ID")}.` };
    }
    const nama = String(b.nama ?? "").replace(/\s+/g, " ").trim();
    if (nama.length > 150) return { pesan: `${no}: nama terlalu panjang.` };
    rapi.push({ rekening, nama, jumlah });
  }
  return { daftar: rapi, totalBerkas: total };
}

/** Cocokkan tiap baris berkas dengan data penerima. `layananBerkas` = layanan yang dipilih admin (sudah divalidasi pemanggil). */
export function cocokkanRealisasi(daftar: MasukanRealisasi[], calon: CalonRealisasi[], layananBerkas: string): BarisRealisasi[] {
  const layanan = rapikanLayanan(layananBerkas);
  const tarif = nominalDiterimaPerLayanan(layanan);
  const perRekening = new Map<string, CalonRealisasi[]>();
  for (const c of calon) {
    const k = rapikanRekening(c.nomorRekening);
    const ada = perRekening.get(k);
    if (ada) ada.push(c);
    else perRekening.set(k, [c]);
  }
  const hitung = new Map<string, number>();
  for (const d of daftar) hitung.set(d.rekening, (hitung.get(d.rekening) || 0) + 1);

  return daftar.map((d, i): BarisRealisasi => {
    const pemilik = perRekening.get(d.rekening) || [];
    const dasar = {
      urutan: i + 1,
      nomorRekening: d.rekening,
      namaBank: d.nama,
      jumlah: d.jumlah,
      gandaDiBerkas: (hitung.get(d.rekening) || 0) > 1,
      bedaTarif: d.jumlah !== tarif,
    };
    let dipilih: CalonRealisasi | null = null;
    let keterangan = "";
    if (pemilik.length === 1) dipilih = pemilik[0];
    else if (pemilik.length > 1) {
      const sesuai = pemilik.filter((c) => rapikanLayanan(c.layanan) === layanan);
      if (sesuai.length === 1) dipilih = sesuai[0];
      else keterangan = "rekening dipakai lebih dari satu penerima";
    }
    if (!dipilih) {
      return {
        ...dasar, hasil: HASIL_TIDAK_DITEMUKAN, dataDetailId: null, penerimaId: null, nik: "", nama: "", layananPenerima: "",
        kecamatan: "", kelurahan: "", namaBerbeda: false, keterangan,
      };
    }
    const namaBank = rapikanNama(d.nama);
    const namaBerbeda = namaBank !== "" && namaBank !== rapikanNama(dipilih.namaRekening) && namaBank !== rapikanNama(dipilih.nama);
    return {
      ...dasar,
      hasil: rapikanLayanan(dipilih.layanan) === layanan ? HASIL_COCOK : HASIL_LAYANAN_BERBEDA,
      dataDetailId: dipilih.id,
      penerimaId: dipilih.penerimaId,
      nik: dipilih.nik,
      nama: dipilih.nama,
      layananPenerima: dipilih.layanan,
      kecamatan: dipilih.kecamatan,
      kelurahan: dipilih.kelurahan,
      namaBerbeda,
      keterangan: "",
    };
  });
}

/** Ringkasan untuk pratinjau/daftar. Orang & rupiah penerima = COCOK + LAYANAN BERBEDA; TIDAK DITEMUKAN hanya ikut total terbaca (R3, R4). */
export function ringkasanRealisasi(baris: BarisRealisasi[], totalBerkas: number | null) {
  const per = (h: string) => {
    const b = baris.filter((x) => x.hasil === h);
    return { orang: b.length, rupiah: b.reduce((s, x) => s + x.jumlah, 0) };
  };
  const cocok = per(HASIL_COCOK);
  const berbeda = per(HASIL_LAYANAN_BERBEDA);
  const tidak = per(HASIL_TIDAK_DITEMUKAN);
  const totalTerbaca = cocok.rupiah + berbeda.rupiah + tidak.rupiah;
  return {
    jumlahBaris: baris.length,
    cocok,
    layananBerbeda: berbeda,
    tidakDitemukan: tidak,
    penerima: { orang: cocok.orang + berbeda.orang, rupiah: cocok.rupiah + berbeda.rupiah },
    totalTerbaca,
    totalBerkas,
    totalSama: totalBerkas !== null && totalBerkas === totalTerbaca,
    bedaTarif: baris.filter((x) => x.bedaTarif).length,
    gandaDiBerkas: baris.filter((x) => x.gandaDiBerkas).length,
    namaBerbeda: baris.filter((x) => x.namaBerbeda).length,
  };
}
