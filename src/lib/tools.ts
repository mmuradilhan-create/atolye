import type { LoanedUnit, ToolType, ToolUnit } from './types';

const PLAIN: Record<string, string> = {
  İ: 'i', I: 'i', ı: 'i', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ş: 's', ş: 's', Ö: 'o', ö: 'o', Ç: 'c', ç: 'c',
};

const plain = (text: string) => text.replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => PLAIN[c]).toLowerCase();

/** Veritabanındaki public.fold_text ile aynı: büyük harf, boşluk ve Türkçe karakter fark etmez. */
export function foldText(text: string): string {
  return plain(text).replace(/\s+/g, '');
}

/** Veritabanındaki public.type_key ile aynı: ölçü ada da yazılsa aynı alettir. */
export function typeKey(name: string, size: string | null): string {
  return foldText(name + (size ?? ''));
}

export function fullName(t: { name: string; size: string | null }): string {
  return t.size ? `${t.name} ${t.size}` : t.name;
}

// numeric: 2 mm, 10 mm'den önce gelsin.
const byName = new Intl.Collator('tr', { numeric: true });

export function groupTypes(units: ToolUnit[]): ToolType[] {
  const byId = new Map<string, ToolType>();
  for (const u of units) {
    let type = byId.get(u.typeId);
    if (!type) {
      type = {
        typeId: u.typeId, name: u.name, size: u.size, category: u.category,
        photoPath: null, units: [],
      };
      byId.set(u.typeId, type);
    }
    type.photoPath ??= u.photoPath;
    type.units.push(u);
  }
  const types = [...byId.values()];
  types.forEach((t) => t.units.sort((a, b) => a.unitNo - b.unitNo));
  return types.sort((a, b) => byName.compare(fullName(a), fullName(b)));
}

export function matchType(
  name: string, size: string | null, types: ToolType[],
): ToolType | undefined {
  const key = typeKey(name, size);
  return types.find((t) => typeKey(t.name, t.size) === key);
}

