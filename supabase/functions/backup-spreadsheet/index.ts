// ============================================================================
// Edge Function: backup-spreadsheet
// Snapshot Generator & Disaster Recovery Auto-Backup ke Google Spreadsheet 3x Sehari
// Jadwal: 08.00 WIB, 16.00 WIB, 00.00 WIB (via PostgreSQL pg_cron + pg_net)
// Menggunakan 1 panggilan batchUpdate tunggal (hemat kuota Google Sheets API v4)
// ============================================================================

import { sql } from "../_shared/db.ts";
import { SS_ID_PENYIMPANAN, TAHUN_AKTIF } from "../_shared/config.ts";
import { formatTanggalDDMMYYYY, formatTanggalWaktuWIB, tentukanTglStatusDataDetail } from "../_shared/tanggal.ts";
import { ambilAccessTokenGoogleSheets } from "../_shared/googleAuth.ts";

const HEADER_PENERIMA_41_KOLOM = [
  "NO", "NAMA", "NIK", "JENIS KELAMIN", "TEMPAT LAHIR", "TANGGAL LAHIR", "ALAMAT DOMISILI",
  "JENIS LAYANAN", "TEMPAT TUGAS", "ALAMAT TUGAS", "KECAMATAN", "KELURAHAN",
  "NAMA REKENING", "NOMOR REKENING", "KANTOR CABANG", "NO. KONTAK", "STATUS BPJS", "UMUR",
  "KTP", "BUKU REKENING", "SURAT PERMOHONAN", "SURAT PERNYATAAN", "DOMISILI KELURAHAN",
  "FORMULIR PENDATAAN", "BERKAS PENDUKUNG", "FOTO PLANK", "FOTO LOKASI", "FOTO KEGIATAN",
  "REKOMENDASI BKM", "REKOMENDASI RUMAH IBADAH", "ID FOLDER BERKAS", "KOORDINAT LOKASI",
  "STATUS VERIFIKASI", "KETERANGAN VERIFIKASI", "TANGGAL VERIFIKASI", "DIVERIFIKASI OLEH",
  "BATAS WAKTU PERBAIKAN", "CATATAN PERBEDAAN NAMA", "TANGGAL LAPOR PERBAIKAN", "DILAPOR OLEH", "UNGGAH DOMISILI RUMAH IBADAH"
];

const HEADER_DATA_DETAIL = [
  "ID", "TAHUN", "NAMA", "NIK", "JENIS KELAMIN", "TEMPAT LAHIR", "TANGGAL LAHIR",
  "ALAMAT", "LAYANAN", "TEMPAT TUGAS", "ALAMAT TUGAS", "KECAMATAN", "KELURAHAN",
  "NAMA REKENING", "NOMOR REKENING", "KANTOR CABANG", "NO KONTAK", "STATUS BPJS", "UMUR",
  "STATUS", "TANGGAL VERIFIKASI"
];

const HEADER_KUOTA = [
  "KECAMATAN", "LAYANAN", "KUOTA MAKS"
];

const HEADER_LOG = [
  "WAKTU (WIB)", "JUMLAH BARIS PENERIMA", "DURASI (MS)", "STATUS", "KETERANGAN"
];

