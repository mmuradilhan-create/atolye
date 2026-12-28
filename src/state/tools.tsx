import {
  createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { syncReminders } from '@/lib/reminders';
import { groupTypes, loaned } from '@/lib/tools';
import type { LoanedUnit, ToolType, ToolUnit } from '@/lib/types';
import { useMe } from './session';

type Tools = {
  units: ToolUnit[];
  types: ToolType[];
  /** Benim üstümdekiler. */
  mine: LoanedUnit[];
  /** Herkesin üstündekiler. */
  out: LoanedUnit[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const Context = createContext<Tools | null>(null);

export function useTools(): Tools {
  const value = use(Context);
  if (!value) throw new Error('ToolsProvider eksik');
  return value;
}

export function ToolsProvider({ children }: { children: ReactNode }) {
  const me = useMe();
  const [units, setUnits] = useState<ToolUnit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const list = await backend.units();
      if (turn !== latest.current) return; // Daha yeni bir istek var, eskisini yazma.
      setUnits(list);
      setError(null);
    } catch (e) {
      if (turn === latest.current) setError(toAppError(e).message);
    }
  }, []);

  useEffect(() => {
    // Durum ancak sunucu cevabından sonra değişir; kural await'i göremiyor.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void refresh(); });
    // Kalan süre yazıları ve başkalarının aldıkları güncel kalsın.
    const timer = setInterval(() => void refresh(), 60_000);
    return () => { sub.remove(); clearInterval(timer); };
  }, [refresh]);

  const value = useMemo<Tools>(() => {
    const list = units ?? [];
    const out = loaned(list);
    return {
      units: list, types: groupTypes(list), out, mine: out.filter((u) => u.holderId === me.id),
      loading: units === null && !error, error, refresh,
    };
  }, [units, error, refresh, me.id]);

  const { mine } = value;
  useEffect(() => {
    if (units) void syncReminders(mine);
  }, [units, mine]);

  return <Context value={value}>{children}</Context>;
}
