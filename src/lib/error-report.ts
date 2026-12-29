import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { backend } from './backend';
import type { ErrorReport } from './backend/types';
import { AppError, toAppError, watchErrors } from './errors';
import { scrub, shortStack } from './scrub';
import { appVersion } from './version';

const KEY = 'hata-bekleyen';
const MOST = 20;
let queue: ErrorReport[] | null = null;
let sending = false;
let screen = '';
/** Aynı hata bir açılışta bir kez bildirilir; sayısı kaç açılışta görüldüğünü gösterir. */
const seen = new Set<string>();

/** Adresin kalıbı ('tool/[id]'); aletin kimliği yazılmaz. */
export function atScreen(name: string) { screen = name; }

async function load(): Promise<ErrorReport[]> {
  const saved = queue ? null : await AsyncStorage.getItem(KEY).catch(() => null);
  queue ??= saved ? JSON.parse(saved) as ErrorReport[] : [];
  return queue;
}
const remember = () => AsyncStorage.setItem(KEY, JSON.stringify(queue)).catch(() => undefined);

/** Beklenmeyen hatayı, kişi ve atölye bilgisi olmadan önce telefona yazar, sonra gönderir. */
export async function recordError(e: unknown, kind: ErrorReport['kind']) {
  // Örnek atölyeden sunucuya bir şey gitmez. AppError'ın nedeni toAppError'da zaten yazıldı.
  if (__DEV__ || backend.demo || e instanceof AppError) return;
  const { name, code, message, stack } = Object(e);
  const text = scrub([name !== 'Error' && name, code, message ?? String(e)].filter(Boolean).join(': '));
  const same = `${kind} ${screen} ${text}`;
  if (seen.has(same)) return;
  seen.add(same);

  const phone = (Platform.constants ?? {}) as { Model?: string; Release?: string };
  const list = await load();
  if (list.length >= MOST) return;
  list.push({
    kind, screen, message: text, stack: shortStack(stack), version: appVersion,
    platform: Platform.OS, os: `${phone.Release ?? Platform.Version ?? ''}`,
    // iPhone'un adı sahibinin adını taşıyabilir, bu yüzden yalnızca Android modeli.
    device: phone.Model ?? '',
  });
  await remember();
  void sendErrors();
}

/** Bekleyenleri gönderir. İnternet yoksa durur, uygulama yeniden açılınca sürer. */
export async function sendErrors() {
  if (sending || backend.demo) return;
  sending = true;
  try {
    const list = await load();
    while (list.length > 0) {
      try {
        await backend.reportError(list[0]);
      } catch (e) {
        if (toAppError(e).code === 'offline') return;
      }
      list.shift();
      await remember();
    }
  } finally {
    sending = false;
  }
}

type Runtime = {
  ErrorUtils?: {
    getGlobalHandler: () => (e: unknown, fatal?: boolean) => void;
    setGlobalHandler: (handler: (e: unknown, fatal?: boolean) => void) => void;
  };
  HermesInternal?: {
    enablePromiseRejectionTracker?: (options: {
      allRejections: boolean; onUnhandled: (id: number, e: unknown) => void;
    }) => void;
  };
};

/** Uygulama açılırken bir kez çağrılır: hiçbir ekranın yakalamadığı hataları da kaydeder. */
export function watchCrashes() {
  watchErrors((e) => void recordError(e, 'unexpected'));
  if (__DEV__ || Platform.OS === 'web') return;
  const { ErrorUtils, HermesInternal } = globalThis as Runtime;
  const before = ErrorUtils?.getGlobalHandler();
  ErrorUtils?.setGlobalHandler((e, fatal) => {
    // Uygulama birazdan kapanır; kayıt telefona yazılsın diye en çok 1 saniye bekletilir.
    const late = new Promise((done) => setTimeout(done, 1000));
    void Promise.race([recordError(e, fatal ? 'fatal' : 'unexpected').catch(() => undefined), late])
      .then(() => before?.(e, fatal));
  });
  HermesInternal?.enablePromiseRejectionTracker?.({
    allRejections: true, onUnhandled: (_id, e) => void recordError(e, 'unexpected'),
  });
}
