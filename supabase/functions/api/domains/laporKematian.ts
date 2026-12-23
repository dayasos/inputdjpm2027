import { sql } from "../_shared/db.ts";
import { wajibSesi } from "../_shared/sesi.ts";
import type { DataSesi } from "../_shared/sesi.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { resolveInstansiPengguna } from "../_shared/akses.ts";
import { buatPenyaringAkses, BULAN } from "../_shared/penyaringAkses.ts";
import { panggilGasLaporKematian } from "../_shared/gasDrive.ts";
import { formatTanggalWaktuWIB } from "../_shared/tanggal.ts";

// ---------------------------------------------------------------------------
// Lapor Kematian & Tidak Aktif (tab ke-3 di Retur & Kematian). Rencana: plans/plan-lapor-kematian.md (Tahap 1).
// Tabel: status_penerima_laporan (riwayat; satu baris per kejadian) + migrasi 20261223120000_lapor_kematian.sql.
// Pengganti domains/statusPenerima.ts (aksi lama status*; dicabut dari router -- celah T-2: menerima tautan Drive apa pun dari browser
// dan dapat dipanggil akun MUI).
//
// Aturan yang dijaga di SERVER (layar hanya kenyamanan):
//  * Peran: Admin Utama, Kecamatan, Kemenag (K2). MUI dan VERIFIKATOR tidak (VERIFIKATOR juga ditolak gerbang daftar-putih index.ts).
//  * Hanya penerima tahun aktif dalam hak akses akun (penyaring yang SAMA dengan Lihat Data). NIK di luar akses dijawab tanpa nama.
//  * Status dari ref_status_laporan; dua status khusus hanya Admin Utama (K3). Tanggal kejadian tidak boleh di masa depan (WIB) (K4).
//  * Dokumen pendukung wajib, satu berkas, maks. 2 MB, DIUNGGAH LEWAT SERVER ke Drive privat (K5, K8) -- bukan tautan dari browser.
//  * Penerima yang sudah tidak aktif ditolak (K7). Mengubah/mengembalikan status = Admin Utama lewat "Aktifkan Kembali" (K6).
//  * Laporan + perubahan data_detail.status/tgl_status dalam SATU transaksi, baris data_detail dikunci (dua petugas tidak saling menimpa).
// ---------------------------------------------------------------------------

const PESAN_TOLAK = "Lapor Kematian & Tidak Aktif hanya untuk Admin Utama, akun Kecamatan, dan akun Kemenag.";
const PESAN_GALAT = "Terjadi kesalahan saat memproses Lapor Kematian & Tidak Aktif. Silakan coba lagi.";
const PESAN_NIK = "NIK harus 16 digit angka.";

const BATAS_NAMA = 100;
const BATAS_KETERANGAN = 500;
const MIN_KETERANGAN_LAINNYA = 5;
const MIN_ALASAN_AKTIFKAN = 10;
const MAKS_BYTE_BERKAS = 2 * 1024 * 1024;                              // sama dengan gas/cadangan-retur/Kode.gs
const MAKS_BASE64_BERKAS = Math.ceil(MAKS_BYTE_BERKAS / 3) * 4 + 8;
// K5: JPG/PNG/PDF saja (lebih sempit dari Lapor Retur: HEIC/WEBP tidak bisa dibuka semua perangkat Admin; foto dari kamera dikonversi
// ke JPG oleh layar saat dikecilkan).
const TIPE_BERKAS = new Set(["image/jpeg", "image/jpg", "image/png", "application/pdf"]);
const STATUS_WAJIB_KETERANGAN = new Set(["LAINNYA"]);
// Daftar laporan: penyaringan akses dilakukan di kode SESUDAH kueri; batas tarik besar agar baris milik pemanggil tidak tergeser keluar.
const BATAS_TAMPIL = 2000;
const BATAS_TARIK = 20000;

class GalatLapor extends Error {}

/** Catat galat TANPA isi baris: "detail" galat Postgres memuat NIK dan nama penerima. */
function catatGalat(konteks: string, e: unknown) {
  const x = (e && typeof e === "object" ? e : {}) as { name?: unknown; code?: unknown; message?: unknown };
  console.error("laporKematian." + konteks, String(x.name ?? ""), String(x.code ?? ""), String(x.message ?? e).slice(0, 300));
}

