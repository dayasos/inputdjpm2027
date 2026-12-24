import { sql } from "../_shared/db.ts";
import { wajibSesi } from "../_shared/sesi.ts";
import type { DataSesi } from "../_shared/sesi.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { resolveInstansiPengguna } from "../_shared/akses.ts";
import { buatPenyaringAkses, BULAN } from "../_shared/penyaringAkses.ts";
import { panggilGasLaporRetur } from "../_shared/gasDrive.ts";
import { formatTanggalWaktuWIB } from "../_shared/tanggal.ts";
import { namaPadaRekening } from "../_shared/namaRekening.ts";

// ---------------------------------------------------------------------------
// Lapor Retur (tab di Retur & Kematian). Rencana: plans/plan-lapor-retur.md (Tahap 3). Tabel: migrasi 20261222120000_lapor_retur.sql.
// Petugas melaporkan penerima yang masuk Data Retur bulan N (hasil Import Excel, COCOK) agar rekeningnya diperbaiki, lengkap dengan Foto KTP
// dan Foto Buku Rekening (Google Drive lewat GAS "Cadangan Retur DJPM", privat).
//
// Aturan yang dijaga di SERVER (layar hanya kenyamanan):
//  * Peran: Admin Utama, Kecamatan, dan akun Kemenag. MUI TIDAK (datanya dilaporkan akun Kecamatan wilayah tugas); VERIFIKATOR ditolak
//    juga oleh gerbang daftar-putih di index.ts (lapisan kedua di sini).
//  * Hanya penerima dalam hak akses akun (penyaring yang SAMA dengan Lihat Data). NIK di luar akses dijawab tanpa nama.
//  * NIK harus ada di Data Retur bulan yang dipilih (hasil COCOK). Isian otomatis diambil ulang dari database, bukan dari kiriman browser.
//  * Satu laporan aktif per NIK per bulan (indeks unik di database; di sini pesan yang ramah).
// ---------------------------------------------------------------------------

const PESAN_TOLAK = "Lapor Retur hanya untuk Admin Utama, akun Kecamatan, dan akun Kemenag.";
const PESAN_GALAT = "Terjadi kesalahan saat memproses Lapor Retur. Silakan coba lagi.";
const PESAN_BULAN = "Bulan retur tidak valid.";
const PESAN_PERNAH_DIPROSES = "Laporan ini pernah diproses Admin Utama sehingga tidak dapat dibatalkan. Bila perlu diubah, hubungi Admin Utama.";
const PESAN_NIK = "NIK harus 16 digit angka. Bila NIK di data penerima tidak 16 digit, perbaiki data penerima lebih dahulu.";

/** Daftar tetap jenis perbaikan (K3). `rekeningBaru` = isian Rekening Baru wajib (K10). Layar membaca daftar ini dari getKonteksLaporRetur. */
export const JENIS_PERBAIKAN: ReadonlyArray<{ kode: string; rekeningBaru: boolean }> = [
  { kode: "REKENING SALAH", rekeningBaru: true },
  { kode: "GANTI NOMOR REKENING", rekeningBaru: true },
  { kode: "DORMAN ATAU AKTIVASI REKENING", rekeningBaru: false },
  { kode: "NAMA PADA REKENING SALAH", rekeningBaru: false },
];

const BATAS_NAMA = 100;
const BATAS_KETERANGAN = 500;
const BATAS_ALASAN = 200;
const MAKS_BYTE_BERKAS = 2 * 1024 * 1024;                              // sama dengan gas/cadangan-retur/Kode.gs
const MAKS_BASE64_BERKAS = Math.ceil(MAKS_BYTE_BERKAS / 3) * 4 + 8;
const NAMA_BERKAS = ["KTP", "BUKU_REKENING"] as const;
const TIPE_BERKAS = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);

class GalatLapor extends Error {}

/** Catat galat TANPA isi baris: "detail" galat Postgres (mis. "Failing row contains (...)") memuat NIK, nama, dan rekening penerima. */
function catatGalat(konteks: string, e: unknown) {
  const x = (e && typeof e === "object" ? e : {}) as { name?: unknown; code?: unknown; message?: unknown };
  console.error("laporRetur." + konteks, String(x.name ?? ""), String(x.code ?? ""), String(x.message ?? e).slice(0, 300));
}

function galat(konteks: string, e: unknown) {
  if (e instanceof GalatLapor) return { sukses: false, pesan: e.message };
  catatGalat(konteks, e);
  return { sukses: false, pesan: PESAN_GALAT };
}

const bulanSah = (v: unknown): string => {
  const b = String(v ?? "").toUpperCase().trim();
  return (BULAN as readonly string[]).includes(b) ? b : "";
};
// NIK wajib berupa TEKS: angka 16 digit (JSON number) melebihi batas presisi JavaScript (2^53) sehingga digitnya berubah diam-diam
// (mis. 9990000000000001 terbaca 9990000000000000) dan bisa menunjuk penerima LAIN. Bukan teks = dianggap kosong (ditolak).
const nikBersih = (v: unknown): string => (typeof v === "string" ? v.replace(/[^0-9]/g, "") : "");
const teks = (v: unknown, maks: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, maks);
const teksBesar = (v: unknown, maks: number): string => teks(v, maks).toUpperCase();
const t = (v: unknown): string => (v == null ? "" : String(v));
/** Nama acuan penerima di Lapor Retur = NAMA PADA REKENING data penerima (pedoman user 2026-12-24); kosong/tanpa huruf -> nama penerima. */
const namaAcuan = (p: Record<string, unknown>): string => namaPadaRekening(p.nama_rekening) ?? t(p.nama);

