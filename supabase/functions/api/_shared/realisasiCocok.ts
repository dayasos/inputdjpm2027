// Pencocokan Excel Bukti Salur (Bank Sumut) ke data penerima 2027 untuk Realisasi DJPM. Modul MURNI (tanpa Deno/database) supaya bisa diuji.
// Rencana: plans/plan-realisasi.md (bagian 6.2). Pembaca berkasnya ada di browser: public/js/realisasi-baca-berkas.js.
//
// Aturan (keputusan R1-R4):
//  - Pencocokan lewat NOMOR REKENING (14 digit, sama dengan Data Detail 2027). Nominal diambil dari berkas bank, bukan dari tarif (R1);
//    selisih terhadap tarif layanan hanya DITANDAI (beda_tarif).
//  - Rekening dikenali & layanannya sama dengan layanan berkas = COCOK; layanannya lain = LAYANAN BERBEDA (tetap dihitung, diberi tanda; R4).
//  - Rekening tak dikenal = TIDAK DITEMUKAN (R3): bukan penerima, dihitung hanya pada total berkas.
//  - R0 (2026-12-25): baris "DINSOS MEDAN/RETUR n REK" = transfer gagal yang kembali ke kas Dinsos; jumlahnya = JUMLAH RETUR layanan itu
//    (Rp1.600.000 di Bilal Jenazah = 4 penerima x 400.000). Dikenali dari NOMOR REKENING KAS yang diisi Admin Utama (tabel realisasi_rekening_kas),
//    BUKAN dari namanya (nama tidak tetap; di berkas asli hanya sebagian memuat kata DINSOS/RETUR). Hasilnya RETUR: bukan penerima,
//    tidak membawa data orang, ikut total berkas; jumlah orang = rupiah / nominal layanan. Rekening kas didahulukan atas data penerima.
//  - Satu rekening dipakai >1 penerima: bila tepat satu yang layanannya = layanan berkas, itu yang dipilih; selain itu TIDAK DITEMUKAN
//    (tidak ditebak) dengan keterangan.
//  - R11: rekening yang tidak dikenali di data penerima SEKARANG (tidak ada, atau dipakai >1 penerima tanpa pemenang) dicari juga di
//    DAFTAR PEMBAYARAN DJPM bulan itu (salinan beku yang dikirim ke bank). Tepat satu ketemu -> dikenali dari salinan itu (dariUsulan);
//    COCOK / LAYANAN BERBEDA menurut layanan di salinan itu. Data penerima sekarang tetap didahulukan.
//  - Calon yang datanya tidak lengkap (NIK bukan 16 digit, nama/layanan kosong) TIDAK dipakai (TIDAK DITEMUKAN + keterangan), supaya satu
//    data rusak tidak membuat seluruh berkas gagal disimpan oleh batasan database.
import { nominalDiterimaPerLayanan } from "./nominalLayanan.ts";
import { rapikanNama, rapikanRekening } from "./returCocok.ts";
import { namaPadaRekening } from "./namaRekening.ts";

export const HASIL_COCOK = "COCOK";
export const HASIL_LAYANAN_BERBEDA = "LAYANAN BERBEDA";
export const HASIL_TIDAK_DITEMUKAN = "TIDAK DITEMUKAN";
export const HASIL_RETUR = "RETUR";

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

/** Satu baris daftar Pembayaran DJPM bulan itu (pembayaran_baris), dipakai bila rekening tidak dikenali di data penerima sekarang (R11). */
export interface CalonUsulan {
  dataDetailId: number | null;
  nik: string;
  nama: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
  nomorRekening: string;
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
  /** Dikenali dari daftar Pembayaran DJPM bulan itu, bukan dari data penerima sekarang (R11). */
  dariUsulan: boolean;
  /** Hanya untuk pratinjau (TIDAK disimpan): mis. "rekening dipakai lebih dari satu penerima". */
  keterangan: string;
}

export const rapikanLayanan = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Jumlah orang pada baris retur ke kas Dinsos: tiap baris = jumlah / nominal layanan, dibulatkan ke bawah. `bulat` = SEMUA baris kelipatan utuh nominal
 * (bila tidak, ada rekening/jumlah yang perlu diperiksa: mis. tarif berbeda atau rekening tidak dikenal ikut tercampur).
 */
export function hitungRetur(layanan: string, jumlahPerBaris: number[]): { baris: number; orang: number; rupiah: number; bulat: boolean } {
  const tarif = nominalDiterimaPerLayanan(rapikanLayanan(layanan));
  let orang = 0, rupiah = 0, bulat = true;
  for (const j of jumlahPerBaris) {
    orang += Math.floor(j / tarif);
    rupiah += j;
    if (j % tarif !== 0) bulat = false;
  }
  return { baris: jumlahPerBaris.length, orang, rupiah, bulat };
}

