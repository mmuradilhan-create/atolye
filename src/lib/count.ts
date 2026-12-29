// Sayım kuralları: fotoğraflarda görülenler ile kayıt karşılaştırılır. Alet tek tek değil tür olarak
// sayılır; aynı iki penseden hangisinin görüldüğü fotoğraftan anlaşılmaz.
import { CONSUMABLE } from '../../supabase/functions/_shared/categories.ts';
import { groupTypes } from './tools.ts';
import type { Box, LoanedUnit, ToolType, ToolUnit } from './types';

/** Sayım fotoğrafında görülen tek nesne (supabase/functions/count/core.ts ile aynı). */
export type CountItem = {
  name: string;
  size: string | null;
  /** Bu alet olabilecek kayıtlı türler. Boşsa listede yok. */
  options: string[];
  typeId: string | null;
  /** Hangisi olduğunu kişi söyleyecek. */
  open: boolean;
  box: Box;
};
/** Tek fotoğrafa sığan kısım: "Pano 1". photoPath: en son çekilen hali. */
export type CountPlace = { placeId: string; name: string; photoPath: string | null };
export type CountPhoto = {
  placeId: string; photoPath: string; width: number; height: number; items: CountItem[]; at: Date;
};
export type OpenCount = {
  countId: string; startedAt: Date; startedBy: string;
  photos: CountPhoto[];
  /** Fotoğrafta çıkmayıp yerinde görülenler: tür → adet. */
  byHand: Record<string, number>;
  /** Sayım başladıktan sonra geri gelen, eklenen veya bulunan aletler. */
  moved: string[];
};
export type Unseen = {
  typeId: string; name: string; size: string | null; units: number;
  /** Görülmedi değil, emin olunamadı. */
  unsure: boolean;
};
export type LastCount = { finishedAt: Date; expected: number; seen: number; unseen: Unseen[] };
export type Counting = {
  /** Kaç ayda bir sayılacak: 3 veya 12. */
  months: number;
  places: CountPlace[]; open: OpenCount | null; last: LastCount | null;
};

export type CountLine = { type: ToolType; expected: number; seen: number; missing: number };
/** Fotoğrafta görülen ama ölçüsü okunamayan aletler, birbirinin yerine geçebilen türler arasında. */
export type CountGroup = { lines: CountLine[]; doubts: number; missing: number };
/** Atölyede olması gerekenden fazla görülen alet. Kayıt yanlış olabilir. */
export type CountExtra = { type: ToolType; lost: ToolUnit | null; out: LoanedUnit | null };
export type CountResult = {
  expected: number; seen: number;
  unseen: CountLine[]; groups: CountGroup[]; extras: CountExtra[];
  /** Listede karşılığı olmayanların adları. */
  unlisted: string[];
  out: number;
};

const available = (type: ToolType) => type.units.filter((u) => u.status === 'available');

/**
 * Yanlış "görüldü" en kötü hatadır, o alet bir daha aranmaz. Bu yüzden arada kalan her durum
 * "görülmedi" ya da "emin olunamadı" sayılır; onun bedeli yalnızca yerine bir kez bakmaktır.
 */
