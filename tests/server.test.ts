// Yerel Supabase'e karşı uçtan uca sunucu testi. Çalıştırma: npm run test:server
import assert from 'node:assert/strict';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const status = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: 'pipe' }));
const URL = status.API_URL as string;
const KEY = status.PUBLISHABLE_KEY as string;
assert.match(URL, /127\.0\.0\.1|localhost/, 'Bu test yalnızca yerel sunucuda çalışır');

const sql = (query: string) =>
  execFileSync('psql', [status.DB_URL, '-v', 'ON_ERROR_STOP=1', '-qtAc', query],
    { encoding: 'utf8' }).trim();

// En küçük geçerli JPEG başlığı; içerik testler için önemsiz.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200)]);
const soon = (hours = 2) => new Date(Date.now() + hours * 3_600_000).toISOString();
const run = Date.now().toString(36);

// Fonksiyonlar konteynerde değil, doğrudan Deno ile çalışır; çağrılar oraya yönlendirilir.
const PORTS: Record<string, number> = {
  recognize: 8801, 'reset-password': 8802, 'check-return': 8803, enter: 8804,
  'delete-account': 8805, 'take-over': 8806, 'empty-trash': 8807,
};
const route: typeof fetch = (input, init) => {
  const name = String(input).split('/functions/v1/')[1];
  return fetch(name ? `http://127.0.0.1:${PORTS[name]}/` : input, init);
};
const anon = () =>
  createClient(URL, KEY, { auth: { persistSession: false }, global: { fetch: route } });

