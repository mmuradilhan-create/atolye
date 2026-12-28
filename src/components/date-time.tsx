import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, View } from 'react-native';

import { clock, when } from '@/lib/dates';
import { color, space } from '@/theme';
import { Button } from './ui';

type Props = { value: Date; onChange: (date: Date) => void };

/** Telefonun kendi tarih ve saat seçicisi. Tarayıcı karşılığı date-time.web.tsx. */
export function DateTime({ value, onChange }: Props) {
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={value} mode="datetime" display="inline" locale="tr-TR" minuteInterval={5}
        minimumDate={new Date()} accentColor={color.green} themeVariant="light"
        onChange={(_e, date) => date && onChange(date)}
      />
    );
  }
  const open = (mode: 'date' | 'time') =>
    DateTimePickerAndroid.open({
      value, mode, is24Hour: true, minimumDate: mode === 'date' ? new Date() : undefined,
      onChange: (event, date) => { if (event.type === 'set' && date) onChange(date); },
    });
  return (
    <View style={{ flexDirection: 'row', gap: space.s }}>
      <Button kind="plain" icon="calendar" label={when(value).replace(/ \d\d:\d\d$/, '')}
        onPress={() => open('date')} style={{ flex: 1 }} />
      <Button kind="plain" icon="clock-outline" label={clock(value)}
        onPress={() => open('time')} style={{ flex: 1 }} />
    </View>
  );
}
