// Ekranlardan bağımsız kurallar. Çalıştırma: npm test
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { duePresets, remaining, when } from '../src/lib/dates.ts';
import { photoSize } from '../src/lib/photo-size.ts';
import { lastSeen } from '../src/lib/history.ts';
import { codeLink, readCode, spaced } from '../src/lib/invite.ts';
import {
  guesses, guessLabels, planItems, sizeMissing, toTakeItem, type DraftItem,
} from '../src/lib/plan.ts';
import { countCategories, groupTypes, matchType, searchTypes, typeKey } from '../src/lib/tools.ts';
import type { EventKind, LoanedUnit, ToolEvent, ToolStatus, ToolUnit } from '../src/lib/types.ts';

// Hatırlatma ve yenileme kuralları telefon paketlerini ister. Onların yerine aşağıdaki sahte telefon geçer.
const phone = {
  granted: true, canAskAgain: true, exact: true, asked: 0, answer: (_granted: boolean) => {},
  scheduled: new Map<string, { title: string; body: string; date: Date }>(),
  presented: new Set<string>(), log: [] as string[],
};
const later = () => new Promise((r) => setImmediate(r));
const notifications = {
  AndroidImportance: { HIGH: 6 }, SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler() {}, async setNotificationChannelAsync() {},
  addNotificationResponseReceivedListener: () => ({ remove() {} }),
  getPermissionsAsync: async () => ({ granted: phone.granted, canAskAgain: phone.canAskAgain }),
  getExactAlarmPermissionsAsync: async () => ({ granted: phone.exact }),
  requestExactAlarmPermissionsAsync: async () => { phone.exact = true; },
  requestPermissionsAsync: () => new Promise<void>((resolve) => {
    phone.asked++;
    phone.answer = (granted) => { phone.granted = granted; resolve(); };
  }),
  async getAllScheduledNotificationsAsync() {
    await later();
    return [...phone.scheduled.keys()].map((identifier) => ({ identifier }));
  },
  async getPresentedNotificationsAsync() {
    return [...phone.presented].map((identifier) => ({ request: { identifier } }));
  },
  async scheduleNotificationAsync({ identifier = `rastgele${++n}`, content, trigger }: any) {
    await later();
    phone.log.push(identifier);
    assert.equal(trigger.delivery, 'alarmClock');
    phone.scheduled.set(identifier, { title: content.title, body: content.body, date: trigger.date });
  },
  async cancelScheduledNotificationAsync(id: string) { await later(); phone.scheduled.delete(id); },
  async cancelAllScheduledNotificationsAsync() { await later(); phone.scheduled.clear(); },
  async dismissNotificationAsync(id: string) { phone.presented.delete(id); },
  async dismissAllNotificationsAsync() { phone.presented.clear(); },
};
/** Tam boy fotoğraf sırası: diskte duranlar, yüklenenler ve depodan dönecek hata. */
const full = { disk: null as string | null, sent: [] as string[], error: null as string | null };
const storage = {
  getItem: async () => full.disk, setItem: async (_: string, value: string) => { full.disk = value; },
};
const uploadFull = async (path: string) => {
  if (full.error) throw new Error(full.error);
  full.sent.push(path);
};
Object.assign(globalThis, { notifications, storage, uploadFull });
const FAKES: Record<string, string> = {
  'expo-notifications': Object.keys(notifications)
    .map((name) => `export const ${name} = notifications.${name};`).join(''),
  'react-native': 'export const Platform = { OS: "android" }; export const AppState = {};',
  'expo-router': 'export const router = {}; export const usePathname = () => "/";',
  '@/lib/backend': 'export const backend = {};',
  './backend': 'export const backend = { uploadFull };',
  './photo': 'export const fullPhoto = async (raw) => raw;',
  '@react-native-async-storage/async-storage': 'export default storage;',
  './session': 'export const useMe = () => ({}), useSession = () => ({});',
  'expo-crypto': 'export const randomUUID = () => crypto.randomUUID();',
  '@/lib/photo': 'export const normalizePhoto = async (p) => p, cropPhotos = async () => [];',
};
registerHooks({
  resolve(name, context, next) {
    if (Object.hasOwn(FAKES, name)) return { url: `sahte:${name}`, shortCircuit: true };
    const local = name.startsWith('@/') ? new URL(`../src/${name.slice(2)}`, import.meta.url).href : name;
    const full = /^(file:|\.)/.test(local) && !/\.\w+$/.test(local) ? new URL(`${local}.ts`, context.parentURL) : null;
    return next(!full ? local : existsSync(full) ? full.href : `${full.href}x`, context);
  },
  load(url, context, next) {
    const source = url.startsWith('sahte:') ? FAKES[url.slice(6)]
      : url.includes('/src/') ? ts.transpile(readFileSync(fileURLToPath(url), 'utf8'), {
        jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext,
      }) : null;
    return source === null ? next(url, context) : { format: 'module', source, shortCircuit: true };
  },
});
const { allowExactReminders, clearReminders, syncReminders } = await import('../src/lib/reminders.ts');
const { refresher } = await import('../src/state/tools.tsx');
const { saveOnce } = await import('../src/state/draft.tsx');
const { dueError } = await import('../src/lib/due-error.ts');
const { keepFull, sendFullPhotos } = await import('../src/lib/full-photos.ts');

