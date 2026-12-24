import { sql } from "../_shared/db.ts";
import { TAHUN_AKTIF } from "../_shared/config.ts";
import { GalatBisnis, wajibUtama } from "../_shared/aksesUtama.ts";
import { panggilGasCadangan } from "../_shared/gasDrive.ts";
import {
  CalonPenerima,
  cocokkan,
  HASIL_COCOK,
  HASIL_NAMA_BERBEDA,
  HASIL_TIDAK_DITEMUKAN,
  MasukanBank,
  periksaMasukan,
  ringkasan,
} from "../_shared/returCocok.ts";

// ---------------------------------------------------------------------------
// Data retur bulanan (Tools > Retur, khusus Admin Utama). Rencana: plans/plan-tools-pembayaran-retur.md (T3).
// Excel bank (nomor rekening + nama) dibaca di BROWSER; server menerima daftarnya, mencocokkan ke data_detail tahun aktif,
// dan menyimpan SALINAN hasilnya per bulan (tabel retur_bulan / retur_bulan_baris, migrasi 20261221230000).
// Simpan selalu mencocokkan ulang di server: isi data penerima dari browser tidak pernah dipercaya.
// ---------------------------------------------------------------------------

const BULAN_VALID = [
  "JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI",
  "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER",
];
const PESAN_TOLAK = "Hanya Admin Utama yang dapat mengelola data retur.";
const PESAN_BULAN = "Bulan retur tidak valid.";
const MAKS_BASE64_CADANGAN = 4 * 1024 * 1024; // sama dengan batas di gas/cadangan-retur/Kode.gs
const PESAN_GALAT = "Terjadi kesalahan saat memproses data retur. Silakan coba lagi.";

const bulanSah = (v: unknown): string => {
  const b = String(v ?? "").toUpperCase().trim();
  return BULAN_VALID.includes(b) ? b : "";
};

function galat(konteks: string, e: unknown) {
  if (e instanceof GalatBisnis) return { sukses: false, pesan: e.message };
  console.error("returBulanan." + konteks, e);
  return { sukses: false, pesan: PESAN_GALAT };
}

async function calonPenerima(daftar: MasukanBank[]): Promise<CalonPenerima[]> {
  const rekening = [...new Set(daftar.map((d) => d.rekening))];
  // translate (bukan regexp_replace): 58 ms vs 1.360 ms pada 13.045 baris produksi. Karakter yang dibuang = rapikanRekening().
  const rows = await sql`
    select id, nama, nama_rekening, nomor_rekening, nik, jenis_kelamin, alamat, layanan, kecamatan, kelurahan, no_kontak
    from data_detail
    where tahun = ${TAHUN_AKTIF}
      and translate(coalesce(nomor_rekening, ''), ' .''’\`-' || chr(9) || chr(10) || chr(13) || chr(160), '')
          in (select jsonb_array_elements_text(${sql.json(rekening)}::jsonb))
  `;
  const t = (v: unknown) => (v == null ? "" : String(v));
  return rows.map((r: Record<string, unknown>) => ({
    id: Number(r.id),
    nama: t(r.nama),
    namaRekening: t(r.nama_rekening),
    nomorRekening: t(r.nomor_rekening),
    nik: t(r.nik),
    jenisKelamin: t(r.jenis_kelamin),
    alamat: t(r.alamat),
    layanan: t(r.layanan),
    kecamatan: t(r.kecamatan),
    kelurahan: t(r.kelurahan),
    noKontak: t(r.no_kontak),
  }));
}

// STATUS baris retur DIHITUNG SAAT DIBACA dari tabel lapor_retur (tab Lapor Retur; plans/plan-lapor-retur.md bagian 5.4), bukan disimpan:
// Import Excel bulan yang sama menimpa baris retur, sedangkan laporan tetap. Kunci penghubung = (tahun, bulan, NIK). Laporan DIBATALKAN
// tidak dihitung. Tanpa laporan aktif, status tersimpan ("BELUM DIUSULKAN UNTUK PERBAIKAN RETUR") yang tampil.
// URUTAN RILIS: tabel lapor_retur (migrasi 20261222120000) harus sudah ada sebelum kode ini di-deploy.
const TEKS_STATUS_LAPOR: Record<string, string> = {
  "DIUSULKAN": "SUDAH DIUSULKAN UNTUK PERBAIKAN RETUR",
  "DIPROSES": "PERBAIKAN RETUR SEDANG DIPROSES",
  "KENDALA": "PERBAIKAN RETUR TERKENDALA",
  "SUDAH DIBAYARKAN": "PERBAIKAN RETUR SUDAH DIBAYARKAN",
};

type StatusLaporan = { status: string; kendala: string };