function barisKeArraySheet(r: Record<string, unknown>): unknown[] {
  const teks = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const kutip = (v: unknown) => {
    const s = teks(v);
    return s ? "'" + s : "";
  };

  return [
    r.nomor_urut ?? "",
    teks(r.nama),
    kutip(r.nik),
    teks(r.jenis_kelamin),
    teks(r.tempat_lahir),
    formatTanggalDDMMYYYY(r.tanggal_lahir as string),
    teks(r.alamat),
    teks(r.layanan),
    teks(r.tempat_tugas),
    teks(r.alamat_tugas),
    teks(r.kecamatan),
    teks(r.kelurahan),
    teks(r.nama_rekening),
    kutip(r.nomor_rekening),
    teks(r.kantor_cabang),
    kutip(r.no_kontak),
    teks(r.status_bpjs_tk),
    r.umur ?? "",
    teks(r.link_ktp),
    teks(r.link_buku_rekening),
    teks(r.link_surat_permohonan),
    teks(r.link_pernyataan_satu_bantuan),
    teks(r.link_domisili_kelurahan),
    teks(r.link_formulir_pendataan),
    teks(r.link_berkas_pendukung),
    teks(r.link_foto_plank_rumah_ibadah),
    teks(r.link_foto_lokasi_ibadah),
    teks(r.link_foto_kegiatan_belajar),
    teks(r.link_rekomendasi_bkm),
    teks(r.link_rekomendasi_rumah_ibadah),
    teks(r.id_folder_berkas),
    teks(r.link_koordinat_lokasi),
    teks(r.status_verifikasi),
    teks(r.keterangan_verifikasi),
    formatTanggalWaktuWIB(r.tanggal_verifikasi as string),
    teks(r.diverifikasi_oleh),
    formatTanggalDDMMYYYY(r.batas_waktu_perbaikan as string),
    teks(r.catatan_perbedaan_nama),
    formatTanggalWaktuWIB(r.tanggal_lapor_perbaikan as string),
    teks(r.dilapor_oleh),
    teks(r.link_domisili_rumah_ibadah),
  ];
}

