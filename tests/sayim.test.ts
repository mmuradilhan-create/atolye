// Sayım kuralları: ne "görüldü", ne "görülmedi", ne "emin olunamadı" sayılır.
// Çalıştırma: node --test tests/sayim.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  countPhotoSize, countResult, newPlaceName, nextCount, toUnseen, unitToReport, type CountItem, type OpenCount,
} from '../src/lib/count.ts';
import { groupTypes } from '../src/lib/tools.ts';
import type { ToolStatus, ToolUnit } from '../src/lib/types.ts';

const START = new Date(2026, 0, 5, 9);
const at = (hour: number) => new Date(2026, 0, 5, hour);

/** "Pense" gibi ad hem tür hem kimliktir; "Anahtar 13" adı Anahtar, ölçüsü 13 olur. */
function unit(type: string, no = 1, status: ToolStatus = 'available', extra: Partial<ToolUnit> = {}): ToolUnit {
  const [name, size = null] = type.split(' ');
  const out = status === 'out';
  return {
    toolId: `${type}#${no}`, typeId: type, name, size, category: 'Diğer', unitNo: no, status, photoPath: null,
    loanId: out ? `${type}#${no}` : null, holderId: out ? 'ali' : null, holderName: out ? 'Ali' : null,
    takenAt: out ? at(8) : null, dueAt: out ? at(18) : null, unseen: null, ...extra,
  };
}
const box = { x: 0, y: 0, width: 1, height: 1 };
const sure = (typeId: string): CountItem =>
  ({ name: typeId, size: null, options: [typeId], typeId, open: false, box });
const doubt = (...options: string[]): CountItem =>
  ({ name: options[0], size: null, options, typeId: null, open: true, box });
const other = (name: string): CountItem => ({ name, size: null, options: [], typeId: null, open: false, box });

const count = (items: CountItem[], extra: Partial<OpenCount> = {}): OpenCount => ({
  countId: 'c', startedAt: START, startedBy: 'Ayşe', byHand: {}, moved: [],
  photos: [{ placeId: 'p', photoPath: 'f', width: 3, height: 4, items, at: at(10) }], ...extra,
});
const names = (lines: { type: { typeId: string }; missing: number }[]) =>
  lines.map((l) => `${l.type.typeId}:${l.missing}`);

test('aynı aletten üç tane: iki tanesi görüldüyse hangisi olduğu değil sayısı söylenir', () => {
  const units = [unit('Pense', 1), unit('Pense', 2), unit('Pense', 3), unit('Çekiç')];
  const r = countResult(units, count([sure('Pense'), sure('Pense')]));
  assert.deepEqual([r.expected, r.seen], [4, 2]);
  assert.deepEqual(names(r.unseen), ['Çekiç:1', 'Pense:1']);
  assert.deepEqual(toUnseen(r)[1], { typeId: 'Pense', units: 1, unsure: false });
});

test('dışarıdaki, kayıp ve bozuk alet aranmaz', () => {
  const r = countResult(
    [unit('Pense', 1, 'out'), unit('Çekiç', 1, 'lost'), unit('Testere', 1, 'broken')], count([]));
  assert.deepEqual([r.expected, r.seen, r.out, r.unseen], [0, 0, 1, []]);
});

test('fotoğraftan sonra alınan alet, eksik olan eşinin yerine sayılmaz', () => {
  // 10:00 fotoğrafındaki pense 11:00 de alındı; atölyede kalması gereken öteki hiç görülmedi.
  const later = [unit('Pense', 1, 'out', { takenAt: at(11) }), unit('Pense', 2)];
  assert.deepEqual(names(countResult(later, count([sure('Pense')])).unseen), ['Pense:1']);
  // Fotoğraftan önce alınmış olsaydı görülen ötekidir.
  const earlier = [unit('Pense', 1, 'out', { takenAt: at(8) }), unit('Pense', 2)];
  assert.deepEqual(countResult(earlier, count([sure('Pense')])).unseen, []);
});

test('sayım sürerken geri gelen alet görülmüş sayılır ama eşini örtmez', () => {
  const moved = ['Pense#1'];
  assert.deepEqual(countResult([unit('Pense')], count([], { moved })).unseen, []);
  // Geri gelen, fotoğraftaki pense olabilir; ikincisi kesin görülmüş değildir.
  assert.deepEqual(
    names(countResult([unit('Pense', 1), unit('Pense', 2)], count([sure('Pense')], { moved })).unseen),
    ['Pense:1']);
});

test('elle "yerinde" denenler eklenir, sayı kayıttakini aşmaz', () => {
  const units = [unit('Pense', 1), unit('Pense', 2)];
  assert.equal(countResult(units, count([sure('Pense')], { byHand: { Pense: 1 } })).seen, 2);
  assert.equal(countResult(units, count([sure('Pense')], { byHand: { Pense: 5 } })).seen, 2);
});

test('ölçüsü okunmayan anahtarlar: sayı tutuyorsa emin olunamadı, tutmuyorsa kaçı eksik söylenir', () => {
  const sizes = ['Anahtar 10', 'Anahtar 12', 'Anahtar 13', 'Anahtar 14'];
  const units = [...sizes.map((s) => unit(s)), unit('Çekiç')];
  const all = countResult(units, count(sizes.map(() => doubt(...sizes))));
  assert.deepEqual(names(all.unseen), ['Çekiç:1']);
  assert.equal(all.seen, 0, 'emin olunamayan görüldü sayılmaz');
  assert.deepEqual([all.groups.length, all.groups[0].doubts, all.groups[0].missing], [1, 4, 4]);
  assert.deepEqual(toUnseen(all).map((u) => u.unsure), [false, true, true, true, true]);

  // Biri kişiye soruldu ve 13 çıktı; kalan iki belirsiz alet üç anahtardan ikisidir.
  const some = countResult(units, count([sure('Anahtar 13'), doubt(...sizes), doubt(...sizes)]));
  assert.deepEqual(names(some.groups[0].lines), ['Anahtar 10:1', 'Anahtar 12:1', 'Anahtar 14:1']);
  assert.deepEqual([some.groups[0].doubts, some.groups[0].missing], [2, 3]);
});

