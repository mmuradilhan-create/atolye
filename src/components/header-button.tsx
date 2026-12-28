import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { color, radius, space } from '@/theme';
import { Icon, T, type IconName } from './ui';

/** Ekran başlığının sağındaki düğmeler. */
export function HeaderButtons({ children }: { children: ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

/** named: adı simgenin yanında yazar, kenarı çizilir. */
export function HeaderButton({ icon, label, to, named = false }: {
  icon: IconName; label: string; to: Href; named?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={named ? 4 : 0}
      onPress={() => router.navigate(to)}
      style={({ pressed }) => [named ? styles.named : styles.icon, pressed && { opacity: 0.5 }]}>
      <Icon name={icon} size={named ? 22 : 26} />
      {/* Başlık sabit yükseklikte; yazı sınırsız büyürse taşar. */}
      {named && <T v="strong" maxFontSizeMultiplier={1.2} style={{ fontSize: 16 }}>{label}</T>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingRight: space.s },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  named: {
    height: 40, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m,
    borderRadius: radius.m, borderWidth: 1, borderColor: color.edge, backgroundColor: color.surface,
  },
});
