// Örnek atölyenin çizilmiş fotoğrafları. Ziyaretçiden kamera izni istenmez, "çekilen" fotoğraf budur.
import { Asset } from 'expo-asset';

import type { RawPhoto } from './photo';
import type { Box, Detection } from './types';

export type SampleShot = 'take' | 'return';

export const SAMPLE_SHOT: Record<SampleShot, number> = {
  take: require('@/assets/ornek/tezgah.webp'),
  return: require('@/assets/ornek/pano.webp'),
};

const TOOLS: Record<string, number> = {
  pense: require('@/assets/ornek/pense.webp'),
  matkap: require('@/assets/ornek/matkap.webp'),
  tornavida: require('@/assets/ornek/tornavida.webp'),
  anahtar: require('@/assets/ornek/anahtar.webp'),
  metre: require('@/assets/ornek/metre.webp'),
  taslama: require('@/assets/ornek/taslama.webp'),
  bant: require('@/assets/ornek/bant.webp'),
  cekic: require('@/assets/ornek/cekic.webp'),
  pano: SAMPLE_SHOT.return,
};

async function open(module: number) {
  const { name, type, hash, uri, width, height } = Asset.fromModule(module);
  // Android'de fromModule uygulamanın içindeki resmin yalnızca adını verir ve inmiş sayar; fotoğraf işleme
  // gerçek dosya ister. Yeni Asset resmi önbelleğe kopyalar.
  const file = await new Asset({ name, type, hash, uri, width, height }).downloadAsync();
  return { uri: file.localUri ?? file.uri, width: file.width ?? 900, height: file.height ?? 1200 };
}

export const samplePhoto = (shot: SampleShot): Promise<RawPhoto> => open(SAMPLE_SHOT[shot]);

const PREFIX = 'ornek:';
export const samplePath = (name: string) => PREFIX + name;
/** Örnek aletin çizimi; kişinin örnekte "çektiği" fotoğraf zaten telefondaki dosyadır. */
export async function sampleUrl(path: string): Promise<string> {
  return path.startsWith(PREFIX) ? (await open(TOOLS[path.slice(PREFIX.length)])).uri : path;
}

const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });

/** Çizimlerdeki aletlerin yeri. Tornavidanın ölçüsü okunmaz; uygulama bunu kişiye sorar. */
export const SAMPLE_TOOLS: (Pick<Detection, 'name' | 'size' | 'category'> & Record<SampleShot, Box>)[] = [
  {
    name: 'Pense', size: null, category: 'Pense',
    take: box(0.146, 0.09, 0.208, 0.362), return: box(0.134, 0.141, 0.209, 0.362),
  },
  {
    name: 'Akülü matkap', size: '18 V', category: 'Elektrikli alet',
    take: box(0.424, 0.129, 0.514, 0.313), return: box(0.412, 0.167, 0.515, 0.313),
  },
  {
    name: 'Düz tornavida', size: null, category: 'Tornavida',
    take: box(0.078, 0.503, 0.838, 0.077), return: box(0.097, 0.538, 0.801, 0.073),
  },
  {
    name: 'Kombine anahtar', size: '13 mm', category: 'Anahtar',
    take: box(0.161, 0.676, 0.668, 0.115), return: box(0.176, 0.72, 0.639, 0.11),
  },
];
