import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { clock } from './dates';
import { fullName } from './tools';
import type { LoanedUnit } from './types';

const CHANNEL = 'due';
const HOUR = 3_600_000;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

async function allowed(): Promise<boolean> {
  if (Platform.OS === 'android') {
    // Android 13+ izin sorusunu ancak bir kanal varsa gösterir.
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Geri getirme hatırlatmaları',
      // eslint-disable-next-line import/namespace -- paket bunu `export *` ile veriyor, kural göremiyor
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const now = await Notifications.getPermissionsAsync();
  if (now.granted) return true;
  if (!now.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Hatırlatmalar telefonda kurulur; liste her yenilendiğinde baştan yazılır. */
let last = '';
export async function syncReminders(mine: LoanedUnit[]): Promise<void> {
  const plan = new Map<number, { due: Date; names: string[] }>();
  for (const u of mine) {
    const entry = plan.get(u.dueAt.getTime()) ?? { due: u.dueAt, names: [] };
    entry.names.push(fullName(u));
    plan.set(u.dueAt.getTime(), entry);
  }
  const key = JSON.stringify([...plan]);
  if (key === last) return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (plan.size > 0 && !(await allowed())) return;
    // iOS en fazla 64 bekleyen bildirim tutar; en yakınlar önce kurulur.
    for (const { due, names } of [...plan.values()].slice(0, 20)) {
      const list = names.slice(0, 3).join(', ') + (names.length > 3 ? ` ve ${names.length - 3} alet` : '');
      const add = (date: Date, title: string) =>
        date.getTime() <= Date.now() ? null : Notifications.scheduleNotificationAsync({
          content: { title, body: list, sound: true },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
        });
      await add(new Date(due.getTime() - HOUR), `Geri getirmene 1 saat kaldı (${clock(due)})`);
      await add(due, 'Geri getirme zamanı geldi');
      await add(new Date(due.getTime() + 24 * HOUR), 'Aletler 1 gündür gecikmiş');
    }
    last = key;
  } catch (e) {
    console.warn('Hatırlatma kurulamadı', e);
  }
}

export async function clearReminders(): Promise<void> {
  last = '';
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}
