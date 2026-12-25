import { sql } from "../_shared/db.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { GalatBisnis, wajibUtama } from "../_shared/aksesUtama.ts";
import {
  awalBulan,
  BarisBpjs,
  BULAN_BPJS,
  CalonDataBpjs,
  CalonUsulanBpjs,
  cocokkanBpjs,
  HASIL_DIUSULKAN,
  HASIL_TIDAK_ADA,
  HASIL_TIDAK_DIUSULKAN,
  IURAN_STANDAR,
  MasukanBpjs,
  periksaMasukanBpjs,
  rekapBpjs,
  ringkasanBpjs,
} from "../_shared/realisasiBpjsCocok.ts";

// ---------------------------------------------------------------------------
// Realisasi BPJS TK (menu Pembayaran > Realisasi, khusus Admin Utama). Rencana: plans/plan-realisasi-bpjs.md (bagian 6.3).
// Invoice BPJS Ketenagakerjaan (.xls) dibaca di BROWSER (public/js/realisasi-bpjs-baca-berkas.js); server menerima larik ringkas per baris,
// MENCOCOKKAN ULANG sendiri (lewat NIK) ke daftar Pembayaran BPJS bulan itu dan data penerima tahun aktif -- data penerima kiriman browser
// tidak pernah dipercaya -- lalu menyimpan salinannya (tabel realisasi_bpjs / realisasi_bpjs_baris, migrasi realisasi_bpjs).
// 1 invoice = 1 bulan. Rupiah = Total Iuran invoice. Yang TIDAK ADA DI 2027 atau berstatus nonaktif TIDAK dibayarkan (disimpan terpisah).
// ---------------------------------------------------------------------------

const PESAN_TOLAK = "Hanya Admin Utama yang dapat mengelola realisasi pembayaran.";
const PESAN_BULAN = "Bulan realisasi tidak valid.";
const PESAN_GALAT = "Terjadi kesalahan saat memproses data realisasi BPJS TK. Silakan coba lagi.";
const BARIS_PER_HALAMAN = 5000;
const MAKS_PERLU_DIPERIKSA = 3000;
const TAHUN_LALU = TAHUN_AKTIF - 1;

const bulanSah = (v: unknown): string => {
  const b = String(v ?? "").toUpperCase().trim();
  return BULAN_BPJS.includes(b) ? b : "";
};

function galat(konteks: string, e: unknown) {
  if (e instanceof GalatBisnis) return { sukses: false, pesan: e.message };
  // Tanpa NIK/nama di log: hanya konteks dan pesan galatnya.
  console.error("realisasiBpjs." + konteks, e instanceof Error ? e.message : String(e));
  return { sukses: false, pesan: PESAN_GALAT };
}

const t = (v: unknown) => (v == null ? "" : String(v));
const angka = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v)));

/** Seluruh daftar Pembayaran BPJS bulan itu (salinan beku yang dikirim ke BPJS TK). */
async function ambilUsulan(bulan: string, denganStatus = false): Promise<CalonUsulanBpjs[]> {
  const rows = denganStatus
    ? await sql`
      select p.nik, p.data_detail_id, p.nama, p.layanan, p.kecamatan, p.kelurahan, p.umur, p.jumlah_potongan, d.status as status_sekarang
      from pembayaran_batch b join pembayaran_baris p on p.batch_id = b.id
        left join data_detail d on d.id = p.data_detail_id and d.tahun = ${TAHUN_AKTIF}
      where b.tahun = ${TAHUN_AKTIF} and b.bulan = ${bulan} and b.jenis = 'BPJS'
    `
    : await sql`
      select p.nik, p.data_detail_id, p.nama, p.layanan, p.kecamatan, p.kelurahan, p.umur, p.jumlah_potongan
      from pembayaran_batch b join pembayaran_baris p on p.batch_id = b.id
      where b.tahun = ${TAHUN_AKTIF} and b.bulan = ${bulan} and b.jenis = 'BPJS'
    `;
  return rows.map((r: Record<string, unknown>) => ({
    nik: t(r.nik), dataDetailId: r.data_detail_id == null ? null : Number(r.data_detail_id), nama: t(r.nama), layanan: t(r.layanan),
    kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan), umur: angka(r.umur), jumlahPotongan: Number(r.jumlah_potongan) || 0,
    ...(denganStatus ? { statusSekarang: t(r.status_sekarang) } : {}),
  }));
}

