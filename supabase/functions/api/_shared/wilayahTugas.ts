import { sql } from "./db.ts";
import { rapikanAlamat } from "./rapikanAlamat.ts";
import { rapikanTeks } from "./config.ts";
import { kelurahanTerkunciDari } from "./akses.ts";
import { putuskanKelurahanTugas } from "./validasiPenerima.ts";
import type { DataSesi } from "./sesi.ts";

// ---------------------------------------------------------------------------
// Wilayah tugas (Rencana Perbaikan Wilayah Tugas dan Domisili, 2026-10-09).
//
// Kolom penerima.kecamatan/kelurahan = WILAYAH TUGAS (dasar kuota & hak akses). Aturannya:
// - Tempat tugas yang cocok dengan tabel rumah_ibadah (nama + alamat): kecamatan & kelurahan
//   mengikuti rumah ibadah itu. Akun yang punya kecamatan ditolak bila rumah ibadahnya di
//   kecamatan lain. Batasan hanya di tingkat kecamatan -- kelurahan rumah ibadah TIDAK dibatasi.
// - Tidak cocok (RUMAH / LAINNYA / layanan tanpa data rumah ibadah): kecamatan dari sesi login
//   (kalau akunnya punya), kelurahan harus ada di kecamatan itu dan terkunci untuk akun kelurahan.
// - Akun UTAMA tidak dibatasi wilayah, tapi kecamatan yang DIPILIH harus sama dengan kecamatan
//   rumah ibadah (tidak diam-diam diganti; keputusan 2026-10-11).
//
// "Terikat" di sini = akun punya kecamatan di sesi. Sama dengan syarat yang sudah dipakai
// simpanDataKeSheet ("kecSesi && kecamatan !== kecSesi" -> tolak). Akun tanpa kecamatan:
// - Kemenag bebas (LAYANAN_KEMENAG_BEBAS): kecamatan MENGIKUTI rumah ibadah (aturan PDF).
// - Selain itu (UTAMA, GMM se-Kota Medan): kecamatan yang dipilih harus sama dengan rumah ibadah.
// Penolakan di formulir saja bisa dilewati -- pemeriksaan di server ini yang wajib.
// ---------------------------------------------------------------------------

// Layanan Kemenag yang TIDAK terikat kecamatan: kecamatan tugas mengikuti rumah ibadah yang dipilih.
// Sama dengan ROLE_KEMENAG_BEBAS di public/js/app-core.js -- jaga tetap sinkron.
export const LAYANAN_KEMENAG_BEBAS = [
  "GURU SEKOLAH BUDDHA",
  "GURU SEKOLAH HINDU",
  "GURU SEKOLAH KONG HU CHU",
  "GURU SEKOLAH MINGGU",
  "PENATUA GEREJA",
];

// Layanan yang tempat tugasnya WAJIB rumah ibadah terdaftar (tidak punya opsi RUMAH/LAINNYA di
// formulir). Sama dengan kategoriModal (app-admin.js) + Kemenag bebas (ROLE_KEMENAG_BEBAS di
// app-core.js). GMM & USTADZ sengaja TIDAK di sini: punya opsi RUMAH/LAINNYA (isi manual).
// Diberlakukan untuk input baru (semua peran, termasuk UTAMA) dan untuk perubahan tempat tugas/layanan
// (edit data & Kelola Data). Data lama yang sudah tidak cocok dibiarkan selama tempat tugas/layanannya
// tidak diubah, supaya edit kolom lain tidak tiba-tiba gagal.
export const LAYANAN_WAJIB_RUMAH_IBADAH = [
  "IMAM MASJID",
  "KHATIB JUMAT",
  "NAZIR MASJID",
  "NAZIR MUSHOLLA",
  "PENGURUS GEREJA",
  "PENGURUS VIHARA/KLENTENG/KUIL",
  "PETUGAS GEREJA KATOLIK",
  "GURU SEKOLAH BUDDHA",
  "GURU SEKOLAH HINDU",
  "GURU SEKOLAH KONG HU CHU",
  "GURU SEKOLAH MINGGU",
  "PENATUA GEREJA",
];

