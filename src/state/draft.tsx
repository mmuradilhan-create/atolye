import { randomUUID } from 'expo-crypto';
import {
  createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';

import { backend } from '@/lib/backend';
import { dueError } from '@/lib/due-error';
import { AppError, toAppError } from '@/lib/errors';
import { keepFull } from '@/lib/full-photos';
import { cropPhotos, normalizePhoto, type RawPhoto } from '@/lib/photo';
import {
  findType, sizeMissing, splitSize, toTakeItem, type DraftItem, type PlannedItem,
} from '@/lib/plan';
import type { Box, Photo } from '@/lib/types';
import { useTools } from './tools';

/** Tanıma bu sürede bitmezse kişi bekletilmez. */
const RECOGNIZE_MS = 45_000;

type Draft = {
  photo: RawPhoto | null;
  status: 'idle' | 'working' | 'ready';
  /** retry: aynı fotoğrafla bir daha denemek işe yarayabilir. */
  error: { text: string; retry: boolean } | null;
  items: DraftItem[];
  /** Son çıkarılan alet; yanlışlıkla çıkarıldıysa undo ile döner. */
  removed: DraftItem | null;
  start: (raw: RawPhoto) => Promise<void>;
  /** Aynı fotoğrafı yeniden tanıtır. */
  retry: () => void;
  /** Tanımayı beklemeden elle eklemeye geçer; fotoğraf kalır. */
  skip: () => void;
  add: () => string;
  update: (key: string, change: Partial<DraftItem>) => void;
  remove: (key: string) => void;
  undo: () => void;
  save: (planned: PlannedItem[], dueAt: Date) => Promise<void>;
};

const Context = createContext<Draft | null>(null);

export function useDraft(): Draft {
  const value = use(Context);
  if (!value) throw new Error('DraftProvider eksik');
  return value;
}

type Work = {
  raw: RawPhoto | null;
  photo: Photo | null;
  crops: Map<string, { photo: Photo; box: Box }>;
  /** Yüklenenlerin depodaki yeri; kaydetme yarıda kalırsa ikinci denemede baştan yüklenmez. */
  paths: Map<Photo, string>;
  recognitionId: string | null;
} & Saving;
/** asked: süren kaydın içeriği. */
type Saving = { saving: Promise<void> | null; asked: string };
const newWork = (raw: RawPhoto | null = null): Work => ({
  raw, photo: null, crops: new Map(), paths: new Map(), recognitionId: null, saving: null, asked: '',
});

/**
 * Kaydederken geri dönüp yeniden Kaydet'e basılırsa aletler iki kez alınmaz. Liste bu arada
 * değiştiyse öncekinin sonucu beklenir; o kaydedildiyse değişiklik kaydedilmiş gibi gösterilmez.
 */
export async function saveOnce(work: Saving, asked: string, start: () => Promise<void>) {
  if (work.saving && work.asked !== asked
    && await work.saving.then(() => true, () => false)) throw new AppError('already_saved');
  work.asked = asked;
  work.saving ??= start().finally(() => { work.saving = null; });
  await work.saving;
}

async function send(work: Work, planned: PlannedItem[], dueAt: Date) {
  if (!work.raw) throw new AppError('photo_missing');
  const photo = work.photo ??= await normalizePhoto(work.raw);
  const upload = async (p: Photo) => {
    const path = work.paths.get(p) ?? await backend.uploadPhoto(p);
    work.paths.set(p, path);
    return path;
  };
  const [photoPath, ...paths] = await Promise.all([
    upload(photo),
    ...planned.map(({ item }) => {
      const crop = work.crops.get(item.key);
      return crop ? upload(crop.photo) : null;
    }),
  ]);
  await backend.take({
    photoPath: photoPath!, dueAt, recognitionId: work.recognitionId,
    items: planned.map((p, i) => toTakeItem(p, paths[i])),
  });
  void keepFull(work.raw, [
    { path: photoPath!, box: null },
    ...planned.flatMap(({ item }, i) => {
      const box = work.crops.get(item.key)?.box;
      const path = paths[i];
      return box && path ? [{ path, box }] : [];
    }),
  ]);
}

/** Alış sırasındaki taslak. Kaydet'e basılana kadar hiçbir fotoğraf sunucuda saklanmaz. */
export function DraftProvider({ children }: { children: ReactNode }) {
  const [photo, setPhoto] = useState<RawPhoto | null>(null);
  const [status, setStatus] = useState<Draft['status']>('idle');
  const [error, setError] = useState<Draft['error']>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [removed, setRemoved] = useState<{ item: DraftItem; at: number } | null>(null);
  const work = useRef<Work>(newWork());
  const { types, refresh } = useTools();
  // Tanıma saniyeler sürer; cevap gelince o anki liste kullanılır, çekildiği andaki değil.
  const latest = useRef(types);
  useEffect(() => { latest.current = types; }, [types]);

  const start = useCallback(async (raw: RawPhoto) => {
    const current = newWork(raw);
    work.current = current; // Yeniden çekilirse eski fotoğrafın cevabı yok sayılır.
    const stale = () => work.current !== current;
    setPhoto(raw);
    setItems([]);
    setRemoved(null);
    setError(null);
    setStatus('working');
    try {
      current.photo = await normalizePhoto(raw)
        .catch((e) => { throw toAppError(e, 'photo_invalid'); });
      if (stale()) return;
      const result = await Promise.race([
        backend.recognize(current.photo),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new AppError('too_slow')), RECOGNIZE_MS)),
      ]);
      if (stale()) return;
      current.recognitionId = result.recognitionId;
      // Sunucu bu telefonda henüz görünmeyen bir kaydı tanıdıysa (az önce başkası ekledi) liste yenilenir.
      const unseen = result.tools.some((t) =>
        t.typeId && !latest.current.some((known) => known.typeId === t.typeId));
      const [crops] = await Promise.all([
        cropPhotos(raw, result.tools.map((t) => t.box)), unseen && refresh(),
      ]);
      const list = latest.current;
      const drafts = result.tools.map((t, i): DraftItem => {
        const key = randomUUID();
        const crop = crops[i];
        if (crop) current.crops.set(key, { photo: crop, box: t.box });
        const known = t.typeId ? t : findType(t.name, t.size, list);
        const { name, size } = known ?? splitSize(t.name, t.size);
        const item = { name, size, typeId: known?.typeId ?? null };
        const { x, y, width, height } = t.box;
        return {
          ...item, key, category: (known ?? t).category, cropUri: crop?.uri ?? null, choice: null,
          sure: t.sure && !sizeMissing(item, list),
          // Yeri anlaşılmayan alette kutu bütün fotoğraftır; çerçevesi bir şey göstermez.
          box: x === 0 && y === 0 && width === 1 && height === 1 ? null : t.box,
        };
      });
      if (stale()) return;
      setItems(drafts);
      if (drafts.length === 0) {
        setError({ text: 'Fotoğrafta alet bulunamadı. Yeniden çek veya elle ekle.', retry: false });
      }
    } catch (e) {
      if (stale()) return;
      const { code, message } = toAppError(e, 'recognition_failed');
      setError(code === 'offline'
        ? { text: 'Sunucuya ulaşılamadı. Fotoğrafın duruyor, bağlantı gelince tekrar dene.', retry: true }
        : { text: message, retry: ['recognition_failed', 'no_answer', 'too_slow'].includes(code) });
    } finally {
      if (!stale()) setStatus('ready');
    }
  }, [refresh]);

  const retry = useCallback(() => {
    if (work.current.raw) void start(work.current.raw);
  }, [start]);

  const skip = useCallback(() => {
    work.current = { ...work.current }; // Süren tanımanın cevabı artık yok sayılır.
    setStatus('ready');
  }, []);

  const add = useCallback(() => {
    const key = randomUUID();
    setItems((list) => [...list, {
      key, name: '', size: null, category: 'Diğer', typeId: null, sure: true, cropUri: null,
      box: null, choice: null,
    }]);
    return key;
  }, []);

  const update = useCallback((key: string, change: Partial<DraftItem>) => {
    setRemoved(null);
    setItems((list) => list.map((i) => (i.key === key ? { ...i, sent: null, ...change } : i)));
  }, []);

  const remove = useCallback((key: string) => {
    const at = items.findIndex((i) => i.key === key);
    const item = items[at];
    if (!item) return;
    setRemoved(item.name.trim() ? { item, at } : null);
    setItems(items.filter((i) => i !== item));
  }, [items]);

  const undo = useCallback(() => {
    if (!removed) return;
    setItems((list) => [...list.slice(0, removed.at), removed.item, ...list.slice(removed.at)]);
    setRemoved(null);
  }, [removed]);

  const save = useCallback(async (planned: PlannedItem[], dueAt: Date) => {
    const current = work.current;
    const asked = JSON.stringify([dueAt, planned.map((p) => [p.item.key, toTakeItem(p, null)])]);
    // Cevap gelmezse alet yenilenen listede "üstünde" görünür ve yeniden sorulurdu; giden seçim durur.
    setItems((list) => list.map((i) => {
      const p = planned.find(({ item }) => item.key === i.key);
      return p ? { ...i, typeId: p.item.typeId, sent: p.selected } : i;
    }));
    try {
      await saveOnce(current, asked, () => send(current, planned, dueAt));
    } catch (e) {
      const error = dueError(e, dueAt);
      if (error.code !== 'offline') setItems((list) => list.map((i) => ({ ...i, sent: null })));
      throw error;
    }
    if (work.current !== current) return;
    work.current = newWork();
    setItems([]);
    setPhoto(null);
    setStatus('idle');
  }, []);

  const value = useMemo<Draft>(
    () => ({
      photo, status, error, items, removed: removed?.item ?? null, start, retry, skip, add,
      update, remove, undo, save,
    }),
    [photo, status, error, items, removed, start, retry, skip, add, update, remove, undo, save]);
  return <Context value={value}>{children}</Context>;
}
