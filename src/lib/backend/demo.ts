// Sunucusuz deneme sürümü: veriler bellekte durur, uygulama kapanınca silinir.
// Ekranları kurulum yapmadan gezmek için. Tanıma sonucu gerçek değil, örnektir.
import { AppError } from '../errors';
import { typeKey } from '../tools';
import type {
  Detection, EventKind, Invite, Me, Photo, Profile, Role, ShoppingItem, ToolEvent, ToolUnit,
} from '../types';
import type { Backend, NewWorkshop, ReturnCheck, ReturnInput, TakeInput } from './types';

const HOUR = 3_600_000;
const ME = 'demo-me';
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
    { id: ME, fullName: 'Deneme Kullanıcısı', role: 'manager', active: true, isAdmin: true },
    { id: 'demo-1', fullName: 'Ahmet Usta', role: 'member', active: true, isAdmin: false },
    { id: 'demo-2', fullName: 'Zeynep Kaya', role: 'member', active: true, isAdmin: false },
  ];
  private pending: Invite[] = [];
  /** Son bırakma kontrolünde fotoğrafta yokmuş gibi davranılan alet. */
  private missed: string | null | undefined = null;
  private workshop = 'Deneme Atölyesi';
  /** Biten malzemeler; yenisi alınırsa aynı kayıt geri gelir. */
  private finished: { unit: ToolUnit; by: string; at: Date }[] = [];

  constructor() {
    const seed = (
      name: string, size: string | null, category: string, holders: (string | null)[], dueHours = 0,
    ) => {
      const typeId = id('type');
      holders.forEach((holder, i) => {
        const unit = this.addUnit({ typeId, name, size, category }, null, i + 1);
        if (holder) this.lend(unit, holder, new Date(Date.now() + dueHours * HOUR));
      });
    };
    seed('Pense', null, 'Pense', [null, null]);
    seed('Akülü matkap', '18 V', 'Elektrikli alet', ['demo-1'], -5);
    seed('Kombine anahtar', '13 mm', 'Anahtar', ['demo-2'], 20);
    seed('Kombine anahtar', '17 mm', 'Anahtar', [null]);
    seed('Şerit metre', '5 m', 'Ölçüm', [ME, null], 0.7);
    seed('Avuç taşlama', '115 mm', 'Elektrikli alet', [null]);
    seed('Koli bandı', null, 'Sarf malzeme', [ME], 4);
    seed('Torx tornavida', 'T9', 'Tornavida', [null]);
    seed('Torx tornavida', 'T10', 'Tornavida', [null]);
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
  async join() { this.listener?.(ME); }
  async signupOpen() { return true; }
  async openWorkshop({ workshop, fullName }: NewWorkshop) {
    this.workshop = workshop.trim();
    this.team[0].fullName = fullName.trim();
    this.listener?.(ME);
  }
  async signOut() { this.listener?.(null); }
  async changePassword() {}
  async profile(): Promise<Me> { return { ...this.team[0], workshop: this.workshop }; }

  async units() { return this.data.map((u) => ({ ...u })); }
  async events(toolId: string) { return this.log.get(toolId) ?? []; }

  async recognize() {
    await wait(900);
    const type = (name: string) => this.data.find((u) => u.name === name)!;
    const known = (name: string) => {
      const { typeId, size, category } = type(name);
      return { name, typeId, size, category };
    };
    const tools: Detection[] = [
      { ...known('Pense'), sure: true, box: { x: 0.05, y: 0.1, width: 0.4, height: 0.35 } },
      { ...known('Akülü matkap'), sure: true, box: { x: 0.5, y: 0.1, width: 0.45, height: 0.4 } },
      {
        name: 'Torx tornavida', typeId: null, size: null, category: 'Tornavida', sure: true,
        box: { x: 0.1, y: 0.55, width: 0.8, height: 0.3 },
      },
    ];
    return { recognitionId: null, tools };
  }
  async checkReturn(_photo: Photo, loanIds: string[]): Promise<ReturnCheck> {
    await wait(900);
    // Birden çok alet bırakılırken sonuncusu fotoğrafta yokmuş gibi davranır.
    const last = loanIds.length > 1 ? loanIds.at(-1) : null;
    this.missed = last;
    return {
      checkId: null,
      tools: loanIds.map((loanId) =>
        ({ loanId, seen: loanId === last ? 'no' as const : 'yes' as const, missing: null, box: null })),
    };
  }
  async uploadPhoto(photo: Photo) { return photo.uri; }
  async uploadFull() {}
  async photoUrl(path: string) { return path; }
  async fullPhotoUrl(path: string) { return path; }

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
  async giveBack({ loanIds, photoPath }: ReturnInput) {
    for (const u of this.data.filter((x) => x.loanId && loanIds.includes(x.loanId))) {
      const note = u.loanId === this.missed ? 'Fotoğrafta yok' : null;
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
  async invite(email: string, fullName: string, role: Role) {
    this.pending = [...this.pending.filter((i) => i.email !== email),
      { email, fullName, role, code: 'DENEME23', expired: false }];
    return 'DENEME23';
  }
  async cancelInvite(email: string) {
    this.pending = this.pending.filter((i) => i.email !== email);
  }
  async setMember(userId: string, role: Role, active: boolean) {
    if (userId === ME) throw new AppError('cannot_change_self');
    if (!active && this.data.some((u) => u.holderId === userId)) {
      throw new AppError('member_has_tools');
    }
    Object.assign(this.team.find((p) => p.id === userId) ?? {}, { role, active });
  }
  async resetPassword() { return 'deneme12345'; }
}
