// Pencocokan invoice BPJS Ketenagakerjaan ke data penerima 2027 untuk Realisasi BPJS TK. Modul MURNI (tanpa Deno/database) supaya bisa diuji.
// Rencana: plans/plan-realisasi-bpjs.md (bagian 4.3, 5, 6.2). Pembaca berkasnya ada di browser: public/js/realisasi-bpjs-baca-berkas.js.
//
// Aturan (BR1-BR14, P3, P6, P6a):
//  - Pencocokan lewat NIK (BR6), berurutan: DIUSULKAN (NIK ada di daftar Pembayaran BPJS bulan itu DAN penerimanya masih ada di data tahun
//    aktif) -> TIDAK DIUSULKAN (tidak di daftar itu, tetapi ada di data tahun aktif) -> TIDAK ADA DI 2027.
//  - DIBAYAR (P3, P6, P6a): hanya baris DIUSULKAN / TIDAK DIUSULKAN yang penerimanya TIDAK nonaktif sejak sebelum tanggal 1 bulan invoice.
//    "AKTIF" = status mengandung "AKTIF" dan tidak mengandung "TIDAK" (sama dengan Tarik Data Pembayaran). Nonaktif dengan tgl_status pada
//    atau sesudah tanggal 1 bulan invoice = masih dibayar (aktif di awal bulan); nonaktif tanpa tanggal atau sebelumnya = TIDAK dibayar.
//    TIDAK ADA DI 2027 selalu TIDAK dibayar.
//  - Rupiah = Total Iuran di invoice (BR5), bukan orang x 16.800. Usia >= 65 TIDAK dipersoalkan (BR2).
//  - NIK ganda di invoice ditandai tetapi semua barisnya dihitung (BR10). Nama yang dipakai = nama PENERIMA (BR11).
//  - Data yang tidak lengkap (nama/layanan/status kosong) tidak dipakai: turun ke urutan berikutnya, supaya satu data rusak tidak membuat
//    seluruh impor ditolak batasan database (realisasi_bpjs_baris_dikenali_lengkap).
//  - tglStatus yang masuk modul ini SUDAH berupa tanggal WIB 'YYYY-MM-DD' (dikonversi di SQL dengan at time zone 'Asia/Jakarta'): kolom
//    data_detail.tgl_status bertipe timestamptz; tanggal kejadian disimpan pukul 00.00 WIB (= 17.00 UTC hari sebelumnya).
import { rapikanNama } from "./returCocok.ts";

export const HASIL_DIUSULKAN = "DIUSULKAN";
export const HASIL_TIDAK_DIUSULKAN = "TIDAK DIUSULKAN";
export const HASIL_TIDAK_ADA = "TIDAK ADA DI 2027";

export const BATAS_BARIS_BPJS = 25000;
const BATAS_IURAN = 10_000_000;
/** Potongan JKM 6.800 + JKK 10.000 per orang (nominalLayanan.ts). Hanya pembanding "iuran bukan standar". */
export const IURAN_STANDAR = 16800;
/** DIUSULKAN di bawah persen ini -> peringatan "kecocokan rendah" (BR14). */
export const BATAS_KECOCOKAN = 80;

export const BULAN_BPJS = [
  "JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI",
  "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER",
];

/** Satu baris invoice setelah diperiksa. */
export interface MasukanBpjs {
  nik: string;
  nama: string;
  kode: string;
  paket: string;
  bulanProgram: number;
  jht: number;
  jkk: number;
  jkm: number;
  total: number;
  catatan: string;
}

/** Satu baris daftar Pembayaran BPJS bulan itu (pembayaran_baris), salinan beku yang dikirim ke BPJS TK. */
export interface CalonUsulanBpjs {
  nik: string;
  dataDetailId: number | null;
  nama: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
  umur: number | null;
  jumlahPotongan: number;
  /** Hanya untuk rekap: status data penerima SEKARANG (petunjuk mengapa diusulkan tetapi tidak ditagih). */
  statusSekarang?: string;
}

/** Satu baris data penerima tahun aktif (data_detail). tglStatus = tanggal WIB 'YYYY-MM-DD' atau null. */
export interface CalonDataBpjs {
  id: number;
  nik: string;
  nama: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
  umur: number | null;
  status: string;
  tglStatus: string | null;
}