async function serve(name: string, claudeUrl: string): Promise<ChildProcess> {
  const child = spawn('npx', ['deno', 'run', '--allow-env', '--allow-net', '--allow-read',
    '--config', 'supabase/functions/deno.json', `supabase/functions/${name}/index.ts`], {
    stdio: ['ignore', 'ignore', 'inherit'], detached: true,
    env: {
      ...process.env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${PORTS[name]}`,
      SUPABASE_URL: URL, SUPABASE_SECRET_KEYS: JSON.stringify({ default: status.SECRET_KEY }),
      ANTHROPIC_API_KEY: 'test', RECOGNITION_MODEL: 'test-model', ANTHROPIC_BASE_URL: claudeUrl,
      NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
    },
  });
  for (let i = 0; i < 150; i++) {
    const up = await fetch(`http://127.0.0.1:${PORTS[name]}/`, { method: 'OPTIONS' })
      .then((r) => r.ok, () => false);
    if (up) return child;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${name} başlamadı`);
}

type User = { db: SupabaseClient; id: string; email: string };

async function join(email: string, code: string): Promise<User> {
  const db = anon();
  const { data, error } = await db.auth.signUp({
    email, password: 'atolye-1234', options: { data: { invite_code: code } },
  });
  assert.equal(error, null);
  return { db, id: data.user!.id, email };
}

/** README'deki gibi: atölyesi boş davet yeni bir atölye açar, kullanan onun sahibi olur. */
async function openWorkshop(email: string, workshop: string): Promise<User> {
  sql(`insert into public.invites (email, full_name, role, code, workshop_name)
       values ('${email}', 'Sorumlu', 'manager', 'ILKKOD99', '${workshop}')`);
  return join(email, 'ILKKOD99');
}

async function photo(u: User): Promise<string> {
  const path = `${u.id}/2026-12/${crypto.randomUUID()}.jpg`;
  const { error } = await u.db.storage.from('photos')
    .upload(path, JPEG, { contentType: 'image/jpeg' });
  assert.equal(error, null);
  return path;
}

async function take(u: User, items: object[], due = soon()) {
  return u.db.rpc('take_tools', { p_photo_path: await photo(u), p_due_at: due, p_items: items });
}

async function units(u: User, name: string) {
  const { data, error } = await u.db.from('tool_overview').select('*')
    .eq('name', name).order('unit_no');
  assert.equal(error, null);
  return data!;
}

const name = (base: string) => `${base} ${run}`;

let boss: User;
let ali: User;
let veli: User;
let claude: Server;
let functions: ChildProcess[] = [];
let lastRequest: any;
let reply: () => { status: number; body: object };

const answer = (tools: object[], stop = 'end_turn') => () => ({
  status: 200,
  body: {
    id: 'msg_test', type: 'message', role: 'assistant', model: 'test-model', stop_reason: stop,
    stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 },
    content: [{ type: 'text', text: JSON.stringify({ tools }) }],
  },
});

before(async () => {
  claude = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      lastRequest = JSON.parse(body);
      const r = reply();
      res.writeHead(r.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise<void>((r) => claude.listen(0, '127.0.0.1', r));
  const claudeUrl = `http://127.0.0.1:${(claude.address() as AddressInfo).port}`;
  functions = await Promise.all(Object.keys(PORTS).map((n) => serve(n, claudeUrl)));

  boss = await openWorkshop(`sorumlu-${run}@example.com`, `Atölye ${run}`);
  const invite = async (who: string) => {
    const email = `${who}-${run}@example.com`;
    const { data, error } = await boss.db.rpc('create_invite',
      { p_email: email.toUpperCase(), p_full_name: who, p_role: 'member' });
    assert.equal(error, null);
    assert.match(data, /^[2-9A-HJKMNP-Z]{8}$/);
    return join(email, data);
  };
  ali = await invite('ali');
  veli = await invite('veli');
});

after(() => {
  functions.forEach((f) => process.kill(-f.pid!));
  claude?.close();
});

test('davetsiz veya yanlış kodla hesap açılamaz, kod ikinci kez kullanılamaz', async () => {
  for (const [email, code] of [
    [`yabanci-${run}@example.com`, 'ILKKOD99'],
    [`yabanci-${run}@example.com`, ''],
    [`sorumlu-${run}+2@example.com`, 'ILKKOD99'],
  ]) {
    const { data, error } = await anon().auth.signUp({
      email, password: 'atolye-1234', options: { data: { invite_code: code } },
    });
    assert.equal(error?.status, 500);
    assert.equal(data.user, null);
  }
});

test('davet kodu 14 gün geçerlidir, yenilenince yeniden kullanılır', async () => {
  const p_email = `gec-${run}@example.com`;
  const invite = () => boss.db.rpc('create_invite', { p_email, p_full_name: 'Geç', p_role: 'member' });
  const { data: old } = await invite();
  sql(`update public.invites set created_at = now() - interval '15 days' where email = '${p_email}'`);
  const { error } = await anon().auth.signUp({
    email: p_email, password: 'sifre123', options: { data: { invite_code: old } },
  });
  assert.ok(error);
  // Süresi dolan davet sorumluda görünmeye devam eder ki yenilesin.
  const { data: seen } = await boss.db.from('invites').select('code').eq('email', p_email);
  assert.deepEqual(seen, [{ code: old }]);
  await join(p_email, (await invite()).data);
});

/** Kodla girer; giremezse hatanın adını döndürür. */
async function enter(code: string): Promise<User | string> {
  const db = anon();
  const { data, error } = await db.functions.invoke('enter', { body: { code } });
  if (error) return (await error.context.json()).error;
  const session = await db.auth.setSession(data);
  assert.equal(session.error, null);
  return { db, id: session.data.user!.id, email: session.data.user!.email! };
}
const look = async (code: string) => {
  const { data, error } = await anon().functions.invoke('enter', { body: { code, look: true } });
  return error ? (await error.context.json()).error : data;
};

test('davetli e-posta ve şifre olmadan yalnız kodla girer', async () => {
  const invite = async (p_full_name: string, by = boss) =>
    (await by.db.rpc('create_invite', { p_email: null, p_full_name, p_role: 'member' })).data as string;
  const code = await invite('Kodlu Usta');
  assert.deepEqual(await look(code.toLowerCase()), {
    name: 'Kodlu Usta', workshop: `Atölye ${run}`, role: 'member', by: 'Sorumlu', login: false, email: null,
  });
  // Bakmak kodu harcamaz; aynı anda okutan iki telefondan yalnızca biri girer.
  const both = await Promise.all([enter(code), enter(code)]);
  const usta = both.find((u) => typeof u !== 'string') as User;
  assert.deepEqual(both.filter((u) => typeof u === 'string'), ['code_used']);
  assert.deepEqual((await usta.db.from('profiles').select('full_name, role, is_admin').eq('id', usta.id)).data,
    [{ full_name: 'Kodlu Usta', role: 'member', is_admin: false }]);
  assert.equal((await take(usta, [{ kind: 'new_type', name: `Kodlu ${run}`, category: 'Diğer' }])).error, null);
  assert.deepEqual([await enter(code), await look(code)], ['code_used', 'code_used']);

  assert.deepEqual([await enter('YANLIS22'), await look('x')], ['code_invalid', 'code_invalid']);
  const old = await invite('Geç Kalan');
  sql(`update public.invites set created_at = now() - interval '15 days' where code = '${old}'`);
  assert.deepEqual([await look(old), await enter(old)], ['code_expired', 'code_expired']);

  // Aynı adlı iki kişi iki ayrı davettir; eski sürümün e-postalı daveti de kodla açılır.
  assert.notEqual(await invite('Aynı Ad'), await invite('Aynı Ad'));
  assert.equal(sql(`select count(*) from public.invites where full_name = 'Aynı Ad' and created_by = '${boss.id}'`), '2');
  const { data: eski } = await boss.db.rpc('create_invite',
    { p_email: `eski-${run}@example.com`, p_full_name: 'Eski Davetli', p_role: 'member' });
  assert.equal(((await enter(eski)) as User).email, `eski-${run}@example.com`);

  // Atölye açan davette sahibin e-postası ve şifresi olmalı: kod tek başına yetmez.
  sql(`insert into public.invites (email, full_name, role, code, workshop_name)
       values ('acan-${run}@example.com', 'Açan', 'manager', 'ACANKQD2', 'Yeni Yer')`);
  assert.deepEqual(await look('ACANKQD2'), {
    name: 'Açan', workshop: 'Yeni Yer', role: 'manager', by: null, login: false, email: `acan-${run}@example.com`,
  });
  assert.equal(await enter('ACANKQD2'), 'code_invalid');
});

test('telefonu değişen, atölye sahibinin verdiği kodla girer ve eski telefon kapanır', async () => {
  const { data: davet } = await boss.db.rpc('create_invite',
    { p_email: null, p_full_name: 'Telefon Değiştiren', p_role: 'member' });
  const eski = (await enter(davet)) as User;
  const give = (by: User, id = eski.id) => by.db.rpc('create_login_code', { p_user_id: id });
  assert.equal((await give(ali)).error?.message, 'not_admin');
  assert.ok((await boss.db.from('login_codes').select('*')).error);

  const { data: ilk } = await give(boss);
  const { data: code } = await give(boss);
  assert.equal(await enter(ilk), 'code_invalid'); // Yeni kod çıkınca eskisi geçmez.
  assert.deepEqual(await look(code), {
    name: 'Telefon Değiştiren', workshop: `Atölye ${run}`, role: 'member', by: null, login: true, email: null,
  });
  assert.equal((await eski.db.auth.refreshSession()).error, null);
  const yeni = (await enter(code)) as User;
  assert.equal(yeni.id, eski.id);
  assert.equal((await yeni.db.from('profiles').select('id').eq('id', yeni.id)).data!.length, 1);
  assert.ok((await eski.db.auth.refreshSession()).error);
  assert.equal((await yeni.db.auth.refreshSession()).error, null);
  assert.equal(await enter(code), 'code_used');

  const { data: gec } = await give(boss);
  sql(`update public.login_codes set created_at = now() - interval '25 hours' where code = '${gec}'`);
  assert.equal(await enter(gec), 'code_expired');
  await boss.db.rpc('set_member', { p_user_id: eski.id, p_role: 'member', p_active: false });
  assert.equal((await give(boss)).error?.message, 'not_found');
});

test('özet yetişmeyen, geç dönen ve uzun süredir alınmayan aletleri sayar, kişi adı vermez', async () => {
  const usta = await openWorkshop(`ozet-${run}@example.com`, `Özet ${run}`);
  const types = ['Taşlama', 'Pense', 'Kablo', 'Merdiven', 'Mengene'];
  assert.equal((await take(usta, types.map((name) => ({ kind: 'new_type', name, category: 'Diğer' })))).error, null);
  await take(usta, [{ kind: 'new_unit', type_id: (await units(usta, 'Pense'))[0].type_id }]);
  await usta.db.rpc('return_tools', {
    p_loan_ids: (await usta.db.from('loans').select('id')).data!.map((l) => l.id), p_photo_path: await photo(usta),
  });
  const ws = `(select workshop_id from public.profiles where id = '${usta.id}')`;
  sql(`delete from public.tool_events where workshop_id = ${ws}`);
  sql(`delete from public.loans where workshop_id = ${ws}`);
  const at = (day: number, hour: number) =>
    `((date_trunc('day', now() at time zone 'Europe/Istanbul') - interval '${day} days'
       + interval '${hour} hours') at time zone 'Europe/Istanbul')`;
  const id = async (name: string) => (await units(usta, name))[0].tool_id;
  const lend = async (name: string, day: number, due: number, end: number) =>
    sql(`insert into public.loans (workshop_id, checkout_id, tool_id, user_id, taken_at, due_at, ended_at, end_reason)
         select ${ws}, (select id from public.checkouts where user_id = '${usta.id}' limit 1),
                '${await id(name)}', '${usta.id}', ${at(day, 8)}, ${at(day, due)}, ${at(day, end)}, 'returned'`);
  for (const day of [1, 2, 3, 4, 5]) {
    await lend('Taşlama', day, 18, 17);
    await lend('Pense', day, 18, 17); // İkinci pense hep atölyede: yetişiyor.
  }
  for (const day of [1, 2, 3, 4]) await lend('Kablo', day, 10, 17); // Geciken süre "yetişmiyor" sayılmaz.
  for (const day of [1, 2]) {
    await lend('Merdiven', day, 17, 16); // Zamanında dönmüş görünür ama süresi dolduktan sonra uzatılmış.
    sql(`insert into public.tool_events (workshop_id, tool_id, actor_id, kind, due_at, created_at)
         values (${ws}, '${await id('Merdiven')}', '${usta.id}', 'taken', ${at(day, 10)}, ${at(day, 8)}),
                (${ws}, '${await id('Merdiven')}', '${usta.id}', 'extended', ${at(day, 17)}, ${at(day, 12)})`);
  }
  await lend('Mengene', 70, 18, 17);
  await lend('Pense', 40, 10, 17);

  const { data, error } = await usta.db.rpc('workshop_summary', { p_days: 30 });
  assert.equal(error, null);
  const names = (list: any[], ...keys: string[]) => list.map((r) => [r.name, ...keys.map((k) => r[k])]);
  assert.deepEqual(
    [data.days, data.returns, data.on_time, data.returns_before, data.on_time_before], [5, 16, 10, 1, 0]);
  assert.deepEqual(names(data.short, 'days', 'units'), [['Taşlama', 5, 1], ['Merdiven', 2, 1]]);
  assert.deepEqual(names(data.late, 'late', 'returns'), [['Kablo', 4, 4], ['Merdiven', 2, 2]]);
  assert.deepEqual(names(data.idle), [['Mengene']]);
  assert.ok(!JSON.stringify(data).includes(usta.id) && !JSON.stringify(data).includes('Sorumlu'));
  assert.equal((await ali.db.rpc('workshop_summary', { p_days: 30 })).error?.message, 'not_manager');
  // Kaldırılan aletin dönüşleri de sayılmaz.
  const [kablo] = await units(usta, 'Kablo');
  assert.equal((await usta.db.rpc('remove_tool', { p_tool_id: kablo.tool_id })).error, null);
  const { data: left } = await usta.db.rpc('workshop_summary', { p_days: 30 });
  assert.deepEqual([left.returns, left.on_time], [12, 10]);
  assert.deepEqual(names(left.late, 'late'), [['Merdiven', 2]]);
  // Başka atölyenin özeti bunları görmez.
  const { data: ours } = await boss.db.rpc('workshop_summary', { p_days: 30 });
  assert.ok(!JSON.stringify(ours).includes('Merdiven'));
});

test('özet kayıp, bozuk ve fotoğrafta eksik çıkanı, günlük alışı ve en çok alınanı sayar', async () => {
  const usta = await openWorkshop(`ozet-iki-${run}@example.com`, `Özet iki ${run}`);
  const names = ['Pense', 'Çekiç', 'Kablo', 'Metre', 'Terazi', 'Merdiven'];
  assert.equal((await take(usta, names.map((name) => ({ kind: 'new_type', name, category: 'Diğer' })))).error, null);
  const tool = async (name: string) => (await units(usta, name))[0];
  const id = Object.fromEntries(await Promise.all(names.map(async (n) => [n, (await tool(n)).tool_id])));
  const call = async (name: string, args: object) => assert.equal((await usta.db.rpc(name, args)).error, null, name);
  const summary = async (days = 30) => (await usta.db.rpc('workshop_summary', { p_days: days })).data;
  const ws = `(select workshop_id from public.profiles where id = '${usta.id}')`;

  let s = await summary();
  const none = { tools: 0, solved: 0 };
  assert.deepEqual([s.lost, s.broken, s.unseen, s.unchecked], [none, none, none, 0]);

  // Pense kayboldu, bulundu, yine kayboldu ve bulundu: tek alettir. Çekiç bulunmadı, kaydı da silindi.
  for (let i = 0; i < 2; i++) {
    await call('report_tool', { p_tool_id: id.Pense, p_status: 'lost', p_note: '' });
    await call('restore_tool', { p_tool_id: id.Pense });
  }
  await call('report_tool', { p_tool_id: id.Çekiç, p_status: 'lost', p_note: '' });
  await call('remove_tool', { p_tool_id: id.Çekiç });
  await call('report_tool', { p_tool_id: id.Kablo, p_status: 'broken', p_note: '' });
  // Metre kontrolsüz ve geç döndü. Terazi fotoğrafta yoktu, yeniden alınınca bulunmuş oldu.
  sql(`update public.loans set taken_at = now() - interval '3 hours', due_at = now() - interval '1 hour'
        where tool_id = '${id.Metre}'`);
  await call('return_tools', { p_loan_ids: [(await tool('Metre')).loan_id], p_photo_path: await photo(usta) });
  await call('return_tools', { p_loan_ids: [(await tool('Terazi')).loan_id], p_photo_path: await photo(usta) });
  sql(`update public.tool_events set note = 'Fotoğrafta yok' where tool_id = '${id.Terazi}' and kind = 'returned'`);
  // Merdiven 70 gündür birinde: "yerinde duruyor mu" diye sorulmaz.
  sql(`update public.loans set taken_at = now() - interval '70 days' where tool_id = '${id.Merdiven}'`);

  s = await summary();
  assert.deepEqual([s.lost, s.broken, s.unseen, s.unchecked],
    [{ tools: 2, solved: 1 }, { tools: 1, solved: 0 }, { tools: 1, solved: 0 }, 1]);
  assert.deepEqual(s.idle, []);
  assert.deepEqual([s.late, s.late_all.map((t: any) => [t.name, t.late, t.returns])], [[], [['Metre', 1, 1]]]);
  assert.equal((await take(usta, [{ kind: 'existing', type_id: (await tool('Terazi')).type_id }])).error, null);
  s = await summary();
  assert.deepEqual(s.unseen, { tools: 1, solved: 1 });
  assert.deepEqual(s.used.slice(0, 1).map((t: any) => [t.name, t.times, t.units]), [['Terazi', 2, 1]]);
  // Kaydı silinen çekiç ve 70 gün önce alınan merdiven sayılmaz; son gün bugündür.
  assert.deepEqual([s.daily.length, s.daily.reduce((n: number, d: any) => n + d.taken, 0)], [30, 5]);
  assert.equal(s.daily[29].day, sql(`select (now() at time zone 'Europe/Istanbul')::date`));
  assert.equal((await summary(7)).daily.length, 7);
  // 12-14. sürümlerin okuduğu anahtarlar yerinde.
  for (const key of ['days', 'returns', 'on_time', 'returns_before', 'on_time_before', 'short']) assert.ok(key in s, key);
  // Eski kayıtlar dönemin dışında kalır; başka atölye bunları görmez.
  sql(`update public.tool_events set created_at = now() - interval '40 days' where workshop_id = ${ws}`);
  assert.deepEqual((await summary()).lost, none);
  assert.ok(!JSON.stringify(s).includes(usta.id) && !JSON.stringify(s).includes('Sorumlu'));
});

test('her tablo atölyeye göre süzülür, çağrılabilen işlevler bellidir', () => {
  assert.equal(sql(`select string_agg(c.relname, ',') from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (not c.relrowsecurity
      or exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                  and p.qual not like '%my_workshop()%'))`), '');
  assert.equal(sql(`select string_agg(relname, ',') from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'v'
      and not coalesce(reloptions @> '{security_invoker=true}', false)`), '');
  const callable = (role: string) => sql(`select string_agg(distinct proname, ' ' order by proname)
    from pg_proc where pronamespace = 'public'::regnamespace
      and has_function_privilege('${role}', oid, 'execute')`);
  assert.equal(callable('anon'), 'app_requirements report_error workshop_signup_open');
  assert.equal(callable('authenticated'), [
    'cancel_invite', 'create_invite', 'create_login_code', 'extend_loan', 'finish_tool', 'is_admin', 'is_manager', 'is_member',
    'merge_tool_types', 'my_workshop', 'offer_workshop', 'remove_tool', 'rename_workshop', 'report_tool', 'restore_tool',
    'return_tools', 'schedule_workshop_deletion', 'set_member', 'settle_finished', 'take_tools', 'update_tool_type', 'workshop_signup_open',
    'workshop_summary', 'app_requirements', 'report_error',
    // Sayım
    'answer_count_item', 'cancel_count', 'count_status', 'finish_count', 'remove_count_place',
    'save_count_photo', 'save_count_place', 'set_count_by_hand', 'set_count_months', 'start_count',
  ].sort().join(' '));
});

test('giriş yapmayan hiçbir şey göremez', async () => {
  const db = anon();
  for (const table of [
    'profiles', 'tool_overview', 'shopping_list', 'loans', 'invites', 'recognitions', 'login_codes',
  ]) {
    const { data, error } = await db.from(table).select('*');
    assert.ok(error, table);
    assert.equal(data, null);
  }
  const path = await photo(ali);
  assert.ok((await db.storage.from('photos').createSignedUrl(path, 60)).error);
  assert.equal((await fetch(`${URL}/storage/v1/object/public/photos/${path}`)).ok, false);
});

test('üye tabloya doğrudan yazamaz, sorumlu işi yapamaz', async () => {
  assert.ok((await ali.db.from('tool_types').insert({ name: 'Hile' })).error);
  assert.ok((await ali.db.from('profiles').update({ role: 'manager' }).eq('id', ali.id)).error);
  assert.deepEqual((await ali.db.from('invites').select('*')).data, []);
  const { error } = await ali.db.rpc('create_invite',
    { p_email: 'x@example.com', p_full_name: 'Xx', p_role: 'manager' });
  assert.equal(error?.message, 'not_manager');
  assert.ok((await ali.db.rpc('add_unit',
    { p_type_id: crypto.randomUUID(), p_photo_path: null, p_actor: ali.id })).error);
});

test('yeni alet alınca listeye eklenir, bırakılınca atölyede görünür', async () => {
  const pense = name('Pense');
  assert.equal((await take(ali, [{ kind: 'new_type', name: pense, size: '', category: 'Anahtar' }])).error, null);
  let [u] = await units(veli, pense);
  assert.equal(u.status, 'out');
  assert.equal(u.holder_name, 'ali');
  assert.equal(u.size, null);

  // Başkasının aletini bırakamaz.
  const wrong = await veli.db.rpc('return_tools',
    { p_loan_ids: [u.loan_id], p_photo_path: await photo(veli) });
  assert.equal(wrong.error?.message, 'loan_gone');

  const ok = await ali.db.rpc('return_tools',
    { p_loan_ids: [u.loan_id], p_photo_path: await photo(ali) });
  assert.equal(ok.error, null);
  [u] = await units(veli, pense);
  assert.equal(u.status, 'available');
  assert.equal(u.holder_id, null);
});

test('aynı aletten birden fazla: iki yeni kayıt ayrı numara alır, isim tekrarı tür yaratmaz', async () => {
  const n = name('Tornavida');
  const item = { kind: 'new_type', name: n, category: 'Anahtar' };
  assert.equal((await take(ali, [item, { ...item, name: `  ${n.toUpperCase()} ` }])).error, null);
  const list = await units(ali, n);
  assert.deepEqual(list.map((u) => u.unit_no), [1, 2]);
  assert.equal(new Set(list.map((u) => u.type_id)).size, 1);
});

test('atölyede kalmayan alet alınamaz ve işlemin tamamı geri alınır', async () => {
  const n = name('Matkap');
  const extra = name('Yarim');
  await take(ali, [{ kind: 'new_type', name: n, category: 'x1' }]);
  const [u] = await units(ali, n);
  const { error } = await take(veli, [
    { kind: 'new_type', name: extra, category: 'x1' },
    { kind: 'existing', type_id: u.type_id },
  ]);
  assert.equal(error?.message, 'none_available');
  assert.deepEqual(await units(veli, extra), []);
});

test('aynı anda son aleti alan iki kişiden yalnızca biri alır', async () => {
  const n = name('Lokma');
  await take(ali, [{ kind: 'new_type', name: n, category: 'x1' }]);
  const [u] = await units(ali, n);
  await ali.db.rpc('return_tools', { p_loan_ids: [u.loan_id], p_photo_path: await photo(ali) });
  const results = await Promise.all([ali, veli, boss].map((who) =>
    take(who, [{ kind: 'existing', type_id: u.type_id }])));
  assert.equal(results.filter((r) => !r.error).length, 1);
});

test('devralınca eski kişinin üstünden düşer ve geçmişte görünür', async () => {
  const n = name('Taslama');
  await take(ali, [{ kind: 'new_type', name: n, category: 'x1' }]);
  const [u] = await units(ali, n);
  assert.equal((await take(ali, [{ kind: 'transfer', tool_id: u.tool_id }])).error?.message, 'already_yours');
  assert.equal((await take(veli, [{ kind: 'transfer', tool_id: u.tool_id }])).error, null);
  assert.equal((await units(ali, n))[0].holder_name, 'veli');
  const { data } = await ali.db.from('tool_events').select('kind, note')
    .eq('tool_id', u.tool_id).order('id', { ascending: false }).limit(1);
  assert.deepEqual(data, [{ kind: 'transferred', note: 'ali' }]);
});

test('süre uzatma: kendi aletine evet, başkasınınkine ve geçmişe hayır', async () => {
  const n = name('Metre');
  await take(ali, [{ kind: 'new_type', name: n, category: 'x1' }]);
  const [u] = await units(ali, n);
  const extend = (who: User, due: string) =>
    who.db.rpc('extend_loan', { p_loan_id: u.loan_id, p_due_at: due });
  assert.equal((await extend(veli, soon(5))).error?.message, 'loan_gone');
  assert.equal((await extend(ali, soon(-1))).error?.message, 'due_invalid');
  assert.equal((await extend(ali, soon(5))).error, null);
  assert.equal((await extend(boss, soon(6))).error, null);
});

test('kayıp bildirimi, bulundu ve listeden kaldırma', async () => {
  const n = name('Kumpas');
  await take(ali, [{ kind: 'new_type', name: n, category: 'x1' }]);
  const [u] = await units(ali, n);
  const report = (who: User) =>
    who.db.rpc('report_tool', { p_tool_id: u.tool_id, p_status: 'lost', p_note: ' yok ' });
  assert.equal((await boss.db.rpc('remove_tool', { p_tool_id: u.tool_id })).error?.message, 'tool_is_out');
  assert.equal((await report(veli)).error?.message, 'not_yours');
  assert.equal((await report(ali)).error, null);
  assert.equal((await units(ali, n))[0].status, 'lost');
  assert.equal((await ali.db.rpc('restore_tool', { p_tool_id: u.tool_id })).error?.message, 'not_manager');
  assert.equal((await boss.db.rpc('restore_tool', { p_tool_id: u.tool_id })).error, null);
  assert.equal((await boss.db.rpc('remove_tool', { p_tool_id: u.tool_id })).error, null);
  assert.deepEqual(await units(ali, n), []);
});

test('ad düzeltme ve iki kaydı birleştirme', async () => {
  const [a, b] = [name('Kargaburun'), name('Karga burun pense')];
  await take(ali, [a, a, b, b].map((n) => ({ kind: 'new_type', name: n, category: 'x1' })));
  const [ta, tb] = [(await units(ali, a))[0].type_id, (await units(ali, b))[0].type_id];
  const rename = await boss.db.rpc('update_tool_type',
    { p_type_id: tb, p_name: a, p_size: null, p_category: 'x1' });
  assert.equal(rename.error?.message, 'type_exists');
  assert.equal((await boss.db.rpc('merge_tool_types', { p_from: tb, p_into: ta })).error, null);
  assert.deepEqual((await units(ali, a)).map((u) => u.unit_no), [1, 2, 3, 4]);
  assert.deepEqual(await units(ali, b), []);
});

test('ölçü ada yazılsa da aynı alettir; aletleri kaldırılmış kayıt adı tutmaz', async () => {
  const n = name('Darbeli matkap');
  await take(ali, [{ kind: 'new_type', name: n, size: '18 V', category: 'x1' }]);
  await take(ali, [{ kind: 'new_type', name: `${n} 18V`, category: 'x1' }]);
  assert.deepEqual((await units(ali, n)).map((u) => [u.size, u.unit_no]), [['18 V', 1], ['18 V', 2]]);
  await take(ali, [{ kind: 'new_type', name: n, size: '12 V', category: 'x1' }]);
  assert.equal((await units(ali, n)).length, 3);

  const [eski, yeni] = [name('Eskisi'), name('Yenisi')];
  await take(ali, [eski, yeni].map((x) => ({ kind: 'new_type', name: x, category: 'x1' })));
  const u = (await units(ali, eski))[0];
  await ali.db.rpc('return_tools', { p_loan_ids: [u.loan_id], p_photo_path: await photo(ali) });
  assert.equal((await boss.db.rpc('remove_tool', { p_tool_id: u.tool_id })).error, null);
  const type_id = (await units(ali, yeni))[0].type_id;
  assert.equal((await boss.db.rpc('update_tool_type',
    { p_type_id: type_id, p_name: eski, p_size: null, p_category: 'x1' })).error, null);
  assert.deepEqual((await units(ali, eski)).map((x) => x.type_id), [type_id]);
  assert.ok((await boss.db.rpc('absorb_type', { p_from: type_id, p_into: type_id })).error);
});

test('cevabı ulaşmayan kayıt yeniden gönderilince ikinci kez yazılmaz', async () => {
  const n = name('Mengene');
  const args = { p_photo_path: await photo(ali), p_due_at: soon(),
    p_items: [{ kind: 'new_type', name: n, category: 'x1' }] };
  const [ilk, ikinci] = await Promise.all([1, 2].map(() => ali.db.rpc('take_tools', args)));
  assert.deepEqual([ilk.error, ikinci.error], [null, null]);
  assert.equal(ilk.data, ikinci.data);
  assert.equal((await units(ali, n)).length, 1);
  // Liste bu arada değiştiyse "kaydedildi" denmez, yeni alet sessizce kaybolmasın.
  const more = [...args.p_items, { kind: 'new_type', name: name('Unutulan'), category: 'x1' }];
  assert.equal((await ali.db.rpc('take_tools', { ...args, p_items: more })).error?.message, 'already_saved');

  const loan = (await units(ali, n))[0].loan_id;
  const back = { p_loan_ids: [loan], p_photo_path: await photo(ali) };
  assert.equal((await ali.db.rpc('return_tools', back)).error, null);
  assert.equal((await ali.db.rpc('return_tools', back)).error, null);
  const { data: rows } = await ali.db.from('tool_events').select('kind')
    .eq('tool_id', (await units(ali, n))[0].tool_id).order('id');
  assert.deepEqual(rows!.map((r) => r.kind), ['added', 'taken', 'returned']);
  assert.equal((await ali.db.rpc('return_tools', { ...back, p_photo_path: await photo(ali) }))
    .error?.message, 'loan_gone');
});

test('fotoğrafsız veya başkasının fotoğrafıyla işlem yapılamaz', async () => {
  const other = await photo(veli);
  for (const path of [null, `${ali.id}/2026-12/yok.jpg`, other]) {
    const { error } = await ali.db.rpc('take_tools', {
      p_photo_path: path, p_due_at: soon(),
      p_items: [{ kind: 'new_type', name: name('Foto'), category: 'x1' }],
    });
    assert.equal(error?.message, 'photo_missing');
  }
  assert.ok((await ali.db.storage.from('photos')
    .upload(`${veli.id}/2026-12/x.jpg`, JPEG, { contentType: 'image/jpeg' })).error);
});

test('tanıma: listeyle eşleşir, kutular orana çevrilir, kişi bilgisi gönderilmez', async () => {
  const n = name('Cekic');
  await take(ali, [{ kind: 'new_type', name: n, size: '500 g', category: 'Anahtar' }]);
  const [u] = await units(ali, n);
  const { data: types } = await ali.db.from('tool_types').select('id, name, tools(status)').order('name');
  const listed = types!.filter((t) => t.tools.some((x: any) => x.status !== 'removed'));
  const no = listed.findIndex((t) => t.id === u.type_id) + 1;

  const base = { size: null, category: 'Anahtar', sure: true };
  reply = answer([
    { ...base, name: 'çekiç', list_no: no, x1: 100, y1: 60, x2: 300, y2: 180 },
    { ...base, name: 'Keser', list_no: 99999, x1: 900, y1: 700, x2: 700, y2: -20 },
  ]);
  const body = { base64: JPEG.toString('base64'), width: 1000, height: 600 };
  const { data, error } = await ali.db.functions.invoke('recognize', { body });
  assert.equal(error, null);
  assert.deepEqual(data.tools, [
    { name: n, size: '500 g', category: 'Anahtar', typeId: u.type_id, sure: true,
      box: { x: 0.1, y: 0.1, width: 0.19999999999999998, height: 0.19999999999999998 } },
    { name: 'Keser', size: null, category: 'Anahtar', typeId: null, sure: true,
      box: { x: 0.7, y: 0, width: 0.20000000000000007, height: 1 } },
  ]);

  const sent = JSON.stringify(lastRequest);
  assert.ok(sent.includes(n));
  for (const secret of [ali.id, ali.email, veli.email, '"ali"', 'holder']) {
    assert.ok(!sent.includes(secret), secret);
  }
  assert.equal(lastRequest.output_config.format.type, 'json_schema');
  assert.ok(!JSON.stringify(lastRequest.output_config).includes(run), 'alet adı şemaya girmemeli');

  // Onaylanan sonuç tanıma kaydına yazılır: doğruluğu buradan ölçeceğiz.
  const saved = await ali.db.rpc('take_tools', {
    p_photo_path: await photo(ali), p_due_at: soon(), p_recognition_id: data.recognitionId,
    p_items: [{ kind: 'new_unit', type_id: u.type_id }],
  });
  assert.equal(saved.error, null);
  const { data: row } = await boss.db.from('recognitions').select('*')
    .eq('id', data.recognitionId).single();
  assert.equal(row.confirmed.length, 1);
  assert.equal(row.input_tokens, 10);
  assert.ok(!JSON.stringify(row).includes(body.base64.slice(0, 60)));
});

test('tanıma başarısız olursa anlaşılır hata döner', async () => {
  const body = { base64: JPEG.toString('base64'), width: 1000, height: 600 };
  const call = async (who: SupabaseClient, b: object = body) => {
    const { error } = await who.functions.invoke('recognize', { body: b });
    return [error.context.status, (await error.context.json()).error];
  };
  reply = answer([], 'refusal');
  assert.deepEqual(await call(ali.db), [502, 'no_answer']);
  reply = () => ({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'gizli' } } });
  assert.deepEqual(await call(ali.db), [502, 'recognition_failed']);
  assert.deepEqual(await call(ali.db, { ...body, width: 4000 }), [400, 'photo_invalid']);
  // Kenarı sınırda ama alanı büyük: API'de küçülür ve kutular kayardı.
  assert.deepEqual(await call(ali.db, { ...body, width: 2576, height: 2576 }), [400, 'photo_invalid']);
  assert.deepEqual(await call(anon()), [401, 'not_member']);
});

