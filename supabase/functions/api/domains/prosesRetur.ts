import { sql } from "../_shared/db.ts";
import { wajibSesi } from "../_shared/sesi.ts";
import type { DataSesi } from "../_shared/sesi.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { resolveInstansiPengguna } from "../_shared/akses.ts";
import { BULAN } from "../_shared/penyaringAkses.ts";
import { nominalDiterimaPerLayanan } from "../_shared/nominalLayanan.ts";
import { formatTanggalWaktuWIB } from "../_shared/tanggal.ts";
import { JENIS_PERBAIKAN } from "./laporRetur.ts";

// ---------------------------------------------------------------------------
// Proses Retur (tab ke-4 di Retur & Kematian, KHUSUS Admin Utama). Rencana: plans/plan-proses-retur.md. Tabel: migrasi 20261224120000_proses_retur.sql.
// Admin memproses laporan dari tab Lapor Retur: rekening/nama rekening penerima diperbarui (penerima + data_detail + riwayat_edit, satu transaksi),
// laporan masuk "Perbaikan ke-N" (daftar beku untuk bendahara), lalu ditandai SUDAH DIBAYARKAN atau KENDALA.
//
// Aturan yang dijaga di SERVER (layar hanya kenyamanan):
//  * Hanya Admin Utama. Semua pemeriksaan (NIK masih di Data Retur, layanan sama, rekening tidak dipakai orang lain, dst.) diulang di sini.
//  * Satu fungsi (periksaLaporan) menilai "boleh diproses atau tidak": dipakai daftar (peringatan), pratinjau, dan proses -> tidak mungkin berbeda.
//  * Status dijaga di klausa WHERE dan baris dikunci (for update): dua admin/dua tab yang berbarengan tidak bisa memproses laporan yang sama dua kali.
//  * Log server TANPA NIK/nama/rekening (detail galat Postgres memuat isi baris). Jejak lengkap ada di lapor_retur_log + riwayat_edit (database privat).
// ---------------------------------------------------------------------------

const PESAN_TOLAK = "Proses Retur hanya untuk Admin Utama.";
const PESAN_GALAT = "Terjadi kesalahan saat memproses Retur. Silakan coba lagi.";
const PESAN_BULAN = "Bulan retur tidak valid.";
const PESAN_BERSAMAAN = "Terdeteksi perubahan bersamaan oleh pengguna lain. Muat ulang daftar lalu ulangi.";

/** Batas laporan per kiriman. Tiap laporan memakai ±7 pernyataan SQL; 200 menjaga waktu CPU Edge Function (rencana awal 500, diturunkan: lihat plan bagian 19). */
export const BATAS_MASSAL = 200;
const BATAS_CATATAN = 300;
const MIN_ALASAN_BATAL = 10;
const MIN_CATATAN_ULANG = 5;

/** K9. Sebelum diproses hanya kendala berkas; sesudah diproses kendala dari bank. LAINNYA wajib bercatatan. */
export const KENDALA_SEBELUM_PROSES = ["BERKAS TIDAK SESUAI", "LAINNYA"] as const;
export const KENDALA_SESUDAH_PROSES = [
  "REKENING DALAM STATUS TUTUP", "REKENING DALAM STATUS DORMAN", "NAMA DI REKENING BERBEDA", "REKENING TIDAK DITEMUKAN", "LAINNYA",
] as const;

class GalatProses extends Error {}

/** Catat galat TANPA isi baris: "detail" galat Postgres memuat NIK, nama, dan rekening penerima. */
function catatGalat(konteks: string, e: unknown) {
  const x = (e && typeof e === "object" ? e : {}) as { name?: unknown; code?: unknown; message?: unknown };
  console.error("prosesRetur." + konteks, String(x.name ?? ""), String(x.code ?? ""), String(x.message ?? e).slice(0, 300));
}

function galat(konteks: string, e: unknown) {
  if (e instanceof GalatProses) return { sukses: false, pesan: e.message };
  // Kunci unik gelombang / rekening penerima: dua pengguna menulis berbarengan.
  if ((e as { code?: unknown })?.code === "23505") {
    catatGalat(konteks + " (bentrok)", e);
    return { sukses: false, pesan: PESAN_BERSAMAAN };
  }
  catatGalat(konteks, e);
  return { sukses: false, pesan: PESAN_GALAT };
}

const bulanSah = (v: unknown): string => {
  const b = String(v ?? "").toUpperCase().trim();
  return (BULAN as readonly string[]).includes(b) ? b : "";
};
const teks = (v: unknown, maks: number): string => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, maks);
const t = (v: unknown): string => (v == null ? "" : String(v));
/** Nomor rekening dibandingkan tanpa spasi. */
const rek = (v: unknown): string => String(v ?? "").replace(/\s+/g, "");
/** Nama dibandingkan tanpa beda huruf besar/kecil dan spasi ganda. */
const namaBanding = (v: unknown): string => teks(v, 1000).toUpperCase();
const statusAktif = (status: unknown): boolean => {
  const s = String(status ?? "").toUpperCase();
  return s.includes("AKTIF") && !s.includes("TIDAK");
};
const idSah = (v: unknown): number => (/^[0-9]{1,15}$/.test(String(v ?? "").trim()) ? Number(String(v).trim()) : 0);

/** Daftar id laporan dari layar: unik, bilangan bulat positif, 1..BATAS_MASSAL. */
function daftarId(v: unknown): number[] {
  if (!Array.isArray(v)) throw new GalatProses("Pilih setidaknya satu laporan.");
  const hasil: number[] = [];
  for (const x of v) {
    const n = idSah(x);
    if (!n) throw new GalatProses("Daftar laporan tidak valid.");
    if (!hasil.includes(n)) hasil.push(n);
  }
  if (hasil.length === 0) throw new GalatProses("Pilih setidaknya satu laporan.");
  if (hasil.length > BATAS_MASSAL) throw new GalatProses(`Maksimal ${BATAS_MASSAL} laporan per kiriman. Bagi menjadi beberapa kali.`);
  return hasil.sort((a, b) => a - b);
}

async function wajibUtama(token: string): Promise<{ sesi: DataSesi } | { galat: { sukses: false; pesan: string } }> {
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
  if (instansiPengguna !== "SUPERADMIN") return { galat: { sukses: false, pesan: PESAN_TOLAK } };
  return { sesi };
}

async function bulanSudahDiimpor(b: string): Promise<boolean> {
  const r = await sql`select 1 from retur_bulan where tahun = ${TAHUN_AKTIF} and bulan = ${b}`;
  return r.length > 0;
}

// ---------------------------------------------------------------------------
// Penilaian satu laporan (SATU sumber kebenaran: daftar, pratinjau, proses)
// ---------------------------------------------------------------------------

type KodePeringatan =
  | "PENERIMA_HILANG" | "RETUR_HILANG" | "LAYANAN_BEDA" | "REKENING_BARU_TIDAK_SAH" | "REKENING_DIPAKAI_LAIN" | "REKENING_KOSONG"   // memblokir
  | "REKENING_BERUBAH" | "TIDAK_AKTIF";                                                                                              // bisa dikonfirmasi
type Peringatan = { kode: KodePeringatan; pesan: string; bisaDikonfirmasi: boolean };

type KonteksLaporan = {
  penerimaAda: boolean;
  statusPenerima: string;
  layananSekarang: string;
  rekeningSekarang: string;
  returAda: boolean;
  returLayanan: string;
  /** Rekening yang dikenal: rekening di Data Retur + hasil proses sebelumnya (laporan yang pernah diproses lalu diperbarui). */
  rekeningDikenal: Set<string>;
  rekeningBaruDipakaiLain: boolean;
};

const jenisDari = (kode: unknown) => JENIS_PERBAIKAN.find((j) => j.kode === String(kode ?? ""));

