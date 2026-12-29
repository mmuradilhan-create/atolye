import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { countPhotoSize } from './count';
import type { RawPhoto } from './photo';
import type { Photo } from './types';

/** Sayımda tanımaya giden ve saklanan fotoğraf. Yeniden kaydetmek konum gibi gizli bilgileri de siler. */
export async function countPhoto(raw: RawPhoto): Promise<Photo> {
  const context = ImageManipulator.manipulate(raw.uri).resize(countPhotoSize(raw));
  try {
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
      if (!saved.base64) throw new Error('Fotoğraf kaydedilemedi');
      return {
        uri: saved.uri, width: saved.width, height: saved.height,
        // Web'de "data:image/jpeg;base64," önekiyle gelebiliyor.
        base64: saved.base64.replace(/^data:[^,]*,/, ''),
      };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}
