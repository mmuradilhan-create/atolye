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

// Fotoğraf Files API'ye yüklenmez, yalnızca istekle birlikte gider: orada dosya kalmaz.
export const imageBlock = (base64: string) => ({
  type: "image" as const,
  source: { type: "base64" as const, media_type: "image/jpeg" as const, data: base64 },
});
