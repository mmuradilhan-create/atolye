/** Sunucudaki sınırla aynı (supabase/functions/recognize/core.ts). */
const MAX_EDGE = 2576;
const MAX_TILES = 4784;
const TILE = 28;

export type Size = { width: number; height: number };

const fits = ({ width, height }: Size) =>
  Math.max(width, height) <= MAX_EDGE
  && Math.ceil(width / TILE) * Math.ceil(height / TILE) <= MAX_TILES;

/**
 * Modelin küçültmeden okuyabildiği en büyük boyut. Aletin üzerindeki yazılar ancak böyle okunur;
 * sınır aşılırsa fotoğraf karşı tarafta küçülür ve kesme kutuları kayar.
 */
export function recognitionSize(original: Size): Size {
  if (fits(original)) return original;
  const long = Math.max(original.width, original.height);
  const at = (edge: number): Size => ({
    width: Math.max(1, Math.round((original.width * edge) / long)),
    height: Math.max(1, Math.round((original.height * edge) / long)),
  });
  let edge = Math.min(long, MAX_EDGE);
  while (!fits(at(edge))) edge -= 1;
  return at(edge);
}