// `id` = rumah_ibadah.id (bigint -> Number); null bila tidak tersedia. Dipakai menautkan penerima ke rumah ibadah
// (penerima.rumah_ibadah_id, plans/plan-penautan-rumah-ibadah-id.md).
type LokasiRumahIbadah = { id: number | null; kecamatan: string; kelurahan: string };

/**
 * Pilih ID rumah ibadah untuk sebuah penerima dari hasil `cariRumahIbadah` (nama + alamat persis).
 * - tepat 1 kecocokan  -> ID itu
 * - >1 kecocokan       -> dipersempit dengan kecamatan + kelurahan penerima; hanya bila tersisa tepat 1 -> ID itu
 * - 0 kecocokan / tetap ambigu -> null (penerima dibiarkan tidak tertaut; perilaku sama seperti sebelum fitur ini)
 */
export function pilihRumahIbadahId(lokasi: LokasiRumahIbadah[], kecamatan: unknown, kelurahan: unknown): number | null {
  const sah = lokasi.filter((l) => l.id != null && Number.isFinite(Number(l.id)));
  if (sah.length === 1) return Number(sah[0].id);
  if (sah.length === 0) return null;
  const kec = rapikanTeks(kecamatan);
  const kel = rapikanTeks(kelurahan);
  const sempit = sah.filter((l) => l.kecamatan === kec && l.kelurahan === kel);
  return sempit.length === 1 ? Number(sempit[0].id) : null;
}

// Semua rumah ibadah dengan nama + alamat yang sama persis (setelah rapikanTeks, normalisasi
// yang sama dipakai saat menyimpan tempat_tugas/alamat_tugas). Bisa >1 baris: nama+alamat
// kembar di kelurahan/kecamatan berbeda.
// `q` = pelaksana kueri; secara bawaan pool global. Dari dalam transaksi (mis. Kelola Data) teruskan objek
// transaksinya: pool hanya punya 2 koneksi, jadi kueri tambahan di luar transaksi bisa saling menunggu.
export async function cariRumahIbadah(tempatTugas: string, alamatTugas: string, q: any = sql): Promise<LokasiRumahIbadah[]> {
  const nama = rapikanTeks(tempatTugas);
  const alamat = rapikanAlamat(alamatTugas);
  if (!nama) return [];
  const rows = await q`
    select id, kecamatan, kelurahan, alamat
    from rumah_ibadah
    where upper(btrim(regexp_replace(nama, '\\s+', ' ', 'g'))) = ${nama}
  `;
  const hasil: LokasiRumahIbadah[] = [];
  for (const r of rows) {
    if (rapikanAlamat(r.alamat) !== alamat) continue;
    hasil.push({
      id: r.id == null ? null : Number(r.id),
      kecamatan: rapikanTeks(r.kecamatan),
      kelurahan: rapikanTeks(r.kelurahan),
    });
  }
  return hasil;
}

export function layananWajibRumahIbadah(layanan: unknown): boolean {
  return LAYANAN_WAJIB_RUMAH_IBADAH.includes(rapikanTeks(layanan));
}

// Pesan untuk input baru (ada tombol "Pilih Rumah Ibadah" di formulir).
function pesanWajibDaftarInput(layanan: string): string {
  return "GAGAL: Tempat tugas untuk layanan " + layanan + " wajib dipilih dari daftar rumah ibadah. " +
    "Silakan klik tombol \"Pilih Rumah Ibadah\" lalu pilih ulang.";
}

/**
 * Untuk PERUBAHAN tempat tugas/layanan pada data yang sudah ada (edit data & Kelola Data): layanan yang wajib
 * memakai daftar rumah ibadah harus tetap berpasangan nama + alamat persis dengan satu baris di tabel rumah_ibadah.
 * Layanan lain (Bilal Jenazah, Penggali Kubur, Guru Maghrib Mengaji, Ustadz/Ustadzah) lolos tanpa pemeriksaan.
 */