export interface BarisBpjs {
  urutan: number;
  nik: string;
  namaBpjs: string;
  kodePekerjaan: string;
  paket: string;
  bulanProgram: number;
  iuranJht: number;
  iuranJkk: number;
  iuranJkm: number;
  totalIuran: number;
  catatanBpjs: string;
  hasil: string;
  dibayar: boolean;
  tglStatus: string | null;
  dataDetailId: number | null;
  nama: string;
  layanan: string;
  kecamatan: string;
  kelurahan: string;
  umur: number | null;
  statusData: string;
  gandaDiBerkas: boolean;
  namaBerbeda: boolean;
  adaDi2026: boolean;
  /** Hanya untuk pratinjau (TIDAK disimpan): mengapa tidak dibayar / hal yang perlu diketahui. */
  keterangan: string;
}

export const rapikanLayananBpjs = (v: unknown): string => String(v ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/** Tafsir AKTIF yang sama dengan Tarik Data Pembayaran (domains/pembayaran.ts: like '%AKTIF%' dan not like '%TIDAK%'). */
export function statusAktif(status: unknown): boolean {
  const s = String(status ?? "").toUpperCase();
  return s.includes("AKTIF") && !s.includes("TIDAK");
}

/** Tanggal 1 bulan invoice 'YYYY-MM-DD' (batas penilaian P6a), atau "" bila bulan tidak dikenal. */
export function awalBulan(tahun: number, bulan: string): string {
  const i = BULAN_BPJS.indexOf(String(bulan ?? "").toUpperCase().trim());
  if (i < 0 || !Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) return "";
  return `${tahun}-${String(i + 1).padStart(2, "0")}-01`;
}

const bulatDalam = (v: unknown, min: number, maks: number): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= maks;

/**
 * Periksa masukan dari browser: larik 1..25.000 baris [nik, nama, kode, paket, bulanProgram, jht, jkk, jkm, total, catatan].
 * Galat menyebut nomor baris, TANPA NIK/nama. Tidak ada baris yang dibuang diam-diam.
 */
export function periksaMasukanBpjs(daftar: unknown): { daftar: MasukanBpjs[] } | { pesan: string } {
  if (!Array.isArray(daftar) || daftar.length === 0) return { pesan: "Berkas tidak berisi data invoice." };
  if (daftar.length > BATAS_BARIS_BPJS) return { pesan: `Terlalu banyak baris (maksimal ${BATAS_BARIS_BPJS.toLocaleString("id-ID")}).` };
  const rapi: MasukanBpjs[] = [];
  for (let i = 0; i < daftar.length; i++) {
    const b = daftar[i];
    const no = `Baris data ke-${i + 1}`;
    if (!Array.isArray(b) || b.length !== 10) return { pesan: `${no}: bentuk baris tidak dikenal.` };
    const [nik, nama, kode, paket, bulanProgram, jht, jkk, jkm, total, catatan] = b;
    if (typeof nik !== "string" || !/^[0-9]{16}$/.test(nik)) return { pesan: `${no}: NIK harus berupa teks tepat 16 digit angka.` };
    for (const [nilai, label] of [[nama, "nama"], [kode, "kode pekerjaan"], [paket, "paket"], [catatan, "catatan"]] as const) {
      if (typeof nilai !== "string") return { pesan: `${no}: ${label} harus berupa teks.` };
    }
    const n = String(nama).replace(/\s+/g, " ").trim();
    const k = String(kode).replace(/\s+/g, " ").trim();
    const p = String(paket).replace(/\s+/g, " ").trim();
    const c = String(catatan).replace(/\s+/g, " ").trim();
    if (n.length > 150) return { pesan: `${no}: nama terlalu panjang.` };
    if (k.length > 20) return { pesan: `${no}: kode pekerjaan terlalu panjang.` };
    if (p.length > 60) return { pesan: `${no}: paket terlalu panjang.` };
    if (c.length > 300) return { pesan: `${no}: catatan terlalu panjang.` };
    if (!bulatDalam(bulanProgram, 1, 24)) return { pesan: `${no}: bulan program harus bilangan bulat 1 sampai 24.` };
    for (const [nilai, label] of [[jht, "Iuran JHT"], [jkk, "Iuran JKK"], [jkm, "Iuran JKM"]] as const) {
      if (!bulatDalam(nilai, 0, BATAS_IURAN)) return { pesan: `${no}: ${label} harus bilangan bulat 0 sampai ${BATAS_IURAN.toLocaleString("id-ID")}.` };
    }
    if (!bulatDalam(total, 1, BATAS_IURAN)) return { pesan: `${no}: Total Iuran harus bilangan bulat 1 sampai ${BATAS_IURAN.toLocaleString("id-ID")}.` };
    if (total !== (jht as number) + (jkk as number) + (jkm as number)) return { pesan: `${no}: Total Iuran tidak sama dengan Iuran JHT + JKK + JKM.` };
    rapi.push({ nik, nama: n, kode: k, paket: p, bulanProgram: bulanProgram as number, jht: jht as number, jkk: jkk as number, jkm: jkm as number, total: total as number, catatan: c });
  }
  return { daftar: rapi };
}

const teks = (v: unknown): string => (v == null ? "" : String(v).trim());

/** Pilih satu data penerima dari beberapa dengan NIK sama: yang id-nya = `diutamakan`, lalu yang AKTIF, lalu id terkecil. */
function pilihData(daftar: CalonDataBpjs[], diutamakan: number | null): CalonDataBpjs {
  if (diutamakan !== null) {
    const p = daftar.find((d) => d.id === diutamakan);
    if (p) return p;
  }
  return [...daftar].sort((a, b) => Number(statusAktif(b.status)) - Number(statusAktif(a.status)) || a.id - b.id)[0];
}

const dataLengkap = (d: CalonDataBpjs) => teks(d.nama) !== "" && teks(d.layanan) !== "" && teks(d.status) !== "" && Number.isFinite(d.id);

/**
 * Cocokkan tiap baris invoice. `usulan` = daftar Pembayaran BPJS bulan itu (boleh kosong), `data` = data penerima tahun aktif yang NIK-nya
 * ada di invoice (ditambah baris cadangan dengan id = data_detail_id usulan untuk NIK yang tidak ditemukan), `nik2026` = NIK yang ada di data tahun lalu (hanya dipakai untuk TIDAK ADA DI 2027), `awal` = tanggal 1 bulan invoice.
 */
export function cocokkanBpjs(
  daftar: MasukanBpjs[], usulan: CalonUsulanBpjs[], data: CalonDataBpjs[], nik2026: Iterable<string>, awal: string,
): BarisBpjs[] {
  const perUsulan = new Map<string, CalonUsulanBpjs>();
  for (const u of usulan) if (!perUsulan.has(u.nik)) perUsulan.set(u.nik, u);
  const perData = new Map<string, CalonDataBpjs[]>();
  const perId = new Map<number, CalonDataBpjs>();
  for (const d of data) {
    perId.set(d.id, d);
    const ada = perData.get(d.nik);
    if (ada) ada.push(d);
    else perData.set(d.nik, [d]);
  }
  const di2026 = nik2026 instanceof Set ? nik2026 : new Set(nik2026);
  const hitung = new Map<string, number>();
  for (const d of daftar) hitung.set(d.nik, (hitung.get(d.nik) || 0) + 1);
  // id penerima yang ditagih lewat NIK-nya sendiri: bila juga dikenali lewat cadangan id dari NIK lama -> kemungkinan tagihan ganda.
  const idLewatNik = new Set<number>();
  for (const d of daftar) for (const x of perData.get(d.nik) || []) idLewatNik.add(x.id);

  return daftar.map((d, i): BarisBpjs => {
    const dasar = {
      urutan: i + 1, nik: d.nik, namaBpjs: d.nama, kodePekerjaan: d.kode, paket: d.paket, bulanProgram: d.bulanProgram,
      iuranJht: d.jht, iuranJkk: d.jkk, iuranJkm: d.jkm, totalIuran: d.total, catatanBpjs: d.catatan,
      gandaDiBerkas: (hitung.get(d.nik) || 0) > 1,
    };
    const u = perUsulan.get(d.nik);
    const kandidat = perData.get(d.nik) || [];
    // Cadangan (plan 4.3 "lewat data_detail_id/NIK"): NIK di invoice ada di daftar usulan, tetapi NIK penerima di data 2027 sudah dikoreksi ->
    // dikenali lewat data_detail_id daftar usulan (baris itu harus masih ada di data tahun aktif).
    const lewatId = kandidat.length === 0 && u && u.dataDetailId !== null ? perId.get(u.dataDetailId) ?? null : null;
    const p = kandidat.length > 0 ? pilihData(kandidat, u?.dataDetailId ?? null) : lewatId;
    let keterangan = "";
    if (p && !dataLengkap(p)) { keterangan = "data penerima tidak lengkap (nama/layanan/status)"; }
    else if (p) {
      const dariUsulan = !!u && teks(u.nama) !== "" && teks(u.layanan) !== "";
      const nama = dariUsulan ? teks(u!.nama) : teks(p.nama);
      const aktif = statusAktif(p.status);
      // P6a(b): nonaktif sejak SEBELUM tanggal 1 bulan invoice (atau tanpa tanggal) = tidak dibayar; selebihnya dibayar.
      const dibayar = aktif || (p.tglStatus !== null && teks(p.tglStatus) >= awal);
      if (!dibayar) keterangan = `status di data 2027: ${teks(p.status)}${p.tglStatus ? " sejak " + p.tglStatus : " (tanpa tanggal)"}`;
      else if (!aktif) keterangan = `status di data 2027: ${teks(p.status)} sejak ${p.tglStatus} (masih dibayar: aktif pada awal bulan invoice)`;
      if (kandidat.length > 1) keterangan += (keterangan ? "; " : "") + "NIK ganda di data penerima";
      if (lewatId) keterangan += (keterangan ? "; " : "") + "NIK di data 2027 sudah berbeda (dikenali lewat daftar Pembayaran BPJS)" +
        (idLewatNik.has(lewatId.id) ? "; penerima yang sama JUGA ditagih dengan NIK barunya (periksa tagihan ganda)" : "");
      return {
        ...dasar,
        hasil: dariUsulan ? HASIL_DIUSULKAN : HASIL_TIDAK_DIUSULKAN,
        dibayar,
        tglStatus: aktif ? null : p.tglStatus,
        dataDetailId: p.id,
        nama,
        layanan: dariUsulan ? teks(u!.layanan) : teks(p.layanan),
        kecamatan: dariUsulan ? teks(u!.kecamatan) : teks(p.kecamatan),
        kelurahan: dariUsulan ? teks(u!.kelurahan) : teks(p.kelurahan),
        umur: Number.isFinite(Number(p.umur)) && p.umur !== null ? Math.trunc(Number(p.umur)) : (u && u.umur !== null ? Math.trunc(Number(u.umur)) : null),
        statusData: teks(p.status),
        namaBerbeda: rapikanNama(d.nama) !== "" && rapikanNama(d.nama) !== rapikanNama(nama),
        adaDi2026: false,
        keterangan,
      };
    } else if (u) {
      keterangan = "ada di daftar Pembayaran BPJS tetapi data penerimanya sudah tidak ada di data 2027";
    }
    const ada2026 = di2026.has(d.nik);
    return {
      ...dasar, hasil: HASIL_TIDAK_ADA, dibayar: false, tglStatus: null, dataDetailId: null, nama: "", layanan: "", kecamatan: "", kelurahan: "",
      umur: null, statusData: "", namaBerbeda: false, adaDi2026: ada2026,
      keterangan: keterangan || (ada2026 ? "tidak ada di data 2027 (ada di data 2026)" : "tidak ada di data 2027"),
    };
  });
}

const per = (baris: BarisBpjs[], f: (b: BarisBpjs) => boolean) => {
  let orang = 0, rupiah = 0;
  for (const b of baris) if (f(b)) { orang++; rupiah += b.totalIuran; }
  return { orang, rupiah };
};

/** Tanda BPJS selain "Usia" (Meninggal Dunia, Klaim, NPW, KUR): keterangan penting untuk pratinjau. */
const bertandaBpjs = (b: BarisBpjs) => b.catatanBpjs.split("; ").some((s) => s !== "" && !s.startsWith("Usia:"));

/** Ringkasan untuk pratinjau/daftar. `usulan` = daftar Pembayaran BPJS bulan itu; `usulanAda` = daftarnya sudah dibuat. */
export function ringkasanBpjs(baris: BarisBpjs[], usulan: CalonUsulanBpjs[], usulanAda: boolean) {
  const nikInvoice = new Set(baris.map((b) => b.nik));
  const tdkDitagih = usulan.filter((u) => !nikInvoice.has(u.nik));
  const tidakAda = per(baris, (b) => b.hasil === HASIL_TIDAK_ADA);
  const nonaktif = per(baris, (b) => b.hasil !== HASIL_TIDAK_ADA && !b.dibayar);
  const diusulkan = per(baris, (b) => b.hasil === HASIL_DIUSULKAN);
  const persen = baris.length === 0 ? 0 : Math.round((diusulkan.orang / baris.length) * 1000) / 10;
  return {
    jumlahBaris: baris.length,
    totalInvoice: per(baris, () => true),
    diusulkan,
    tidakDiusulkan: per(baris, (b) => b.hasil === HASIL_TIDAK_DIUSULKAN),
    tidakAda,
    dibayar: per(baris, (b) => b.dibayar),
    tidakDibayarkan: {
      orang: tidakAda.orang + nonaktif.orang,
      rupiah: tidakAda.rupiah + nonaktif.rupiah,
      tidakAda: { ...tidakAda, adaDi2026: baris.filter((b) => b.hasil === HASIL_TIDAK_ADA && b.adaDi2026).length },
      nonaktif,
    },
    usulanAda,
    usulanOrang: usulan.length,
    diusulkanTidakDitagih: { orang: tdkDitagih.length, rupiah: tdkDitagih.reduce((s, u) => s + u.jumlahPotongan, 0) },
    persenCocok: persen,
    kecocokanRendah: usulanAda && persen < BATAS_KECOCOKAN,
    bedaIuran: baris.filter((b) => b.totalIuran !== IURAN_STANDAR).length,
    bertandaBpjs: baris.filter(bertandaBpjs).length,
    gandaDiBerkas: baris.filter((b) => b.gandaDiBerkas).length,
    namaBerbeda: baris.filter((b) => b.namaBerbeda).length,
  };
}

export type RupiahOrang = { orang: number; rupiah: number };

/**
 * Rekap per layanan: usulan (daftar Pembayaran BPJS bulan itu, rupiah = potongan JKM+JKK) vs DIBAYAR (rupiah = Total Iuran invoice),
 * dicocokkan lewat NIK. `layananRinci` ('' = tanpa rincian, '*' = semua layanan) menambahkan daftar dua arah. `baris` = baris TERSIMPAN.
 */
export function rekapBpjs(baris: BarisBpjs[], usulan: CalonUsulanBpjs[], layananRinci = "") {
  const nikInvoice = new Set(baris.map((b) => b.nik));
  const u = new Map<string, CalonUsulanBpjs[]>();
  for (const x of usulan) {
    const l = rapikanLayananBpjs(x.layanan);
    if (!u.has(l)) u.set(l, []);
    u.get(l)!.push(x);
  }
  const bayar = new Map<string, BarisBpjs[]>();
  const ditagihTakDiusulkan = new Map<string, BarisBpjs[]>();
  for (const b of baris) {
    if (b.hasil === HASIL_TIDAK_ADA) continue;
    const l = rapikanLayananBpjs(b.layanan);
    if (b.dibayar) {
      if (!bayar.has(l)) bayar.set(l, []);
      bayar.get(l)!.push(b);
    }
    if (b.hasil === HASIL_TIDAK_DIUSULKAN) {
      if (!ditagihTakDiusulkan.has(l)) ditagihTakDiusulkan.set(l, []);
      ditagihTakDiusulkan.get(l)!.push(b);
    }
  }
  const nama = [...new Set([...u.keys(), ...bayar.keys(), ...ditagihTakDiusulkan.keys()])].sort();
  const rinci = rapikanLayananBpjs(layananRinci === "*" ? "" : layananRinci);
  const layanan = nama.map((l) => {
    const us = u.get(l) || [];
    const bs = bayar.get(l) || [];
    const takDitagih = us.filter((x) => !nikInvoice.has(x.nik));
    const usulanRp = us.reduce((s, x) => s + x.jumlahPotongan, 0);
    const bayarRp = bs.reduce((s, x) => s + x.totalIuran, 0);
    const tt = ditagihTakDiusulkan.get(l) || [];
    const tampil = layananRinci === "*" || (rinci !== "" && l === rinci);
    return {
      layanan: l,
      usulan: { orang: us.length, rupiah: usulanRp },
      dibayar: { orang: bs.length, rupiah: bayarRp },
      selisih: { orang: bs.length - us.length, rupiah: bayarRp - usulanRp },
      diusulkanTidakDitagih: takDitagih.length,
      ditagihTidakDiusulkan: tt.length,
      ...(tampil
        ? {
          daftarDiusulkanTidakDitagih: takDitagih.map((x) => ({ nik: x.nik, nama: x.nama, kecamatan: x.kecamatan, kelurahan: x.kelurahan, potongan: x.jumlahPotongan, statusSekarang: x.statusSekarang ?? "" })),
          daftarDitagihTidakDiusulkan: tt.map((x) => ({ nik: x.nik, nama: x.nama, kecamatan: x.kecamatan, kelurahan: x.kelurahan, umur: x.umur, statusData: x.statusData, totalIuran: x.totalIuran, dibayar: x.dibayar })),
        }
        : {}),
    };
  });
  const totalInvoice = per(baris, () => true);
  const tidakDibayarkan = per(baris, (b) => !b.dibayar);
  const dibayar = per(baris, (b) => b.dibayar);
  const potongan = usulan.reduce((s, x) => s + x.jumlahPotongan, 0);
  return {
    layanan,
    ringkas: {
      totalInvoice, tidakDibayarkan, dibayar,
      potongan: { orang: usulan.length, rupiah: potongan },
      selisih: dibayar.rupiah - potongan,
    },
  };
}
