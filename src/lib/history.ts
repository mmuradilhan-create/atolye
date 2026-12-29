import type { ToolEvent } from './types';

/** "Bitti" denince yazılan not. Ayrı bir olay türü değildir, eski sürümler tanımadığı türde kapanırdı. */
const FINISHED = 'Bitti';
export const isFinished = (e: ToolEvent) => e.kind === 'removed' && e.note === FINISHED;

export const isTaking = (e: ToolEvent) => e.kind === 'taken' || e.kind === 'transferred';

/** Aletin fotoğrafta görüldüğü kesin mi? Kontrolsüz veya görünmeden bırakılan sayılmaz. */
const isSeen = (e: ToolEvent) => e.photoPath !== null && (isTaking(e)
  || (e.kind === 'returned' && (e.note === null || e.note.startsWith('Takımda'))));

export type LastSeen = {
  lost: ToolEvent;
  /** Hiç görülmediyse null. */
  seen: ToolEvent | null;
  /** İkisinin arasında olanlar, eskiden yeniye: "bıraktı, fotoğrafta yok" gibi. */
  between: ToolEvent[];
};

/** Kayıp aletin en son görüldüğü an. events yeniden eskiye sıralıdır. */
export function lastSeen(events: ToolEvent[]): LastSeen | null {
  const at = events.findIndex((e) => e.kind === 'lost');
  if (at < 0) return null;
  const before = events.slice(at + 1);
  const seen = before.findIndex(isSeen);
  return {
    lost: events[at], seen: before[seen] ?? null,
    between: before.slice(0, seen < 0 ? 0 : seen).filter((e) => e.kind === 'returned').reverse(),
  };
}
