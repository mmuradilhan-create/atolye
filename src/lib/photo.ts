import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { recognitionSize } from './photo-size';
import type { Box, Photo } from './types';

/** Depoda saklanan fotoğraf; yer kaplamasın diye tanımaya gidenden küçük. */
const STORED_EDGE = 1568;
const CROP_EDGE = 640;
/** Kesilen parçanın kenarında bırakılan pay. */
const CROP_MARGIN = 0.03;

export type RawPhoto = { uri: string; width: number; height: number };

async function save(
  context: ReturnType<typeof ImageManipulator.manipulate>, compress: number,
): Promise<Photo> {
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
  if (!saved.base64) throw new Error('Fotoğraf kaydedilemedi');
  return {
    uri: saved.uri,
    // Web'de "data:image/jpeg;base64," önekiyle gelebiliyor.
    base64: saved.base64.replace(/^data:[^,]*,/, ''),
    width: saved.width,
    height: saved.height,
  };
}

function shrink(width: number, height: number, edge: number) {
  if (Math.max(width, height) <= edge) return null;
  return width >= height ? { width: edge } : { height: edge };
}

/** Saklanacak fotoğraf. Yeniden kaydetmek konum gibi gizli bilgileri de siler. */
export async function normalizePhoto(raw: RawPhoto): Promise<Photo> {
  const context = ImageManipulator.manipulate(raw.uri);
  const size = shrink(raw.width, raw.height, STORED_EDGE);
  if (size) context.resize(size);
  return save(context, 0.8);
}

/** Tanımaya gidecek fotoğraf: modelin okuyabildiği en büyük boyut. Saklanmaz. */
export async function photoForRecognition(raw: RawPhoto): Promise<Photo> {
  const context = ImageManipulator.manipulate(raw.uri).resize(recognitionSize(raw));
  return save(context, 0.8);
}

/** Tek bir aleti orijinal fotoğraftan keser; küçük aletler net kalsın diye küçültülmüşten değil. */
export async function cropPhoto(raw: RawPhoto, box: Box): Promise<Photo> {
  const left = Math.max(0, box.x - CROP_MARGIN);
  const top = Math.max(0, box.y - CROP_MARGIN);
  const right = Math.min(1, box.x + box.width + CROP_MARGIN);
  const bottom = Math.min(1, box.y + box.height + CROP_MARGIN);
  const originX = Math.floor(left * raw.width);
  const originY = Math.floor(top * raw.height);
  const width = Math.max(1, Math.min(raw.width - originX, Math.round((right - left) * raw.width)));
  const height =
    Math.max(1, Math.min(raw.height - originY, Math.round((bottom - top) * raw.height)));

  const context = ImageManipulator.manipulate(raw.uri).crop({ originX, originY, width, height });
  const size = shrink(width, height, CROP_EDGE);
  if (size) context.resize(size);
  return save(context, 0.8);
}
