import { hitungRetur, rapikanLayanan } from "./realisasiCocok.ts";

// ---------------------------------------------------------------------------
// Rekap Pembayaran (tab Rekap, khusus Admin Utama). Rencana: plans/plan-rekap-pembayaran.md bagian 11.
// Modul MURNI (tanpa database): domains/rekapPembayaran.ts mengambil agregat SQL, fungsi di sini menyusunnya menjadi rekap bulanan + peringatan.
// Tidak ada data pribadi (NIK, nama, rekening) di masukan maupun keluaran: hanya hitungan orang dan rupiah per bulan/layanan.
// ---------------------------------------------------------------------------

export const BULAN_REKAP = [
  "JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI",
  "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER",
] as const;

export type StatusBulan = "BELUM" | "MENUNGGU_BANK" | "SEBAGIAN" | "LENGKAP";

export interface MasukanRekap {
  /** Daftar Pembayaran DJPM (usulan) per bulan & layanan. */
  usulan: { bulan: string; layanan: string; orang: number; rupiah: number }[];
  /** Waktu daftar Pembayaran DJPM terakhir diperbarui, per bulan (bulan tanpa daftar = tidak ada di sini). */
  daftar: { bulan: string; diperbaruiAt: string | null }[];
  /** Satu berkas bank (Realisasi DJPM) = satu layanan satu bulan. totalBerkas null bila tidak tercantum di berkas. */
  berkas: { bulan: string; layanan: string; totalBerkas: number | null; totalTerbaca: number; dibuatAt: string | null }[];
  /** Hasil pencocokan per (bulan, layanan berkas, hasil): orang = NIK berbeda, rupiah = jumlah uang, n = jumlah baris. */
  hasil: { bulan: string; layanan: string; hasil: string; orang: number; rupiah: number; n: number }[];
  /** Jumlah per baris RETUR ke kas Dinsos (untuk dibagi nominal layanan). */
  returBaris: { bulan: string; layanan: string; jumlah: number[] }[];
  /** Retur yang sudah dibayar ulang (laporan SUDAH DIBAYARKAN), dikelompokkan menurut bulan pembayaran asal. */
  dibayarUlang: { bulan: string; layanan: string; orang: number; rupiah: number }[];
  /** Jumlah baris Data Retur (berkas retur bank) per bulan. */
  dataRetur: { bulan: string; n: number; dibuatAt?: string | null }[];
  /** Orang yang tersalur di berkas bank DAN dibayar ulang pada bulan yang sama (bayar dua kali). */
  bayarGanda: { bulan: string; n: number }[];
  /** Usulan BPJS TK (potongan) per bulan. */
  bpjsUsulan: { bulan: string; orang: number; rupiah: number }[];
  /** Tagihan/pembayaran BPJS TK dari berkas Realisasi BPJS. */
  bpjsRealisasi: { bulan: string; totalIuran: number; totalDibayar: number; dibuatAt: string | null }[];
  /** Apakah Rekening Kas Dinsos sudah diisi, dan kapan terakhir diubah (untuk petunjuk peringatan "tidak dikenal"). */
  kasTerisi: boolean;
  kasAt: string | null;
}

export interface UangOrang { orang: number; rupiah: number }
export interface Perhatian { kode: string; bulan: string; tingkat: "TINGGI" | "SEDANG"; pesan: string }

const nol = (): UangOrang => ({ orang: 0, rupiah: 0 });
const tambah = (a: UangOrang, b: UangOrang): UangOrang => ({ orang: a.orang + b.orang, rupiah: a.rupiah + b.rupiah });
const angka = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
/** Rupiah untuk teks peringatan, sama dengan penulisan di layar: "Rp 1.200.000", negatif "-Rp 300.000". */
const rupiahId = (n: number): string => (n < 0 ? "-" : "") + "Rp " + Math.abs(Math.round(n)).toLocaleString("id-ID");

/** Persen DIPOTONG (bukan dibulatkan) dua desimal: 99,999% tidak boleh tampil 100%. null bila pembagi 0. */
export function persenPotong(bagian: number, dasar: number): number | null {
  if (!(dasar > 0)) return null;
  return Math.floor((Math.max(0, bagian) * 10000) / dasar) / 100;
}