// deno-lint-ignore no-explicit-any
function periksaLaporan(l: Record<string, any>, k: KonteksLaporan): Peringatan[] {
  const p: Peringatan[] = [];
  const jenis = jenisDari(l.jenis_perbaikan);
  if (!k.penerimaAda) {
    p.push({ kode: "PENERIMA_HILANG", bisaDikonfirmasi: false, pesan: "Penerima tidak ada lagi di data penerima 2027 (Memenuhi Syarat)." });
    return p;   // pemeriksaan lain bergantung pada data penerima
  }
  if (!k.returAda) {
    p.push({ kode: "RETUR_HILANG", bisaDikonfirmasi: false, pesan: `NIK tidak lagi tercantum sebagai COCOK di Data Retur ${t(l.bulan)}.` });
  } else {
    const a = t(k.returLayanan).trim().toUpperCase();
    const b = t(k.layananSekarang).trim().toUpperCase();
    if (a && b && a !== b) {
      p.push({ kode: "LAYANAN_BEDA", bisaDikonfirmasi: false, pesan: `Layanan penerima (${b}) berbeda dengan Data Retur (${a}).` });
    }
  }
  if (jenis?.rekeningBaru) {
    if (!/^[0-9]{14}$/.test(rek(l.rekening_baru))) {
      p.push({ kode: "REKENING_BARU_TIDAK_SAH", bisaDikonfirmasi: false, pesan: "Rekening baru pada laporan bukan 14 digit angka." });
    } else if (k.rekeningBaruDipakaiLain) {
      p.push({ kode: "REKENING_DIPAKAI_LAIN", bisaDikonfirmasi: false, pesan: "Rekening baru sudah dipakai penerima lain." });
    }
  } else if (!rek(k.rekeningSekarang)) {
    p.push({ kode: "REKENING_KOSONG", bisaDikonfirmasi: false, pesan: "Penerima belum memiliki nomor rekening, sedangkan jenis perbaikan ini tidak mengganti nomor." });
  }
  const sekarang = rek(k.rekeningSekarang);
  if (rek(l.rekening_lama) && sekarang && !k.rekeningDikenal.has(sekarang)) {
    p.push({ kode: "REKENING_BERUBAH", bisaDikonfirmasi: true, pesan: "Nomor rekening penerima sudah berubah sejak dilaporkan (diubah lewat Edit Data atau laporan lain)." });
  }
  if (!statusAktif(k.statusPenerima)) {
    p.push({ kode: "TIDAK_AKTIF", bisaDikonfirmasi: true, pesan: `Penerima berstatus ${t(k.statusPenerima).trim() || "TIDAK AKTIF"}.` });
  }
  return p;
}

type Konfirmasi = { rekeningBerubah: boolean; tidakAktif: boolean; prosesUlang: boolean; catatan: string };
function konfirmasiSah(v: unknown): Konfirmasi {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return {
    rekeningBerubah: x.rekeningBerubah === true,
    tidakAktif: x.tidakAktif === true,
    prosesUlang: x.prosesUlang === true,
    catatan: teks(x.catatan, BATAS_CATATAN),
  };
}

type Tujuan = { mode: "BARU" } | { mode: "TAMBAH"; perbaikanId: number };
function tujuanSah(v: unknown): Tujuan {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (x.mode === "BARU") return { mode: "BARU" };
  if (x.mode === "TAMBAH") {
    const id = idSah(x.perbaikanId);
    if (!id) throw new GalatProses("Gelombang tujuan tidak valid.");
    return { mode: "TAMBAH", perbaikanId: id };
  }
  throw new GalatProses("Pilih gelombang tujuan: gelombang baru atau gelombang yang masih terbuka.");
}

// ---------------------------------------------------------------------------
// Baca: ringkasan bulan, daftar laporan, isi gelombang, rekap
// ---------------------------------------------------------------------------

/** Bulan yang punya Data Retur + angka ringkasannya + daftar jenis kendala. Hanya membaca. */
export async function ringkasanProsesRetur(token: string) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  try {
    const bulan = await sql`
      select h.bulan,
             count(b.id)::int as total,
             (count(*) filter (where b.hasil_cocok = 'COCOK'))::int as cocok,
             (count(*) filter (where b.hasil_cocok = 'NAMA BERBEDA'))::int as nama_berbeda,
             (count(*) filter (where b.hasil_cocok = 'TIDAK DITEMUKAN'))::int as tidak_ditemukan,
             (count(*) filter (where b.hasil_cocok = 'COCOK' and not exists (
                select 1 from lapor_retur l where l.tahun = h.tahun and l.bulan = h.bulan and l.nik = b.nik and l.status <> 'DIBATALKAN'
             )))::int as belum_diusulkan
      from retur_bulan h left join retur_bulan_baris b on b.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF}
      group by h.id
    `;
    const status = await sql`
      select bulan, status, count(*)::int as n from lapor_retur where tahun = ${TAHUN_AKTIF} group by bulan, status
    `;
    const dibayar = await sql`
      select p.bulan, coalesce(sum(b.jumlah), 0) as total
      from retur_perbaikan_baris b
      join retur_perbaikan p on p.id = b.perbaikan_id
      join lapor_retur l on l.id = b.laporan_id and l.perbaikan_id = b.perbaikan_id and l.status = 'SUDAH DIBAYARKAN'
      where p.tahun = ${TAHUN_AKTIF}
      group by p.bulan
    `;
    const gelombang = await sql`
      select bulan, count(*)::int as n, (count(*) filter (where not terkunci))::int as terbuka
      from retur_perbaikan where tahun = ${TAHUN_AKTIF} group by bulan
    `;
    const hasil = bulan
      .map((r: Record<string, unknown>) => {
        const per = (s: string) => Number(status.find((x: Record<string, unknown>) => x.bulan === r.bulan && x.status === s)?.n ?? 0);
        const g = gelombang.find((x: Record<string, unknown>) => x.bulan === r.bulan);
        return {
          bulan: String(r.bulan),
          total: Number(r.total), cocok: Number(r.cocok), namaBerbeda: Number(r.nama_berbeda), tidakDitemukan: Number(r.tidak_ditemukan),
          belumDiusulkan: Number(r.belum_diusulkan),
          diusulkan: per("DIUSULKAN"), diproses: per("DIPROSES"), kendala: per("KENDALA"), sudahDibayarkan: per("SUDAH DIBAYARKAN"), dibatalkan: per("DIBATALKAN"),
          totalDibayarkan: Number(dibayar.find((x: Record<string, unknown>) => x.bulan === r.bulan)?.total ?? 0),
          jumlahGelombang: Number(g?.n ?? 0), gelombangTerbuka: Number(g?.terbuka ?? 0),
        };
      })
      .sort((x: { bulan: string }, y: { bulan: string }) => BULAN.indexOf(x.bulan as never) - BULAN.indexOf(y.bulan as never));
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: hasil,
      kendala: { sebelumProses: [...KENDALA_SEBELUM_PROSES], sesudahProses: [...KENDALA_SESUDAH_PROSES] },
      batasMassal: BATAS_MASSAL,
    };
  } catch (e) {
    return galat("ringkasan", e);
  }
}

