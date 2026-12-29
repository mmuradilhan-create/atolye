// Alet listesinde arama, sıralama ve durum süzgeci. Çalıştırma: node --test tests/liste.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  countFilters, fullName, groupTypes, inFilter, searchTypes, withoutSize,
} from '../src/lib/tools.ts';
import type { ToolStatus, ToolUnit } from '../src/lib/types.ts';

const HOUR = 3_600_000;
let n = 0;
const unit = (
  name: string, size: string | null, category: string, holder: string | null = null, hours = 1,
  status: ToolStatus = holder ? 'out' : 'available',
): ToolUnit => ({
  toolId: `t${++n}`, typeId: `${name}|${size}`, name, size, category, unitNo: n, status, photoPath: null,
  loanId: holder && `l${n}`, holderId: holder, holderName: holder,
  takenAt: holder ? new Date() : null, dueAt: holder ? new Date(Date.now() + hours * HOUR) : null,
});

const types = groupTypes([
  unit('Kombine anahtar', '13 mm', 'Anahtar', 'Şükrü Işık'), unit('Kombine anahtar', '14 mm', 'Anahtar'),
  unit('Kombine anahtar', '30 mm', 'Anahtar'), unit('Kombine anahtar', '3 mm', 'Anahtar'),
  unit('Yıldız anahtar', '12-13 mm', 'Anahtar'), unit('Lokma', '13 mm', 'Anahtar'),
  unit('Lokma', '1/2', 'Anahtar'), unit('Matkap ucu', '13 mm', 'Uç ve aksesuar'),
  unit('Matkap ucu', '2,5 mm', 'Uç ve aksesuar'), unit('Matkap ucu', '5 mm', 'Uç ve aksesuar'),
  unit('Torx tornavida', 'T10', 'Tornavida'), unit('Torx tornavida', 'T15', 'Tornavida'),
  unit('Pense', null, 'Pense'), unit('Ayarlı pense', '250 mm', 'Pense', 'Zeynep Kaya', -2),
  unit('Karga burun', null, 'Pense'), unit('Kumpas', '150 mm', 'Ölçüm', null, 0, 'lost'),
  unit('Gönye', null, 'Ölçüm', null, 0, 'broken'),
]);
const names = (query: string, holders = true) => searchTypes(query, types, holders).map(fullName);

test('13 anahtar nasıl yazılırsa yazılsın bulunur, tam ölçü önce gelir', () => {
  const expected = ['Kombine anahtar 13 mm', 'Yıldız anahtar 12-13 mm', 'Lokma 13 mm'];
  for (const query of [
    '13 anahtar', 'anahtar 13', 'anahtar 13mm', '13 mm anahtar', 'ANAHTAR 13 MM', "13'lük anahtar",
    '13 lük anahtar', '13 numara anahtar', 'anahtar13', '13anahtar', ' anahtar  13, ', 'anahatr 13',
  ]) assert.deepEqual(names(query), expected, query);
});

test('ölçü rakamı başka sayının içinde aranmaz', () => {
  assert.deepEqual(names('anahtar 3'), ['Kombine anahtar 3 mm', 'Kombine anahtar 30 mm']);
  assert.deepEqual(names('matkap ucu 5'), ['Matkap ucu 5 mm']);
  assert.deepEqual(names('matkap ucu 2.5'), ['Matkap ucu 2,5 mm']);
  assert.deepEqual(names('lokma 1/2'), ['Lokma 1/2']);
  assert.deepEqual(names('anahtar 15'), []);
});

test('aletin kendisi, adında o kelime geçen parçadan önce gelir', () => {
  const list = groupTypes([
    unit('Matkap ucu', '8 mm', 'Uç ve aksesuar'), unit('Akülü matkap', '18 V', 'Elektrikli alet'),
    unit('Matkap', null, 'Elektrikli alet'), unit('Darbeli matkap', '750 W', 'Elektrikli alet'),
  ]);
  const found = (query: string) => searchTypes(query, list).map(fullName);
  assert.deepEqual(found('matkap'), ['Matkap', 'Akülü matkap 18 V', 'Darbeli matkap 750 W', 'Matkap ucu 8 mm']);
  assert.deepEqual(found('matkap ucu'), ['Matkap ucu 8 mm']);
});

test('harf eksiği, Türkçe karakter, tek harf hatası ve ek', () => {
  assert.deepEqual(names('torx t10'), ['Torx tornavida T10']);
  assert.deepEqual(names('pens'), ['Pense', 'Ayarlı pense 250 mm', 'Karga burun']);
  assert.deepEqual(names('gonye'), ['Gönye']);
  for (const query of ['kompas', 'kumaps', 'kumps', 'kumppas', 'lumpas', 'kumpaslar']) {
    assert.deepEqual(names(query), ['Kumpas 150 mm'], query);
  }
  assert.deepEqual(names('kargaburn'), ['Karga burun']);
  assert.deepEqual(names('kaynak'), []);
  assert.deepEqual(names('ucx'), []);
});

test('alan kişinin adıyla bulunur, ama yalnızca istenince', () => {
  assert.deepEqual(names('sukru'), ['Kombine anahtar 13 mm']);
  assert.deepEqual(names("Zeynep'te"), ['Ayarlı pense 250 mm']);
  assert.deepEqual(names('zeynep', false), []);
});

test('kayıtta ölçü yoksa ölçüsüz aranacak söz', () => {
  assert.equal(withoutSize('13 mm pense'), 'pense');
  assert.equal(withoutSize('pense'), '');
  assert.equal(withoutSize('13'), '');
});

test('boş arama hepsini verir; ölçüler sayı sırasındadır', () => {
  assert.equal(searchTypes('  ', types), types);
  assert.deepEqual(types.map(fullName).filter((x) => /^(Kombine|Matkap)/.test(x)), [
    'Kombine anahtar 3 mm', 'Kombine anahtar 13 mm', 'Kombine anahtar 14 mm', 'Kombine anahtar 30 mm',
    'Matkap ucu 2,5 mm', 'Matkap ucu 5 mm', 'Matkap ucu 13 mm',
  ]);
});

test('durum süzgeci: geciken dışarıdadır, sıfır olan düğme çıkmaz', () => {
  assert.deepEqual(countFilters(types), [
    { filter: 'available', count: 13 }, { filter: 'out', count: 2 }, { filter: 'late', count: 1 },
    { filter: 'lost', count: 1 }, { filter: 'broken', count: 1 },
  ]);
  assert.deepEqual(countFilters(types.filter((t) => t.name === 'Lokma')), [{ filter: 'available', count: 2 }]);
  assert.equal(inFilter(unit('a', null, 'b', 'Ali', 1), 'late'), false);
});
