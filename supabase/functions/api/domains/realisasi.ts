import { sql } from "../_shared/db.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { GalatBisnis, wajibUtama } from "../_shared/aksesUtama.ts";
import { rapikanRekening } from "../_shared/returCocok.ts";
import {
  BarisRealisasi,
  CalonRealisasi,
  CalonUsulan,
  cocokkanRealisasi,
  HASIL_COCOK,
  HASIL_LAYANAN_BERBEDA,
  HASIL_RETUR,
  HASIL_TIDAK_DITEMUKAN,
  hitungRetur,
  keteranganRetur,
  MasukanRealisasi,
  periksaMasukanRealisasi,
  rapikanLayanan,
  ringkasanRealisasi,
} from "../_shared/realisasiCocok.ts";

// ---------------------------------------------------------------------------
// Realisasi DJPM (menu Pembayaran > Realisasi, khusus Admin Utama). Rencana: plans/plan-realisasi.md (bagian 6.2).
// Excel Bukti Salur Bank Sumut dibaca di BROWSER (public/js/realisasi-baca-berkas.js); server menerima {rekening, nama, jumlah} per baris
// + total di berkas, MENCOCOKKAN ULANG sendiri ke data_detail tahun aktif (data penerima kiriman browser tidak pernah dipercaya), lalu
// menyimpan salinannya (tabel realisasi_djpm / realisasi_djpm_baris, migrasi 20261224140000).
// 1 berkas = 1 layanan = 1 bulan. Nominal diambil dari berkas bank (R1). Jumlah terbaca WAJIB sama dengan total berkas (R2).
// ---------------------------------------------------------------------------

const BULAN_VALID = [
  "JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI",
  "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER",
];
const PESAN_TOLAK = "Hanya Admin Utama yang dapat mengelola realisasi pembayaran.";
const PESAN_BULAN = "Bulan realisasi tidak valid.";
const PESAN_GALAT = "Terjadi kesalahan saat memproses data realisasi. Silakan coba lagi.";
const TANGGAL_CAIR_MIN = "2027-01-01";
const TANGGAL_CAIR_MAKS = "2028-03-31"; // pembayaran Desember 2027 bisa cair awal 2028

const bulanSah = (v: unknown): string => {
  const b = String(v ?? "").toUpperCase().trim();
  return BULAN_VALID.includes(b) ? b : "";
};

function galat(konteks: string, e: unknown) {
  if (e instanceof GalatBisnis) return { sukses: false, pesan: e.message };
  // Tanpa NIK/nama/rekening di log: hanya konteks dan pesan galatnya.
  console.error("realisasi." + konteks, e instanceof Error ? e.message : String(e));
  return { sukses: false, pesan: PESAN_GALAT };
}

/** Tanggal 'YYYY-MM-DD' yang benar-benar ada di kalender dan di rentang 2027-01-01 s.d. 2028-03-31; kosong bila tidak sah. */
function tanggalCairSah(v: unknown): string {
  const s = String(v ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return "";
  return s >= TANGGAL_CAIR_MIN && s <= TANGGAL_CAIR_MAKS ? s : "";
}

/** Layanan yang sah = yang ada di data penerima tahun aktif (dibaca dari database, bukan daftar keras). Mengembalikan nama baku, atau "". */
async function layananSah(v: unknown): Promise<{ layanan: string; semua: string[] }> {
  const rows = await sql`select distinct layanan from data_detail where tahun = ${TAHUN_AKTIF} and coalesce(layanan, '') <> ''`;
  const semua = rows.map((r: Record<string, unknown>) => String(r.layanan)).sort();
  const dicari = rapikanLayanan(v);
  const ketemu = semua.find((l) => rapikanLayanan(l) === dicari);
  return { layanan: ketemu ? rapikanLayanan(ketemu) : "", semua };
}

async function calonPenerima(daftar: MasukanRealisasi[]): Promise<CalonRealisasi[]> {
  const rekening = [...new Set(daftar.map((d) => d.rekening))];
  // translate (bukan regexp_replace): 58 ms vs 1.360 ms pada 13.045 baris produksi. Karakter yang dibuang = rapikanRekening().
  const rows = await sql`
    select id, penerima_id, nama, nama_rekening, nomor_rekening, nik, layanan, kecamatan, kelurahan
    from data_detail
    where tahun = ${TAHUN_AKTIF}
      and translate(coalesce(nomor_rekening, ''), ' .''’\`-' || chr(9) || chr(10) || chr(13) || chr(160), '')
          in (select jsonb_array_elements_text(${sql.json(rekening)}::jsonb))
  `;
  const t = (v: unknown) => (v == null ? "" : String(v));
  return rows.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    penerimaId: r.penerima_id == null ? null : Number(r.penerima_id),
    nama: t(r.nama),
    namaRekening: t(r.nama_rekening),
    nomorRekening: t(r.nomor_rekening),
    nik: t(r.nik),
    layanan: t(r.layanan),
    kecamatan: t(r.kecamatan),
    kelurahan: t(r.kelurahan),
  }));
}