/** Laporan bulan itu + keadaan penerima sekarang + peringatan + daftar gelombang. Hanya membaca. */
export async function daftarProsesRetur(token: string, bulan: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    if (!(await bulanSudahDiimpor(b))) return { sukses: false, pesan: `Data retur bulan ${b} belum diimpor.` };
    const rows = await sql`
      select l.id, l.nik, l.nama_rekening, l.nama_penerima, l.layanan, l.kecamatan, l.kelurahan, l.rekening_lama, l.nama_rekening_bank, l.jenis_perbaikan,
             l.rekening_baru, l.nama_pada_rekening, l.keterangan, l.nama_pelapor, l.jabatan_pelapor, l.status, l.perbaikan_id, l.perbaikan_ke,
             l.kendala, l.catatan_admin, l.status_oleh, l.status_at, l.berkas_ktp_url, l.berkas_buku_url, l.dibuat_at, l.bulan,
             d.penerima_id, d.nomor_rekening as rek_sekarang, d.nama_rekening as nama_rek_sekarang, d.status as status_penerima, d.layanan as layanan_sekarang,
             (select r.layanan from retur_bulan_baris r join retur_bulan h on h.id = r.retur_bulan_id
                where h.tahun = l.tahun and h.bulan = l.bulan and r.hasil_cocok = 'COCOK' and r.nik = l.nik order by r.no limit 1) as retur_layanan,
             exists (select 1 from retur_bulan_baris r join retur_bulan h on h.id = r.retur_bulan_id
                where h.tahun = l.tahun and h.bulan = l.bulan and r.hasil_cocok = 'COCOK' and r.nik = l.nik) as retur_ada,
             (l.rekening_baru <> '' and exists (select 1 from penerima p
                where p.tahun = l.tahun and p.nomor_rekening = l.rekening_baru and p.id <> coalesce(d.penerima_id, 0))) as baru_dipakai_lain
      from lapor_retur l
      left join lateral (
        select penerima_id, nomor_rekening, nama_rekening, status, layanan from data_detail where tahun = l.tahun and nik = l.nik order by id limit 1
      ) d on true
      where l.tahun = ${TAHUN_AKTIF} and l.bulan = ${b}
      order by l.dibuat_at desc, l.id desc
    `;
    const baris = await sql`
      select b.laporan_id, b.nomor_rekening from retur_perbaikan_baris b join retur_perbaikan p on p.id = b.perbaikan_id
      where p.tahun = ${TAHUN_AKTIF} and p.bulan = ${b}
    `;
    const dikenal = new Map<number, Set<string>>();
    for (const x of baris) {
      const id = Number(x.laporan_id);
      if (!dikenal.has(id)) dikenal.set(id, new Set());
      dikenal.get(id)!.add(rek(x.nomor_rekening));
    }
    const gel = await sql`
      select p.id, p.ke, p.terkunci, p.dibuat_oleh, p.dibuat_at, p.dikunci_at, p.dikunci_oleh,
             count(r.id)::int as jumlah, coalesce(sum(r.jumlah), 0) as total
      from retur_perbaikan p left join retur_perbaikan_baris r on r.perbaikan_id = p.id
      where p.tahun = ${TAHUN_AKTIF} and p.bulan = ${b}
      group by p.id order by p.ke
    `;
    const pembayaran = await sql`select count(*)::int as n from pembayaran_batch where tahun = ${TAHUN_AKTIF} and bulan = ${b}`;
    const laporan = rows.map((r: Record<string, unknown>) => {
      const status = String(r.status);
      const belumDiproses = status === "DIUSULKAN" || status === "KENDALA";
      const dikenalIni = new Set<string>([rek(r.rekening_lama), rek(r.rekening_baru), ...(dikenal.get(Number(r.id)) ?? [])]);
      const peringatan = belumDiproses
        ? periksaLaporan(r, {
          penerimaAda: r.penerima_id != null, statusPenerima: t(r.status_penerima), layananSekarang: t(r.layanan_sekarang),
          rekeningSekarang: t(r.rek_sekarang), returAda: r.retur_ada === true, returLayanan: t(r.retur_layanan),
          rekeningDikenal: dikenalIni, rekeningBaruDipakaiLain: r.baru_dipakai_lain === true,
        })
        : [];
      return {
        id: Number(r.id), nik: t(r.nik), nama: t(r.nama_rekening), namaPenerima: t(r.nama_penerima), layanan: t(r.layanan), kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan),
        jenisPerbaikan: t(r.jenis_perbaikan), rekeningLama: t(r.rekening_lama), rekeningBaru: t(r.rekening_baru),
        rekeningSekarang: t(r.rek_sekarang), namaRekeningSekarang: t(r.nama_rek_sekarang), namaRekeningBank: t(r.nama_rekening_bank),
        namaPadaRekening: t(r.nama_pada_rekening), keterangan: t(r.keterangan), pelapor: t(r.nama_pelapor), jabatanPelapor: t(r.jabatan_pelapor),
        berkasKtp: t(r.berkas_ktp_url), berkasBuku: t(r.berkas_buku_url),
        tanggal: formatTanggalWaktuWIB(r.dibuat_at as Date),
        status, perbaikanId: r.perbaikan_id == null ? null : Number(r.perbaikan_id), perbaikanKe: r.perbaikan_ke == null ? null : Number(r.perbaikan_ke),
        kendala: t(r.kendala), catatanAdmin: t(r.catatan_admin), statusOleh: t(r.status_oleh),
        statusAt: r.status_at ? formatTanggalWaktuWIB(r.status_at as Date) : "",
        peringatan,
        bolehProses: belumDiproses && !peringatan.some((x) => !x.bisaDikonfirmasi),
      };
    });
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: b, laporan,
      gelombang: gel.map((g: Record<string, unknown>) => ({
        id: Number(g.id), ke: Number(g.ke), terkunci: g.terkunci === true, dibuatOleh: t(g.dibuat_oleh), dibuatAt: formatTanggalWaktuWIB(g.dibuat_at as Date),
        dikunciAt: g.dikunci_at ? formatTanggalWaktuWIB(g.dikunci_at as Date) : "", dikunciOleh: t(g.dikunci_oleh),
        jumlah: Number(g.jumlah), total: Number(g.total),
      })),
      daftarPembayaranBulanIni: Number(pembayaran[0]?.n ?? 0),
    };
  } catch (e) {
    return galat("daftar", e);
  }
}

/** Isi daftar beku satu gelombang (bahan Excel bendahara). Hanya membaca. */
export async function ambilPerbaikanRetur(token: string, perbaikanId: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const id = idSah(perbaikanId);
  if (!id) return { sukses: false, pesan: "Gelombang tidak valid." };
  try {
    const g = await sql`select id, bulan, ke, terkunci from retur_perbaikan where id = ${id} and tahun = ${TAHUN_AKTIF}`;
    if (g.length === 0) return { sukses: false, pesan: "Gelombang tidak ditemukan." };
    const rows = await sql`
      select b.no, b.laporan_id, b.nik, b.nama_pada_rekening, b.layanan, b.nomor_rekening, b.jumlah, b.kecamatan, b.kelurahan, b.kendala_kemudian, l.status
      from retur_perbaikan_baris b join lapor_retur l on l.id = b.laporan_id
      where b.perbaikan_id = ${id} order by b.no
    `;
    const baris = rows.map((r: Record<string, unknown>) => ({
      no: Number(r.no), laporanId: Number(r.laporan_id), nik: t(r.nik), namaPadaRekening: t(r.nama_pada_rekening), layanan: t(r.layanan),
      nomorRekening: t(r.nomor_rekening), jumlah: Number(r.jumlah), kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan),
      kendalaKemudian: t(r.kendala_kemudian), statusLaporan: String(r.status),
    }));
    return {
      sukses: true, tahun: TAHUN_AKTIF,
      perbaikan: { id: Number(g[0].id), bulan: String(g[0].bulan), ke: Number(g[0].ke), terkunci: g[0].terkunci === true },
      baris, total: baris.reduce((a: number, x: { jumlah: number }) => a + x.jumlah, 0),
    };
  } catch (e) {
    return galat("ambil", e);
  }
}

