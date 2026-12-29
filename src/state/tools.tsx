import { router, usePathname } from 'expo-router';
import {
  createContext, use, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { AppError, toAppError } from '@/lib/errors';
import { sendFullPhotos } from '@/lib/full-photos';
import { onReminderTap, syncReminders, type ReminderState } from '@/lib/reminders';
import { groupTypes, loaned } from '@/lib/tools';
import type { LoanedUnit, ToolType, ToolUnit } from '@/lib/types';
import { useMe, useSession } from './session';

/** Cevap bu sürede gelmezse liste eski sayılır ve kimse bekletilmez. Geç gelen cevap yine yazılır. */
const SLOW_MS = 5_000;

type Tools = {
  units: ToolUnit[];
  types: ToolType[];
  /** Benim üstümdekiler. */
  mine: LoanedUnit[];
  /** Herkesin üstündekiler. */
  out: LoanedUnit[];
  /** Liste henüz hiç gelmedi. Boş liste "alet yok" demek değildir; hata varken de denemeye devam edilir. */
  loading: boolean;
  /** Son yenileme olmadıysa sebebi; liste varsa ne zamandan kaldığı. */
  error: string | null;
  refresh: () => Promise<void>;
  reminders: ReminderState;
};

const Context = createContext<Tools | null>(null);

export function useTools(): Tools {
  const value = use(Context);
  if (!value) throw new Error('ToolsProvider eksik');
  return value;
}

/**
 * Zayıf bağlantıda cevaplar geç, sırasız gelir ya da hiç gelmez. Sonra sorulanın cevabı yazıldıysa
 * önce sorulanınki yok sayılır; hata yalnızca en son soru için bildirilir.
 */
export function refresher<T>(
  ask: () => Promise<T>, onList: (list: T, askedAt: Date) => void, onFail: (e: unknown) => void,
): () => Promise<void> {
  let asked = 0;
  let shown = 0;
  return async () => {
    const turn = ++asked;
    const askedAt = new Date();
    const fail = (e: unknown) => { if (turn === asked) onFail(e); };
    const answer = ask().then((list) => {
      if (turn < shown) return;
      shown = turn;
      onList(list, askedAt);
    }, fail);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<void>((resolve) => {
      timer = setTimeout(() => { fail(new AppError('offline')); resolve(); }, SLOW_MS);
    });
    await Promise.race([answer, slow]);
    clearTimeout(timer);
  };
}

type State = { units: ToolUnit[] | null; at: Date | null; error: string | null };

export function ToolsProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const { refresh: checkMe } = useSession();
  const path = usePathname();
  const [state, setState] = useState<State>({ units: null, at: null, error: null });
  const [reminders, setReminders] = useState<ReminderState>('on');
  const [refresh] = useState(() => refresher(
    () => backend.units(),
    (units, at) => {
      setState({ units, at, error: null });
      // Hesap kapatıldıysa sunucu hata değil boş liste verir; sebebini kişinin kaydı söyler.
      if (units.length === 0) checkMe();
      void sendFullPhotos(); // Sunucuya ulaşıldı; bağlantı koptuğu için bekleyen varsa sürsün.
    },
    (e) => setState((s) => ({ ...s, error: toAppError(e).message })),
  ));

  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      setState((old) => ({ ...old })); // Kalan süre yazıları cevabı beklemeden düzelsin.
      void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  // Kalan süre yazıları ve başkalarının aldıkları güncel kalsın; bağlantı koptuysa daha sık dene.
  const failed = state.error !== null;
  useEffect(() => {
    const timer = setInterval(() => void refresh(), failed ? 10_000 : 60_000);
    return () => clearInterval(timer);
  }, [refresh, failed]);

  const lists = useMemo(() => {
    const { units, at, error } = state;
    const list = units ?? [];
    const out = loaned(list);
    return {
      units: list, types: groupTypes(list), out, mine: out.filter((u) => u.holderId === me.id),
      loading: units === null,
      error: error && at ? `Liste yenilenemedi, eski olabilir. Son güncelleme: ${when(at)}.` : error,
    };
  }, [state, me.id]);

  const { mine, loading } = lists;
  useEffect(() => {
    // Örnek atölyenin aletleri için bildirim izni istenmez.
    if (!loading && !backend.demo) void syncReminders(mine).then(setReminders);
  }, [loading, mine]);

  // Hatırlatmaya dokunan üstündekileri görsün; yarıda kalan alış veya bırakış bozulmasın.
  useEffect(() => onReminderTap(() => {
    if (!/^\/(take|return)/.test(path)) router.dismissTo('/');
  }), [path]);

  const value = useMemo<Tools>(
    () => ({ ...lists, refresh, reminders }), [lists, refresh, reminders]);
  return <Context value={value}>{children}</Context>;
}