/** Penanda "aktif" yang SAMA dengan modul Pembayaran (upper(status) like '%AKTIF%' and not like '%TIDAK%'); status kosong = tidak aktif. */
const statusAktif = (status: unknown): boolean => {
  const s = String(status ?? "").toUpperCase();
  return s.includes("AKTIF") && !s.includes("TIDAK");
};

type Pelapor = { sesi: DataSesi; utama: boolean };

/** Peran yang boleh: Admin Utama, Kecamatan, Kemenag. Bentuk balikan: {pelapor} bila sah, {galat} siap dikembalikan bila tidak. */
async function wajibPelapor(token: string): Promise<{ pelapor: Pelapor } | { galat: { sukses: false; pesan: string } }> {
  let sesi: DataSesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { galat: { sukses: false, pesan: e instanceof Error ? e.message : String(e) } };
  }
  let instansiPengguna;
  try {
    ({ instansiPengguna } = await resolveInstansiPengguna(sesi.role));
  } catch (e) {
    catatGalat("peran", e);
    return { galat: { sukses: false, pesan: PESAN_GALAT } };
  }
  if (instansiPengguna !== "SUPERADMIN" && instansiPengguna !== "KECAMATAN" && instansiPengguna !== "KEMENAG") {
    return { galat: { sukses: false, pesan: PESAN_TOLAK } };
  }
  return { pelapor: { sesi, utama: instansiPengguna === "SUPERADMIN" } };
}

async function bulanSudahDiimpor(b: string): Promise<boolean> {
  const r = await sql`select 1 from retur_bulan where tahun = ${TAHUN_AKTIF} and bulan = ${b}`;
  return r.length > 0;
}

type Kelayakan =
  | { ok: false; kode: "DI_LUAR_AKSES" | "BUKAN_DATA_RETUR" | "SUDAH_DILAPORKAN" | "TIDAK_AKTIF"; pesan: string; nama?: string; bulanLain?: string[] }
  // deno-lint-ignore no-explicit-any
  | { ok: true; penerima: Record<string, any>; retur: { nomorRekening: string; namaRekeningBank: string } };

/**
 * Satu sumber kebenaran untuk "boleh dilaporkan atau tidak" (dipakai periksaNikLaporRetur DAN simpanLaporRetur):
 * NIK harus ada di data penerima tahun aktif DAN dalam akses akun; harus COCOK di Data Retur bulan itu; belum punya laporan aktif;
 * dan penerimanya masih berstatus AKTIF (keputusan user 2026-12-22: penerima TIDAK AKTIF, mis. sudah dilaporkan meninggal, ditolak).
 */
// deno-lint-ignore no-explicit-any
async function periksaKelayakan(boleh: (b: Record<string, any>) => boolean, b: string, n: string): Promise<Kelayakan> {
  const d = await sql`
    select id, nik, nama, nama_rekening, layanan, kecamatan, kelurahan, tempat_tugas, no_kontak, status
    from data_detail where tahun = ${TAHUN_AKTIF} and nik = ${n} order by id limit 1
  `;
  // Di luar akses = dijawab sama seperti tidak terdaftar, TANPA nama (tidak membocorkan penerima wilayah lain).
  if (d.length === 0 || !boleh(d[0])) {
    return { ok: false, kode: "DI_LUAR_AKSES", pesan: `NIK ${n} tidak terdaftar sebagai penerima dalam wilayah/akses Anda.` };
  }
  const p = d[0];
  const r = await sql`
    select r.nomor_rekening, r.nama_rekening_bank
    from retur_bulan h join retur_bulan_baris r on r.retur_bulan_id = h.id
    where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil_cocok = 'COCOK' and r.nik = ${n}
    order by r.no limit 1
  `;
  if (r.length === 0) {
    const lain = await sql`
      select distinct h.bulan
      from retur_bulan h join retur_bulan_baris r on r.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan <> ${b} and r.hasil_cocok = 'COCOK' and r.nik = ${n}
    `;
    const bulanLain = lain.map((x: Record<string, unknown>) => String(x.bulan)).sort((x: string, y: string) => BULAN.indexOf(x as never) - BULAN.indexOf(y as never));
    const tambahan = bulanLain.length > 0 ? ` (terdapat di Data Retur bulan ${bulanLain.join(", ")})` : "";
    return { ok: false, kode: "BUKAN_DATA_RETUR", nama: namaAcuan(p), bulanLain, pesan: `NIK ${n} Atas Nama ${namaAcuan(p)} tidak termasuk sebagai Data Retur${tambahan}.` };
  }
  const l = await sql`
    select nama_pelapor, dibuat_at from lapor_retur
    where tahun = ${TAHUN_AKTIF} and bulan = ${b} and nik = ${n} and status <> 'DIBATALKAN' limit 1
  `;
  if (l.length > 0) {
    return {
      ok: false, kode: "SUDAH_DILAPORKAN", nama: namaAcuan(p),
      pesan: `NIK ${n} Atas Nama ${namaAcuan(p)} sudah dilaporkan pada ${formatTanggalWaktuWIB(l[0].dibuat_at)} oleh ${t(l[0].nama_pelapor)}.`,
    };
  }
  // Sesudah pemeriksaan "sudah dilaporkan": laporan lama milik penerima yang kemudian menjadi TIDAK AKTIF tetap terbaca sebagai sudah dilaporkan.
  if (!statusAktif(p.status)) {
    const st = t(p.status).trim() || "TIDAK AKTIF";
    return { ok: false, kode: "TIDAK_AKTIF", nama: namaAcuan(p), pesan: `NIK ${n} Atas Nama ${namaAcuan(p)} berstatus ${st} sehingga tidak dapat dilaporkan retur.` };
  }
  return { ok: true, penerima: p, retur: { nomorRekening: t(r[0].nomor_rekening), namaRekeningBank: t(r[0].nama_rekening_bank) } };
}

