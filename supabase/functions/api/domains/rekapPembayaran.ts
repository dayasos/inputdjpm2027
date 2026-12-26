import { sql } from "../_shared/db.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { GalatBisnis, wajibUtama } from "../_shared/aksesUtama.ts";
import { BULAN_REKAP, susunRekap } from "../_shared/rekapPembayaran.ts";

// ---------------------------------------------------------------------------
// Rekap Pembayaran (tab Rekap di menu Pembayaran, khusus Admin Utama). Rencana: plans/plan-rekap-pembayaran.md bagian 11.
// HANYA MEMBACA: semua angka dihitung dengan agregat SQL per (bulan, layanan), lalu disusun oleh _shared/rekapPembayaran.ts.
// Tidak ada NIK, nama, atau nomor rekening di hasil maupun log.
// ---------------------------------------------------------------------------

const PESAN_TOLAK = "Hanya Admin Utama yang dapat melihat rekap pembayaran.";
const PESAN_GALAT = "Terjadi kesalahan saat menyusun rekap pembayaran. Silakan coba lagi.";

type Baris = Record<string, unknown>;
const teks = (v: unknown): string | null => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : String(v));

/** Satu entri per (bulan, layanan, jumlah) digabung menjadi satu entri per (bulan, layanan) berisi daftar jumlah per baris. */
function gabungRetur(x: { bulan: string; layanan: string; jumlah: number[] }[]) {
  const peta = new Map<string, { bulan: string; layanan: string; jumlah: number[] }>();
  for (const e of x) {
    const k = e.bulan + "\u0001" + e.layanan;
    const ada = peta.get(k);
    if (ada) ada.jumlah.push(...e.jumlah); else peta.set(k, { ...e, jumlah: [...e.jumlah] });
  }
  return [...peta.values()];
}