/**
 * R11: baris daftar Pembayaran DJPM bulan itu (salinan beku yang dikirim ke bank) yang rekeningnya ada di berkas. Dipakai pencocokan HANYA bila
 * data penerima sekarang tidak mengenali rekening itu (penerima diarsip/dihapus/diganti rekeningnya sesudah pembayaran).
 */
async function calonUsulan(bulan: string, daftar: MasukanRealisasi[]): Promise<CalonUsulan[]> {
  const rekening = [...new Set(daftar.map((d) => d.rekening))];
  const rows = await sql`
    select p.data_detail_id, p.nik, p.nama, p.layanan, p.kecamatan, p.kelurahan, p.nomor_rekening
    from pembayaran_batch b join pembayaran_baris p on p.batch_id = b.id
    where b.tahun = ${TAHUN_AKTIF} and b.bulan = ${bulan} and b.jenis = 'DJPM'
      and translate(coalesce(p.nomor_rekening, ''), ' .''’\`-' || chr(9) || chr(10) || chr(13) || chr(160), '')
          in (select jsonb_array_elements_text(${sql.json(rekening)}::jsonb))
  `;
  const t = (v: unknown) => (v == null ? "" : String(v));
  return rows.map((r: Record<string, unknown>) => ({
    dataDetailId: r.data_detail_id == null ? null : Number(r.data_detail_id),
    nik: t(r.nik), nama: t(r.nama), layanan: t(r.layanan), kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan), nomorRekening: t(r.nomor_rekening),
  }));
}

