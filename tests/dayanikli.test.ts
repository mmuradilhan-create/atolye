// Sunucuya ulaşılamayınca ve sürüm eskiyince. Çalıştırma: node --test tests/dayanikli.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

import { guardFetch, isDown, limitFor } from '../src/lib/backend/net.ts';

const FAKES: Record<string, string> = {
  'expo-constants': 'export default { expoConfig: { version: "1.2.0" } };',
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
const { toAppError } = await import('../src/lib/errors.ts');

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