test('bırakma kontrolü: görünmeyen alet söylenir, yine de bırakılırsa geçmişe yazılır', async () => {
  const [pense, takim, yok] = [name('Pense b'), name('Lokma takımı b'), name('Tornavida b')];
  await take(ali, [pense, takim, yok].map((n) => ({ kind: 'new_type', name: n, category: 'Anahtar' })));
  const loan = async (n: string) => (await units(ali, n))[0].loan_id as string;
  const ids = await Promise.all([pense, takim, yok].map(loan));
  const body = { base64: JPEG.toString('base64'), width: 1000, height: 600, loanIds: ids };
  const failure = async (who: SupabaseClient, b: object) => {
    const { error } = await who.functions.invoke('check-return', { body: b });
    return [error.context.status, (await error.context.json()).error];
  };

  // Liste ada göre sıralı gider: 1 Lokma takımı, 2 Pense, 3 Tornavida. Cevapsız kalan "emin değil" olur.
  reply = answer([
    { no: 1, seen: 'yes', missing: '10 mm lokma', box: { x1: 100, y1: 60, x2: 300, y2: 180 } },
    { no: 3, seen: 'no', missing: 'uydurma', box: { x1: 1, y1: 1, x2: 90, y2: 90 } },
  ]);
  const { data, error } = await ali.db.functions.invoke('check-return', { body });
  assert.equal(error, null);
  assert.deepEqual(data.tools, [
    { loan_id: ids[1], seen: 'yes', missing: '10 mm lokma',
      box: { x: 0.1, y: 0.1, width: 0.19999999999999998, height: 0.19999999999999998 } },
    { loan_id: ids[0], seen: 'unsure', missing: null, box: null },
    { loan_id: ids[2], seen: 'no', missing: null, box: null },
  ]);
  const images = lastRequest.messages[0].content.filter((c: any) => c.type === 'image');
  assert.equal(images.length, 2, 'alış ve bırakma fotoğrafı birlikte gider');
  for (const secret of [ali.id, ali.email, '"ali"', ...ids]) {
    assert.ok(!JSON.stringify(lastRequest).includes(secret), secret);
  }

  // Kontrol tek başına hiçbir şeyi düşürmez.
  assert.equal((await units(ali, yok))[0].status, 'out');

  assert.deepEqual(await failure(veli.db, body), [409, 'loan_gone']);
  assert.deepEqual(await failure(ali.db, { ...body, loanIds: [] }), [400, 'items_invalid']);
  assert.deepEqual(await failure(ali.db, { ...body, loanIds: ['x'] }), [400, 'items_invalid']);
  assert.deepEqual(await failure(anon(), body), [401, 'not_member']);
  assert.equal((await boss.db.functions.invoke('check-return', { body })).error, null);

  const back = (loans: string[], check: string | null) => photo(ali).then((p) =>
    ali.db.rpc('return_tools', { p_loan_ids: loans, p_photo_path: p, p_check_id: check }));
  assert.equal((await back(ids, data.checkId)).error, null);
  const note = async (n: string) => {
    const { data: rows } = await ali.db.from('tool_events').select('note')
      .eq('tool_id', (await units(ali, n))[0].tool_id).eq('kind', 'returned').order('id');
    return rows!.map((r) => r.note);
  };
  assert.deepEqual(await note(yok), ['Fotoğrafta yok']);
  assert.deepEqual(await note(takim), ['Takımda eksik: 10 mm lokma']);
  assert.deepEqual(await note(pense), ['Fotoğrafta net değil']);

  // Yönetim ekranı yalnızca görülmeyeni ve eksik takımı sorar; cevabı sorumlu verir.
  const unseen = async (n: string) => {
    const u = (await units(boss, n))[0];
    return [u.unseen_note, u.unseen_by, u.unseen_at !== null];
  };
  const none = [null, null, false];
  assert.deepEqual(await unseen(yok), ['Fotoğrafta yok', 'ali', true]);
  assert.deepEqual(await unseen(takim), ['Takımda eksik: 10 mm lokma', 'ali', true]);
  assert.deepEqual(await unseen(pense), none);
  const here = async (who: User, n: string) =>
    (await who.db.rpc('restore_tool', { p_tool_id: (await units(boss, n))[0].tool_id })).error?.message;
  assert.equal(await here(ali, takim), 'not_manager');
  assert.equal(await here(boss, takim), undefined);
  assert.deepEqual(await unseen(takim), none);
  assert.equal((await units(boss, takim))[0].status, 'available');
  assert.equal(await here(boss, takim), 'type_gone', 'ikinci kez sorulmaz');
  assert.equal(await here(boss, pense), 'type_gone', 'sorulmayan alete cevap yok');

  // Eski sürüm uygulama iki parametreyle çağırır.
  await take(ali, [{ kind: 'existing', type_id: (await units(ali, yok))[0].type_id }]);
  assert.deepEqual(await unseen(yok), none, 'yeniden alınan alet zaten bulunmuştur');
  assert.equal((await ali.db.rpc('return_tools',
    { p_loan_ids: [await loan(yok)], p_photo_path: await photo(ali) })).error, null);
  assert.equal((await note(yok)).at(-1), 'Fotoğraf kontrol edilmedi');

  // İki kontrolden işine geleni gönderemez, sonuncusu geçerlidir.
  await take(ali, [{ kind: 'existing', type_id: (await units(ali, yok))[0].type_id }]);
  const son = await loan(yok);
  const seen = async (value: string) => {
    reply = answer([{ no: 1, seen: value, missing: null, box: { x1: 1, y1: 1, x2: 90, y2: 90 } }]);
    return (await ali.db.functions.invoke('check-return', { body: { ...body, loanIds: [son] } })).data.checkId;
  };
  const iyi = await seen('yes');
  await seen('no');
  assert.equal((await back([son], iyi)).error, null);
  assert.equal((await note(yok)).at(-1), 'Fotoğrafta yok');
  assert.equal((await unseen(yok))[0], 'Fotoğrafta yok');
  assert.equal((await ali.db.rpc('report_tool', { p_tool_id: (await units(ali, yok))[0].tool_id,
    p_status: 'lost', p_note: null })).error, null);
  assert.deepEqual(await unseen(yok), none);
});

test('eksik parça uyarısı sorumlu kapatana kadar durur, yarım takım en son verilir', async () => {
  const n = name('Bits seti');
  await take(ali, [1, 2].map(() => ({ kind: 'new_type', name: n, category: 'Anahtar' })));
  const all = () => units(boss, n);
  const type_id = (await all())[0].type_id;
  const body = { base64: JPEG.toString('base64'), width: 1000, height: 600 };
  const back = async (missing: (string | null)[]) => {
    const loanIds = (await all()).filter((u) => u.loan_id).map((u) => u.loan_id);
    reply = answer(missing.map((m, i) => (
      { no: i + 1, seen: 'yes', missing: m, box: { x1: 1, y1: 1, x2: 90, y2: 90 } })));
    const { data } = await ali.db.functions.invoke('check-return', { body: { ...body, loanIds } });
    assert.equal((await ali.db.rpc('return_tools', { p_loan_ids: data.tools.map((t: any) => t.loan_id),
      p_photo_path: await photo(ali), p_check_id: data.checkId })).error, null);
  };
  await back(['PH2 ucu', null]);
  const half = (await all()).find((u) => u.unseen_note)!;
  assert.equal(half.unseen_note, 'Takımda eksik: PH2 ucu');
  const get = async () => (await all()).find((u) => u.tool_id === half.tool_id)!;

  // Önce tam olan verilir; yalnızca yarım takım kaldıysa o verilir ve uyarısı dışarıdayken de durur.
  await take(ali, [{ kind: 'existing', type_id }]);
  assert.equal((await get()).status, 'available');
  await take(ali, [{ kind: 'existing', type_id }]);
  assert.deepEqual([(await get()).status, (await get()).unseen_note], ['out', 'Takımda eksik: PH2 ucu']);
  await back([null, null]);
  assert.equal((await get()).unseen_note, 'Takımda eksik: PH2 ucu', 'temiz bırakma uyarıyı kapatmaz');

  await take(ali, [{ kind: 'existing', type_id }, { kind: 'existing', type_id }]);
  assert.equal((await boss.db.rpc('restore_tool', { p_tool_id: half.tool_id })).error, null);
  assert.deepEqual([(await get()).status, (await get()).holder_name, (await get()).unseen_note],
    ['out', 'ali', null], 'uyarı kapanınca alet alanın üstünden düşmez');
});

