import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createClient, FunctionsHttpError, isAuthRetryableFetchError, type SupabaseClient,
} from '@supabase/supabase-js';
import { randomUUID } from 'expo-crypto';
import { AppState, Platform } from 'react-native';

import type { Counting, CountItem, LastCount } from '../count';
import { AppError, type ErrorCode, toAppError } from '../errors';
import { INVITE_DAYS } from '../invite';
import type {
  Alerts, Box, Checked, CodeOwner, EventKind, Me, Ownership, Photo, PhotoUsage, Profile, Role, ShoppingItem, Summary,
  SummaryTool, TakeItem, ToolEvent, ToolStatus, ToolUnit,
} from '../types';
import { guardFetch } from './net';
import type {
  Backend, CountOutcome, CountPhotoInput, ErrorReport, NewWorkshop, Recognition, ReturnCheck, ReturnInput,
  TakeInput,
} from './types';

const BUCKET = 'photos';
/** Tam boy fotoğraf küçüğünün yanında durur; veritabanında yalnızca küçüğün yeri yazar. */
const fullPath = (path: string) => path.replace(/\.jpg$/, '-tam.jpg');
const PAGE = 1000;
const DAY = 24 * 3_600_000;
const URL_SECONDS = 3600;
/** Kodla girenin hesabındaki yer tutucu adres (veritabanındaki create_invite ile aynı). */
const NO_EMAIL = '@kod.atolye.invalid';

type OverviewRow = {
  tool_id: string; type_id: string; name: string; size: string | null; category: string;
  unit_no: number; status: ToolStatus; photo_path: string | null; loan_id: string | null;
  holder_id: string | null; holder_name: string | null; taken_at: string | null;
  due_at: string | null; unseen_note: string | null; unseen_by: string | null;
  unseen_at: string | null;
};

type ProfileRow = {
  id: string; full_name: string; role: Role; active: boolean; is_admin: boolean;
  workshop?: { name: string } | null;
};

const toProfile = (r: ProfileRow): Profile => ({
  id: r.id, fullName: r.full_name, role: r.role, active: r.active, isAdmin: r.is_admin,
});

const date = (s: string | null) => (s ? new Date(s) : null);

function toUnit(r: OverviewRow): ToolUnit {
  return {
    toolId: r.tool_id, typeId: r.type_id, name: r.name, size: r.size, category: r.category,
    unitNo: r.unit_no, status: r.status, photoPath: r.photo_path, loanId: r.loan_id,
    holderId: r.holder_id, holderName: r.holder_name,
    takenAt: date(r.taken_at), dueAt: date(r.due_at),
    unseen: r.unseen_note && r.unseen_by && r.unseen_at
      ? { note: r.unseen_note, by: r.unseen_by, at: new Date(r.unseen_at) } : null,
  };
}

function toBytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function itemToRow(i: TakeItem) {
  const photo_path = i.photoPath;
  if (i.kind === 'transfer') return { kind: i.kind, tool_id: i.toolId, photo_path };
  if (i.kind === 'new_type') {
    return { kind: i.kind, name: i.name, size: i.size, category: i.category, photo_path };
  }
  return { kind: i.kind, type_id: i.typeId, photo_path };
}

/** supabase-js hatayı fırlatmaz, döndürür; burada AppError'a çevrilir. */
async function run<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  let result;
  try {
    result = await query;
  } catch (e) {
    throw toAppError(e);
  }
  if (result.error) throw toAppError(result.error);
  return result.data;
}

export class SupabaseBackend implements Backend {
  readonly demo = false;
  readonly installUrl: string;
  private readonly db: SupabaseClient;
  /** Oturumun telefondaki adı. supabase-js'in kendi verdiği addır; değişirse herkes yeniden giriş yapar. */
  private readonly sessionKey: string;
  private readonly urls = new Map<string, { url: Promise<string>; until: number }>();
  private queue: { path: string; resolve: (u: string) => void; reject: (e: unknown) => void }[] = [];

