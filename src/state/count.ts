import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';

import { backend } from '@/lib/backend';
import type { Counting } from '@/lib/count';
import { countPhoto } from '@/lib/count-photo';
import { AppError, toAppError, type ErrorCode } from '@/lib/errors';
import { keepFull } from '@/lib/full-photos';
import type { RawPhoto } from '@/lib/photo';
import type { Photo } from '@/lib/types';
import { useMe } from './session';

/** Kalabalık panonun cevabı uzun sürebilir; bundan sonrası beklenmez. */
const WAIT_MS = 60_000;
/** Aynı anda bu kadar fotoğraf gönderilir; gerisi sırada bekler. */
const AT_ONCE = 2;

/** Elle ekleme önerilmez: sayımda alet elle yazılmaz. */
const TEXTS: Partial<Record<ErrorCode, string>> = {
  daily_limit: 'Bugünkü fotoğraf hakkın doldu. Sayıma yarın kaldığın yerden devam et.',
  monthly_limit: 'Atölyenin bu ayki fotoğraf hakkı doldu.',
  too_slow: 'Fotoğrafa bakmak çok uzun sürdü. Tekrar dene ya da yeri iki fotoğrafa böl.',
  recognition_failed: 'Fotoğrafa şu an bakılamıyor. Biraz sonra tekrar dene.',
  no_answer: 'Fotoğraftaki aletler anlaşılamadı. Yeniden çek.',
};
export const countError = (e: unknown) => {
  const error = toAppError(e);
  return TEXTS[error.code] ?? error.message;
};

/** Çekilmiş ama sonucu henüz sayıma yazılmamış fotoğraf. */
export type CountJob = {
  countId: string; placeId: string; raw: RawPhoto;
  state: 'waiting' | 'working' | 'failed'; error: string | null;
};
/** Yarıda kalan denemede bitmiş adımlar yinelenmez. */
type Done = { photo?: Photo; path?: string; recognitionId?: string };

/**
 * Kişi bir yeri çekip ötekine geçerken fotoğraflar arkada gönderilir; ekrandan çıkınca da sürer. Bu
 * yüzden durum ekranda değil burada durur. owner: başka hesapla girilirse eskisinin sayımı görünmez.
 */
type Store = { owner: string | null; data: Counting | null; error: string | null; jobs: CountJob[] };
const EMPTY: Store = { owner: null, data: null, error: null, jobs: [] };
let store = EMPTY;
const done = new WeakMap<RawPhoto, Done>();
const listeners = new Set<() => void>();

const set = (part: Partial<Store>) => {
  store = { ...store, ...part };
  listeners.forEach((l) => l());
};
const setJob = (raw: RawPhoto, part: Partial<CountJob>) =>
  set({ jobs: store.jobs.map((j) => (j.raw === raw ? { ...j, ...part } : j)) });

async function load(owner: string) {
  if (store.owner !== owner) set({ ...EMPTY, owner });
  try {
    const data = await backend.counting();
    if (store.owner === owner) set({ data, error: null });
  } catch (e) {
    if (store.owner === owner) set({ error: countError(e) });
  }
}

/** Sayımı değiştiren işlemler: sonra yeniden okunur ki ekran sunucudakini göstersin. */
async function change(work: () => Promise<unknown>) {
  const { owner } = store;
  await work();
  if (owner) await load(owner);
}

async function send(job: CountJob) {
  const { raw, countId, placeId } = job;
  const step = done.get(raw) ?? {};
  done.set(raw, step);
  setJob(raw, { state: 'working', error: null });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const photo = (step.photo ??= await countPhoto(raw));
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new AppError('too_slow')), WAIT_MS);
    });
    await Promise.race([late, Promise.all([
      step.path ?? backend.uploadPhoto(photo).then((path) => { step.path = path; }),
      step.recognitionId ?? backend.recognizeCount(photo).then((id) => { step.recognitionId = id; }),
    ])]);
    const photoPath = step.path!;
    // Bu arada yeniden çekildiyse eski fotoğraf yenisinin üstüne yazılmasın.
    if (!store.jobs.some((j) => j.raw === raw)) return;
    await change(() => backend.saveCountPhoto({
      countId, placeId, photoPath, width: photo.width, height: photo.height,
      recognitionId: step.recognitionId!,
    }));
    void keepFull(raw, [{ path: photoPath, box: null }]);
    set({ jobs: store.jobs.filter((j) => j.raw !== raw) });
  } catch (e) {
    setJob(raw, { state: 'failed', error: countError(e) });
  } finally {
    clearTimeout(timer);
    pump();
  }
}

function pump() {
  const working = store.jobs.filter((j) => j.state === 'working').length;
  store.jobs.filter((j) => j.state === 'waiting').slice(0, Math.max(0, AT_ONCE - working))
    .forEach((j) => void send(j));
}

/** Aynı yer yeniden çekildiyse bekleyen eskisinin yerine geçer. */
export function sendCountPhoto(countId: string, placeId: string, raw: RawPhoto) {
  const others = store.jobs.filter((j) => j.placeId !== placeId);
  set({ jobs: [...others, { countId, placeId, raw, state: 'waiting', error: null }] });
  pump();
}

export function retryCountPhoto(job: CountJob) {
  setJob(job.raw, { state: 'waiting', error: null });
  pump();
}

export function useCount() {
  const { id } = useMe();
  const now = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => store, () => store);
  const reload = useCallback(() => load(id), [id]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const { data, error, jobs } = now.owner === id ? now : EMPTY;
  const open = data?.open ?? null;
  return { data, open, error, jobs: jobs.filter((j) => j.countId === open?.countId), reload, change };
}
