import { sql } from "../_shared/db.ts";
import { rapikanAlamat } from "../_shared/rapikanAlamat.ts";
import { wajibSesi } from "../_shared/sesi.ts";
import type { DataSesi } from "../_shared/sesi.ts";
import { LAYANAN_BATASI_TEMPAT_TUGAS, rapikanTeks, TAHUN_AKTIF } from "../_shared/config.ts";
// Catatan: akses.ts juga meng-import master.ts (siklus). Aman karena kelurahanTerkunciDari hanya
// dipanggil di dalam fungsi (saat request), bukan saat modul dimuat.
import { kelurahanTerkunciDari } from "../_shared/akses.ts";

const JENIS_RUMAH_IBADAH_VALID = [
  "MASJID", "MUSHOLLA", "GEREJA", "GEREJA_KATOLIK", "VIHARA", "KLENTENG", "KUIL",
];
const JENIS_LEGACY_GABUNGAN = "VIHARA_KLENTENG_KUIL";
const JENIS_FILTER_ADMIN = [
  ...JENIS_RUMAH_IBADAH_VALID,
  "MASJID_MUSHOLLA",
  "GEREJA_ALL",
  "VIHARA_KLENTENG_KUIL",
];
const JENIS_PER_ROLE: Record<string, string[]> = {
  UTAMA: JENIS_RUMAH_IBADAH_VALID,
  KECAMATAN: JENIS_RUMAH_IBADAH_VALID,
  // MUI menginput Ustadz/Ustadzah, yang tempat tugasnya Masjid/Musholla (lihat modal Ustadz di app-admin.js).
  // Tidak terikat kecamatan (sesiTerikatKecamatan false) -> daftar se-Kota Medan.
  MUI: ["MASJID", "MUSHOLLA"],
  "GURU SEKOLAH BUDDHA": ["VIHARA"],
  "GURU SEKOLAH HINDU": ["KUIL"],
  "GURU SEKOLAH KONG HU CHU": ["KLENTENG"],
  "GURU SEKOLAH MINGGU": ["GEREJA", "GEREJA_KATOLIK"],
  "PENATUA GEREJA": ["GEREJA"],
  "GURU MAGHRIB MENGAJI": ["MASJID", "MUSHOLLA"],
};

function jenisDiizinkanUntukSesi(sesi: { role: string }, jenis: string): boolean {
  const role = String(sesi.role || "").trim().toUpperCase();
  return (JENIS_PER_ROLE[role] || []).includes(jenis);
}

// KECAMATAN selalu terikat kecamatan (tanpa kecamatan -> tidak dapat data sama sekali).
// GURU MAGHRIB MENGAJI terikat hanya kalau akunnya memang punya kecamatan; GMM tanpa kecamatan
// (akun "BIMAS ISLAM") berlaku se-Kota Medan.
function sesiTerikatKecamatan(sesi: { role: string; kecamatan?: string }): boolean {
  const role = String(sesi.role || "").trim().toUpperCase();
  if (role === "KECAMATAN") return true;
  if (role === "GURU MAGHRIB MENGAJI") return String(sesi.kecamatan || "").trim() !== "";
  return false;
}

// Port 1:1 dari getSheetName() di Kode.gs. Dipertahankan meski tampaknya tidak lagi dipanggil
// langsung dari index.html (tidak ditemukan referensinya di frontend) — tetap diekspos untuk
// paritas penuh dengan daftar ALLOWED lama.
export function getSheetName(kategori: string): string | null {
  switch (String(kategori || "").trim().toUpperCase()) {
    case "IMAM MASJID":
    case "KHATIB JUMAT":
    case "NAZIR MASJID":
      return "db_masjid";
    case "NAZIR MUSHOLLA":
      return "db_musholla";
    case "PENGURUS GEREJA":
      return "db_gereja";
    case "PENGURUS VIHARA/KLENTENG/KUIL":
      return "db_vihara_klenteng_kuil";
    case "GURU SEKOLAH BUDDHA":
      return "db_vihara";
    case "GURU SEKOLAH HINDU":
      return "db_kuil";
    case "GURU SEKOLAH KONG HU CHU":
      return "db_klenteng";
    case "PETUGAS GEREJA KATOLIK":
      return "db_pgk";
    default:
      return null;
  }
}

// Turunan dari getSheetName() - dipakai internal untuk query kolom `jenis` di tabel rumah_ibadah.
function jenisDariSheetName(sheetName: string | null): string | null {
  switch (sheetName) {
    case "db_masjid":
      return "MASJID";
    case "db_musholla":
      return "MUSHOLLA";
    case "db_gereja":
      return "GEREJA";
    case "db_vihara_klenteng_kuil":
      return "VIHARA_KLENTENG_KUIL";
    case "db_vihara":
      return "VIHARA";
    case "db_klenteng":
      return "KLENTENG";
    case "db_kuil":
      return "KUIL";
    case "db_pgk":
      return "GEREJA_KATOLIK";
    default:
      return null;
  }
}

// Port 1:1 dari getMasterLayanan() — SENGAJA TIDAK memvalidasi sesi (perilaku asli Kode.gs juga
// begitu; dipanggil termasuk sebelum login untuk mengisi dropdown layanan).
export async function getMasterLayanan() {
  try {
    const rows = await sql`
      select kategori, nama_layanan
      from layanan_master
      order by kategori, urutan
    `;
    const kecamatan: string[] = [];
    const kemenag: string[] = [];
    for (const r of rows) {
      if (r.kategori === "KECAMATAN") kecamatan.push(String(r.nama_layanan || ""));
      else if (r.kategori === "KEMENAG") kemenag.push(String(r.nama_layanan || ""));
    }
    return { kecamatan, kemenag };
  } catch (error) {
    throw new Error("Gagal mengambil data layanan: " + String(error));
  }
}

