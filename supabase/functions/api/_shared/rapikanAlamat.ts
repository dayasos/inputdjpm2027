// Penyeragaman penulisan alamat (keputusan user 2026-12-14): JL. / GG. / NO. / LINGK. + angka Romawi / MUSHOLLA / TG.
// Dipakai saat MENYIMPAN alamat rumah, alamat tugas, dan alamat rumah ibadah, serta saat mencocokkan alamat tugas
// dengan daftar rumah ibadah. Tidak ada pemeriksa manusia di sini, jadi yang meragukan DIBIARKAN apa adanya
// (mis. "LK 1V", "LINGK 15/16", "LK PASAR I"). Ejaan nama jalan tidak diubah. Hasilnya tetap bila dijalankan ulang.

import { mengandungTautan } from "./alamatTugas.ts";

const ROMAWI = /^(XL|X{0,3})(IX|IV|V?I{0,3})$/;

function keRomawi(n: number): string {
  let s = "";
  const nilai: [number, string][] = [[40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  for (const [v, r] of nilai) {
    while (n >= v) { s += r; n -= v; }
  }
  return s;
}

export function rapikanAlamat(masukan: unknown): string {
  // Diulang sampai tidak berubah lagi, supaya hasil yang sudah tersimpan tidak bergeser saat dikirim ulang.
  let hasil = sekali(masukan);
  for (let i = 0; i < 4; i++) {
    const berikut = sekali(hasil);
    if (berikut === hasil) break;
    hasil = berikut;
  }
  return hasil;
}

function sekali(masukan: unknown): string {
  const asal = (masukan == null ? "" : String(masukan)).trim().toUpperCase().replace(/\s+/g, " ");
  if (!asal || mengandungTautan(asal)) return asal; // tautan disimpan apa adanya (aturan sama dengan penolakan tautan)

  let s = asal.replace(/[`´]/g, "");

  // "LK IIINO. 70" -> "LK III NO. 70"; "4NO 82" -> "4 NO 82"
  s = s.replace(/\b(LK|LINGK|LINGKUNGAN)([ .]*[IVX]+)NO(?=[ .:]*\d)/g, "$1$2 NO");
  s = s.replace(/(\d)NO(?=[ .:]*\d)/g, "$1 NO");
  s = s.replace(/\b(II|III|IV|VII|VIII|IX|XI|XII)NO(?=[ .:]*\d)/g, "$1 NO"); // "IINO. 64" (VI sengaja tidak: "VINO")

  // Singkatan jalan/gang hanya diubah bila diikuti sesuatu (kata "JALAN" di akhir kalimat dibiarkan).
  // Koma sesudah kata utuh "JALAN" dipertahankan ("UJUNG JALAN, KEL X"); sesudah singkatan "JL," itu salah ketik.
  s = s.replace(/\b(JALAN|JLN)(?![A-Z])[ .]*(?=[^ .,:;])/g, "JL. ");
  s = s.replace(/\bJL(?![A-Z])[ .,:;]*(?=[^ .,:;])/g, "JL. ");
  s = s.replace(/(?<!\bBLOK )\b(GANG|GG)(?![A-Z])[ .,:;]*(?=[^ .,:;])/g, "GG. ");

  // "NO" kosong di akhir dibuang; selain itu selalu bertitik.
  s = s.replace(/[ ,]*\b(NOMOR|NO)\b[ .:-]*$/g, "");
  s = s.replace(/\b(NOMOR|NO)(?![A-Z])[ .,:-]*(?=(?!(?:GG|LK|JL)\b)[A-Z0-9])/g, "NO. ");

  // Lingkungan: hanya bila nomornya jelas.
  s = s.replace(
    /\b(LINGKUNGAN|LINGK|LING|LK)(?![A-Z])[ .,:-]*(\d+[A-Z0-9]*|[IVXL]+(?![A-Z0-9]))/g,
    (cocok: string, _kata: string, nomor: string, posisi: number, teks: string) => {
      const sisa = teks.slice(posisi + cocok.length);
      if (/^\s*[/&-]\s*\d/.test(sisa)) return cocok; // lebih dari satu nomor
      if (/^\d+$/.test(nomor)) {
        const n = Number(nomor);
        if (n < 1 || n > 45 || /^0\d\d/.test(nomor)) return cocok;
        return "LINGK. " + keRomawi(n);
      }
      if (!ROMAWI.test(nomor)) return cocok;
      return "LINGK. " + nomor;
    },
  );

  s = s.replace(/\bMU[SZ]H?[OA]LL?AH?\b/g, "MUSHOLLA");
  s = s.replace(/\bTG\b(?!\.) ?(?=[A-Z])/g, "TG. ");
  s = s.replace(/\bJ\.? GINTING\b/g, "JAMIN GINTING");

  return s.replace(/ {2,}/g, " ").trim() || asal; // jangan pernah mengosongkan isian
}

/**
 * Untuk EDIT: bila kiriman sama dengan alamat tersimpan (setelah keduanya diseragamkan), kembalikan yang tersimpan apa
 * adanya, supaya mengirim ulang alamat lama tidak dianggap perubahan (kunci Alamat Tugas, riwayat edit).
 */
export function alamatEdit(kirim: unknown, tersimpan: unknown): string {
  const baru = rapikanAlamat(kirim);
  return baru === rapikanAlamat(tersimpan) ? (tersimpan == null ? "" : String(tersimpan)).trim().toUpperCase() : baru;
}
