import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { remaining, when } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit } from '@/lib/types';
import { color, radius, shadow, space } from '@/theme';
import { ToolPhoto } from './tool-photo';
import { Icon, T } from './ui';

/** Ekrandaki ad. "13 mm" satır sonunda ikiye bölünmez; uzun ölçü sığmayabilir, o bölünür. */
export function shownName(t: { name: string; size: string | null }): string {
  return fullName({ name: t.name, size: t.size && t.size.length <= 12 ? t.size.replace(/ /g, '\u00a0') : t.size });
}

export const URGENCY = { ok: color.quiet, soon: color.amber, late: color.red } as const;

/** Ana ekranda, üstümdeki bir alet. */
export function LoanRow({ unit }: { unit: LoanedUnit }) {
  const left = remaining(unit.dueAt);
  const name = fullName(unit);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${left.text}, dönüş ${when(unit.dueAt)}`}
      onPress={() => router.navigate({ pathname: '/tool/[id]', params: { id: unit.toolId } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
    >
      <ToolPhoto path={unit.photoPath} category={unit.category} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong">{shownName(unit)}</T>
        <View style={styles.due}>
          <T v={left.urgency === 'ok' ? 'body' : 'strong'} tint={URGENCY[left.urgency]}>
            {left.urgency !== 'ok' && (
              <Icon name="clock-alert-outline" size={18} tint={URGENCY[left.urgency]} />
            )}
            {left.urgency === 'ok' ? left.text : ` ${left.text}`}
          </T>
          <T v="small" tint={color.quiet}>{when(unit.dueAt)}</T>
        </View>
      </View>
      <Icon name="chevron-right" tint={color.quiet} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, backgroundColor: color.surface,
    borderRadius: radius.m, padding: space.m, ...shadow,
  },
  due: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.s },
});