// Port 1:1 dari getKelurahanByKecamatan() — wajibSesi() DILUAR try/catch, sama seperti asli:
// kalau sesi tidak sah, error dilempar apa adanya (tidak diubah jadi pesan "Gagal memproses...").
export async function getKelurahanByKecamatan(token: string, kecamatanTerpilih: string) {
  await wajibSesi(token);
  try {
    const rows = await sql`select kecamatan, kelurahan from wilayah`;
    const dataMap: Record<string, string[]> = {};
    for (const r of rows) {
      const kec = String(r.kecamatan || "").trim().toUpperCase();
      const kel = String(r.kelurahan || "").trim();
      if (!kec || !kel) continue;
      if (!dataMap[kec]) dataMap[kec] = [];
      dataMap[kec].push(kel);
    }
    const kecTarget = String(kecamatanTerpilih || "").trim().toUpperCase();
    return (dataMap[kecTarget] || []).sort();
  } catch (error) {
    throw new Error("Gagal memproses filter data kelurahan: " + String(error));
  }
}

type BarisRumahIbadah = {
  kecamatan?: string;
  kelurahan?: string;
  nama?: string;
  alamat?: string;
};

// Akun kelurahan ("KELURAHAN X") hanya boleh memilih rumah ibadah di kelurahannya sendiri (keputusan
// 2026-10-10) -- kalau tidak, data yang diinputnya tersimpan dgn kelurahan lain dan hilang dari Lihat
// Data akun itu sendiri. Rumah ibadah yg kelurahannya kosong di data tetap tampil (kelurahan tugasnya
// lalu dikunci ke kelurahan akun). Normalisasi sama dengan wilayahTugas.ts (rapikanTeks), yang juga
// memeriksa ulang aturan ini saat simpan.
function saringKelurahanAkun(sesi: DataSesi, rows: BarisRumahIbadah[]): BarisRumahIbadah[] {
  const kelAkun = rapikanTeks(kelurahanTerkunciDari(sesi));
  if (!kelAkun) return rows;
  return rows.filter((r) => {
    const kel = rapikanTeks(r.kelurahan);
    return !kel || kel === kelAkun;
  });
}

// Daftar jenis yang dibaca pop up untuk satu layanan. Layanan "PENGURUS VIHARA/KLENTENG/KUIL" mencakup tiga jenis
// ASLI (VIHARA, KLENTENG, KUIL). Jenis gabungan lama VIHARA_KLENTENG_KUIL TIDAK dipakai: isinya hanya salinan
// vihara + kuil (tanpa satu pun klenteng) dan sejak normalisasi 2026-09-23 sudah tidak termasuk jenis yang diizinkan
// bagi akun kecamatan -- dulu itu membuat pop up layanan ini KOSONG.
function jenisListDariSheetName(sheetName: string | null): string[] {
  if (sheetName === "db_vihara_klenteng_kuil") return ["VIHARA", "KLENTENG", "KUIL"];
  const j = jenisDariSheetName(sheetName);
  return j ? [j] : [];
}

// Port 1:1 dari getDataRumahIbadah() — bentuk hasil TETAP array-of-array [kecamatan, kelurahan,
// nama, alamat] (bukan objek) karena index.html membaca lewat row[0]/row[1]/row[2]/row[3]
// (lihat renderTable() di index.html) — mengubah bentuk ini akan merusak modal pilih rumah ibadah.
export async function getDataRumahIbadah(token: string, kategori: string) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (_e) {
    return [] as string[][];
  }

  const daftarJenis = jenisListDariSheetName(getSheetName(kategori));
  if (daftarJenis.length === 0 || !daftarJenis.every((j) => jenisDiizinkanUntukSesi(sesi, j))) return [] as string[][];

  let rows: BarisRumahIbadah[];
  if (sesiTerikatKecamatan(sesi)) {
    const kecamatan = String(sesi.kecamatan || "").trim().toUpperCase();
    if (!kecamatan) return [] as string[][];
    rows = await sql`
      select kecamatan, kelurahan, nama, alamat
      from rumah_ibadah
      where jenis in ${sql(daftarJenis)} and upper(kecamatan) = ${kecamatan}
    `;
  } else {
    rows = await sql`
      select kecamatan, kelurahan, nama, alamat
      from rumah_ibadah
      where jenis in ${sql(daftarJenis)}
    `;
  }
  rows = saringKelurahanAkun(sesi, rows);
  // Satu rumah ibadah yang tercatat di dua jenis (nama + alamat sama) cukup tampil sekali.
  const sudah = new Set<string>();
  rows = rows.filter((r) => {
    const kunci = [r.kecamatan, r.kelurahan, r.nama, r.alamat].map((x) => rapikanTeks(x)).join("|");
    if (sudah.has(kunci)) return false;
    sudah.add(kunci);
    return true;
  });
  return rows.map((r) => [
    String(r.kecamatan || ""),
    String(r.kelurahan || ""),
    String(r.nama || ""),
    String(r.alamat || ""),
  ]);
}

// Port 1:1 dari getKemenagData() — sesi tidak sah TIDAK melempar, tapi mengembalikan
// {error:"Sesi tidak sah..."} sebagai nilai balik biasa, sama seperti asli.
const SHEET_KEMENAG_DIIZINKAN = [
  "db_gereja",
  "db_pgk",
  "db_masjid",
  "db_musholla",
  "db_vihara",
  "db_klenteng",
  "db_kuil",
];

export async function getKemenagData(token: string, sheetName: string) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (_e) {
    return { error: "Sesi tidak sah. Silakan login ulang." };
  }

  if (!SHEET_KEMENAG_DIIZINKAN.includes(sheetName)) return { error: "Akses ditolak" };

  const jenis = jenisDariSheetName(sheetName);
  if (!jenis || !jenisDiizinkanUntukSesi(sesi, jenis)) return { error: "Akses ditolak" };

  let rows: BarisRumahIbadah[];
  if (sesiTerikatKecamatan(sesi)) {
    const kecamatan = String(sesi.kecamatan || "").trim().toUpperCase();
    if (!kecamatan) return { error: "Akses ditolak" };
    rows = await sql`
      select kecamatan, kelurahan, nama, alamat
      from rumah_ibadah
      where jenis = ${jenis} and upper(kecamatan) = ${kecamatan}
    `;
  } else {
    rows = await sql`
      select kecamatan, kelurahan, nama, alamat
      from rumah_ibadah
      where jenis = ${jenis}
    `;
  }
  rows = saringKelurahanAkun(sesi, rows);

  return rows.map((r) => [
    String(r.kecamatan || ""),
    String(r.kelurahan || ""),
    String(r.nama || ""),
    String(r.alamat || ""),
  ]);
}