const isianDari = (k: Extract<Kelayakan, { ok: true }>) => ({
  nik: t(k.penerima.nik),
  nama: namaAcuan(k.penerima),                 // NAMA PADA REKENING (tampil utama)
  namaPenerima: t(k.penerima.nama),            // nama penerima/KTP (keterangan kecil di formulir; nama folder Drive)
  layanan: t(k.penerima.layanan),
  kecamatan: t(k.penerima.kecamatan),
  kelurahan: t(k.penerima.kelurahan),
  noKontak: t(k.penerima.no_kontak),
  rekeningLama: k.retur.nomorRekening,
  namaRekeningBank: k.retur.namaRekeningBank,
});

/** Bahan layar: bulan yang sudah di-import, daftar jenis perbaikan, dan profil pelapor. Hanya membaca. */
export async function getKonteksLaporRetur(token: string) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses.pelapor;
  try {
    const rows = await sql`
      select h.bulan, (count(*) filter (where b.hasil_cocok = 'COCOK'))::int as cocok
      from retur_bulan h left join retur_bulan_baris b on b.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF}
      group by h.id
    `;
    const bulan = rows
      .map((r: Record<string, unknown>) => ({ bulan: String(r.bulan), cocok: Number(r.cocok) }))
      .sort((x: { bulan: string }, y: { bulan: string }) => BULAN.indexOf(x.bulan as never) - BULAN.indexOf(y.bulan as never));
    const p = await sql`select nama_lengkap, jabatan, nomor_hp from akun where id = ${sesi.akunId}`;
    return {
      sukses: true,
      tahun: TAHUN_AKTIF,
      bulan,
      jenisPerbaikan: JENIS_PERBAIKAN.map((j) => ({ kode: j.kode, rekeningBaru: j.rekeningBaru })),
      profil: { nama: t(p[0]?.nama_lengkap), jabatan: t(p[0]?.jabatan), noHp: t(p[0]?.nomor_hp) },
    };
  } catch (e) {
    return galat("konteks", e);
  }
}

/** Baris Data Retur (COCOK) bulan itu yang masuk hak akses akun, lengkap dengan status laporannya. */
export async function daftarReturWilayahSaya(token: string, bulan: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    if (!(await bulanSudahDiimpor(b))) return { sukses: false, pesan: `Data retur bulan ${b} belum diimpor.` };
    const boleh = await buatPenyaringAkses(akses.pelapor.sesi);
    // Isi penerima dibaca dari data_detail SAAT INI (bukan salinan saat import), sehingga wilayah/akses selalu mutakhir.
    const rows = await sql`
      select r.no, r.nik, r.nomor_rekening, r.nama_rekening_bank,
             d.nama, d.nama_rekening, d.layanan, d.kecamatan, d.kelurahan, d.tempat_tugas, d.no_kontak, d.status
      from retur_bulan h
      join retur_bulan_baris r on r.retur_bulan_id = h.id and r.hasil_cocok = 'COCOK'
      join lateral (
        select nama, nama_rekening, layanan, kecamatan, kelurahan, tempat_tugas, no_kontak, status
        from data_detail where tahun = ${TAHUN_AKTIF} and nik = r.nik order by id limit 1
      ) d on true
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b}
      order by r.no
    `;
    const laporan = await sql`
      select id, nik, status, nama_pelapor, dibuat_at from lapor_retur
      where tahun = ${TAHUN_AKTIF} and bulan = ${b} and status <> 'DIBATALKAN'
    `;
    const petaLaporan = new Map<string, Record<string, unknown>>();
    for (const l of laporan) petaLaporan.set(String(l.nik), l);
    const baris = rows.filter((r: Record<string, unknown>) => boleh(r)).map((r: Record<string, unknown>) => {
      const l = petaLaporan.get(String(r.nik));
      return {
        no: Number(r.no),
        nik: t(r.nik),
        nikValid: /^[0-9]{16}$/.test(t(r.nik)),
        nama: namaAcuan(r),
        namaPenerima: t(r.nama),
        layanan: t(r.layanan),
        kecamatan: t(r.kecamatan),
        kelurahan: t(r.kelurahan),
        rekeningLama: t(r.nomor_rekening),
        namaRekeningBank: t(r.nama_rekening_bank),
        noKontak: t(r.no_kontak),
        statusPenerima: t(r.status),
        aktif: statusAktif(r.status),     // layar: tombol Laporkan dimatikan bila tidak aktif (server tetap menolak)
        laporan: l ? { id: Number(l.id), status: String(l.status), pelapor: t(l.nama_pelapor), tanggal: formatTanggalWaktuWIB(l.dibuat_at as Date) } : null,
      };
    });
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: b, baris,
      ringkasan: { jumlah: baris.length, sudahDilaporkan: baris.filter((x: { laporan: unknown }) => x.laporan).length },
    };
  } catch (e) {
    return galat("daftar", e);
  }
}