/** Bahan Excel rekap (K17): semua laporan bulan itu + Data Retur COCOK yang belum diusulkan (untuk ditagih per kecamatan). Hanya membaca. */
export async function rekapProsesRetur(token: string, bulan: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    if (!(await bulanSudahDiimpor(b))) return { sukses: false, pesan: `Data retur bulan ${b} belum diimpor.` };
    const laporan = await sql`
      select l.id, l.nik, l.nama_rekening, l.layanan, l.kecamatan, l.kelurahan, l.jenis_perbaikan, l.status, l.perbaikan_ke, l.kendala, l.catatan_admin,
             l.nama_pelapor, l.dibuat_at, l.status_at
      from lapor_retur l where l.tahun = ${TAHUN_AKTIF} and l.bulan = ${b} order by l.kecamatan, l.nama_rekening, l.id
    `;
    const belum = await sql`
      select r.no, r.nik, r.nama_rekening_bank, r.nomor_rekening, r.layanan, r.kecamatan, r.kelurahan, r.no_kontak
      from retur_bulan h join retur_bulan_baris r on r.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil_cocok = 'COCOK'
        and not exists (select 1 from lapor_retur l where l.tahun = h.tahun and l.bulan = h.bulan and l.nik = r.nik and l.status <> 'DIBATALKAN')
      order by r.kecamatan, r.no
    `;
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: b,
      laporan: laporan.map((r: Record<string, unknown>) => ({
        id: Number(r.id), nik: t(r.nik), nama: t(r.nama_rekening), layanan: t(r.layanan), kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan),
        jenisPerbaikan: t(r.jenis_perbaikan), status: String(r.status), perbaikanKe: r.perbaikan_ke == null ? null : Number(r.perbaikan_ke),
        kendala: t(r.kendala), catatanAdmin: t(r.catatan_admin), pelapor: t(r.nama_pelapor),
        tanggal: formatTanggalWaktuWIB(r.dibuat_at as Date), statusAt: r.status_at ? formatTanggalWaktuWIB(r.status_at as Date) : "",
      })),
      belumDiusulkan: belum.map((r: Record<string, unknown>) => ({
        no: Number(r.no), nik: t(r.nik), namaRekeningBank: t(r.nama_rekening_bank), nomorRekening: t(r.nomor_rekening),
        layanan: t(r.layanan), kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan), noKontak: t(r.no_kontak),
      })),
    };
  } catch (e) {
    return galat("rekap", e);
  }
}

// ---------------------------------------------------------------------------
// Proses (pratinjau + tulis memakai SATU kode, perbedaannya hanya `tulis`)
// ---------------------------------------------------------------------------

type Siap = {
  // deno-lint-ignore no-explicit-any
  l: Record<string, any>; pid: number; nomorBaru: string; namaBaru: string; berubahNomor: boolean; berubahNama: boolean;
  lamaNomor: string; lamaNama: string; namaPenerima: string;
};
type Ditolak = { id: number; nama: string; nik: string; kode: string; alasan: string; bisaDikonfirmasi: boolean };