// Port dari getVersiAplikasi() — di Kode.gs versi disimpan di PropertiesService dan dibuat sekali
// (timestamp) lalu di-bump manual oleh admin (menjalankan setVersiAplikasi() dari editor GAS)
// setiap kali deploy versi baru, supaya index.html (mulaiVersionCheck/cekVersiAplikasi, poll tiap
// 2 menit) bisa menampilkan modal "ada versi baru, refresh halaman". Di Supabase, baris ini
// disimpan di tabel `setelan` (key='VERSI_APLIKASI') — untuk menandai versi baru saat deploy Edge
// Function, jalankan manual: update setelan set value = extract(epoch from now())::text where key='VERSI_APLIKASI';
// Cache in-memory per Deno isolate untuk menghindari pemanggilan query DB berulang setiap polling 2 menit
let cachedVersiAplikasi: { value: string; expiry: number } | null = null;

export async function getVersiAplikasi() {
  const now = Date.now();
  if (cachedVersiAplikasi && cachedVersiAplikasi.expiry > now) {
    return cachedVersiAplikasi.value;
  }

  try {
    const rows = await sql`select value from setelan where key = 'VERSI_APLIKASI' limit 1`;
    if (rows.length > 0 && rows[0].value) {
      const val = String(rows[0].value);
      cachedVersiAplikasi = { value: val, expiry: now + 60_000 };
      return val;
    }

    const versiBaru = Date.now().toString();
    await sql`
      insert into setelan (key, value) values ('VERSI_APLIKASI', ${versiBaru})
      on conflict (key) do nothing
    `;
    const cekLagi = await sql`select value from setelan where key = 'VERSI_APLIKASI' limit 1`;
    const hasil = cekLagi[0]?.value ? String(cekLagi[0].value) : versiBaru;
    cachedVersiAplikasi = { value: hasil, expiry: now + 60_000 };
    return hasil;
  } catch (_e) {
    // Fallback aman jika koneksi pooler transient/cold-start agar polling tidak pernah mengembalikan 500
    if (cachedVersiAplikasi) return cachedVersiAplikasi.value;
    return "1789444821758";
  }
}

// =========================================================================
// CRUD DATA RUMAH IBADAH KHUSUS ADMIN UTAMA (SUPERADMIN / DINAS SOSIAL)
// =========================================================================

export interface FilterRumahIbadahAdmin {
  cari?: string;
  jenis?: string;
  kecamatan?: string;
  // Opsional (Kelola Data > Pilih Rumah Ibadah): batasi ke satu kelurahan.
  kelurahan?: string;
  statusKlasifikasi?: "PERLU_KLASIFIKASI" | "SELESAI";
  page?: number;
  limit?: number;
}