test('biten malzeme listeden kalkar, Alınacaklar listesine yazılır, yenisi aynı kayda döner', async () => {
  const n = name('Koli bandı');
  await take(ali, [{ kind: 'new_type', name: n, category: 'Sarf malzeme' }]);
  const [u] = await units(ali, n);
  const finish = async (who: User) =>
    (await who.db.rpc('finish_tool', { p_tool_id: u.tool_id })).error?.message;
  const settle = async (who: User, p_bought: boolean) =>
    (await who.db.rpc('settle_finished', { p_tool_id: u.tool_id, p_bought })).error?.message;
  const list = async () => (await boss.db.from('shopping_list').select('*').eq('name', n)).data!;

  assert.equal(await finish(veli), 'not_yours');
  assert.equal(await finish(ali), undefined);
  assert.equal(await finish(ali), 'type_gone', 'ikinci kez bitmez');
  assert.deepEqual(await units(boss, n), []);
  assert.deepEqual((await list()).map((r) => [r.tool_id, r.finished_by]), [[u.tool_id, 'ali']]);
  assert.equal(sql(`select end_reason from public.loans where tool_id = '${u.tool_id}'`), 'finished');

  assert.equal(await settle(ali, true), 'not_manager');
  assert.equal(await settle(boss, true), undefined);
  assert.equal(await settle(boss, true), 'type_gone');
  assert.deepEqual(await list(), []);
  assert.deepEqual((await units(ali, n)).map((x) => [x.tool_id, x.status]), [[u.tool_id, 'available']]);

  // "Alındı" denmeden fotoğraflanan yenisi de aynı kayda döner; tanıma onu listede bulur.
  assert.equal(await finish(veli), undefined, 'atölyede duran malzemeye herkes bitti diyebilir');
  reply = answer([]);
  await ali.db.functions.invoke('recognize',
    { body: { base64: JPEG.toString('base64'), width: 1000, height: 600 } });
  assert.ok(JSON.stringify(lastRequest).includes(n));
  assert.equal((await take(ali, [{ kind: 'new_type', name: n, category: 'Diğer' }])).error, null);
  assert.deepEqual((await units(ali, n)).map((x) => [x.tool_id, x.status, x.category]),
    [[u.tool_id, 'out', 'Sarf malzeme']]);
  assert.deepEqual(await list(), []);

  // Alınmayacak olan listeden düşer ve geri gelmez.
  assert.equal(await finish(boss), undefined, 'sorumlu başkasının üstündekine de bitti diyebilir');
  assert.equal(await settle(boss, false), undefined);
  assert.deepEqual([await list(), await units(boss, n)], [[], []]);
  const { data: log } = await boss.db.from('tool_events').select('kind, note').eq('tool_id', u.tool_id).order('id');
  assert.deepEqual(log!.map((e) => e.kind + (e.note ? `:${e.note}` : '')), [
    'added', 'taken', 'removed:Bitti', 'restored', 'removed:Bitti', 'restored', 'taken', 'removed:Bitti',
    'removed',
  ]);
});

test('tanıma: listedeki ölçü okunandan farklıysa emin olunmaz', async () => {
  const n = name('Torx');
  await take(ali, ['T9', 'T10', '1/2'].map((size) => ({ kind: 'new_type', name: n, size, category: 'Anahtar' })));
  const { data: types } = await ali.db.from('tool_types').select('id, size').eq('name', n);
  const id = (size: string) => types!.find((t) => t.size === size)!.id;
  const base = { name: 'Torx', category: 'Anahtar', sure: true, x1: 1, y1: 1, x2: 90, y2: 90 };
  reply = () => {
    // Aynı adlıların sırası belirsizdir; numara, giden listeden okunur.
    const list: string = lastRequest.messages[0].content[1].text;
    const list_no = Number(list.split('\n').find((l) => l.includes(`${n} | T9 |`))!.split('.')[0]);
    return answer(['T10', 'T25', 'T9 x 60', null].map((size) => ({ ...base, list_no, size })))();
  };
  const { data } = await ali.db.functions.invoke('recognize',
    { body: { base64: JPEG.toString('base64'), width: 1000, height: 600 } });
  assert.deepEqual(data.tools.map((t: any) => [t.name, t.size, t.typeId, t.sure]), [
    [n, 'T10', id('T10'), false], [n, 'T25', null, false], [n, 'T9', id('T9'), true], [n, 'T9', id('T9'), true],
  ]);
});

test('tanıma sınırı aynı anda gelen isteklerle aşılamaz', async () => {
  reply = answer([]);
  let asked = 0;
  const count = () => { asked++; };
  claude.on('request', count);
  const body = { base64: JPEG.toString('base64'), width: 1000, height: 600 };
  const burst = async (u: User, n: number) => {
    const all = await Promise.all(Array.from({ length: n }, async () => {
      const { error } = await u.db.functions.invoke('recognize', { body });
      return error ? (await error.context.json()).error : 'ok';
    }));
    return { ok: all.filter((r) => r === 'ok').length, rest: [...new Set(all.filter((r) => r !== 'ok'))] };
  };
  sql(`insert into public.recognitions (user_id, workshop_id, kind)
       select id, workshop_id, 'take' from public.profiles, generate_series(1, 75) where id = '${veli.id}'`);
  assert.deepEqual(await burst(veli, 15), { ok: 5, rest: ['daily_limit'] });

  // Aylık sınır atölyenindir; dolunca başkası da soramaz.
  const month = Number(sql(`select count(*) from public.recognitions where workshop_id =
    (select workshop_id from public.profiles where id = '${ali.id}')`));
  sql(`update public.workshops set monthly_photos = ${month + 2}
       where id = (select workshop_id from public.profiles where id = '${ali.id}')`);
  assert.deepEqual(await burst(ali, 6), { ok: 2, rest: ['monthly_limit'] });
  claude.off('request', count);
  assert.equal(asked, 7, 'reddedilen istek Claude\'a gitmez');
  sql('update public.workshops set monthly_photos = 1500');
});

test('geçmişte alırken de bırakırken de fotoğrafın tamamı durur', async () => {
  const n = name('Gönye');
  const [tam, kesik, donus] = [await photo(ali), await photo(ali), await photo(ali)];
  const { error } = await ali.db.rpc('take_tools', { p_photo_path: tam, p_due_at: soon(),
    p_items: [{ kind: 'new_type', name: n, category: 'Ölçüm', photo_path: kesik }] });
  assert.equal(error, null);
  const [u] = await units(ali, n);
  assert.equal(u.photo_path, kesik);
  await ali.db.rpc('return_tools', { p_loan_ids: [u.loan_id], p_photo_path: donus });
  const { data } = await ali.db.from('tool_events').select('kind, photo_path')
    .eq('tool_id', u.tool_id).in('kind', ['taken', 'returned']).order('id');
  assert.deepEqual(data, [
    { kind: 'taken', photo_path: tam }, { kind: 'returned', photo_path: donus }]);
});

test('ana fotoğraf en son çekilenden yenilenir, parça yoksa eskisi kalır', async () => {
  const n = name('Rende');
  const [ilk, ikinci, son] = [await photo(ali), await photo(ali), await photo(ali)];
  const main = async () => (await units(ali, n))[0].photo_path;
  const back = async (crop: string | null) => {
    const loan = (await units(ali, n))[0].loan_id;
    return ali.db.rpc('return_tools', { p_loan_ids: [loan], p_photo_path: await photo(ali),
      p_check_id: null, ...(crop && { p_crops: { [loan]: crop } }) });
  };
  await take(ali, [{ kind: 'new_type', name: n, category: 'Kesim', photo_path: ilk }]);
  assert.equal(await main(), ilk);
  assert.equal((await back(null)).error, null);
  assert.equal(await main(), ilk);
  const type_id = (await units(ali, n))[0].type_id;
  await take(ali, [{ kind: 'existing', type_id, photo_path: ikinci }]);
  assert.equal(await main(), ikinci);
  assert.equal((await back(await photo(veli))).error?.message, 'photo_missing');
  assert.equal((await back(son)).error, null);
  assert.equal(await main(), son);
});

test('rol, hesap ve şifre yalnızca atölye sahibinde; sorumlu yalnızca kullanıcı davet eder', async () => {
  const admins = async () => (await boss.db.from('profiles').select('id').eq('is_admin', true)).data;
  assert.deepEqual(await admins(), [{ id: boss.id }]); // Atölyeyi açan, sahibi olur.

  const email = `usta-${run}@example.com`;
  const { data: code } = await boss.db.rpc('create_invite',
    { p_email: email, p_full_name: 'İkinci Sorumlu', p_role: 'manager' });
  const usta = await join(email, code);
  assert.deepEqual(await admins(), [{ id: boss.id }]);

  const set = async (by: User, id: string, role: string, active: boolean) =>
    (await by.db.rpc('set_member', { p_user_id: id, p_role: role, p_active: active })).error?.message;
  for (const target of [boss, ali]) {
    const reset = await usta.db.functions.invoke('reset-password', { body: { userId: target.id } });
    assert.equal(reset.error.context.status, 403);
    assert.equal(await set(usta, target.id, 'member', false), 'not_admin');
  }
  assert.equal(await set(usta, boss.id, 'member', true), 'not_admin');
  assert.equal(await set(usta, ali.id, 'manager', true), 'not_admin');
  const invite = async (role: string) => (await usta.db.rpc('create_invite',
    { p_email: `yeni-${run}@example.com`, p_full_name: 'Yeni', p_role: role })).error?.message;
  assert.equal(await invite('manager'), 'not_admin');
  assert.equal(await invite('member'), undefined);

  // Sorumlu davetinin kodunu başka sorumlu göremez, davete dokunamaz.
  const gizli = { p_email: `gizli-${run}@example.com`, p_full_name: 'Gizli', p_role: 'manager' };
  assert.equal((await boss.db.rpc('create_invite', gizli)).error, null);
  const sees = async (u: User) => (await u.db.from('invites').select('code').eq('email', gizli.p_email)).data!.length;
  assert.deepEqual([await sees(usta), await sees(boss)], [0, 1]);
  assert.equal((await usta.db.rpc('create_invite', { ...gizli, p_role: 'member' })).error?.message, 'not_admin');
  await usta.db.rpc('cancel_invite', { p_email: gizli.p_email });
  assert.equal(await sees(boss), 1);
  assert.ok((await usta.db.from('profiles').update({ is_admin: true }).eq('id', usta.id)).error);

  assert.equal(await set(boss, usta.id, 'manager', false), undefined);
  assert.equal(await set(boss, usta.id, 'manager', true), undefined);
});

test('kapatılan hesap hiçbir şey göremez, geçici şifre çalışır', async () => {
  const denied = await ali.db.functions.invoke('reset-password', { body: { userId: boss.id } });
  assert.equal(denied.error.context.status, 403);
  const { data } = await boss.db.functions.invoke('reset-password', { body: { userId: veli.id } });
  const login = await anon().auth.signInWithPassword({ email: veli.email, password: data.password });
  assert.equal(login.error, null);

  const set = (id: string, active: boolean) =>
    boss.db.rpc('set_member', { p_user_id: id, p_role: 'member', p_active: active });
  assert.equal((await set(boss.id, false)).error?.message, 'cannot_change_self');
  assert.equal((await set(veli.id, false)).error?.message, 'member_has_tools');
  const { data: open } = await veli.db.from('loans').select('id')
    .eq('user_id', veli.id).is('ended_at', null);
  await boss.db.rpc('return_tools',
    { p_loan_ids: open!.map((l) => l.id), p_photo_path: await photo(boss) });
  assert.equal((await set(veli.id, false)).error, null);
  assert.deepEqual((await veli.db.from('tool_overview').select('*')).data, []);
  assert.equal((await veli.db.rpc('take_tools',
    { p_photo_path: 'x', p_due_at: soon(), p_items: [] })).error?.message, 'not_member');
});