/** Jalan pintas "Cari NIK": tabel keputusan (plan bagian 3 langkah 3). Tidak menulis apa pun. */
export async function periksaNikLaporRetur(token: string, bulan: unknown, nik: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  const n = nikBersih(nik);
  if (n.length !== 16) return { sukses: false, pesan: "NIK harus 16 digit angka." };
  try {
    if (!(await bulanSudahDiimpor(b))) return { sukses: false, pesan: `Data retur bulan ${b} belum diimpor.` };
    const k = await periksaKelayakan(await buatPenyaringAkses(akses.pelapor.sesi), b, n);
    if (!k.ok) return { sukses: true, boleh: false, kode: k.kode, pesan: k.pesan, nama: k.nama, bulanLain: k.bulanLain };
    return { sukses: true, boleh: true, bulan: b, isian: isianDari(k) };
  } catch (e) {
    return galat("periksa", e);
  }
}

/** Validasi isian pelapor, dipakai laporan baru DAN perbarui laporan (satu aturan). Melempar GalatLapor dengan pesan siap tampil. */
function validasiIsian(x: Record<string, unknown>) {
  const jenis = JENIS_PERBAIKAN.find((j) => j.kode === String(x.jenisPerbaikan ?? "").toUpperCase().trim());
  if (!jenis) throw new GalatLapor("Jenis perbaikan tidak valid.");
  const namaPadaRekening = teksBesar(x.namaPadaRekening, BATAS_NAMA);
  if (!namaPadaRekening) throw new GalatLapor("Nama pada rekening wajib diisi.");
  const namaPelapor = teksBesar(x.namaPelapor, BATAS_NAMA);
  if (!namaPelapor) throw new GalatLapor("Nama pelapor wajib diisi.");
  let rekeningBaru = "";
  if (jenis.rekeningBaru) {
    rekeningBaru = String(x.rekeningBaru ?? "").replace(/\s+/g, "");
    if (!/^[0-9]{14}$/.test(rekeningBaru)) throw new GalatLapor("Rekening baru harus 14 digit angka.");
  }
  const noKontak = String(x.noKontak ?? "").replace(/[^0-9+]/g, "").slice(0, 20);
  return { jenis, namaPadaRekening, namaPelapor, rekeningBaru, noKontak };
}

type Berkas = { mimeType: string; dataBase64: string };

function periksaBerkas(berkas: unknown): Record<(typeof NAMA_BERKAS)[number], Berkas> {
  const b = (berkas && typeof berkas === "object" ? berkas : {}) as Record<string, unknown>;
  const kunci = Object.keys(b).sort().join(",");
  if (kunci !== [...NAMA_BERKAS].sort().join(",")) throw new GalatLapor("Foto KTP dan Foto Buku Rekening wajib diunggah.");
  const hasil = {} as Record<(typeof NAMA_BERKAS)[number], Berkas>;
  for (const nama of NAMA_BERKAS) {
    const x = (b[nama] && typeof b[nama] === "object" ? b[nama] : {}) as Record<string, unknown>;
    const label = nama === "KTP" ? "Foto KTP" : "Foto Buku Rekening";
    const mime = String(x.mimeType ?? "").toLowerCase().trim();
    const data = x.dataBase64;
    if (!TIPE_BERKAS.has(mime)) throw new GalatLapor(`${label}: tipe berkas tidak valid. Gunakan JPG, PNG, WEBP, HEIC, atau PDF.`);
    if (typeof data !== "string" || data.length === 0) throw new GalatLapor(`${label} wajib diunggah.`);
    if (data.length > MAKS_BASE64_BERKAS) throw new GalatLapor(`${label}: ukuran berkas melebihi 2 MB.`);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new GalatLapor(`${label}: isi berkas tidak valid.`);
    hasil[nama] = { mimeType: mime, dataBase64: data };
  }
  return hasil;
}

/**
 * Pesan untuk petugas saat Drive gagal. Hanya pesan tentang ISI BERKAS (mis. berkas JPG yang sebenarnya bukan gambar) yang diteruskan,
 * karena petugas bisa memperbaikinya. Pesan lain (konfigurasi server, folder terbuka untuk umum, galat Drive) berisi hal teknis: diganti
 * pesan umum dan dicatat di log untuk Admin.
 */
function pesanGagalDrive(pesan: unknown): string {
  const p = String(pesan ?? "");
  if (/^(Isi berkas|Berkas) (KTP|BUKU_REKENING) /.test(p)) {
    return p.replace("BUKU_REKENING", "Foto Buku Rekening").replace("KTP", "Foto KTP");
  }
  console.error("laporRetur.simpan: Drive gagal:", p.slice(0, 300));
  return "Berkas gagal disimpan ke Drive. Silakan coba lagi; bila terus gagal, hubungi Admin Utama.";
}

const kodeBerkasBaru = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();