export async function ambilDaftarRumahIbadahAdmin(
  token: string,
  params?: FilterRumahIbadahAdmin,
) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { sukses: false, pesan: e instanceof Error ? e.message : String(e) };
  }
  if (sesi.role !== "UTAMA") {
    return { sukses: false, pesan: "Akses ditolak: Hanya Admin Utama yang dapat mengelola data rumah ibadah." };
  }

  const cari = String(params?.cari || "").trim();
  const jenis = String(params?.jenis || "").trim().toUpperCase();
  const kecamatan = String(params?.kecamatan || "").trim().toUpperCase();
  const kelurahan = String(params?.kelurahan || "").trim().toUpperCase();
  const statusKlasifikasi = String(params?.statusKlasifikasi || "").trim().toUpperCase();
  const page = Math.max(1, Number(params?.page || 1));
  const limit = Math.min(100, Math.max(5, Number(params?.limit || 25)));
  const offset = (page - 1) * limit;

  if (jenis && !JENIS_FILTER_ADMIN.includes(jenis)) {
    return { sukses: false, pesan: "Filter jenis rumah ibadah tidak valid." };
  }
  if (statusKlasifikasi && statusKlasifikasi !== "PERLU_KLASIFIKASI" && statusKlasifikasi !== "SELESAI") {
    return { sukses: false, pesan: "Filter status klasifikasi tidak valid." };
  }

  try {
    const cariPattern = cari ? `%${cari}%` : "";

    // 1. Ringkasan statistik (Stats Cards) sesuai filter kecamatan dan pencarian
    const [statsResult] = await sql`
      select
        count(*)::int as total,
        count(*) filter (where jenis in ('MASJID', 'MUSHOLLA', 'MUSHOLA'))::int as masjid,
        count(*) filter (where jenis in ('GEREJA', 'GEREJA_KATOLIK'))::int as gereja,
        count(*) filter (where jenis in ('VIHARA', 'KLENTENG', 'KUIL', 'VIHARA_KLENTENG_KUIL'))::int as vihara
      from rumah_ibadah
      where 1=1
        ${kecamatan ? sql`and upper(kecamatan) = ${kecamatan}` : sql``}
        ${kelurahan ? sql`and upper(kelurahan) = ${kelurahan}` : sql``}
        ${statusKlasifikasi === "PERLU_KLASIFIKASI" ? sql`and jenis = ${JENIS_LEGACY_GABUNGAN}` : sql``}
        ${statusKlasifikasi === "SELESAI" ? sql`and jenis in ('MASJID', 'MUSHOLLA', 'GEREJA', 'GEREJA_KATOLIK', 'VIHARA', 'KLENTENG', 'KUIL')` : sql``}
        ${cari ? sql`and (nama ilike ${cariPattern} or alamat ilike ${cariPattern} or kelurahan ilike ${cariPattern})` : sql``}
    `;

    const stats = {
      total: Number(statsResult?.total || 0),
      masjid: Number(statsResult?.masjid || 0),
      gereja: Number(statsResult?.gereja || 0),
      vihara: Number(statsResult?.vihara || 0),
    };

    // 2. Filter jenis untuk query data baris dan paginasi
    const sqlJenis = !jenis
      ? sql``
      : jenis === "MASJID_MUSHOLLA"
      ? sql`and jenis in ('MASJID', 'MUSHOLLA', 'MUSHOLA')`
      : jenis === "GEREJA_ALL"
      ? sql`and jenis in ('GEREJA', 'GEREJA_KATOLIK')`
      : jenis === "VIHARA_KLENTENG_KUIL"
      ? sql`and jenis in ('VIHARA', 'KLENTENG', 'KUIL', 'VIHARA_KLENTENG_KUIL')`
      : sql`and jenis = ${jenis}`;

    // 3. Tentukan total baris untuk paginasi (jika filter jenis aktif)
    let total = stats.total;
    if (jenis === "MASJID_MUSHOLLA") {
      total = stats.masjid;
    } else if (jenis === "GEREJA_ALL") {
      total = stats.gereja;
    } else if (jenis === "VIHARA_KLENTENG_KUIL") {
      total = stats.vihara;
    } else if (jenis) {
      const [countSpecific] = await sql`
        select count(*)::int as total
        from rumah_ibadah
        where 1=1
          ${sqlJenis}
          ${kecamatan ? sql`and upper(kecamatan) = ${kecamatan}` : sql``}
          ${kelurahan ? sql`and upper(kelurahan) = ${kelurahan}` : sql``}
          ${statusKlasifikasi === "PERLU_KLASIFIKASI" ? sql`and jenis = ${JENIS_LEGACY_GABUNGAN}` : sql``}
          ${statusKlasifikasi === "SELESAI" ? sql`and jenis in ('MASJID', 'MUSHOLLA', 'GEREJA', 'GEREJA_KATOLIK', 'VIHARA', 'KLENTENG', 'KUIL')` : sql``}
          ${cari ? sql`and (nama ilike ${cariPattern} or alamat ilike ${cariPattern} or kelurahan ilike ${cariPattern})` : sql``}
      `;
      total = Number(countSpecific?.total || 0);
    }

    const rows = await sql`
      select id, jenis, kecamatan, kelurahan, nama, alamat
      from rumah_ibadah
      where 1=1
        ${sqlJenis}
        ${kecamatan ? sql`and upper(kecamatan) = ${kecamatan}` : sql``}
        ${kelurahan ? sql`and upper(kelurahan) = ${kelurahan}` : sql``}
        ${statusKlasifikasi === "PERLU_KLASIFIKASI" ? sql`and jenis = ${JENIS_LEGACY_GABUNGAN}` : sql``}
        ${statusKlasifikasi === "SELESAI" ? sql`and jenis in ('MASJID', 'MUSHOLLA', 'GEREJA', 'GEREJA_KATOLIK', 'VIHARA', 'KLENTENG', 'KUIL')` : sql``}
        ${cari ? sql`and (nama ilike ${cariPattern} or alamat ilike ${cariPattern} or kelurahan ilike ${cariPattern})` : sql``}
      order by kecamatan asc, kelurahan asc, nama asc
      limit ${limit} offset ${offset}
    `;

    return {
      sukses: true,
      total,
      halaman: page,
      totalHalaman: Math.ceil(total / limit) || 1,
      limit,
      stats,
      daftar: rows.map((r: { id: unknown; jenis: unknown; kecamatan: unknown; kelurahan: unknown; nama: unknown; alamat: unknown }) => ({
        id: Number(r.id),
        jenis: String(r.jenis || ""),
        kecamatan: String(r.kecamatan || ""),
        kelurahan: String(r.kelurahan || ""),
        nama: String(r.nama || ""),
        alamat: String(r.alamat || ""),
      })),
    };
  } catch (err) {
    return { sukses: false, pesan: "Gagal mengambil data rumah ibadah: " + (err instanceof Error ? err.message : String(err)) };
  }
}

// ---------------------------------------------------------------------------
// "Cek Rumah Ibadah" (khusus Admin Utama; plans/plan-cari-rumah-ibadah-pengurus.md): menjawab "rumah
// ibadah A sudah ada pengurusnya? atas nama siapa?". Sisi rumah ibadah (2.874 baris) digabung penerima
// tahun aktif yang tertaut lewat rumah_ibadah_id, jadi rumah ibadah yang BELUM punya pengurus pun tampil.
// Pengurus = penerima dengan layanan apa pun yang tertaut. Hanya membaca; NIK/HP/rekening tidak diambil.
// Kueri disusun dengan sql.unsafe + parameter posisi ($n) -- teks SQL hanya potongan statis, semua nilai
// dari pengguna lewat parameter.
// ---------------------------------------------------------------------------
export interface FilterCariRumahIbadahPengurus {
  cari?: string;
  jenis?: string;
  kecamatan?: string;
  kelurahan?: string;
  status?: "" | "ADA" | "BELUM";
  page?: number;
  limit?: number;
}

function daftarJenisFilter(jenis: string): string[] {
  if (jenis === "MASJID_MUSHOLLA") return ["MASJID", "MUSHOLLA", "MUSHOLA"];
  if (jenis === "GEREJA_ALL") return ["GEREJA", "GEREJA_KATOLIK"];
  if (jenis === "VIHARA_KLENTENG_KUIL") return ["VIHARA", "KLENTENG", "KUIL", "VIHARA_KLENTENG_KUIL"];
  return [jenis];
}

// Kata kunci -> pola ILIKE per kata (semua kata harus cocok, urutan bebas); % _ \ di input di-escape.
function polaCariPerKata(cari: string): string[] {
  return rapikanTeks(cari).split(" ").filter(Boolean).slice(0, 6)
    .map((k) => "%" + k.replace(/[\\%_]/g, "\\$&") + "%");
}

// Daftar teks -> literal array Postgres ('{"a","b"}') yang dikirim sebagai SATU parameter lalu di-cast ::text[] di SQL.
// Sengaja bukan JS array: untuk sql.unsafe, penanganan tipe array oleh driver tidak dijamin (tak ada contoh di kode lain);
// string biasa selalu aman. Di dalam tanda kutip, \ dan " harus di-escape dengan \.
function literalArrayTeks(daftar: string[]): string {
  return "{" + daftar.map((x) => '"' + x.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"').join(",") + "}";
}