function galat(konteks: string, e: unknown) {
  if (e instanceof GalatLapor) return { sukses: false, pesan: e.message };
  catatGalat(konteks, e);
  return { sukses: false, pesan: PESAN_GALAT };
}

// NIK wajib TEKS: angka 16 digit sebagai JSON number melebihi presisi JavaScript (2^53) dan digitnya berubah diam-diam.
const nikBersih = (v: unknown): string => (typeof v === "string" ? v.replace(/[^0-9]/g, "") : "");
const teks = (v: unknown, maks: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, maks);
const teksBesar = (v: unknown, maks: number): string => teks(v, maks).toUpperCase();
const t = (v: unknown): string => (v == null ? "" : String(v));

/** Penanda "aktif" yang SAMA dengan modul Pembayaran (upper(status) like '%AKTIF%' and not like '%TIDAK%'). */
export const statusAktif = (status: unknown): boolean => {
  const s = String(status ?? "").toUpperCase();
  return s.includes("AKTIF") && !s.includes("TIDAK");
};

/** Tanggal hari ini menurut WIB (UTC+7), "yyyy-mm-dd". */
const hariIniWIB = (): string => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** "yyyy-mm-dd" yang benar-benar ada, tidak sebelum 2000, dan tidak melewati hari ini (WIB). */
function tanggalSah(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  if (s < "2000-01-01" || s > hariIniWIB()) return null;
  return s;
}

const keDDMMYYYY = (s: string): string => (s.length === 10 ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : s);

type Pelapor = { sesi: DataSesi; utama: boolean };

/** Peran yang boleh: Admin Utama, Kecamatan, Kemenag. */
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

type Kelayakan =
  | { ok: false; kode: "DI_LUAR_AKSES" | "TIDAK_AKTIF"; pesan: string; nama?: string }
  // deno-lint-ignore no-explicit-any
  | { ok: true; penerima: Record<string, any> };

/**
 * Satu sumber kebenaran "boleh dilaporkan atau tidak" (periksaNik DAN simpan): NIK ada di data penerima tahun aktif, dalam akses akun,
 * dan masih AKTIF (K7). Penerima yang sudah tidak aktif dijawab dengan laporan terakhirnya bila ada.
 */
// deno-lint-ignore no-explicit-any
async function periksaKelayakan(boleh: (b: Record<string, any>) => boolean, n: string): Promise<Kelayakan> {
  const d = await sql`
    select id, penerima_id, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas, status
    from data_detail where tahun = ${TAHUN_AKTIF} and nik = ${n} order by id limit 1
  `;
  if (d.length === 0 || !boleh(d[0])) {
    return { ok: false, kode: "DI_LUAR_AKSES", pesan: `NIK ${n} tidak terdaftar sebagai penerima tahun ${TAHUN_AKTIF} atau berada di luar akses Anda.` };
  }
  const p = d[0];
  if (!statusAktif(p.status)) {
    const st = t(p.status).trim() || "TIDAK AKTIF";
    const l = await sql`
      select jenis, status_laporan, to_char(tanggal, 'YYYY-MM-DD') as tanggal, nama_pelapor
      from status_penerima_laporan
      where tahun = ${TAHUN_AKTIF} and penerima_id = ${Number(p.penerima_id)}
      order by id desc limit 1
    `;
    const dariLaporan = l.length > 0 && t(l[0].jenis) === "NONAKTIF" && t(l[0].status_laporan) === st;
    const rinci = dariLaporan ? ` sejak ${keDDMMYYYY(t(l[0].tanggal))} (dilaporkan oleh ${t(l[0].nama_pelapor)})` : "";
    return {
      ok: false, kode: "TIDAK_AKTIF", nama: t(p.nama),
      pesan: `NIK ${n} Atas Nama ${t(p.nama)} sudah berstatus ${st}${rinci}. Hubungi Admin Utama bila keliru.`,
    };
  }
  return { ok: true, penerima: p };
}

const ringkasPenerima = (p: Record<string, unknown>) => ({
  nik: t(p.nik), nama: t(p.nama), layanan: t(p.layanan), kecamatan: t(p.kecamatan), kelurahan: t(p.kelurahan),
  tempatTugas: t(p.tempat_tugas), status: t(p.status),
});

