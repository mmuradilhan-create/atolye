import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock, duePresets, when } from '@/lib/dates';
import { space } from '@/theme';
import { DateTime } from './date-time';
import { Chip, Choice, LinkButton } from './ui';

/** Elle zaman seçerken tek dokunuşla verilen saatler; ötekiler için telefonun saat seçicisi durur. */
const HOURS = [9, 12, 15, 18];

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
  value: Date | null; onChange: (d: Date | null) => void; after?: Date;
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

  const nextEvening = addDays(start, 1);
  nextEvening.setHours(18, 0);

  return (
    <View style={{ gap: space.s }} accessibilityRole="radiogroup">
      {/* Hazır zamanların yerini alır; altlarında kalsa küçük ekranda ve büyük yazıda görünmezdi. */}
      {custom && value ? (
        <>
          <Choice label="Başka bir zaman" detail={when(value)} selected onPress={() => undefined} />
          <View style={styles.chips}>
            {[0, 1, 2, 3, 4, 5, 6].map((days) => {
              const day = addDays(start, days);
              day.setHours(value.getHours(), value.getMinutes());
              return (
                <Chip key={days} label={dayName(day)} onPress={() => pick(day)}
                  selected={day.toDateString() === value.toDateString()} />
              );
            })}
          </View>
          <View style={styles.chips}>
            {HOURS.map((hour) => {
              const time = new Date(value.getFullYear(), value.getMonth(), value.getDate(), hour);
              return time > start && (
                <Chip key={hour} label={clock(time)} onPress={() => onChange(time)}
                  selected={time.getTime() === value.getTime()} />
              );
            })}
          </View>
          <DateTime value={value} onChange={pick} />
          {presets.length > 0 && (
            <LinkButton label="Hazır zamanlara dön" onPress={() => { setPicked(null); onChange(null); }} />
          )}
        </>
      ) : (
        <>
          {presets.map((p) => {
            const selected = value !== null && picked === p.label;
            return (
              <Choice key={p.label} label={p.label} detail={when(selected ? value : p.date)}
                selected={selected} onPress={() => { setPicked(p.label); onChange(p.date); }} />
            );
          })}
          <Choice label="Başka bir zaman" detail="Gün ve saat seç" selected={false}
            onPress={() => { setPicked('custom'); onChange(value ?? nextEvening); }} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