export async function cariRumahIbadahPengurus(token: string, params?: FilterCariRumahIbadahPengurus) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { sukses: false, pesan: e instanceof Error ? e.message : String(e) };
  }
  if (sesi.role !== "UTAMA") {
    return { sukses: false, pesan: "Akses ditolak: Hanya Admin Utama yang dapat memakai Cek Rumah Ibadah." };
  }

  const cari = String(params?.cari || "").trim().slice(0, 100);
  const jenis = String(params?.jenis || "").trim().toUpperCase();
  const kecamatan = String(params?.kecamatan || "").trim().toUpperCase();
  const kelurahan = String(params?.kelurahan || "").trim().toUpperCase();
  const status = String(params?.status || "").trim().toUpperCase();
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params?.page || 1)) || 1));
  const limit = Math.min(100, Math.max(5, Math.floor(Number(params?.limit || 25)) || 25));
  const offset = (page - 1) * limit;

  if (jenis && !JENIS_FILTER_ADMIN.includes(jenis)) return { sukses: false, pesan: "Filter jenis rumah ibadah tidak valid." };
  if (status && status !== "ADA" && status !== "BELUM") return { sukses: false, pesan: "Filter status pengurus tidak valid." };

  try {
    const tahun = Number(TAHUN_AKTIF);
    const ADA = `exists (select 1 from penerima pe where pe.tahun = ${tahun} and pe.rumah_ibadah_id = r.id)`;
    const nilai: unknown[] = [];
    const p = (x: unknown): string => { nilai.push(x); return "$" + nilai.length; };

    const syarat: string[] = [];
    if (jenis) syarat.push(`r.jenis = any(${p(literalArrayTeks(daftarJenisFilter(jenis)))}::text[])`);
    if (kecamatan) syarat.push(`upper(r.kecamatan) = ${p(kecamatan)}`);
    if (kelurahan) syarat.push(`upper(r.kelurahan) = ${p(kelurahan)}`);
    const pola = polaCariPerKata(cari);
    if (pola.length) {
      const ph = p(literalArrayTeks(pola));
      // Cocok ke data rumah ibadah ATAU ke nama/layanan salah satu pengurusnya (cari dari sisi orang).
      syarat.push(
        `(concat_ws(' ', r.nama, r.alamat, r.kelurahan, r.kecamatan) ilike all(${ph}::text[]) ` +
        `or exists (select 1 from penerima pc where pc.tahun = ${tahun} and pc.rumah_ibadah_id = r.id ` +
        `and concat_ws(' ', pc.nama, pc.layanan) ilike all(${ph}::text[])))`,
      );
    }
    const where = syarat.length ? syarat.join(" and ") : "true";

    // Ringkasan mengikuti filter di atas TANPA filter status, supaya angka Sudah/Belum selalu tampil berdampingan.
    const [ring] = await sql.unsafe(
      `select count(*)::int as total, count(*) filter (where ${ADA})::int as ada from rumah_ibadah r where ${where}`,
      nilai as never[],
    );
    const total = Number(ring?.total || 0);
    const ada = Number(ring?.ada || 0);
    const ringkasan = { total, ada, belum: total - ada };
    const totalFilter = status === "ADA" ? ada : status === "BELUM" ? total - ada : total;

    const whereHal = status === "ADA" ? `${where} and ${ADA}` : status === "BELUM" ? `${where} and not ${ADA}` : where;
    const nilaiHal = nilai.slice();
    nilaiHal.push(limit, offset);
    const rows = await sql.unsafe(
      `select r.id, r.jenis, r.kecamatan, r.kelurahan, r.nama, r.alamat from rumah_ibadah r where ${whereHal} ` +
      `order by r.kecamatan, r.kelurahan, r.nama, r.id limit $${nilaiHal.length - 1} offset $${nilaiHal.length}`,
      nilaiHal as never[],
    );

    const ids = rows.map((r: { id: unknown }) => Number(r.id));
    const pengurusPerId = new Map<number, { id: number; nama: string; layanan: string; statusVerifikasi: string }[]>();
    if (ids.length) {
      const peng = await sql`
        select id, rumah_ibadah_id, nama, layanan, status_verifikasi
        from penerima
        where tahun = ${TAHUN_AKTIF} and rumah_ibadah_id = any(${ids}::bigint[])
        order by layanan, nama, id
      `;
      for (const x of peng as { id: unknown; rumah_ibadah_id: unknown; nama: unknown; layanan: unknown; status_verifikasi: unknown }[]) {
        const kunci = Number(x.rumah_ibadah_id);
        const daftar = pengurusPerId.get(kunci) || [];
        daftar.push({
          id: Number(x.id),
          nama: String(x.nama || ""),
          layanan: String(x.layanan || ""),
          statusVerifikasi: String(x.status_verifikasi || "Proses Verifikasi"),
        });
        pengurusPerId.set(kunci, daftar);
      }
    }

    return {
      sukses: true,
      tahun,
      total: totalFilter,
      halaman: page,
      totalHalaman: Math.ceil(totalFilter / limit) || 1,
      limit,
      ringkasan,
      daftar: rows.map((r: { id: unknown; jenis: unknown; kecamatan: unknown; kelurahan: unknown; nama: unknown; alamat: unknown }) => {
        const pengurus = pengurusPerId.get(Number(r.id)) || [];
        return {
          id: Number(r.id),
          jenis: String(r.jenis || ""),
          kecamatan: String(r.kecamatan || ""),
          kelurahan: String(r.kelurahan || ""),
          nama: String(r.nama || ""),
          alamat: String(r.alamat || ""),
          jumlahPengurus: pengurus.length,
          pengurus,
        };
      }),
    };
  } catch (err) {
    return { sukses: false, pesan: "Gagal mengambil data Cek Rumah Ibadah: " + (err instanceof Error ? err.message : String(err)) };
  }
}

