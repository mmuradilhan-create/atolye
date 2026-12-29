import { StyleSheet, View } from 'react-native';

import { color } from '@/theme';
import { T } from './ui';

const TICKS = 44;
const SIZE = 136;
const TICK = { width: 6, height: 17 };

/** Halka biçiminde pay göstergesi: yeşil çizgiler iyi olan, kırmızılar kalan. Yazılar anlamı ayrıca taşır. */
export function Ring({ good, total, text }: { good: number; total: number; text: string }) {
  // Tek bir geç dönüş de halkada görünsün, hepsi geçse tek yeşil kalmasın.
  const share = Math.round((good / total) * TICKS);
  const green = good === total ? TICKS : good === 0 ? 0 : Math.min(Math.max(share, 1), TICKS - 1);
  return (
    <View style={styles.ring} accessible={false} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: TICKS }, (_, i) => (
        <View key={i} style={[styles.tick, {
          backgroundColor: i < green ? color.green : color.red,
          transform: [
            { rotate: `${(i + 0.5) * (360 / TICKS)}deg` }, { translateY: (TICK.height - SIZE) / 2 },
          ],
        }]} />
      ))}
      <T style={[styles.text, text.length > 3 && { fontSize: 27 }]} allowFontScaling={false} numberOfLines={1}>{text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  tick: { position: 'absolute', ...TICK, borderRadius: 3 },
  text: { fontSize: 36, lineHeight: 42, fontWeight: '800' },
});