async function pilihanStatus(utama: boolean) {
  const rows = await sql`select kode, khusus_utama from ref_status_laporan order by urutan`;
  return rows
    .filter((r: Record<string, unknown>) => (utama || !r.khusus_utama) && !statusAktif(r.kode))
    .map((r: Record<string, unknown>) => ({ kode: t(r.kode), khususUtama: !!r.khusus_utama, wajibKeterangan: STATUS_WAJIB_KETERANGAN.has(t(r.kode)) }));
}

/** Bahan layar: pilihan status (khusus Admin Utama disaring), profil pelapor, hari ini (batas tanggal). Hanya membaca. */
export async function getKonteksLaporKematian(token: string) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  try {
    const p = await sql`select nama_lengkap, jabatan from akun where id = ${sesi.akunId}`;
    return {
      sukses: true,
      tahun: TAHUN_AKTIF,
      utama,
      hariIni: hariIniWIB(),
      status: await pilihanStatus(utama),
      profil: { nama: t(p[0]?.nama_lengkap), jabatan: t(p[0]?.jabatan) },
    };
  } catch (e) {
    return galat("konteks", e);
  }
}

/** "Cari NIK": boleh dilaporkan atau tidak (tabel pesan plan 6.3). Tidak menulis apa pun. */
export async function periksaNikLaporKematian(token: string, nik: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const n = nikBersih(nik);
  if (n.length !== 16) return { sukses: false, pesan: PESAN_NIK };
  try {
    const k = await periksaKelayakan(await buatPenyaringAkses(akses.pelapor.sesi), n);
    if (!k.ok) return { sukses: true, boleh: false, kode: k.kode, pesan: k.pesan, nama: k.nama };
    return { sukses: true, boleh: true, penerima: ringkasPenerima(k.penerima) };
  } catch (e) {
    return galat("periksa", e);
  }
}

type Berkas = { mimeType: string; dataBase64: string };

function periksaBerkas(berkas: unknown): Berkas {
  const x = (berkas && typeof berkas === "object" ? berkas : {}) as Record<string, unknown>;
  const mime = String(x.mimeType ?? "").toLowerCase().trim();
  const data = x.dataBase64;
  if (typeof data !== "string" || data.length === 0) throw new GalatLapor("Dokumen pendukung wajib diunggah.");
  if (!TIPE_BERKAS.has(mime)) throw new GalatLapor("Dokumen pendukung: tipe berkas tidak valid. Gunakan JPG, PNG, atau PDF.");
  if (data.length > MAKS_BASE64_BERKAS) throw new GalatLapor("Dokumen pendukung: ukuran berkas melebihi 2 MB.");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new GalatLapor("Dokumen pendukung: isi berkas tidak valid.");
  return { mimeType: mime, dataBase64: data };
}

/** Pesan Drive untuk petugas: hanya pesan tentang ISI BERKAS yang diteruskan; selebihnya pesan umum + log untuk Admin. */
function pesanGagalDrive(pesan: unknown): string {
  const p = String(pesan ?? "");
  if (/^(Isi berkas|Berkas) DOKUMEN /.test(p)) return p.replace("DOKUMEN", "Dokumen pendukung");
  console.error("laporKematian.simpan: Drive gagal:", p.slice(0, 300));
  return "Dokumen gagal disimpan ke Drive. Silakan coba lagi; bila terus gagal, hubungi Admin Utama.";
}

const kodeBerkasBaru = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();

/** Dua daftar pembayaran BPJS TK terbaru (lintas tahun), seperti Retur lama (cekPembayaranBPJSKematian). */
async function cekPembayaranBpjs(n: string): Promise<{ ditemukan: boolean; bulan: string; tahun: number }> {
  // Tabel kecil (maks. 12 baris per tahun): diurutkan di sini (bulan berupa teks "JANUARI".."DESEMBER").
  const semua = await sql`select id, tahun, bulan from pembayaran_batch where jenis = 'BPJS'`;
  const batch = semua
    .sort((a: Record<string, unknown>, b: Record<string, unknown>) =>
      Number(b.tahun) - Number(a.tahun) || BULAN.indexOf(t(b.bulan) as never) - BULAN.indexOf(t(a.bulan) as never))
    .slice(0, 2);
  for (const b of batch) {
    const ada = await sql`select 1 from pembayaran_baris where batch_id = ${b.id} and nik = ${n} limit 1`;
    if (ada.length > 0) return { ditemukan: true, bulan: t(b.bulan), tahun: Number(b.tahun) };
  }
  return { ditemukan: false, bulan: "", tahun: 0 };
}

