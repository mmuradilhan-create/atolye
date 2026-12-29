import AsyncStorage from '@react-native-async-storage/async-storage';

import { backend } from './backend';
import { toAppError } from './errors';
import { fullPhoto, type RawPhoto } from './photo';
import type { Box } from './types';

/** path: küçüğünün depodaki yeri. box: fotoğraftan kesilecek alet, null ise tamamı. */
type Job = { raw: RawPhoto; path: string; box: Box | null };

const KEY = 'tam-boy-bekleyen';
let jobs: Job[] | null = null;
let sending = false;

const remember = () => AsyncStorage.setItem(KEY, JSON.stringify(jobs)).catch(toAppError);

async function load(): Promise<Job[]> {
  const saved = jobs ? null : await AsyncStorage.getItem(KEY).catch(() => null);
  jobs ??= saved ? JSON.parse(saved) as Job[] : [];
  return jobs;
}

/** Büyütünce açılan tam boy fotoğrafları sıraya koyar. Arkada yüklenirler, kişi beklemez. */
export async function keepFull(raw: RawPhoto, parts: { path: string; box: Box | null }[]) {
  if (backend.demo) return;
  (await load()).push(...parts.map((part) => ({ raw, ...part })));
  void remember();
  await sendFullPhotos();
}

/**
 * Sıradakileri yükler. İnternet koptuysa veya uygulama kapandıysa kalanlar durur, uygulama yeniden
 * açılınca sürer. Başka nedenle yüklenemeyen atlanır; onun yerine büyütünce küçük hali görünür.
 */
export async function sendFullPhotos() {
  if (sending || backend.demo) return;
  sending = true;
  try {
    const list = await load();
    while (list.length > 0) {
      const { raw, path, box } = list[0];
      try {
        await backend.uploadFull(path, await fullPhoto(raw, box));
      } catch (e) {
        if (toAppError(e).code === 'offline') return;
      }
      list.shift();
      void remember();
    }
  } finally {
    sending = false;
  }
}
