import { useState } from 'react';
import { View } from 'react-native';

import { duePresets, when } from '@/lib/dates';
import { space } from '@/theme';
import { DateTime } from './date-time';
import { Chip, Choice } from './ui';

const addDays = (d: Date, days: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, d.getHours(), d.getMinutes());

/** "Çarşamba 18:00" → "Çarşamba" */
const dayName = (d: Date) => {
  const day = when(d).replace(/ \d\d:\d\d$/, '');
  return day[0].toUpperCase() + day.slice(1);
};

/**
 * Geri getirme zamanı: hazır seçenekler ve "başka bir zaman".
 * after: süre uzatılırken şu anki dönüş; ondan erken olanlar önerilmez.
 */
export function DueChoice({ value, onChange, after }: {
  value: Date | null; onChange: (d: Date) => void; after?: Date;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const now = new Date();
  const start = after && after > now ? after : now;
  // Her çizimde yeniden hesaplanır: ekran açık kalınca "1 saat sonra" eskimesin.
  const presets = duePresets(now).filter((p) => p.date > start);
  // Seçilen hazır seçenek bu arada listeden düştüyse seçim burada görünür kalır.
  const custom = picked === 'custom' || (value !== null && !presets.some((p) => p.label === picked));

  const pick = (d: Date) => {
    // Bugün seçildi ama o saat geçtiyse sıradaki saat başı.
    const passed = d <= now && d.toDateString() === now.toDateString();
    onChange(passed
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1) : d);
  };

  return (
    <View style={{ gap: space.s }} accessibilityRole="radiogroup">
      {presets.map((p) => {
        const selected = value !== null && picked === p.label;
        return (
          <Choice key={p.label} label={p.label} detail={when(selected ? value : p.date)}
            selected={selected} onPress={() => { setPicked(p.label); onChange(p.date); }} />
        );
      })}
      <Choice
        label="Başka bir zaman" detail={custom && value ? when(value) : 'Gün ve saat seç'}
        selected={custom}
        onPress={() => {
          setPicked('custom');
          onChange(value ?? presets.at(-1)?.date ?? addDays(start, 1));
        }}
      />
      {custom && value && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {[0, 1, 2, 3, 4, 5, 6].map((days) => {
              const day = addDays(start, days);
              day.setHours(value.getHours(), value.getMinutes());
              return (
                <Chip key={days} label={dayName(day)} onPress={() => pick(day)}
                  selected={day.toDateString() === value.toDateString()} />
              );
            })}
          </View>
          <DateTime value={value} onChange={pick} />
        </>
      )}
    </View>
  );
}