/**
 * Info sesudah laporan tersimpan (plan 6.4). Hanya membaca; kegagalannya tidak membatalkan laporan.
 *  * bpjs        : status MENINGGAL dan NIK ada di 2 daftar BPJS TK terbaru -> layar menampilkan syarat klaim JKM (K12).
 *  * returAktif  : bulan-bulan Lapor Retur yang masih DIUSULKAN untuk NIK ini.
 *  * pembayaran  : (Admin Utama saja) daftar pembayaran tahun aktif yang SUDAH memuat penerima ini, untuk bulan kejadian dan sesudahnya
 *                  -- daftar itu tidak berubah sendiri (K9); Admin Utama memutuskan untuk membuat ulang.
 */
async function infoSesudahLapor(n: string, status: string, tanggal: string, utama: boolean) {
  const info: { bpjs: { ditemukan: boolean; bulan: string; tahun: number } | null; returAktif: string[]; pembayaran: { bulan: string; jenis: string }[] } =
    { bpjs: null, returAktif: [], pembayaran: [] };
  try {
    if (status.includes("MENINGGAL")) info.bpjs = await cekPembayaranBpjs(n);
    const r = await sql`select distinct bulan from lapor_retur where tahun = ${TAHUN_AKTIF} and nik = ${n} and status = 'DIUSULKAN'`;
    info.returAktif = r.map((x: Record<string, unknown>) => t(x.bulan)).sort((a: string, b: string) => BULAN.indexOf(a as never) - BULAN.indexOf(b as never));
    if (utama) {
      const thn = Number(tanggal.slice(0, 4));
      const dariBulan = thn < TAHUN_AKTIF ? 0 : Number(tanggal.slice(5, 7)) - 1;
      const b = await sql`
        select bt.bulan, bt.jenis from pembayaran_batch bt
        where bt.tahun = ${TAHUN_AKTIF} and exists (select 1 from pembayaran_baris x where x.batch_id = bt.id and x.nik = ${n})
      `;
      info.pembayaran = b
        .map((x: Record<string, unknown>) => ({ bulan: t(x.bulan), jenis: t(x.jenis) }))
        .filter((x: { bulan: string }) => BULAN.indexOf(x.bulan as never) >= dariBulan)
        .sort((a: { bulan: string; jenis: string }, c: { bulan: string; jenis: string }) =>
          BULAN.indexOf(a.bulan as never) - BULAN.indexOf(c.bulan as never) || a.jenis.localeCompare(c.jenis));
    }
  } catch (e) {
    catatGalat("info", e);
  }
  return info;
}

/**
 * Simpan satu laporan dan ubah status penerima. Urutan (plan 8.1): validasi -> periksa ulang di server -> dokumen ke Drive (GAS) ->
 * SATU transaksi (kunci baris data_detail, periksa ulang masih AKTIF, catat riwayat, ubah status/tgl_status). Bila transaksi gagal atau
 * ditolak, dokumen yang baru terkirim dibuang kembali. Tidak di-retry otomatis.
 */
