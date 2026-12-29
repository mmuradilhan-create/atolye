import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { clock, remaining } from './dates';
import { fullName } from './tools';
import type { LoanedUnit } from './types';

const CHANNEL = 'due';
const HOUR = 3_600_000;
/** iOS en fazla 64 bekleyen bildirim tutar. */
const MAX = 60;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

type Reminder = { id: string; date: Date; title: string; body: string };

/** Gecikme hatırlatması ertesi gün aynı saatte gelir; gece çalmasın diye 08:00-20:00 arasında kalır. */
function nextDay(due: Date): Date {
  const at = (hour: number, minute = 0) =>
    new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1, hour, minute);
  const same = at(due.getHours(), due.getMinutes());
  return same < at(8) ? at(8) : same > at(20) ? at(20) : same;
}

/** Aynı anda dolanlar tek hatırlatmada toplanır. Geçmişte kalanlar da listededir, en yakın önce. */
function planReminders(mine: LoanedUnit[]): Reminder[] {
  const groups = new Map<number, LoanedUnit[]>();
  for (const u of mine) {
    const key = u.dueAt.getTime();
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  return [...groups.values()].flatMap((units) => {
    const due = units[0].dueAt;
    const names = units.map(fullName);
    const body = names.slice(0, 3).join(', ') + (names.length > 3 ? ` ve ${names.length - 3} alet daha` : '');
    const late = nextDay(due);
    // Telefon bildirimi geç gösterebilir; "1 saat kaldı" yazsa o zaman yanlış olurdu.
    return [
      { date: new Date(due.getTime() - HOUR), title: `Geri getirme zamanı: ${clock(due)}` },
      { date: due, title: 'Geri getirme zamanı geldi' },
      { date: late, title: `${names.length > 1 ? 'Aletler' : 'Alet'} ${remaining(due, late).text}` },
    ].map((r) => ({ ...r, body, id: `${r.date.getTime()} ${r.title} ${body}` }));
  }).sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** off: telefon bildirime izin vermiyor. late: kesin saat izni yok, telefon hatırlatmayı geciktirebilir. */
export type ReminderState = 'on' | 'off' | 'late';

let current: LoanedUnit[] = [];
let asked = false;
/** Bu açılışta kurulanlar. Zorla durdurulan uygulamanınkileri telefon siler, her açılışta yeniden kurulur. */
const armed = new Set<string>();
/** Kurulanlar kesin saatli mi? İzin sonradan açılırsa hepsi yeniden kurulur. */
let armedExact = false;

let queue: Promise<unknown> = Promise.resolve();
/** Üst üste binen kurma ve silmeler birbirini bozmasın diye sırayla yapılır. */
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}

/** Hatırlatmalar telefonda kurulur; liste her yenilendiğinde farkı işlenir. */
export function syncReminders(mine: LoanedUnit[]): Promise<ReminderState> {
  current = mine;
  return inOrder(async () => {
    if (mine !== current) return 'on'; // Daha yenisi sırada.
    try {
      return await sync(planReminders(mine));
    } catch (e) {
      console.warn('Hatırlatma kurulamadı', e);
      return 'on';
    }
  });
}

/** Telefonun "Alarmlar ve hatırlatıcılar" ayarını açar; dönünce liste yenilenir, hatırlatmalar yeniden kurulur. */
export async function allowExactReminders() {
  await Notifications.requestExactAlarmPermissionsAsync();
}

async function sync(all: Reminder[]): Promise<ReminderState> {
  const wanted = all.filter((r) => r.date.getTime() > Date.now()).slice(0, MAX);
  for (const { identifier } of await Notifications.getAllScheduledNotificationsAsync()) {
    if (wanted.some((r) => r.id === identifier)) continue;
    await Notifications.cancelScheduledNotificationAsync(identifier);
    armed.delete(identifier);
  }
  // Bırakılan veya uzatılan aletin eski bildirimi ekranda kalmasın.
  for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
    if (all.some((r) => r.id === request.identifier)) continue;
    await Notifications.dismissNotificationAsync(request.identifier);
  }
  if (wanted.length === 0) return 'on';

  if (Platform.OS === 'android') {
    // Android 13+ izin sorusunu ancak bir kanal varsa gösterir.
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Geri getirme hatırlatmaları',
      // eslint-disable-next-line import/namespace -- paket bunu `export *` ile veriyor, kural göremiyor
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    // Android ilk "hayır"dan sonra yine sorulabilir der; her yenilemede sorma, açılışta bir kez yeter.
    if (asked || !permission.canAskAgain) return 'off';
    asked = true;
    // Sıra cevabı beklemez, yoksa çıkış yapmak da takılırdı. Cevap gelince yeniden kurulur.
    void Notifications.requestPermissionsAsync().then(() => syncReminders(current), () => undefined);
    return 'on';
  }
  // Bu izin olmadan Android, kapalı uygulamanın hatırlatmasını bir saate kadar geciktirir (Android 12+).
  const exact = (await Notifications.getExactAlarmPermissionsAsync()).granted;
  if (exact !== armedExact) armed.clear();
  armedExact = exact;
  for (const { id, date, title, body } of wanted) {
    if (armed.has(id)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL,
        // Çalar saat gibi kurulur, pil tasarrufu ertelemez. Karşılığında durum çubuğunda saat simgesi görünür.
        delivery: 'alarmClock',
      },
    });
    armed.add(id);
  }
  return exact ? 'on' : 'late';
}

export function clearReminders(): Promise<void> {
  current = [];
  return inOrder(async () => {
    armed.clear();
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
    await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  });
}

/** Uygulama kapalıyken dokunulursa zaten ana ekran açılır; bu, arkada açık duran uygulama içindir. */
export function onReminderTap(listener: () => void): () => void {
  const subscription = Notifications.addNotificationResponseReceivedListener(listener);
  return () => subscription.remove();
}
