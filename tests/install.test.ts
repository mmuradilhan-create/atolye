// node --test tests/install.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

let handler!: (req: Request) => Response;
Object.assign(globalThis, { Deno: { serve: (h: typeof handler) => { handler = h; } } });
await import('../supabase/functions/install/index.ts');

const open = (agent?: string) => handler(new Request('https://x.co/functions/v1/install?kod=K7MPQ2RS',
  agent ? { headers: { 'User-Agent': agent } } : undefined));

test('indirme bağlantısı Android telefonda ve bilinmeyen cihazda APK indirir', () => {
  for (const agent of ['Mozilla/5.0 (Linux; Android 15; SM-A556E) AppleWebKit/537.36 Mobile Safari/537.36', undefined]) {
    const { status, headers } = open(agent);
    assert.equal(status, 302);
    assert.match(headers.get('Location') ?? '', /\.apk$/);
  }
});

test('iPhone ve iPad APK\'ya gönderilmez', () => {
  for (const device of ['iPhone; CPU iPhone OS 27_2 like Mac OS X', 'iPad; CPU OS 18_7 like Mac OS X']) {
    const answer = open(`Mozilla/5.0 (${device}) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1`);
    assert.doesNotMatch(answer.headers.get('Location') ?? '', /\.apk$/);
    assert.ok(answer.status === 302 || answer.headers.get('Content-Type')?.includes('charset=utf-8'));
  }
});