export async function simpanLaporKematian(token: string, isian: unknown, berkas: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  const x = (isian && typeof isian === "object" ? isian : {}) as Record<string, unknown>;
  const n = nikBersih(x.nik);
  if (n.length !== 16) return { sukses: false, pesan: PESAN_NIK };
  let kodeBerkas = "";
  let folderId = "";
  try {
    // 1. Validasi isian
    const status = teksBesar(x.status, 80);
    if (!status) throw new GalatLapor("Status laporan wajib dipilih.");
    const ref = await sql`select kode, khusus_utama from ref_status_laporan where kode = ${status}`;
    if (ref.length === 0 || statusAktif(status)) throw new GalatLapor("Status laporan tidak dikenal.");
    if (ref[0].khusus_utama && !utama) throw new GalatLapor("Status ini hanya dapat dipilih oleh Admin Utama.");
    const tanggal = tanggalSah(x.tanggal);
    if (!tanggal) throw new GalatLapor("Tanggal kejadian tidak valid (tidak boleh melewati hari ini atau sebelum tahun 2000).");
    const keterangan = teks(x.keterangan, BATAS_KETERANGAN);
    if (STATUS_WAJIB_KETERANGAN.has(status) && keterangan.length < MIN_KETERANGAN_LAINNYA) {
      throw new GalatLapor(`Keterangan wajib diisi untuk status ${status} (minimal ${MIN_KETERANGAN_LAINNYA} karakter).`);
    }
    const namaPelapor = teksBesar(x.namaPelapor, BATAS_NAMA);
    if (namaPelapor.length < 2) throw new GalatLapor("Nama pelapor wajib diisi.");
    const jabatan = teksBesar(x.jabatanPelapor, BATAS_NAMA);
    if (jabatan.length < 2) throw new GalatLapor("Jabatan pelapor wajib diisi.");
    // 2. Validasi berkas (isi berkas diperiksa ulang oleh GAS)
    const dokumen = periksaBerkas(berkas);
    // 3. Periksa ulang di server SEBELUM mengunggah apa pun
    const boleh = await buatPenyaringAkses(sesi);
    const k = await periksaKelayakan(boleh, n);
    if (!k.ok) throw new GalatLapor(k.pesan);
    const p = k.penerima;
    // 4. Dokumen ke Drive
    kodeBerkas = kodeBerkasBaru();
    const gas = await panggilGasLaporKematian("simpanBerkasLaporKematian", {
      kecamatan: t(p.kecamatan), nama: t(p.nama), nik: n, kode: kodeBerkas, berkas: { DOKUMEN: dokumen },
    });
    if (!gas.sukses || !gas.folderId || !gas.link?.DOKUMEN) {
      kodeBerkas = "";   // GAS sendiri membersihkan bila gagal di tengah
      throw new GalatLapor(pesanGagalDrive(gas.pesan));
    }
    folderId = String(gas.folderId);
    // 5. Satu transaksi
    // deno-lint-ignore no-explicit-any
    const id = await sql.begin(async (trx: any) => {
      const rows = await trx`
        select id, penerima_id, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas, status
        from data_detail where tahun = ${TAHUN_AKTIF} and id = ${Number(p.id)} for update
      `;
      const r = rows[0];
      // Diperiksa ulang SESUDAH baris dikunci: bisa saja baru dilaporkan petugas lain, NIK dikoreksi, atau wilayahnya berubah.
      if (!r || t(r.nik) !== n || !boleh(r)) throw new GalatLapor("Data penerima berubah saat laporan dikirim. Periksa NIK lagi.");
      if (!statusAktif(r.status)) {
        throw new GalatLapor(`NIK ${n} Atas Nama ${t(r.nama)} sudah berstatus ${t(r.status).trim() || "TIDAK AKTIF"}. Hubungi Admin Utama bila keliru.`);
      }
      const lap = await trx`
        insert into status_penerima_laporan (
          tahun, data_detail_id, penerima_id, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas,
          jenis, status_laporan, status_sebelum, tanggal, detail, url_dokumen, nama_pelapor, jabatan,
          dibuat_oleh_akun_id, pelapor_username, pelapor_role, kode_berkas, folder_drive_id
        ) values (
          ${TAHUN_AKTIF}, ${Number(r.id)}, ${Number(r.penerima_id)}, ${n}, ${t(r.nama)}, ${t(r.layanan)}, ${t(r.kecamatan)}, ${t(r.kelurahan)}, ${t(r.tempat_tugas)},
          'NONAKTIF', ${status}, ${t(r.status)}, ${tanggal}::date, ${keterangan || null}, ${gas.link!.DOKUMEN}, ${namaPelapor}, ${jabatan},
          ${sesi.akunId}, ${sesi.username}, ${sesi.role}, ${kodeBerkas}, ${folderId}
        ) returning id
      `;
      // tgl_status = tanggal kejadian pukul 00.00 WIB (K4; sama dengan Retur lama).
      await trx`
        update data_detail set status = ${status},
          tgl_status = (${tanggal}::date)::timestamp at time zone 'Asia/Jakarta',
          diperbarui_at = now()
        where id = ${Number(r.id)} and tahun = ${TAHUN_AKTIF}
      `;
      return Number(lap[0].id);
    });
    // Sudah tersimpan: dokumen kini milik laporan ini dan TIDAK boleh dibuang oleh catch di bawah, apa pun yang terjadi sesudah ini.
    kodeBerkas = "";
    folderId = "";
    console.log(`laporKematian.simpan: id=${id} status=${status} oleh ${sesi.username}`);
    return {
      sukses: true, id,
      pesan: `Status ${t(p.nama)} diubah menjadi ${status} (tanggal ${keDDMMYYYY(tanggal)}).`,
      info: await infoSesudahLapor(n, status, tanggal, utama),
    };
  } catch (e) {
    // Dokumen sudah terkirim ke Drive tetapi laporan tidak jadi tersimpan: buang agar tidak ada berkas yatim.
    if (kodeBerkas && folderId) {
      try {
        const buang = await panggilGasLaporKematian("buangBerkasLaporKematian", { folderId, kode: kodeBerkas });
        if (!buang.sukses) console.error("laporKematian.simpan: berkas yatim gagal dibuang", folderId, kodeBerkas, buang.pesan);
      } catch (e2) {
        catatGalat("simpan: berkas yatim gagal dibuang " + folderId + " " + kodeBerkas, e2);
      }
    }
    return galat("simpan", e);
  }
}

