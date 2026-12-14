// Aturan penyeragaman alamat (supabase/functions/api/_shared/rapikanAlamat.ts) dan pemakaiannya di jalur simpan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alamatEdit, rapikanAlamat } from '../../supabase/functions/api/_shared/rapikanAlamat.ts';

const contoh = [
  ['JL.PIMPINAN', 'JL. PIMPINAN'],
  ['jalan pimpinan gang agama no 11', 'JL. PIMPINAN GG. AGAMA NO. 11'],
  ['JALAN PERKUTUT LK IIINO. 70 A', 'JL. PERKUTUT LINGK. III NO. 70 A'],
  ['JL SEMPURNA NO M-3', 'JL. SEMPURNA NO. M-3'],
  ['JL DANAU POSO NO-20 A', 'JL. DANAU POSO NO. 20 A'],
  ['JL. PALUH NIBUNG LK 01', 'JL. PALUH NIBUNG LINGK. I'],
  ['LINGKUNGAN 11', 'LINGK. XI'],
  ['JL. BAHAGIA LK. VI NO.', 'JL. BAHAGIA LINGK. VI'],
  ['JL. A SANI GG MUSOLA', 'JL. A SANI GG. MUSHOLLA'],
  ['JL TG DAMAI NO.5', 'JL. TG. DAMAI NO. 5'],
  ['KOMP STELLA BLOK GG NO. 3', 'KOMP STELLA BLOK GG NO. 3'],
];
test('contoh dari keputusan user', () => {
  for (const [a, b] of contoh) assert.equal(rapikanAlamat(a), b, a);
});

test('yang meragukan dan tautan dibiarkan', () => {
  for (const a of ['LK PRIA LAUT I', 'JL. X LK. 1V', 'LINGK. 34 / 22', 'JL. MARELAN LINGKUNGAN 8/10', 'LINGKUNGAN 058',
    'JL. PASAR III LK IIII', 'PINGGIR JALAN', 'DI LINGKUNGAN MASJID', 'JL. VINO']) {
    assert.equal(rapikanAlamat(a), a, a);
  }
  assert.equal(rapikanAlamat('https://maps.app.goo.gl/abc'), 'HTTPS://MAPS.APP.GOO.GL/ABC');
  assert.equal(rapikanAlamat(null), '');
});

test('dijalankan ulang hasilnya tetap', () => {
  for (const [, b] of contoh) assert.equal(rapikanAlamat(b), b);
});

test('dipakai di semua jalur simpan dan pencocokan rumah ibadah', () => {
  const baca = (f) => readFileSync(new URL('../../supabase/functions/api/' + f, import.meta.url), 'utf8');
  for (const f of ['domains/penerima.ts', 'domains/kelolaData.ts', 'domains/master.ts', 'domains/validasi.ts', '_shared/wilayahTugas.ts']) {
    assert.match(baca(f), /(rapikanAlamat|alamatEdit)\(/, f);
  }
});

test('edit: alamat lama yang dikirim ulang tidak dianggap berubah', () => {
  assert.equal(alamatEdit('JL. X NO. 5', 'JL X NO 5'), 'JL X NO 5');
  assert.equal(alamatEdit('jl x no 5', 'JL X NO 5'), 'JL X NO 5');
  assert.equal(alamatEdit('jl x no 6', 'JL X NO 5'), 'JL. X NO. 6');
});

test('koma sesudah kata JALAN dipertahankan, isian tidak pernah dikosongkan', () => {
  assert.equal(rapikanAlamat('UJUNG JALAN, KEL X'), 'UJUNG JALAN, KEL X');
  assert.equal(rapikanAlamat('JL, BARU NO, 5'), 'JL. BARU NO. 5');
  assert.equal(rapikanAlamat('NO'), 'NO');
  assert.equal(rapikanAlamat('www.contoh.com'), 'WWW.CONTOH.COM');
});

test('acak: hasil tetap bila dijalankan ulang dan tidak pernah kosong', () => {
  const kata = ['JL', 'JL.', 'JALAN', 'JLN', 'GG', 'GANG', 'NO', 'NOMOR', 'NO.', 'LK', 'LINGK', 'LINGKUNGAN', 'BLOK', 'TG', 'J.', 'GINTING', 'MUSOLA', 'PL',
    'IIINO', '4NO', 'II', 'IV', 'XL', '1', '06', '12', '45', '99', '1V', 'A', 'B-2', 'MAWAR', 'UJUNG', 'PINGGIR', '.', ',', ':', '-', '/', '&', '', ''];
  let benih = 7;
  const acak = (n) => (benih = (benih * 48271) % 2147483647) % n;
  for (let i = 0; i < 100000; i++) {
    let s = '';
    for (let j = 1 + acak(7); j > 0; j--) s += kata[acak(kata.length)] + [' ', ' ', '', '.', ', '][acak(5)];
    const satu = rapikanAlamat(s);
    assert.equal(rapikanAlamat(satu), satu, JSON.stringify(s) + ' -> ' + JSON.stringify(satu));
    assert.ok(satu.length > 0 || s.trim() === '', JSON.stringify(s));
  }
});