// ============================================================================
// Smart Non-Destructive Merge: Penerima (41 Kolom)
// Pertahankan seluruh baris lama di spreadsheet; upsert berbasis NIK.
// Data lama di sheet yang tidak ada di DB tidak akan pernah tertimpa/dihapus.
// ============================================================================
function smartMergePenerima(
  existingSheetData: unknown[][],
  freshRows: unknown[][],
  headerDefault: string[],
): { values: unknown[][]; stats: { updated: number; appended: number; preserved: number } } {
  const result: unknown[][] = [];

  if (!existingSheetData || existingSheetData.length === 0) {
    result.push(headerDefault, ...freshRows);
    return {
      values: result,
      stats: { updated: 0, appended: freshRows.length, preserved: 0 },
    };
  }

  // Salin data lama sheet apa adanya
  for (const r of existingSheetData) {
    result.push(Array.isArray(r) ? [...r] : [r]);
  }

  // Baris 0 adalah header
  if (result.length === 0 || !Array.isArray(result[0]) || result[0].length === 0) {
    result[0] = headerDefault;
  }
  // Sheet lama baru punya 40 kolom: tambahkan judul kolom ke-41 tanpa menyentuh kolom lain.
  if (!result[0][40] && headerDefault[40]) result[0][40] = headerDefault[40];

  // Peta NIK ke nomor baris di sheet (Kolom C / indeks 2)
  const nikMap = new Map<string, number>();
  for (let i = 1; i < result.length; i++) {
    const row = result[i];
    if (Array.isArray(row) && row.length > 2) {
      const rawNik = String(row[2] || "").replace(/^'/, "").trim();
      if (rawNik) nikMap.set(rawNik, i);
    }
  }

  let updated = 0;
  let appended = 0;
  const processedNiks = new Set<string>();

  for (const newRow of freshRows) {
    const rawNik = String((newRow as unknown[])[2] || "").replace(/^'/, "").trim();
    if (rawNik && nikMap.has(rawNik)) {
      const existingIdx = nikMap.get(rawNik)!;
      result[existingIdx] = newRow;
      updated++;
      processedNiks.add(rawNik);
    } else {
      result.push(newRow);
      appended++;
      if (rawNik) processedNiks.add(rawNik);
    }
  }

  const totalDataRows = Math.max(0, result.length - 1);
  const preserved = Math.max(0, totalDataRows - updated - appended);

  return { values: result, stats: { updated, appended, preserved } };
}

// ============================================================================
// Data Detail (21 Kolom): CERMIN, bukan penggabungan (permintaan user 2026-12-20).
// Isinya selalu sama dengan Data Detail di aplikasi (hanya Memenuhi Syarat). Riwayat lengkap semua yang pernah diinput --
// termasuk yang dihapus atau NIK-nya diganti -- tetap ada di tab "Data Input 2027" (penggabungan tanpa menghapus).
// ============================================================================
function cerminDetail(
  freshRows: unknown[][],
  headerDefault: string[],
): { values: unknown[][]; stats: { updated: number; appended: number; preserved: number } } {
  return { values: [headerDefault, ...freshRows], stats: { updated: freshRows.length, appended: 0, preserved: 0 } };
}

// ============================================================================
// Smart Non-Destructive Merge: Kuota (3 Kolom)
// ============================================================================
function smartMergeKuota(
  existingSheetData: unknown[][],
  freshRows: unknown[][],
  headerDefault: string[],
): { values: unknown[][]; stats: { updated: number; appended: number; preserved: number } } {
  const result: unknown[][] = [];
  if (!existingSheetData || existingSheetData.length === 0) {
    result.push(headerDefault, ...freshRows);
    return {
      values: result,
      stats: { updated: 0, appended: freshRows.length, preserved: 0 },
    };
  }

  for (const r of existingSheetData) {
    result.push(Array.isArray(r) ? [...r] : [r]);
  }

  if (result.length === 0 || !Array.isArray(result[0]) || result[0].length === 0) {
    result[0] = headerDefault;
  }

  const keyMap = new Map<string, number>();
  for (let i = 1; i < result.length; i++) {
    const row = result[i];
    if (Array.isArray(row) && row.length >= 2) {
      const key = `${String(row[0] || "").trim().toUpperCase()}|${String(row[1] || "").trim().toUpperCase()}`;
      keyMap.set(key, i);
    }
  }

  let updated = 0;
  let appended = 0;

  for (const newRow of freshRows) {
    const key = `${String((newRow as unknown[])[0] || "").trim().toUpperCase()}|${String((newRow as unknown[])[1] || "").trim().toUpperCase()}`;
    if (keyMap.has(key)) {
      result[keyMap.get(key)!] = newRow;
      updated++;
    } else {
      result.push(newRow);
      appended++;
    }
  }

  const preserved = Math.max(0, (result.length - 1) - updated - appended);
  return { values: result, stats: { updated, appended, preserved } };
}

// kolomMinimal: judul sheet -> jumlah kolom minimal. Sheet baru default-nya cuma 26 kolom (A:Z), dan
// Sheets API menolak penulisan di luar grid ("exceeds grid limits"), jadi grid dilebarkan dulu.
async function pastikanSheetTersedia(
  spreadsheetId: string,
  accessToken: string,
  daftarJudul: string[],
  kolomMinimal: Record<string, number> = {},
) {
  try {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(title,sheetId,gridProperties.columnCount)`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!metaRes.ok) return;
    const meta = await metaRes.json();
    type PropSheet = { title?: string; sheetId?: number; gridProperties?: { columnCount?: number } };
    const daftarSheet: PropSheet[] = ((meta && meta.sheets) || []).map((s: { properties?: PropSheet }) => s.properties || {});
    const sheetsAda = new Set(daftarSheet.map((p) => p.title));

    // deno-lint-ignore no-explicit-any
    const requests: any[] = [];
    for (const judul of daftarJudul) {
      const minKolom = kolomMinimal[judul];
      if (!sheetsAda.has(judul)) {
        requests.push({
          addSheet: {
            properties: minKolom ? { title: judul, gridProperties: { columnCount: Math.max(minKolom, 26) } } : { title: judul },
          },
        });
      } else if (minKolom) {
        const ada = daftarSheet.find((p) => p.title === judul);
        if (ada && ada.sheetId !== undefined && (ada.gridProperties?.columnCount ?? 0) < minKolom) {
          requests.push({
            updateSheetProperties: {
              properties: { sheetId: ada.sheetId, gridProperties: { columnCount: minKolom } },
              fields: "gridProperties.columnCount",
            },
          });
        }
      }
    }

    if (requests.length > 0) {
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ requests }),
      });
    }
  } catch (e) {
    // Non-blocking: kegagalan bikin sheet baru tidak menghentikan proses backup utama.
    // Tetap di-log (BUKAN dibungkam total) supaya muncul di Supabase Function Logs -- tanpa ini,
    // sheet target bisa hilang/gagal dibuat berkali-kali tanpa ada jejak sama sekali.
    console.error("backup-spreadsheet: gagal pastikanSheetTersedia:", e);
  }
}

Deno.serve(async (req: Request) => {
  const mulai = Date.now();
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type, x-sync-secret",
      },
    });
  }

  // Verifikasi Secret
  const secretHeader = req.headers.get("x-sync-secret") || "";
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  // PENTING -- PRASYARAT SEBELUM DEPLOY PERUBAHAN INI:
  // Fallback hardcode "DJPM2027_BACKUP_SECRET" SUDAH DIHAPUS (2026-09-19) karena literal yang
  // SAMA PERSIS ada di migrasi git supabase/migrations/20260916160000_realtime_auth_and_backup_cron.sql
  // (coalesce(... , 'DJPM2027_BACKUP_SECRET') pada job pg_cron) -- siapapun yang baca repo bisa
  // panggil endpoint ini tanpa otorisasi asli selama Vault secret belum diset. Sekarang fail-closed
  // sama seperti pola di api/cron.js (2026-09-15).
  //
  // WAJIB DILAKUKAN DULU SEBELUM DEPLOY: buka Supabase Dashboard -> Database -> Vault, pastikan
  // ada secret bernama "sync_worker_secret" terisi (nilai bebas, string acak panjang), DAN nilai
  // itu SAMA PERSIS dengan yang dipakai di coalesce() pada migrasi 20260916160000 di atas. Kalau
  // belum ada / belum disamakan, cron backup 3x/hari akan berhenti total (500) tanpa peringatan
  // lain begitu perubahan ini di-deploy.
  const expectedSecret = Deno.env.get("SYNC_WORKER_SECRET") || Deno.env.get("GAS_SECRET_TOKEN") || "";

  if (!expectedSecret) {
    return new Response(JSON.stringify({
      error: "SYNC_WORKER_SECRET belum diset di environment/Vault. Backup dihentikan (fail-closed) daripada menerima secret default yang bisa ditebak dari kode.",
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (secretHeader !== expectedSecret && token !== expectedSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized: Kredensial tidak sah" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  let mode = "SCHEDULED";
  try {
    const body = await req.json().catch(() => ({}));
    if (body && body.mode) mode = String(body.mode).toUpperCase();
  } catch (_e) {
    // default SCHEDULED
  }

  try {
    // 1. Ambil data snapshot penerima aktif dari PostgreSQL
    const rowsPenerima = await sql`
      select * from penerima
      where tahun = ${TAHUN_AKTIF}
      order by nomor_urut asc, id asc
    `;

    // 2. Ambil data snapshot data_detail (Memenuhi Syarat) dari PostgreSQL
    // Tab "Data Detail" di sheet adalah CERMIN murni: hanya yang sekarang berstatus Memenuhi Syarat (permintaan user 2026-12-20).
    const rowsDetail = await sql`
      select d.* from data_detail d
      join penerima p on p.id = d.penerima_id and p.tahun = d.tahun
      where d.tahun = ${TAHUN_AKTIF} and p.status_verifikasi = 'Memenuhi Syarat'
      order by d.layanan asc, d.kecamatan asc, d.kelurahan asc, d.nama asc, d.id asc
    `;

    // 2a. Penerima berstatus Tidak Memenuhi Syarat (permintaan user 2026-12-20). Sumbernya tabel penerima
    // (bukan data_detail, karena data_detail hanya ada untuk Memenuhi Syarat). Tab ini juga CERMIN murni.
    const rowsTms = await sql`
      select * from penerima
      where tahun = ${TAHUN_AKTIF} and status_verifikasi = 'Tidak Memenuhi Syarat'
      order by layanan asc, kecamatan asc, kelurahan asc, nama asc, id asc
    `;

    // 2b. Tanggal SK Wali Kota (Tools > Tanggal SK): kolom "Tgl Status" Data Detail untuk baris AKTIF
    // diselaraskan dengan layar Data Detail (fungsi yang sama: tentukanTglStatusDataDetail).
    const refSk = await sql`select tanggal_sk from referensi_sk_walikota where id = 1`;
    const tanggalSk = refSk[0]?.tanggal_sk ?? null;

    // 3. Ambil data snapshot kuota dari PostgreSQL
    const rowsKuota = await sql`
      select kecamatan, layanan, kuota_maks
      from kuota
      order by kecamatan asc, layanan asc
    `;

    // 4. Format baris baru ke struktur array
    const freshPenerimaRows = rowsPenerima.map(barisKeArraySheet);
    const freshTmsRows = rowsTms.map(barisKeArraySheet);

    const freshDetailRows = rowsDetail.map((r: Record<string, unknown>) => [
      r.id ?? "",
      r.tahun ?? "",
      String(r.nama || ""),
      r.nik ? "'" + String(r.nik) : "",
      String(r.jenis_kelamin || ""),
      String(r.tempat_lahir || ""),
      formatTanggalDDMMYYYY(r.tanggal_lahir as string),
      String(r.alamat || ""),
      String(r.layanan || ""),
      String(r.tempat_tugas || ""),
      String(r.alamat_tugas || ""),
      String(r.kecamatan || ""),
      String(r.kelurahan || ""),
      String(r.nama_rekening || ""),
      r.nomor_rekening ? "'" + String(r.nomor_rekening) : "",
      String(r.kantor_cabang || ""),
      r.no_kontak ? "'" + String(r.no_kontak) : "",
      String(r.status_bpjs_tk || ""),
      r.umur ?? "",
      String(r.status || ""),
      tentukanTglStatusDataDetail({
        tahunBaris: r.tahun as number,
        tahunAktif: TAHUN_AKTIF,
        status: r.status,
        tglStatus: (r.tgl_status || r.tanggal_verifikasi) as string,
        tanggalSk: tanggalSk as string | Date | null,
      }),
    ]);

    const freshKuotaRows = rowsKuota.map((r: Record<string, unknown>) => [
      String(r.kecamatan || ""),
      String(r.layanan || ""),
      Number(r.kuota_maks) || 0,
    ]);

    // 5. Autentikasi Google Sheets API v4
    const accessToken = await ambilAccessTokenGoogleSheets();
    const spreadsheetId = SS_ID_PENYIMPANAN;

    const sheetPenerima = `Data Input ${TAHUN_AKTIF}`;
    const sheetDataDetail = "Data Memenuhi Syarat";
    const sheetTms = "Data Tidak Memenuhi Syarat";
    const sheetKuota = "Kuota";
    const sheetLog = "Log_Backup";

    // Pastikan seluruh tab tujuan tersedia di spreadsheet, auto-create jika belum ada.
    // "Arsip Data Detail" dibuat di sini sebagai jaring pengaman — tab ini diisi secara
    // real-time oleh arsipkanDataDetail() (dataDetail.ts), bukan oleh backup rutin.
    await pastikanSheetTersedia(spreadsheetId, accessToken, [
      sheetPenerima,
      sheetDataDetail,
      sheetTms,
      "Arsip Data Detail",
      sheetKuota,
      sheetLog,
    ], { [sheetPenerima]: HEADER_PENERIMA_41_KOLOM.length, [sheetTms]: HEADER_PENERIMA_41_KOLOM.length });

    // 6. Baca data eksisting dari Google Sheets (1x batchGet tunggal)
    const rangesToRead = [
      `${sheetPenerima}!A:AO`,
      `${sheetDataDetail}!A:U`,
      `${sheetKuota}!A:C`,
      `${sheetTms}!A:AO`,
    ];
    const resGet = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?` +
      rangesToRead.map((r) => `ranges=${encodeURIComponent(r)}`).join("&"),
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    const readData = resGet.ok ? await resGet.json() : { valueRanges: [] };
    const existingPenerima: unknown[][] = readData.valueRanges?.[0]?.values || [];
    const existingDetail: unknown[][] = readData.valueRanges?.[1]?.values || [];
    const existingKuota: unknown[][] = readData.valueRanges?.[2]?.values || [];
    const existingTms: unknown[][] = readData.valueRanges?.[3]?.values || [];
    // Kalau pembacaan sheet gagal total, jangan menulis/membersihkan tab TMS (tidak bisa tahu ada sisa atau tidak).
    const bacaTmsOk = resGet.ok;

    // 7. Lakukan Smart Non-Destructive Merge (Tanpa Tertimpa)
    const mergedPenerima = smartMergePenerima(existingPenerima, freshPenerimaRows, HEADER_PENERIMA_41_KOLOM);
    // Pengaman: hasil kosong dari database (galat/kueri gagal) TIDAK boleh mengosongkan tab Data Detail.
    const detailDitulis = freshDetailRows.length > 0;
    const mergedDetail = detailDitulis
      ? cerminDetail(freshDetailRows, HEADER_DATA_DETAIL)
      : { values: existingDetail.length ? existingDetail : [HEADER_DATA_DETAIL], stats: { updated: 0, appended: 0, preserved: 0 } };
    const mergedKuota = smartMergeKuota(existingKuota, freshKuotaRows, HEADER_KUOTA);
    const mergedTms = { values: [HEADER_PENERIMA_41_KOLOM, ...freshTmsRows] };

    // 8. Tulis kembali ke Google Sheets menggunakan 1x batchUpdate tunggal
    const batchPayload = {
      valueInputOption: "USER_ENTERED",
      data: [
        {
          range: `${sheetPenerima}!A1:AO${mergedPenerima.values.length}`,
          values: mergedPenerima.values,
        },
        {
          range: `${sheetDataDetail}!A1:U${mergedDetail.values.length}`,
          values: mergedDetail.values,
        },
        {
          range: `${sheetKuota}!A1:C${mergedKuota.values.length}`,
          values: mergedKuota.values,
        },
        {
          range: `${sheetTms}!A1:AO${mergedTms.values.length}`,
          values: mergedTms.values,
        },
      ],
    };

    const resBatch = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(batchPayload),
      },
    );

    if (!resBatch.ok) {
      const errText = await resBatch.text();
      throw new Error(`Google Sheets API Error (${resBatch.status}): ${errText}`);
    }

    // Baris sisa di bawah cermin Data Detail (mis. data yang sudah dihapus/berubah status) dibersihkan setelah penulisan sukses.
    // Gagal membersihkan tidak menggagalkan backup; akan dicoba lagi pada backup berikutnya.
    let detailDibersihkan = 0;
    if (detailDitulis && existingDetail.length > mergedDetail.values.length) {
      const resBersih = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
        {
          method: "POST",
          headers: { "Authorization": `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ranges: [`${sheetDataDetail}!A${mergedDetail.values.length + 1}:U`] }),
        },
      ).catch((e) => { console.error("backup-spreadsheet: gagal membersihkan sisa Data Detail:", e); return null; });
      if (resBersih && resBersih.ok) detailDibersihkan = existingDetail.length - mergedDetail.values.length;
      else console.error("backup-spreadsheet: pembersihan sisa Data Detail gagal:", resBersih ? await resBersih.text() : "tanpa respons");
    }

    // Sama untuk tab Tidak Memenuhi Syarat: baris sisa (penerima yang statusnya sudah berubah) dibersihkan.
    let tmsDibersihkan = 0;
    if (bacaTmsOk && existingTms.length > mergedTms.values.length) {
      const resBersihTms = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
        {
          method: "POST",
          headers: { "Authorization": `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ranges: [`${sheetTms}!A${mergedTms.values.length + 1}:AO`] }),
        },
      ).catch((e) => { console.error("backup-spreadsheet: gagal membersihkan sisa tab TMS:", e); return null; });
      if (resBersihTms && resBersihTms.ok) tmsDibersihkan = existingTms.length - mergedTms.values.length;
      else console.error("backup-spreadsheet: pembersihan sisa tab TMS gagal:", resBersihTms ? await resBersihTms.text() : "tanpa respons");
    }

    const durasiMs = Date.now() - mulai;
    const waktuWIB = formatTanggalWaktuWIB(new Date().toISOString());

    const keteranganLog = `Smart Backup: ${mergedPenerima.stats.updated} diperbarui, ${mergedPenerima.stats.appended} baru, ${mergedPenerima.stats.preserved} lama dipertahankan. Total: ${mergedPenerima.values.length - 1} data. ` +
      `Data Memenuhi Syarat: ${detailDitulis ? mergedDetail.values.length - 1 : "dilewati (kosong)"} baris Memenuhi Syarat, ${detailDibersihkan} baris sisa dibersihkan. ` +
      `Tidak Memenuhi Syarat: ${mergedTms.values.length - 1} baris, ${tmsDibersihkan} baris sisa dibersihkan.`;

    const logRow = [
      waktuWIB,
      mergedPenerima.values.length - 1,
      durasiMs,
      "SUKSES",
      keteranganLog,
    ];

    // 9. Append log ke tab Log_Backup
    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${sheetLog}!A:E:append?valueInputOption=USER_ENTERED`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values: [logRow] }),
      },
    ).catch((e) => {
      // Non-blocking: gagal nulis log tidak boleh gagalkan backup yg sudah sukses -- tapi tetap
      // di-log supaya tidak sepenuhnya tak berjejak (lihat catatan T9 di plan review).
      console.error("backup-spreadsheet: gagal append Log_Backup:", e);
    });

    // 10. Catat log ke tabel log_backup_sistem di PostgreSQL
    await sql`
      insert into log_backup_sistem (waktu, status, jumlah_baris, durasi_ms, mode, pesan_error)
      values (now(), 'SUKSES', ${mergedPenerima.values.length - 1}, ${durasiMs}, ${mode}, ${keteranganLog})
    `.catch((e) => {
      console.error("backup-spreadsheet: gagal insert log_backup_sistem (SUKSES):", e);
    });

    return new Response(
      JSON.stringify({
        sukses: true,
        pesan: "Smart Backup Non-Destructive ke Google Spreadsheet berhasil.",
        statistikPenerima: mergedPenerima.stats,
        totalBarisPenerima: mergedPenerima.values.length - 1,
        durasiMs,
        waktuWIB,
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    const pesan = error instanceof Error ? error.message : String(error);
    const durasiMs = Date.now() - mulai;
    // Backup GAGAL -- ini yang paling penting utk kelihatan. Log dulu ke console (Supabase
    // Function Logs) SEBELUM coba tulis ke DB, supaya kalau tulis log kegagalan ini SENDIRI ikut
    // gagal (mis. DB down), kegagalan backup-nya tetap tercatat di suatu tempat.
    console.error(`backup-spreadsheet: BACKUP GAGAL (mode=${mode}, durasi=${durasiMs}ms):`, pesan);

    await sql`
      insert into log_backup_sistem (waktu, status, jumlah_baris, durasi_ms, mode, pesan_error)
      values (now(), 'GAGAL', 0, ${durasiMs}, ${mode}, ${pesan})
    `.catch((e) => {
      console.error("backup-spreadsheet: gagal insert log_backup_sistem (GAGAL) -- lihat baris di atas utk pesan error asli:", e);
    });

    return new Response(
      JSON.stringify({
        sukses: false,
        error: pesan,
        durasiMs,
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
});