export async function periksaTempatTugasDariDaftar(
  layanan: string,
  tempatTugas: string,
  alamatTugas: string,
  q: any = sql,
): Promise<{ ok: true } | { ok: false; pesan: string }> {
  const lay = rapikanTeks(layanan);
  if (!layananWajibRumahIbadah(lay)) return { ok: true };
  const lokasi = await cariRumahIbadah(tempatTugas, alamatTugas, q);
  if (lokasi.length > 0) return { ok: true };
  return {
    ok: false,
    pesan: "GAGAL: Tempat tugas \"" + rapikanTeks(tempatTugas) + "\" (alamat \"" + rapikanTeks(alamatTugas) +
      "\") untuk layanan " + lay + " tidak ada di daftar rumah ibadah. Nama dan alamatnya harus sama persis dengan " +
      "daftar. Pilih dari daftar rumah ibadah, atau minta Admin menambah/memperbaiki data di Manajemen Data Rumah Ibadah terlebih dahulu.",
  };
}

/**
 * Kelola Data (plans/plan-pilih-rumah-ibadah-kelola-data.md, keputusan user 2026-11-06): untuk layanan wajib-daftar, rumah ibadah
 * (nama + alamat) harus berada di KECAMATAN dan KELURAHAN yang sama dengan wilayah tugas penerima. Dipanggil hanya bila tempat/alamat/
 * layanan/kecamatan/kelurahan berubah pada edit. Rumah ibadah yang tidak ditemukan di daftar TIDAK ditolak di sini (itu urusan
 * `periksaTempatTugasDariDaftar`, yang hanya berlaku bila tempat/alamat/layanan berubah; data lama dibiarkan bila yang diubah wilayahnya saja).
 * Nama + alamat kembar di wilayah berbeda: cukup salah satunya cocok.
 */
export async function periksaWilayahRumahIbadah(
  layanan: string,
  tempatTugas: string,
  alamatTugas: string,
  kecamatan: string,
  kelurahan: string,
  q: any = sql,
): Promise<{ ok: true } | { ok: false; pesan: string }> {
  if (!layananWajibRumahIbadah(layanan)) return { ok: true };
  const lokasi = await cariRumahIbadah(tempatTugas, alamatTugas, q);
  if (lokasi.length === 0) return { ok: true };
  const kec = rapikanTeks(kecamatan);
  const kel = rapikanTeks(kelurahan);
  if (lokasi.some((l) => l.kecamatan === kec && l.kelurahan === kel)) return { ok: true };
  const l = lokasi[0];
  return {
    ok: false,
    pesan: "GAGAL: " + rapikanTeks(tempatTugas) + " tercatat di Kec. " + l.kecamatan + ", Kel. " + l.kelurahan +
      ", sedangkan wilayah penerima adalah Kec. " + kec + ", Kel. " + kel + ". Pilih rumah ibadah di wilayah yang sama, " +
      "atau ubah Kecamatan/Kelurahan penerima terlebih dahulu.",
  };
}

export async function kelurahanAdaDiKecamatan(kecamatan: string, kelurahan: string): Promise<boolean> {
  const kec = rapikanTeks(kecamatan);
  const kel = rapikanTeks(kelurahan);
  if (!kec || !kel) return false;
  const rows = await sql`
    select 1 from wilayah
    where upper(btrim(regexp_replace(kecamatan, '\\s+', ' ', 'g'))) = ${kec}
      and upper(btrim(regexp_replace(kelurahan, '\\s+', ' ', 'g'))) = ${kel}
    limit 1
  `;
  return rows.length > 0;
}

function unik(daftar: string[]): string[] {
  return Array.from(new Set(daftar)).sort();
}

export type HasilWilayahTugas =
  | { ok: true; kecamatan: string; kelurahan: string; dariRumahIbadah: boolean }
  | { ok: false; pesan: string; soalKelurahan?: boolean };

/**
 * Tentukan kecamatan & kelurahan wilayah tugas yang sah untuk input baru (simpanDataKeSheet,
 * validasiDataBaru). `kecamatan`/`kelurahan` = kiriman formulir; hasilnya yang harus disimpan.
 * Formulir lama (cache PWA) yang mengirim kelurahan domisili tetap lolos: kalau tempat tugasnya
 * rumah ibadah, kelurahan diambil dari rumah ibadah itu.
 */
