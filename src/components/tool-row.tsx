import { Pressable, StyleSheet, View } from 'react-native';

import { color, space } from '@/theme';
import { ToolPhoto } from './tool-photo';
import { Icon, T } from './ui';

/** Kart içinde tek alet: küçük fotoğraf, ad, durum. line: üstündeki satırdan çizgiyle ayrılır. */
export function ToolRow({ tool, title, detail, tint = color.quiet, bold = false, line = false, onPress }: {
  tool: { photoPath: string | null; category: string }; title: string; detail: string;
  tint?: string; bold?: boolean; line?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress}
      style={({ pressed }) => [styles.row, line && styles.line, pressed && { opacity: 0.7 }]}>
      <ToolPhoto path={tool.photoPath} category={tool.category} size={48} />
      <View style={{ flex: 1 }}>
        <T v="strong">{title}</T>
        <T v="small" tint={tint} style={bold && { fontWeight: '700' }}>{detail}</T>
      </View>
      <Icon name="chevron-right" tint={color.quiet} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
