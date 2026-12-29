// Örnek atölye: hesabı olmayan kişi uygulamayı bununla gezer. Veriler bellekte durur, çıkınca silinir;
// fotoğraflar çizimdir, sunucuya hiçbir şey gitmez.
import type { Counting, CountItem, LastCount, OpenCount } from '../count';
import { AppError } from '../errors';
import { SAMPLE_TOOLS, samplePath, sampleUrl } from '../sample';
import { foldText, typeKey } from '../tools';
import type {
  Checked, CodeOwner, Detection, EventKind, Invite, Me, Ownership, Photo, Profile, Role, ShoppingItem, Summary,
  ToolEvent, ToolUnit,
} from '../types';
import type {
  Backend, CountOutcome, CountPhotoInput, NewWorkshop, ReturnCheck, ReturnInput, TakeInput,
} from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ME = 'demo-me';
const ago = (ms: number) => new Date(Date.now() - ms);
let counter = 0;
const id = (prefix: string) => `${prefix}-${++counter}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DemoBackend implements Backend {
  readonly demo = true;
  readonly installUrl = null;
  private listener: ((userId: string | null) => void) | null = null;
  private data: ToolUnit[] = [];
  private log = new Map<string, ToolEvent[]>();
  private team: Profile[] = [
    { id: ME, fullName: 'Misafir', role: 'manager', active: true, isAdmin: true },
    { id: 'demo-1', fullName: 'Ahmet Usta', role: 'member', active: true, isAdmin: false },
    { id: 'demo-2', fullName: 'Zeynep Kaya', role: 'member', active: true, isAdmin: false },
  ];
  private pending: Invite[] = [];
  /** Son bırakma kontrolünde örnek fotoğrafta olmayan aletler. */
  private missed: string[] = [];
  private workshop = 'Örnek Atölye';
  /** Biten malzemeler; yenisi alınırsa aynı kayıt geri gelir. */
  private finished: { unit: ToolUnit; by: string; at: Date }[] = [];

  constructor() {
    const add = (
      name: string, size: string | null, category: string, photo: string | null, count = 1,
    ): ToolUnit[] => {
      const type = { typeId: id('type'), name, size, category };
      const photoPath = photo && samplePath(photo);
      return Array.from({ length: count }, () => {
        const unit = this.addUnit(type, photoPath);
        this.log.get(unit.toolId)![0].createdAt = ago(80 * DAY);
        return unit;
      });
    };
    const lend = (unit: ToolUnit, who: string, tookHours: number, dueHours: number) => {
      this.lend(unit, who, ago(-dueHours * HOUR));
      unit.takenAt = this.log.get(unit.toolId)![0].createdAt = ago(tookHours * HOUR);
    };
    const [pense] = add('Pense', null, 'Pense', 'pense', 2);
    lend(pense, ME, 2, 3);
    add('Akülü matkap', '18 V', 'Elektrikli alet', 'matkap');
    add('Düz tornavida', '4 mm', 'Tornavida', 'tornavida');
    add('Düz tornavida', '6 mm', 'Tornavida', 'tornavida');
    add('Kombine anahtar', '13 mm', 'Anahtar', 'anahtar');
    const [metre] = add('Şerit metre', '5 m', 'Ölçüm', 'metre', 2);
    lend(metre, ME, 1, 0.7);
    lend(add('Avuç taşlama', '115 mm', 'Elektrikli alet', 'taslama')[0], 'demo-1', 27, -5);
    lend(add('Çekiç', '500 g', 'Çekiç ve keski', 'cekic')[0], 'demo-2', 3, 20);
    lend(add('Koli bandı', null, 'Sarf malzeme', 'bant')[0], ME, 1, 4);

    const [terazi] = add('Su terazisi', '60 cm', 'Ölçüm', null);
    terazi.unseen = { note: 'Fotoğrafta yok', by: 'Zeynep Kaya', at: ago(3 * HOUR) };
    this.note(terazi.toolId, 'returned', 'demo-2',
      { note: 'Fotoğrafta yok', photoPath: samplePath('pano'), createdAt: ago(3 * HOUR) });

    const [anahtar] = add('Kombine anahtar', '17 mm', 'Anahtar', 'anahtar');
    this.note(anahtar.toolId, 'returned', 'demo-1',
      { photoPath: samplePath('pano'), createdAt: ago(4 * DAY) });
    this.close(anahtar, 'lost');
    this.note(anahtar.toolId, 'lost', 'demo-2', { note: 'Yerinde yok', createdAt: ago(2 * DAY) });

    const [zimpara] = add('Zımpara', '120 kum', 'Sarf malzeme', null);
    this.data = this.data.filter((u) => u !== zimpara);
    this.finished.push({ unit: zimpara, by: 'Ahmet Usta', at: ago(DAY) });
  }

  private addUnit(
    type: Pick<ToolUnit, 'typeId' | 'name' | 'size' | 'category'>, photoPath: string | null,
    unitNo?: number,
  ): ToolUnit {
    const same = this.data.filter((u) => u.typeId === type.typeId);
    const unit: ToolUnit = {
      ...type, toolId: id('tool'), unitNo: unitNo ?? same.length + 1, status: 'available',
      photoPath, loanId: null, holderId: null, holderName: null, takenAt: null, dueAt: null,
      unseen: null,
    };
    this.data.push(unit);
    this.note(unit.toolId, 'added', ME, { photoPath });
    return unit;
  }

  private note(toolId: string, kind: EventKind, actor: string, extra: Partial<ToolEvent> = {}) {
    const list = this.log.get(toolId) ?? [];
    list.unshift({
      id: ++counter, kind, actorName: this.nameOf(actor), dueAt: null, note: null,
      photoPath: null, createdAt: new Date(), ...extra,
    });
    this.log.set(toolId, list);
  }

  private nameOf(userId: string) {
    return this.team.find((p) => p.id === userId)?.fullName ?? '?';
  }

  private lend(
    u: ToolUnit, userId: string, dueAt: Date, crop: string | null = null,
    photoPath: string | null = null,
  ) {
    const from = u.holderName;
    Object.assign(u, {
      status: 'out', loanId: id('loan'), holderId: userId, holderName: this.nameOf(userId),
      takenAt: new Date(), dueAt, photoPath: crop ?? u.photoPath, unseen: null,
    });
    this.note(u.toolId, from ? 'transferred' : 'taken', userId, { dueAt, note: from, photoPath });
  }

  private close(u: ToolUnit, status: ToolUnit['status']) {
    Object.assign(u, {
      status, loanId: null, holderId: null, holderName: null, takenAt: null, dueAt: null,
      unseen: null,
    });
  }

  private unit(toolId: string): ToolUnit {
    const u = this.data.find((x) => x.toolId === toolId);
    if (!u) throw new AppError('type_gone');
    return u;
  }

  onSession(listener: (userId: string | null) => void) {
    this.listener = listener;
    listener(ME);
    return () => { this.listener = null; };
  }
  async signIn() { this.listener?.(ME); }
  async codeOwner(): Promise<CodeOwner> {
    return {
      name: this.nameOf(ME), workshop: this.workshop, role: 'member', by: 'Zeynep Kaya', login: false,
      email: null,
    };
  }
  async enter() { this.listener?.(ME); }
  async join() { this.listener?.(ME); }
  async signupOpen() { return true; }
  async openWorkshop({ workshop, fullName }: NewWorkshop) {
    this.workshop = workshop.trim();
    this.team[0].fullName = fullName.trim();
    this.listener?.(ME);
  }
  async signOut() { this.listener?.(null); }
  async changePassword() {}
  async profile(): Promise<Me> { 
    return { ...this.team[0], workshop: this.workshop, codeOnly: true };
  }

  async units() { return this.data.map((u) => ({ ...u })); }
  async events(toolId: string) { return this.log.get(toolId) ?? []; }

  async recognize() {
    await wait(900);
    const tools = SAMPLE_TOOLS.map(({ name, size, category, take }): Detection => ({
      name, size, category, box: take, sure: true, typeId: null,
    }));
    return { recognitionId: null, tools };
  }
  async checkReturn(_photo: Photo, loanIds: string[]): Promise<ReturnCheck> {
    await wait(900);
    const tools = loanIds.map((loanId): Checked => {
      const unit = this.data.find((u) => u.loanId === loanId);
      const box = SAMPLE_TOOLS.find((t) => t.name === unit?.name)?.return ?? null;
      return { loanId, seen: box ? 'yes' : 'no', missing: null, box };
    });
    this.missed = tools.filter((t) => t.seen === 'no').map((t) => t.loanId);
    return { checkId: null, tools };
  }
  async uploadPhoto(photo: Photo) { return photo.uri; }
  async uploadFull() {}
  photoUrl(path: string) { return sampleUrl(path); }
  fullPhotoUrl(path: string) { return sampleUrl(path); }

  async take({ items, dueAt, photoPath }: TakeInput) {
    for (const item of items) {
      let u: ToolUnit | undefined;
      if (item.kind === 'transfer') {
        u = this.unit(item.toolId);
      } else if (item.kind === 'existing') {
        const free = this.data.filter((x) => x.typeId === item.typeId && x.status === 'available');
        u = free.find((x) => !x.unseen) ?? free[0];
        if (!u) throw new AppError('none_available');
      } else if (item.kind === 'new_unit') {
        const like = this.data.find((x) => x.typeId === item.typeId);
        if (!like) throw new AppError('type_gone');
        const { typeId, name, size, category } = like;
        u = this.addUnit({ typeId, name, size, category }, item.photoPath);
      } else {
        const key = typeKey(item.name, item.size);
        const like = this.data.find((x) => typeKey(x.name, x.size) === key);
        const { name, size, category } = like ?? item;
        const old = this.finished.find(({ unit }) => typeKey(unit.name, unit.size) === key);
        if (old) await this.settle(old.unit.toolId, true);
        u = old?.unit ?? this.addUnit(
          { typeId: like?.typeId ?? id('type'), name, size, category }, item.photoPath);
      }
      this.lend(u, ME, dueAt, item.photoPath, photoPath);
    }
  }
  async giveBack({ loanIds, photoPath, crops }: ReturnInput) {
    for (const u of this.data.filter((x) => x.loanId && loanIds.includes(x.loanId))) {
      const note = this.missed.includes(u.loanId!) ? 'Fotoğrafta yok' : null;
      u.photoPath = crops[u.loanId!] ?? u.photoPath;
      this.close(u, 'available');
      if (note) u.unseen = { note, by: this.nameOf(ME), at: new Date() };
      this.note(u.toolId, 'returned', ME, { photoPath, note });
    }
  }
  async extend(loanId: string, dueAt: Date) {
    const u = this.data.find((x) => x.loanId === loanId);
    if (!u) throw new AppError('loan_gone');
    u.dueAt = dueAt;
    this.note(u.toolId, 'extended', ME, { dueAt });
  }
  async report(toolId: string, status: 'lost' | 'broken', note: string) {
    this.close(this.unit(toolId), status);
    this.note(toolId, status, ME, { note: note || null });
  }
  async finish(toolId: string) {
    const u = this.unit(toolId);
    this.close(u, 'available');
    this.data = this.data.filter((x) => x !== u);
    this.finished.unshift({ unit: u, by: this.nameOf(ME), at: new Date() });
    this.note(toolId, 'removed', ME, { note: 'Bitti' });
  }
  async shopping(): Promise<ShoppingItem[]> {
    return this.finished.map(({ unit: { toolId, name, size, category, photoPath }, by, at }) =>
      ({ toolId, name, size, category, photoPath, by, at }));
  }
  async settle(toolId: string, bought: boolean) {
    const row = this.finished.find((f) => f.unit.toolId === toolId);
    if (!row) throw new AppError('type_gone');
    this.finished = this.finished.filter((f) => f !== row);
    if (!bought) return;
    this.data.push(row.unit);
    this.note(toolId, 'restored', ME);
  }
  async photoUsage() { return { used: 0, allowed: 1500 }; }
  async summary(days: number): Promise<Summary> {
    const row = <X>(name: string, extra: X) => this.data.filter((u) => u.name === name).slice(0, 1)
      .map(({ toolId, size }) => ({ toolId, name, size, ...extra }));
    const today = new Date().setHours(0, 0, 0, 0);
    const daily = Array.from({ length: days }, (_, i) => {
      const back = days - 1 - i;
      const day = new Date(today);
      day.setDate(day.getDate() - back);
      return { day, taken: back === 0 ? 4 : day.getDay() === 0 ? 0 : 1 + ((back * 7) % 5) };
    });
    const count = (match: (u: ToolUnit) => boolean) => this.data.filter(match).length;
    const week = days < 30;
    return {
      ...(week ? { returns: 15, onTime: 14, returnsBefore: 16, onTimeBefore: 13 }
        : { returns: 66, onTime: 59, returnsBefore: 58, onTimeBefore: 49 }),
      days: daily.filter((d) => d.taken).length, daily,
      lost: { tools: count((u) => u.status === 'lost') + 1, solved: 1 },
      broken: { tools: count((u) => u.status === 'broken'), solved: 0 },
      unseen: { tools: count((u) => !!u.unseen) + 1, solved: 1 },
      unchecked: 0,
      short: [
        ...row('Avuç taşlama', { units: 1, days: week ? 3 : 9, handovers: week ? 1 : 4 }),
        ...(week ? [] : row('Akülü matkap', { units: 1, days: 6, handovers: 2 })),
      ],
      late: week ? [] : [
        ...row('Avuç taşlama', { returns: 9, late: 4 }), ...row('Çekiç', { returns: 11, late: 2 }),
      ],
      used: [
        ...row('Şerit metre', { units: 2, times: week ? 5 : 17 }),
        ...row('Pense', { units: 2, times: week ? 4 : 14 }),
        ...row('Çekiç', { units: 1, times: week ? 2 : 11 }),
        ...row('Avuç taşlama', { units: 1, times: week ? 2 : 9 }),
        ...row('Akülü matkap', { units: 1, times: week ? 2 : 8 }),
      ],
      idle: row('Düz tornavida', { lastTaken: ago(74 * DAY) }),
    };
  }
  async restore(toolId: string) {
    const u = this.unit(toolId);
    if (u.status === 'out') u.unseen = null;
    else this.close(u, 'available');
    this.note(toolId, 'restored', ME);
  }
  async remove(toolId: string) {
    if (this.unit(toolId).status === 'out') throw new AppError('tool_is_out');
    this.data = this.data.filter((u) => u.toolId !== toolId);
  }
  async updateType(typeId: string, name: string, size: string | null, category: string) {
    const key = typeKey(name, size);
    if (this.data.some((u) => u.typeId !== typeId && typeKey(u.name, u.size) === key)) {
      throw new AppError('type_exists');
    }
    this.data.filter((u) => u.typeId === typeId)
      .forEach((u) => Object.assign(u, { name, size, category }));
  }
  async mergeTypes(from: string, into: string) {
    const target = this.data.filter((u) => u.typeId === into);
    const { name, size, category } = target[0];
    let no = Math.max(...target.map((u) => u.unitNo));
    this.data.filter((u) => u.typeId === from)
      .forEach((u) => Object.assign(u, { typeId: into, name, size, category, unitNo: ++no }));
  }

  async renameWorkshop(name: string) { this.workshop = name.trim(); }
  async people() { return this.team.map((p) => ({ ...p })); }
  async invites() { return [...this.pending]; }
  async invite(fullName: string, role: Role, key = id('invite')) {
    if (fullName.trim().length < 2) throw new AppError('name_invalid');
    const code = `RNEK${1000 + counter++}`;
    this.pending = [...this.pending.filter((i) => i.key !== key),
      { key, fullName: fullName.trim(), role, code, until: ago(-14 * DAY), expired: false }];
    return code;
  }
  async cancelInvite(key: string) {
    this.pending = this.pending.filter((i) => i.key !== key);
  }
  async setMember(userId: string, role: Role, active: boolean) {
    if (userId === ME) throw new AppError('cannot_change_self');
    if (!active && this.data.some((u) => u.holderId === userId)) {
      throw new AppError('member_has_tools');
    }
    Object.assign(this.team.find((p) => p.id === userId) ?? {}, { role, active });
  }
  async loginCode() { return `RNEK${1000 + counter++}`; }

  private future: Omit<Ownership, 'owner'> = { offer: null, deleteAt: null };
  async deleteAccount() { throw new AppError('owner_first'); }
  async ownership() { return { ...this.future, owner: { id: ME, name: this.nameOf(ME) } }; }
  async offerWorkshop(userId: string | null) {
    this.future.offer = userId ? { userId, name: this.nameOf(userId), until: ago(-14 * DAY) } : null;
  }
  async takeOver() { throw new AppError('offer_gone'); }
  async scheduleWorkshopDeletion(on: boolean) { this.future.deleteAt = on ? ago(-30 * DAY) : null; }
  async deleteWorkshop(name: string) {
    if (foldText(name) !== foldText(this.workshop)) throw new AppError('name_mismatch');
  }
  async requirements() { return { minVersion: '0', updateUrl: null }; }
  async reportError() {}
  private counted: Counting | null = null;
  /** Örnekte son sayım üç aydan eskidir; yenisinin zamanı gelmiş görünür. */
  private get count(): Counting {
    const missing = this.data.filter((u) => u.name === 'Su terazisi');
    return (this.counted ??= {
      months: 3, places: [{ placeId: 'demo-pano', name: 'Pano 1', photoPath: samplePath('pano') }],
      open: null,
      last: {
        finishedAt: ago(93 * DAY), expected: 9, seen: 8,
        unseen: missing.map(({ typeId, name, size }) => ({ typeId, name, size, units: 1, unsure: false })),
      },
    });
  }
  private get openCount(): OpenCount {
    if (!this.count.open) throw new AppError('count_gone');
    return this.count.open;
  }
  /** Çizimdeki aletler. Tornavidanın ölçüsü okunmaz, hangisi olduğu kişiye sorulur. */
  private sampleItems(): CountItem[] {
    return SAMPLE_TOOLS.map(({ name, size, return: box }) => {
      const options = [...new Set(this.data.filter((u) => u.name === name && (!size || u.size === size))
        .map((u) => u.typeId))];
      const sure = options.length === 1;
      return { name, size, options, typeId: sure ? options[0] : null, open: options.length > 1, box };
    });
  }
  async counting(): Promise<Counting> {
    const { open } = this.count;
    if (open) {
      open.moved = [...this.log].filter(([, events]) => events.some((e) => e.createdAt > open.startedAt
        && (['added', 'restored'].includes(e.kind) || (e.kind === 'returned' && !e.note))))
        .map(([toolId]) => toolId);
    }
    return structuredClone(this.count);
  }
  async startCount() {
    this.count.open ??= {
      countId: id('count'), startedAt: new Date(), startedBy: this.nameOf(ME), photos: [], byHand: {},
      moved: [],
    };
  }
  async saveCountPlace(name: string, placeId?: string) {
    const { places } = this.count;
    const clean = name.trim();
    if (clean.length < 2) throw new AppError('name_invalid');
    if (places.some((p) => p.placeId !== placeId && typeKey(p.name, null) === typeKey(clean, null))) {
      throw new AppError('place_exists');
    }
    const old = places.find((p) => p.placeId === placeId);
    if (old) old.name = clean;
    const place = old ?? { placeId: id('place'), name: clean, photoPath: null };
    if (!old) places.push(place);
    return place.placeId;
  }
  async removeCountPlace(placeId: string) {
    this.count.places = this.count.places.filter((p) => p.placeId !== placeId);
    const { open } = this.count;
    if (open) open.photos = open.photos.filter((p) => p.placeId !== placeId);
  }
  async recognizeCount() {
    await wait(1500);
    return 'ornek';
  }
  async saveCountPhoto({ placeId, photoPath, width, height }: CountPhotoInput) {
    const { openCount: open } = this;
    const place = this.count.places.find((p) => p.placeId === placeId);
    if (!place) throw new AppError('not_found');
    place.photoPath = photoPath;
    open.photos = [...open.photos.filter((p) => p.placeId !== placeId),
      { placeId, photoPath, width, height, items: this.sampleItems(), at: new Date() }];
  }
  async answerCountItem(photoPath: string, item: number, typeId: string | null) {
    const photo = this.openCount.photos.find((p) => p.photoPath === photoPath);
    if (!photo) throw new AppError('count_gone');
    Object.assign(photo.items[item], { typeId, open: false });
  }
  async setCountByHand(_countId: string, typeId: string, units: number) {
    this.openCount.byHand[typeId] = units;
  }
  async finishCount(_countId: string, { expected, seen, unseen }: CountOutcome) {
    if (!this.count.open) return;
    this.count.last = {
      finishedAt: new Date(), expected, seen,
      unseen: unseen.flatMap((u): LastCount['unseen'] => {
        const type = this.data.find((x) => x.typeId === u.typeId);
        return type ? [{ ...u, name: type.name, size: type.size }] : [];
      }),
    };
    this.count.open = null;
  }
  async cancelCount() { this.count.open = null; }
  async setCountMonths(months: number) { this.count.months = months; }
}