  constructor(url: string, key: string) {
    // Adres hep bizim: iPhone mu Android mi olduğuna sunucu bakar. Mağaza sürümünün daveti APK'ya gitmez.
    this.installUrl = `${url}/functions/v1/install${process.env.EXPO_PUBLIC_APK === '1' ? '' : '?magaza=1'}`;
    this.sessionKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
    this.db = createClient(url, key, {
      global: { fetch: guardFetch(key, () => this.forgetFailure()) },
      auth: {
        storage: AsyncStorage, storageKey: this.sessionKey, persistSession: true, autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
    if (Platform.OS !== 'web') {
      // Uygulama arka plandayken oturum yenileme durur; öne gelince sürdür.
      AppState.addEventListener('change', (state) => {
        if (state === 'active') this.db.auth.startAutoRefresh();
        else this.db.auth.stopAutoRefresh();
      });
    }
  }

  onSession(listener: (userId: string | null) => void) {
    let live = true;
    const { data } = this.db.auth.onAuthStateChange((event, session) => {
      if (session || event !== 'INITIAL_SESSION') return listener(session?.user.id ?? null);
      // Süresi dolan oturum bağlantı yokken yenilenemez ve buraya boş gelir, ama telefonda durur.
      // Giriş ekranı açılırsa kişi hesabından çıkarıldığını sanır.
      void this.storedUser().then((id) => { if (live) listener(id); });
    });
    return () => { live = false; data.subscription.unsubscribe(); };
  }

  private async storedUser(): Promise<string | null> {
    try {
      return JSON.parse(await AsyncStorage.getItem(this.sessionKey) ?? 'null')?.user?.id ?? null;
    } catch {
      return null;
    }
  }

  /** auth-js başarısız yenilemeyi 1 dakika saklar; bağlantı gelince "Tekrar dene" hemen işlesin. */
  private forgetFailure() {
    Object.assign(this.db.auth, { lastRefreshFailure: null });
  }

  /** Oturum yenilenemediyse "giriş yok" değil "ulaşılamadı" der. */
  private async session() {
    const { data, error } = await this.db.auth.getSession();
    if (!error) return data.session;
    this.forgetFailure();
    throw isAuthRetryableFetchError(error) ? new AppError('offline', error) : toAppError(error);
  }

  async signIn(email: string, password: string) {
    const { error } = await this.db.auth.signInWithPassword({ email: email.trim(), password });
    if (!error) return;
    throw error.code === 'invalid_credentials'
      ? new AppError('login_invalid', error) : toAppError(error);
  }

  codeOwner(code: string): Promise<CodeOwner> {
    return this.call('enter', { code, look: true });
  }

  async enter(code: string) {
    const session = await this.call<{ access_token: string; refresh_token: string }>('enter', { code });
    const { error } = await this.db.auth.setSession(session);
    if (error) throw toAppError(error);
  }

  join(email: string, code: string, password: string) {
    // Davet tutmazsa veritabanı kaydı reddeder.
    return this.signUp(email, password, { invite_code: code }, 'code_used');
  }

  async signupOpen() {
    return (await this.rpc<boolean | null>('workshop_signup_open', {})) === true;
  }

  async openWorkshop({ workshop, fullName, email, password }: NewWorkshop) {
    await this.signUp(email, password,
      { workshop_name: workshop.trim(), full_name: fullName.trim() }, 'signup_closed');
  }

  private async signUp(email: string, password: string, data: object, refused: ErrorCode) {
    const { data: created, error } = await this.db.auth.signUp({
      email: email.trim().toLowerCase(), password, options: { data },
    });
    if (error) {
      if (error.code === 'weak_password') throw new AppError('password_weak', error);
      if (error.code === 'user_already_exists') throw new AppError('already_member', error);
      if (error.code === 'email_address_invalid') throw new AppError('email_invalid', error);
      // Veritabanının reddini sunucu genel bir 500 olarak iletir.
      if (error.status === 500 && /database error/i.test(error.message)) {
        throw new AppError(refused, error);
      }
      throw toAppError(error);
    }
    if (!created.session) throw new AppError('unknown', 'E-posta onayı açık kalmış (README → Kurulum)');
  }

  async signOut() {
    this.urls.clear();
    // Yalnızca bu telefon; aynı kişinin diğer cihazı açık kalsın.
    await this.db.auth.signOut({ scope: 'local' });
  }

  async changePassword(password: string) {
    const { error } = await this.db.auth.updateUser({ password });
    if (!error) return;
    throw error.code === 'weak_password'
      ? new AppError('password_weak', error) : toAppError(error);
  }

  async profile(userId: string): Promise<Me> {
    const session = await this.session();
    const row = await run(this.db.from('profiles')
      .select('id, full_name, role, active, is_admin, workshop:workshops(name)').eq('id', userId)
      .returns<ProfileRow[]>().maybeSingle());
    if (!row) throw new AppError('not_member');
    return {
      ...toProfile(row),
      // Hesabı kapatılan kişi atölyeyi göremez, kendi kaydını görür.
      workshop: row.workshop?.name ?? '',
      codeOnly: !!session?.user.email?.endsWith(NO_EMAIL),
    };
  }

  async units() {
    const all: ToolUnit[] = [];
    // Sunucu tek seferde en fazla 1000 satır verir; liste sessizce kesilmesin.
    for (let from = 0; ; from += PAGE) {
      const rows = await run(this.db.from('tool_overview').select('*')
        .order('tool_id').range(from, from + PAGE - 1).returns<OverviewRow[]>());
      all.push(...(rows ?? []).map(toUnit));
      if (!rows || rows.length < PAGE) return all;
    }
  }

  async events(toolId: string): Promise<ToolEvent[]> {
    type Row = {
      id: number; kind: EventKind; due_at: string | null; note: string | null;
      photo_path: string | null; created_at: string; actor: { full_name: string } | null;
    };
    const rows = await run(this.db.from('tool_events')
      .select('id, kind, due_at, note, photo_path, created_at, actor:profiles(full_name)')
      .eq('tool_id', toolId).order('id', { ascending: false }).limit(200).returns<Row[]>());
    return (rows ?? []).map((r) => ({
      id: r.id, kind: r.kind, actorName: r.actor?.full_name ?? '?', dueAt: date(r.due_at),
      note: r.note, photoPath: r.photo_path, createdAt: new Date(r.created_at),
    }));
  }

  private async call<T>(name: string, body: object): Promise<T> {
    const { data, error } = await this.db.functions.invoke(name, { body });
    if (!error) return data as T;
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response;
      const reply = await response.json().catch(() => null);
      throw toAppError({ message: reply?.error ?? `${name} ${response.status}` }, 'unknown');
    }
    throw new AppError('offline', error);
  }

  recognize(photo: Photo): Promise<Recognition> {
    return this.call('recognize', {
      base64: photo.base64, width: photo.width, height: photo.height,
    });
  }

  async checkReturn(photo: Photo, loanIds: string[]): Promise<ReturnCheck> {
    type Reply = {
      checkId: string | null;
      tools: { loan_id: string; seen: Checked['seen']; missing: string | null; box: Box | null }[];
    };
    const { checkId, tools } = await this.call<Reply>('check-return', {
      base64: photo.base64, width: photo.width, height: photo.height, loanIds,
    });
    return {
      checkId,
      tools: tools.map((t) => ({ loanId: t.loan_id, seen: t.seen, missing: t.missing, box: t.box })),
    };
  }

  async uploadPhoto(photo: Photo) {
    const userId = (await this.session())?.user.id;
    if (!userId) throw new AppError('not_member');
    const path = `${userId}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.jpg`;
    await this.store(path, photo);
    return path;
  }

  uploadFull(path: string, photo: Photo) { return this.store(fullPath(path), photo); }

  private async store(path: string, photo: Photo) {
    await run(this.db.storage.from(BUCKET)
      .upload(path, toBytes(photo.base64), { contentType: 'image/jpeg', cacheControl: '31536000' }));
  }

  fullPhotoUrl(path: string) { return this.photoUrl(fullPath(path)); }

  /** Aynı anda istenen fotoğrafların süreli bağlantıları tek istekte alınır. */
  photoUrl(path: string): Promise<string> {
    const known = this.urls.get(path);
    if (known && known.until > Date.now()) return known.url;
    const url = new Promise<string>((resolve, reject) => {
      if (this.queue.length === 0) setTimeout(() => this.signQueued(), 20);
      this.queue.push({ path, resolve, reject });
    });
    this.urls.set(path, { url, until: Date.now() + (URL_SECONDS - 600) * 1000 });
    url.catch(() => this.urls.delete(path));
    return url;
  }

  private async signQueued() {
    const batch = this.queue;
    this.queue = [];
    try {
      const rows = await run(this.db.storage.from(BUCKET)
        .createSignedUrls(batch.map((b) => b.path), URL_SECONDS));
      batch.forEach((b, i) => {
        const url = rows?.[i]?.signedUrl;
        if (url) b.resolve(url);
        else b.reject(new AppError('photo_missing'));
      });
    } catch (e) {
      batch.forEach((b) => b.reject(e));
    }
  }

  private async rpc<T = void>(name: string, args: object): Promise<T> {
    return (await run(this.db.rpc(name, args))) as T;
  }

  async take({ photoPath, dueAt, items, recognitionId }: TakeInput) {
    await this.rpc('take_tools', {
      p_photo_path: photoPath, p_due_at: dueAt.toISOString(), p_items: items.map(itemToRow),
      p_recognition_id: recognitionId,
    });
  }
  giveBack({ loanIds, photoPath, checkId, crops }: ReturnInput) {
    return this.rpc('return_tools', {
      p_loan_ids: loanIds, p_photo_path: photoPath, p_check_id: checkId, p_crops: crops,
    });
  }
  extend(loanId: string, dueAt: Date) {
    return this.rpc('extend_loan', { p_loan_id: loanId, p_due_at: dueAt.toISOString() });
  }
  report(toolId: string, status: 'lost' | 'broken', note: string) {
    return this.rpc('report_tool', { p_tool_id: toolId, p_status: status, p_note: note });
  }
  finish(toolId: string) {
    return this.rpc('finish_tool', { p_tool_id: toolId });
  }

  async shopping(): Promise<ShoppingItem[]> {
    type Row = {
      tool_id: string; name: string; size: string | null; category: string;
      photo_path: string | null; finished_by: string; finished_at: string;
    };
    const rows = await run(this.db.from('shopping_list').select('*')
      .order('finished_at', { ascending: false }).returns<Row[]>());
    return (rows ?? []).map((r) => ({
      toolId: r.tool_id, name: r.name, size: r.size, category: r.category, photoPath: r.photo_path,
      by: r.finished_by, at: new Date(r.finished_at),
    }));
  }
  settle(toolId: string, bought: boolean) {
    return this.rpc('settle_finished', { p_tool_id: toolId, p_bought: bought });
  }
  async photoUsage(): Promise<PhotoUsage> {
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    const [used, workshop] = await Promise.all([
      this.db.from('recognitions').select('id', { count: 'exact', head: true }).gt('created_at', since),
      run(this.db.from('workshops').select('monthly_photos')
        .returns<{ monthly_photos: number }[]>().single()),
    ]);
    if (used.error) throw toAppError(used.error);
    return { used: used.count ?? 0, allowed: workshop!.monthly_photos };
  }

  async summary(days: number): Promise<Summary> {
    type Tool = { tool_id: string; name: string; size: string | null };
    const r = await this.rpc<{
      days: number; returns: number; on_time: number; returns_before: number; on_time_before: number;
      short: (Tool & { units: number; days: number; handovers: number })[];
      late_all: (Tool & { returns: number; late: number })[];
      idle: (Tool & { last_taken: string })[];
      used: (Tool & { units: number; times: number })[];
      daily: { day: string; taken: number }[];
      lost: Alerts; broken: Alerts; unseen: Alerts; unchecked: number;
    }>('workshop_summary', { p_days: days });
    const tool = (t: Tool): SummaryTool => ({ toolId: t.tool_id, name: t.name, size: t.size });
    return {
      days: r.days, returns: r.returns, onTime: r.on_time,
      returnsBefore: r.returns_before, onTimeBefore: r.on_time_before,
      short: r.short.map((t) => ({ ...tool(t), units: t.units, days: t.days, handovers: t.handovers })),
      late: r.late_all.map((t) => ({ ...tool(t), returns: t.returns, late: t.late })),
      idle: r.idle.map((t) => ({ ...tool(t), lastTaken: new Date(t.last_taken) })),
      used: r.used.map((t) => ({ ...tool(t), units: t.units, times: t.times })),
      daily: r.daily.map((d) => ({ day: new Date(`${d.day}T00:00:00`), taken: d.taken })),
      lost: r.lost, broken: r.broken, unseen: r.unseen, unchecked: r.unchecked,
    };
  }

  restore(toolId: string) {
    return this.rpc('restore_tool', { p_tool_id: toolId });
  }
  remove(toolId: string) {
    return this.rpc('remove_tool', { p_tool_id: toolId });
  }
  updateType(typeId: string, name: string, size: string | null, category: string) {
    return this.rpc('update_tool_type', {
      p_type_id: typeId, p_name: name, p_size: size, p_category: category,
    });
  }
  mergeTypes(from: string, into: string) {
    return this.rpc('merge_tool_types', { p_from: from, p_into: into });
  }

  renameWorkshop(name: string) {
    return this.rpc('rename_workshop', { p_name: name });
  }
  async people() {
    const rows = await run(this.db.from('profiles')
      .select('id, full_name, role, active, is_admin').is('deleted_at', null).order('full_name')
      .returns<ProfileRow[]>());
    return (rows ?? []).map(toProfile);
  }
  async invites() {
    const rows = await run(this.db.from('invites')
      .select('email, full_name, role, code, created_at').is('used_at', null).order('created_at'));
    return (rows ?? []).map((r) => {
      const until = new Date(new Date(r.created_at).getTime() + INVITE_DAYS * DAY);
      return {
        key: r.email, fullName: r.full_name, role: r.role as Role, code: r.code, until,
        expired: until.getTime() < Date.now(),
      };
    });
  }
  invite(fullName: string, role: Role, key?: string) {
    return this.rpc<string>('create_invite',
      { p_email: key ?? null, p_full_name: fullName, p_role: role });
  }
  cancelInvite(key: string) {
    return this.rpc('cancel_invite', { p_email: key });
  }
  setMember(userId: string, role: Role, active: boolean) {
    return this.rpc('set_member', { p_user_id: userId, p_role: role, p_active: active });
  }
  loginCode(userId: string) {
    return this.rpc<string>('create_login_code', { p_user_id: userId });
  }

  deleteAccount() { return this.erase({}); }
  deleteWorkshop(name: string) { return this.erase({ workshop: name }); }
  private async erase(what: { workshop?: string }) {
    await this.call('delete-account', what);
  }
  async ownership(): Promise<Ownership> {
    type Offer = { user_id: string; created_at: string; person: { full_name: string } };
    // Devir önerisi davet kadar geçerlidir (veritabanındaki accept_workshop ile aynı).
    const since = new Date(Date.now() - INVITE_DAYS * DAY).toISOString();
    const [owner, offer, workshop] = await Promise.all([
      run(this.db.from('profiles').select('id, full_name').eq('is_admin', true)
        .returns<{ id: string; full_name: string }[]>().single()),
      run(this.db.from('workshop_offers').select('user_id, created_at, person:profiles(full_name)')
        .gt('created_at', since).returns<Offer[]>().maybeSingle()),
      run(this.db.from('workshops').select('delete_at').returns<{ delete_at: string | null }[]>().single()),
    ]);
    return {
      owner: { id: owner!.id, name: owner!.full_name },
      offer: offer && {
        userId: offer.user_id, name: offer.person.full_name,
        until: new Date(new Date(offer.created_at).getTime() + INVITE_DAYS * DAY),
      },
      deleteAt: date(workshop!.delete_at),
    };
  }
  offerWorkshop(userId: string | null) {
    return this.rpc('offer_workshop', { p_user_id: userId });
  }
  async takeOver(email: string, password: string) {
    await this.call('take-over', { email, password });
    // Şifre değişince sunucu eski oturumları kapatır.
    await this.signIn(email, password);
  }
  scheduleWorkshopDeletion(on: boolean) {
    return this.rpc('schedule_workshop_deletion', { p_on: on });
  }
  async requirements() {
    type Row = { min_version: string; android_url: string | null; ios_url: string | null };
    const row = await this.rpc<Row>('app_requirements', {});
    return {
      minVersion: row.min_version,
      updateUrl: Platform.OS === 'ios' ? row.ios_url : row.android_url ?? this.installUrl,
    };
  }
  reportError(report: ErrorReport) {
    return this.rpc('report_error', { p_report: report });
  }

  async counting(): Promise<Counting> {
    type Row = {
      months: number;
      places: { id: string; name: string; photo_path: string | null }[];
      open: {
        id: string; started_at: string; started_by: string; by_hand: Record<string, number>;
        photos: {
          place_id: string; photo_path: string; width: number; height: number; items: CountItem[];
          taken_at: string;
        }[];
        moved: string[];
      } | null;
      last: {
        finished_at: string; expected: number; seen: number;
        unseen: { type_id: string; name: string; size: string | null; units: number; unsure: boolean }[];
      } | null;
    };
    const { months, places, open, last } = await this.rpc<Row>('count_status', {});
    return {
      months,
      places: places.map((p) => ({ placeId: p.id, name: p.name, photoPath: p.photo_path })),
      open: open && {
        countId: open.id, startedAt: new Date(open.started_at), startedBy: open.started_by,
        byHand: open.by_hand, moved: open.moved,
        photos: open.photos.map((p) => ({
          placeId: p.place_id, photoPath: p.photo_path, width: p.width, height: p.height,
          items: p.items, at: new Date(p.taken_at),
        })),
      },
      last: last && {
        finishedAt: new Date(last.finished_at), expected: last.expected, seen: last.seen,
        unseen: last.unseen.map(({ type_id, ...u }): LastCount['unseen'][number] =>
          ({ typeId: type_id, ...u })),
      },
    };
  }
  startCount() {
    return this.rpc('start_count', {});
  }
  saveCountPlace(name: string, placeId?: string) {
    return this.rpc<string>('save_count_place', { p_name: name, p_place_id: placeId ?? null });
  }
  removeCountPlace(placeId: string) {
    return this.rpc('remove_count_place', { p_place_id: placeId });
  }
  async recognizeCount({ base64, width, height }: Photo) {
    const { recognitionId } = await this.call<{ recognitionId: string }>('count',
      { base64, width, height });
    return recognitionId;
  }
  saveCountPhoto({ countId, placeId, photoPath, width, height, recognitionId }: CountPhotoInput) {
    return this.rpc('save_count_photo', {
      p_count_id: countId, p_place_id: placeId, p_photo_path: photoPath, p_width: width,
      p_height: height, p_recognition_id: recognitionId,
    });
  }
  answerCountItem(photoPath: string, item: number, typeId: string | null) {
    return this.rpc('answer_count_item', { p_photo_path: photoPath, p_item: item, p_type_id: typeId });
  }
  setCountByHand(countId: string, typeId: string, units: number) {
    return this.rpc('set_count_by_hand', { p_count_id: countId, p_type_id: typeId, p_units: units });
  }
  finishCount(countId: string, { expected, seen, unseen }: CountOutcome) {
    return this.rpc('finish_count', {
      p_count_id: countId, p_expected: expected, p_seen: seen,
      p_unseen: unseen.map((u) => ({ type_id: u.typeId, units: u.units, unsure: u.unsure })),
    });
  }
  cancelCount(countId: string) {
    return this.rpc('cancel_count', { p_count_id: countId });
  }
  setCountMonths(months: number) {
    return this.rpc('set_count_months', { p_months: months });
  }
}
