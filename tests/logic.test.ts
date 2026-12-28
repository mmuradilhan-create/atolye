// Ekranlardan bağımsız kurallar. Çalıştırma: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { duePresets, remaining, when } from '../src/lib/dates.ts';
import { photoSize } from '../src/lib/photo-size.ts';
import { planItems, toTakeItem, type DraftItem } from '../src/lib/plan.ts';
import { countCategories, groupTypes, matchType, searchTypes, typeKey } from '../src/lib/tools.ts';
import type { ToolStatus, ToolUnit } from '../src/lib/types.ts';

let n = 0;
const unit = (typeId: string, status: ToolStatus, holderId: string | null = null): ToolUnit => ({
  toolId: `t${++n}`, typeId, name: typeId, size: null, category: 'Anahtar', unitNo: n, status,
  photoPath: null, loanId: holderId && `l${n}`, holderId, holderName: holderId,
  takenAt: holderId ? new Date() : null, dueAt: holderId ? new Date() : null,
});
const item = (typeId: string | null, change: Partial<DraftItem> = {}): DraftItem => ({
  key: `k${++n}`, name: typeId ?? 'Yeni', size: null, category: 'Anahtar', typeId, sure: true,
  cropUri: null, choice: null, ...change,
});
const plan = (items: DraftItem[], units: ToolUnit[]) => planItems(items, groupTypes(units), 'ben');

test('ad eşleştirme büyük harf, boşluk ve Türkçe karaktere takılmaz ama ölçüye bakar', () => {
  assert.equal(typeKey('Avuç Taşlama', '115 mm'), typeKey(' avuc TASLAMA', '115MM'));
  assert.equal(typeKey('Tornavida', null), typeKey('TORNAVIDA', ''));
  assert.equal(typeKey('Tornavida', null), typeKey('TORNAVİDA', ''));
  assert.equal(typeKey('Matkap 18V', null), typeKey('Matkap', '18 V'));
  assert.notEqual(typeKey('Anahtar', '13 mm'), typeKey('Anahtar', '14 mm'));
  assert.notEqual(typeKey('Lokma', '1/2'), typeKey('Lokma', '12'));
  const types = groupTypes([{ ...unit('a', 'available'), name: 'Kombine anahtar', size: '13 mm' }]);
  assert.equal(matchType('kombine ANAHTAR', '13mm', types)?.typeId, 'a');
  assert.equal(matchType('kombine anahtar', null, types), undefined);
  assert.equal(searchTypes('anahtar 13', types).length, 1);
  assert.equal(searchTypes('anahtar 14', types).length, 0);
});

test('kategori düğmeleri: çok aleti olan önce, Diğer hep sonda', () => {
  const of = (typeId: string, category: string) => ({ ...unit(typeId, 'available'), category });
  const types = groupTypes([
    of('a', 'Diğer'), of('b', 'Diğer'), of('c', 'Diğer'), of('d', 'Ölçüm'),
    of('e', 'Tornavida'), of('f', 'Tornavida'), of('f', 'Tornavida'),
  ]);
  assert.deepEqual(countCategories(types), [
    { name: 'Tornavida', count: 3 }, { name: 'Ölçüm', count: 1 }, { name: 'Diğer', count: 3 },
  ]);
});

test('atölyede olan alet kendiliğinden seçilir, fazlası sorulur', () => {
  const units = [unit('pense', 'available'), unit('pense', 'out', 'ahmet')];
  const [a, b] = plan([item('pense'), item('pense')], units);
  assert.deepEqual(a.selected, { kind: 'existing' });
  assert.equal(b.selected, null);
  assert.deepEqual(b.options.map((o) => o.choice.kind), ['transfer', 'new_unit']);
});

test('aynı alet iki satırda birden devralınamaz', () => {
  const units = [unit('pense', 'out', 'ahmet')];
  const choice = { kind: 'transfer', toolId: units[0].toolId } as const;
  const [a, b] = plan([item('pense', { choice }), item('pense', { choice })], units);
  assert.deepEqual(a.selected, choice);
  // İkincisine kalan tek seçenek yeni kayıt; aynı alet ona da verilmez.
  assert.deepEqual(b.options.map((o) => o.choice.kind), ['new_unit']);
  assert.notDeepEqual(b.selected, choice);
});

test('zaten kullanıcıda olan alet için sessizce ikinci kayıt açılmaz', () => {
  const [p] = plan([item('pense')], [unit('pense', 'out', 'ben')]);
  assert.equal(p.selected, null);
  assert.deepEqual(p.options.map((o) => o.choice.kind), ['new_unit']);
});

test('listede olmayan alet yeni tür olur; adı boşsa devam edilemez', () => {
  const [ok, empty] = plan([item(null, { size: ' ' }), item(null, { name: ' ' })], []);
  assert.deepEqual(toTakeItem(ok, 'x.jpg'), {
    kind: 'new_type', name: 'Yeni', size: null, category: 'Anahtar', photoPath: 'x.jpg',
  });
  assert.equal(empty.selected, null);
  assert.throws(() => toTakeItem(empty, null));
});

test('geçersiz kalan seçim unutulur', () => {
  const [p] = plan([item('pense', { choice: { kind: 'transfer', toolId: 'yok' } })],
    [unit('pense', 'available')]);
  assert.deepEqual(p.selected, { kind: 'existing' });
});

test('tarih yazıları', () => {
  const now = new Date(2026, 11, 30, 16, 0);
  assert.equal(when(new Date(2026, 11, 30, 18, 5), now), 'bugün 18:05');
  assert.equal(when(new Date(2026, 11, 31, 9, 0), now), 'yarın 09:00');
  assert.equal(when(new Date(2027, 0, 1, 9, 0), now), 'Cuma 09:00');
  assert.equal(when(new Date(2027, 0, 12, 9, 0), now), '12 Oca 2027 09:00');
  assert.deepEqual(remaining(new Date(2026, 11, 30, 16, 30), now), { text: '30 dk kaldı', urgency: 'soon' });
  assert.deepEqual(remaining(new Date(2026, 11, 28, 15, 0), now), { text: '2 gün gecikti', urgency: 'late' });
});

test('hazır süreler hep ileride; akşam "bugün" seçeneği kaybolur', () => {
  for (const hour of [8, 17, 18, 23]) {
    const now = new Date(2026, 11, 30, hour, 45);
    const presets = duePresets(now);
    assert.ok(presets.every((p) => p.date > now));
    assert.equal(presets.some((p) => p.label.startsWith('Bugün')), hour < 17);
  }
});

test('fotoğraf ücret sınırına kadar küçülür, oranı bozulmaz', () => {
  assert.deepEqual(photoSize({ width: 1200, height: 900 }), { width: 1200, height: 900 });
  assert.deepEqual(photoSize({ width: 3000, height: 4000 }), { width: 952, height: 1269 });
  for (const [width, height] of [[3000, 4000], [4000, 3000], [2252, 4000], [4000, 4000], [9000, 700]]) {
    const s = photoSize({ width, height });
    assert.ok(Math.max(s.width, s.height) <= 1568);
    const tiles = Math.ceil(s.width / 28) * Math.ceil(s.height / 28);
    assert.ok(tiles <= 1568 && (tiles > 1450 || Math.max(s.width, s.height) === 1568));
    assert.ok(Math.abs(s.width / s.height / (width / height) - 1) < 0.005);
  }
});