/**
 * Data penerima tahun aktif yang NIK-nya ada di invoice, ditambah (cadangan) baris dengan id tertentu (data_detail_id daftar usulan untuk NIK yang
 * tidak ditemukan; mis. NIK penerima dikoreksi sesudah daftar dibuat). tgl_status (timestamptz, tanggal kejadian 00.00 WIB) -> tanggal WIB.
 */
async function ambilData(niks: string[], ids: number[] = []): Promise<CalonDataBpjs[]> {
  const rows = ids.length === 0
    ? await sql`
      select id, nik, nama, layanan, kecamatan, kelurahan, umur, status,
        ((tgl_status at time zone 'Asia/Jakarta')::date)::text as tgl_status
      from data_detail
      where tahun = ${TAHUN_AKTIF} and nik in (select jsonb_array_elements_text(${sql.json(niks)}::jsonb))
    `
    : await sql`
      select id, nik, nama, layanan, kecamatan, kelurahan, umur, status,
        ((tgl_status at time zone 'Asia/Jakarta')::date)::text as tgl_status
      from data_detail
      where tahun = ${TAHUN_AKTIF} and id in (select (jsonb_array_elements_text(${sql.json(ids)}::jsonb))::bigint)
    `;
  return rows.map((r: Record<string, unknown>) => ({
    id: Number(r.id), nik: t(r.nik), nama: t(r.nama), layanan: t(r.layanan), kecamatan: t(r.kecamatan), kelurahan: t(r.kelurahan),
    umur: angka(r.umur), status: t(r.status), tglStatus: r.tgl_status == null ? null : t(r.tgl_status),
  }));
}

/** NIK (dari yang diminta) yang ada di data tahun lalu: hanya penjelasan "ada di data 2026". */
async function ambilNik2026(niks: string[]): Promise<string[]> {
  if (niks.length === 0) return [];
  const rows = await sql`
    select distinct nik from data_detail
    where tahun = ${TAHUN_LALU} and nik in (select jsonb_array_elements_text(${sql.json(niks)}::jsonb))
  `;
  return rows.map((r: Record<string, unknown>) => t(r.nik));
}

async function waktuDaftarPembayaran(bulan: string): Promise<unknown> {
  const r = await sql`select diperbarui_at from pembayaran_batch where tahun = ${TAHUN_AKTIF} and bulan = ${bulan} and jenis = 'BPJS' limit 1`;
  return r.length > 0 ? r[0].diperbarui_at : null;
}