// deno-lint-ignore no-explicit-any
async function jalankanProses(trx: any, sesi: DataSesi, b: string, ids: number[], tujuan: Tujuan, kf: Konfirmasi, tulis: boolean) {
  // 1. Gelombang tujuan (kunci baris agar tidak dikunci/dihapus saat ini juga)
  let gel: { id: number; ke: number } | null = null;
  let keBaru = 0;
  if (tujuan.mode === "TAMBAH") {
    const g = await trx`select id, ke, terkunci from retur_perbaikan where id = ${tujuan.perbaikanId} and tahun = ${TAHUN_AKTIF} and bulan = ${b} for update`;
    if (g.length === 0) throw new GalatProses("Gelombang tujuan tidak ditemukan pada bulan ini.");
    if (g[0].terkunci === true) throw new GalatProses(`Gelombang ke-${g[0].ke} sudah dikunci. Pilih gelombang lain atau buat gelombang baru.`);
    gel = { id: Number(g[0].id), ke: Number(g[0].ke) };
  } else {
    const m = await trx`select coalesce(max(ke), 0)::int + 1 as ke from retur_perbaikan where tahun = ${TAHUN_AKTIF} and bulan = ${b}`;
    keBaru = Number(m[0].ke);
  }

  // 2. Kunci laporan (urut id agar tidak saling tunggu)
  const lap = await trx`select * from lapor_retur where tahun = ${TAHUN_AKTIF} and bulan = ${b} and id in ${sql(ids)} order by id for update`;
  const ditolak: Ditolak[] = [];
  const ada = new Set<number>(lap.map((x: Record<string, unknown>) => Number(x.id)));
  for (const id of ids) {
    if (!ada.has(id)) ditolak.push({ id, nama: "", nik: "", kode: "TIDAK_DITEMUKAN", alasan: "Laporan tidak ditemukan pada bulan ini.", bisaDikonfirmasi: false });
  }
  const niks: string[] = [...new Set<string>(lap.map((x: Record<string, unknown>) => String(x.nik)))];

  // 3. Data penerima: cari penerima_id dari data_detail, kunci penerima (urut id), lalu kunci data_detail (urutan sama dengan Edit Data)
  const awal = niks.length
    ? await trx`select distinct on (nik) nik, penerima_id from data_detail where tahun = ${TAHUN_AKTIF} and nik in ${sql(niks)} order by nik, id`
    : [];
  const pidDariNik = new Map<string, number>(awal.map((x: Record<string, unknown>) => [String(x.nik), Number(x.penerima_id)]));
  const pids = [...new Set<number>([...pidDariNik.values()])].sort((x, y) => x - y);
  const pen = new Map<number, { nomor: string; nama: string; namaPenerima: string }>();
  if (pids.length) {
    const pr = await trx`select id, nomor_rekening, nama_rekening, nama from penerima where tahun = ${TAHUN_AKTIF} and id in ${sql(pids)} order by id for update`;
    for (const x of pr) pen.set(Number(x.id), { nomor: t(x.nomor_rekening), nama: t(x.nama_rekening), namaPenerima: t(x.nama) });
  }
  const dd = new Map<number, { status: string; layanan: string; kecamatan: string; kelurahan: string }>();
  if (pids.length) {
    const dr = await trx`select penerima_id, status, layanan, kecamatan, kelurahan from data_detail where tahun = ${TAHUN_AKTIF} and penerima_id in ${sql(pids)} order by penerima_id, id for update`;
    for (const x of dr) {
      if (!dd.has(Number(x.penerima_id))) dd.set(Number(x.penerima_id), { status: t(x.status), layanan: t(x.layanan), kecamatan: t(x.kecamatan), kelurahan: t(x.kelurahan) });
    }
  }

  // 4. Data Retur bulan itu (COCOK) dan rekening hasil proses sebelumnya
  const retur = niks.length
    ? await trx`
      select r.nik, r.layanan from retur_bulan h join retur_bulan_baris r on r.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil_cocok = 'COCOK' and r.nik in ${sql(niks)} order by r.no
    `
    : [];
  const returDariNik = new Map<string, string>();
  for (const x of retur) if (!returDariNik.has(String(x.nik))) returDariNik.set(String(x.nik), t(x.layanan));
  const idLap = lap.map((x: Record<string, unknown>) => Number(x.id));
  const lalu = idLap.length
    ? await trx`select laporan_id, perbaikan_id, nomor_rekening from retur_perbaikan_baris where laporan_id in ${sql(idLap)}`
    : [];
  const dikenalDariLaporan = new Map<number, Set<string>>();
  const sudahDiGelombang = new Set<string>();
  for (const x of lalu) {
    const id = Number(x.laporan_id);
    if (!dikenalDariLaporan.has(id)) dikenalDariLaporan.set(id, new Set());
    dikenalDariLaporan.get(id)!.add(rek(x.nomor_rekening));
    sudahDiGelombang.add(id + ":" + x.perbaikan_id);
  }

  // 5. Pemilik rekening baru (untuk cek ganda), dijaga mutakhir selama loop (dua laporan tidak boleh berebut rekening yang sama)
  const rekBaru = [...new Set<string>(lap.map((x: Record<string, unknown>) => rek(x.rekening_baru)).filter((x: string) => /^[0-9]{14}$/.test(x)))];
  const pemilik = new Map<string, Set<number>>();
  if (rekBaru.length) {
    const pm = await trx`select id, nomor_rekening from penerima where tahun = ${TAHUN_AKTIF} and nomor_rekening in ${sql(rekBaru)}`;
    for (const x of pm) {
      const k = rek(x.nomor_rekening);
      if (!pemilik.has(k)) pemilik.set(k, new Set());
      pemilik.get(k)!.add(Number(x.id));
    }
  }

  // 6. Nomor urut berikutnya di gelombang tujuan
  let noBerikut = 1;
  if (gel) {
    const m = await trx`select coalesce(max(no), 0)::int + 1 as n from retur_perbaikan_baris where perbaikan_id = ${gel.id}`;
    noBerikut = Number(m[0].n);
  }

  const siap: Siap[] = [];
  const ringkasan = { nomorDiganti: 0, namaDiperbaiki: 0, tanpaPerubahan: 0 };
  let gelId = gel?.id ?? 0;
  let keDipakai = gel?.ke ?? keBaru;

  for (const l of lap) {
    const idL = Number(l.id);
    const tolak = (kode: string, alasan: string, bisa = false) =>
      ditolak.push({ id: idL, nama: t(l.nama_rekening), nik: t(l.nik), kode, alasan, bisaDikonfirmasi: bisa });

    const status = String(l.status);
    if (status !== "DIUSULKAN" && status !== "KENDALA") { tolak("STATUS", `Status laporan ${status}: tidak dapat diproses.`); continue; }
    if (status === "KENDALA") {
      if (!kf.prosesUlang) { tolak("PROSES_ULANG", "Laporan berstatus KENDALA. Konfirmasi proses ulang diperlukan.", true); continue; }
      if (kf.catatan.length < MIN_CATATAN_ULANG) { tolak("CATATAN_WAJIB", `Proses ulang wajib disertai catatan (minimal ${MIN_CATATAN_ULANG} karakter).`, true); continue; }
    }
    const jenis = jenisDari(l.jenis_perbaikan);
    if (!jenis) { tolak("JENIS_TIDAK_DIKENAL", "Jenis perbaikan pada laporan tidak dikenal."); continue; }

    const pid = pidDariNik.get(String(l.nik)) ?? 0;
    const p = pen.get(pid);
    const d = dd.get(pid);
    const rb = rek(l.rekening_baru);
    const dikenal = new Set<string>([rek(l.rekening_lama), rb, ...(dikenalDariLaporan.get(idL) ?? [])]);
    const lain = jenis.rekeningBaru && pemilik.has(rb) && [...pemilik.get(rb)!].some((x) => x !== pid);
    const masalah = periksaLaporan(l, {
      penerimaAda: !!p && !!d, statusPenerima: d?.status ?? "", layananSekarang: d?.layanan ?? "", rekeningSekarang: p?.nomor ?? "",
      returAda: returDariNik.has(String(l.nik)), returLayanan: returDariNik.get(String(l.nik)) ?? "",
      rekeningDikenal: dikenal, rekeningBaruDipakaiLain: lain,
    });
    const belumDisetujui = masalah.find((x) => !(x.bisaDikonfirmasi && (x.kode === "REKENING_BERUBAH" ? kf.rekeningBerubah : kf.tidakAktif)));
    if (belumDisetujui) { tolak(belumDisetujui.kode, belumDisetujui.pesan, belumDisetujui.bisaDikonfirmasi); continue; }
    if (!p || !d) continue;   // sudah ditangani periksaLaporan (PENERIMA_HILANG); penjaga tipe

    // Hasil yang akan ditulis (8.1): rekening hanya berubah bila jenis mengganti nomor; nama rekening ikut bila berbeda.
    const nomorBaru = jenis.rekeningBaru ? rb : rek(p.nomor);
    const namaBaru = teks(l.nama_pada_rekening, 100).toUpperCase();
    const berubahNomor = jenis.rekeningBaru && nomorBaru !== rek(p.nomor);
    const berubahNama = namaBanding(namaBaru) !== namaBanding(p.nama);
    if (!nomorBaru) { tolak("REKENING_KOSONG", "Nomor rekening hasil proses kosong."); continue; }
    if (gel && sudahDiGelombang.has(idL + ":" + gel.id)) { tolak("SUDAH_DI_GELOMBANG", `Laporan ini sudah tercatat di gelombang ke-${gel.ke}.`); continue; }

    // Lolos. Keadaan dalam memori diperbarui agar laporan berikutnya melihat hasilnya (rekening ganda antar laporan satu kiriman).
    if (berubahNomor) {
      const lamaKey = rek(p.nomor);
      if (pemilik.has(lamaKey)) pemilik.get(lamaKey)!.delete(pid);
      if (!pemilik.has(nomorBaru)) pemilik.set(nomorBaru, new Set());
      pemilik.get(nomorBaru)!.add(pid);
    }
    if (berubahNomor) ringkasan.nomorDiganti++;
    if (berubahNama) ringkasan.namaDiperbaiki++;
    if (!berubahNomor && !berubahNama) ringkasan.tanpaPerubahan++;
    siap.push({ l, pid, nomorBaru, namaBaru, berubahNomor, berubahNama, lamaNomor: p.nomor, lamaNama: p.nama, namaPenerima: p.namaPenerima });
    // Nilai penerima di memori mengikuti hasil agar laporan lain untuk penerima yang sama (bulan berbeda tidak terjadi di sini) konsisten.
    if (berubahNomor) p.nomor = nomorBaru;
    if (berubahNama) p.nama = namaBaru;
  }

  if (!tulis || siap.length === 0) {
    return { ke: keDipakai, perbaikanId: gelId, diproses: siap.length, ringkasan, ditolak, tertulis: false };
  }

  // 7. TULIS. Gelombang baru dibuat hanya bila ada yang lolos.
  if (!gel) {
    const ins = await trx`
      insert into retur_perbaikan (tahun, bulan, ke, dibuat_oleh_akun_id, dibuat_oleh)
      values (${TAHUN_AKTIF}, ${b}, ${keBaru}, ${sesi.akunId}, ${sesi.username}) returning id
    `;
    gelId = Number(ins[0].id);
    keDipakai = keBaru;
  }
  for (const s of siap) {
    const l = s.l;
    const idL = Number(l.id);
    const { lamaNomor, lamaNama } = s;
    const d = dd.get(s.pid)!;
    if (s.berubahNomor || s.berubahNama) {
      const nomorAkhir = s.berubahNomor ? s.nomorBaru : lamaNomor;
      const namaAkhir = s.berubahNama ? s.namaBaru : lamaNama;
      await trx`update penerima set nomor_rekening = ${nomorAkhir}, nama_rekening = ${namaAkhir}, diperbarui_at = now() where id = ${s.pid} and tahun = ${TAHUN_AKTIF}`;
      await trx`update data_detail set nomor_rekening = ${nomorAkhir}, nama_rekening = ${namaAkhir}, diperbarui_at = now() where penerima_id = ${s.pid} and tahun = ${TAHUN_AKTIF}`;
      if (s.berubahNomor) {
        await trx`
          insert into riwayat_edit (waktu, editor_username, editor_role, penerima_id, tahun, nama_penerima, kolom_diubah, sebelum, sesudah)
          values (now(), ${sesi.username}, ${sesi.role}, ${s.pid}, ${TAHUN_AKTIF}, ${s.namaPenerima}, 'Nomor Rekening', ${lamaNomor}, ${nomorAkhir})
        `;
      }
      if (s.berubahNama) {
        await trx`
          insert into riwayat_edit (waktu, editor_username, editor_role, penerima_id, tahun, nama_penerima, kolom_diubah, sebelum, sesudah)
          values (now(), ${sesi.username}, ${sesi.role}, ${s.pid}, ${TAHUN_AKTIF}, ${s.namaPenerima}, 'Nama Rekening', ${lamaNama}, ${namaAkhir})
        `;
      }
    }
    const nomorHasil = s.berubahNomor ? s.nomorBaru : lamaNomor;
    // Keadaan SEBELUM proses INI saja (NULL = bagian itu tidak diubah proses ini). Sengaja TIDAK memakai coalesce dengan nilai lama:
    // Batalkan Proses hanya boleh membatalkan perubahan proses yang sedang dibatalkan. Contoh: ke-1 mengganti nomor -> kendala bank ->
    // pelapor memperbarui jadi NAMA SALAH -> ke-2 hanya mengganti nama; membatalkan ke-2 tidak boleh ikut mengembalikan nomor dari ke-1.
    const sebelumNomor = s.berubahNomor ? lamaNomor : null;
    const sebelumNama = s.berubahNama ? lamaNama : null;
    const catatanAdmin = String(l.status) === "KENDALA" ? kf.catatan : t(l.catatan_admin);
    const u = await trx`
      update lapor_retur set status = 'DIPROSES', perbaikan_id = ${gelId}, perbaikan_ke = ${keDipakai}, kendala = '', catatan_admin = ${catatanAdmin},
             sebelum_nomor_rekening = ${sebelumNomor}, sebelum_nama_rekening = ${sebelumNama},
             status_oleh = ${sesi.username}, status_at = now(), diubah_at = now()
      where id = ${idL} and status in ('DIUSULKAN', 'KENDALA') returning id
    `;
    if (u.length === 0) throw new GalatProses(PESAN_BERSAMAAN);
    await trx`
      insert into retur_perbaikan_baris (perbaikan_id, laporan_id, no, nik, nama_pada_rekening, layanan, nomor_rekening, jumlah, kecamatan, kelurahan)
      values (${gelId}, ${idL}, ${noBerikut++}, ${t(l.nik)}, ${t(l.nama_pada_rekening)}, ${d.layanan}, ${nomorHasil}, ${nominalDiterimaPerLayanan(d.layanan)}, ${d.kecamatan}, ${d.kelurahan})
    `;
    const ket = `Perbaikan ke-${keDipakai}; ${s.berubahNomor ? "nomor rekening diganti" : "nomor rekening tetap"}${s.berubahNama ? ", nama rekening diperbaiki" : ""}`
      + (String(l.status) === "KENDALA" ? `; proses ulang: ${kf.catatan}` : "");
    await trx`
      insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
      values (${idL}, ${sesi.akunId}, ${sesi.username}, 'PROSES', ${ket})
    `;
  }
  return { ke: keDipakai, perbaikanId: gelId, diproses: siap.length, ringkasan, ditolak, tertulis: true };
}

