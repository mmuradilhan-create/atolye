import { Image } from 'expo-image';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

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

/** İlk okuma olmadıysa bu aralıkla kendiliğinden yeniden denenir. */
const RETRY_MS = 10_000;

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

/** Telefon başkasına geçerse atölyenin hatırlatmaları ve fotoğrafları içinde kalmasın. */
async function forget() {
  await clearReminders();
  void Image.clearDiskCache().catch(() => undefined);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sample, setSample] = useState(false);

  // Örnek atölyeye girip çıkınca veri kapısı değişir, oturum yeniden dinlenir.
  useEffect(() => {
    let last: string | null = null;
    return backend.onSession((id) => {
      // Oturum "Çıkış yap" denmeden de bitebilir: kişi başka telefondan kodla girmiştir.
      if (last && !id) void forget();
      last = id;
      setUserId(id);
    });
  }, [sample]);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    backend.profile(userId).then(
      (p) => {
        if (!live) return;
        setMe(p.active ? p : null);
        setError(p.active ? null : 'Hesabın kapatılmış. Atölye sahibiyle konuş.');
      },
      (e) => {
        if (!live) return;
        const { code, message } = toAppError(e);
        if (code === 'not_member') setMe(null);
        setError(message);
      },
    );
    return () => { live = false; };
  }, [userId, attempt]);

  // Uygulama açık kalırken hesap kapatılmış veya yetki değişmiş olabilir; öne gelince yeniden okunur.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAttempt((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  const known = !!me && me.id === userId;
  const stuck = !!userId && !known && error !== null;
  useEffect(() => {
    if (!stuck) return;
    const timer = setInterval(() => setAttempt((n) => n + 1), RETRY_MS);
    return () => clearInterval(timer);
  }, [stuck]);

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
    await forget();
    await backend.signOut();
    setMe(null);
    setError(null);
  }, [sample]);

  const value = useMemo<Session>(() => ({
    me: userId === undefined ? undefined
      : userId === null ? null
      : known ? me : undefined,
    // Kişi biliniyorsa bağlantı hatası ekranını kapatmaz; liste kendi hatasını söyler.
    error: userId && !known ? error : null,
    refresh: () => { setError(null); setAttempt((n) => n + 1); },
    signOut, visitSample,
  }), [userId, me, known, error, signOut, visitSample]);

  return <Context value={value}>{children}</Context>;
}
