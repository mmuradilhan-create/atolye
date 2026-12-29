import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';

import { clock } from '@/lib/dates';
import { color, space } from '@/theme';
import { Button } from './ui';

type Props = { value: Date; onChange: (date: Date) => void };

const DAY = 24 * 3_600_000;
/** Sunucu en fazla 1 yıl sonrasını kabul eder. */
const limits = () => ({ minimumDate: new Date(), maximumDate: new Date(Date.now() + 364 * DAY) });

/** Telefonun kendi tarih ve saat seçicisi. Tarayıcı karşılığı date-time.web.tsx. */
export function DateTime({ value, onChange }: Props) {
  if (Platform.OS === 'ios') {
    return (
      // Takvimin genişliğini iOS belirler, satırı doldurmaz; ortalanmazsa sola yapışık kalır.
      <View style={{ alignItems: 'center' }}>
        <DateTimePicker
          value={value} mode="datetime" display="inline" locale="tr-TR" minuteInterval={5}
          {...limits()} accentColor={color.green} themeVariant="light"
          onValueChange={(_e, date) => onChange(date)}
        />
      </View>
    );
  }
  const pickDate = () => DateTimePickerAndroid.open({
    ...limits(), value, mode: 'date', onValueChange: (_e, date) => onChange(date),
  });
  const pickTime = () => DateTimePickerAndroid.open({
    value, mode: 'time', is24Hour: true,
    onValueChange: (_e, date) => {
      // Saat seçicide alt sınır yok: bugün için geçmiş bir saat seçildiyse yarınki o saattir.
      const next = new Date(date);
      if (next <= new Date()) next.setDate(next.getDate() + 1);
      onChange(next);
    },
  });
  return (
    // Büyük yazıda alt alta geçer, "Takvim" ortasından bölünmez.
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      <Button kind="plain" icon="calendar" label="Takvim" onPress={pickDate}
        style={{ flexGrow: 1 }} />
      <Button kind="plain" icon="clock-outline" label={`Saat ${clock(value)}`}
        onPress={pickTime} style={{ flexGrow: 1 }} />
    </View>
  );
}