// Rumah ibadah lain (id berbeda) dengan nama + alamat yang sama persis setelah dinormalisasi (rapikanTeks). `q` = pool atau trx.
// deno-lint-ignore no-explicit-any
async function cariKembarRumahIbadah(q: any, kecualiId: number | null, nama: string, alamat: string) {
  const n = rapikanTeks(nama);
  const a = rapikanTeks(alamat);
  // Dua kueri terpisah (bukan fragmen SQL bersarang) -- lebih sederhana dan tidak bergantung pada perilaku pustaka di dalam transaksi.
  const rows = kecualiId == null
    ? await q`
        select id, kecamatan, kelurahan
        from rumah_ibadah
        where upper(btrim(regexp_replace(nama, '\\s+', ' ', 'g'))) = ${n}
          and upper(btrim(regexp_replace(coalesce(alamat, ''), '\\s+', ' ', 'g'))) = ${a}
        limit 1
      `
    : await q`
        select id, kecamatan, kelurahan
        from rumah_ibadah
        where upper(btrim(regexp_replace(nama, '\\s+', ' ', 'g'))) = ${n}
          and upper(btrim(regexp_replace(coalesce(alamat, ''), '\\s+', ' ', 'g'))) = ${a}
          and id <> ${kecualiId}
        limit 1
      `;
  return rows.length > 0 ? { id: Number(rows[0].id), kecamatan: String(rows[0].kecamatan || ""), kelurahan: String(rows[0].kelurahan || "") } : null;
}

function pesanKembarRumahIbadah(k: { id: number; kecamatan: string; kelurahan: string }): string {
  return "GAGAL: Nama dan alamat yang sama persis sudah ada pada rumah ibadah lain (ID " + k.id + ", Kec. " + k.kecamatan +
    ", Kel. " + k.kelurahan + "). Nama + alamat harus unik supaya penerima bisa ditautkan ke rumah ibadah yang tepat. " +
    "Bedakan alamatnya atau ubah data yang sudah ada.";
}

// Jumlah penerima (tahun aktif) yang tertaut ke satu rumah ibadah -- dasar dialog konfirmasi sebelum nama/alamat diubah.
export async function hitungPemakaianRumahIbadah(token: string, idRumahIbadah: number) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { sukses: false, pesan: e instanceof Error ? e.message : String(e) };
  }
  if (sesi.role !== "UTAMA") {
    return { sukses: false, pesan: "Akses ditolak: Hanya Admin Utama yang dapat melihat pemakaian rumah ibadah." };
  }
  const id = Number(idRumahIbadah);
  if (!id || id <= 0) return { sukses: false, pesan: "ID rumah ibadah tidak valid." };
  try {
    const rows = await sql`
      select layanan, count(*)::int as n
      from penerima
      where tahun = ${TAHUN_AKTIF} and rumah_ibadah_id = ${id}
      group by layanan
      order by n desc, layanan asc
    `;
    const perLayanan = rows.map((r: { layanan: unknown; n: unknown }) => ({ layanan: String(r.layanan || ""), jumlah: Number(r.n) || 0 }));
    const jumlah = perLayanan.reduce((a: number, b: { jumlah: number }) => a + b.jumlah, 0);
    return { sukses: true, id, tahun: TAHUN_AKTIF, jumlah, perLayanan };
  } catch (err) {
    return { sukses: false, pesan: "Gagal menghitung pemakaian rumah ibadah: " + (err instanceof Error ? err.message : String(err)) };
  }
}

export async function tambahRumahIbadah(
  token: string,
  payload: { jenis: string; kecamatan: string; kelurahan: string; nama: string; alamat?: string },
) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { sukses: false, pesan: e instanceof Error ? e.message : String(e) };
  }
  if (sesi.role !== "UTAMA") {
    return { sukses: false, pesan: "Akses ditolak: Hanya Admin Utama yang dapat menambah data rumah ibadah." };
  }

  const jenis = String(payload?.jenis || "").trim().toUpperCase();
  const kecamatan = String(payload?.kecamatan || "").trim().toUpperCase();
  const kelurahan = String(payload?.kelurahan || "").trim().toUpperCase();
  const nama = String(payload?.nama || "").trim().toUpperCase();
  const alamat = rapikanAlamat(payload?.alamat);

  if (!JENIS_RUMAH_IBADAH_VALID.includes(jenis)) {
    return { sukses: false, pesan: `Jenis tempat ibadah tidak valid. Pilihan: ${JENIS_RUMAH_IBADAH_VALID.join(", ")}` };
  }
  if (!kecamatan) return { sukses: false, pesan: "Kecamatan wajib dipilih." };
  if (!kelurahan) return { sukses: false, pesan: "Kelurahan wajib dipilih." };
  if (!nama || nama.length < 3) return { sukses: false, pesan: "Nama tempat ibadah wajib diisi minimal 3 karakter." };

  try {
    // Nama + alamat harus unik di seluruh daftar: itulah kunci yang menautkan penerima ke rumah ibadah
    // (plans/plan-penautan-rumah-ibadah-id.md). Dua baris kembar membuat penautan ambigu.
    const kembar = await cariKembarRumahIbadah(sql, null, nama, alamat);
    if (kembar) return { sukses: false, pesan: pesanKembarRumahIbadah(kembar) };
    const inserted = await sql`
      insert into rumah_ibadah (jenis, kecamatan, kelurahan, nama, alamat)
      values (${jenis}, ${kecamatan}, ${kelurahan}, ${nama}, ${alamat})
      returning id
    `;
    return {
      sukses: true,
      pesan: `Data rumah ibadah "${nama}" berhasil ditambahkan.`,
      id: Number(inserted[0]?.id),
    };
  } catch (err) {
    return { sukses: false, pesan: "Gagal menambah rumah ibadah: " + (err instanceof Error ? err.message : String(err)) };
  }
}