/** Pratinjau Proses (dialog konfirmasi): hasil penilaian yang SAMA dengan Proses, tanpa menulis apa pun. */
export async function pratinjauProsesRetur(token: string, bulan: unknown, ids: unknown, tujuan: unknown, konfirmasi: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const daftar = daftarId(ids);
    const tj = tujuanSah(tujuan);
    const kf = konfirmasiSah(konfirmasi);
    if (!(await bulanSudahDiimpor(b))) throw new GalatProses(`Data retur bulan ${b} belum diimpor.`);
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => jalankanProses(trx, akses.sesi, b, daftar, tj, kf, false));
    return { sukses: true, pratinjau: true, bulan: b, ke: h.ke, akanDiproses: h.diproses, ringkasan: h.ringkasan, ditolak: h.ditolak };
  } catch (e) {
    return galat("pratinjau", e);
  }
}

/** Proses laporan terpilih ke gelombang (baru atau yang masih terbuka). Yang lolos diproses; yang tidak lolos dikembalikan beserta alasannya. */
export async function prosesLaporRetur(token: string, bulan: unknown, ids: unknown, tujuan: unknown, konfirmasi: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const daftar = daftarId(ids);
    const tj = tujuanSah(tujuan);
    const kf = konfirmasiSah(konfirmasi);
    if (!(await bulanSudahDiimpor(b))) throw new GalatProses(`Data retur bulan ${b} belum diimpor.`);
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => jalankanProses(trx, sesi, b, daftar, tj, kf, true));
    if (!h.tertulis) {
      return { sukses: false, pesan: "Tidak ada laporan yang dapat diproses.", ditolak: h.ditolak };
    }
    console.log(`prosesRetur.proses: bulan=${b} ke=${h.ke} n=${h.diproses} tolak=${h.ditolak.length} oleh ${sesi.username}`);
    return {
      sukses: true, bulan: b, ke: h.ke, perbaikanId: h.perbaikanId, diproses: h.diproses, ringkasan: h.ringkasan, ditolak: h.ditolak,
      pesan: `${h.diproses} laporan diproses ke Perbaikan ke-${h.ke}.`,
    };
  } catch (e) {
    return galat("proses", e);
  }
}

// ---------------------------------------------------------------------------
// Kendala, Sudah Dibayarkan, Batalkan Proses
// ---------------------------------------------------------------------------

/** Tandai KENDALA. Dari DIUSULKAN: kendala berkas; dari DIPROSES: kendala dari bank (K9). Baris di daftar beku diberi tanda. */
export async function tandaiKendalaLaporRetur(token: string, bulan: unknown, ids: unknown, kendala: unknown, catatan: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const daftar = daftarId(ids);
    const k = teks(kendala, 100).toUpperCase();
    const semua: readonly string[] = [...KENDALA_SEBELUM_PROSES, ...KENDALA_SESUDAH_PROSES];
    if (!semua.includes(k)) throw new GalatProses("Jenis kendala tidak valid.");
    const cat = teks(catatan, BATAS_CATATAN);
    if (k === "LAINNYA" && cat.length < MIN_CATATAN_ULANG) throw new GalatProses(`Kendala LAINNYA wajib disertai catatan (minimal ${MIN_CATATAN_ULANG} karakter).`);
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => {
      const lap = await trx`select id, status, perbaikan_id, nama_rekening, nik from lapor_retur where tahun = ${TAHUN_AKTIF} and bulan = ${b} and id in ${sql(daftar)} order by id for update`;
      const ditolak: Ditolak[] = [];
      const ada = new Set<number>(lap.map((x: Record<string, unknown>) => Number(x.id)));
      for (const id of daftar) if (!ada.has(id)) ditolak.push({ id, nama: "", nik: "", kode: "TIDAK_DITEMUKAN", alasan: "Laporan tidak ditemukan pada bulan ini.", bisaDikonfirmasi: false });
      let n = 0;
      for (const l of lap) {
        const idL = Number(l.id);
        const status = String(l.status);
        const tolak = (kode: string, alasan: string) => ditolak.push({ id: idL, nama: t(l.nama_rekening), nik: t(l.nik), kode, alasan, bisaDikonfirmasi: false });
        if (status !== "DIUSULKAN" && status !== "DIPROSES") { tolak("STATUS", `Status laporan ${status}: tidak dapat ditandai kendala.`); continue; }
        const boleh: readonly string[] = status === "DIUSULKAN" ? KENDALA_SEBELUM_PROSES : KENDALA_SESUDAH_PROSES;
        if (!boleh.includes(k)) {
          tolak("KENDALA_TIDAK_COCOK", status === "DIUSULKAN"
            ? "Sebelum diproses hanya kendala BERKAS TIDAK SESUAI atau LAINNYA."
            : "Setelah diproses pilih kendala dari bank (atau LAINNYA).");
          continue;
        }
        const u = await trx`
          update lapor_retur set status = 'KENDALA', kendala = ${k}, catatan_admin = ${cat}, status_oleh = ${sesi.username}, status_at = now(), diubah_at = now()
          where id = ${idL} and status = ${status} returning id
        `;
        if (u.length === 0) throw new GalatProses(PESAN_BERSAMAAN);
        if (status === "DIPROSES" && l.perbaikan_id != null) {
          await trx`update retur_perbaikan_baris set kendala_kemudian = ${k} where perbaikan_id = ${Number(l.perbaikan_id)} and laporan_id = ${idL}`;
        }
        await trx`
          insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
          values (${idL}, ${sesi.akunId}, ${sesi.username}, 'KENDALA', ${cat ? k + ": " + cat : k})
        `;
        n++;
      }
      return { n, ditolak };
    });
    if (h.n === 0) return { sukses: false, pesan: "Tidak ada laporan yang dapat ditandai kendala.", ditolak: h.ditolak };
    console.log(`prosesRetur.kendala: bulan=${b} kendala=${k} n=${h.n} tolak=${h.ditolak.length} oleh ${sesi.username}`);
    return { sukses: true, ditandai: h.n, ditolak: h.ditolak, pesan: `${h.n} laporan ditandai KENDALA.` };
  } catch (e) {
    return galat("kendala", e);
  }
}