let n = 0;
const unit = (typeId: string, status: ToolStatus, holderId: string | null = null): ToolUnit => ({
  toolId: `t${++n}`, typeId, name: typeId, size: null, category: 'Anahtar', unitNo: n, status,
  photoPath: null, loanId: holderId && `l${n}`, holderId, holderName: holderId,
  takenAt: holderId ? new Date() : null, dueAt: holderId ? new Date() : null,
});
const item = (typeId: string | null, change: Partial<DraftItem> = {}): DraftItem => ({
  key: `k${++n}`, name: typeId ?? 'Yeni', size: null, category: 'Anahtar', typeId, sure: true,
  cropUri: null, box: null, choice: null, ...change,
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

test('emin olunmayan alet cevaplanmadan kaydedilmez, ölçüler tek dokunuşla seçilir', () => {
  const of = (name: string, size: string | null) => ({ ...unit(`${name}${size}`, 'available'), name, size });
  const units = [of('Torx tornavida', 'T10'), of('Torx tornavida', 'T9'), of('Pense', null)];
  const types = groupTypes(units);
  const unread = item(null, { name: 'torx tornavida', sure: false });
  assert.equal(sizeMissing(unread, types), true);
  assert.equal(sizeMissing(item(null, { name: 'Pense' }), types), false);
  assert.equal(plan([unread], units)[0].selected, null);
  assert.deepEqual(guessLabels(guesses(unread, types)), ['T9', 'T10']);
  // Fotoğrafta T25 okunmuş ama listeden T9 seçilmişti: okunan önce gelir.
  assert.deepEqual(guessLabels(guesses({ ...unread, size: 'T25' }, types)), ['T25', 'T9', 'T10']);
  const known = item('Torx tornavidaT10', { name: 'Torx tornavida', size: 'T10', sure: false });
  assert.deepEqual(guessLabels(guesses(known, types)), ['T10', 'T9']);
  assert.equal(plan([known], units)[0].selected, null);
  assert.deepEqual(plan([{ ...known, sure: true }], units)[0].selected, { kind: 'existing' });
  assert.deepEqual(guessLabels(guesses(item(null, { name: 'Keser', sure: false }), types)), ['Keser']);
  // Emin olunmayan alet, sıradaki emin olunanın yerini tutmaz.
  assert.deepEqual(plan([known, { ...known, key: 'b', sure: true }], units)[1].selected, { kind: 'existing' });
});

test('kod: karekoddan, mesajın tamamından ve elle yazılandan okunur', () => {
  const install = 'https://x.co/functions/v1/install';
  assert.equal(readCode(codeLink(install, 'K7MPQ2RS')), 'K7MPQ2RS');
  assert.equal(readCode(codeLink(null, 'K7MPQ2RS')), 'K7MPQ2RS');
  const store = `${install}?magaza=1`;
  assert.equal(codeLink(store, 'K7MPQ2RS'), `${store}&kod=K7MPQ2RS`);
  assert.equal(readCode(codeLink(store, 'K7MPQ2RS')), 'K7MPQ2RS');
  for (const kind of ['Davet', 'Giriş']) {
    const lines = ['Demir Atölyesi seni Atölye uygulamasına ekledi.', '', `1. Android telefona indir: ${install}`,
      '2. Uygulamayı aç, "Kodla giriş yap" seçeneğine bas.', '', `${kind} kodu: K7MPQ2RS`, 'Son kullanma: 12 Oca 14:00'];
    // Tek satırlık kutu satır sonunu boşluğa çevirir ya da siler.
    for (const gap of ['\n', ' ', '']) assert.equal(readCode(lines.join(gap)), 'K7MPQ2RS');
  }
  // 12. sürümün gönderdiği davetler de geçer.
  assert.equal(readCode('E-posta: ali.can@example.com\nDavet kodu: K7MPQ2RS\nUygulamayı açınca'), 'K7MPQ2RS');
  assert.equal(spaced('K7MPQ2RS'), 'K7MP Q2RS');
  for (const typed of ['k7mpq2rs', ' K7MP Q2RS ', 'K7MP-Q2RS', 'Davet kodu: k7mp q2rs']) {
    assert.equal(readCode(typed), 'K7MPQ2RS');
  }
  for (const other of ['', 'K7M', 'K7MPQ2RS9', 'https://example.com', 'merhaba nasılsın']) {
    assert.equal(readCode(other), null);
  }
});

test('kayıp aletin en son görüldüğü an: görünmeden bırakılan sayılmaz', () => {
  const event = (kind: EventKind, note: string | null = null, photoPath: string | null = 'foto'): ToolEvent =>
    ({ id: ++n, kind, actorName: 'Ali', dueAt: null, note, photoPath, createdAt: new Date() });
  const lost = event('lost', 'Yerinde yok', null);
  const [taken, clean, unseen] = [event('taken'), event('returned'), event('returned', 'Fotoğrafta yok')];
  assert.equal(lastSeen([clean, taken]), null);
  assert.deepEqual(lastSeen([lost, clean, taken]), { lost, seen: clean, between: [] });
  const extended = event('extended', null, null);
  assert.deepEqual(lastSeen([lost, unseen, extended, taken, clean]), { lost, seen: taken, between: [unseen] });
  assert.equal(lastSeen([lost, event('returned', 'Takımda eksik: uç')])!.seen!.note, 'Takımda eksik: uç');
  assert.deepEqual(lastSeen([lost, event('added')]), { lost, seen: null, between: [] });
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

test('liste geç gelirse kayıtlı alet yeni sanılmaz', () => {
  // Tanıma bittiğinde liste boştu; alet ancak sonradan gelen listede var.
  const units = [{ ...unit('a', 'available'), name: 'Çekiç' }];
  const late = item(null, { name: 'ÇEKİÇ' });
  assert.deepEqual(plan([late], [])[0].selected, { kind: 'new_type' });
  const [p] = plan([late], units);
  assert.deepEqual(toTakeItem(p, null), { kind: 'existing', typeId: 'a', photoPath: null });
  // Hepsi başkasındaysa sessizce ikincisi açılmaz, sorulur.
  assert.equal(plan([late], [{ ...units[0], status: 'out', holderId: 'ali' }])[0].selected, null);
});

test('cevabı gelmeyen kayıt yeniden denenince soru sormadan aynısı gider', () => {
  // Kayıt sunucuya ulaşmış, cevabı gelmemiş: yenilenen listede alet artık onda.
  const pense = unit('pense', 'available');
  const [first] = plan([item('pense')], [pense]);
  const sent = { ...first.item, sent: first.selected };
  const taken = [{ ...pense, status: 'out' as const, holderId: 'ben' }];
  const [again] = plan([sent], taken);
  assert.deepEqual(toTakeItem(again, 'x.jpg'), toTakeItem(first, 'x.jpg'));
  const [fresh] = plan([item(null, { name: 'Gönye' })], []);
  const [added] = plan([{ ...fresh.item, sent: fresh.selected }], [{ ...taken[0], name: 'Gönye' }]);
  assert.deepEqual(toTakeItem(added, null), toTakeItem(fresh, null));
  // Değiştirilen alet yeniden planlanır.
  assert.equal(plan([{ ...sent, sent: null }], taken)[0].selected, null);
});

test('kayıt sürerken ikinci basış ikinci kayıt açmaz, değişen liste kaydedilmiş gibi görünmez', async () => {
  const work = { saving: null, asked: '' };
  const answers: ((ok: boolean) => void)[] = [];
  const send = () => new Promise<void>((resolve, reject) =>
    answers.push((ok) => (ok ? resolve() : reject(new Error('koptu')))));
  const code = (e: { code?: string }) => assert.equal(e.code, 'already_saved') ?? true;

  const both = [saveOnce(work, '2 alet', send), saveOnce(work, '2 alet', send)];
  const more = saveOnce(work, '3 alet', send);
  assert.equal(answers.length, 1);
  answers[0](true);
  await Promise.all(both);
  await assert.rejects(more, code);
  assert.equal(answers.length, 1);

  // İlki olmadıysa değişen liste gider.
  const failed = assert.rejects(saveOnce(work, '2 alet', send), /koptu/);
  const next = saveOnce(work, '3 alet', send);
  answers[1](false);
  await failed;
  await later();
  assert.equal(answers.length, 3);
  answers[2](true);
  await next;
});

test('telefonun saati yanlışsa bunu söyler', () => {
  const refused = { message: 'due_invalid' };
  assert.equal(dueError(refused, new Date(Date.now() + HOUR)).code, 'clock_wrong');
  assert.equal(dueError(refused, new Date(Date.now() - HOUR)).code, 'due_invalid'); // Ekran açık beklemiş.
  assert.equal(dueError({ message: 'loan_gone' }, new Date(Date.now() + HOUR)).code, 'loan_gone');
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

test('kalan süre yuvarlanır, bir günden uzunsa takvim günü sayılır', () => {
  const text = (due: Date, now: Date) => remaining(due, now).text;
  const now = new Date(2026, 11, 28, 8, 0); // Pazartesi
  assert.equal(text(new Date(2026, 11, 28, 8, 42), now), '42 dk kaldı');
  assert.equal(text(new Date(2026, 11, 28, 8, 59, 50), now), '1 saat kaldı'); // "60 dk" değil
  assert.equal(text(new Date(2026, 11, 28, 10, 58), now), '3 saat kaldı');
  assert.equal(text(new Date(2026, 11, 30, 7, 0), now), '2 gün kaldı');
  assert.equal(text(new Date(2026, 11, 27, 18, 0), now), '14 saat gecikti');
  assert.equal(text(new Date(2026, 11, 25, 18, 0), now), '3 gün gecikti'); // Cumadan beri
});

test('yaz saati geçişinde gün sayısı ve hazır süreler şaşmaz', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/Berlin';
  try {
    const long = new Date(2026, 9, 25, 0, 0); // 25 saatlik gün
    assert.equal(remaining(new Date(long.getTime() + 24 * 3_600_000), long).text, '1 gün kaldı');
    const eve = new Date(2026, 9, 24, 20, 0);
    assert.equal(when(new Date(2026, 9, 25, 18, 0), eve), 'yarın 18:00');
    assert.ok(duePresets(eve).slice(2).every((p) => p.date.getHours() === 18));
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('hazır sürelerde aynı zaman iki kez çıkmaz, hafta sonu öncesi pazartesi eklenir', () => {
  const labels = (now: Date) => duePresets(now).map((p) => `${p.label}, ${when(p.date, now)}`);
  assert.deepEqual(labels(new Date(2026, 11, 30, 16, 57)), [
    '3 saat sonra, bugün 20:00', 'Bugün mesai bitimi, bugün 18:00', 'Yarın mesai bitimi, yarın 18:00',
    '1 hafta sonra, 6 Oca 2027 18:00',
  ]);
  const monday = 'Pazartesi mesai bitimi, Pazartesi 18:00';
  assert.ok(labels(new Date(2026, 11, 25, 17, 40)).includes(monday));
  assert.ok(labels(new Date(2026, 11, 26, 9, 0)).includes(monday));
  for (const day of [27, 28, 31]) {
    assert.ok(!labels(new Date(2026, 11, day, 9, 0)).some((l) => l.startsWith('Pazartesi')));
  }
  assert.deepEqual(labels(new Date(2026, 11, 30, 23, 45)), [
    '1 saat sonra, yarın 00:45', '3 saat sonra, yarın 02:45', 'Yarın mesai bitimi, yarın 18:00',
    '1 hafta sonra, 6 Oca 2027 18:00',
  ]);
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

const HOUR = 3_600_000;
const lent = (name: string, dueAt: Date) =>
  ({ ...unit(name, 'out', 'ben'), dueAt }) as unknown as LoanedUnit;
const titles = () => [...phone.scheduled.values()].map((r) => r.title);
/** Yarın öğlen: gece kuralı araya girmez, üç hatırlatma da ileridedir. */
const noon = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12); };

test('hatırlatmalar üst üste gelen yenilemelerde bir kez kurulur, aynı anda dolanlar birleşir', async () => {
  const due = noon();
  const list = () => ['Pense', 'Matkap', 'Metre', 'Testere'].map((name) => lent(name, due));
  await Promise.all([syncReminders(list()), syncReminders(list()), syncReminders(list())]);
  await syncReminders(list());
  assert.deepEqual([...phone.scheduled.values()], [
    ['Geri getirme zamanı: 12:00', due.getTime() - HOUR], ['Geri getirme zamanı geldi', due.getTime()],
    ['Aletler 1 gün gecikti', due.getTime() + 24 * HOUR],
  ].map(([title, date]) => ({ title, body: 'Pense, Matkap, Metre ve 1 alet daha', date: new Date(date) })));
  assert.equal(phone.log.length, 3);
});

test('uzatılan ve bırakılan aletin hatırlatması ve ekrandaki bildirimi kalkar', async () => {
  const pense = lent('Pense', noon());
  await syncReminders([pense]);
  const old = [...phone.scheduled.keys()];
  phone.presented.add(old[0]);
  await syncReminders([pense]);
  assert.equal(phone.presented.size, 1); // Alet hâlâ onda, bildirim durur.
  await syncReminders([{ ...pense, dueAt: new Date(pense.dueAt.getTime() + 3 * HOUR) }]);
  assert.equal(phone.scheduled.size, 3);
  assert.ok(old.every((id) => !phone.scheduled.has(id)));
  assert.equal(phone.presented.size, 0);
  await syncReminders([pense]); // Eski zamana dönerse yeniden kurulur.
  assert.deepEqual([...phone.scheduled.keys()], old);
  await syncReminders([]);
  assert.equal(phone.scheduled.size, 0);
});

test('çok alette en yakın 60 hatırlatma kurulur, gecikmişler yer kaplamaz', async () => {
  const late = Array.from({ length: 30 }, (_, i) => lent('Eski', new Date(Date.now() - (48 + i) * HOUR)));
  const next = Array.from({ length: 30 }, (_, i) => lent('Yeni', new Date(noon().getTime() + i * 24 * HOUR)));
  await syncReminders([...late, ...next]);
  assert.equal(phone.scheduled.size, 60);
  assert.ok([...phone.scheduled.values()].every((r) => r.body === 'Yeni' && r.date > new Date()));
  assert.ok([...phone.scheduled.values()].some((r) => +r.date === +noon() - HOUR));
});

test('gecikme hatırlatması ertesi gün gelir ama gece çalmaz', async () => {
  const day = noon();
  const at = (hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour);
  for (const [hour, next, text] of [[23, 20, '21 saat'], [6, 8, '1 gün'], [18, 18, '1 gün']] as const) {
    await syncReminders([lent('Pense', at(hour))]);
    const last = [...phone.scheduled.values()].at(-1)!;
    assert.equal(last.title, `Alet ${text} gecikti`);
    assert.deepEqual(last.date, new Date(at(next).setDate(day.getDate() + 1)));
  }
});

test('çıkış yapınca hatırlatma kalmaz, yolda olan kurulum da geri gelmez', async () => {
  phone.presented.add('eski');
  const pending = syncReminders([lent('Pense', noon())]);
  await later();
  await later(); // Kurulum yarıda.
  await clearReminders();
  await pending;
  assert.equal(phone.scheduled.size + phone.presented.size, 0);
});

test('bildirim izni her yenilemede sorulmaz; sonradan açılırsa hatırlatmalar kurulur', async () => {
  phone.granted = false;
  const list = () => [lent('Pense', noon())];
  assert.equal(await syncReminders([]), 'on');
  assert.equal(phone.asked, 0); // Hatırlatılacak alet yokken sorma.
  await syncReminders(list());
  await syncReminders(list()); // Soru ekrandayken gelen yenileme.
  phone.answer(false);
  await later();
  assert.equal(await syncReminders(list()), 'off');
  assert.equal(phone.asked, 1);
  phone.granted = true; // Telefonun ayarlarından açtı.
  assert.equal(await syncReminders(list()), 'on');
  assert.equal(titles().length, 3);
  await clearReminders();
});

test('kesin saat izni yoksa uyarı çıkar; izin gelince hatırlatmalar yeniden kurulur', async () => {
  phone.exact = false;
  const list = () => [lent('Pense', noon())];
  assert.equal(await syncReminders([]), 'on'); // Hatırlatılacak alet yokken uyarma.
  assert.equal(await syncReminders(list()), 'late');
  assert.equal(titles().length, 3); // Geç de olsa gelsin.
  phone.log.length = 0;
  assert.equal(await syncReminders(list()), 'late');
  assert.equal(phone.log.length, 0);
  await allowExactReminders();
  assert.equal(await syncReminders(list()), 'on');
  assert.equal(phone.log.length, 3);
  await clearReminders();
});

test('liste yenilemede eski cevap yenisinin üstüne yazılmaz, geciken cevap bildirilir', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const answers: { resolve: (s: string) => void; reject: (e: Error) => void }[] = [];
    const seen: string[] = [];
    const refresh = refresher(
      () => new Promise<string>((resolve, reject) => answers.push({ resolve, reject })),
      (list, askedAt) => seen.push(`${list} ${askedAt.getTime()}`),
      (e) => seen.push((e as { code?: string }).code ?? 'hata'));

    const first = refresh();
    mock.timers.tick(1000);
    const second = refresh();
    answers[1].resolve('yeni');
    await second;
    answers[0].resolve('eski');
    await first;
    assert.deepEqual(seen.splice(0), ['yeni 1000']); // Liste, sorulduğu anın halidir.

    const slow = refresh();
    mock.timers.tick(5000);
    await slow; // Bekleyen ekran bırakılır, ama geç gelen cevap yine işe yarar.
    answers[2].resolve('geç');
    await later();
    assert.deepEqual(seen.splice(0), ['offline', 'geç 1000']);

    const dropped = refresh();
    const latest = refresh();
    answers[3].reject(new Error());
    answers[4].resolve('son');
    await Promise.all([dropped, latest]);
    assert.deepEqual(seen, ['son 6000']); // Yenisi yoldayken eskisinin hatası gösterilmez.
  } finally {
    mock.timers.reset();
  }
});

test('tam boy fotoğraf bağlantı kopunca bekler, başka hatada atlanır', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const raw = { uri: 'file:///a.jpg', width: 4000, height: 3000 };
  const part = (path: string) => ({ path, box: null });
  const waiting = () => (JSON.parse(full.disk!) as { path: string }[]).map((j) => j.path);

  full.error = 'Network request failed';
  await keepFull(raw, [part('1.jpg'), part('2.jpg')]);
  assert.deepEqual([full.sent, waiting()], [[], ['1.jpg', '2.jpg']]);

  full.error = null;
  await sendFullPhotos();
  assert.deepEqual([full.sent, waiting()], [['1.jpg', '2.jpg'], []]);

  full.error = 'The resource already exists';
  await keepFull(raw, [part('3.jpg')]);
  assert.deepEqual([full.sent.length, waiting()], [2, []]);
});
