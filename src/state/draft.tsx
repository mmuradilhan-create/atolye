import { randomUUID } from 'expo-crypto';
import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';

import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { cropPhoto, normalizePhoto, photoForRecognition, type RawPhoto } from '@/lib/photo';
import { toTakeItem, type DraftItem, type PlannedItem } from '@/lib/plan';
import type { Photo } from '@/lib/types';

type Draft = {
  photoUri: string | null;
  status: 'idle' | 'working' | 'ready';
  error: string | null;
  items: DraftItem[];
  start: (raw: RawPhoto) => Promise<void>;
  add: () => string;
  update: (key: string, change: Partial<DraftItem>) => void;
  remove: (key: string) => void;
  save: (planned: PlannedItem[], dueAt: Date) => Promise<void>;
};

const Context = createContext<Draft | null>(null);

export function useDraft(): Draft {
  const value = use(Context);
  if (!value) throw new Error('DraftProvider eksik');
  return value;
}

type Work = { photo: Photo | null; crops: Map<string, Photo>; recognitionId: string | null };
const noWork = (): Work => ({ photo: null, crops: new Map(), recognitionId: null });

/** Alış sırasındaki taslak. Kaydet'e basılana kadar hiçbir fotoğraf sunucuda saklanmaz. */
export function DraftProvider({ children }: { children: ReactNode }) {
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [status, setStatus] = useState<Draft['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const work = useRef<Work>(noWork());

  const start = useCallback(async (raw: RawPhoto) => {
    const current = noWork();
    work.current = current; // Yeniden çekilirse eski fotoğrafın cevabı yok sayılır.
    const stale = () => work.current !== current;
    setPhotoUri(raw.uri);
    setItems([]);
    setError(null);
    setStatus('working');
    try {
      current.photo = await normalizePhoto(raw);
      if (stale()) return;
      const result = await backend.recognize(await photoForRecognition(raw));
      if (stale()) return;
      current.recognitionId = result.recognitionId;
      const drafts = await Promise.all(result.tools.map(async (t): Promise<DraftItem> => {
        const key = randomUUID();
        const crop = await cropPhoto(raw, t.box);
        current.crops.set(key, crop);
        return {
          key, name: t.name, size: t.size, category: t.category, typeId: t.typeId, sure: t.sure,
          cropUri: crop.uri, choice: null,
        };
      }));
      if (stale()) return;
      setItems(drafts);
      if (drafts.length === 0) setError(toAppError({ message: 'no_answer' }).message);
    } catch (e) {
      if (stale()) return;
      const failure = toAppError(e, 'recognition_failed');
      setError(failure.code === 'offline'
        ? 'Sunucuya ulaşılamadı. Bağlantı gelince yeniden çek veya aletleri elle ekle.' : failure.message);
    } finally {
      if (!stale()) setStatus('ready');
    }
  }, []);

  const add = useCallback(() => {
    const key = randomUUID();
    setItems((list) => [...list, {
      key, name: '', size: null, category: 'Diğer', typeId: null, sure: true, cropUri: null,
      choice: null,
    }]);
    return key;
  }, []);

  const update = useCallback((key: string, change: Partial<DraftItem>) => {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)));
  }, []);

  const remove = useCallback((key: string) => {
    work.current.crops.delete(key);
    setItems((list) => list.filter((i) => i.key !== key));
  }, []);

  const save = useCallback(async (planned: PlannedItem[], dueAt: Date) => {
    const { photo, crops, recognitionId } = work.current;
    if (!photo) throw toAppError({ message: 'photo_missing' });
    const [photoPath, ...paths] = await Promise.all([
      backend.uploadPhoto(photo),
      ...planned.map(({ item }) => {
        const crop = crops.get(item.key);
        return crop ? backend.uploadPhoto(crop) : null;
      }),
    ]);
    await backend.take({
      photoPath: photoPath!, dueAt, recognitionId,
      items: planned.map((p, i) => toTakeItem(p, paths[i])),
    });
    work.current = noWork();
    setItems([]);
    setPhotoUri(null);
    setStatus('idle');
  }, []);

  const value = useMemo<Draft>(
    () => ({ photoUri, status, error, items, start, add, update, remove, save }),
    [photoUri, status, error, items, start, add, update, remove, save]);
  return <Context value={value}>{children}</Context>;
}