export function susunRekap(m: MasukanRekap, bulanRinci = "") {
  const peta = <T,>(daftar: T[], ambil: (x: T) => string) => {
    const hasil = new Map<string, T[]>();
    for (const x of daftar) {
      const k = ambil(x);
      hasil.set(k, [...(hasil.get(k) || []), x]);
    }
    return hasil;
  };
  const usulanPerBulan = peta(m.usulan, (x) => x.bulan);
  const berkasPerBulan = peta(m.berkas, (x) => x.bulan);
  const hasilPerBulan = peta(m.hasil, (x) => x.bulan);
  const returPerBulan = peta(m.returBaris, (x) => x.bulan);
  const ulangPerBulan = peta(m.dibayarUlang, (x) => x.bulan);
  const daftarPerBulan = new Map(m.daftar.map((d) => [d.bulan, d]));
  const dataReturPerBulan = new Map(m.dataRetur.map((d) => [d.bulan, angka(d.n)]));
  const dataReturWaktu = new Map(m.dataRetur.map((d) => [d.bulan, d.dibuatAt ?? null]));
  const gandaPerBulan = new Map(m.bayarGanda.map((d) => [d.bulan, angka(d.n)]));
  const bpjsUsulanPerBulan = new Map(m.bpjsUsulan.map((d) => [d.bulan, d]));
  const bpjsRealPerBulan = new Map(m.bpjsRealisasi.map((d) => [d.bulan, d]));

  const perhatian: Perhatian[] = [];
  const catat = (kode: string, bulan: string, tingkat: "TINGGI" | "SEDANG", pesan: string) => perhatian.push({ kode, bulan, tingkat, pesan });

  const bulan = BULAN_REKAP.map((nama) => {
    const adaDaftar = daftarPerBulan.has(nama) || (usulanPerBulan.get(nama) || []).length > 0;
    const berkasBulan = berkasPerBulan.get(nama) || [];
    const layananBerkas = new Set(berkasBulan.map((b) => rapikanLayanan(b.layanan)));
    const usulanLayanan = new Map<string, UangOrang>();
    for (const u of usulanPerBulan.get(nama) || []) {
      const l = rapikanLayanan(u.layanan);
      usulanLayanan.set(l, tambah(usulanLayanan.get(l) || nol(), { orang: angka(u.orang), rupiah: angka(u.rupiah) }));
    }
    const layananDaftar = [...usulanLayanan.keys()];
    const layananTanpaBerkas = layananDaftar.filter((l) => !layananBerkas.has(l));

    let status: StatusBulan;
    if (!adaDaftar && berkasBulan.length === 0) status = "BELUM";
    else if (berkasBulan.length === 0) status = "MENUNGGU_BANK";
    else if (adaDaftar && layananTanpaBerkas.length === 0) status = "LENGKAP";
    else status = "SEBAGIAN";

    // Hasil berkas per layanan (hanya layanan yang berkasnya diimpor ikut hitungan hasil).
    const tersalur = new Map<string, UangOrang>();
    const tidakDikenal = new Map<string, UangOrang>();
    for (const h of hasilPerBulan.get(nama) || []) {
      const l = rapikanLayanan(h.layanan);
      const v = { orang: angka(h.orang), rupiah: angka(h.rupiah) };
      if (h.hasil === "COCOK" || h.hasil === "LAYANAN BERBEDA") tersalur.set(l, tambah(tersalur.get(l) || nol(), v));
      else if (h.hasil === "TIDAK DITEMUKAN") tidakDikenal.set(l, tambah(tidakDikenal.get(l) || nol(), v));
    }
    const returLayanan = new Map<string, ReturnType<typeof hitungRetur>>();
    for (const r of returPerBulan.get(nama) || []) {
      const l = rapikanLayanan(r.layanan);
      const lama = returLayanan.get(l);
      const baru = hitungRetur(l, r.jumlah.map(angka));
      returLayanan.set(l, lama ? { baris: lama.baris + baru.baris, orang: lama.orang + baru.orang, rupiah: lama.rupiah + baru.rupiah, bulat: lama.bulat && baru.bulat } : baru);
    }
    const ulangLayanan = new Map<string, UangOrang>();
    for (const u of ulangPerBulan.get(nama) || []) {
      const l = rapikanLayanan(u.layanan);
      ulangLayanan.set(l, tambah(ulangLayanan.get(l) || nol(), { orang: angka(u.orang), rupiah: angka(u.rupiah) }));
    }

    const semuaLayanan = [...new Set([...usulanLayanan.keys(), ...layananBerkas])].sort();
    const rincian = semuaLayanan.map((l) => {
      const sudahImpor = layananBerkas.has(l);
      const us = usulanLayanan.get(l) || nol();
      const ts = sudahImpor ? tersalur.get(l) || nol() : nol();
      const rt = sudahImpor ? returLayanan.get(l) || { baris: 0, orang: 0, rupiah: 0, bulat: true } : { baris: 0, orang: 0, rupiah: 0, bulat: true };
      const ul = ulangLayanan.get(l) || nol();
      const td = sudahImpor ? tidakDikenal.get(l) || nol() : nol();
      const jt = sudahImpor ? tambah(ts, ul) : nol();
      return {
        layanan: l,
        sudahImpor,
        usulan: us,
        tersalurBank: ts,
        retur: { orang: rt.orang, rupiah: rt.rupiah, bulat: rt.bulat },
        returDibayarUlang: ul,
        jumlahTersalur: jt,
        silpa: sudahImpor ? { orang: rt.orang - ul.orang, rupiah: rt.rupiah - ul.rupiah } : nol(),
        tidakDikenal: td,
        persen: sudahImpor ? persenPotong(jt.rupiah, us.rupiah) : null,
      };
    });

    // Angka hasil hanya dari layanan yang berkas banknya sudah diimpor ("basis"); retur dibayar ulang layanan lain hanya tampil di rincian.
    const basis = rincian.filter((r) => r.sudahImpor);
    const jumlahBasis = (ambil: (r: (typeof rincian)[number]) => UangOrang) => basis.reduce((a, r) => tambah(a, ambil(r)), nol());
    const usulanBasis = jumlahBasis((r) => r.usulan);
    const tersalurBank = jumlahBasis((r) => r.tersalurBank);
    const retur = jumlahBasis((r) => ({ orang: r.retur.orang, rupiah: r.retur.rupiah }));
    const returDibayarUlang = jumlahBasis((r) => r.returDibayarUlang);
    const jumlahTersalur = jumlahBasis((r) => r.jumlahTersalur);
    const silpa = { orang: retur.orang - returDibayarUlang.orang, rupiah: retur.rupiah - returDibayarUlang.rupiah };
    const tdkDikenal = jumlahBasis((r) => r.tidakDikenal);
    const usulanSemua = rincian.reduce((a, r) => tambah(a, r.usulan), nol());
    const persen = persenPotong(jumlahTersalur.rupiah, usulanBasis.rupiah);
    const dataRetur = dataReturPerBulan.get(nama) ?? 0;
    const waktuBerkas = berkasBulan.map((b) => b.dibuatAt).filter(Boolean).sort().pop() ?? null;

    // BPJS TK (tabel B): usulan = potongan peserta, tagihan/dibayar dari berkas bank BPJS.
    const bu = bpjsUsulanPerBulan.get(nama);
    const br = bpjsRealPerBulan.get(nama);
    const bpjs = bu || br
      ? {
        potongan: { orang: angka(bu?.orang), rupiah: angka(bu?.rupiah) },
        tagihan: br ? angka(br.totalIuran) : null,
        dibayar: br ? angka(br.totalDibayar) : null,
        tidakDibayarkan: br ? angka(br.totalIuran) - angka(br.totalDibayar) : null,
        selisih: br && bu ? angka(br.totalDibayar) - angka(bu.rupiah) : null,
        sudahImpor: !!br,
        dibuatAt: br?.dibuatAt ?? null,
      }
      : null;

    // ---- Peringatan A1-A9 (plan 11.x) ----
    if (berkasBulan.length > 0 && !adaDaftar) {
      catat("A9", nama, "TINGGI", `Berkas bank ${nama} sudah diimpor, tetapi daftar Pembayaran DJPM bulan ini belum ada, sehingga tidak ada usulan sebagai pembanding.`);
    }
    if (basis.length > 0) {
      const totalBerkas = berkasBulan.reduce((a, b) => a + (b.totalBerkas ?? b.totalTerbaca), 0);
      // Tanpa daftar Pembayaran usulan belum diketahui: cukup A9, bukan A1 "usulan Rp 0 tidak sama" yang menyesatkan.
      if (adaDaftar && usulanBasis.rupiah !== totalBerkas) {
        catat("A1", nama, "TINGGI", `Usulan ${rupiahId(usulanBasis.rupiah)} tidak sama dengan total berkas bank ${rupiahId(totalBerkas)} (berkas ${totalBerkas > usulanBasis.rupiah ? "lebih" : "kurang"} ${rupiahId(Math.abs(totalBerkas - usulanBasis.rupiah))}).`);
      }
      if (tdkDikenal.orang > 0) {
        const kasBaru = !!(m.kasAt && waktuBerkas && m.kasAt > waktuBerkas);
        const petunjuk = !m.kasTerisi ? " Rekening Kas Dinsos belum diisi; bila ada baris retur, isi dulu lalu simpan ulang berkasnya."
          : kasBaru ? " Rekening Kas Dinsos diisi/diubah sesudah berkas disimpan; simpan ulang berkasnya agar baris retur terbaca." : "";
        catat("A2", nama, "SEDANG", `${tdkDikenal.orang} rekening di berkas bank tidak dikenal (${rupiahId(tdkDikenal.rupiah)}).${petunjuk}`);
      }
      if (status === "LENGKAP" && dataRetur !== retur.orang) {
        catat("A3", nama, "SEDANG", `Retur dari berkas bank ${retur.orang} orang, sedangkan Data Retur mencatat ${dataRetur} baris. Periksa salah satunya.`);
      }
      if (basis.some((r) => !r.retur.bulat)) {
        catat("A4", nama, "SEDANG", "Jumlah retur ke kas Dinsos bukan kelipatan nominal layanan; jumlah orang retur hanya perkiraan.");
      }
      if (silpa.rupiah < 0) {
        catat("A5", nama, "TINGGI", `Retur dibayar ulang ${rupiahId(returDibayarUlang.rupiah)} melebihi retur dari bank ${rupiahId(retur.rupiah)}.`);
      }
    }
    if (status === "SEBAGIAN" && layananTanpaBerkas.length > 0) {
      catat("A6", nama, "SEDANG", `Berkas bank belum ada untuk: ${layananTanpaBerkas.sort().join(", ")}. Angka bulan ini baru sebagian.`);
    }
    if (bpjs && bpjs.selisih !== null && bpjs.selisih !== 0) {
      catat("A7", nama, "SEDANG", `BPJS TK dibayar ${rupiahId(bpjs.dibayar ?? 0)}, berbeda ${rupiahId(Math.abs(bpjs.selisih))} dari potongan peserta ${rupiahId(bpjs.potongan.rupiah)}.`);
    }
    const ganda = gandaPerBulan.get(nama) ?? 0;
    if (ganda > 0) {
      catat("A8", nama, "TINGGI", `${ganda} orang tercatat tersalur di berkas bank dan juga dibayar ulang pada bulan yang sama (kemungkinan dibayar dua kali).`);
    }

    return {
      bulan: nama,
      status,
      usulan: usulanSemua,
      usulanBasis,
      tersalurBank,
      retur,
      returDibayarUlang,
      jumlahTersalur,
      silpa,
      persen,
      tidakDikenal: tdkDikenal,
      dataRetur,
      bpjs,
      waktu: { daftar: daftarPerBulan.get(nama)?.diperbaruiAt ?? null, berkas: waktuBerkas, dataRetur: dataReturWaktu.get(nama) ?? null },
      jumlahBerkas: berkasBulan.length,
      layananTanpaBerkas: layananTanpaBerkas.sort(),
      // bulanRinci "SEMUA" = rincian per layanan untuk 12 bulan (dipakai Excel); satu nama bulan = hanya bulan itu (dipakai layar).
      ...(nama === bulanRinci || bulanRinci === "SEMUA" ? { rincian } : {}),
    };
  });

  const gabung = (ambil: (b: (typeof bulan)[number]) => UangOrang) => bulan.reduce((a, b) => tambah(a, ambil(b)), nol());
  const jumlah = {
    usulan: gabung((b) => b.usulan),
    usulanBasis: gabung((b) => b.usulanBasis),
    tersalurBank: gabung((b) => b.tersalurBank),
    retur: gabung((b) => b.retur),
    returDibayarUlang: gabung((b) => b.returDibayarUlang),
    jumlahTersalur: gabung((b) => b.jumlahTersalur),
    silpa: gabung((b) => b.silpa),
    tidakDikenal: gabung((b) => b.tidakDikenal),
    persen: null as number | null,
    bpjs: {
      potongan: bulan.reduce((a, b) => a + (b.bpjs?.potongan.rupiah ?? 0), 0),
      tagihan: bulan.reduce((a, b) => a + (b.bpjs?.tagihan ?? 0), 0),
      dibayar: bulan.reduce((a, b) => a + (b.bpjs?.dibayar ?? 0), 0),
      tidakDibayarkan: bulan.reduce((a, b) => a + (b.bpjs?.tidakDibayarkan ?? 0), 0),
    },
  };
  jumlah.persen = persenPotong(jumlah.jumlahTersalur.rupiah, jumlah.usulanBasis.rupiah);
  const urutan = { TINGGI: 0, SEDANG: 1 };
  perhatian.sort((a, b) => urutan[a.tingkat] - urutan[b.tingkat] || BULAN_REKAP.indexOf(a.bulan as never) - BULAN_REKAP.indexOf(b.bulan as never) || a.kode.localeCompare(b.kode));

  return {
    bulan,
    jumlah,
    bulanBerdata: bulan.filter((b) => b.status !== "BELUM").length,
    perhatian,
    posisiData: { kasTerisi: m.kasTerisi, kasAt: m.kasAt },
  };
}