/** Keterangan baris retur ke kas Dinsos (dipakai pratinjau dan Lihat tersimpan, supaya teksnya sama). */
export function keteranganRetur(layanan: string, jumlah: number): { keterangan: string; bulat: boolean } {
  const r = hitungRetur(layanan, [jumlah]);
  return {
    bulat: r.bulat,
    keterangan: r.bulat ? `retur ke kas Dinsos: ${r.orang} orang` : "retur ke kas Dinsos, jumlah bukan kelipatan nominal layanan",
  };
}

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

/** Data penerima cukup lengkap untuk disimpan sebagai baris dikenali (batasan realisasi_djpm_baris_dikenali_lengkap). */
const lengkap = (o: { nik: string; nama: string; layanan: string }) =>
  /^[0-9]{16}$/.test(String(o.nik ?? "")) && String(o.nama ?? "").trim() !== "" && String(o.layanan ?? "").trim() !== "";

/**
 * Cocokkan tiap baris berkas dengan data penerima. `layananBerkas` = layanan yang dipilih admin (sudah divalidasi pemanggil).
 * `usulan` = daftar Pembayaran DJPM bulan itu (boleh kosong), dipakai hanya bila data penerima sekarang tidak mengenali rekeningnya (R11).
 */
export function cocokkanRealisasi(
  daftar: MasukanRealisasi[], calon: CalonRealisasi[], layananBerkas: string, usulan: CalonUsulan[] = [], rekeningKas: string[] = [],
): BarisRealisasi[] {
  const layanan = rapikanLayanan(layananBerkas);
  const tarif = nominalDiterimaPerLayanan(layanan);
  const kelompok = <T>(isi: T[], rek: (x: T) => string) => {
    const m = new Map<string, T[]>();
    for (const x of isi) {
      const k = rapikanRekening(rek(x));
      const ada = m.get(k);
      if (ada) ada.push(x);
      else m.set(k, [x]);
    }
    return m;
  };
  const perRekening = kelompok(calon, (c) => c.nomorRekening);
  const perRekeningUsulan = kelompok(usulan, (u) => u.nomorRekening);
  const kas = new Set(rekeningKas.map((r) => rapikanRekening(r)).filter((r) => r !== ""));
  const hitung = new Map<string, number>();
  for (const d of daftar) hitung.set(d.rekening, (hitung.get(d.rekening) || 0) + 1);

  return daftar.map((d, i): BarisRealisasi => {
    const dasar = {
      urutan: i + 1,
      nomorRekening: d.rekening,
      namaBank: d.nama,
      jumlah: d.jumlah,
      gandaDiBerkas: (hitung.get(d.rekening) || 0) > 1,
      bedaTarif: d.jumlah !== tarif,
    };
    const namaBank = rapikanNama(d.nama);

    // 0. Rekening kas Dinsos (retur): didahulukan atas data penerima; bukan penerima, tanpa data orang.
    if (kas.has(d.rekening)) {
      const kr = keteranganRetur(layanan, d.jumlah);
      // Nomor kas yang (sesudah disetel) ternyata juga tercatat sebagai rekening penerima / di daftar Pembayaran = data yang perlu diperiksa.
      const jugaPenerima = (perRekening.get(d.rekening) || []).length > 0 || (perRekeningUsulan.get(d.rekening) || []).length > 0;
      const ket = kr.keterangan;
      return {
        ...dasar, bedaTarif: !kr.bulat, hasil: HASIL_RETUR, dataDetailId: null, penerimaId: null, nik: "", nama: "", layananPenerima: "",
        kecamatan: "", kelurahan: "", namaBerbeda: false, dariUsulan: false,
        keterangan: jugaPenerima ? ket + "; PERIKSA: nomor ini juga tercatat sebagai rekening penerima" : ket,
      };
    }

    // 1. Data penerima SEKARANG.
    const pemilik = perRekening.get(d.rekening) || [];
    let dipilih: CalonRealisasi | null = null;
    let keterangan = "";
    if (pemilik.length === 1) dipilih = pemilik[0];
    else if (pemilik.length > 1) {
      const sesuai = pemilik.filter((c) => rapikanLayanan(c.layanan) === layanan);
      if (sesuai.length === 1) dipilih = sesuai[0];
      else keterangan = "rekening dipakai lebih dari satu penerima";
    }
    if (dipilih && !lengkap(dipilih)) { dipilih = null; keterangan = "data penerima tidak lengkap (NIK/nama/layanan)"; }
    if (dipilih) {
      return {
        ...dasar,
        hasil: rapikanLayanan(dipilih.layanan) === layanan ? HASIL_COCOK : HASIL_LAYANAN_BERBEDA,
        dataDetailId: dipilih.id,
        penerimaId: dipilih.penerimaId,
        nik: dipilih.nik,
        // Yang ditampilkan/disimpan = NAMA PADA REKENING (pembanding nama di bank); kosong/tanpa huruf -> nama penerima.
        nama: namaPadaRekening(dipilih.namaRekening) ?? dipilih.nama,
        layananPenerima: dipilih.layanan,
        kecamatan: dipilih.kecamatan,
        kelurahan: dipilih.kelurahan,
        namaBerbeda: namaBank !== "" && namaBank !== rapikanNama(dipilih.namaRekening) && namaBank !== rapikanNama(dipilih.nama),
        dariUsulan: false,
        keterangan: "",
      };
    }

    // 2. Daftar Pembayaran DJPM bulan itu (R11): hanya bila tepat satu baris memakai rekening ini.
    const diUsulan = perRekeningUsulan.get(d.rekening) || [];
    if (diUsulan.length === 1 && lengkap(diUsulan[0])) {
      const u = diUsulan[0];
      return {
        ...dasar,
        hasil: rapikanLayanan(u.layanan) === layanan ? HASIL_COCOK : HASIL_LAYANAN_BERBEDA,
        dataDetailId: u.dataDetailId,
        penerimaId: null,
        nik: u.nik,
        nama: u.nama,
        layananPenerima: u.layanan,
        kecamatan: u.kecamatan,
        kelurahan: u.kelurahan,
        namaBerbeda: namaBank !== "" && namaBank !== rapikanNama(u.nama),
        dariUsulan: true,
        keterangan: "dikenali dari daftar Pembayaran (data penerima sekarang sudah berubah/tidak ada)",
      };
    }
    if (diUsulan.length > 1) keterangan = "rekening dipakai lebih dari satu penerima di daftar Pembayaran";
    else if (diUsulan.length === 1) keterangan = "data di daftar Pembayaran tidak lengkap (NIK/nama/layanan)";
    return {
      ...dasar, hasil: HASIL_TIDAK_DITEMUKAN, dataDetailId: null, penerimaId: null, nik: "", nama: "", layananPenerima: "",
      kecamatan: "", kelurahan: "", namaBerbeda: false, dariUsulan: false, keterangan,
    };
  });
}

