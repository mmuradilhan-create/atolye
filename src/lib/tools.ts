import type { LoanedUnit, ToolType, ToolUnit } from './types';

const PLAIN: Record<string, string> = {
  İ: 'i', I: 'i', ı: 'i', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ş: 's', ş: 's', Ö: 'o', ö: 'o', Ç: 'c', ç: 'c',
};

/** Veritabanındaki public.fold_text ile aynı: büyük harf, boşluk ve Türkçe karakter fark etmez. */
export function foldText(text: string): string {
  return text.replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => PLAIN[c]).toLowerCase().replace(/\s+/g, '');
}

export function typeKey(name: string, size: string | null): string {
  return `${foldText(name)}|${foldText(size ?? '')}`;
}

export function fullName(t: { name: string; size: string | null }): string {
  return t.size ? `${t.name} ${t.size}` : t.name;
}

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
  return types.sort((a, b) => fullName(a).localeCompare(fullName(b), 'tr'));
}

export function matchType(
  name: string, size: string | null, types: ToolType[],
): ToolType | undefined {
  const key = typeKey(name, size);
  return types.find((t) => typeKey(t.name, t.size) === key);
}

export function searchTypes(query: string, types: ToolType[]): ToolType[] {
  const words = query.trim().split(/\s+/).map(foldText);
  return types.filter((t) => {
    const text = foldText(`${t.name}${t.size ?? ''}${t.category}`);
    return words.every((w) => text.includes(w));
  });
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
