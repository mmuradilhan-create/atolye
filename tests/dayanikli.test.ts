// Sunucuya ulaşılamayınca, sürüm eskiyince ve hata çıkınca. Çalıştırma: node --test tests/dayanikli.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { guardFetch, isDown, limitFor } from '../src/lib/backend/net.ts';
import { scrub, shortStack } from '../src/lib/scrub.ts';

const saved = new Map<string, string>();
const storage = {
  getItem: async (key: string) => saved.get(key) ?? null,
  setItem: async (key: string, value: string) => { saved.set(key, value); },
};
const server = { demo: false, offline: false, got: [] as Record<string, string>[] };
const backend = {
  get demo() { return server.demo; },
  reportError: async (report: Record<string, string>) => {
    if (server.offline) throw new TypeError('Network request failed');
    server.got.push(report);
  },
};
Object.assign(globalThis, { sahte: { storage, backend }, __DEV__: false });
const FAKES: Record<string, string> = {
  'react-native': `export const Platform = {
    OS: "android", Version: 36, constants: { Model: "SM-A155F", Release: "16" } };`,
  '@react-native-async-storage/async-storage': 'export default sahte.storage;',
  'expo-constants': 'export default { expoConfig: { version: "1.2.0" } };',
  './backend': 'export const backend = sahte.backend;',
};
registerHooks({
  resolve(name, context, next) {
    if (Object.hasOwn(FAKES, name)) return { url: `sahte:${name}`, shortCircuit: true };
    return next(name.startsWith('.') && !/\.\w+$/.test(name) ? `${name}.ts` : name, context);
  },
  load(url, context, next) {
    const source = url.startsWith('sahte:') ? FAKES[url.slice(6)]
      : url.includes('/src/') ? ts.transpile(readFileSync(fileURLToPath(url), 'utf8'), {
        module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext,
      }) : null;
    return source === null ? next(url, context) : { format: 'module', source, shortCircuit: true };
  },
});
const { isOlder } = await import('../src/lib/version.ts');
const { AppError, toAppError } = await import('../src/lib/errors.ts');
const { atScreen, recordError, sendErrors, watchCrashes } = await import('../src/lib/error-report.ts');

const BASE = 'https://x.supabase.co';
const login = { headers: { Authorization: 'Bearer oturum' } };
const reply = (status: number) => async () => new Response('{}', { status });
const code = (e: unknown) => toAppError(e).code;

test('kapalı, dolu veya durdurulmuş sunucu "ulaşılamadı" sayılır, kendi hatalarımız sayılmaz', async () => {
  for (const status of [402, 502, 503, 504, 522, 540, 544]) {
    const send = guardFetch('anahtar', () => assert.fail(), reply(status));
    await assert.rejects(send(`${BASE}/rest/v1/tools`, login), (e) => code(e) === 'offline', `${status}`);
  }
  for (const status of [200, 400, 401, 403, 404, 409, 429, 500]) {
    const send = guardFetch('anahtar', () => assert.fail(), reply(status));
    assert.equal((await send(`${BASE}/rest/v1/tools`, login)).status, status);
  }
  // Tanıma fonksiyonu "anlaşılamadı" derken de 502 döner; o cevap ekrana olduğu gibi gitmeli.
  assert.equal(isDown(`${BASE}/functions/v1/recognize`, 502), false);
});

test('oturum yenilenemediyse girişli istek yola çıkmaz, girişsiz olanlar çıkar', async () => {
  let stale = 0;
  let sent = 0;
  const send = guardFetch('anahtar', () => { stale++; }, async () => { sent++; return new Response('{}'); });
  const keyOnly = { headers: { Authorization: 'Bearer anahtar' } };
  const closed = ['/rest/v1/tools?id=eq.1', '/rest/v1/rpc/take_tools', '/storage/v1/object/photos/a.jpg',
    '/functions/v1/recognize'];
  for (const path of closed) {
    await assert.rejects(send(BASE + path, keyOnly), (e) => code(e) === 'offline', path);
    await assert.rejects(send(BASE + path), (e) => code(e) === 'offline', path);
  }
  assert.deepEqual([stale, sent], [closed.length * 2, 0]);
  const open = ['/auth/v1/token?grant_type=refresh_token', '/functions/v1/enter',
    '/rest/v1/rpc/workshop_signup_open', '/rest/v1/rpc/app_requirements', '/rest/v1/rpc/report_error'];
  for (const path of open) await send(BASE + path, keyOnly);
  assert.equal(sent, open.length);
});