/**
 * Ringkasan untuk pratinjau/daftar. Orang & rupiah penerima = COCOK + LAYANAN BERBEDA; TIDAK DITEMUKAN dan RETUR hanya ikut total terbaca (R3, R4, R0).
 * `layanan` (opsional) dipakai menghitung jumlah orang retur; tanpa itu orang retur 0.
 */
export function ringkasanRealisasi(baris: BarisRealisasi[], totalBerkas: number | null, layanan = "") {
  const per = (h: string) => {
    const b = baris.filter((x) => x.hasil === h);
    return { orang: b.length, rupiah: b.reduce((s, x) => s + x.jumlah, 0) };
  };
  const cocok = per(HASIL_COCOK);
  const berbeda = per(HASIL_LAYANAN_BERBEDA);
  const tidak = per(HASIL_TIDAK_DITEMUKAN);
  const returBaris = baris.filter((x) => x.hasil === HASIL_RETUR);
  const retur = layanan ? hitungRetur(layanan, returBaris.map((x) => x.jumlah)) : { baris: returBaris.length, orang: 0, rupiah: returBaris.reduce((s, x) => s + x.jumlah, 0), bulat: true };
  const totalTerbaca = cocok.rupiah + berbeda.rupiah + tidak.rupiah + retur.rupiah;
  return {
    jumlahBaris: baris.length,
    cocok,
    layananBerbeda: berbeda,
    tidakDitemukan: tidak,
    retur,
    penerima: { orang: cocok.orang + berbeda.orang, rupiah: cocok.rupiah + berbeda.rupiah },
    totalTerbaca,
    totalBerkas,
    totalSama: totalBerkas !== null && totalBerkas === totalTerbaca,
    bedaTarif: baris.filter((x) => x.bedaTarif).length,
    gandaDiBerkas: baris.filter((x) => x.gandaDiBerkas).length,
    namaBerbeda: baris.filter((x) => x.namaBerbeda).length,
    dariUsulan: baris.filter((x) => x.dariUsulan).length,
  };
}