/** "13mm", "13'lük", "13 numara" hep 13 olur; "2,5" ile "2.5" aynıdır. */
function queryWords(query: string): string[] {
  return plain(query)
    .replace(/(\d),(?=\d)/g, '$1.')
    .replace(/(\d)\s*(?:mm|numara|no|['’]?l[iu]k)(?![a-z])/g, '$1 ')
    .replace(/([a-z]{3})(?=\d)|(\d)(?=[a-z]{3})/g, '$& ')
    .split(/[\s,;]+/).filter(Boolean);
}

type SearchText = { size: string; name: string; words: string[]; category: string; holders: string[] };

function searchText(t: ToolType, withHolders: boolean): SearchText {
  const digits = (text: string) => plain(text).replace(/(\d),(?=\d)/g, '$1.').replace(/(\d)\s+(?=\d)/g, '$1|');
  return {
    size: foldText(digits(t.size ?? '')), name: foldText(digits(t.name)),
    words: plain(t.name).split(/\s+/), category: foldText(t.category),
    holders: withHolders
      ? t.units.flatMap((u) => (u.holderName ? plain(u.holderName).split(/\s+/) : [])) : [],
  };
}

/** Kelime alete ne kadar iyi uyuyor: 0 en iyi, null uymuyor. */
function fit(word: string, t: SearchText): number | null {
  if (/\d/.test(word)) {
    // Ölçünün kendisi (13 → 13 mm), aralığın ucu (13 → 12-13 mm), başı (13 → 130 mm).
    if (t.size.startsWith(word) && !/\d/.test(t.size.slice(word.length))) return 0;
    let best: number | null = null;
    for (const text of [t.size, t.name]) {
      for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
        // 3 yazınca 13 mm, 5 yazınca 2.5 mm çıkmasın.
        if (/^\d/.test(word) && /[\d.]/.test(text[i - 1] ?? '')) continue;
        best = Math.min(best ?? 2, /[\d.]/.test(text[i + word.length] ?? '') ? 2 : 1);
      }
    }
    return best;
  }
  // Türkçede aletin ne olduğunu son kelime söyler: "matkap" yazan akülü matkabı arar, matkap ucunu değil.
  if (t.words.at(-1)!.startsWith(word)) return t.words.length === 1 ? 0 : 1;
  if (t.words.some((w) => w.startsWith(word))) return 2;
  if (t.name.includes(word) || t.size.includes(word)) return 3;
  if (t.category.includes(word)) return 4;
  return t.holders.some((h) => h.includes(word)) ? 5 : null;
}

/** Tek harf yanlış, eksik, fazla veya yer değiştirmiş; ya da sonuna ek gelmiş (penseler). */
function almost(word: string, target: string): boolean {
  let i = 0;
  while (i < word.length && word[i] === target[i]) i++;
  return i === word.length || (i > 3 && i === target.length)
    || target.startsWith(word.slice(i + 1), i + 1)
    || target.startsWith(word.slice(i), i + 1)
    || target.startsWith(word.slice(i + 1), i)
    || (word[i] === target[i + 1] && word[i + 1] === target[i]
      && target.startsWith(word.slice(i + 2), i + 2));
}

/** En iyi uyan önce. Yazım hatası yalnızca doğru yazılışla hiçbir şey çıkmayınca hoş görülür. */
export function searchTypes(query: string, types: ToolType[], withHolders = false): ToolType[] {
  const words = queryWords(query);
  if (words.length === 0) return types;
  const texts = types.map((type) => ({ type, text: searchText(type, withHolders) }));
  const find = (rank: typeof fit) => texts.flatMap(({ type, text }) => {
    let total = 0;
    for (const word of words) {
      const one = rank(word, text);
      if (one === null) return [];
      total += one;
    }
    return [{ type, total }];
  }).sort((a, b) => a.total - b.total).map((r) => r.type);

  const exact = find(fit);
  if (exact.length > 0) return exact;
  return find((word, t) => {
    const good = fit(word, t);
    // 13 ile 14 ayrı alettir, rakamda hata aranmaz.
    if (good !== null || word.length < 4 || /\d/.test(word)) return good;
    const near = (names: string[]) => names.some((name) => almost(word, name));
    return near([...t.words, t.name]) ? 6 : near([t.category, ...t.holders]) ? 9 : null;
  });
}

/** Ölçüsüz arama; kayıtta ölçü yazmıyor olabilir. Aramada ölçü yoksa boş döner. */
export function withoutSize(query: string): string {
  const words = queryWords(query);
  const rest = words.filter((w) => !/\d/.test(w));
  return rest.length < words.length ? rest.join(' ') : '';
}

export type Filter = 'available' | 'out' | 'late' | 'lost' | 'broken';
const FILTERS: Filter[] = ['available', 'out', 'late', 'lost', 'broken'];

export function inFilter(u: ToolUnit, filter: Filter): boolean {
  return filter === 'late' ? isLoaned(u) && u.dueAt.getTime() <= Date.now() : u.status === filter;
}

/** Durumlar ve alet sayıları; sayısı sıfır olan çıkmaz. Geciken, dışarıda olanın da içindedir. */
export function countFilters(types: ToolType[]): { filter: Filter; count: number }[] {
  const units = types.flatMap((t) => t.units);
  return FILTERS.map((filter) => ({ filter, count: units.filter((u) => inFilter(u, filter)).length }))
    .filter((f) => f.count > 0);
}

/** Listedeki kategoriler ve alet sayıları; çok aleti olan önce, "Diğer" sonda. */
export function countCategories(types: ToolType[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const t of types) counts.set(t.category, (counts.get(t.category) ?? 0) + t.units.length);
  const last = (name: string) => Number(name === 'Diğer');
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) =>
    last(a.name) - last(b.name) || b.count - a.count || a.name.localeCompare(b.name, 'tr'));
}

export function isLoaned(u: ToolUnit): u is LoanedUnit {
  return u.loanId !== null && u.dueAt !== null;
}

/** Ödünçtekiler, süresi en önce dolan başta. */
export function loaned(units: ToolUnit[]): LoanedUnit[] {
  return units.filter(isLoaned).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}