export function countResult(units: ToolUnit[], count: OpenCount): CountResult {
  const extras: CountExtra[] = [];
  const lines = groupTypes(units).map((type): CountLine => {
    const photographed = count.photos
      .flatMap((p) => p.items.filter((i) => i.typeId === type.typeId).map(() => p.at));
    // Yeri çekildikten sonra alınan alet fotoğraftadır ama artık dışarıda; ötekinin yerine sayılmasın.
    const out = type.units.filter((u): u is LoanedUnit => u.status === 'out');
    const before: LoanedUnit[] = [];
    for (const u of out) {
      const i = photographed.findIndex((at) => u.takenAt > at);
      if (i >= 0) photographed.splice(i, 1);
      else before.push(u);
    }
    const here = available(type);
    const moved = here.filter((u) => count.moved.includes(u.toolId)).length;
    // Geri gelen alet fotoğraftaki olabilir: toplanmaz, büyüğü alınır.
    const seen = Math.min(here.length,
      Math.max(photographed.length, moved) + (count.byHand[type.typeId] ?? 0));

    const broken = type.units.filter((u) => u.status === 'broken').length;
    if (photographed.length > here.length + broken) {
      const lost = type.units.find((u) => u.status === 'lost') ?? null;
      const loan = lost ? null : before[0] ?? null;
      // Kayıttan fazlası çoğunlukla iki fotoğrafta birden çıkan alettir, söylenmez.
      if (lost || loan) extras.push({ type, lost, out: loan });
    }
    return { type, expected: here.length, seen, missing: here.length - seen };
  });

  const items = count.photos.flatMap((p) => p.items);
  const short = lines.filter((l) => l.missing > 0);
  /** ids: hâlâ aranan türler. all: bu belirsiz aletlerin olabileceği türlerin tamamı. */
  let groups: { ids: string[]; all: string[]; doubts: number }[] = [];
  for (const item of items.filter((i) => i.open)) {
    const ids = item.options.filter((id) => short.some((l) => l.type.typeId === id));
    if (ids.length === 0) continue; // Olabileceği aletlerin hepsi zaten görüldü.
    const touching = groups.filter((g) => g.ids.some((id) => ids.includes(id)));
    groups = [...groups.filter((g) => !touching.includes(g)), {
      ids: [...ids, ...touching.flatMap((g) => g.ids)],
      all: [...item.options, ...touching.flatMap((g) => g.all)],
      doubts: 1 + touching.reduce((n, g) => n + g.doubts, 0),
    }];
  }
  // Elle "yerinde" denen alet, fotoğraftaki belirsiz aletlerden biridir; geriye o kadar az belirsiz kalır.
  groups = groups.map((g) => ({
    ...g, doubts: g.doubts - [...new Set(g.all)].reduce((n, id) => n + (count.byHand[id] ?? 0), 0),
  })).filter((g) => g.doubts > 0);
  const grouped = new Set(groups.flatMap((g) => g.ids));
  const sum = (list: CountLine[], key: 'expected' | 'seen' | 'missing') =>
    list.reduce((n, l) => n + l[key], 0);
  const last = (l: CountLine) => Number(CONSUMABLE.includes(l.type.category));
  return {
    expected: sum(lines, 'expected'), seen: sum(lines, 'seen'),
    // Malzeme bitmiş olabilir; asıl aranacaklar önce gelsin.
    unseen: short.filter((l) => !grouped.has(l.type.typeId)).sort((a, b) => last(a) - last(b)),
    groups: groups.map((g) => {
      const inGroup = short.filter((l) => g.ids.includes(l.type.typeId));
      return { lines: inGroup, doubts: g.doubts, missing: sum(inGroup, 'missing') };
    }),
    extras,
    unlisted: [...new Set(items.filter((i) => !i.open && !i.typeId && i.options.length === 0)
      .map((i) => i.name))].sort((a, b) => a.localeCompare(b, 'tr')),
    out: units.filter((u) => u.status === 'out').length,
  };
}

/** Sonuca yazılacak satırlar. */
export const toUnseen = (r: CountResult): Pick<Unseen, 'typeId' | 'units' | 'unsure'>[] => [
  ...r.unseen.map((l) => ({ typeId: l.type.typeId, units: l.missing, unsure: false })),
  ...r.groups.flatMap((g) => g.lines.map((l) =>
    ({ typeId: l.type.typeId, units: l.missing, unsure: true }))),
];

/**
 * Kayıp bildirilecek kayıt. Aynı aletlerden hangisinin eksik olduğu bilinmez: önce daha önce de
 * görülmeyen, yoksa sonuncusu. Sayım sırasında elden geçen seçilmez.
 */
export function unitToReport(type: ToolType, moved: string[]): ToolUnit | undefined {
  const here = available(type).filter((u) => !moved.includes(u.toolId));
  return here.find((u) => u.unseen) ?? here.at(-1);
}

export function nextCount(last: Date, months: number): Date {
  return new Date(last.getFullYear(), last.getMonth() + months, last.getDate());
}
/** Hiç sayılmadıysa da zamanıdır. */
export const countDue = ({ last, months }: Counting) =>
  !last || nextCount(last.finishedAt, months).getTime() <= Date.now();

export const PLACE_KINDS = ['Pano', 'Dolap', 'Çekmece', 'Raf'] as const;

/** Eldivenle ad yazılmasın: "Çekmece 1", "Çekmece 2"… */
export function newPlaceName(kind: string, places: CountPlace[]): string {
  const taken = new Set(places.map((p) => p.name.toLocaleLowerCase('tr')));
  let no = 1;
  while (taken.has(`${kind} ${no}`.toLocaleLowerCase('tr'))) no++;
  return `${kind} ${no}`;
}

/** Modelin küçültmeden okuduğu en büyük fotoğraf (supabase/functions/_shared/photo.ts ile aynı). */
const MAX_EDGE = 2576;
const MAX_TILES = 4784;
const TILE = 28;

/** Panoda alet küçük görünür; alış fotoğrafının üç katı ayrıntı gider. */
export function countPhotoSize({ width, height }: { width: number; height: number }) {
  const long = Math.max(width, height);
  for (let edge = Math.min(long, MAX_EDGE); ; edge -= 1) {
    const size = {
      width: Math.max(1, Math.round((width * edge) / long)),
      height: Math.max(1, Math.round((height * edge) / long)),
    };
    if (Math.ceil(size.width / TILE) * Math.ceil(size.height / TILE) <= MAX_TILES) return size;
  }
}