/**
 * Simpan satu laporan. Urutan (plan 6.1) agar tidak ada data setengah jadi: validasi -> periksa ulang di server -> berkas ke Drive (GAS)
 * -> insert laporan + log dalam satu transaksi. Bila insert gagal, berkas yang baru terkirim dibuang kembali. Tidak di-retry otomatis.
 */
export async function simpanLaporRetur(token: string, isian: unknown, berkas: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses.pelapor;
  const x = (isian && typeof isian === "object" ? isian : {}) as Record<string, unknown>;
  const b = bulanSah(x.bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  const n = nikBersih(x.nik);
  if (n.length !== 16) return { sukses: false, pesan: PESAN_NIK };
  let kodeBerkas = "";
  let folderId = "";
  try {
    // 1. Validasi isian
    const { jenis, namaPadaRekening, namaPelapor, rekeningBaru, noKontak } = validasiIsian(x);
    // 2. Validasi berkas (tipe, ukuran, bentuk base64; isi berkas diperiksa ulang oleh GAS)
    const fotoSah = periksaBerkas(berkas);
    // 3. Periksa ulang di server (jangan percaya layar)
    if (!(await bulanSudahDiimpor(b))) throw new GalatLapor(`Data retur bulan ${b} belum diimpor.`);
    const k = await periksaKelayakan(await buatPenyaringAkses(sesi), b, n);
    if (!k.ok) throw new GalatLapor(k.pesan);
    // 4. Isian otomatis diambil dari database, bukan dari kiriman browser
    const oto = isianDari(k);
    if (rekeningBaru && rekeningBaru === oto.rekeningLama.replace(/\s+/g, "")) throw new GalatLapor("Rekening baru sama dengan rekening lama.");
    // 5. Berkas ke Drive
    kodeBerkas = kodeBerkasBaru();
    const gas = await panggilGasLaporRetur("simpanBerkasLaporRetur", {
      bulan: b, kecamatan: oto.kecamatan, nama: oto.namaPenerima, nik: n, kode: kodeBerkas, berkas: fotoSah,   // folder Drive tetap nama penerima (isi folder = KTP)
    });
    if (!gas.sukses || !gas.folderId || !gas.link?.KTP || !gas.link?.BUKU_REKENING) {
      kodeBerkas = "";   // tidak ada berkas yang perlu dibuang (GAS sendiri membersihkan bila gagal di tengah)
      throw new GalatLapor(pesanGagalDrive(gas.pesan));
    }
    folderId = String(gas.folderId);
    // 6. Satu transaksi: laporan + log
    // deno-lint-ignore no-explicit-any
    const dibuat = await sql.begin(async (trx: any) => {
      const baru = await trx`
        insert into lapor_retur (
          tahun, bulan, nik, data_detail_id, nama_penerima, nama_rekening, layanan, kecamatan, kelurahan, rekening_lama, nama_rekening_bank,
          jenis_perbaikan, rekening_baru, nama_pada_rekening, no_kontak, keterangan, nama_pelapor, jabatan_pelapor,
          pelapor_akun_id, pelapor_username, pelapor_role, folder_drive_id, kode_berkas, berkas_ktp_url, berkas_buku_url, status
        ) values (
          ${TAHUN_AKTIF}, ${b}, ${n}, ${Number(k.penerima.id)}, ${oto.namaPenerima}, ${oto.nama}, ${oto.layanan}, ${oto.kecamatan}, ${oto.kelurahan}, ${oto.rekeningLama}, ${oto.namaRekeningBank},
          ${jenis.kode}, ${rekeningBaru}, ${namaPadaRekening}, ${noKontak || oto.noKontak}, ${teks(x.keterangan, BATAS_KETERANGAN)}, ${namaPelapor}, ${teksBesar(x.jabatanPelapor, BATAS_NAMA)},
          ${sesi.akunId}, ${sesi.username}, ${sesi.role}, ${folderId}, ${kodeBerkas}, ${gas.link.KTP}, ${gas.link.BUKU_REKENING}, 'DIUSULKAN'
        ) returning id
      `;
      await trx`
        insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
        values (${baru[0].id}, ${sesi.akunId}, ${sesi.username}, 'LAPOR', ${jenis.kode})
      `;
      return Number(baru[0].id);
    });
    console.log(`laporRetur.simpan: id=${dibuat} bulan=${b} jenis=${jenis.kode} oleh ${sesi.username}`);
    return { sukses: true, id: dibuat, pesan: `Laporan retur untuk ${oto.nama} tersimpan.` };
  } catch (e) {
    // Berkas sudah terkirim ke Drive tetapi laporan tidak jadi tersimpan: buang agar tidak ada berkas yatim.
    if (kodeBerkas && folderId) {
      try {
        const buang = await panggilGasLaporRetur("buangBerkasLaporRetur", { folderId, kode: kodeBerkas });
        if (!buang.sukses) console.error("laporRetur.simpan: berkas yatim gagal dibuang", folderId, kodeBerkas, buang.pesan);
      } catch (e2) {
        catatGalat("simpan: berkas yatim gagal dibuang " + folderId + " " + kodeBerkas, e2);
      }
      // Kiriman ganda yang berbarengan: indeks unik menolak yang kedua.
      if (/lapor_retur_aktif_uniq/.test(String(e)) || (e as { code?: string })?.code === "23505") {
        return { sukses: false, pesan: `NIK ${n} sudah dilaporkan untuk bulan ${b}.` };
      }
    }
    return galat("simpan", e);
  }
}

/** Laporan dalam akses akun (Admin Utama: semua) untuk satu bulan; laporan milik akun sendiri selalu terlihat. */
export async function daftarLaporReturSaya(token: string, bulan: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const rows = await sql`
      select l.id, l.nik, l.nama_penerima, l.nama_rekening, l.layanan, l.kecamatan, l.kelurahan, l.rekening_lama, l.jenis_perbaikan, l.rekening_baru,
             l.nama_pada_rekening, l.no_kontak, l.keterangan, l.nama_pelapor, l.jabatan_pelapor, l.pelapor_akun_id, l.status,
             l.berkas_ktp_url, l.berkas_buku_url, l.dibuat_at, l.nama_rekening_bank, l.perbaikan_ke, l.kendala, l.catatan_admin, l.status_at,
             coalesce(d.tempat_tugas, '') as tempat_tugas,
             (l.perbaikan_id is not null or exists (select 1 from retur_perbaikan_baris pb where pb.laporan_id = l.id)) as pernah_diproses
      from lapor_retur l
      left join lateral (
        select tempat_tugas from data_detail where tahun = ${TAHUN_AKTIF} and nik = l.nik order by id limit 1
      ) d on true
      where l.tahun = ${TAHUN_AKTIF} and l.bulan = ${b}
      order by l.dibuat_at desc, l.id desc
    `;
    const boleh = utama ? () => true : await buatPenyaringAkses(sesi);
    const daftar = rows
      .filter((r: Record<string, unknown>) => utama || String(r.pelapor_akun_id ?? "") === sesi.akunId || boleh(r))
      .map((r: Record<string, unknown>) => {
        const milikSaya = String(r.pelapor_akun_id ?? "") === sesi.akunId;
        return {
          id: Number(r.id),
          nik: t(r.nik),
          nama: t(r.nama_rekening),             // potret NAMA PADA REKENING saat lapor
          namaPenerima: t(r.nama_penerima),
          layanan: t(r.layanan),
          kecamatan: t(r.kecamatan),
          kelurahan: t(r.kelurahan),
          rekeningLama: t(r.rekening_lama),
          jenisPerbaikan: t(r.jenis_perbaikan),
          rekeningBaru: t(r.rekening_baru),
          namaPadaRekening: t(r.nama_pada_rekening),
          noKontak: t(r.no_kontak),
          keterangan: t(r.keterangan),
          pelapor: t(r.nama_pelapor),
          jabatanPelapor: t(r.jabatan_pelapor),
          status: String(r.status),
          tanggal: formatTanggalWaktuWIB(r.dibuat_at as Date),
          berkasKtp: t(r.berkas_ktp_url),
          berkasBuku: t(r.berkas_buku_url),
          namaRekeningBank: t(r.nama_rekening_bank),
          perbaikanKe: r.perbaikan_ke == null ? null : Number(r.perbaikan_ke),
          kendala: t(r.kendala),
          catatanAdmin: t(r.catatan_admin),
          statusAt: r.status_at ? formatTanggalWaktuWIB(r.status_at as Date) : "",
          milikSaya,
          // Laporan yang pernah diproses (mis. KENDALA -> Perbarui -> DIUSULKAN lagi) tidak boleh dibatalkan: rekening penerima mungkin sudah diubah prosesnya.
          bolehBatal: String(r.status) === "DIUSULKAN" && r.pernah_diproses !== true && (utama || milikSaya),
          bolehPerbarui: String(r.status) === "KENDALA" && (utama || milikSaya),
        };
      });
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, daftar };
  } catch (e) {
    return galat("daftarLaporan", e);
  }
}