test('cevap gelmeyen istek süresi dolunca biter ve yeniden denenmeyecek adla döner', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    // Telefondaki fetch, iptali AbortError adıyla bildirmez.
    const hang: typeof fetch = (_url, init) => new Promise((_done, reject) => {
      init!.signal!.addEventListener('abort', () => reject(new Error('fetch failed: canceled')));
    });
    const url = `${BASE}/rest/v1/tools`;
    const waiting = guardFetch('anahtar', () => undefined, hang)(url, login);
    waiting.catch(() => undefined);
    mock.timers.tick(limitFor(url) - 1);
    assert.equal(await Promise.race([waiting.catch(() => 'bitti'), Promise.resolve('sürüyor')]), 'sürüyor');
    mock.timers.tick(1);
    await assert.rejects(waiting, (e: Error) => e.name === 'AbortError' && code(e) === 'offline');
  } finally {
    mock.timers.reset();
  }
  // Fotoğraf yavaş internette de gidebilsin.
  const photo = limitFor(`${BASE}/storage/v1/object/photos/k/2026-12/a.jpg`);
  assert.ok(photo > limitFor(`${BASE}/rest/v1/tools`));
  assert.ok(limitFor(`${BASE}/storage/v1/object/photos/k/2026-12/a-tam.jpg`) > photo);
});

test('sürümler sayı olarak karşılaştırılır', () => {
  for (const [a, b] of [['1.9.0', '1.10.0'], ['0.2.0', '1'], ['1.2', '1.2.1'], ['0', '0.0.1']]) {
    assert.equal(isOlder(a, b), true, `${a} < ${b}`);
    assert.equal(isOlder(b, a), false, `${b} > ${a}`);
  }
  assert.equal(isOlder('1.2', '1.2.0'), false);
  assert.equal(isOlder('1.2.0', '0'), false);
});

test('hata yazısından kişiye ait olabilecek her şey çıkar, işe yarayan kalır', () => {
  const dirty = 'Failed for ali.veli@ornek.com at https://x.supabase.co/a?token=1 file:///data/user/0/foto.jpg '
    + '"Ahmet Usta" 3f2504e0-4f89-41d3-9a0c-0305e82c3301 05321234567 eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9';
  assert.equal(scrub(dirty), 'Failed for <e-posta> at <adres> <adres> "…" <kimlik> <sayı> <kimlik>');
  for (const useful of [
    "TypeError: Cannot read property 'dueAt' of undefined",
    '23514: new row violates check constraint "tools_status_check"', 'recognize 500',
  ]) assert.equal(scrub(useful), useful);
  assert.equal(scrub('a '.repeat(400)).length, 300);
  assert.equal(shortStack([
    'TypeError: "Ahmet Usta"', '    at due (address at index.android.bundle:1:123456)',
    '    at http://10.0.0.5/ali/entry.js:1:99', '    at native',
  ].join('\n')), 'at due (index.android.bundle:1:123456)\nat entry.js:1:99');
  assert.equal(shortStack(undefined), '');
});

test('beklenmeyen hata bir kez bildirilir, internet yoksa bekler, bilinen hata bildirilmez', async () => {
  const warn = mock.method(console, 'warn', () => undefined);
  const settle = () => new Promise((done) => setTimeout(done, 5));
  watchCrashes();
  atScreen('tool/[id]');

  toAppError({ message: 'loan_gone' });
  toAppError(new TypeError('Network request failed'));
  await recordError(new AppError('unknown'), 'unexpected');
  await settle();
  assert.equal(server.got.length, 0);

  server.offline = true;
  toAppError({ code: '42P01', message: 'relation "tool_overview" does not exist' });
  toAppError({ code: '42P01', message: 'relation "tool_overview" does not exist' });
  await settle();
  assert.equal(JSON.parse(saved.get('hata-bekleyen')!).length, 1);
  server.offline = false;
  await sendErrors();
  assert.deepEqual(server.got, [{
    kind: 'unexpected', screen: 'tool/[id]', stack: '', version: '1.2.0', platform: 'android', os: '16',
    message: '42P01: relation "tool_overview" does not exist', device: 'SM-A155F',
  }]);
  assert.equal(saved.get('hata-bekleyen'), '[]');

  server.demo = true;
  await recordError(new Error('örnek atölyede'), 'render');
  await settle();
  assert.equal(server.got.length, 1);
  assert.equal(saved.get('hata-bekleyen'), '[]');
  warn.mock.restore();
});