test('atölyeler birbirini görmez, birbirinin kaydına dokunamaz', async () => {
  const n = name('Ortak pense');
  const [bizimFoto, disarida, rafta] = [await photo(ali), name('Dışarıdaki'), name('Raftaki')];
  await ali.db.rpc('take_tools', {
    p_photo_path: bizimFoto, p_due_at: soon(),
    p_items: [n, disarida, rafta].map((x) => ({ kind: 'new_type', name: x, category: 'Pense' })),
  });
  const raf = (await units(ali, rafta))[0];
  await ali.db.rpc('return_tools', { p_loan_ids: [raf.loan_id], p_photo_path: await photo(ali) });
  const dis = (await units(ali, disarida))[0];
  const ayni = (await units(ali, n))[0];
  const bekleyen = `bekleyen-${run}@example.com`;
  const bizimKod = (await boss.db.rpc('create_invite',
    { p_email: bekleyen, p_full_name: 'Bekleyen', p_role: 'member' })).data;

  const komsu = await openWorkshop(`komsu-${run}@example.com`, `Komşu ${run}`);
  const TABLES = ['workshops', 'profiles', 'invites', 'tool_types', 'tools', 'recognitions',
    'checkouts', 'loans', 'tool_events', 'tool_overview'];
  const own: Record<string, number> = { workshops: 1, profiles: 1 };
  for (const table of TABLES) {
    const { data, error } = await komsu.db.from(table).select('*');
    assert.equal(error, null, table);
    assert.equal(data!.length, own[table] ?? 0, `${table}: komşu yalnızca kendini görmeli`);
  }
  assert.deepEqual((await komsu.db.from('workshops').select('name')).data, [{ name: `Komşu ${run}` }]);

  // Komşu atölyenin sahibi, bizim kayıtların kimliklerini bilse bile hiçbir işlem yapamaz.
  const before = sql(`select md5(string_agg(t::text, '' order by t.id)) from public.tools t`)
    + sql(`select md5(string_agg(l::text, '' order by l.id)) from public.loans l`)
    + sql(`select md5(string_agg(p::text, '' order by p.id)) from public.profiles p`)
    + sql(`select md5(string_agg(y::text, '' order by y.id)) from public.tool_types y`);
  const foto = await photo(komsu);
  const al = (item: object) => ['take_tools', { p_photo_path: foto, p_due_at: soon(), p_items: [item] }];
  const calls: [string, object, string][] = [
    [...al({ kind: 'existing', type_id: raf.type_id }), 'none_available'],
    [...al({ kind: 'new_unit', type_id: raf.type_id }), 'type_gone'],
    [...al({ kind: 'transfer', tool_id: dis.tool_id }), 'type_gone'],
    ['take_tools', { p_photo_path: bizimFoto, p_due_at: soon(),
      p_items: [{ kind: 'new_type', name: 'X alet', category: 'Pense' }] }, 'photo_missing'],
    ['return_tools', { p_loan_ids: [dis.loan_id], p_photo_path: foto }, 'loan_gone'],
    ['extend_loan', { p_loan_id: dis.loan_id, p_due_at: soon(5) }, 'loan_gone'],
    ['report_tool', { p_tool_id: dis.tool_id, p_status: 'lost', p_note: '' }, 'type_gone'],
    ['restore_tool', { p_tool_id: raf.tool_id }, 'type_gone'],
    ['remove_tool', { p_tool_id: raf.tool_id }, 'tool_is_out'],
    ['update_tool_type', { p_type_id: raf.type_id, p_name: 'Çalındı', p_size: null, p_category: 'Pense' }, 'type_gone'],
    ['merge_tool_types', { p_from: raf.type_id, p_into: dis.type_id }, 'type_gone'],
    ['set_member', { p_user_id: ali.id, p_role: 'manager', p_active: true }, 'not_found'],
    ['set_member', { p_user_id: ali.id, p_role: 'member', p_active: false }, 'not_found'],
  ] as [string, object, string][];
  for (const [rpc, args, expected] of calls) {
    const { error } = await komsu.db.rpc(rpc, args);
    assert.equal(error?.message, expected, `${rpc} ${JSON.stringify(args)}`);
    // Hata ayrıntısından da ad sızmamalı.
    assert.ok(!JSON.stringify(error).includes(run), rpc);
  }
  assert.equal((await komsu.db.rpc('cancel_invite', { p_email: bekleyen })).error, null);
  const after = sql(`select md5(string_agg(t::text, '' order by t.id)) from public.tools t`)
    + sql(`select md5(string_agg(l::text, '' order by l.id)) from public.loans l`)
    + sql(`select md5(string_agg(p::text, '' order by p.id)) from public.profiles p`)
    + sql(`select md5(string_agg(y::text, '' order by y.id)) from public.tool_types y`);
  assert.equal(after, before);

  // Fotoğraflar.
  assert.ok((await komsu.db.storage.from('photos').download(bizimFoto)).error);
  assert.ok((await komsu.db.storage.from('photos').createSignedUrl(bizimFoto, 60)).error);
  assert.deepEqual((await komsu.db.storage.from('photos').list(ali.id)).data, []);
  assert.equal((await boss.db.storage.from('photos').createSignedUrl(bizimFoto, 60)).error, null);

  // Fonksiyonlar servis yetkisiyle çalışır; süzgeç onlarda da olmalı.
  const body = { base64: JPEG.toString('base64'), width: 1000, height: 600 };
  reply = answer([]);
  assert.equal((await komsu.db.functions.invoke('recognize', { body })).error, null);
  assert.ok(!JSON.stringify(lastRequest).includes(run), 'başka atölyenin alet listesi gitmemeli');
  const check = await komsu.db.functions.invoke('check-return', { body: { ...body, loanIds: [dis.loan_id] } });
  assert.deepEqual([check.error.context.status, await check.error.context.json()], [409, { error: 'loan_gone' }]);
  const reset = await komsu.db.functions.invoke('reset-password', { body: { userId: ali.id } });
  assert.deepEqual(await reset.error.context.json(), { error: 'not_found' });
  assert.equal((await anon().auth.signInWithPassword({ email: ali.email, password: 'atolye-1234' })).error, null);
  assert.equal((await komsu.db.rpc('create_login_code', { p_user_id: ali.id })).error?.message, 'not_found');

  // Aynı alet adı ve aynı davetli iki atölyede ayrı ayrı durur.
  assert.equal((await take(komsu, [{ kind: 'new_type', name: n, category: 'Pense' }])).error, null);
  assert.notEqual((await units(komsu, n))[0].type_id, ayni.type_id);
  assert.equal((await units(ali, n)).length, 1);
  const onlarinKod = (await komsu.db.rpc('create_invite',
    { p_email: bekleyen, p_full_name: 'Komşunun Davetlisi', p_role: 'member' })).data;
  assert.notEqual(onlarinKod, bizimKod);
  const gelen = await join(bekleyen, bizimKod);
  assert.equal((await gelen.db.from('workshops').select('name')).data![0].name, `Atölye ${run}`);

  // Bir kural unutulsa bile veritabanı iki atölyeyi birbirine bağlamaz.
  assert.throws(() => sql(`insert into public.loans (workshop_id, checkout_id, tool_id, user_id, due_at)
    select k.workshop_id, c.id, '${raf.tool_id}', k.id, now() + interval '1 hour'
      from public.profiles k join public.checkouts c on c.user_id = k.id where k.id = '${komsu.id}' limit 1`),
  /loans_tool_id_fkey/);
});

test('atölye açma kapalıyken davetsiz açılmaz, açıkken açan kişi sahibi olur', async () => {
  const open = (who: string) => anon().auth.signUp({
    email: `${who}-${run}@example.com`, password: 'atolye-1234',
    options: { data: { workshop_name: '  Demir Atölyesi ', full_name: 'Kurucu Kişi' } },
  });
  assert.equal((await anon().rpc('workshop_signup_open')).data, false);
  assert.ok((await open('kapali')).error);
  assert.ok((await boss.db.from('app_settings').select('*')).error);
  sql('update public.app_settings set signup_open = true');
  try {
    assert.equal((await anon().rpc('workshop_signup_open')).data, true);
    const { data, error } = await open('kurucu');
    assert.equal(error, null);
    const db = anon();
    await db.auth.signInWithPassword({ email: `kurucu-${run}@example.com`, password: 'atolye-1234' });
    const me = await db.from('profiles')
      .select('full_name, role, is_admin, workshop:workshops(name)').eq('id', data.user!.id).single();
    assert.deepEqual(me.data, {
      full_name: 'Kurucu Kişi', role: 'manager', is_admin: true, workshop: { name: 'Demir Atölyesi' },
    });
  } finally {
    sql('update public.app_settings set signup_open = false');
  }

  const rename = async (u: User, to: string) => (await u.db.rpc('rename_workshop', { p_name: to })).error?.message;
  assert.equal(await rename(ali, 'Olmaz'), 'not_admin');
  assert.equal(await rename(boss, ' '), 'name_invalid');
  assert.equal(await rename(boss, ` Yeni ${run} `), undefined);
  assert.equal((await ali.db.from('workshops').select('name')).data![0].name, `Yeni ${run}`);
  assert.equal(sql(`select count(*) from public.workshops where name = 'Yeni ${run}'`), '1');
});

// ------------------------------------------------- sağlamlık: yarış, yetki, sınırlar, fotoğraf