/** Peta NIK -> status laporan aktif (dan alasan kendala bila ada) untuk satu bulan. */
async function statusLaporanBulan(bulan: string): Promise<Map<string, StatusLaporan>> {
  const rows = await sql`
    select nik, status, kendala from lapor_retur
    where tahun = ${TAHUN_AKTIF} and bulan = ${bulan} and status <> 'DIBATALKAN'
  `;
  const peta = new Map<string, StatusLaporan>();
  for (const r of rows) peta.set(String(r.nik), { status: String(r.status), kendala: String(r.kendala ?? "") });
  return peta;
}

/**
 * Status yang ditampilkan/diunduh untuk satu baris retur. Baris tanpa NIK (tidak cocok) tidak pernah punya laporan.
 * Laporan KENDALA menyertakan alasannya: "PERBAIKAN RETUR TERKENDALA: REKENING DALAM STATUS DORMAN" (plan-proses-retur 7.5).
 */
function statusTampil(nik: unknown, statusTersimpan: unknown, peta: Map<string, StatusLaporan>): string {
  const n = String(nik ?? "");
  const lapor = n ? peta.get(n) : undefined;
  if (!lapor) return String(statusTersimpan ?? "");
  const teks = TEKS_STATUS_LAPOR[lapor.status] || lapor.status;
  return lapor.status === "KENDALA" && lapor.kendala ? `${teks}: ${lapor.kendala}` : teks;
}

async function jumlahLaporanBulan(bulan: string): Promise<number> {
  const r = await sql`
    select count(*)::int as n from lapor_retur where tahun = ${TAHUN_AKTIF} and bulan = ${bulan} and status <> 'DIBATALKAN'
  `;
  return Number(r[0]?.n ?? 0);
}

/**
 * K14 (plan-proses-retur): laporan bulan itu yang sudah DIPROSES, TERKENDALA, atau SUDAH DIBAYARKAN, ditambah laporan yang pernah masuk
 * gelombang perbaikan (daftar beku bendahara memuat NIK dari Data Retur bulan ini). Selama ada, Data Retur bulan itu tidak boleh diganti/dihapus:
 * Proses Retur dan Excel bendahara bergantung padanya. Laporan yang masih DIUSULKAN (belum pernah diproses) tidak menghalangi.
 */
// deno-lint-ignore no-explicit-any
async function jumlahLaporanTerproses(db: any, bulan: string): Promise<number> {
  const r = await db`
    select count(*)::int as n from lapor_retur l
    where l.tahun = ${TAHUN_AKTIF} and l.bulan = ${bulan}
      and (l.status in ('DIPROSES', 'KENDALA', 'SUDAH DIBAYARKAN')
           or (l.status <> 'DIBATALKAN' and exists (select 1 from retur_perbaikan_baris b where b.laporan_id = l.id)))
  `;
  return Number(r[0]?.n ?? 0);
}

const pesanTerproses = (aksi: string, bulan: string, n: number) =>
  `Data retur bulan ${bulan} tidak dapat ${aksi}: sudah ada ${n} laporan yang diproses, terkendala, atau dibayarkan. Selesaikan atau batalkan prosesnya di tab Proses Retur lebih dulu.`;

