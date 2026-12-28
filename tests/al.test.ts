// Alırken adı yazılan aletin listedeki karşılığını bulma. Çalıştırma: node --test tests/al.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findType, splitSize } from '../src/lib/plan.ts';
import type { ToolType } from '../src/lib/types.ts';

const type = (name: string, size: string | null): ToolType =>
  ({ typeId: `${name}/${size}`, name, size, category: 'Anahtar', photoPath: null, units: [] });

test('adın sonuna yazılan ölçü ayrılır', () => {
  const cases: [string, string, string][] = [
    ['Düz tornavida 0.8x4', 'Düz tornavida', '0.8x4'],
    ['Düz tornavida 0,8 x 4 mm ', 'Düz tornavida', '0,8 x 4 mm'],
    ['Kombine anahtar 13 mm', 'Kombine anahtar', '13 mm'],
    ['Açık ağız anahtar 10-12', 'Açık ağız anahtar', '10-12'],
    ['Lokma 1/2 inç', 'Lokma', '1/2 inç'],
    ['Boru anahtarı 1 1/2', 'Boru anahtarı', '1 1/2'],
    ['Yıldız tornavida PH2', 'Yıldız tornavida', 'PH2'],
    ['Akülü matkap 18V', 'Akülü matkap', '18V'],
    ['Şerit metre 5 m', 'Şerit metre', '5 m'],
  ];
  for (const [typed, name, size] of cases) assert.deepEqual(splitSize(typed, null), { name, size });
});

test('ürün adındaki sayı ölçü sanılmaz, yazılmış ölçü ezilmez', () => {
  for (const name of ['Loctite 243', 'WD-40', 'Kargaburun', '13 mm', 'Kombine anahtar 13']) {
    assert.deepEqual(splitSize(name, null), { name, size: null });
  }
  assert.deepEqual(splitSize('Matkap ucu 8 mm', '100 mm'), { name: 'Matkap ucu 8 mm', size: '100 mm' });
  assert.deepEqual(splitSize('Matkap ucu 8 mm', '8mm'), { name: 'Matkap ucu', size: '8mm' });
});

test('ölçü hangi kutuya yazılırsa yazılsın kayıtlı alet bulunur', () => {
  const types = [
    type('Kombine anahtar', '13 mm'), type('Kombine anahtar', '17 mm'),
    type('Düz tornavida 0.8x4', null), type('Lokma', '1/2'), type('Şerit metre', '5 m'),
  ];
  const found = (name: string, size: string | null = null) => findType(name, size, types)?.typeId;
  assert.equal(found('kombine anahtar 13 mm'), 'Kombine anahtar/13 mm');
  assert.equal(found('Kombine anahtar 13'), 'Kombine anahtar/13 mm');
  assert.equal(found('Kombine anahtar', '17'), 'Kombine anahtar/17 mm');
  // Eskiden ölçüsü adına yazılarak kaydedilmiş alet için ikinci bir tür açılmaz.
  assert.equal(found('Düz tornavida', '0,8 × 4'), 'Düz tornavida 0.8x4/null');
  assert.equal(found('Kombine anahtar'), undefined);
  assert.equal(found('Kombine anahtar', '14 mm'), undefined);
  assert.equal(found('Lokma', '12'), undefined);
  assert.equal(found('Şerit metre', '5 cm'), undefined);
});

test('iki yazılış da listedeyse birebir olan seçilir', () => {
  const types = [type('Kombine anahtar', '13 mm'), type('Kombine anahtar', '13')];
  assert.equal(findType('kombine anahtar 13mm', null, types)?.size, '13 mm');
  assert.equal(findType('kombine anahtar 13', null, types)?.size, '13');
});