export async function ubahRumahIbadah(
  token: string,
  payload: {
    id: number; jenis: string; kecamatan: string; kelurahan: string; nama: string; alamat?: string;
    // Jumlah penerima tertaut yang dilihat admin di dialog konfirmasi. WAJIB bila perubahan nama/alamat akan memperbarui >= 1 penerima:
    // server menolak (perluKonfirmasi) bila tidak dikirim -- sehingga tidak ada klien (halaman lama/permintaan langsung) yang bisa
    // memperbarui penerima secara diam-diam -- dan menolak (jumlahBerubah) bila berbeda dari jumlah sebenarnya saat disimpan.
    jumlahDikonfirmasi?: number;
  },
) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { sukses: false, pesan: e instanceof Error ? e.message : String(e) };
  }
  if (sesi.role !== "UTAMA") {
    return { sukses: false, pesan: "Akses ditolak: Hanya Admin Utama yang dapat mengubah data rumah ibadah." };
  }

  const id = Number(payload?.id);
  if (!id || id <= 0) return { sukses: false, pesan: "ID rumah ibadah tidak valid." };

  const jenis = String(payload?.jenis || "").trim().toUpperCase();
  const kecamatan = String(payload?.kecamatan || "").trim().toUpperCase();
  const kelurahan = String(payload?.kelurahan || "").trim().toUpperCase();
  const nama = String(payload?.nama || "").trim().toUpperCase();
  const alamat = rapikanAlamat(payload?.alamat);

  if (!JENIS_RUMAH_IBADAH_VALID.includes(jenis)) {
    return { sukses: false, pesan: `Jenis tempat ibadah tidak valid. Pilihan: ${JENIS_RUMAH_IBADAH_VALID.join(", ")}` };
  }
  if (!kecamatan) return { sukses: false, pesan: "Kecamatan wajib dipilih." };
  if (!kelurahan) return { sukses: false, pesan: "Kelurahan wajib dipilih." };
  if (!nama || nama.length < 3) return { sukses: false, pesan: "Nama tempat ibadah wajib diisi minimal 3 karakter." };

  const namaBaru = rapikanTeks(nama);
  const alamatBaru = rapikanAlamat(alamat);
  const dikonfirmasi = payload?.jumlahDikonfirmasi == null ? null : Number(payload.jumlahDikonfirmasi);

  try {
    // Satu transaksi: rumah ibadah + penerima + data_detail + riwayat + log berubah bersama atau tidak sama sekali.
    // Di dalam sql.begin hanya boleh memakai `trx` (pool 2 koneksi; lihat _shared/db.ts).
    // deno-lint-ignore no-explicit-any
    return await sql.begin(async (trx: any) => {
      const lamaRows = await trx`
        select id, jenis, kecamatan, kelurahan, nama, alamat
        from rumah_ibadah where id = ${id} for update
      `;
      if (lamaRows.length === 0) {
        return { sukses: false, pesan: "Data rumah ibadah tidak ditemukan atau sudah dihapus." };
      }
      const lama = lamaRows[0];
      const namaBerubah = rapikanTeks(lama.nama) !== namaBaru;
      const alamatBerubah = rapikanAlamat(lama.alamat) !== alamatBaru;
      const wilayahBerubah = rapikanTeks(lama.kecamatan) !== rapikanTeks(kecamatan) ||
        rapikanTeks(lama.kelurahan) !== rapikanTeks(kelurahan);

      if (namaBerubah || alamatBerubah) {
        const kembar = await cariKembarRumahIbadah(trx, id, nama, alamat);
        if (kembar) return { sukses: false, pesan: pesanKembarRumahIbadah(kembar) };
      }

      // Penerima (tahun aktif) yang tertaut ke rumah ibadah ini lewat ID -- BUKAN lewat kecocokan nama.
      const tertaut = (namaBerubah || alamatBerubah || wilayahBerubah)
        ? await trx`
            select id, layanan, nama
            from penerima
            where tahun = ${TAHUN_AKTIF} and rumah_ibadah_id = ${id}
            order by id
          `
        : [];

      if (wilayahBerubah && tertaut.length > 0) {
        return {
          sukses: false,
          pesan: "GAGAL: Kecamatan/Kelurahan rumah ibadah ini tidak dapat diubah karena masih dipakai " + tertaut.length +
            " penerima (tahun " + TAHUN_AKTIF + "). Perubahan wilayah memengaruhi kuota dan hak akses sehingga belum disebarkan otomatis. " +
            "Pindahkan penerima terkait lebih dulu, atau ubah hanya nama/alamat.",
        };
      }

      const menyebar = tertaut.length > 0 && (namaBerubah || alamatBerubah);
      if (menyebar) {
        if (dikonfirmasi == null || !Number.isFinite(dikonfirmasi)) {
          return {
            sukses: false,
            perluKonfirmasi: true,
            jumlah: tertaut.length,
            pesan: "GAGAL: Perubahan ini akan memperbarui " + tertaut.length + " penerima yang memakai rumah ibadah ini, sehingga perlu " +
              "konfirmasi. Muat ulang halaman Data Ibadah, lalu simpan kembali dan setujui dialog konfirmasinya.",
          };
        }
        if (dikonfirmasi !== tertaut.length) {
          return {
            sukses: false,
            jumlahBerubah: true,
            pesan: "GAGAL: Jumlah penerima yang terdampak berubah (dari " + dikonfirmasi + " menjadi " + tertaut.length +
              ") sejak Anda membuka dialog konfirmasi. Muat ulang lalu simpan kembali.",
          };
        }

        // Pra-periksa indeks unik uq_penerima_*_tempat_tugas (layanan tertentu): tolak SEBELUM menulis apa pun.
        // Satu kueri per layanan berbatas (maks. 5) dengan kesamaan biasa -- tanpa fungsi bantu daftar milik pustaka.
        const layananBatas = [...new Set(tertaut.map((t: { layanan: unknown }) => String(t.layanan || "")))]
          .filter((l) => (LAYANAN_BATASI_TEMPAT_TUGAS as string[]).includes(l));
        for (const lay of layananBatas) {
          const bentrok = await trx`
            select nama, layanan from penerima
            where tahun = ${TAHUN_AKTIF} and layanan = ${lay}
              and tempat_tugas = ${namaBaru} and alamat_tugas = ${alamatBaru}
              and rumah_ibadah_id is distinct from ${id}
            limit 1
          `;
          if (bentrok.length > 0) {
            return {
              sukses: false,
              pesan: "GAGAL: Nama + alamat baru sudah dipakai penerima " + String(bentrok[0].nama || "") + " untuk layanan " +
                String(bentrok[0].layanan || "") + " (belum tertaut ke rumah ibadah ini). Selesaikan data itu lebih dulu.",
            };
          }
        }

        // Riwayat dicatat SEBELUM data penerima diubah (supaya nilai lama terbaca).
        if (namaBerubah) {
          await trx`
            insert into riwayat_edit (waktu, editor_username, editor_role, penerima_id, tahun, nama_penerima, kolom_diubah, sebelum, sesudah)
            select now(), ${sesi.username}::text, ${sesi.role}::text, p.id, p.tahun, p.nama, 'Tempat Tugas', p.tempat_tugas, ${namaBaru}::text
            from penerima p
            where p.tahun = ${TAHUN_AKTIF} and p.rumah_ibadah_id = ${id} and p.tempat_tugas is distinct from ${namaBaru}
          `;
        }
        if (alamatBerubah) {
          await trx`
            insert into riwayat_edit (waktu, editor_username, editor_role, penerima_id, tahun, nama_penerima, kolom_diubah, sebelum, sesudah)
            select now(), ${sesi.username}::text, ${sesi.role}::text, p.id, p.tahun, p.nama, 'Alamat Tugas', p.alamat_tugas, ${alamatBaru}::text
            from penerima p
            where p.tahun = ${TAHUN_AKTIF} and p.rumah_ibadah_id = ${id} and p.alamat_tugas is distinct from ${alamatBaru}
          `;
        }
        await trx`
          update penerima set tempat_tugas = ${namaBaru}, alamat_tugas = ${alamatBaru}, diperbarui_at = now()
          where tahun = ${TAHUN_AKTIF} and rumah_ibadah_id = ${id}
        `;
        // Snapshot data_detail (Data Detail, cover PDF) ikut disamakan.
        await trx`
          update data_detail set tempat_tugas = ${namaBaru}, alamat_tugas = ${alamatBaru}, diperbarui_at = now()
          where tahun = ${TAHUN_AKTIF} and rumah_ibadah_id = ${id}
        `;
        await trx`
          insert into log_perubahan_rumah_ibadah
            (username, rumah_ibadah_id, aksi, nama_lama, alamat_lama, nama_baru, alamat_baru, tahun, jumlah, ids)
          values (${sesi.username}, ${id}, 'UBAH', ${String(lama.nama || "")}, ${String(lama.alamat || "")}, ${nama}, ${alamat},
                  ${TAHUN_AKTIF}, ${tertaut.length}, ${trx.json(tertaut.map((t: { id: unknown }) => Number(t.id)))})
        `;
      }

      await trx`
        update rumah_ibadah
        set jenis = ${jenis}, kecamatan = ${kecamatan}, kelurahan = ${kelurahan}, nama = ${nama}, alamat = ${alamat}
        where id = ${id}
      `;
      const pesanDasar = `Data rumah ibadah "${nama}" berhasil diperbarui.`;
      return menyebar
        ? {
          sukses: true,
          pesan: pesanDasar + " " + tertaut.length + " penerima yang tertaut ikut diperbarui.",
          jumlahPenerimaDiperbarui: tertaut.length,
        }
        : { sukses: true, pesan: pesanDasar, jumlahPenerimaDiperbarui: 0 };
    });
  } catch (err) {
    return { sukses: false, pesan: "Gagal memperbarui rumah ibadah: " + (err instanceof Error ? err.message : String(err)) };
  }
}

