import { useState } from 'react';
import { View } from 'react-native';

import { duePresets, when } from '@/lib/dates';
import { space } from '@/theme';
import { DateTime } from './date-time';
import { Choice } from './ui';

/** Geri getirme zamanı: hazır seçenekler ve "başka bir zaman". */
export function DueChoice({ value, onChange }: { value: Date | null; onChange: (d: Date) => void }) {
  const [presets] = useState(() => duePresets());
  const [custom, setCustom] = useState(false);
  return (
    <View style={{ gap: space.s }} accessibilityRole="radiogroup">
      {presets.map((p) => (
        <Choice
          key={p.label} label={p.label} detail={when(p.date)}
          selected={!custom && value?.getTime() === p.date.getTime()}
          onPress={() => { setCustom(false); onChange(p.date); }}
        />
      ))}
      <Choice
        label="Başka bir zaman" detail={custom && value ? when(value) : 'Tarih ve saat seç'}
        selected={custom}
        onPress={() => {
          setCustom(true);
          onChange(value ?? presets.at(-1)!.date);
        }}
      />
      {custom && value && <DateTime value={value} onChange={onChange} />}
    </View>
  );
}
