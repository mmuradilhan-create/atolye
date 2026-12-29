import { Pressable, StyleSheet } from 'react-native';

import { color } from '@/theme';
import { T } from './ui';

/** Kart içindeki listenin son satırı: gerisini açar, açıksa kapatır. label: "3 alet" gibi, kaçının gizli olduğu. */
export function MoreButton({ expanded, label, onPress }: {
  expanded: boolean; label: string; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onPress}
      style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
      <T v="strong" tint={color.green}>{expanded ? 'Daha az göster' : `${label} daha göster`}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  more: {
    minHeight: 48, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
