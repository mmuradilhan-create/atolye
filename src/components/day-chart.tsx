import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { dayName } from '@/lib/dates';
import type { DayCount } from '@/lib/types';
import { color, space } from '@/theme';
import { T } from './ui';

const WEEKDAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

/** Gün gün alınan alet. Sütuna dokununca o günün sayısı yazar; dokunulmadıysa en yoğun günün. */
export function DayChart({ days: all }: { days: DayCount[] }) {
  // Yeni atölyede ilk alıştan önceki boş günler çizilmez.
  const days = all.slice(Math.max(0, Math.min(all.findIndex((d) => d.taken), all.length - 7)));
  const [picked, setPicked] = useState<number | null>(null);
  const total = days.reduce((sum, d) => sum + d.taken, 0);
  const max = Math.max(1, ...days.map((d) => d.taken));
  const at = picked ?? days.findIndex((d) => d.taken === max);
  const { day, taken } = days[at] ?? days[days.length - 1];
  const name = dayName(day);
  const text = `${picked === null ? `En yoğun gün: ${name}` : name[0].toLocaleUpperCase('tr') + name.slice(1)}, ${
    taken ? `${taken}\u00a0alet` : 'alış yok'}`;
  const move = (step: number) => setPicked(Math.min(Math.max(at + step, 0), days.length - 1));
  const week = days.length <= 7;
  return (
    <View style={{ gap: space.m }} accessible accessibilityRole="adjustable"
      accessibilityLabel={`${total} kez alet alındı`} accessibilityValue={{ text }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      <View>
        <T v="strong">{`${total} kez alet alındı`}</T>
        <T v="small" tint={color.quiet}>{text}</T>
      </View>
      {/* Ekran okuyucuda günler tek tek değil, yukarı ve aşağı kaydırınca okunur. */}
      <View importantForAccessibility="no-hide-descendants">
        <View style={styles.plot}>
          {days.map((d, i) => (
            <Pressable key={i} onPress={() => setPicked(i === picked ? null : i)}
              accessible={false} style={[styles.slot, i === at && styles.slotOn]}>
              {d.taken > 0 && (
                <View style={[styles.column, { height: `${(d.taken / max) * 100}%` }]}><View style={styles.top} /></View>
              )}
            </Pressable>
          ))}
        </View>
        <View style={[styles.labels, !week && { justifyContent: 'space-between' }]}>
          {(week ? days : [days[0], days[days.length - 1]]).map((d, i) => (
            <T key={i} v="small" tint={color.quiet} maxFontSizeMultiplier={1.3}
              style={week && { flex: 1, textAlign: 'center' }}>
              {week ? WEEKDAYS[d.day.getDay()] : dayName(d.day)}
            </T>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  plot: { flexDirection: 'row', height: 88, borderBottomWidth: 1, borderBottomColor: color.edge },
  // Dokunulan yer sütun değil bütün şerittir; boş gün de seçilir.
  slot: {
    flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 1, paddingTop: space.xs,
    borderTopLeftRadius: 4, borderTopRightRadius: 4,
  },
  slotOn: { backgroundColor: color.sunk },
  column: {
    width: '100%', maxWidth: 24, minHeight: 4, borderTopLeftRadius: 4, borderTopRightRadius: 4,
    backgroundColor: color.yellow, overflow: 'hidden',
  },
  // Sarı beyazda, parlak ışıkta zayıf kalır; sütunun boyu koyu tepesinden okunur.
  top: { height: 3, backgroundColor: color.amber },
  labels: { flexDirection: 'row', marginTop: space.xs },
});