export async function tentukanWilayahTugas(params: {
  sesi: DataSesi;
  layanan: string;
  tempatTugas: string;
  alamatTugas: string;
  kecamatan: string;
  kelurahan: string;
}): Promise<HasilWilayahTugas> {
  const { sesi } = params;
  const layanan = rapikanTeks(params.layanan);
  const kecKirim = rapikanTeks(params.kecamatan);
  const kelKirim = rapikanTeks(params.kelurahan);
  const peran = rapikanTeks(sesi.role);
  const kecSesi = rapikanTeks(sesi.kecamatan);
  const kelTerkunci = rapikanTeks(kelurahanTerkunciDari(sesi));

  const lokasi = await cariRumahIbadah(params.tempatTugas, params.alamatTugas);

  // Tolak bila kecamatan yang DIPILIH petugas berbeda dari kecamatan rumah ibadah (lihat catatan atas).
  const tolakBedaKecamatan = (): HasilWilayahTugas | null => {
    if (!kecKirim || lokasi.length === 0) return null;
    if (unik(lokasi.map((l) => l.kecamatan)).includes(kecKirim)) return null;
    const l = lokasi[0];
    return {
      ok: false,
      pesan: "GAGAL: " + rapikanTeks(params.tempatTugas) + " tercatat di Kec. " + l.kecamatan + ", Kel. " + l.kelurahan +
        ", sedangkan Kecamatan Lokasi Tugas yang dipilih adalah " + kecKirim + ". Pilih rumah ibadah di " + kecKirim +
        ", atau ubah Kecamatan Lokasi Tugas terlebih dahulu.",
    };
  };

  if (peran === "UTAMA") {
    const tolak = tolakBedaKecamatan();
    if (tolak) return tolak;
    // Layanan wajib-daftar: tempat tugas Admin Utama juga harus rumah ibadah terdaftar (sebelumnya cabang ini
    // keluar lebih awal sehingga teks bebas bisa tersimpan lewat Admin Utama / permintaan langsung ke server).
    if (lokasi.length === 0 && LAYANAN_WAJIB_RUMAH_IBADAH.includes(layanan)) {
      return { ok: false, pesan: pesanWajibDaftarInput(layanan) };
    }
    // Admin Utama tidak dibatasi wilayah, tetapi kelurahan tugas TETAP wajib terisi dan sah (sama seperti petugas lain):
    // sebelumnya langsung diloloskan sehingga kelurahan kosong/ngawur bisa tersimpan (plans/plan-perbaikan-validasi-data-penerima.md, G5).
    if (!kecKirim) return { ok: false, pesan: "GAGAL: Kecamatan wilayah tugas wajib dipilih." };
    const kel = await putuskanKelurahanTugas({
      kecamatan: kecKirim,
      kelurahanKirim: kelKirim,
      daftarKelurahanRumahIbadah: lokasi.filter((l) => l.kecamatan === kecKirim && l.kelurahan).map((l) => l.kelurahan),
      tempatTugas: rapikanTeks(params.tempatTugas),
      adaDiWilayah: kelurahanAdaDiKecamatan,
    });
    if (!kel.ok) return kel;
    return { ok: true, kecamatan: kecKirim, kelurahan: kel.kelurahan, dariRumahIbadah: false };
  }

  if (lokasi.length > 0) {
    const daftarKec = unik(lokasi.map((l) => l.kecamatan));
    if (kecSesi && !daftarKec.includes(kecSesi)) {
      const l = lokasi[0];
      return {
        ok: false,
        pesan: "GAGAL: " + rapikanTeks(params.tempatTugas) + " tercatat di Kec. " + l.kecamatan +
          ", Kel. " + l.kelurahan + " -- di luar wilayah akun Anda (Kecamatan " + kecSesi + ").",
      };
    }
    // Akun tanpa kecamatan yang BUKAN Kemenag bebas (mis. GMM se-Kota): kecamatan pilihan harus cocok.
    if (!kecSesi && !LAYANAN_KEMENAG_BEBAS.includes(peran)) {
      const tolak = tolakBedaKecamatan();
      if (tolak) return tolak;
    }
    let kecTugas: string;
    if (kecSesi) kecTugas = kecSesi;
    else if (daftarKec.includes(kecKirim)) kecTugas = kecKirim;
    else if (daftarKec.length === 1) kecTugas = daftarKec[0];
    else {
      return {
        ok: false,
        pesan: "GAGAL: " + rapikanTeks(params.tempatTugas) + " tercatat di beberapa kecamatan (" +
          daftarKec.join(", ") + "). Silakan pilih ulang rumah ibadah dari daftar.",
      };
    }
    // Kelurahan kosong di data rumah ibadah diabaikan; kalau semuanya kosong, kelurahan dipilih
    // manual oleh petugas dan diperiksa ke tabel wilayah seperti input langsung.
    const daftarKel = unik(lokasi.filter((l) => l.kecamatan === kecTugas && l.kelurahan).map((l) => l.kelurahan));

    // Akun kelurahan: rumah ibadah wajib di kelurahannya sendiri (keputusan 2026-10-10), dan kelurahan
    // tugas disimpan persis dgn ejaan kelurahan akun supaya baris ini tetap tampil di Lihat Data
    // akun itu (filter lolosAksesBarisLihatData: kelurahan === kelurahanTerkunci).
    if (kelTerkunci) {
      if (daftarKel.length > 0 && !daftarKel.includes(kelTerkunci)) {
        return {
          ok: false,
          pesan: "GAGAL: " + rapikanTeks(params.tempatTugas) + " tercatat di Kel. " + daftarKel.join(" / ") +
            " -- di luar kelurahan akun Anda (Kelurahan " + kelTerkunci + ").",
        };
      }
      return { ok: true, kecamatan: kecTugas, kelurahan: kelTerkunci, dariRumahIbadah: true };
    }

    if (daftarKel.length === 0) {
      if (!kelKirim) return { ok: false, pesan: "GAGAL: Kelurahan wilayah tugas wajib dipilih.", soalKelurahan: true };
      if (!(await kelurahanAdaDiKecamatan(kecTugas, kelKirim))) {
        return {
          ok: false,
          pesan: "GAGAL: Kelurahan " + kelKirim + " tidak berada di Kecamatan " + kecTugas + ".",
          soalKelurahan: true,
        };
      }
      return { ok: true, kecamatan: kecTugas, kelurahan: kelKirim, dariRumahIbadah: true };
    }
    let kelTugas: string;
    if (daftarKel.includes(kelKirim)) kelTugas = kelKirim;
    else if (daftarKel.length === 1) kelTugas = daftarKel[0];
    else {
      return {
        ok: false,
        pesan: "GAGAL: " + rapikanTeks(params.tempatTugas) + " tercatat di beberapa kelurahan (" +
          daftarKel.join(", ") + "). Silakan pilih ulang rumah ibadah dari daftar.",
      };
    }
    return { ok: true, kecamatan: kecTugas, kelurahan: kelTugas, dariRumahIbadah: true };
  }

  // Tidak cocok dengan rumah ibadah terdaftar = input langsung oleh petugas.
  if (LAYANAN_WAJIB_RUMAH_IBADAH.includes(layanan)) {
    return { ok: false, pesan: pesanWajibDaftarInput(layanan) };
  }
  const kecTugas = kecSesi || kecKirim;
  if (!kecTugas) return { ok: false, pesan: "GAGAL: Kecamatan wilayah tugas wajib dipilih." };
  if (kelTerkunci && kelKirim !== kelTerkunci) {
    return {
      ok: false,
      pesan: "GAGAL: Akun Anda hanya berwenang mengisi data untuk Kelurahan " + kelTerkunci + ".",
      soalKelurahan: true,
    };
  }
  if (!kelKirim) return { ok: false, pesan: "GAGAL: Kelurahan wilayah tugas wajib dipilih.", soalKelurahan: true };
  if (!(await kelurahanAdaDiKecamatan(kecTugas, kelKirim))) {
    return {
      ok: false,
      pesan: "GAGAL: Kelurahan " + kelKirim + " tidak berada di Kecamatan " + kecTugas + ".",
      soalKelurahan: true,
    };
  }
  return { ok: true, kecamatan: kecTugas, kelurahan: kelKirim, dariRumahIbadah: false };
}