/** Ringkasan kepala realisasi tersimpan untuk bulan itu, atau null. */
// deno-lint-ignore no-explicit-any
async function realisasiTersimpan(db: any, bulan: string) {
  const rows = await db`
    select id, nama_berkas, nomor_wadah, jumlah_baris, total_iuran, total_dibayar, dibuat_oleh, dibuat_at
    from realisasi_bpjs where tahun = ${TAHUN_AKTIF} and bulan = ${bulan}
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: Number(r.id), namaBerkas: t(r.nama_berkas), nomorWadah: t(r.nomor_wadah), jumlahBaris: Number(r.jumlah_baris),
    totalIuran: Number(r.total_iuran), totalDibayar: Number(r.total_dibayar), dibuatOleh: t(r.dibuat_oleh), dibuatAt: r.dibuat_at,
  };
}

/** Ringkasan kepala tanpa id internal (untuk dikirim ke browser). */
function tanpaId<T extends { id: number }>(k: T | null): Omit<T, "id"> | null {
  if (!k) return null;
  const { id: _id, ...sisa } = k;
  return sisa;
}

/** Periksa masukan dan cocokkan (tanpa menulis). Mengembalikan galat siap-kirim, atau hasil pencocokan. */
async function olah(bulan: unknown, daftar: unknown) {
  const b = bulanSah(bulan);
  if (!b) return { galat: { sukses: false as const, pesan: PESAN_BULAN } };
  const masukan = periksaMasukanBpjs(daftar);
  if ("pesan" in masukan) return { galat: { sukses: false as const, pesan: masukan.pesan } };
  const m: MasukanBpjs[] = masukan.daftar;
  const niks = [...new Set(m.map((x) => x.nik))];
  const usulan = await ambilUsulan(b);
  const data = await ambilData(niks);
  const ada2027 = new Set(data.map((d) => d.nik));
  // Cadangan lewat data_detail_id: NIK invoice tidak ada di data, tetapi ada di daftar usulan yang menyimpan id penerimanya.
  const idUsulan = new Map(usulan.map((u) => [u.nik, u.dataDetailId]));
  const sudahId = new Set(data.map((d) => d.id));
  const ids = [...new Set(niks.filter((n) => !ada2027.has(n)).map((n) => idUsulan.get(n)).filter((i): i is number => typeof i === "number" && !sudahId.has(i)))];
  if (ids.length > 0) data.push(...await ambilData([], ids));
  const dikenaliLewatId = new Set(ids.filter((i) => data.some((d) => d.id === i)));
  const nik2026 = await ambilNik2026(niks.filter((n) => !ada2027.has(n) && !dikenaliLewatId.has(idUsulan.get(n) ?? -1)));
  const baris = cocokkanBpjs(m, usulan, data, nik2026, awalBulan(TAHUN_AKTIF, b));
  const waktu = await waktuDaftarPembayaran(b);
  return { bulan: b, baris, usulan, ringkasan: ringkasanBpjs(baris, usulan, waktu !== null), waktuDaftar: waktu };
}

const tandaBpjs = (x: BarisBpjs) => x.catatanBpjs.split("; ").some((s) => s !== "" && !s.startsWith("Usia:"));
const perluDiperiksa = (x: BarisBpjs) =>
  !x.dibayar || x.hasil === HASIL_TIDAK_DIUSULKAN || x.gandaDiBerkas || x.namaBerbeda || tandaBpjs(x) || x.totalIuran !== IURAN_STANDAR || x.keterangan !== "";

/** Cocokkan tanpa menulis apa pun. Mengembalikan ringkasan + baris yang perlu diperiksa (maks. 3.000), bukan seluruh invoice. */
export async function pratinjauRealisasiBpjs(token: string, bulan: unknown, daftar: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  try {
    const h = await olah(bulan, daftar);
    if ("galat" in h) return h.galat;
    const periksa = h.baris.filter(perluDiperiksa);
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: h.bulan, ringkasan: h.ringkasan,
      perluDiperiksa: periksa.slice(0, MAKS_PERLU_DIPERIKSA), jumlahPerluDiperiksa: periksa.length,
      sudahAda: tanpaId(await realisasiTersimpan(sql, h.bulan)), daftarPembayaranAda: h.waktuDaftar !== null, daftarPembayaranPer: h.waktuDaftar,
    };
  } catch (e) {
    return galat("pratinjau", e);
  }
}

/**
 * Simpan sebagai realisasi bulan itu. Pencocokan DIULANG di sini. Bila sudah ada, wajib ganti=true (hasil konfirmasi di layar; BR8).
 * Hapus + tulis dalam SATU transaksi. total_dibayar dihitung server = jumlah Total Iuran baris yang dibayar.
 */
export async function simpanRealisasiBpjs(token: string, bulan: unknown, namaBerkas: unknown, nomorWadah: unknown, daftar: unknown, ganti?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  try {
    const h = await olah(bulan, daftar);
    if ("galat" in h) return h.galat;
    const sudahAda = await realisasiTersimpan(sql, h.bulan);
    if (sudahAda && ganti !== true) {
      return { sukses: false, perluKonfirmasi: true, sudahAda: tanpaId(sudahAda), pesan: `Realisasi BPJS TK bulan ${h.bulan} sudah ada (${sudahAda.jumlahBaris} baris).` };
    }
    const r = h.ringkasan;
    const berkas = String(namaBerkas ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
    const wadah = String(nomorWadah ?? "").replace(/[^0-9, ]/g, "").trim().slice(0, 100);
    const isi = h.baris.map((x: BarisBpjs) => ({
      urutan: x.urutan, nik: x.nik, nama_bpjs: x.namaBpjs, kode_pekerjaan: x.kodePekerjaan, paket: x.paket, bulan_program: x.bulanProgram,
      iuran_jht: x.iuranJht, iuran_jkk: x.iuranJkk, iuran_jkm: x.iuranJkm, total_iuran: x.totalIuran, catatan_bpjs: x.catatanBpjs,
      hasil: x.hasil, dibayar: x.dibayar, tgl_status: x.tglStatus, data_detail_id: x.dataDetailId, nama: x.nama, layanan: x.layanan,
      kecamatan: x.kecamatan, kelurahan: x.kelurahan, umur: x.umur, status_data: x.statusData,
      ganda_di_berkas: x.gandaDiBerkas, nama_berbeda: x.namaBerbeda, ada_di_2026: x.adaDi2026,
    }));
    // deno-lint-ignore no-explicit-any
    await sql.begin(async (trx: any) => {
      // Hanya menghapus bila user sudah menyetujui ganti. Tanpa itu, simpan ganda yang berbarengan ditolak batasan unik (tahun, bulan).
      if (ganti === true) await trx`delete from realisasi_bpjs where tahun = ${TAHUN_AKTIF} and bulan = ${h.bulan}`;
      const kepala = await trx`
        insert into realisasi_bpjs (tahun, bulan, nama_berkas, nomor_wadah, jumlah_baris, total_iuran, total_dibayar, dibuat_oleh_akun_id, dibuat_oleh)
        values (${TAHUN_AKTIF}, ${h.bulan}, ${berkas}, ${wadah}, ${r.jumlahBaris}, ${r.totalInvoice.rupiah}, ${r.dibayar.rupiah}, ${sesi.akunId}, ${sesi.username})
        returning id
      `;
      await trx`
        insert into realisasi_bpjs_baris (
          realisasi_id, urutan, nik, nama_bpjs, kode_pekerjaan, paket, bulan_program, iuran_jht, iuran_jkk, iuran_jkm, total_iuran, catatan_bpjs,
          hasil, dibayar, tgl_status, data_detail_id, nama, layanan, kecamatan, kelurahan, umur, status_data, ganda_di_berkas, nama_berbeda, ada_di_2026
        )
        select ${kepala[0].id}::bigint, x.* from jsonb_to_recordset(${trx.json(isi)}::jsonb) as x(
          urutan int, nik text, nama_bpjs text, kode_pekerjaan text, paket text, bulan_program int, iuran_jht int, iuran_jkk int, iuran_jkm int,
          total_iuran int, catatan_bpjs text, hasil text, dibayar boolean, tgl_status date, data_detail_id bigint, nama text, layanan text,
          kecamatan text, kelurahan text, umur int, status_data text, ganda_di_berkas boolean, nama_berbeda boolean, ada_di_2026 boolean
        )
      `;
    });
    return { sukses: true, bulan: h.bulan, ringkasan: r, pesan: `Realisasi BPJS TK bulan ${h.bulan} tersimpan (${r.jumlahBaris} baris).` };
  } catch (e) {
    if (e && typeof e === "object" && (e as { code?: string }).code === "23505") {
      return { sukses: false, pesan: "Realisasi bulan ini baru saja disimpan oleh admin lain. Muat ulang, lalu ulangi bila perlu." };
    }
    return galat("simpan", e);
  }
}

/** Ringkasan 12 bulan: satu entri per bulan yang sudah diimport (urutan kalender). Yang belum diimport tidak ada di daftar. */
export async function daftarRealisasiBpjs(token: string) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  try {
    const rows = await sql`
      select h.id, h.bulan, h.nama_berkas, h.nomor_wadah, h.jumlah_baris, h.total_iuran, h.total_dibayar, h.dibuat_oleh, h.dibuat_at,
        (count(*) filter (where r.hasil = ${HASIL_DIUSULKAN}))::int as diusulkan_n,
        coalesce(sum(r.total_iuran) filter (where r.hasil = ${HASIL_DIUSULKAN}), 0)::bigint as diusulkan_rp,
        (count(*) filter (where r.hasil = ${HASIL_TIDAK_DIUSULKAN}))::int as tidak_diusulkan_n,
        coalesce(sum(r.total_iuran) filter (where r.hasil = ${HASIL_TIDAK_DIUSULKAN}), 0)::bigint as tidak_diusulkan_rp,
        (count(*) filter (where r.hasil = ${HASIL_TIDAK_ADA}))::int as tidak_ada_n,
        coalesce(sum(r.total_iuran) filter (where r.hasil = ${HASIL_TIDAK_ADA}), 0)::bigint as tidak_ada_rp,
        (count(*) filter (where r.hasil = ${HASIL_TIDAK_ADA} and r.ada_di_2026))::int as tidak_ada_2026_n,
        (count(*) filter (where r.hasil <> ${HASIL_TIDAK_ADA} and not r.dibayar))::int as nonaktif_n,
        coalesce(sum(r.total_iuran) filter (where r.hasil <> ${HASIL_TIDAK_ADA} and not r.dibayar), 0)::bigint as nonaktif_rp,
        (count(*) filter (where r.dibayar))::int as dibayar_n,
        (count(*) filter (where r.ganda_di_berkas))::int as ganda
      from realisasi_bpjs h left join realisasi_bpjs_baris r on r.realisasi_id = h.id
      where h.tahun = ${TAHUN_AKTIF}
      group by h.id
    `;
    const takDitagih = await sql`
      select h.bulan, count(*)::int as n, coalesce(sum(p.jumlah_potongan), 0)::bigint as rupiah
      from realisasi_bpjs h
        join pembayaran_batch b on b.tahun = h.tahun and b.bulan = h.bulan and b.jenis = 'BPJS'
        join pembayaran_baris p on p.batch_id = b.id
      where h.tahun = ${TAHUN_AKTIF}
        and not exists (select 1 from realisasi_bpjs_baris r where r.realisasi_id = h.id and r.nik = p.nik)
      group by h.bulan
    `;
    const tt = new Map<string, { orang: number; rupiah: number }>(
      takDitagih.map((r: Record<string, unknown>) => [t(r.bulan), { orang: Number(r.n), rupiah: Number(r.rupiah) }]),
    );
    const daftar = rows
      .map((r: Record<string, unknown>) => ({
        bulan: t(r.bulan), namaBerkas: t(r.nama_berkas), nomorWadah: t(r.nomor_wadah), dibuatOleh: t(r.dibuat_oleh), dibuatAt: r.dibuat_at,
        jumlahBaris: Number(r.jumlah_baris),
        totalInvoice: { orang: Number(r.jumlah_baris), rupiah: Number(r.total_iuran) },
        dibayar: { orang: Number(r.dibayar_n), rupiah: Number(r.total_dibayar) },
        diusulkan: { orang: Number(r.diusulkan_n), rupiah: Number(r.diusulkan_rp) },
        tidakDiusulkan: { orang: Number(r.tidak_diusulkan_n), rupiah: Number(r.tidak_diusulkan_rp) },
        tidakDibayarkan: {
          orang: Number(r.tidak_ada_n) + Number(r.nonaktif_n), rupiah: Number(r.tidak_ada_rp) + Number(r.nonaktif_rp),
          tidakAda: Number(r.tidak_ada_n), tidakAdaAdaDi2026: Number(r.tidak_ada_2026_n), nonaktif: Number(r.nonaktif_n),
        },
        diusulkanTidakDitagih: tt.get(t(r.bulan)) || { orang: 0, rupiah: 0 },
        gandaDiBerkas: Number(r.ganda),
      }))
      .sort((a: { bulan: string }, b: { bulan: string }) => BULAN_BPJS.indexOf(a.bulan) - BULAN_BPJS.indexOf(b.bulan));
    return { sukses: true, tahun: TAHUN_AKTIF, daftar };
  } catch (e) {
    return galat("daftar", e);
  }
}

/** Baris tersimpan satu bulan, per halaman (5.000 baris/halaman; untuk Lihat dan Unduh Excel). */
export async function ambilRealisasiBpjs(token: string, bulan: unknown, halaman?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  const hal = typeof halaman === "number" && Number.isSafeInteger(halaman) && halaman >= 1 ? halaman : 1;
  try {
    const kepala = await realisasiTersimpan(sql, b);
    if (!kepala) return { sukses: false, pesan: `Realisasi BPJS TK bulan ${b} belum ada.` };
    const rows = await sql`
      select urutan, nik, nama_bpjs, kode_pekerjaan, paket, bulan_program, iuran_jht, iuran_jkk, iuran_jkm, total_iuran, catatan_bpjs,
        hasil, dibayar, to_char(tgl_status, 'YYYY-MM-DD') as tgl_status, nama, layanan, kecamatan, kelurahan, umur, status_data,
        ganda_di_berkas, nama_berbeda, ada_di_2026
      from realisasi_bpjs_baris where realisasi_id = ${kepala.id}
      order by urutan limit ${BARIS_PER_HALAMAN} offset ${(hal - 1) * BARIS_PER_HALAMAN}
    `;
    const baris = rows.map((r: Record<string, unknown>) => ({
      urutan: Number(r.urutan), nik: r.nik, namaBpjs: r.nama_bpjs, kodePekerjaan: r.kode_pekerjaan, paket: r.paket, bulanProgram: Number(r.bulan_program),
      iuranJht: Number(r.iuran_jht), iuranJkk: Number(r.iuran_jkk), iuranJkm: Number(r.iuran_jkm), totalIuran: Number(r.total_iuran),
      catatanBpjs: r.catatan_bpjs, hasil: r.hasil, dibayar: r.dibayar, tglStatus: r.tgl_status ?? null, nama: r.nama, layanan: r.layanan,
      kecamatan: r.kecamatan, kelurahan: r.kelurahan, umur: r.umur == null ? null : Number(r.umur), statusData: r.status_data,
      gandaDiBerkas: r.ganda_di_berkas, namaBerbeda: r.nama_berbeda, adaDi2026: r.ada_di_2026,
    }));
    const { id: _id, ...tanpaId } = kepala;
    return {
      sukses: true, tahun: TAHUN_AKTIF, bulan: b, kepala: tanpaId, baris, halaman: hal,
      totalHalaman: Math.max(1, Math.ceil(kepala.jumlahBaris / BARIS_PER_HALAMAN)), barisPerHalaman: BARIS_PER_HALAMAN,
    };
  } catch (e) {
    return galat("ambil", e);
  }
}

export async function hapusRealisasiBpjs(token: string, bulan: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const rows = await sql`delete from realisasi_bpjs where tahun = ${TAHUN_AKTIF} and bulan = ${b} returning id`;
    if (rows.length === 0) return { sukses: false, pesan: `Realisasi BPJS TK bulan ${b} tidak ditemukan.` };
    console.log(`realisasiBpjs.hapus: ${b} ${TAHUN_AKTIF} oleh ${akses.sesi.username}`);
    return { sukses: true, pesan: `Realisasi BPJS TK bulan ${b} dihapus.` };
  } catch (e) {
    return galat("hapus", e);
  }
}

/**
 * Rekap bulan: per layanan, usulan (daftar Pembayaran BPJS bulan itu, beku) vs DIBAYAR (invoice tersimpan), lewat NIK. Dengan `layananRinci`
 * ('*' = semua layanan, untuk Excel) ikut daftar dua arah. Usulan dibaca dari daftar TERBARU bulan itu dan waktunya disebut.
 */
export async function rekapRealisasiBpjs(token: string, bulan: unknown, layananRinci?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const kepala = await realisasiTersimpan(sql, b);
    if (!kepala) return { sukses: false, pesan: `Realisasi BPJS TK bulan ${b} belum ada.` };
    const rinci = layananRinci === undefined || layananRinci === null ? "" : String(layananRinci);
    const rows = await sql`
      select nik, hasil, dibayar, nama, layanan, kecamatan, kelurahan, umur, status_data, total_iuran
      from realisasi_bpjs_baris where realisasi_id = ${kepala.id}
    `;
    const baris = rows.map((r: Record<string, unknown>) => ({
      nik: t(r.nik), hasil: t(r.hasil), dibayar: r.dibayar === true, nama: t(r.nama), layanan: t(r.layanan), kecamatan: t(r.kecamatan),
      kelurahan: t(r.kelurahan), umur: angka(r.umur), statusData: t(r.status_data), totalIuran: Number(r.total_iuran),
    })) as unknown as BarisBpjs[];
    const usulan = await ambilUsulan(b, true);
    const waktu = await waktuDaftarPembayaran(b);
    const hasil = rekapBpjs(baris, usulan, rinci);
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, daftarPembayaranAda: waktu !== null, daftarPembayaranPer: waktu, ...hasil };
  } catch (e) {
    return galat("rekap", e);
  }
}