test('ölçüsü okunmayan dört anahtar elle bulununca beşincisi kesin görülmemiştir', () => {
  const sizes = ['Anahtar 10', 'Anahtar 12', 'Anahtar 13', 'Anahtar 14', 'Anahtar 17'];
  const four = sizes.slice(1).map(() => doubt(...sizes));
  const after = (byHand: Record<string, number>) => countResult(sizes.map((s) => unit(s)), count(four, { byHand }));
  assert.deepEqual([after({}).groups[0].doubts, after({}).groups[0].missing], [4, 5]);
  const one = after({ 'Anahtar 10': 1 });
  assert.deepEqual([one.groups[0].doubts, one.groups[0].missing], [3, 4]);
  const all = after({ 'Anahtar 10': 1, 'Anahtar 12': 1, 'Anahtar 13': 1, 'Anahtar 14': 1 });
  assert.deepEqual([all.groups, names(all.unseen)], [[], ['Anahtar 17:1']]);
});

test('ayrı belirsizlikler karışmaz, zinciri olanlar birleşir, cevabı önemsiz olan sorulmaz', () => {
  const units = ['A', 'B', 'C', 'D', 'E'].map((t) => unit(t));
  const r = countResult(units, count([doubt('A', 'B'), doubt('D', 'E'), doubt('B', 'C')]));
  assert.deepEqual(r.groups.map((g) => [names(g.lines).join(' '), g.doubts]),
    [['D:1 E:1', 1], ['A:1 B:1 C:1', 2]]);
  const seen = countResult([unit('A'), unit('B')], count([sure('A'), sure('B'), doubt('A', 'B')]));
  assert.deepEqual([seen.groups, seen.unseen], [[], []]);
});

test('kaydı yanlış olabilecekler: kayıp veya birinde görünen alet fotoğrafta', () => {
  const units = [unit('Pense', 1, 'lost'), unit('Çekiç', 1, 'out'), unit('Testere', 1, 'broken'), unit('Metre')];
  const r = countResult(units,
    count([sure('Pense'), sure('Çekiç'), sure('Testere'), sure('Metre'), sure('Metre'), other('Gönye')]));
  // Metre iki fotoğrafta birden çıkmış olabilir, bozuk testere zaten atölyede durur: söylenmez.
  assert.deepEqual(r.extras.map((e) => [e.type.typeId, !!e.lost, e.out?.holderName ?? null]),
    [['Çekiç', false, 'Ali'], ['Pense', true, null]]);
  assert.deepEqual(r.unlisted, ['Gönye']);
});

test('"hiçbiri" denen alet listede olmayan diye yazılmaz, görüldü de sayılmaz', () => {
  const r = countResult([unit('Pense')], count([{ ...sure('Pense'), typeId: null }]));
  assert.deepEqual([r.seen, r.unlisted, names(r.unseen)], [0, [], ['Pense:1']]);
});

test('malzeme, görülmeyenlerin sonunda durur', () => {
  const units = [unit('Bant', 1, 'available', { category: 'Sarf malzeme' }), unit('Çekiç')];
  assert.deepEqual(names(countResult(units, count([])).unseen), ['Çekiç:1', 'Bant:1']);
});

test('kayıp bildirilecek kayıt: önce daha önce de görülmeyen, sayımda elden geçen hiç', () => {
  const unseen = { note: 'Fotoğrafta yok', by: 'Ali', at: at(7) };
  const type = (units: ToolUnit[]) => groupTypes(units)[0];
  assert.equal(unitToReport(type([unit('P', 1, 'available', { unseen }), unit('P', 2)]), [])?.unitNo, 1);
  assert.equal(unitToReport(type([unit('P', 1), unit('P', 2)]), [])?.unitNo, 2);
  assert.equal(unitToReport(type([unit('P', 1), unit('P', 2)]), ['P#2'])?.unitNo, 1);
  assert.equal(unitToReport(type([unit('P', 1, 'out')]), []), undefined);
});

test('yer adı eldivenle yazılmaz, sıradaki numarayı alır', () => {
  const place = (name: string) => ({ placeId: name, name, photoPath: null });
  assert.equal(newPlaceName('Çekmece', []), 'Çekmece 1');
  assert.equal(newPlaceName('Çekmece', [place('çekmece 1'), place('Çekmece 3'), place('Pano 2')]), 'Çekmece 2');
});

test('sıradaki sayım ayla hesaplanır', () => {
  assert.deepEqual(nextCount(new Date(2026, 10, 20, 15), 3), new Date(2027, 1, 20));
  assert.deepEqual(nextCount(new Date(2026, 10, 20, 15), 12), new Date(2027, 10, 20));
});

test('sayım fotoğrafı modelin okuduğu en büyük boyda gider, büyütülmez', () => {
  for (const [width, height] of [[3000, 4000], [4000, 3000], [2250, 4000], [4000, 4000]]) {
    const s = countPhotoSize({ width, height });
    const tiles = Math.ceil(s.width / 28) * Math.ceil(s.height / 28);
    assert.ok(Math.max(s.width, s.height) <= 2576 && tiles <= 4784 && tiles > 4600, `${width}x${height}`);
    assert.ok(Math.abs(s.width / s.height - width / height) < 0.01);
  }
  assert.deepEqual(countPhotoSize({ width: 900, height: 1200 }), { width: 900, height: 1200 });
});
