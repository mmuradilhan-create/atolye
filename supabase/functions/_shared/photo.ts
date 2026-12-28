/** Modelin fotoğrafı küçültmeden okuduğu sınır. Bundan büyüğü API'de küçültülür ve kutular kayar. */
const MAX_EDGE = 2576;
const MAX_TILES = 4784;
const TILE = 28;
const MAX_BASE64 = 4_000_000;

export type Photo = { base64: string; width: number; height: number };

export class BadPhoto extends Error {}

export function checkPhoto(value: unknown): Photo {
  const v = value as Partial<Photo> | null;
  const ok = v && typeof v.base64 === "string" &&
    Number.isInteger(v.width) && Number.isInteger(v.height) &&
    v.width! >= 64 && v.height! >= 64 && v.width! <= MAX_EDGE && v.height! <= MAX_EDGE &&
    Math.ceil(v.width! / TILE) * Math.ceil(v.height! / TILE) <= MAX_TILES &&
    v.base64.length > 100 && v.base64.length <= MAX_BASE64 &&
    v.base64.startsWith("/9j/"); // JPEG imzası
  if (!ok) throw new BadPhoto("photo_invalid");
  return { base64: v.base64!, width: v.width!, height: v.height! };
}

/** Fotoğrafın 0-1 arası oranları; uygulama orijinal fotoğrafı buna göre keser. */
export type Box = { x: number; y: number; width: number; height: number };

/** Modelin verdiği pikselleri orana çevirir; kutu bozuksa null. */
export function toBox(
  c: { x1: number; y1: number; x2: number; y2: number },
  photo: Photo,
): Box | null {
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max) / max;
  const left = clamp(Math.min(c.x1, c.x2), photo.width);
  const right = clamp(Math.max(c.x1, c.x2), photo.width);
  const top = clamp(Math.min(c.y1, c.y2), photo.height);
  const bottom = clamp(Math.max(c.y1, c.y2), photo.height);
  const usable = right - left > 0.005 && bottom - top > 0.005;
  return usable ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}

// Fotoğraf Files API'ye yüklenmez, yalnızca istekle birlikte gider: orada dosya kalmaz.
export const imageBlock = (base64: string) => ({
  type: "image" as const,
  source: { type: "base64" as const, media_type: "image/jpeg" as const, data: base64 },
});
