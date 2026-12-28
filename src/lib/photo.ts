import {
  ImageManipulator, SaveFormat, type ImageManipulatorContext, type ImageRef,
} from 'expo-image-manipulator';

import { toAppError } from './errors';
import { photoSize } from './photo-size';
import type { Box, Photo } from './types';

/** Listede ve alet ekranında görünen kesilmiş fotoğraf. */
const CROP_EDGE = 640;
/** Büyütünce açılan fotoğraf. 12 MP telefon fotoğrafı küçülmez; daha büyüğü her telefonda açılmaz. */
const FULL_EDGE = 4096;
/** Kesilen parçanın kenarında bırakılan pay. */
const CROP_MARGIN = 0.03;

export type RawPhoto = { uri: string; width: number; height: number };

/** Açılmış fotoğraf bellekte 50 MB tutabilir; işi biten hemen bırakılır. */
async function render<T>(context: ImageManipulatorContext, work: (image: ImageRef) => Promise<T>) {
  try {
    const image = await context.renderAsync();
    try {
      return await work(image);
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

function save(context: ImageManipulatorContext): Promise<Photo> {
  return render(context, async (image) => {
    const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
    if (!saved.base64) throw new Error('Fotoğraf kaydedilemedi');
    return {
      uri: saved.uri,
      // Web'de "data:image/jpeg;base64," önekiyle gelebiliyor.
      base64: saved.base64.replace(/^data:[^,]*,/, ''),
      width: saved.width,
      height: saved.height,
    };
  });
}

function shrink(context: ImageManipulatorContext, width: number, height: number, edge: number) {
  if (Math.max(width, height) <= edge) return context;
  return context.resize(width >= height ? { width: edge } : { height: edge });
}

function cropArea(raw: RawPhoto, box: Box) {
  const left = Math.max(0, box.x - CROP_MARGIN);
  const top = Math.max(0, box.y - CROP_MARGIN);
  const right = Math.min(1, box.x + box.width + CROP_MARGIN);
  const bottom = Math.min(1, box.y + box.height + CROP_MARGIN);
  const originX = Math.floor(left * raw.width);
  const originY = Math.floor(top * raw.height);
  return {
    originX, originY,
    width: Math.max(1, Math.min(raw.width - originX, Math.round((right - left) * raw.width))),
    height: Math.max(1, Math.min(raw.height - originY, Math.round((bottom - top) * raw.height))),
  };
}

/** Tanımaya giden ve listede görünen küçük fotoğraf. Yeniden kaydetmek konum gibi gizli bilgileri de siler. */
export async function normalizePhoto(raw: RawPhoto): Promise<Photo> {
  return save(ImageManipulator.manipulate(raw.uri).resize(photoSize(raw)));
}

/**
 * Aletleri orijinal fotoğraftan keser; küçük aletler net kalsın diye küçültülmüşten değil. Orijinal
 * belleğe bir kez açılır. Kesilemeyen parça null döner, ötekiler etkilenmez.
 */
export async function cropPhotos(raw: RawPhoto, boxes: Box[]): Promise<(Photo | null)[]> {
  const crops: (Photo | null)[] = boxes.map(() => null);
  if (boxes.length === 0) return crops;
  try {
    await render(ImageManipulator.manipulate(raw.uri), async (original) => {
      for (const [i, box] of boxes.entries()) {
        const area = cropArea(raw, box);
        const context = ImageManipulator.manipulate(original).crop(area);
        crops[i] = await save(shrink(context, area.width, area.height, CROP_EDGE))
          .catch((e) => { toAppError(e); return null; });
      }
    });
  } catch (e) {
    toAppError(e);
  }
  return crops;
}

/** Fotoğrafın (kutu verilirse içindeki aletin) küçültülmemiş hali. */
export async function fullPhoto(raw: RawPhoto, box: Box | null): Promise<Photo> {
  const context = ImageManipulator.manipulate(raw.uri);
  const area = box && cropArea(raw, box);
  if (area) context.crop(area);
  const { width, height } = area ?? raw;
  return save(shrink(context, width, height, FULL_EDGE));
}
