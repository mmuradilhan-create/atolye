// Fotoğraftan gelen her alet için "hangi kayıt?" sorusunu çözer.
// Aynı aletten birden fazla olabildiği için cevap her zaman tek değildir.
import { foldText, fullName, matchType, searchTypes } from './tools.ts';
import type { Box, TakeItem, ToolType, ToolUnit } from './types';

export type Choice =
  | { kind: 'existing' }
  | { kind: 'new_unit' }
  | { kind: 'new_type' }
  | { kind: 'transfer'; toolId: string };

export type DraftItem = {
  key: string;
  name: string;
  size: string | null;
  category: string;
  typeId: string | null;
  /** false: hangi alet olduğunu kişi söylemeden devam edilemez. */
  sure: boolean;
  cropUri: string | null;
  /** Fotoğraftaki yeri; elle eklenende veya yeri anlaşılmayanda null. */
  box: Box | null;
  /** Kullanıcının açıkça seçtiği; null ise uygulama önerir. */
  choice: Choice | null;
  /** Kaydet'e basılınca giden seçim. Cevap gelmediyse kayıt olmuş olabilir, yeniden basınca aynısı gider. */
  sent?: Choice | null;
};

export type Option = { choice: Choice; unit: ToolUnit | null };

export type PlannedItem = {
  item: DraftItem;
  options: Option[];
  /** null: kullanıcı seçmeden devam edilemez. */
  selected: Choice | null;
  /** Bu türden atölyede kalan (bu fotoğraftaki öncekiler düşülmüş). */
  available: number;
  /** Bu türden şu an kullanıcının üstünde olan. */
  mine: number;
  nameMissing: boolean;
};

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const UNIT = String.raw`(?:mm|cm|mt|m|inç|inch|"|volt|v|watt|w|kg|gr|g|lt|l|ml|nm|bar|ton)`;
// Birimsiz tek sayı ölçü sayılmaz: "Loctite 243" ürünün adıdır.
const SIZE_AT_END = new RegExp(String.raw`^(.*?\S)\s+(${[
  String.raw`(?:\d+\s)?${NUMBER}(?:\s?[x×*/-]\s?${NUMBER})+(?:\s?${UNIT})?`, // 0.8x4, 1 1/2, 10-12 mm
  String.raw`${NUMBER}\s?${UNIT}`, // 13 mm
  String.raw`(?:PH|PZ|TX?|M)\s?\d+`, // PH2, T20, M8
].join('|')})$`, 'i');

/** Adın sonuna yazılmış ölçüyü kendi yerine alır: "Düz tornavida 0.8x4" → "Düz tornavida", "0.8x4". */
export function splitSize(name: string, size: string | null): { name: string; size: string | null } {
  const plain = { name: name.trim(), size: size?.trim() || null };
  const [, base = '', tail = ''] = SIZE_AT_END.exec(plain.name) ?? [];
  if (base.length < 2 || (plain.size && looseKey('', tail) !== looseKey('', plain.size))) return plain;
  return { name: base, size: plain.size ?? tail };
}

/** Ölçü adın içinde de olsa kendi kutusunda da olsa aynı çıkar; "mm" yazılmamış olabilir. */
function looseKey(name: string, size: string | null): string {
  return foldText(name + (size ?? '')).replace(/(\d),(?=\d)/g, '$1.').replace(/[×*]/g, 'x')
    .replace(/(\d)mm$/, '$1');
}

/** Yazılan alet listede var mı? Önce birebir, yoksa ölçüsü başka türlü yazılmış olan. */
export function findType(
  name: string, size: string | null, types: ToolType[],
): ToolType | undefined {
  const key = looseKey(name, size);
  return matchType(name, size, types) ?? types.find((t) => looseKey(t.name, t.size) === key);
}

export type Guess = { name: string; size: string | null };
const GUESSES = 5;

/** Aynı adla kayıtlı, ölçüsü yazılı aletler var ama bunun ölçüsü okunamadı. */
export function sizeMissing(item: Guess & { typeId: string | null }, types: ToolType[]): boolean {
  return !item.typeId && !item.size
    && types.some((t) => t.size && foldText(t.name) === foldText(item.name));
}