/** Bir işlemi kişinin yetkisiyle yapar ve sonucu yazmadan önce bekletir; yarışı şansa bırakmaz. */
function hold(u: User, query: string, seconds: number): Promise<void> {
  const child = spawn('psql', [status.DB_URL, '-v', 'ON_ERROR_STOP=1', '-qtAc', `begin;
    select set_config('request.jwt.claims', '{"sub":"${u.id}","role":"authenticated"}', true);
    set local role authenticated; ${query}; select pg_sleep(${seconds}); commit;`], { stdio: 'ignore' });
  return new Promise((done, fail) => child.on('exit', (c) => (c === 0 ? done() : fail(new Error(query)))));
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const worker = async (who: string) => join(`${who}-${run}@example.com`, (await boss.db.rpc('create_invite',
  { p_email: `${who}-${run}@example.com`, p_full_name: who, p_role: 'member' })).data);

test('aynı atölyede aynı anda yapılan işlemler birbirini kilitlemez', async () => {
  const can = await worker('can');
  const names = Array.from({ length: 12 }, (_, i) => name(`Çapraz ${i}`));
  for (let i = 0; i < 6; i++) {
    const both = await Promise.all([[ali, names], [can, [...names].reverse()]].map(([u, list]) =>
      take(u as User, (list as string[]).map((n) => ({ kind: 'new_type', name: n, category: 'Diğer' })))));
    assert.deepEqual(both.map((r) => r.error), [null, null]);
  }
  const n = name('Elden ele');
  await take(ali, [{ kind: 'new_type', name: n, category: 'Diğer' }]);
  for (let i = 0; i < 25; i++) {
    const [u] = await units(ali, n);
    const [holder, other] = u.holder_id === ali.id ? [ali, can] : [can, ali];
    const [mine, theirs] = [await photo(holder), await photo(other)];
    const [back, over] = await Promise.all([
      holder.db.rpc('return_tools', { p_loan_ids: [u.loan_id], p_photo_path: mine }),
      other.db.rpc('take_tools', { p_photo_path: theirs, p_due_at: soon(), p_items: [{ kind: 'transfer', tool_id: u.tool_id }] }),
    ]);
    assert.equal(over.error, null);
    assert.ok([undefined, 'loan_gone'].includes(back.error?.message), back.error?.message);
  }
});

test('alet alınırken hesap kapatılamaz, Özet yazanı beklemez', async () => {
  const usta = await worker('yaris');
  const taking = hold(usta, `select public.take_tools('${await photo(usta)}', now() + interval '1 day',
    '[{"kind":"new_type","name":"${name('Yarış')}"}]')`, 2);
  await wait(700);
  const t = Date.now();
  assert.equal((await boss.db.rpc('workshop_summary', { p_days: 30 })).error, null);
  assert.ok(Date.now() - t < 900, 'Özet beklememeli');
  assert.equal((await boss.db.rpc('set_member', { p_user_id: usta.id, p_role: 'member', p_active: false })).error?.message,
    'member_has_tools');
  await taking;

  // Tersi: beklerken hesabı kapanan kişi alamaz.
  await usta.db.rpc('return_tools',
    { p_loan_ids: [(await units(boss, name('Yarış')))[0].loan_id], p_photo_path: await photo(usta) });
  const path = await photo(usta);
  const closing = hold(boss, `select public.set_member('${usta.id}', 'member', false)`, 1);
  await wait(500);
  const late = await usta.db.rpc('take_tools',
    { p_photo_path: path, p_due_at: soon(), p_items: [{ kind: 'new_type', name: name('Geç'), category: 'Diğer' }] });
  assert.equal(late.error?.message, 'not_member');
  await closing;
});

test('kullanıcı yalnızca biten malzemeye Bitti diyebilir', async () => {
  const n = name('Akülü matkap');
  await take(ali, [{ kind: 'new_type', name: n, category: 'Elektrikli alet' }]);
  const [u] = await units(ali, n);
  assert.equal((await ali.db.rpc('finish_tool', { p_tool_id: u.tool_id })).error?.message, 'not_manager');
  assert.equal((await units(ali, n)).length, 1);
  assert.equal((await boss.db.rpc('finish_tool', { p_tool_id: u.tool_id })).error, null);
});

test('liste dolunca kaldırılan alet yer açar, listedeki ada bir tane daha eklenir', async () => {
  const usta = await openWorkshop(`dolu-${run}@example.com`, `Dolu ${run}`);
  sql(`with ws as (select workshop_id as id from public.profiles where id = '${usta.id}'),
    ty as (insert into public.tool_types (workshop_id, name) select id, 'Alet ' || i from ws, generate_series(1, 1000) i
           returning id, workshop_id)
    insert into public.tools (workshop_id, type_id, unit_no) select workshop_id, id, 1 from ty`);
  const add = async (n: string) =>
    (await take(usta, [{ kind: 'new_type', name: n, category: 'Diğer' }])).error?.message;
  assert.equal(await add('Yeni gelen'), 'list_full');
  assert.equal(await add('alet 7'), undefined);
  assert.equal((await units(usta, 'Alet 7')).length, 2);
  const [eski] = await units(usta, 'Alet 9');
  assert.equal((await usta.db.rpc('remove_tool', { p_tool_id: eski.tool_id })).error, null);
  assert.equal(await add('Yeni gelen'), undefined);
  assert.equal(await add('Alet 9'), 'list_full');
});

test('özet: kaldırılan tanenin alınışı, duran taneyi kullanılıyor göstermez', async () => {
  const usta = await openWorkshop(`raftaki-${run}@example.com`, `Raftaki ${run}`);
  await take(usta, [{ kind: 'new_type', name: 'Mengene', category: 'Diğer' }, { kind: 'new_type', name: 'Mengene', category: 'Diğer' }]);
  const [bir, iki] = await units(usta, 'Mengene');
  await usta.db.rpc('return_tools', { p_loan_ids: [bir.loan_id, iki.loan_id], p_photo_path: await photo(usta) });
  sql(`update public.loans set taken_at = now() - interval '100 days', ended_at = now() - interval '99 days',
         due_at = now() - interval '99 days' where id = '${bir.loan_id}'`);
  await usta.db.rpc('remove_tool', { p_tool_id: iki.tool_id });
  const { data } = await usta.db.rpc('workshop_summary', { p_days: 30 });
  assert.deepEqual(data.idle.map((i: any) => i.name), ['Mengene']);
});

test('oturum açılamazsa kod geri verilir, aynı kod yeniden geçer', async () => {
  // Supabase'in giriş sınırı dolmuş gibi: yalnızca /verify reddedilir.
  let refuse = true;
  const gate = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    if (refuse && req.url!.startsWith('/auth/v1/verify')) {
      res.writeHead(429, { 'content-type': 'application/json' });
      res.end('{"code":"over_request_rate_limit","message":"Request rate limit reached"}');
      return;
    }
    const { host, connection, 'content-length': _, ...headers } = req.headers;
    const r = await fetch(URL + req.url, {
      method: req.method, headers: headers as any, body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' });
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>((r) => gate.listen(0, '127.0.0.1', r));
  const child = spawn('npx', ['deno', 'run', '--allow-env', '--allow-net', '--allow-read',
    '--config', 'supabase/functions/deno.json', 'supabase/functions/enter/index.ts'], {
    stdio: 'ignore', detached: true,
    env: {
      ...process.env, DENO_SERVE_ADDRESS: 'tcp:127.0.0.1:8815',
      SUPABASE_URL: `http://127.0.0.1:${(gate.address() as AddressInfo).port}`,
      SUPABASE_SECRET_KEYS: JSON.stringify({ default: status.SECRET_KEY }),
      NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost',
    },
  });
  try {
    const go = async (code: string) => {
      const r = await fetch('http://127.0.0.1:8815/', { method: 'POST', body: JSON.stringify({ code }) });
      return r.json();
    };
    for (let i = 0; i < 100 && !await fetch('http://127.0.0.1:8815/', { method: 'OPTIONS' }).then((r) => r.ok, () => false); i++) await wait(200);
    const tryTwice = async (code: string) => {
      refuse = true;
      assert.deepEqual(await go(code), { error: 'unknown' });
      refuse = false;
      assert.ok((await go(code)).access_token);
      assert.deepEqual(await go(code), { error: 'code_used' });
    };
    await tryTwice((await boss.db.rpc('create_invite', { p_email: null, p_full_name: 'Sırada', p_role: 'member' })).data);
    const id = sql(`select id from public.profiles where full_name = 'Sırada'`);
    await tryTwice((await boss.db.rpc('create_login_code', { p_user_id: id })).data);
    assert.equal(sql(`select count(*) from public.profiles where full_name = 'Sırada'`), '1');
  } finally {
    process.kill(-child.pid!);
    gate.close();
  }
});

test('eski telefonda konan şifre, yeni giriş kodundan sonra geçmez', async () => {
  const eski = (await enter((await boss.db.rpc('create_invite',
    { p_email: null, p_full_name: 'Telefonu Çalınan', p_role: 'member' })).data)) as User;
  assert.equal((await eski.db.auth.updateUser({ password: 'calinti-1234' })).error, null);
  const again = () => anon().auth.signInWithPassword({ email: eski.email, password: 'calinti-1234' });
  assert.equal((await again()).error, null);
  const yeni = await enter((await boss.db.rpc('create_login_code', { p_user_id: eski.id })).data);
  assert.equal(typeof yeni, 'object');
  assert.equal((await again()).error?.code, 'invalid_credentials');
  assert.equal((await (yeni as User).db.auth.refreshSession()).error, null);

  // E-postayla giren kişinin kendi şifresi yerinde kalır.
  const sifreli = await worker('sifreli');
  await enter((await boss.db.rpc('create_login_code', { p_user_id: sifreli.id })).data);
  assert.equal((await anon().auth.signInWithPassword({ email: sifreli.email, password: 'atolye-1234' })).error, null);
});

test('kullanılmayan fotoğraflar listelenir, görünen hiçbir fotoğraf o listeye girmez', async () => {
  const usta = await openWorkshop(`fotografci-${run}@example.com`, `Fotoğrafçı ${run}`);
  const both = async () => {
    const path = await photo(usta);
    await usta.db.storage.from('photos').upload(path.replace('.jpg', '-tam.jpg'), JPEG, { contentType: 'image/jpeg' });
    return path;
  };
  const [al, ilk, birak, son, yarim, taze] = [await both(), await both(), await both(), await both(), await both(), await both()];
  await usta.db.rpc('take_tools', { p_photo_path: al, p_due_at: soon(),
    p_items: [{ kind: 'new_type', name: 'Kumpas', category: 'Ölçüm', photo_path: ilk }] });
  const orta = await both();
  await usta.db.rpc('return_tools', { p_loan_ids: [(await units(usta, 'Kumpas'))[0].loan_id], p_photo_path: birak,
    p_crops: { [(await units(usta, 'Kumpas'))[0].loan_id]: orta } });
  const [u] = await units(usta, 'Kumpas');
  await usta.db.rpc('take_tools', { p_photo_path: await both(), p_due_at: soon(),
    p_items: [{ kind: 'existing', type_id: u.type_id, photo_path: son }] });
  sql(`update storage.objects set created_at = now() - interval '31 days'
        where name like '${usta.id}/%' and name not like '${taze.replace('.jpg', '')}%'`);
  const list = () => sql(`select x from public.unused_photos(100000) x where x like '${usta.id}/%' order by x`).split('\n');
  const full = (p: string) => p.replace('.jpg', '-tam.jpg');
  // orta: bırakırken kesildi, sonraki alışta yerine yenisi geldi. ilk ise geçmişte ("eklendi") durur.
  assert.deepEqual(list(), [orta, full(orta), yarim, full(yarim)].sort());
  assert.ok((await boss.db.rpc('unused_photos')).error);
});

test('adları şişirilmiş liste isteği sınırsız büyütmez', async () => {
  const usta = await openWorkshop(`sisiren-${run}@example.com`, `Şişiren ${run}`);
  sql(`with ws as (select workshop_id as id from public.profiles where id = '${usta.id}'),
    ty as (insert into public.tool_types (workshop_id, name, size, category)
           select id, rpad(lpad(i::text, 4, '0') || ' ', 80, 'uzun ad '), rpad('ölçü', 40, 'x'), rpad('tür', 40, 'x')
             from ws, generate_series(1, 1000) i returning id, workshop_id)
    insert into public.tools (workshop_id, type_id, unit_no) select workshop_id, id, 1 from ty`);
  reply = answer([{ name: 'x', size: null, category: 'Diğer', list_no: 1, sure: true, x1: 0, y1: 0, x2: 500, y2: 500 }]);
  const { data, error } = await usta.db.functions.invoke('recognize',
    { body: { base64: JPEG.toString('base64'), width: 1000, height: 600 } });
  assert.equal(error, null);
  assert.match(data.tools[0].name, /^0001 uzun ad/);
  const sent = lastRequest.messages[0].content[1].text.length;
  assert.ok(sent > 50_000 && sent < 62_000, String(sent));
});

/** Fonksiyonu çağırır; olmazsa hatanın adını döndürür. */
async function callFn(u: User, fn: string, body: object = {}): Promise<string | undefined> {
  const { error } = await u.db.functions.invoke(fn, { body });
  return error ? (await error.context.json()).error : undefined;
}
const invited = async (by: User, p_full_name: string, p_role = 'member') =>
  (await enter((await by.db.rpc('create_invite', { p_email: null, p_full_name, p_role })).data)) as User;
const hasLogin = (u: User) => sql(`select count(*) from auth.users where id = '${u.id}'`) === '1';
const files = (u: User) => sql(`select coalesce(string_agg(name, ' ' order by name), '') from storage.objects
  where name like '${u.id}/%'`).split(' ').filter(Boolean);
/** Metnin geçtiği tablolar. */
const traces = (text: string) => sql(`select string_agg(relname, ' ') from pg_class
  where relnamespace = 'public'::regnamespace and relkind = 'r' and (xpath('/row/n/text()', query_to_xml(format(
    'select count(*) as n from public.%I t where t::text ilike %L', relname, '%${text}%'), false, true, '')))[1]::text <> '0'`);

test('hesabını silen kişinin girişi, adı ve gereksiz fotoğrafları silinir, alet kaydı kalır', async () => {
  const ad = `Giden Usta ${run}`;
  const usta = await invited(boss, ad);
  const [ilk, kesik, ilkDonus, son, sonDonus, devir, disarida] =
    await Promise.all(Array.from({ length: 7 }, () => photo(usta)));
  await usta.db.storage.from('photos').upload(ilk.replace('.jpg', '-tam.jpg'), JPEG, { contentType: 'image/jpeg' });
  await usta.db.storage.from('photos').upload(sonDonus.replace('.jpg', '-tam.jpg'), JPEG, { contentType: 'image/jpeg' });
  const get = async (p_photo_path: string, item: object) => assert.equal((await usta.db.rpc('take_tools',
    { p_photo_path, p_due_at: soon(), p_items: [item] })).error, null);
  const back = async (by: User, tool: string, p_photo_path: string) => assert.equal((await by.db.rpc('return_tools',
    { p_loan_ids: [(await units(boss, tool))[0].loan_id], p_photo_path })).error, null);
  const [kalan, devredilen, ustunde] = [name('Kalan'), name('Devredilen'), name('Üstünde')];
  await get(ilk, { kind: 'new_type', name: kalan, category: 'Pense', photo_path: kesik });
  await back(usta, kalan, ilkDonus);
  const type_id = (await units(boss, kalan))[0].type_id;
  await get(son, { kind: 'existing', type_id });
  // Kontrolsüz bırakma "görüldü" sayılmaz; son alış da kalır.
  await back(usta, kalan, sonDonus);
  await get(devir, { kind: 'new_type', name: devredilen, category: 'Pense' });
  await take(ali, [{ kind: 'transfer', tool_id: (await units(boss, devredilen))[0].tool_id }]);
  await get(disarida, { kind: 'new_type', name: ustunde, category: 'Pense' });
  const davet = (await boss.db.rpc('create_invite', { p_email: null, p_full_name: 'Bekler', p_role: 'member' })).data;
  assert.deepEqual(traces(ad).split(' ').sort(), ['invites', 'profiles', 'tool_events']);

  assert.throws(() => sql(`delete from auth.users where id = '${usta.id}'`), /delete_person/);
  assert.equal(await callFn({ db: anon(), id: '', email: '' }, 'delete-account'), 'not_member');
  assert.equal(await callFn(usta, 'delete-account'), undefined);
  assert.equal(hasLogin(usta), false);
  assert.ok((await usta.db.auth.refreshSession()).error);
  assert.deepEqual((await usta.db.from('tool_overview').select('*')).data, []);
  // Aleti geri alınana kadar kimde olduğu görünür. Kalan dosyalar: aletin fotoğrafı, son görüldüğü
  // alış ve ondan sonraki bırakış.
  assert.equal((await units(boss, ustunde))[0].holder_name, `${ad} (ayrıldı)`);
  const kept = [kesik, son, sonDonus, sonDonus.replace('.jpg', '-tam.jpg'), disarida].sort();
  assert.deepEqual(files(usta), kept);
  await back(boss, ustunde, await photo(boss));
  sql('select public.finish_deletions()');
  assert.equal(await callFn(boss, 'empty-trash'), undefined);

  assert.equal(traces(ad), '');
  assert.equal(traces(usta.email), '');
  assert.equal(sql('select count(*) from public.trash'), '0');
  assert.deepEqual(files(usta), kept);
  const { data: story } = await boss.db.from('tool_events').select('kind, photo_path, actor:profiles(full_name)')
    .eq('tool_id', (await units(boss, kalan))[0].tool_id).order('id');
  assert.deepEqual(story, [
    ['added', kesik], ['taken', null], ['returned', null], ['taken', son], ['returned', sonDonus],
  ].map(([kind, photo_path]) => ({ kind, photo_path, actor: { full_name: 'Ayrılan kişi' } })));
  assert.equal((await boss.db.from('tool_events').select('note')
    .eq('tool_id', (await units(boss, devredilen))[0].tool_id).eq('kind', 'transferred').single()).data!.note, 'Ayrılan kişi');
  // Yeni fotoğraf çekilince eskiler de gider; silinen hesap yeniden açılamaz, verdiği kod çalışır.
  await take(ali, [{ kind: 'existing', type_id, photo_path: await photo(ali) }]);
  sql('select public.finish_deletions()');
  await callFn(boss, 'empty-trash');
  assert.deepEqual(files(usta), [disarida]);
  assert.ok((await boss.db.rpc('set_member', { p_user_id: usta.id, p_role: 'member', p_active: true })).error);
  assert.equal((await look(davet)).name, 'Bekler');
});

test('kapatılmış hesap da silinir; geri gelmeyen aletin kaydındaki ad 30 günde silinir', async () => {
  const kapali = await invited(boss, `Kapalı ${run}`);
  assert.equal((await boss.db.rpc('set_member', { p_user_id: kapali.id, p_role: 'member', p_active: false })).error, null);
  assert.equal(await callFn(kapali, 'delete-account'), undefined);
  assert.deepEqual([hasLogin(kapali), traces(`Kapalı ${run}`)], [false, '']);

  const giden = await invited(boss, `Getirmeyen ${run}`);
  await take(giden, [{ kind: 'new_type', name: name('Gelmeyen'), category: 'Pense' }]);
  await callFn(giden, 'delete-account');
  sql('select public.finish_deletions()');
  assert.equal((await units(boss, name('Gelmeyen')))[0].holder_name, `Getirmeyen ${run} (ayrıldı)`);
  sql(`update public.profiles set deleted_at = now() - interval '31 days' where id = '${giden.id}'`);
  sql('select public.finish_deletions()');
  assert.equal((await units(boss, name('Gelmeyen')))[0].holder_name, 'Ayrılan kişi');
  assert.equal(files(giden).length, 1); // Aletin son görüldüğü an.
});

test('atölye ancak önerilen kişi kabul edince geçer, yeni sahip e-posta ve şifreyle girer', async () => {
  const sahip = await openWorkshop(`devreden-${run}@example.com`, `Devir ${run}`);
  const [yeni, oteki] = [await invited(sahip, 'Yeni Sahip'), await invited(sahip, 'Öteki')];
  const offer = async (by: User, p_user_id: string | null) =>
    (await by.db.rpc('offer_workshop', { p_user_id })).error?.message;
  const sees = async (u: User) => (await u.db.from('workshop_offers').select('user_id')).data!.length;
  const login = { email: `Yeni-Sahip-${run}@example.com`, password: 'yeni-sahip-1' };

  assert.equal(await callFn(sahip, 'delete-account'), 'owner_first');
  assert.equal(await offer(yeni, oteki.id), 'not_admin');
  assert.equal(await offer(sahip, sahip.id), 'cannot_change_self');
  assert.equal(await offer(sahip, ali.id), 'not_found');
  assert.equal(await callFn(yeni, 'take-over', login), 'offer_gone');
  assert.equal(await offer(sahip, yeni.id), undefined);
  assert.deepEqual([await sees(sahip), await sees(yeni), await sees(oteki), await sees(boss)], [1, 1, 0, 0]);
  assert.equal(await offer(oteki, null), undefined);
  assert.equal(await sees(sahip), 1); // Başkası öneriyi bozamaz.
  assert.equal(await offer(yeni, null), undefined);
  assert.equal(await sees(sahip), 0);

  await offer(sahip, yeni.id);
  sql(`update public.workshop_offers set created_at = now() - interval '15 days' where user_id = '${yeni.id}'`);
  assert.equal(await callFn(yeni, 'take-over', login), 'offer_gone');
  await offer(sahip, yeni.id);
  await sahip.db.rpc('schedule_workshop_deletion', { p_on: true });
  assert.equal(await callFn(yeni, 'take-over', { ...login, email: 'yok' }), 'email_invalid');
  assert.equal(await callFn(yeni, 'take-over', { ...login, password: '1234567' }), 'password_weak');
  assert.equal(await callFn(yeni, 'take-over', { ...login, email: sahip.email }), 'email_taken');
  assert.equal(await callFn(oteki, 'take-over', login), 'offer_gone');
  assert.equal(await callFn(yeni, 'take-over', login), undefined);

  assert.equal(sql(`select string_agg(full_name || ' ' || role || ' ' || is_admin, ', ' order by full_name)
    from public.profiles where workshop_id = (select workshop_id from public.profiles where id = '${yeni.id}')`),
  'Öteki member false, Sorumlu manager false, Yeni Sahip manager true');
  assert.equal((await anon().auth.signInWithPassword(login)).data.user?.id, yeni.id);
  assert.equal((await oteki.db.from('workshops').select('delete_at').single()).data!.delete_at, null);
  // Eski sahip artık sorumludur, hesabını silebilir.
  assert.equal(await callFn(sahip, 'delete-account'), undefined);
  assert.equal(hasLogin(sahip), false);
  assert.equal(sql(`select count(*) from auth.audit_log_entries where payload::text ilike '%${sahip.email}%'`), '0');
});

test('atölye silinince her şeyi gider, komşu atölye etkilenmez', async () => {
  // workshop_id taşıyan yeni tablo eklediysen drop_workshop fonksiyonuna da ekle, sonra bu listeyi güncelle.
  assert.equal(sql(`select string_agg(table_name, ' ' order by table_name) from information_schema.columns c
    join information_schema.tables t using (table_schema, table_name)
    where table_schema = 'public' and column_name = 'workshop_id' and table_type = 'BASE TABLE'`),
  'checkouts count_photos count_places counts invites loans profiles recognitions tool_events tool_types tools workshop_offers');
  const build = async (label: string) => {
    const sahip = await openWorkshop(`${label}-${run}@example.com`, `Silinecek ${label} ${run}`);
    const isci = await invited(sahip, `İşçi ${label} ${run}`);
    assert.equal((await take(isci, [{ kind: 'new_type', name: `Alet ${label} ${run}`, category: 'Pense' }])).error, null);
    await sahip.db.rpc('create_login_code', { p_user_id: isci.id });
    await sahip.db.rpc('create_invite', { p_email: null, p_full_name: `Davetli ${label} ${run}`, p_role: 'member' });
    await sahip.db.rpc('offer_workshop', { p_user_id: isci.id });
    reply = answer([]);
    await isci.db.functions.invoke('recognize',
      { body: { base64: JPEG.toString('base64'), width: 1000, height: 600 } });
    return { sahip, isci, gone: () => [hasLogin(sahip), hasLogin(isci), files(isci).length,
      traces(`${label} ${run}`), traces(`${label}-${run}`), traces(isci.id)] };
  };
  const rows = () => sql(`select count(*) from public.tools`) + sql('select count(*) from public.profiles')
    + sql('select count(*) from public.tool_events') + sql('select count(*) from storage.objects');
  const before = rows();
  const hemen = await build('hemen');
  const ws = `Silinecek hemen ${run}`;
  assert.equal(await callFn(hemen.isci, 'delete-account', { workshop: ws }), 'not_admin');
  assert.equal(await callFn(hemen.sahip, 'delete-account', { workshop: 'Başka ad' }), 'name_mismatch');
  assert.equal(await callFn(hemen.sahip, 'delete-account', { workshop: ` ${ws.toUpperCase()}` }), undefined);
  assert.deepEqual(hemen.gone(), [false, false, 0, '', '', '']);
  assert.deepEqual((await hemen.isci.db.from('profiles').select('id')).data, []);
  assert.equal(rows(), before);

  const sonra = await build('sonra');
  const when = async (u: User) => (await u.db.from('workshops').select('delete_at').single()).data!.delete_at;
  const schedule = async (u: User, p_on: boolean) =>
    (await u.db.rpc('schedule_workshop_deletion', { p_on })).error?.message;
  assert.equal(await schedule(sonra.isci, true), 'not_admin');
  assert.equal(await schedule(sonra.sahip, true), undefined);
  const day = await when(sonra.isci);
  assert.equal(Math.round((new Date(day).getTime() - Date.now()) / 86_400_000), 30);
  await schedule(sonra.sahip, true);
  assert.equal(await when(sonra.sahip), day); // İkinci basış günü ötelemez.
  await schedule(sonra.sahip, false);
  assert.equal(await when(sonra.sahip), null);
  await schedule(sonra.sahip, true);
  sql('select public.finish_deletions()');
  assert.equal(hasLogin(sonra.sahip), true);
  sql(`update public.workshops set delete_at = now() where delete_at is not null`);
  sql('select public.finish_deletions()');
  await callFn(boss, 'empty-trash');
  assert.deepEqual(sonra.gone(), [false, false, 0, '', '', '']);
  assert.equal(rows(), before);
  assert.equal(sql(`select schedule || ' ' || command from cron.job where jobname = 'silmeleri-tamamla'`),
    '17 0 * * * select public.finish_deletions()');
  // Silinecek dosya kaldıysa gece işi sunucuyu çağırır.
  assert.match(sql(`begin;
    update public.app_settings set functions_url = 'http://127.0.0.1:1';
    insert into public.trash values ('photo', 'yok.jpg');
    select public.finish_deletions();
    select url from net.http_request_queue;
    rollback;`), /^http:\/\/127\.0\.0\.1:1\/empty-trash$/m);
});

test('en eski kabul edilen sürüm tek satırdan ayarlanır, giriş yapmadan sorulur', async () => {
  const ask = async () => (await anon().rpc('app_requirements')).data;
  assert.deepEqual(await ask(), { min_version: '0', android_url: null, ios_url: null });
  const store = 'https://play.google.com/store/apps/details?id=ornek';
  sql(`update public.app_settings set min_version = '1.10.2', android_url = '${store}'`);
  try {
    assert.deepEqual(await ask(), { min_version: '1.10.2', android_url: store, ios_url: null });
    // Yanlış yazılan değer herkesi dışarıda bırakmasın.
    for (const wrong of ["min_version = 'son'", "min_version = '1.'", "min_version = ''",
      "android_url = 'market://ornek'"]) {
      assert.throws(() => sql(`update public.app_settings set ${wrong}`), /check constraint/, wrong);
    }
  } finally {
    sql("update public.app_settings set min_version = '0', android_url = null");
  }
});

test('hata kaydı oturumsuz yazılır, kimse okuyamaz, aynı hata tek satırda sayılır, dolmaz', async () => {
  sql('truncate public.app_errors');
  const report = {
    kind: 'render', screen: 'tool/[id]', message: `deneme ${'x'.repeat(500)}`, stack: 'y'.repeat(5000),
    version: '1.0.0', platform: 'android', os: '16', device: 'SM-A155F', user_id: ali.id,
  };
  const send = async (db: SupabaseClient, change = {}) =>
    assert.equal((await db.rpc('report_error', { p_report: { ...report, ...change } })).error, null);
  await send(anon());
  await send(ali.db, { device: 'Pixel 9' });
  await send(ali.db, { version: '1.0.1' });
  await send(anon(), { message: '' });
  await send(anon(), { message: null });
  assert.equal(sql(`select string_agg(concat_ws(' ', version, seen, device, length(message), length(stack)), ', '
    order by version) from public.app_errors`), '1.0.0 2 SM-A155F 300 800, 1.0.1 1 SM-A155F 300 800');
  // Fazladan gönderilen bilgi hiçbir sütuna yazılmaz.
  assert.equal(sql(`select count(*) from public.app_errors e where e::text like '%${ali.id}%'`), '0');
  for (const db of [anon(), ali.db, boss.db]) {
    assert.ok((await db.from('app_errors').select('*')).error);
    assert.ok((await db.from('app_errors').insert({ fingerprint: 'x' })).error);
  }

  sql(`update public.app_errors set day = current_date - 91 where version = '1.0.1'`);
  await send(anon(), { message: 'yeni' });
  assert.equal(sql(`select count(*) from public.app_errors where version = '1.0.1'`), '0');
  sql(`insert into public.app_errors
         (fingerprint, version, platform, kind, screen, message, stack, os, device)
       select n::text, '', '', '', '', '', '', '', '' from generate_series(1, 300) n`);
  await send(anon(), { message: 'sınırdan sonra' });
  await send(anon());
  assert.equal(sql(`select count(*) from public.app_errors where message = 'sınırdan sonra'`), '0');
  assert.equal(sql(`select seen from public.app_errors where version = '1.0.0' and length(message) = 300`), '3');
  sql('truncate public.app_errors');
});

// ------------------------------------------------------------------ sayım

PORTS.count = 8808;

const countStatus = async (u: User) => {
  const { data, error } = await u.db.rpc('count_status', {});
  assert.equal(error, null);
  return data;
};
const COUNT_BODY = { base64: JPEG.toString('base64'), width: 1600, height: 2000 };
type Seen = { type: string; size?: string | null; sure?: boolean; also?: string[] };

/** Sahte cevap: listedeki satırlar "ad | ölçü" ile seçilir. type listede yoksa list_nos boş kalır. */
const sees = (seen: Seen[], stop = 'end_turn') => () => {
  const list: string[] = lastRequest.messages[0].content[1].text.split('\n');
  const no = (row: string) => {
    const line = list.find((l) => l.replace(/^\d+\. /, '').startsWith(`${row} | `));
    return line ? [Number(line.split('.')[0])] : [];
  };
  return answer(seen.map(({ type, size = null, sure = true, also = [] }, i) => ({
    name: type.split(' | ')[0], size, sure, list_nos: [type, ...also].flatMap(no),
    x1: 100 * i, y1: 0, x2: 100 * i + 80, y2: 500,
  })), stop)();
};

/** Bir yeri çekip sayıma ekler; fotoğrafın yerini döndürür. */
async function shootPlace(u: User, count: string, place: string, seen: Seen[]): Promise<string> {
  reply = sees(seen);
  const { data, error } = await u.db.functions.invoke('count', { body: COUNT_BODY });
  assert.equal(error, null);
  assert.equal(data.seen, seen.length);
  const p_photo_path = await photo(u);
  const saved = await u.db.rpc('save_count_photo', {
    p_count_id: count, p_place_id: place, p_photo_path, p_width: 1600, p_height: 2000,
    p_recognition_id: data.recognitionId,
  });
  assert.equal(saved.error, null);
  return p_photo_path;
}

async function countWorkshop(who: string) {
  const u = await openWorkshop(`${who}-${run}@example.com`, `${who} ${run}`);
  const items = [['Pense', null], ['Pense', null], ['Anahtar', '13 mm'], ['Anahtar', '14 mm'], ['Kargaburun', null]]
    .map(([name, size]) => ({ kind: 'new_type', name, size, category: 'Pense' }));
  assert.equal((await take(u, items)).error, null);
  await u.db.rpc('return_tools', {
    p_loan_ids: (await u.db.from('loans').select('id')).data!.map((l) => l.id), p_photo_path: await photo(u),
  });
  assert.equal((await take(u, [{ kind: 'new_type', name: 'Çekiç', category: 'Diğer' }])).error, null);
  const { data } = await u.db.from('tool_types').select('id, name, size');
  const type = (name: string, size: string | null = null) =>
    data!.find((t) => t.name === name && t.size === size)!.id as string;
  return { u, type };
}

test('sayım: fotoğraf listeyle eşleşir, ölçüsü okunmayan sorulur, sonuç kalır', async () => {
  const { u, type } = await countWorkshop('sayim');
  assert.deepEqual(await countStatus(u), { months: 3, places: [], open: null, last: null });
  const place = async (p_name: string, p_place_id?: string) => u.db.rpc('save_count_place', { p_name, p_place_id });
  const { data: count } = await u.db.rpc('start_count', {});
  assert.equal((await u.db.rpc('start_count', {})).data, count, 'süren sayım varken ikincisi başlamaz');
  const pano = (await place('Pano 1')).data;
  const cekmece = (await place('Çekmece 1')).data;
  assert.equal((await place('PANO 1')).error?.message, 'place_exists');
  assert.equal((await place('pano 1', cekmece)).error?.message, 'place_exists');
  assert.equal((await place(' ')).error?.message, 'name_invalid');

  const p1 = await shootPlace(u, count, pano, [
    { type: 'Pense' },
    { type: 'Anahtar | 13 mm' }, // Ölçü okunmadı: model emin olsa da 13 mü 14 mü bilinmez.
    { type: 'Anahtar | 13 mm', size: '14' }, // Okunan ölçü listeden seçilen satırı düzeltir.
    { type: 'Anahtar | 14 mm', size: '19 mm' }, // Listede olmayan ölçü.
    { type: 'Kargaburun', sure: false },
    { type: 'Çekiç' },
    { type: 'Gönye' },
  ]);
  // Kimde olduğu, kaç tane olduğu veya kişi adı sorulana eklenmez.
  const asked = JSON.stringify(lastRequest.messages);
  assert.ok(asked.includes('Anahtar | 13 mm') && !asked.includes('Sorumlu') && !asked.includes(run));
  const items = async (path: string) =>
    (await countStatus(u)).open.photos.find((p: any) => p.photo_path === path).items;
  const [a13, a14] = [type('Anahtar', '13 mm'), type('Anahtar', '14 mm')];
  const summary = (list: any[]) => list.map((i) => [i.typeId, i.open, [...i.options].sort()]);
  assert.deepEqual(summary(await items(p1)), [
    [type('Pense'), false, [type('Pense')]],
    [null, true, [a13, a14].sort()],
    [a14, false, [a14]],
    [null, true, [a14]],
    [null, true, [type('Kargaburun')]],
    [type('Çekiç'), false, [type('Çekiç')]],
    [null, false, []],
  ]);
  assert.deepEqual((await items(p1))[0].box, { x: 0, y: 0, width: 0.05, height: 0.25 });
  assert.equal(sql(`select kind || ':' || output_tokens from public.recognitions where user_id = '${u.id}'`), 'count:5');

  const reject = async (item: number, id: string | null, path = p1) => (await u.db.rpc('answer_count_item',
    { p_photo_path: path, p_item: item, p_type_id: id })).error?.message;
  assert.equal(await reject(1, a13), undefined);
  assert.equal(await reject(4, null), undefined);
  assert.equal(await reject(1, type('Pense')), 'count_gone', 'sorulmayan tür seçilemez');
  assert.equal(await reject(9, a13), 'count_gone');
  assert.equal(await reject(0, null, 'yok'), 'count_gone');
  assert.deepEqual(summary(await items(p1)).slice(1, 5).map(([id, open]) => [id, open]),
    [[a13, false], [a14, false], [null, true], [null, false]]);

  // Cevabı ulaşmayan kayıt yeniden gönderilir: verilen cevaplar silinmez. Yeniden çekilen eskinin yerine geçer.
  const again = sql(`select id from public.recognitions where user_id = '${u.id}'`);
  const save = (path: string, recognition: string, place_ = pano) => u.db.rpc('save_count_photo', {
    p_count_id: count, p_place_id: place_, p_photo_path: path, p_width: 1600, p_height: 2000,
    p_recognition_id: recognition,
  });
  assert.equal((await save(p1, again)).error, null);
  assert.equal((await items(p1))[1].typeId, a13);
  assert.equal((await save(await photo(u), crypto.randomUUID())).error?.message, 'not_found');
  assert.equal((await save(await photo(ali), again)).error?.message, 'photo_missing');
  const p2 = await shootPlace(u, count, pano, [{ type: 'Pense' }]);
  const p3 = await shootPlace(u, count, cekmece, []);
  assert.deepEqual((await countStatus(u)).open.photos.map((p: any) => p.photo_path), [p2, p3]);
  assert.deepEqual((await countStatus(u)).places.map((p: any) => [p.name, p.photo_path]), [['Pano 1', p2], ['Çekmece 1', p3]]);

  // Sayım sürerken iki kayıt birleştirilirse görülen yeni türe geçer.
  await u.db.rpc('set_count_by_hand', { p_count_id: count, p_type_id: type('Pense'), p_units: 1 });
  assert.equal((await u.db.rpc('merge_tool_types', { p_from: type('Pense'), p_into: type('Kargaburun') })).error, null);
  const merged = (await countStatus(u)).open;
  assert.deepEqual([merged.photos[0].items[0].typeId, merged.by_hand],
    [type('Kargaburun'), { [type('Kargaburun')]: 1 }]);

  // Sayım sürerken geri gelen alet ancak bırakma fotoğrafında görüldüyse sayılır.
  assert.deepEqual(merged.moved, []);
  const [cekic] = await units(u, 'Çekiç');
  const check = sql(`insert into public.recognitions (user_id, workshop_id, kind, result)
    select id, workshop_id, 'return', '[{"loan_id": "${cekic.loan_id}", "seen": "yes"}]' from public.profiles
     where id = '${u.id}' returning id`);
  const back = await u.db.rpc('return_tools',
    { p_loan_ids: [cekic.loan_id], p_photo_path: await photo(u), p_check_id: check });
  assert.equal(back.error, null);
  assert.deepEqual((await countStatus(u)).open.moved, [cekic.tool_id]);
  sql(`update public.tool_events set note = 'Fotoğraf kontrol edilmedi'
        where tool_id = '${cekic.tool_id}' and kind = 'returned'`);
  assert.deepEqual((await countStatus(u)).open.moved, []);

  const finish = (p_expected: number, p_seen: number) => u.db.rpc('finish_count', {
    p_count_id: count, p_expected, p_seen, p_unseen: [{ type_id: a14, units: 1 }, { type_id: a13, units: 1, unsure: true }],
  });
  assert.equal((await finish(3, 4)).error?.message, 'items_invalid');
  assert.equal((await finish(6, 4)).error, null);
  assert.equal((await finish(6, 6)).error, null, 'yeniden gönderilen bitirme hata vermez');
  const end = await countStatus(u);
  assert.equal(end.open, null);
  assert.deepEqual([end.last.expected, end.last.seen, end.last.unseen], [6, 4, [
    { type_id: a13, name: 'Anahtar', size: '13 mm', units: 1, unsure: true },
    { type_id: a14, name: 'Anahtar', size: '14 mm', units: 1, unsure: false },
  ]]);
  // Sayım aletlerin durumunu değiştirmez, geçmişlerine yazmaz.
  assert.deepEqual((await units(u, 'Anahtar')).map((x) => x.status), ['available', 'available']);
  assert.equal(sql(`select count(*) from public.tool_events where tool_id =
    (select id from public.tools where type_id = '${a14}') and kind not in ('added', 'taken', 'returned')`), '0');
  assert.equal((await save(await photo(u), again)).error?.message, 'count_gone');
  assert.equal(await reject(0, null, p2), 'count_gone');

  // Yanlışlıkla başlayan sayım silinir, yerler ve son sonuç kalır.
  const { data: next } = await u.db.rpc('start_count', {});
  await shootPlace(u, next, pano, [{ type: 'Anahtar | 14 mm', size: '14' }]);
  assert.equal((await u.db.rpc('remove_count_place', { p_place_id: pano })).error, null);
  assert.deepEqual((await countStatus(u)).open.photos, [], 'kaldırılan yerin fotoğrafı süren sayımdan çıkar');
  assert.equal((await place('Pano 1')).error, null, 'kaldırılan yerin adı yeniden kullanılabilir');
  assert.equal((await u.db.rpc('cancel_count', { p_count_id: next })).error, null);
  const left = await countStatus(u);
  assert.deepEqual([left.open, left.last.seen, left.places.length], [null, 4, 2]);
  assert.equal((await u.db.rpc('set_count_months', { p_months: 12 })).error, null);
  assert.equal((await u.db.rpc('set_count_months', { p_months: 1 })).error?.message, 'items_invalid');
  assert.equal((await countStatus(u)).months, 12);
});

test('sayım: cevap gelmezse kayıt açılmaz, hata anlaşılır döner', async () => {
  const { u } = await countWorkshop('sayimhata');
  const { data: count } = await u.db.rpc('start_count', {});
  const { data: place } = await u.db.rpc('save_count_place', { p_name: 'Raf 1' });
  reply = sees([{ type: 'Pense' }], 'max_tokens');
  const failed = await u.db.functions.invoke('count', { body: COUNT_BODY });
  assert.deepEqual([failed.error.context.status, await failed.error.context.json()], [502, { error: 'no_answer' }]);
  const p_recognition_id = sql(`select id from public.recognitions where user_id = '${u.id}'`);
  const saved = await u.db.rpc('save_count_photo', {
    p_count_id: count, p_place_id: place, p_photo_path: await photo(u), p_width: 3, p_height: 4, p_recognition_id,
  });
  assert.equal(saved.error?.message, 'not_found', 'cevapsız fotoğraf "alet yok" diye yazılmaz');
  const bad = await u.db.functions.invoke('count', { body: { ...COUNT_BODY, width: 3000 } });
  assert.deepEqual(await bad.error.context.json(), { error: 'photo_invalid' });
});

test('sayımı yalnızca sorumlu yapar, komşu atölye göremez ve dokunamaz', async () => {
  const { u, type } = await countWorkshop('sayimyalitim');
  const { data: count } = await u.db.rpc('start_count', {});
  const { data: place } = await u.db.rpc('save_count_place', { p_name: 'Gizli dolap' });
  const path = await shootPlace(u, count, place, [{ type: 'Pense' }]);
  const recognition = sql(`select id from public.recognitions where user_id = '${u.id}'`);
  const calls = (foto: string): [string, object, string | undefined][] => [
    ['save_count_place', { p_name: 'Çalındı', p_place_id: place }, 'not_found'],
    ['remove_count_place', { p_place_id: place }, undefined],
    ['save_count_photo', { p_count_id: count, p_place_id: place, p_photo_path: foto, p_width: 3, p_height: 4,
      p_recognition_id: recognition }, 'count_gone'],
    ['answer_count_item', { p_photo_path: path, p_item: 0, p_type_id: null }, 'count_gone'],
    ['set_count_by_hand', { p_count_id: count, p_type_id: type('Pense'), p_units: 1 }, 'count_gone'],
    ['finish_count', { p_count_id: count, p_expected: 1, p_seen: 1, p_unseen: [] }, 'count_gone'],
    ['cancel_count', { p_count_id: count }, undefined],
  ];
  const all = () => ['counts', 'count_places', 'count_photos']
    .map((t) => sql(`select md5(string_agg(t::text, '' order by t::text)) from public.${t} t`)).join();
  const before = all();

  // boss başka bir atölyenin sahibi, ali aynı atölyenin sorumlu olmayan üyesi gibidir: ikisi de geçemez.
  for (const [rpc, args, expected] of calls(await photo(boss))) {
    assert.equal((await boss.db.rpc(rpc, args)).error?.message, expected, rpc);
  }
  for (const [rpc, args] of [...calls(await photo(ali)), ['count_status', {}], ['start_count', {}],
    ['set_count_months', { p_months: 12 }]] as [string, object][]) {
    assert.equal((await ali.db.rpc(rpc, args)).error?.message, 'not_manager', rpc);
  }
  assert.equal(all(), before);
  const theirs = await countStatus(boss);
  assert.deepEqual([theirs.open, theirs.last, theirs.places], [null, null, []]);
  const refused = await ali.db.functions.invoke('count', { body: COUNT_BODY });
  assert.deepEqual([refused.error.context.status, await refused.error.context.json()], [403, { error: 'not_manager' }]);

  // Komşunun kendi sayımına bizim türümüz, yerimiz veya tanıma kaydımız giremez.
  const { data: own } = await boss.db.rpc('start_count', {});
  const { data: ownPlace } = await boss.db.rpc('save_count_place', { p_name: 'Bizim pano' });
  const mix = async (rpc: string, args: object) => (await boss.db.rpc(rpc, args)).error?.message;
  const row = { p_count_id: own, p_photo_path: await photo(boss), p_width: 3, p_height: 4, p_recognition_id: recognition };
  assert.equal(await mix('save_count_photo', { ...row, p_place_id: place }), 'not_found');
  assert.equal(await mix('save_count_photo', { ...row, p_place_id: ownPlace }), 'not_found');
  assert.equal(await mix('set_count_by_hand', { p_count_id: own, p_type_id: type('Pense'), p_units: 1 }), 'type_gone');
  await shootPlace(boss, own, ownPlace, []);
  assert.equal(await mix('finish_count', { p_count_id: own, p_expected: 1, p_seen: 0,
    p_unseen: [{ type_id: type('Pense'), units: 1 }] }), undefined);
  assert.deepEqual((await countStatus(boss)).last.unseen, []);

  // Tablolar doğrudan okunmaz, yazılmaz.
  for (const table of ['counts', 'count_places', 'count_photos']) {
    for (const db of [u.db, ali.db, anon()]) assert.ok((await db.from(table).select('*')).error, table);
    assert.ok((await u.db.from(table).delete().neq('workshop_id', crypto.randomUUID())).error, table);
  }
});

test('sayım yapmış atölye silinebilir', async () => {
  const usta = await openWorkshop(`saysil-${run}@example.com`, `Say sil ${run}`);
  await take(usta, [{ kind: 'new_type', name: 'Pense', category: 'Diğer' }]);
  const c = await usta.db.rpc('start_count');
  assert.equal(c.error, null);
  const pl = await usta.db.rpc('save_count_place', { p_place_id: null, p_name: 'Pano' });
  assert.equal(pl.error, null, JSON.stringify(pl.error));
  await shootPlace(usta, c.data, pl.data, [{ type: 'Pense' }]);
  assert.equal(await callFn(usta, 'delete-account', { workshop: `Say sil ${run}` }), undefined);
  assert.equal(hasLogin(usta), false);
});

test('silinen kişinin sayım fotoğrafı kaydı boşa işaret etmez', async () => {
  const usta = await openWorkshop(`sayfoto-${run}@example.com`, `Say foto ${run}`);
  await take(usta, [{ kind: 'new_type', name: 'Pense', category: 'Diğer' }]);
  const sef = await invited(usta, `Şef ${run}`, 'manager');
  const c = await sef.db.rpc('start_count');
  const pl = await sef.db.rpc('save_count_place', { p_place_id: null, p_name: 'Pano' });
  await shootPlace(sef, c.data, pl.data, [{ type: 'Pense' }]);
  assert.equal(await callFn(sef, 'delete-account'), undefined);
  assert.equal(sql(`select count(*) from public.count_photos c where not exists
    (select 1 from storage.objects o where o.name = c.photo_path)`), '0');
});

test('kapanmış oturumla silme isteği başarı sayılmaz, silinmiş hesapla sayılır', async () => {
  const usta = await openWorkshop(`oturum-${run}@example.com`, `Oturum ${run}`);
  const isci = await invited(usta, `Oturumu kapanan ${run}`);
  const token = (await isci.db.auth.getSession()).data.session!.access_token;
  const ask = async () => {
    const r = await fetch(`http://127.0.0.1:${PORTS['delete-account']}/`, { method: 'POST', body: '{}',
      headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    return [r.status, await r.json()];
  };
  const why = async () => (await (await fetch(`${URL}/auth/v1/user`,
    { headers: { apikey: KEY, Authorization: `Bearer ${token}` } })).json()).error_code;
  sql(`delete from auth.sessions where user_id = '${isci.id}'`);
  assert.equal(await why(), 'session_not_found');
  assert.deepEqual(await ask(), [401, { error: 'not_member' }]);
  const code = (await usta.db.rpc('create_login_code', { p_user_id: isci.id })).data;
  const yeni = await enter(code) as User;
  const t2 = (await yeni.db.auth.getSession()).data.session!.access_token;
  assert.equal(await callFn(yeni, 'delete-account'), undefined);
  const r = await fetch(`http://127.0.0.1:${PORTS['delete-account']}/`, { method: 'POST', body: '{}',
    headers: { Authorization: `Bearer ${t2}` } });
  assert.equal(r.status, 200);
});

test('uzun süre dışarıda kalıp dün dönen alet kullanılmıyor sayılmaz', async () => {
  const usta = await openWorkshop(`uzun-${run}@example.com`, `Uzun ${run}`);
  await take(usta, [{ kind: 'new_type', name: 'Kıskaç', category: 'Diğer' }]);
  const [bir] = await units(usta, 'Kıskaç');
  await usta.db.rpc('return_tools', { p_loan_ids: [bir.loan_id], p_photo_path: await photo(usta) });
  sql(`update public.loans set taken_at = now() - interval '80 days', ended_at = now() - interval '1 day',
         due_at = now() - interval '2 days' where id = '${bir.loan_id}'`);
  const { data } = await usta.db.rpc('workshop_summary', { p_days: 30 });
  assert.deepEqual(data.idle.map((i: any) => i.name), []);
});

test('sayım isteği de adları şişirilmiş listeyle sınırsız büyümez', async () => {
  const usta = await openWorkshop(`sayuzun-${run}@example.com`, `Say uzun ${run}`);
  sql(`with ws as (select workshop_id as id from public.profiles where id = '${usta.id}'),
    ty as (insert into public.tool_types (workshop_id, name) select id, lpad(i::text, 4, '0') || rpad(' uzun ad', 74, 'x') from ws,
      generate_series(1, 1000) i returning id, workshop_id)
    insert into public.tools (workshop_id, type_id, unit_no) select workshop_id, id, 1 from ty`);
  reply = answer([]);
  await usta.db.functions.invoke('count', { body: COUNT_BODY });
  const sent = lastRequest.messages[0].content[1].text.length;
  assert.ok(sent < 62_000, String(sent));
});
