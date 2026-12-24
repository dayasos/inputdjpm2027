// Nama acuan Pembayaran DJPM / Realisasi (pedoman user 2026-12-24): NAMA PADA REKENING, spasi dirapikan.
// Dipakai hanya bila berisi minimal satu HURUF -- di produksi ada nama rekening yang berisi angka (nomor rekening
// salah ketik ke kolom nama); itu tidak boleh sampai ke daftar bank. Selain itu -> null: pemanggil memakai nama penerima.
export function namaPadaRekening(namaRekening: unknown): string | null {
  const rapi = String(namaRekening ?? "").replace(/\s+/g, " ").trim();
  return /\p{L}/u.test(rapi) ? rapi : null;
}
