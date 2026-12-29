import { StyleSheet, View } from 'react-native';

import { color } from '@/theme';
import { T } from './ui';

/** Adın baş harfi; gecikeni olan kişide kırmızı, hesabı kapalı olanda gri. */
export function Initial({ name, late = false, off = false }: { name: string; late?: boolean; off?: boolean }) {
  const [back, tint] = late ? [color.redTint, color.red] : off ? [color.sunk, color.quiet]
    : [color.greenTint, color.green];
  return (
    <View style={[styles.initial, { backgroundColor: back }]}
      accessible={false} importantForAccessibility="no-hide-descendants">
      <T v="strong" tint={tint} allowFontScaling={false}>{name.trim().charAt(0).toLocaleUpperCase('tr')}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  initial: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
