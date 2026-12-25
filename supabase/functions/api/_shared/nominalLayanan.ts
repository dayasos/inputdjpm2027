// Satu-satunya sumber rumus kompensasi per layanan. Dipakai Pembayaran (domains/pembayaran.ts) DAN Proses Retur (domains/prosesRetur.ts)
// supaya angka yang diserahkan ke bendahara tidak pernah berbeda dengan daftar pembayaran.
// Port 1:1 formula kompensasi & potongan JKM/JKK dari distribusiDataLayanan() Kode.gs.

export function hitungKompensasi(layananUpper: string, umur: number): { kotor: number; jkm: number; jkk: number; diterima: number } {
  let kotor: number;
  if (layananUpper === "BILAL JENAZAH") kotor = umur < 65 ? 416800 : 400000;
  else if (layananUpper === "GURU MAGHRIB MENGAJI") kotor = umur < 65 ? 616800 : 600000;
  else if (layananUpper === "PENGGALI KUBUR") kotor = umur < 65 ? 366800 : 350000;
  else kotor = umur < 65 ? 316800 : 300000;

  // Iuran BPJS Ketenagakerjaan (peserta Bukan Penerima Upah): JKK = 1% x upah 1.000.000 = 10.000; JKM = 6.800 tetap. Sama dengan invoice
  // BPJS TK (Iuran JKK 10.000, Iuran JKM 6.800). Sebelum 2026-12-25 nilainya TERTUKAR (warisan Kode.gs lama); jumlahnya tetap 16.800.
  const jkm = umur < 65 ? 6800 : 0;
  const jkk = umur < 65 ? 10000 : 0;
  return { kotor, jkm, jkk, diterima: kotor - (jkm + jkk) };
}

/**
 * Jumlah yang DITERIMA penerima per layanan (kotor dikurangi JKM/JKK). Nilainya sama untuk semua umur
 * (<65: kotor - 16.800; >=65: tanpa potongan), jadi tidak perlu umur: Bilal 400.000, Guru Maghrib Mengaji 600.000, Penggali Kubur 350.000, lainnya 300.000.
 */
export function nominalDiterimaPerLayanan(layanan: unknown): number {
  const l = String(layanan ?? "").trim().toUpperCase();
  const muda = hitungKompensasi(l, 30).diterima;
  const tua = hitungKompensasi(l, 70).diterima;
  if (muda !== tua) throw new Error("Rumus kompensasi tidak konsisten antar umur: periksa _shared/nominalLayanan.ts");
  return tua;
}
