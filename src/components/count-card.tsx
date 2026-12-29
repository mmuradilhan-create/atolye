import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { countDue, nextCount } from '@/lib/count';
import { dayName } from '@/lib/dates';
import { useCount } from '@/state/count';
import { color, space } from '@/theme';
import { Card, Icon, T } from './ui';

/** Yönetim'deki Sayım satırı; zamanı gelince ve sayım yarımken bunu söyler. */
export function CountCard() {
  const { data, open } = useCount();
  const last = data?.last?.finishedAt;
  const next = last && nextCount(last, data.months);
  // Hiç sayım yapmamış atölyeye "zamanı geldi" denmez.
  const due = !open && !!last && countDue(data);
  const title = open ? 'Sayım sürüyor' : due ? 'Sayım zamanı geldi' : 'Sayım';
  const detail = open ? `${open.photos.length} yer çekildi, kaldığın yerden sürer`
    : due ? `Son sayım: ${dayName(last!)}`
    : next ? `Sıradaki: ${dayName(next)}` : 'Aletler yerinde mi, fotoğrafla bak';
  const tint = open || due ? color.amber : color.green;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`}
      onPress={() => router.navigate('/count')} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      <Card style={styles.card}>
        <Icon name={open || due ? 'clipboard-clock-outline' : 'clipboard-check-outline'} size={28} tint={tint} />
        <View style={{ flex: 1 }}>
          <T v="strong">{title}</T>
          <T v="small" tint={open || due ? color.amber : color.quiet}>{detail}</T>
        </View>
        <Icon name="chevron-right" tint={color.quiet} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
