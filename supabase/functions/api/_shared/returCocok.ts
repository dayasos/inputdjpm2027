// Pencocokan Excel retur bank (nomor rekening + nama) ke data penerima. Modul MURNI (tanpa Deno/database) supaya bisa diuji.
// Rencana: plans/plan-tools-pembayaran-retur.md (§7.1).
//
// Rekening saja TIDAK cukup: di berkas bank, rekening yang sama pernah muncul dengan dua nama berbeda. Data penerima hanya diisi
// bila rekening ditemukan DAN nama di bank sama dengan nama rekening / nama penerima. Tidak ada tebakan "mirip".

export const HASIL_COCOK = "COCOK";
export const HASIL_NAMA_BERBEDA = "NAMA BERBEDA";
export const HASIL_TIDAK_DITEMUKAN = "TIDAK DITEMUKAN";
export const STATUS_RETUR_AWAL = "BELUM DIUSULKAN UNTUK PERBAIKAN RETUR";

export const BATAS_BARIS_RETUR = 5000;

/** Buang spasi, titik, strip, dan tanda petik (sisa format sel). Nol di depan DIPERTAHANKAN. */
export function rapikanRekening(v: unknown): string {
  return String(v ?? "").replace(/[\s.'‘’`\-\u200B-\u200D]/g, "");
}

/** Untuk membandingkan saja (bukan untuk disimpan): huruf besar, apostrof dibuang, titik/koma/strip = spasi, spasi ganda dirapikan. */
export function rapikanNama(v: unknown): string {
  return String(v ?? "").toUpperCase().replace(/['‘’`\u200B-\u200D]/g, "").replace(/[.,\-]/g, " ").replace(/\s+/g, " ").trim();
}

export interface MasukanBank {
  rekening: string;
  nama: string;
}

export interface CalonPenerima {
  id: number;
  nama: string;
  namaRekening: string;
  nomorRekening: string;
  nik: string;
  jenisKelamin: string;
  alamat: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
  noKontak: string;
}

export interface BarisRetur {
  no: number;
  namaRekeningBank: string;
  nomorRekening: string;
  hasilCocok: string;
  namaPemilikRekening: string;
  dataDetailId: number | null;
  nik: string;
  jenisKelamin: string;
  alamat: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
  noKontak: string;
  status: string;
  gandaDiBerkas: boolean;
}

const KOSONG = { dataDetailId: null, nik: "", jenisKelamin: "", alamat: "", layanan: "", kecamatan: "", kelurahan: "", noKontak: "" };

/** Periksa masukan dari browser. Mengembalikan daftar rapi, atau pesan galat (tidak ada baris yang dibuang diam-diam). */
export function periksaMasukan(daftar: unknown): { daftar: MasukanBank[] } | { pesan: string } {
  if (!Array.isArray(daftar) || daftar.length === 0) return { pesan: "Berkas tidak berisi data retur." };
  if (daftar.length > BATAS_BARIS_RETUR) return { pesan: `Terlalu banyak baris (maksimal ${BATAS_BARIS_RETUR}).` };
  const rapi: MasukanBank[] = [];
  for (let i = 0; i < daftar.length; i++) {
    const b = daftar[i] as { rekening?: unknown; nama?: unknown } | null;
    // Rekening WAJIB teks: sebagai angka, digit ke-16 dan seterusnya serta nol di depan bisa hilang.
    if (!b || typeof b.rekening !== "string") return { pesan: `Baris data ke-${i + 1}: nomor rekening harus berupa teks.` };
    const rekening = rapikanRekening(b.rekening);
    const nama = String(b.nama ?? "").replace(/\s+/g, " ").trim();
    if (!rekening) return { pesan: `Baris data ke-${i + 1}${nama ? " (" + nama.slice(0, 60) + ")" : ""}: nomor rekening kosong.` };
    if (rekening.length > 40 || nama.length > 150) return { pesan: `Baris data ke-${i + 1}: isi terlalu panjang.` };
    rapi.push({ rekening, nama });
  }
  return { daftar: rapi };
}

export function cocokkan(daftar: MasukanBank[], calon: CalonPenerima[]): BarisRetur[] {
  const perRekening = new Map<string, CalonPenerima[]>();
  for (const c of calon) {
    const k = rapikanRekening(c.nomorRekening);
    const ada = perRekening.get(k);
    if (ada) ada.push(c);
    else perRekening.set(k, [c]);
  }
  const hitung = new Map<string, number>();
  for (const d of daftar) hitung.set(d.rekening, (hitung.get(d.rekening) || 0) + 1);

  return daftar.map((d, i) => {
    const pemilik = perRekening.get(d.rekening) || [];
    const nama = rapikanNama(d.nama);
    const sama = nama ? pemilik.filter((c) => rapikanNama(c.namaRekening) === nama || rapikanNama(c.nama) === nama) : [];
    const dasar = {
      no: i + 1,
      namaRekeningBank: d.nama,
      nomorRekening: d.rekening,
      status: STATUS_RETUR_AWAL,
      gandaDiBerkas: (hitung.get(d.rekening) || 0) > 1,
    };
    // Tepat SATU penerima yang namanya sama. Dua penerima bernama sama pada satu rekening = tidak bisa dipastikan.
    if (sama.length === 1) {
      const c = sama[0];
      return {
        ...dasar,
        hasilCocok: HASIL_COCOK,
        namaPemilikRekening: "",
        dataDetailId: c.id,
        nik: c.nik,
        jenisKelamin: c.jenisKelamin,
        alamat: c.alamat,
        layanan: c.layanan,
        kecamatan: c.kecamatan,
        kelurahan: c.kelurahan,
        noKontak: c.noKontak,
      };
    }
    return {
      ...dasar,
      ...KOSONG,
      hasilCocok: pemilik.length > 0 ? HASIL_NAMA_BERBEDA : HASIL_TIDAK_DITEMUKAN,
      namaPemilikRekening: pemilik.map((c) => c.namaRekening || c.nama).join(" / "),
    };
  });
}

export function ringkasan(baris: BarisRetur[]) {
  const n = (h: string) => baris.filter((b) => b.hasilCocok === h).length;
  return {
    jumlah: baris.length,
    cocok: n(HASIL_COCOK),
    namaBerbeda: n(HASIL_NAMA_BERBEDA),
    tidakDitemukan: n(HASIL_TIDAK_DITEMUKAN),
    gandaDiBerkas: baris.filter((b) => b.gandaDiBerkas).length,
  };
}
