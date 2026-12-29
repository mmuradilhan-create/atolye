import { Image } from 'expo-image';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { backend, openSample } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { clearReminders } from '@/lib/reminders';
import type { Me } from '@/lib/types';

type Session = {
  /** undefined: henüz bilinmiyor, null: giriş yok. */
  me: Me | null | undefined;
  error: string | null;
  /** Kişinin kaydını sunucudan yeniden okur. */
  refresh: () => void;
  signOut: () => Promise<void>;
  /** Hesap açmadan örnek atölyeyi gezdirir; çıkmak için signOut. */
  visitSample: () => void;
};

const Context = createContext<Session | null>(null);

export function useSession(): Session {
  const value = use(Context);
  if (!value) throw new Error('SessionProvider eksik');
  return value;
}

/** Yalnızca giriş yapılmış ekranlarda kullanılır. */
export function useMe(): Me {
  const { me } = useSession();
  if (!me) throw new Error('Giriş yapılmamış');
  return me;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sample, setSample] = useState(false);

  // Örnek atölyeye girip çıkınca veri kapısı değişir, oturum yeniden dinlenir.
  useEffect(() => backend.onSession(setUserId), [sample]);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    backend.profile(userId).then(
      (p) => {
        if (!live) return;
        setMe(p.active ? p : null);
        setError(p.active ? null : 'Hesabın kapatılmış. Atölye sahibiyle konuş.');
      },
      (e) => live && setError(toAppError(e).message),
    );
    return () => { live = false; };
  }, [userId, attempt]);

  const visitSample = useCallback(() => {
    openSample(true);
    setSample(true);
  }, []);

  const signOut = useCallback(async () => {
    if (sample) {
      // Ekranlar kapanmadan kapı değişirse örnek ekranlar gerçek sunucuya sorardı.
      setUserId(null);
      setMe(null);
      setError(null);
      setSample(false);
      openSample(false);
      return;
    }
    await clearReminders();
    await backend.signOut();
    // Telefon başkasına geçerse atölyenin fotoğrafları içinde kalmasın.
    void Image.clearDiskCache().catch(() => undefined);
    setMe(null);
    setError(null);
  }, [sample]);

  const value = useMemo<Session>(() => ({
    me: userId === undefined ? undefined
      : userId === null ? null
      : me?.id === userId ? me : undefined,
    error: userId ? error : null,
    refresh: () => { setError(null); setAttempt((n) => n + 1); },
    signOut, visitSample,
  }), [userId, me, error, signOut, visitSample]);

  return <Context value={value}>{children}</Context>;
}