/** Emin olunmayan aletin tek dokunuşla verilecek cevapları: önce tahminin kendisi, sonra benzerleri. */
export function guesses(item: DraftItem, types: ToolType[]): Guess[] {
  const like = searchTypes(item.name, types).filter((t) => t.typeId !== item.typeId);
  return [...(sizeMissing(item, types) ? [] : [item]), ...like].slice(0, GUESSES)
    .map(({ name, size }) => ({ name, size }));
}

/** Hepsi aynı aletin ölçüleriyse yalnızca ölçü yazar: "T9", "T10". */
export function guessLabels(list: Guess[]): string[] {
  const onlySize = list.length > 1
    && list.every((g) => g.size && foldText(g.name) === foldText(list[0].name));
  return list.map((g) => (onlySize ? g.size! : fullName(g)));
}

export function sameChoice(a: Choice | null, b: Choice | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  return a.kind !== 'transfer' || a.toolId === (b as { toolId: string }).toolId;
}

export function planItems(items: DraftItem[], types: ToolType[], myId: string): PlannedItem[] {
  const claimed = new Map<string, number>();
  const transferred = new Set<string>();

  return items.map((drafted) => {
    if (drafted.sent) {
      return {
        item: drafted, options: [{ choice: drafted.sent, unit: null }], selected: drafted.sent,
        available: 0, mine: 0, nameMissing: false,
      };
    }
    // Tanıma bittiğinde liste gelmemiş veya eskiydiyse alet kayıtsız görünür; adına yeniden bakılır.
    const type = types.find((t) => t.typeId === drafted.typeId)
      ?? findType(drafted.name, drafted.size, types);
    const item = type ? { ...drafted, typeId: type.typeId } : drafted;
    const nameMissing = item.name.trim().length < 2;
    if (!type || !item.sure) {
      const choice: Choice = { kind: 'new_type' };
      return {
        item, options: [{ choice, unit: null }],
        selected: nameMissing || !item.sure ? null : choice,
        available: 0, mine: 0, nameMissing,
      };
    }

    const available =
      type.units.filter((u) => u.status === 'available').length - (claimed.get(type.typeId) ?? 0);
    const mine = type.units.filter((u) => u.holderId === myId).length;
    const elsewhere = type.units.filter(
      (u) => u.status !== 'available' && u.holderId !== myId && !transferred.has(u.toolId));

    const options: Option[] = [];
    if (available > 0) options.push({ choice: { kind: 'existing' }, unit: null });
    for (const unit of elsewhere) {
      options.push({ choice: { kind: 'transfer', toolId: unit.toolId }, unit });
    }
    options.push({ choice: { kind: 'new_unit' }, unit: null });

    const chosen = options.find((o) => sameChoice(o.choice, item.choice))?.choice;
    let selected: Choice | null = chosen ?? null;
    if (!selected && available > 0) selected = { kind: 'existing' };
    // Hepsi dışarıdaysa tahmin etme: yanlış tahmin kayıtta hayalet alet yaratır.
    if (!selected && elsewhere.length === 0 && mine === 0) selected = { kind: 'new_unit' };

    if (selected?.kind === 'existing') {
      claimed.set(type.typeId, (claimed.get(type.typeId) ?? 0) + 1);
    }
    if (selected?.kind === 'transfer') transferred.add(selected.toolId);
    return { item, options, selected, available, mine, nameMissing };
  });
}

export function toTakeItem(planned: PlannedItem, photoPath: string | null): TakeItem {
  const { item, selected } = planned;
  if (!selected) throw new Error('Seçim yapılmamış alet kaydedilemez');
  if (selected.kind === 'transfer') {
    return { kind: 'transfer', toolId: selected.toolId, photoPath };
  }
  if (selected.kind === 'new_type') {
    return {
      kind: 'new_type', ...splitSize(item.name, item.size), category: item.category, photoPath,
    };
  }
  return { kind: selected.kind, typeId: item.typeId!, photoPath };
}