/** DIPROSES -> SUDAH DIBAYARKAN (final, K11). Per laporan terpilih, atau seluruh laporan DIPROSES di satu gelombang. */
export async function tandaiDibayarLaporRetur(token: string, bulan: unknown, ids: unknown, perbaikanId: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const gelId = perbaikanId == null || perbaikanId === "" ? 0 : idSah(perbaikanId);
    if (perbaikanId != null && perbaikanId !== "" && !gelId) throw new GalatProses("Gelombang tidak valid.");
    const daftar = gelId ? [] : daftarId(ids);
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => {
      let lap;
      if (gelId) {
        const g = await trx`select id from retur_perbaikan where id = ${gelId} and tahun = ${TAHUN_AKTIF} and bulan = ${b} for update`;
        if (g.length === 0) throw new GalatProses("Gelombang tidak ditemukan pada bulan ini.");
        lap = await trx`select id, status, nama_rekening, nik from lapor_retur where perbaikan_id = ${gelId} and status = 'DIPROSES' order by id for update`;
      } else {
        lap = await trx`select id, status, nama_rekening, nik from lapor_retur where tahun = ${TAHUN_AKTIF} and bulan = ${b} and id in ${sql(daftar)} order by id for update`;
      }
      const ditolak: Ditolak[] = [];
      if (!gelId) {
        const ada = new Set<number>(lap.map((x: Record<string, unknown>) => Number(x.id)));
        for (const id of daftar) if (!ada.has(id)) ditolak.push({ id, nama: "", nik: "", kode: "TIDAK_DITEMUKAN", alasan: "Laporan tidak ditemukan pada bulan ini.", bisaDikonfirmasi: false });
      }
      let n = 0;
      for (const l of lap) {
        const idL = Number(l.id);
        if (String(l.status) !== "DIPROSES") {
          ditolak.push({ id: idL, nama: t(l.nama_rekening), nik: t(l.nik), kode: "STATUS", alasan: `Status laporan ${l.status}: hanya laporan DIPROSES yang dapat ditandai sudah dibayarkan.`, bisaDikonfirmasi: false });
          continue;
        }
        const u = await trx`
          update lapor_retur set status = 'SUDAH DIBAYARKAN', status_oleh = ${sesi.username}, status_at = now(), diubah_at = now()
          where id = ${idL} and status = 'DIPROSES' returning id
        `;
        if (u.length === 0) throw new GalatProses(PESAN_BERSAMAAN);
        await trx`
          insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
          values (${idL}, ${sesi.akunId}, ${sesi.username}, 'BAYAR', 'Sudah dibayarkan')
        `;
        n++;
      }
      return { n, ditolak };
    });
    if (h.n === 0) return { sukses: false, pesan: "Tidak ada laporan berstatus DIPROSES yang dapat ditandai sudah dibayarkan.", ditolak: h.ditolak };
    console.log(`prosesRetur.bayar: bulan=${b} n=${h.n} tolak=${h.ditolak.length} gelombang=${gelId || "-"} oleh ${sesi.username}`);
    return { sukses: true, ditandai: h.n, ditolak: h.ditolak, pesan: `${h.n} laporan ditandai SUDAH DIBAYARKAN.` };
  } catch (e) {
    return galat("bayar", e);
  }
}

/**
 * Batalkan Proses (K12): DIPROSES (atau KENDALA yang pernah diproses) kembali ke DIUSULKAN. Hanya bila gelombangnya belum dikunci.
 * Rekening/nama dikembalikan HANYA bila datanya masih sama dengan hasil proses; bila sudah diubah pihak lain, tidak disentuh.
 */