export async function hapusRumahIbadah(token: string, idRumahIbadah: number) {
  let sesi;
  try {
    sesi = await wajibSesi(token);
  } catch (e) {
    return { sukses: false, pesan: e instanceof Error ? e.message : String(e) };
  }
  if (sesi.role !== "UTAMA") {
    return { sukses: false, pesan: "Akses ditolak: Hanya Admin Utama yang dapat menghapus data rumah ibadah." };
  }

  const id = Number(idRumahIbadah);
  if (!id || id <= 0) return { sukses: false, pesan: "ID rumah ibadah tidak valid." };

  try {
    // Satu pernyataan: hapus HANYA bila tidak ada penerima (tahun mana pun) yang tertaut -- tidak ada celah antara
    // "cek dipakai" dan "hapus". Rumah ibadah yang masih dipakai tidak boleh hilang diam-diam.
    const deleted = await sql`
      delete from rumah_ibadah r
      where r.id = ${id}
        and not exists (select 1 from penerima p where p.rumah_ibadah_id = r.id)
      returning r.id, r.nama
    `;
    if (deleted.length === 0) {
      const info = await sql`
        select r.nama, (select count(*)::int from penerima p where p.rumah_ibadah_id = r.id) as dipakai
        from rumah_ibadah r where r.id = ${id}
      `;
      if (info.length === 0) {
        return { sukses: false, pesan: "Data rumah ibadah tidak ditemukan atau sudah dihapus sebelumnya." };
      }
      const dipakai = Number(info[0].dipakai) || 0;
      return {
        sukses: false,
        pesan: "GAGAL: Rumah ibadah \"" + String(info[0].nama || "") + "\" masih dipakai " + dipakai +
          " penerima sehingga tidak dapat dihapus. Pindahkan atau ubah tempat tugas penerima itu lebih dulu.",
      };
    }
    return { sukses: true, pesan: `Data rumah ibadah "${deleted[0]?.nama || ""}" berhasil dihapus.` };
  } catch (err) {
    const pesanErr = err instanceof Error ? err.message : String(err);
    // Pengaman tingkat database (foreign key ON DELETE RESTRICT, bila diterapkan): penerima baru saja tertaut di antara pengecekan dan hapus.
    if (/foreign key|23503/i.test(pesanErr)) {
      return { sukses: false, pesan: "GAGAL: Rumah ibadah ini baru saja dipakai penerima sehingga tidak dapat dihapus. Muat ulang daftar lalu periksa lagi." };
    }
    return { sukses: false, pesan: "Gagal menghapus data rumah ibadah: " + pesanErr };
  }
}