/**
 * Riwayat laporan tahun aktif (terbaru dulu). Admin Utama: semua + tautan dokumen + tombol Aktifkan Kembali. Lainnya: sesuai hak akses
 * (salinan wilayah saat lapor) + laporan milik sendiri, TANPA tautan dokumen.
 */
export async function daftarLaporKematian(token: string, kata?: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  try {
    const q0 = teks(kata, 60);
    const q = q0.length >= 3 ? q0 : "";   // pencarian minimal 3 huruf; kosong = semua
    const pola = `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
    const rows = await sql`
      select l.id, l.penerima_id, l.nik, l.nama, l.layanan, l.kecamatan, l.kelurahan, l.tempat_tugas, l.jenis, l.status_laporan,
             l.status_sebelum, to_char(l.tanggal, 'YYYY-MM-DD') as tanggal, l.detail, l.url_dokumen, l.nama_pelapor, l.jabatan,
             l.dibuat_oleh_akun_id, l.dibuat_at, d.status as status_kini
      from status_penerima_laporan l
      left join data_detail d on d.tahun = l.tahun and d.penerima_id = l.penerima_id
      where l.tahun = ${TAHUN_AKTIF}
        and (${q} = '' or l.nik = ${q} or l.nama ilike ${pola})
      order by l.id desc
      limit ${BATAS_TARIK}
    `;
    const boleh = utama ? () => true : await buatPenyaringAkses(sesi);
    // Laporan terakhir per penerima (urutan sudah terbaru dulu): hanya itu yang boleh diaktifkan kembali.
    const terakhir = new Set<string>();
    const sudahLihat = new Set<string>();
    for (const r of rows) {
      const kunci = t(r.penerima_id);
      if (kunci && !sudahLihat.has(kunci)) { sudahLihat.add(kunci); terakhir.add(t(r.id)); }
    }
    const terlihat = rows.filter((r: Record<string, unknown>) => utama || t(r.dibuat_oleh_akun_id) === sesi.akunId || boleh(r));
    const daftar = terlihat
      .slice(0, BATAS_TAMPIL)
      .map((r: Record<string, unknown>) => ({
        id: Number(r.id),
        nik: t(r.nik),
        nama: t(r.nama),
        layanan: t(r.layanan),
        kecamatan: t(r.kecamatan),
        kelurahan: t(r.kelurahan),
        jenis: t(r.jenis),
        status: t(r.status_laporan),
        statusSebelum: t(r.status_sebelum),
        statusKini: t(r.status_kini),
        tanggal: keDDMMYYYY(t(r.tanggal)),
        keterangan: t(r.detail),
        pelapor: t(r.nama_pelapor),
        jabatan: t(r.jabatan),
        dicatat: formatTanggalWaktuWIB(r.dibuat_at as Date),
        dokumen: utama ? t(r.url_dokumen) : "",
        bolehAktifkan: utama && t(r.jenis) === "NONAKTIF" && terakhir.has(t(r.id)) && r.status_kini != null && !statusAktif(r.status_kini),
      }));
    // terpotong: daftar (dan Excel yang disusun layar dari daftar ini) tidak memuat semua laporan -> layar meminta memakai pencarian.
    return { sukses: true, tahun: TAHUN_AKTIF, daftar, terpotong: rows.length >= BATAS_TARIK || terlihat.length > BATAS_TAMPIL };
  } catch (e) {
    return galat("daftar", e);
  }
}

/**
 * Aktifkan Kembali (K6): KHUSUS Admin Utama, alasan wajib, hanya dari laporan NONAKTIF TERAKHIR penerima itu.
 * "Terakhir" di SELURUH modul ini (dan tambalan T-1 di dataDetail.ts) = id terbesar per (tahun, penerima_id), BUKAN dibuat_at: dibuat_at = now() =
 * waktu MULAI transaksi, sedangkan id diambil saat INSERT, sesudah baris data_detail penerima itu dikunci -> urutan id = urutan sebenarnya.
 */
export async function aktifkanKembaliPenerima(token: string, id: unknown, alasan: unknown) {
  const akses = await wajibPelapor(token);
  if ("galat" in akses) return akses.galat;
  const { sesi, utama } = akses.pelapor;
  if (!utama) return { sukses: false, pesan: "Aktifkan Kembali hanya untuk Admin Utama." };
  const idLaporan = /^[0-9]{1,15}$/.test(String(id ?? "").trim()) ? Number(String(id).trim()) : 0;
  if (!idLaporan) return { sukses: false, pesan: "Laporan tidak valid." };
  const a = teks(alasan, BATAS_KETERANGAN);
  if (a.length < MIN_ALASAN_AKTIFKAN) return { sukses: false, pesan: `Alasan wajib diisi (minimal ${MIN_ALASAN_AKTIFKAN} karakter).` };
  try {
    const prof = await sql`select nama_lengkap from akun where id = ${sesi.akunId}`;
    const namaAdmin = teksBesar(prof[0]?.nama_lengkap, BATAS_NAMA) || teksBesar(sesi.username, BATAS_NAMA);
    // deno-lint-ignore no-explicit-any
    const hasil = await sql.begin(async (trx: any) => {
      const l = await trx`
        select id, penerima_id, jenis from status_penerima_laporan where id = ${idLaporan} and tahun = ${TAHUN_AKTIF}
      `;
      if (l.length === 0 || t(l[0].jenis) !== "NONAKTIF" || l[0].penerima_id == null) throw new GalatLapor("Laporan tidak ditemukan.");
      const pid = Number(l[0].penerima_id);
      const rows = await trx`
        select id, penerima_id, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas, status
        from data_detail where tahun = ${TAHUN_AKTIF} and penerima_id = ${pid} for update
      `;
      if (rows.length === 0) throw new GalatLapor("Penerima ini tidak ada lagi di Data Detail tahun ini.");
      const r = rows[0];
      if (statusAktif(r.status)) throw new GalatLapor("Penerima ini sudah berstatus aktif.");
      const akhir = await trx`
        select id from status_penerima_laporan where tahun = ${TAHUN_AKTIF} and penerima_id = ${pid}
        order by id desc limit 1
      `;
      if (Number(akhir[0]?.id) !== idLaporan) throw new GalatLapor("Ada laporan yang lebih baru untuk penerima ini. Muat ulang daftar.");
      await trx`
        insert into status_penerima_laporan (
          tahun, data_detail_id, penerima_id, nik, nama, layanan, kecamatan, kelurahan, tempat_tugas,
          jenis, status_laporan, status_sebelum, tanggal, detail, url_dokumen, nama_pelapor, jabatan,
          dibuat_oleh_akun_id, pelapor_username, pelapor_role
        ) values (
          ${TAHUN_AKTIF}, ${Number(r.id)}, ${pid}, ${t(r.nik)}, ${t(r.nama)}, ${t(r.layanan)}, ${t(r.kecamatan)}, ${t(r.kelurahan)}, ${t(r.tempat_tugas)},
          'AKTIVASI', 'AKTIF', ${t(r.status)}, ${hariIniWIB()}::date, ${a}, null, ${namaAdmin}, 'ADMIN UTAMA',
          ${sesi.akunId}, ${sesi.username}, ${sesi.role}
        )
      `;
      await trx`
        update data_detail set status = 'AKTIF', tgl_status = now(), diperbarui_at = now()
        where id = ${Number(r.id)} and tahun = ${TAHUN_AKTIF}
      `;
      return { nama: t(r.nama), sebelum: t(r.status) };
    });
    console.log(`laporKematian.aktifkan: laporan=${idLaporan} oleh ${sesi.username}`);
    return { sukses: true, pesan: `${hasil.nama} kembali berstatus AKTIF (sebelumnya ${hasil.sebelum}).` };
  } catch (e) {
    return galat("aktifkan", e);
  }
}