/** Batalkan laporan (K7): hanya pelapor atau Admin Utama, hanya selama status DIUSULKAN. Berkas di Drive dibuang ke Sampah. */
export async function batalkanLaporRetur(token: string, id: unknown, alasan: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  const idLaporan = /^[0-9]{1,15}$/.test(String(id ?? "").trim()) ? Number(String(id).trim()) : 0;
  if (!idLaporan) return { sukses: false, pesan: "Laporan tidak valid." };
  try {
    const l = await sql`
      select l.id, l.status, l.pelapor_akun_id, l.folder_drive_id, l.kode_berkas,
             (l.perbaikan_id is not null or exists (select 1 from retur_perbaikan_baris pb where pb.laporan_id = l.id)) as pernah_diproses
      from lapor_retur l where l.id = ${idLaporan} and l.tahun = ${TAHUN_AKTIF}
    `;
    if (l.length === 0) return { sukses: false, pesan: "Laporan tidak ditemukan." };
    const milikSaya = String(l[0].pelapor_akun_id ?? "") === sesi.akunId;
    if (!utama && !milikSaya) return { sukses: false, pesan: "Hanya pelapor atau Admin Utama yang dapat membatalkan laporan ini." };
    if (String(l[0].status) !== "DIUSULKAN") {
      return { sukses: false, pesan: "Laporan ini sudah diproses sehingga tidak dapat dibatalkan." };
    }
    // Laporan yang PERNAH diproses (KENDALA -> Perbarui -> DIUSULKAN lagi) tidak boleh dibatalkan: rekening penerima mungkin sudah diubah oleh proses
    // sebelumnya, dan laporan itu tercatat di daftar beku gelombang. Admin Utama tetap dapat menyelesaikannya lewat Proses Retur.
    if (l[0].pernah_diproses === true) {
      return { sukses: false, pesan: PESAN_PERNAH_DIPROSES };
    }
    // Pembatalan dijaga status (dan "belum pernah diproses") di klausa WHERE: bila admin sempat memprosesnya di antara pemeriksaan dan penulisan,
    // tidak ada yang berubah.
    // deno-lint-ignore no-explicit-any
    const jadi = await sql.begin(async (trx: any) => {
      const u = await trx`
        update lapor_retur l set status = 'DIBATALKAN', diubah_at = now()
        where l.id = ${idLaporan} and l.status = 'DIUSULKAN' and l.perbaikan_id is null
          and not exists (select 1 from retur_perbaikan_baris pb where pb.laporan_id = l.id)
        returning l.id
      `;
      if (u.length === 0) return false;
      await trx`
        insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
        values (${idLaporan}, ${sesi.akunId}, ${sesi.username}, 'BATAL', ${teks(alasan, BATAS_ALASAN)})
      `;
      return true;
    });
    if (!jadi) return { sukses: false, pesan: "Laporan ini sudah diproses sehingga tidak dapat dibatalkan." };
    console.log(`laporRetur.batal: id=${idLaporan} oleh ${sesi.username}`);
    // Pembatalan sudah sah di database; kegagalan membuang berkas tidak membatalkannya (hanya dicatat dan diberitahukan).
    let berkasTerbuang = true;
    try {
      const buang = await panggilGasLaporRetur("buangBerkasLaporRetur", { folderId: String(l[0].folder_drive_id), kode: String(l[0].kode_berkas) });
      berkasTerbuang = !!buang.sukses;
      if (!buang.sukses) console.error("laporRetur.batal: berkas gagal dibuang", idLaporan, buang.pesan);
    } catch (e2) {
      berkasTerbuang = false;
      catatGalat("batal: berkas gagal dibuang " + idLaporan, e2);
    }
    return {
      sukses: true,
      pesan: berkasTerbuang ? "Laporan dibatalkan." : "Laporan dibatalkan. Berkasnya di Drive belum terhapus; Admin Utama dapat menghapusnya secara manual.",
    };
  } catch (e) {
    return galat("batal", e);
  }
}

