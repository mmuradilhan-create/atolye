import { fullName, groupTypes } from './tools.ts';
import type { ToolUnit } from './types';

const PLACE = { available: 'atölyede', out: 'dışarıda', lost: 'kayıp', broken: 'bozuk' } as const;

/** Atölye silinmeden önce saklanacak alet listesi: "- Pense: 2 atölyede, Ahmet Usta". */
export function toolList(units: ToolUnit[]): string {
  return groupTypes(units).map((type) => {
    const counts = new Map<string, number>();
    for (const u of type.units) {
      const place = u.holderName ?? PLACE[u.status];
      counts.set(place, (counts.get(place) ?? 0) + 1);
    }
    return `- ${fullName(type)}: ${[...counts].map(([place, n]) => (n > 1 ? `${n} ${place}` : place)).join(', ')}`;
  }).join('\n');
}