/** Ringkasan realisasi tersimpan untuk bulan+layanan itu, atau null. */
// deno-lint-ignore no-explicit-any
async function realisasiTersimpan(db: any, bulan: string, layanan: string) {
  const rows = await db`
    select h.id, h.nama_berkas, h.total_berkas, h.total_terbaca, h.jumlah_baris, to_char(h.tanggal_cair, 'YYYY-MM-DD') as tanggal_cair,
      h.dibuat_oleh, h.dibuat_at
    from realisasi_djpm h
    where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${bulan} and h.layanan = ${layanan}
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: Number(r.id), namaBerkas: String(r.nama_berkas), jumlahBaris: Number(r.jumlah_baris), totalTerbaca: Number(r.total_terbaca),
    totalBerkas: r.total_berkas == null ? null : Number(r.total_berkas), tanggalCair: String(r.tanggal_cair),
    dibuatOleh: String(r.dibuat_oleh), dibuatAt: r.dibuat_at,
  };
}

async function adaDaftarPembayaran(bulan: string): Promise<boolean> {
  return (await waktuDaftarPembayaran(bulan)) !== null;
}

/** Kapan daftar Pembayaran DJPM bulan itu terakhir dibuat/diperbarui (rekap ikut daftar TERBARU), atau null bila belum ada. */
async function waktuDaftarPembayaran(bulan: string): Promise<unknown> {
  const r = await sql`select diperbarui_at from pembayaran_batch where tahun = ${TAHUN_AKTIF} and bulan = ${bulan} and jenis = 'DJPM' limit 1`;
  return r.length > 0 ? r[0].diperbarui_at : null;
}

/** Nomor rekening kas Dinsos (tujuan transfer gagal/retur) yang diisi Admin Utama. Baris berkas berekening ini = RETUR, bukan penerima. */
async function rekeningKas(): Promise<string[]> {
  const rows = await sql`select nomor_rekening from realisasi_rekening_kas order by id`;
  return rows.map((r: Record<string, unknown>) => String(r.nomor_rekening));
}

type Masukan = { daftar: MasukanRealisasi[]; totalBerkas: number | null };

/** Periksa semua masukan bersama dan cocokkan. Mengembalikan galat siap-kirim, atau hasil pencocokan. */
async function olah(bulan: unknown, layanan: unknown, daftar: unknown, totalBerkas: unknown) {
  const b = bulanSah(bulan);
  if (!b) return { galat: { sukses: false as const, pesan: PESAN_BULAN } };
  const l = await layananSah(layanan);
  if (!l.layanan) return { galat: { sukses: false as const, pesan: "Layanan tidak dikenal." } };
  const masukan = periksaMasukanRealisasi(daftar, totalBerkas);
  if ("pesan" in masukan) return { galat: { sukses: false as const, pesan: masukan.pesan } };
  const m: Masukan = masukan;
  const baris = cocokkanRealisasi(m.daftar, await calonPenerima(m.daftar), l.layanan, await calonUsulan(b, m.daftar), await rekeningKas());
  return { bulan: b, layanan: l.layanan, totalBerkas: m.totalBerkas, baris, ringkasan: ringkasanRealisasi(baris, m.totalBerkas, l.layanan) };
}

/** Cocokkan tanpa menulis apa pun. */
export async function pratinjauRealisasiDjpm(token: string, bulan: unknown, layanan: unknown, daftar: unknown, totalBerkas: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  try {
    const h = await olah(bulan, layanan, daftar, totalBerkas);
    if ("galat" in h) return h.galat;
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: h.bulan, layanan: h.layanan, baris: h.baris, ringkasan: h.ringkasan,
      sudahAda: await realisasiTersimpan(sql, h.bulan, h.layanan), daftarPembayaranAda: await adaDaftarPembayaran(h.bulan),
    };
  } catch (e) {
    return galat("pratinjau", e);
  }
}

/**
 * Simpan sebagai realisasi bulan+layanan. R2: bila total di berkas ada dan tidak sama dengan jumlah terbaca, DITOLAK.
 * Bila sudah ada, wajib ganti=true (hasil konfirmasi di layar; R5). Hapus + tulis dalam SATU transaksi.
 */
export async function simpanRealisasiDjpm(
  token: string, bulan: unknown, layanan: unknown, tanggalCair: unknown, namaBerkas: unknown, daftar: unknown, totalBerkas: unknown, ganti?: unknown,
) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const tanggal = tanggalCairSah(tanggalCair);
  if (!tanggal) return { sukses: false, pesan: `Tanggal cair tidak valid (isi tanggal antara ${TANGGAL_CAIR_MIN} dan ${TANGGAL_CAIR_MAKS}).` };
  try {
    const h = await olah(bulan, layanan, daftar, totalBerkas);
    if ("galat" in h) return h.galat;
    const r = h.ringkasan;
    if (h.totalBerkas !== null && h.totalBerkas !== r.totalTerbaca) {
      return {
        sukses: false,
        pesan: `Jumlah yang terbaca (Rp ${r.totalTerbaca.toLocaleString("id-ID")}) tidak sama dengan total di berkas (Rp ${h.totalBerkas.toLocaleString("id-ID")}). Berkas tidak disimpan.`,
      };
    }
    const sudahAda = await realisasiTersimpan(sql, h.bulan, h.layanan);
    if (sudahAda && ganti !== true) {
      return { sukses: false, perluKonfirmasi: true, sudahAda, pesan: `Realisasi ${h.layanan} bulan ${h.bulan} sudah ada (${sudahAda.jumlahBaris} baris).` };
    }
    const isi = h.baris.map((x: BarisRealisasi) => ({
      urutan: x.urutan, nomor_rekening: x.nomorRekening, nama_bank: x.namaBank, jumlah: x.jumlah, hasil: x.hasil,
      data_detail_id: x.dataDetailId, penerima_id: x.penerimaId, nik: x.nik, nama: x.nama, layanan_penerima: x.layananPenerima,
      kecamatan: x.kecamatan, kelurahan: x.kelurahan, ganda_di_berkas: x.gandaDiBerkas, beda_tarif: x.bedaTarif, nama_berbeda: x.namaBerbeda,
      dari_usulan: x.dariUsulan,
    }));
    // deno-lint-ignore no-explicit-any
    await sql.begin(async (trx: any) => {
      // Hanya menghapus bila user sudah menyetujui ganti. Tanpa itu, simpan ganda yang berbarengan ditolak batasan unik (tahun, bulan, layanan).
      if (ganti === true) await trx`delete from realisasi_djpm where tahun = ${TAHUN_AKTIF} and bulan = ${h.bulan} and layanan = ${h.layanan}`;
      const kepala = await trx`
        insert into realisasi_djpm (tahun, bulan, layanan, tanggal_cair, nama_berkas, total_berkas, total_terbaca, jumlah_baris, dibuat_oleh_akun_id, dibuat_oleh)
        values (${TAHUN_AKTIF}, ${h.bulan}, ${h.layanan}, ${tanggal}::date, ${String(namaBerkas ?? "").trim().slice(0, 200)}, ${h.totalBerkas},
          ${r.totalTerbaca}, ${r.jumlahBaris}, ${sesi.akunId}, ${sesi.username})
        returning id
      `;
      await trx`
        insert into realisasi_djpm_baris (
          realisasi_id, urutan, nomor_rekening, nama_bank, jumlah, hasil, data_detail_id, penerima_id, nik, nama, layanan_penerima,
          kecamatan, kelurahan, ganda_di_berkas, beda_tarif, nama_berbeda, dari_usulan
        )
        select ${kepala[0].id}::bigint, x.* from jsonb_to_recordset(${trx.json(isi)}::jsonb) as x(
          urutan int, nomor_rekening text, nama_bank text, jumlah bigint, hasil text, data_detail_id bigint, penerima_id bigint, nik text,
          nama text, layanan_penerima text, kecamatan text, kelurahan text, ganda_di_berkas boolean, beda_tarif boolean, nama_berbeda boolean,
          dari_usulan boolean
        )
      `;
    });
    return { sukses: true, bulan: h.bulan, layanan: h.layanan, ringkasan: r, pesan: `Realisasi ${h.layanan} bulan ${h.bulan} tersimpan (${r.jumlahBaris} baris).` };
  } catch (e) {
    if (e && typeof e === "object" && (e as { code?: string }).code === "23505") {
      return { sukses: false, pesan: "Realisasi bulan dan layanan ini baru saja disimpan oleh admin lain. Muat ulang, lalu ulangi bila perlu." };
    }
    return galat("simpan", e);
  }
}

/** Ringkasan per layanan untuk satu bulan + daftar layanan data tahun aktif (yang belum diimport tampil kosong di layar). */
export async function daftarRealisasiDjpm(token: string, bulan: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const rows = await sql`
      select h.id, h.layanan, h.nama_berkas, h.total_berkas, h.total_terbaca, h.jumlah_baris, to_char(h.tanggal_cair, 'YYYY-MM-DD') as tanggal_cair,
        h.dibuat_oleh, h.dibuat_at,
        (count(*) filter (where r.hasil = ${HASIL_COCOK}))::int as cocok,
        (count(*) filter (where r.hasil = ${HASIL_LAYANAN_BERBEDA}))::int as layanan_berbeda,
        (count(*) filter (where r.hasil = ${HASIL_TIDAK_DITEMUKAN}))::int as tidak_ditemukan,
        coalesce(sum(r.jumlah) filter (where r.hasil in (${HASIL_COCOK}, ${HASIL_LAYANAN_BERBEDA})), 0)::bigint as rupiah_penerima,
        coalesce(sum(r.jumlah) filter (where r.hasil = ${HASIL_TIDAK_DITEMUKAN}), 0)::bigint as rupiah_tidak_ditemukan,
        coalesce(array_agg(r.jumlah) filter (where r.hasil = ${HASIL_RETUR}), '{}') as jumlah_retur,
        (count(*) filter (where r.beda_tarif))::int as beda_tarif,
        (count(*) filter (where r.ganda_di_berkas))::int as ganda,
        (count(*) filter (where r.dari_usulan))::int as dari_usulan
      from realisasi_djpm h left join realisasi_djpm_baris r on r.realisasi_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b}
      group by h.id
      order by h.layanan
    `;
    const daftar = rows.map((r: Record<string, unknown>) => ({
      layanan: String(r.layanan),
      namaBerkas: String(r.nama_berkas),
      tanggalCair: String(r.tanggal_cair),
      dibuatOleh: String(r.dibuat_oleh),
      dibuatAt: r.dibuat_at,
      jumlahBaris: Number(r.jumlah_baris),
      totalTerbaca: Number(r.total_terbaca),
      totalBerkas: r.total_berkas == null ? null : Number(r.total_berkas),
      penerima: { orang: Number(r.cocok) + Number(r.layanan_berbeda), rupiah: Number(r.rupiah_penerima) },
      cocok: Number(r.cocok),
      layananBerbeda: Number(r.layanan_berbeda),
      tidakDitemukan: { orang: Number(r.tidak_ditemukan), rupiah: Number(r.rupiah_tidak_ditemukan) },
      retur: hitungRetur(String(r.layanan), arrayAngka(r.jumlah_retur)),
      bedaTarif: Number(r.beda_tarif),
      gandaDiBerkas: Number(r.ganda),
      dariUsulan: Number(r.dari_usulan),
    }));
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, daftar, layananData: (await layananSah("")).semua };
  } catch (e) {
    return galat("daftar", e);
  }
}

/** Baris tersimpan satu bulan+layanan (untuk Lihat dan Unduh Excel). */
export async function ambilRealisasiDjpm(token: string, bulan: unknown, layanan: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const l = (await layananSah(layanan)).layanan;
    if (!l) return { sukses: false, pesan: "Layanan tidak dikenal." };
    const kepala = await realisasiTersimpan(sql, b, l);
    if (!kepala) return { sukses: false, pesan: `Realisasi ${l} bulan ${b} belum ada.` };
    const rows = await sql`
      select urutan, nomor_rekening, nama_bank, jumlah, hasil, nik, nama, layanan_penerima, kecamatan, kelurahan,
        ganda_di_berkas, beda_tarif, nama_berbeda, dari_usulan
      from realisasi_djpm_baris where realisasi_id = ${kepala.id} order by urutan
    `;
    const baris = rows.map((r: Record<string, unknown>) => ({
      urutan: Number(r.urutan), nomorRekening: r.nomor_rekening, namaBank: r.nama_bank, jumlah: Number(r.jumlah), hasil: r.hasil,
      nik: r.nik, nama: r.nama, layananPenerima: r.layanan_penerima, kecamatan: r.kecamatan, kelurahan: r.kelurahan,
      gandaDiBerkas: r.ganda_di_berkas, bedaTarif: r.beda_tarif, namaBerbeda: r.nama_berbeda, dariUsulan: r.dari_usulan,
      // Baris RETUR diberi keterangan yang sama dengan pratinjau (tanpa tanda PERIKSA: itu hanya diketahui saat dicocokkan).
      ...(r.hasil === HASIL_RETUR ? { keterangan: keteranganRetur(l, Number(r.jumlah)).keterangan } : {}),
    }));
    // `retur` = ringkasan orang/rupiah (orang = rupiah / nominal layanan).
    const retur = hitungRetur(l, baris.filter((x) => x.hasil === HASIL_RETUR).map((x) => x.jumlah));
    const { id: _id, ...tanpaId } = kepala;
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, layanan: l, kepala: tanpaId, baris, retur };
  } catch (e) {
    return galat("ambil", e);
  }
}

export async function hapusRealisasiDjpm(token: string, bulan: unknown, layanan: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const l = (await layananSah(layanan)).layanan;
    if (!l) return { sukses: false, pesan: "Layanan tidak dikenal." };
    const rows = await sql`delete from realisasi_djpm where tahun = ${TAHUN_AKTIF} and bulan = ${b} and layanan = ${l} returning id`;
    if (rows.length === 0) return { sukses: false, pesan: `Realisasi ${l} bulan ${b} tidak ditemukan.` };
    console.log(`realisasi.hapus: ${l} ${b} ${TAHUN_AKTIF} oleh ${akses.sesi.username}`);
    return { sukses: true, pesan: `Realisasi ${l} bulan ${b} dihapus.` };
  } catch (e) {
    return galat("hapus", e);
  }
}

/** Larik bigint dari Postgres (bisa berupa string/angka/larik) menjadi larik angka. */
function arrayAngka(v: unknown): number[] {
  if (Array.isArray(v)) return v.map((x) => Number(x));
  if (typeof v === "string") return v.replace(/[{}]/g, "").split(",").filter((x) => x.trim() !== "").map((x) => Number(x));
  return [];
}

type Orang = { nik: string; nama: string; kecamatan: string; kelurahan: string; jumlah: number };

/**
 * Rekap bulan: per layanan, usulan (daftar Pembayaran DJPM yang beku) vs realisasi (COCOK + LAYANAN BERBEDA), dicocokkan lewat NIK
 * (bukan rekening: rekening bisa diperbaiki lewat Proses Retur di antara keduanya; R6). Dengan `layanan`, ikut daftar rinci dua arah.
 * Usulan dibaca apa adanya dari daftar Pembayaran bulan itu; bila daftar itu dibuat ulang sesudah realisasi, rekap ikut daftar terbaru.
 */
export async function rekapRealisasiDjpm(token: string, bulan: unknown, layananRinci?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    let rinci = "";
    if (layananRinci !== undefined && layananRinci !== null && layananRinci !== "") {
      rinci = (await layananSah(layananRinci)).layanan;
      if (!rinci) return { sukses: false, pesan: "Layanan tidak dikenal." };
    }
    const usulanRows = await sql`
      select p.layanan, p.nik, p.nama, p.kecamatan, p.kelurahan, p.jumlah_diterima
      from pembayaran_batch bt join pembayaran_baris p on p.batch_id = bt.id
      where bt.tahun = ${TAHUN_AKTIF} and bt.bulan = ${b} and bt.jenis = 'DJPM'
    `;
    const realRows = await sql`
      select h.layanan as layanan_berkas, r.nik, r.nama, r.kecamatan, r.kelurahan, r.jumlah, r.hasil
      from realisasi_djpm h join realisasi_djpm_baris r on r.realisasi_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil in (${HASIL_COCOK}, ${HASIL_LAYANAN_BERBEDA})
    `;
    const retRows = await sql`
      select h.layanan as layanan_berkas, r.jumlah
      from realisasi_djpm h join realisasi_djpm_baris r on r.realisasi_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil = ${HASIL_RETUR}
    `;
    const tdk = await sql`
      select h.layanan as layanan_berkas, count(*)::int as n, coalesce(sum(r.jumlah), 0)::bigint as rupiah
      from realisasi_djpm h join realisasi_djpm_baris r on r.realisasi_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and r.hasil = ${HASIL_TIDAK_DITEMUKAN}
      group by h.layanan
    `;
    const impor = await sql`select layanan from realisasi_djpm where tahun = ${TAHUN_AKTIF} and bulan = ${b}`;
    const sudahImpor = new Set(impor.map((r: Record<string, unknown>) => String(r.layanan)));

    const usulan = new Map<string, Map<string, Orang>>();
    for (const r of usulanRows) {
      const l = rapikanLayanan(r.layanan);
      if (!usulan.has(l)) usulan.set(l, new Map());
      usulan.get(l)!.set(String(r.nik), { nik: String(r.nik), nama: String(r.nama), kecamatan: String(r.kecamatan ?? ""), kelurahan: String(r.kelurahan ?? ""), jumlah: Number(r.jumlah_diterima) });
    }
    const real = new Map<string, Map<string, Orang>>();
    const bayarDi = new Map<string, string[]>(); // NIK -> layanan berkas tempat ia terealisasi (untuk catatan "dibayar di layanan lain")
    for (const r of realRows) {
      const l = rapikanLayanan(r.layanan_berkas);
      if (!real.has(l)) real.set(l, new Map());
      const nik = String(r.nik);
      // NIK yang tampil dua kali di satu berkas (transfer ganda) = satu orang, tetapi seluruh uang yang ditransfer ikut dijumlah.
      const sudah = real.get(l)!.get(nik);
      real.get(l)!.set(nik, sudah ? { ...sudah, jumlah: sudah.jumlah + Number(r.jumlah) } : { nik, nama: String(r.nama), kecamatan: String(r.kecamatan ?? ""), kelurahan: String(r.kelurahan ?? ""), jumlah: Number(r.jumlah) });
      if (!(bayarDi.get(nik) || []).includes(l)) bayarDi.set(nik, [...(bayarDi.get(nik) || []), l]);
    }
    const tidakDitemukan = new Map<string, { n: number; rupiah: number }>(
      tdk.map((r: Record<string, unknown>) => [rapikanLayanan(r.layanan_berkas), { n: Number(r.n), rupiah: Number(r.rupiah) }]),
    );

    const jumlahRetur = new Map<string, number[]>();
    for (const r of retRows) {
      const l = rapikanLayanan(r.layanan_berkas);
      jumlahRetur.set(l, [...(jumlahRetur.get(l) || []), Number(r.jumlah)]);
    }

    const semua = [...new Set([...usulan.keys(), ...real.keys(), ...tidakDitemukan.keys(), ...jumlahRetur.keys(), ...[...sudahImpor].map(rapikanLayanan)])].sort();
    // D4: untuk layanan yang dirinci, tiap penerima "diusulkan, belum terealisasi" diberi status retur (apakah tercatat di Data Retur bulan itu,
    // dan status laporan Lapor/Proses Retur-nya), supaya selisih yang memang retur terbedakan dari yang perlu diperiksa.
    const statusRetur = new Map<string, { dataRetur: boolean; laporan: string | null }>();
    if (rinci) {
      const u0 = usulan.get(rinci) || new Map<string, Orang>();
      const r0 = real.get(rinci) || new Map<string, Orang>();
      const niks = [...u0.keys()].filter((n) => !r0.has(n));
      if (niks.length > 0) {
        const dr = await sql`
          select distinct b.nik from retur_bulan h join retur_bulan_baris b on b.retur_bulan_id = h.id
          where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b} and b.nik in (select jsonb_array_elements_text(${sql.json(niks)}::jsonb))
        `;
        const lp = await sql`
          select nik, status from lapor_retur
          where tahun = ${TAHUN_AKTIF} and bulan = ${b} and status <> 'DIBATALKAN' and nik in (select jsonb_array_elements_text(${sql.json(niks)}::jsonb))
        `;
        const adaRetur = new Set(dr.map((x: Record<string, unknown>) => String(x.nik)));
        const laporan = new Map(lp.map((x: Record<string, unknown>) => [String(x.nik), String(x.status)]));
        for (const n of niks) statusRetur.set(n, { dataRetur: adaRetur.has(n), laporan: laporan.get(n) ?? null });
      }
    }
    const jumlahOrang = (m?: Map<string, Orang>) => ({ orang: m ? m.size : 0, rupiah: m ? [...m.values()].reduce((s, o) => s + o.jumlah, 0) : 0 });
    const layanan = semua.map((l) => {
      const u = usulan.get(l) || new Map<string, Orang>();
      const rl = real.get(l) || new Map<string, Orang>();
      const belumRealisasi = [...u.keys()].filter((n) => !rl.has(n));
      const tanpaUsulan = [...rl.keys()].filter((n) => !u.has(n));
      const us = jumlahOrang(u), re = jumlahOrang(rl), td = tidakDitemukan.get(l) || { n: 0, rupiah: 0 };
      const rt = hitungRetur(l, jumlahRetur.get(l) || []);
      return {
        layanan: l,
        sudahImport: sudahImpor.has(l),
        usulan: us,
        realisasi: re,
        selisih: { orang: re.orang - us.orang, rupiah: re.rupiah - us.rupiah },
        tidakDitemukan: { orang: td.n, rupiah: td.rupiah },
        // Retur ke rekening kas Dinsos (R0): orang = rupiah / nominal layanan. `sisaTanpaPenjelasan` = usulan - realisasi - retur; 0 = semua selisih terjelaskan.
        retur: rt,
        sisaTanpaPenjelasan: { orang: us.orang - re.orang - rt.orang, rupiah: us.rupiah - re.rupiah - rt.rupiah },
        diusulkanTidakTerealisasi: belumRealisasi.length,
        terealisasiTidakDiusulkan: tanpaUsulan.length,
        ...(l === rinci
          ? {
            daftarDiusulkanTidakTerealisasi: belumRealisasi.map((n) => ({
              ...u.get(n)!,
              dibayarDi: (bayarDi.get(n) || []).filter((x) => x !== l),
              retur: statusRetur.get(n) ?? { dataRetur: false, laporan: null },
            })),
            daftarTerealisasiTidakDiusulkan: tanpaUsulan.map((n) => rl.get(n)!),
          }
          : {}),
      };
    });
    const waktuDaftar = await waktuDaftarPembayaran(b);
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, daftarPembayaranAda: waktuDaftar !== null, daftarPembayaranPer: waktuDaftar, layanan };
  } catch (e) {
    return galat("rekap", e);
  }
}

// ---------------------------------------------------------------------------
// Rekening kas Dinsos (R0): tujuan transfer gagal/retur di berkas bank. Hanya Admin Utama. Nomor tidak pernah ditulis ke log.
// ---------------------------------------------------------------------------
const BATAS_REKENING_KAS = 5;

const kasKeLuar = (r: Record<string, unknown>) => ({
  nomorRekening: String(r.nomor_rekening), keterangan: String(r.keterangan), dibuatOleh: String(r.dibuat_oleh), dibuatAt: r.dibuat_at,
});

export async function daftarRekeningKasRealisasi(token: string) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  try {
    const rows = await sql`select nomor_rekening, keterangan, dibuat_oleh, dibuat_at from realisasi_rekening_kas order by id`;
    return { sukses: true, daftar: rows.map(kasKeLuar), batas: BATAS_REKENING_KAS };
  } catch (e) {
    return galat("kas.daftar", e);
  }
}

/** Tambah (atau ubah keterangan) rekening kas. Ditolak bila nomor itu milik penerima 2027 (agar penerima tidak berubah menjadi "retur"). */
export async function simpanRekeningKasRealisasi(token: string, nomorRekening: unknown, keterangan?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  if (typeof nomorRekening !== "string") return { sukses: false, pesan: "Nomor rekening harus berupa teks." };
  const nomor = rapikanRekening(nomorRekening);
  if (!/^[0-9]{10,20}$/.test(nomor)) return { sukses: false, pesan: "Nomor rekening harus 10-20 digit angka." };
  const ket = String(keterangan ?? "").replace(/\s+/g, " ").trim();
  if (ket.length > 100) return { sukses: false, pesan: "Keterangan terlalu panjang (maksimal 100 karakter)." };
  try {
    const milik = await sql`
      select 1 from data_detail
      where tahun = ${TAHUN_AKTIF}
        and translate(coalesce(nomor_rekening, ''), ' .''’\`-' || chr(9) || chr(10) || chr(13) || chr(160), '') = ${nomor}
      limit 1
    `;
    if (milik.length > 0) {
      return { sukses: false, pesan: "Nomor rekening ini terdaftar sebagai rekening penerima, jadi tidak bisa dijadikan rekening kas Dinsos." };
    }
    // Juga di daftar Pembayaran DJPM/BPJS tahun aktif (salinan beku yang dikirim ke bank): penerima yang sudah diarsip/diganti rekeningnya
    // tetap bisa dikenali dari sana (R11), jadi nomornya tidak boleh menjadi rekening kas.
    const diUsulan = await sql`
      select 1 from pembayaran_baris
      where tahun = ${TAHUN_AKTIF}
        and translate(coalesce(nomor_rekening, ''), ' .''’\`-' || chr(9) || chr(10) || chr(13) || chr(160), '') = ${nomor}
      limit 1
    `;
    if (diUsulan.length > 0) {
      return { sukses: false, pesan: "Nomor rekening ini ada di daftar Pembayaran sebagai rekening penerima, jadi tidak bisa dijadikan rekening kas Dinsos." };
    }
    const ada = await sql`select 1 from realisasi_rekening_kas where nomor_rekening = ${nomor}`;
    if (ada.length === 0) {
      const n = await sql`select count(*)::int as n from realisasi_rekening_kas`;
      if (Number(n[0].n) >= BATAS_REKENING_KAS) return { sukses: false, pesan: `Rekening kas maksimal ${BATAS_REKENING_KAS}. Hapus yang tidak dipakai dulu.` };
    }
    await sql`
      insert into realisasi_rekening_kas (nomor_rekening, keterangan, dibuat_oleh_akun_id, dibuat_oleh)
      values (${nomor}, ${ket}, ${sesi.akunId}, ${sesi.username})
      on conflict (nomor_rekening) do update set keterangan = excluded.keterangan
    `;
    console.log(`realisasi.kas.simpan: oleh ${sesi.username}`);
    const rows = await sql`select nomor_rekening, keterangan, dibuat_oleh, dibuat_at from realisasi_rekening_kas order by id`;
    return { sukses: true, daftar: rows.map(kasKeLuar), batas: BATAS_REKENING_KAS, pesan: ada.length === 0 ? "Rekening kas ditambahkan." : "Keterangan rekening kas diperbarui." };
  } catch (e) {
    if (e && typeof e === "object" && (e as { code?: string }).code === "23505") {
      return { sukses: false, pesan: "Rekening kas ini baru saja ditambahkan admin lain. Muat ulang." };
    }
    return galat("kas.simpan", e);
  }
}

/**
 * Hapus rekening kas. Realisasi yang SUDAH tersimpan tidak berubah (hasil RETUR-nya tetap, salinan beku); hanya pratinjau/simpan berikutnya
 * yang tidak mengenali rekening itu lagi.
 */
export async function hapusRekeningKasRealisasi(token: string, nomorRekening: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  if (typeof nomorRekening !== "string") return { sukses: false, pesan: "Nomor rekening harus berupa teks." };
  const nomor = rapikanRekening(nomorRekening);
  try {
    const rows = await sql`delete from realisasi_rekening_kas where nomor_rekening = ${nomor} returning id`;
    if (rows.length === 0) return { sukses: false, pesan: "Rekening kas tidak ditemukan." };
    console.log(`realisasi.kas.hapus: oleh ${sesi.username}`);
    const sisa = await sql`select nomor_rekening, keterangan, dibuat_oleh, dibuat_at from realisasi_rekening_kas order by id`;
    return { sukses: true, daftar: sisa.map(kasKeLuar), batas: BATAS_REKENING_KAS, pesan: "Rekening kas dihapus." };
  } catch (e) {
    return galat("kas.hapus", e);
  }
}
