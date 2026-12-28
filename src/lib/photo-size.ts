/**
 * API fotoğrafı 28x28'lik kareler üzerinden ücretlendirir; masrafın çoğu fotoğraftır. Bu boyutla
 * gerçek alet fotoğraflarında tanıma ve eksik bulma, üç kat büyüğüyle aynı sonucu verdi.
 */
const MAX_EDGE = 1568;
const MAX_TILES = 1568;
const TILE = 28;

export type Size = { width: number; height: number };

const fits = ({ width, height }: Size) =>
  Math.max(width, height) <= MAX_EDGE
  && Math.ceil(width / TILE) * Math.ceil(height / TILE) <= MAX_TILES;

/** Tanımaya giden ve saklanan fotoğrafın boyutu. Aletler bundan değil, orijinalden kesilir. */
export function photoSize(original: Size): Size {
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