async function dataTersimpan(bulan: string) {
  const rows = await sql`
    select h.id, h.nama_berkas, h.dibuat_oleh, h.dibuat_at, count(b.id)::int as jumlah
    from retur_bulan h left join retur_bulan_baris b on b.retur_bulan_id = h.id
    where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${bulan}
    group by h.id
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    jumlah: Number(r.jumlah), namaBerkas: r.nama_berkas, dibuatOleh: r.dibuat_oleh, dibuatAt: r.dibuat_at,
    laporan: await jumlahLaporanBulan(bulan), terproses: await jumlahLaporanTerproses(sql, bulan),
  };
}

/** Cocokkan tanpa menulis apa pun. */
export async function pratinjauReturBulanan(token: string, bulan: unknown, daftar: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  const masukan = periksaMasukan(daftar);
  if ("pesan" in masukan) return { sukses: false, pesan: masukan.pesan };
  try {
    const peta = await statusLaporanBulan(b);
    const baris = cocokkan(masukan.daftar, await calonPenerima(masukan.daftar)).map((r) => ({ ...r, status: statusTampil(r.nik, r.status, peta) }));
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, baris, ringkasan: ringkasan(baris), sudahAda: await dataTersimpan(b) };
  } catch (e) {
    return galat("pratinjau", e);
  }
}

/** Simpan sebagai data retur bulan N. Bila bulan itu sudah ada, wajib timpa=true (hasil konfirmasi di layar). */
export async function simpanReturBulanan(token: string, bulan: unknown, namaBerkas: unknown, daftar: unknown, timpa?: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const { sesi } = akses;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  const masukan = periksaMasukan(daftar);
  if ("pesan" in masukan) return { sukses: false, pesan: masukan.pesan };
  try {
    const sudahAda = await dataTersimpan(b);
    if (sudahAda && timpa !== true) {
      return { sukses: false, perluKonfirmasi: true, sudahAda, pesan: `Data retur bulan ${b} sudah ada (${sudahAda.jumlah} baris).` };
    }
    if (sudahAda && timpa === true && sudahAda.terproses > 0) throw new GalatBisnis(pesanTerproses("diganti", b, sudahAda.terproses));
    const baris = cocokkan(masukan.daftar, await calonPenerima(masukan.daftar));
    const isi = baris.map((r) => ({
      no: r.no,
      nama_rekening_bank: r.namaRekeningBank,
      nomor_rekening: r.nomorRekening,
      hasil_cocok: r.hasilCocok,
      nama_pemilik_rekening: r.namaPemilikRekening,
      data_detail_id: r.dataDetailId,
      nik: r.nik,
      jenis_kelamin: r.jenisKelamin,
      alamat: r.alamat,
      layanan: r.layanan,
      kecamatan: r.kecamatan,
      kelurahan: r.kelurahan,
      no_kontak: r.noKontak,
      status: r.status,
    }));
    // Hapus + tulis dalam SATU transaksi: gagal di tengah = data lama bulan itu tetap utuh.
    // deno-lint-ignore no-explicit-any
    await sql.begin(async (trx: any) => {
      // Hanya menghapus bila user sudah menyetujui timpa. Tanpa itu, simpan ganda yang berbarengan ditolak batasan unik (tahun, bulan).
      if (timpa === true) {
        // Cek ulang DI DALAM transaksi: laporan bisa diproses admin lain sesudah pemeriksaan awal (K14).
        const n = await jumlahLaporanTerproses(trx, b);
        if (n > 0) throw new GalatBisnis(pesanTerproses("diganti", b, n));
        await trx`delete from retur_bulan where tahun = ${TAHUN_AKTIF} and bulan = ${b}`;
      }
      const kepala = await trx`
        insert into retur_bulan (tahun, bulan, nama_berkas, dibuat_oleh_akun_id, dibuat_oleh)
        values (${TAHUN_AKTIF}, ${b}, ${String(namaBerkas ?? "").trim().slice(0, 200)}, ${sesi.akunId}, ${sesi.username})
        returning id
      `;
      await trx`
        insert into retur_bulan_baris (
          retur_bulan_id, no, nama_rekening_bank, nomor_rekening, hasil_cocok, nama_pemilik_rekening,
          data_detail_id, nik, jenis_kelamin, alamat, layanan, kecamatan, kelurahan, no_kontak, status
        )
        select ${kepala[0].id}::bigint, x.* from jsonb_to_recordset(${trx.json(isi)}::jsonb) as x(
          no int, nama_rekening_bank text, nomor_rekening text, hasil_cocok text, nama_pemilik_rekening text,
          data_detail_id bigint, nik text, jenis_kelamin text, alamat text, layanan text, kecamatan text, kelurahan text,
          no_kontak text, status text
        )
      `;
    });
    return { sukses: true, bulan: b, ringkasan: ringkasan(baris), pesan: `Data retur bulan ${b} tersimpan (${baris.length} baris).` };
  } catch (e) {
    return galat("simpan", e);
  }
}

export async function daftarReturBulanan(token: string) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  try {
    const rows = await sql`
      select h.bulan, h.nama_berkas, h.dibuat_oleh, h.dibuat_at, count(b.id)::int as jumlah,
        (count(*) filter (where b.hasil_cocok = ${HASIL_COCOK}))::int as cocok,
        (count(*) filter (where b.hasil_cocok = ${HASIL_NAMA_BERBEDA}))::int as nama_berbeda,
        (count(*) filter (where b.hasil_cocok = ${HASIL_TIDAK_DITEMUKAN}))::int as tidak_ditemukan,
        (select count(*)::int from lapor_retur l where l.tahun = h.tahun and l.bulan = h.bulan and l.status <> 'DIBATALKAN') as laporan,
        (select count(*)::int from lapor_retur l where l.tahun = h.tahun and l.bulan = h.bulan
           and (l.status in ('DIPROSES', 'KENDALA', 'SUDAH DIBAYARKAN')
                or (l.status <> 'DIBATALKAN' and exists (select 1 from retur_perbaikan_baris b2 where b2.laporan_id = l.id)))) as terproses
      from retur_bulan h left join retur_bulan_baris b on b.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF}
      group by h.id
    `;
    const daftar = rows.map((r: Record<string, unknown>) => ({
      bulan: String(r.bulan),
      namaBerkas: r.nama_berkas,
      dibuatOleh: r.dibuat_oleh,
      dibuatAt: r.dibuat_at,
      jumlah: Number(r.jumlah),
      cocok: Number(r.cocok),
      namaBerbeda: Number(r.nama_berbeda),
      tidakDitemukan: Number(r.tidak_ditemukan),
      laporan: Number(r.laporan),
      terproses: Number(r.terproses),
    }));
    daftar.sort((x, y) => BULAN_VALID.indexOf(x.bulan) - BULAN_VALID.indexOf(y.bulan));
    return { sukses: true, tahun: TAHUN_AKTIF, daftar };
  } catch (e) {
    return galat("daftar", e);
  }
}

export async function ambilReturBulanan(token: string, bulan: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    const rows = await sql`
      select r.no, r.nama_rekening_bank, r.nomor_rekening, r.hasil_cocok, r.nama_pemilik_rekening, r.nik, r.jenis_kelamin,
        r.alamat, r.layanan, r.kecamatan, r.kelurahan, r.no_kontak, r.status
      from retur_bulan h join retur_bulan_baris r on r.retur_bulan_id = h.id
      where h.tahun = ${TAHUN_AKTIF} and h.bulan = ${b}
      order by r.no
    `;
    if (rows.length === 0) return { sukses: false, pesan: `Data retur bulan ${b} belum ada.` };
    const peta = await statusLaporanBulan(b);
    const baris = rows.map((r: Record<string, unknown>) => ({
      no: Number(r.no),
      namaRekeningBank: r.nama_rekening_bank,
      nomorRekening: r.nomor_rekening,
      hasilCocok: r.hasil_cocok,
      namaPemilikRekening: r.nama_pemilik_rekening,
      nik: r.nik,
      jenisKelamin: r.jenis_kelamin,
      alamat: r.alamat,
      layanan: r.layanan,
      kecamatan: r.kecamatan,
      kelurahan: r.kelurahan,
      noKontak: r.no_kontak,
      status: statusTampil(r.nik, r.status, peta),
    }));
    return { sukses: true, tahun: TAHUN_AKTIF, bulan: b, baris };
  } catch (e) {
    return galat("ambil", e);
  }
}

/**
 * Salin berkas Excel bulan itu ke folder cadangan di Drive (gas/cadangan-retur/Kode.gs). Excel disusun di browser dari data yang
 * SUDAH tersimpan; di sini hanya diteruskan. Dipanggil sesudah simpan dan dari tombol "Cadangkan ke Drive".
 */
export async function cadangkanReturBulanan(token: string, bulan: unknown, dataBase64: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  // "UEsDB" = awal berkas zip (.xlsx) dalam base64.
  if (typeof dataBase64 !== "string" || !dataBase64.startsWith("UEsDB") || dataBase64.length > MAKS_BASE64_CADANGAN || !/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64)) {
    return { sukses: false, pesan: "Berkas cadangan tidak valid." };
  }
  try {
    if (!(await dataTersimpan(b))) return { sukses: false, pesan: `Data retur bulan ${b} belum ada.` };
    const hasil = await panggilGasCadangan({ namaBerkas: `Data_Retur_${b}_${TAHUN_AKTIF}.xlsx`, dataBase64 });
    if (!hasil.sukses) return { sukses: false, pesan: hasil.pesan || "Gagal menyimpan cadangan ke Drive." };
    return { sukses: true, pesan: `Cadangan ${b} tersimpan di Drive.` };
  } catch (e) {
    return galat("cadangkan", e);
  }
}

export async function hapusReturBulanan(token: string, bulan: unknown) {
  const akses = await wajibUtama(token, PESAN_TOLAK);
  if ("galat" in akses) return akses.galat;
  const b = bulanSah(bulan);
  if (!b) return { sukses: false, pesan: PESAN_BULAN };
  try {
    // deno-lint-ignore no-explicit-any
    const rows = await sql.begin(async (trx: any) => {
      // K14: cek dan hapus dalam SATU transaksi agar laporan yang baru diproses admin lain tidak terlewat.
      const n = await jumlahLaporanTerproses(trx, b);
      if (n > 0) throw new GalatBisnis(pesanTerproses("dihapus", b, n));
      return await trx`delete from retur_bulan where tahun = ${TAHUN_AKTIF} and bulan = ${b} returning id`;
    });
    if (rows.length === 0) return { sukses: false, pesan: `Data retur bulan ${b} tidak ditemukan.` };
    // Laporan retur bulan itu TIDAK ikut terhapus (tabel lapor_retur tidak punya foreign key ke retur_bulan).
    console.log(`returBulanan.hapus: ${b} ${TAHUN_AKTIF} oleh ${akses.sesi.username}`);
    return { sukses: true, pesan: `Data retur bulan ${b} dihapus.` };
  } catch (e) {
    return galat("hapus", e);
  }
}
