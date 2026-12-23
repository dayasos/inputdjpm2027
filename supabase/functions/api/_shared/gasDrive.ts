// Pemanggil aksi ADMIN di microservice Google Drive (gas/Kode.gs: hapusBerkasDrive, hapusFolderDrive).
// Hanya Edge Function yang boleh memanggil ini -- setelah memverifikasi role UTAMA -- karena
// ADMIN_SECRET tidak pernah dikirim ke browser. GAS memindahkan ke Sampah Drive (bisa dipulihkan),
// bukan menghapus permanen.
//
// Env (supabase secrets set):
//   GAS_DRIVE_URL     = URL deployment web app GAS (https://script.google.com/macros/s/.../exec)
//   GAS_ADMIN_SECRET  = nilai yang sama dengan Script Property ADMIN_SECRET di Apps Script

export interface HasilGasDrive {
  sukses: boolean;
  pesan?: string;
  sudahTiada?: boolean;
  // Lapor Retur (simpanBerkasLaporRetur / buangBerkasLaporRetur) dan Lapor Kematian (simpanBerkasLaporKematian / buangBerkasLaporKematian)
  folderId?: string;
  link?: Record<string, string>;
  jumlah?: number;
}

// GAS normalnya menjawab dalam 5-8 dtk. Dijaga pendek supaya satu permintaan (dengan 2 percobaan,
// atau paket hapus massal) tetap selesai sebelum batas waktu klien 58 dtk.
const TIMEOUT_MS = 20_000;
const MAKS_PERCOBAAN = 2;
// Pesan GAS yang bersifat permanen: mengulang tidak akan mengubah hasilnya.
const PERMANEN = /ditolak|tidak valid|konfigurasi|bukan tautan|bukan folder|bukan berkas|terbuka untuk siapa saja/i;

function tidur(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function panggilGasAdmin(
  aksi: "hapusBerkasDrive" | "hapusFolderDrive",
  konteks: Record<string, unknown>,
): Promise<HasilGasDrive> {
  return panggilGas("GAS_DRIVE_URL", "GAS_ADMIN_SECRET", aksi, konteks);
}

// Cadangan data retur memakai proyek Apps Script TERSENDIRI (gas/cadangan-retur/Kode.gs), dengan alamat dan kata sandinya sendiri:
//   GAS_CADANGAN_URL, GAS_CADANGAN_SECRET (= Script Property RAHASIA di proyek itu).
export function panggilGasCadangan(konteks: { namaBerkas: string; dataBase64: string }): Promise<HasilGasDrive> {
  return panggilGas("GAS_CADANGAN_URL", "GAS_CADANGAN_SECRET", "simpanCadanganRetur", konteks);
}

// Berkas Lapor Retur (KTP + buku rekening) ke folder Drive PRIVAT lewat proyek Apps Script yang sama dengan cadangan retur
// (gas/cadangan-retur/Kode.gs). Dua berkas ±2 MB butuh waktu lebih lama dari aksi hapus: batas waktu 25 dtk, tetap < 58 dtk klien (2 percobaan).
export function panggilGasLaporRetur(
  aksi: "simpanBerkasLaporRetur" | "buangBerkasLaporRetur",
  konteks: Record<string, unknown>,
): Promise<HasilGasDrive> {
  return panggilGas("GAS_CADANGAN_URL", "GAS_CADANGAN_SECRET", aksi, konteks, 25_000);
}

// Dokumen Lapor Kematian & Tidak Aktif (satu berkas, maks. 2 MB) ke subfolder "LAPOR KEMATIAN" di folder induk Lapor Retur (K8),
// proyek Apps Script yang sama. Batas waktu sama dengan Lapor Retur.
export function panggilGasLaporKematian(
  aksi: "simpanBerkasLaporKematian" | "buangBerkasLaporKematian",
  konteks: Record<string, unknown>,
): Promise<HasilGasDrive> {
  return panggilGas("GAS_CADANGAN_URL", "GAS_CADANGAN_SECRET", aksi, konteks, 25_000);
}

async function panggilGas(envUrl: string, envSecret: string, aksi: string, konteks: Record<string, unknown>, timeoutMs: number = TIMEOUT_MS): Promise<HasilGasDrive> {
  const url = (Deno.env.get(envUrl) || "").trim();
  const secret = (Deno.env.get(envSecret) || "").trim();
  if (!url || !secret) {
    return { sukses: false, pesan: `Konfigurasi server belum lengkap (${envUrl}/${envSecret}).` };
  }

  let terakhir: HasilGasDrive = { sukses: false, pesan: "Tidak ada respons dari layanan Drive." };
  for (let i = 0; i < MAKS_PERCOBAAN; i++) {
    if (i > 0) await tidur(800 + Math.floor(Math.random() * 600));
    try {
      // GAS menjawab POST dengan 302 ke googleusercontent; fetch mengikutinya otomatis.
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: aksi, args: [secret, konteks] }),
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const teks = await res.text();
      let json: { result?: HasilGasDrive; sukses?: boolean; pesan?: string } | null = null;
      try {
        json = JSON.parse(teks);
      } catch (_e) { /* bukan JSON: halaman error Google */ }
      if (!json) {
        terakhir = { sukses: false, pesan: "Respons layanan Drive tidak valid." };
        continue;
      }
      const hasil = (json.result || json) as HasilGasDrive;
      if (hasil.sukses) return hasil;
      terakhir = { sukses: false, pesan: hasil.pesan || json.pesan || "Layanan Drive menolak permintaan." };
      if (PERMANEN.test(terakhir.pesan || "")) return terakhir;
    } catch (e) {
      terakhir = { sukses: false, pesan: "Gagal menghubungi layanan Drive: " + (e instanceof Error ? e.message : String(e)) };
    }
  }
  return terakhir;
}