/** `bulan` (opsional) = bulan yang dirinci per layanan, atau "SEMUA" (12 bulan, untuk Excel); `tag` (opsional) dikembalikan apa adanya supaya layar bisa membuang jawaban usang. */
export async function rekapTahunan(token: string, bulan?: unknown, tag?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const rinci = String(bulan ?? "").toUpperCase().trim();
  if (rinci && rinci !== "SEMUA" && !(BULAN_REKAP as readonly string[]).includes(rinci)) return { sukses: false, pesan: "Bulan tidak valid." };
  try {
    // Berurutan dan eksplisit (await satu per satu, bukan Promise.all): kueri paralel lewat pooler pernah menggantung (lihat catatan koneksi DB); 11 agregat kecil cukup cepat.
    const baca = async (k: PromiseLike<unknown>) => (await k) as unknown as Baris[];
    const usulan = await baca(
      sql`
        select bt.bulan, p.layanan, count(*)::int as orang, coalesce(sum(p.jumlah_diterima), 0)::bigint as rupiah
        from pembayaran_batch bt join pembayaran_baris p on p.batch_id = bt.id
        where bt.tahun = ${TAHUN_AKTIF} and bt.jenis = 'DJPM' group by bt.bulan, p.layanan`);
    const daftar = await baca(sql`select bulan, diperbarui_at from pembayaran_batch where tahun = ${TAHUN_AKTIF} and jenis = 'DJPM'`);
    const berkas = await baca(sql`select bulan, layanan, total_berkas, total_terbaca, dibuat_at from realisasi_djpm where tahun = ${TAHUN_AKTIF}`);
    const hasil = await baca(sql`
        select h.bulan, h.layanan, r.hasil, (case when r.hasil in ('COCOK', 'LAYANAN BERBEDA') then count(distinct r.nik) else count(*) end)::int as orang, coalesce(sum(r.jumlah), 0)::bigint as rupiah, count(*)::int as n
        from realisasi_djpm h join realisasi_djpm_baris r on r.realisasi_id = h.id
        where h.tahun = ${TAHUN_AKTIF} and r.hasil <> 'RETUR' group by h.bulan, h.layanan, r.hasil`);
    // Jumlah retur per baris dikelompokkan per nilai (bukan array_agg): hasil bigint[] tidak bergantung pada cara pustaka koneksi membaca larik.
    const retur = await baca(sql`
        select h.bulan, h.layanan, r.jumlah, count(*)::int as n
        from realisasi_djpm h join realisasi_djpm_baris r on r.realisasi_id = h.id
        where h.tahun = ${TAHUN_AKTIF} and r.hasil = 'RETUR' group by h.bulan, h.layanan, r.jumlah`);
    const ulang = await baca(sql`
        select p.bulan, b.layanan, count(*)::int as orang, coalesce(sum(b.jumlah), 0)::bigint as rupiah
        from retur_perbaikan_baris b
        join retur_perbaikan p on p.id = b.perbaikan_id
        join lapor_retur l on l.id = b.laporan_id and l.perbaikan_id = b.perbaikan_id and l.status = 'SUDAH DIBAYARKAN'
        where p.tahun = ${TAHUN_AKTIF} group by p.bulan, b.layanan`);
    const dataRetur = await baca(sql`
        select h.bulan, count(*)::int as n, max(h.dibuat_at) as dibuat_at
        from retur_bulan h join retur_bulan_baris b on b.retur_bulan_id = h.id
        where h.tahun = ${TAHUN_AKTIF} group by h.bulan`);
    const ganda = await baca(sql`
        select h.bulan, count(distinct r.nik)::int as n
        from realisasi_djpm h
        join realisasi_djpm_baris r on r.realisasi_id = h.id and r.hasil in ('COCOK', 'LAYANAN BERBEDA')
        join lapor_retur l on l.tahun = h.tahun and l.bulan = h.bulan and l.nik = r.nik and l.status = 'SUDAH DIBAYARKAN'
        join retur_perbaikan_baris pb on pb.laporan_id = l.id and pb.perbaikan_id = l.perbaikan_id
        where h.tahun = ${TAHUN_AKTIF} group by h.bulan`);
    const bpjsUsulan = await baca(sql`
        select bt.bulan, count(*)::int as orang, coalesce(sum(p.jumlah_potongan), 0)::bigint as rupiah
        from pembayaran_batch bt join pembayaran_baris p on p.batch_id = bt.id
        where bt.tahun = ${TAHUN_AKTIF} and bt.jenis = 'BPJS' group by bt.bulan`);
    const bpjsReal = await baca(sql`select bulan, total_iuran, total_dibayar, dibuat_at from realisasi_bpjs where tahun = ${TAHUN_AKTIF}`);
    const kas = await baca(sql`select count(*)::int as n, max(dibuat_at) as terakhir from realisasi_rekening_kas`);
    const masukan = {
      usulan: usulan.map((r: Baris) => ({ bulan: String(r.bulan), layanan: String(r.layanan ?? ""), orang: Number(r.orang), rupiah: Number(r.rupiah) })),
      daftar: daftar.map((r: Baris) => ({ bulan: String(r.bulan), diperbaruiAt: teks(r.diperbarui_at) })),
      berkas: berkas.map((r: Baris) => ({
        bulan: String(r.bulan), layanan: String(r.layanan ?? ""),
        totalBerkas: r.total_berkas === null || r.total_berkas === undefined ? null : Number(r.total_berkas),
        totalTerbaca: Number(r.total_terbaca), dibuatAt: teks(r.dibuat_at),
      })),
      hasil: hasil.map((r: Baris) => ({ bulan: String(r.bulan), layanan: String(r.layanan ?? ""), hasil: String(r.hasil), orang: Number(r.orang), rupiah: Number(r.rupiah), n: Number(r.n) })),
      returBaris: gabungRetur(retur.map((r: Baris) => ({ bulan: String(r.bulan), layanan: String(r.layanan ?? ""), jumlah: Array.from({ length: Number(r.n) }, () => Number(r.jumlah)) }))),
      dibayarUlang: ulang.map((r: Baris) => ({ bulan: String(r.bulan), layanan: String(r.layanan ?? ""), orang: Number(r.orang), rupiah: Number(r.rupiah) })),
      dataRetur: dataRetur.map((r: Baris) => ({ bulan: String(r.bulan), n: Number(r.n), dibuatAt: teks(r.dibuat_at) })),
      bayarGanda: ganda.map((r: Baris) => ({ bulan: String(r.bulan), n: Number(r.n) })),
      bpjsUsulan: bpjsUsulan.map((r: Baris) => ({ bulan: String(r.bulan), orang: Number(r.orang), rupiah: Number(r.rupiah) })),
      bpjsRealisasi: bpjsReal.map((r: Baris) => ({ bulan: String(r.bulan), totalIuran: Number(r.total_iuran), totalDibayar: Number(r.total_dibayar), dibuatAt: teks(r.dibuat_at) })),
      kasTerisi: Number(kas[0]?.n ?? 0) > 0,
      kasAt: teks(kas[0]?.terakhir),
    };
    return { sukses: true, tahun: TAHUN_AKTIF, tag: typeof tag === "string" ? tag.slice(0, 64) : null, ...susunRekap(masukan, rinci) };
  } catch (e) {
    if (e instanceof GalatBisnis) return { sukses: false, pesan: e.message };
    console.error("rekapPembayaran.rekapTahunan", e instanceof Error ? e.message : String(e));
    return { sukses: false, pesan: PESAN_GALAT };
  }
}
