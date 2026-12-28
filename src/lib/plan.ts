// Fotoğraftan gelen her alet için "hangi kayıt?" sorusunu çözer.
// Aynı aletten birden fazla olabildiği için cevap her zaman tek değildir.
import type { TakeItem, ToolType, ToolUnit } from './types';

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
  sure: boolean;
  cropUri: string | null;
  /** Kullanıcının açıkça seçtiği; null ise uygulama önerir. */
  choice: Choice | null;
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

export function sameChoice(a: Choice | null, b: Choice | null): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  return a.kind !== 'transfer' || a.toolId === (b as { toolId: string }).toolId;
}

export function planItems(items: DraftItem[], types: ToolType[], myId: string): PlannedItem[] {
  const claimed = new Map<string, number>();
  const transferred = new Set<string>();

  return items.map((item) => {
    const type = types.find((t) => t.typeId === item.typeId);
    const nameMissing = item.name.trim().length < 2;
    if (!type) {
      const choice: Choice = { kind: 'new_type' };
      return {
        item, options: [{ choice, unit: null }], selected: nameMissing ? null : choice,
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
      kind: 'new_type', name: item.name.trim(), size: item.size?.trim() || null,
      category: item.category, photoPath,
    };
  }
  return { kind: selected.kind, typeId: item.typeId!, photoPath };
}