export async function batalkanProsesLaporRetur(token: string, id: unknown, alasan: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const idL = idSah(id);
  if (!idL) return { sukses: false, pesan: "Laporan tidak valid." };
  try {
    const al = teks(alasan, 200);
    if (al.length < MIN_ALASAN_BATAL) throw new GalatProses(`Alasan pembatalan wajib diisi (minimal ${MIN_ALASAN_BATAL} karakter).`);
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => {
      // Urutan kunci SAMA dengan Proses (gelombang dulu, baru laporan) agar dua pekerjaan berbarengan tidak saling tunggu.
      const pra = await trx`select perbaikan_id from lapor_retur where id = ${idL} and tahun = ${TAHUN_AKTIF}`;
      if (pra.length === 0) throw new GalatProses("Laporan tidak ditemukan.");
      if (pra[0].perbaikan_id != null) await trx`select id from retur_perbaikan where id = ${Number(pra[0].perbaikan_id)} for update`;
      const lap = await trx`select * from lapor_retur where id = ${idL} and tahun = ${TAHUN_AKTIF} for update`;
      if (lap.length === 0) throw new GalatProses("Laporan tidak ditemukan.");
      const l = lap[0];
      if (String(l.perbaikan_id ?? "") !== String(pra[0].perbaikan_id ?? "")) throw new GalatProses(PESAN_BERSAMAAN);
      const status = String(l.status);
      if (status === "SUDAH DIBAYARKAN") throw new GalatProses("Laporan yang sudah dibayarkan bersifat final dan tidak dapat dibatalkan prosesnya.");
      if ((status !== "DIPROSES" && status !== "KENDALA") || l.perbaikan_id == null) {
        throw new GalatProses("Hanya laporan yang sudah diproses yang dapat dibatalkan prosesnya.");
      }
      const g = await trx`select id, ke, terkunci from retur_perbaikan where id = ${Number(l.perbaikan_id)}`;
      if (g.length === 0) throw new GalatProses("Gelombang laporan ini tidak ditemukan.");
      if (g[0].terkunci === true) {
        throw new GalatProses(`Gelombang ke-${g[0].ke} sudah dikunci (sudah diserahkan ke bendahara). Gunakan Tandai Kendala.`);
      }
      const baris = await trx`select id, nomor_rekening, nama_pada_rekening from retur_perbaikan_baris where perbaikan_id = ${Number(l.perbaikan_id)} and laporan_id = ${idL}`;
      const hasilNomor = baris.length ? rek(baris[0].nomor_rekening) : "";
      const hasilNama = baris.length ? namaBanding(baris[0].nama_pada_rekening) : "";

      // Kembalikan rekening/nama bila (dan hanya bila) belum diubah pihak lain sejak diproses.
      const catatan: string[] = [];
      let nomorKembali = false;
      let namaKembali = false;
      const dd = await trx`select penerima_id from data_detail where tahun = ${TAHUN_AKTIF} and nik = ${t(l.nik)} order by id limit 1`;
      const pid = dd.length ? Number(dd[0].penerima_id) : 0;
      const pr = pid ? await trx`select nomor_rekening, nama_rekening, nama from penerima where id = ${pid} and tahun = ${TAHUN_AKTIF} for update` : [];
      if (pid) await trx`select 1 from data_detail where tahun = ${TAHUN_AKTIF} and penerima_id = ${pid} for update`;
      const sNomor = l.sebelum_nomor_rekening == null ? null : t(l.sebelum_nomor_rekening);
      const sNama = l.sebelum_nama_rekening == null ? null : t(l.sebelum_nama_rekening);
      if (pr.length === 0) {
        if (sNomor != null || sNama != null) catatan.push("data penerima tidak ditemukan, rekening tidak dikembalikan");
      } else {
        const sekarangNomor = t(pr[0].nomor_rekening);
        const sekarangNama = t(pr[0].nama_rekening);
        let nomorAkhir = sekarangNomor;
        let namaAkhir = sekarangNama;
        if (sNomor != null) {
          if (rek(sekarangNomor) !== hasilNomor) {
            catatan.push("nomor rekening sudah diubah pihak lain, tidak dikembalikan");
          } else {
            const pakai = await trx`select 1 from penerima where tahun = ${TAHUN_AKTIF} and nomor_rekening = ${sNomor} and id <> ${pid} limit 1`;
            if (pakai.length > 0) catatan.push("nomor rekening lama kini dipakai penerima lain, tidak dikembalikan");
            else { nomorAkhir = sNomor; nomorKembali = true; }
          }
        }
        if (sNama != null) {
          if (namaBanding(sekarangNama) !== hasilNama) catatan.push("nama rekening sudah diubah pihak lain, tidak dikembalikan");
          else { namaAkhir = sNama; namaKembali = true; }
        }
        if (nomorKembali || namaKembali) {
          await trx`update penerima set nomor_rekening = ${nomorAkhir}, nama_rekening = ${namaAkhir}, diperbarui_at = now() where id = ${pid} and tahun = ${TAHUN_AKTIF}`;
          await trx`update data_detail set nomor_rekening = ${nomorAkhir}, nama_rekening = ${namaAkhir}, diperbarui_at = now() where penerima_id = ${pid} and tahun = ${TAHUN_AKTIF}`;
          if (nomorKembali) {
            await trx`
              insert into riwayat_edit (waktu, editor_username, editor_role, penerima_id, tahun, nama_penerima, kolom_diubah, sebelum, sesudah)
              values (now(), ${sesi.username}, ${sesi.role}, ${pid}, ${TAHUN_AKTIF}, ${t(pr[0].nama)}, 'Nomor Rekening', ${sekarangNomor}, ${nomorAkhir})
            `;
          }
          if (namaKembali) {
            await trx`
              insert into riwayat_edit (waktu, editor_username, editor_role, penerima_id, tahun, nama_penerima, kolom_diubah, sebelum, sesudah)
              values (now(), ${sesi.username}, ${sesi.role}, ${pid}, ${TAHUN_AKTIF}, ${t(pr[0].nama)}, 'Nama Rekening', ${sekarangNama}, ${namaAkhir})
            `;
          }
        }
      }

      await trx`delete from retur_perbaikan_baris where perbaikan_id = ${Number(l.perbaikan_id)} and laporan_id = ${idL}`;
      const u = await trx`
        update lapor_retur set status = 'DIUSULKAN', perbaikan_id = null, perbaikan_ke = null, kendala = '', catatan_admin = '',
               sebelum_nomor_rekening = null, sebelum_nama_rekening = null, status_oleh = ${sesi.username}, status_at = now(), diubah_at = now()
        where id = ${idL} and status = ${status} returning id
      `;
      if (u.length === 0) throw new GalatProses(PESAN_BERSAMAAN);
      const ket = `Batal proses ke-${g[0].ke}: ${al}` + (nomorKembali || namaKembali ? `; dikembalikan${nomorKembali ? " nomor" : ""}${namaKembali ? " nama" : ""}` : "")
        + (catatan.length ? `; ${catatan.join("; ")}` : "");
      await trx`
        insert into lapor_retur_log (laporan_id, akun_id, username, aksi, keterangan)
        values (${idL}, ${sesi.akunId}, ${sesi.username}, 'BATAL_PROSES', ${ket.slice(0, 1000)})
      `;
      return { nomorKembali, namaKembali, catatan, ke: Number(g[0].ke) };
    });
    console.log(`prosesRetur.batalProses: id=${idL} ke=${h.ke} nomorKembali=${h.nomorKembali} namaKembali=${h.namaKembali} oleh ${sesi.username}`);
    return {
      sukses: true, rekeningDikembalikan: h.nomorKembali, namaDikembalikan: h.namaKembali, catatan: h.catatan,
      pesan: "Proses dibatalkan. Laporan kembali berstatus DIUSULKAN." + (h.catatan.length ? " Catatan: " + h.catatan.join("; ") + "." : ""),
    };
  } catch (e) {
    return galat("batalProses", e);
  }
}

// ---------------------------------------------------------------------------
// Gelombang: kunci dan hapus
// ---------------------------------------------------------------------------

/** Kunci gelombang (K5): tidak bisa ditambah baris dan Batalkan Proses ditolak. Gelombang kosong tidak perlu dikunci. */
export async function kunciPerbaikanRetur(token: string, perbaikanId: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const id = idSah(perbaikanId);
  if (!id) return { sukses: false, pesan: "Gelombang tidak valid." };
  try {
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => {
      const g = await trx`select id, ke, terkunci from retur_perbaikan where id = ${id} and tahun = ${TAHUN_AKTIF} for update`;
      if (g.length === 0) throw new GalatProses("Gelombang tidak ditemukan.");
      if (g[0].terkunci === true) throw new GalatProses(`Gelombang ke-${g[0].ke} sudah dikunci.`);
      const n = await trx`select count(*)::int as n from retur_perbaikan_baris where perbaikan_id = ${id}`;
      if (Number(n[0].n) === 0) throw new GalatProses(`Gelombang ke-${g[0].ke} masih kosong. Hapus saja bila tidak dipakai.`);
      await trx`update retur_perbaikan set terkunci = true, dikunci_at = now(), dikunci_oleh = ${sesi.username} where id = ${id} and not terkunci`;
      return { ke: Number(g[0].ke) };
    });
    console.log(`prosesRetur.kunci: ke=${h.ke} oleh ${sesi.username}`);
    return { sukses: true, pesan: `Gelombang ke-${h.ke} dikunci.` };
  } catch (e) {
    return galat("kunci", e);
  }
}

/** Hapus gelombang yang kosong dan belum dikunci. */
export async function hapusPerbaikanRetur(token: string, perbaikanId: unknown) {
  const akses = await wajibUtama(token);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const id = idSah(perbaikanId);
  if (!id) return { sukses: false, pesan: "Gelombang tidak valid." };
  try {
    // deno-lint-ignore no-explicit-any
    const h = await sql.begin(async (trx: any) => {
      const g = await trx`select id, ke, terkunci from retur_perbaikan where id = ${id} and tahun = ${TAHUN_AKTIF} for update`;
      if (g.length === 0) throw new GalatProses("Gelombang tidak ditemukan.");
      if (g[0].terkunci === true) throw new GalatProses(`Gelombang ke-${g[0].ke} sudah dikunci dan tidak dapat dihapus.`);
      const n = await trx`select (select count(*) from retur_perbaikan_baris where perbaikan_id = ${id})::int + (select count(*) from lapor_retur where perbaikan_id = ${id})::int as n`;
      if (Number(n[0].n) > 0) throw new GalatProses(`Gelombang ke-${g[0].ke} masih berisi laporan. Batalkan prosesnya lebih dulu.`);
      await trx`delete from retur_perbaikan where id = ${id}`;
      return { ke: Number(g[0].ke) };
    });
    console.log(`prosesRetur.hapusGelombang: ke=${h.ke} oleh ${sesi.username}`);
    return { sukses: true, pesan: `Gelombang ke-${h.ke} dihapus.` };
  } catch (e) {
    return galat("hapusGelombang", e);
  }
}