/**
 * Perbarui laporan berstatus KENDALA (K10, plans/plan-proses-retur.md). Hanya pelapor aslinya atau Admin Utama. Isian divalidasi dengan aturan yang sama
 * dengan laporan baru; berkas BOLEH dibiarkan (kosong) atau diganti KEDUA-duanya. Hasil: status kembali DIUSULKAN, alasan kendala dikosongkan (riwayatnya
 * tetap di log dan di daftar beku gelombang), tautan ke gelombang lama TETAP (dipakai Proses ulang untuk mengenali rekening hasil proses sebelumnya).
 * Berkas lama dibuang ke Sampah hanya SESUDAH pembaruan tersimpan; bila pembaruan gagal, berkas baru yang sudah terkirim dibuang kembali.
 */
export async function perbaruiLaporRetur(token: string, id: unknown, isian: unknown, berkas: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  const idLaporan = /^[0-9]{1,15}$/.test(String(id ?? "").trim()) ? Number(String(id).trim()) : 0;
  if (!idLaporan) return { sukses: false, pesan: "Laporan tidak valid." };
  const x = (isian && typeof isian === "object" ? isian : {}) as Record<string, unknown>;
  let kodeBaru = "";
  let folderBaru = "";
  try {
    const l = await sql`
      select id, bulan, nik, status, pelapor_akun_id, nama_penerima, kecamatan, rekening_lama, no_kontak, folder_drive_id, kode_berkas
      from lapor_retur where id = ${idLaporan} and tahun = ${TAHUN_AKTIF}
    `;
    if (l.length === 0) throw new GalatLapor("Laporan tidak ditemukan.");
    const lama = l[0];
    const milikSaya = String(lama.pelapor_akun_id ?? "") === sesi.akunId;
    if (!utama && !milikSaya) throw new GalatLapor("Hanya pelapor atau Admin Utama yang dapat memperbarui laporan ini.");
    if (String(lama.status) !== "KENDALA") throw new GalatLapor("Hanya laporan berstatus KENDALA yang dapat diperbarui.");
    const b = String(lama.bulan);
    const n = String(lama.nik);
    const v = validasiIsian(x);
    // Berkas opsional (null/kosong = pakai yang lama), tetapi bila ada harus lengkap dua-duanya.
    const adaBerkas = berkas != null && !(typeof berkas === "object" && Object.keys(berkas as object).length === 0);
    const fotoSah = adaBerkas ? periksaBerkas(berkas) : null;
    // Periksa ulang di server: penerima masih dalam akses (Admin Utama: semua) dan NIK masih COCOK di Data Retur bulan itu.
    const d = await sql`
      select id, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas, no_kontak, status
      from data_detail where tahun = ${TAHUN_AKTIF} and nik = ${n} order by id limit 1
    `;
    const boleh = utama ? () => true : await buatPenyaringAkses(sesi);
    if (d.length === 0 || !boleh(d[0])) throw new GalatLapor("Penerima tidak lagi berada dalam wilayah/akses Anda.");
    const r = await sql`
      select 1 from retur_bulan h join retur_bulan_baris r on r.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil_cocok = 'COCOK' and r.nik = ${n} limit 1
    `;
    if (r.length === 0) throw new GalatLapor(`NIK tidak lagi tercantum sebagai Data Retur bulan ${b}.`);
    if (v.rekeningBaru && v.rekeningBaru === t(lama.rekening_lama).replace(/\s+/g, "")) throw new GalatLapor("Rekening baru sama dengan rekening lama.");

    let linkKtp: string | null = null;
    let linkBuku: string | null = null;
    if (fotoSah) {
      kodeBaru = kodeBerkasBaru();
      const gas = await panggilGasLaporRetur("simpanBerkasLaporRetur", {
        bulan: b, kecamatan: t(lama.kecamatan), nama: t(lama.nama_penerima), nik: n, kode: kodeBaru, berkas: fotoSah,
      });
      if (!gas.sukses || !gas.folderId || !gas.link?.KTP || !gas.link?.BUKU_REKENING) {
        kodeBaru = "";   // GAS sendiri membersihkan bila gagal di tengah
        throw new GalatLapor(pesanGagalDrive(gas.pesan));
      }
      folderBaru = String(gas.folderId);
      linkKtp = String(gas.link.KTP);
      linkBuku = String(gas.link.BUKU_REKENING);
    }
    // deno-lint-ignore no-explicit-any
    const jadi = await sql.begin(async (trx: any) => {
      // Dijaga status di klausa WHERE: bila admin sempat memproses ulang / pelapor lain membatalkan, tidak ada yang berubah.
      const u = await trx`
        update lapor_retur set
          jenis_perbaikan = ${v.jenis.kode}, rekening_baru = ${v.rekeningBaru}, nama_pada_rekening = ${v.namaPadaRekening},
          no_kontak = ${v.noKontak || t(lama.no_kontak)}, keterangan = ${teks(x.keterangan, BATAS_KETERANGAN)},
          nama_pelapor = ${v.namaPelapor}, jabatan_pelapor = ${teksBesar(x.jabatanPelapor, BATAS_NAMA)},
          folder_drive_id = coalesce(${folderBaru || null}, folder_drive_id), kode_berkas = coalesce(${kodeBaru || null}, kode_berkas),
          berkas_ktp_url = coalesce(${linkKtp}, berkas_ktp_url), berkas_buku_url = coalesce(${linkBuku}, berkas_buku_url),
          status = 'DIUSULKAN', kendala = '', catatan_admin = '', status_oleh = ${sesi.username}, status_at = now(), diubah_at = now()
        where id = ${idLaporan} and status = 'KENDALA' returning id
      `;
      if (u.length === 0) return false;
      await trx`
        insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
        values (${idLaporan}, ${sesi.akunId}, ${sesi.username}, 'PERBARUI', ${v.jenis.kode + (fotoSah ? "; berkas diganti" : "")})
      `;
      return true;
    });
    if (!jadi) throw new GalatLapor("Laporan ini sudah berubah (diproses ulang atau dibatalkan). Muat ulang daftar lalu periksa statusnya.");
    console.log(`laporRetur.perbarui: id=${idLaporan} bulan=${b} jenis=${v.jenis.kode} berkasDiganti=${!!fotoSah} oleh ${sesi.username}`);
    // Pembaruan sudah sah di database; berkas lama dibuang sesudahnya. Gagal membuang tidak membatalkan pembaruan (hanya diberitahukan).
    let lamaTerbuang = true;
    if (fotoSah) {
      kodeBaru = ""; folderBaru = "";   // berkas baru sudah dipakai: jangan dibuang oleh blok catch
      try {
        const buang = await panggilGasLaporRetur("buangBerkasLaporRetur", { folderId: String(lama.folder_drive_id), kode: String(lama.kode_berkas) });
        lamaTerbuang = !!buang.sukses;
        if (!buang.sukses) console.error("laporRetur.perbarui: berkas lama gagal dibuang", idLaporan, buang.pesan);
      } catch (e2) {
        lamaTerbuang = false;
        catatGalat("perbarui: berkas lama gagal dibuang " + idLaporan, e2);
      }
    }
    return {
      sukses: true,
      pesan: "Laporan diperbarui dan kembali berstatus DIUSULKAN." + (lamaTerbuang ? "" : " Berkas lama di Drive belum terhapus; Admin Utama dapat menghapusnya secara manual."),
    };
  } catch (e) {
    // Berkas baru sudah terkirim ke Drive tetapi pembaruan tidak jadi tersimpan: buang agar tidak ada berkas yatim.
    if (kodeBaru && folderBaru) {
      try {
        const buang = await panggilGasLaporRetur("buangBerkasLaporRetur", { folderId: folderBaru, kode: kodeBaru });
        if (!buang.sukses) console.error("laporRetur.perbarui: berkas yatim gagal dibuang", folderBaru, kodeBaru, buang.pesan);
      } catch (e2) {
        catatGalat("perbarui: berkas yatim gagal dibuang " + folderBaru + " " + kodeBaru, e2);
      }
    }
    return galat("perbarui", e);
  }
}
