import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { remaining, when } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit } from '@/lib/types';
import { color, radius, shadow, space } from '@/theme';
import { ToolPhoto } from './tool-photo';
import { Icon, T } from './ui';

export const URGENCY = { ok: color.quiet, soon: color.amber, late: color.red } as const;

/** Ödünçteki bir alet: ana ekranda ve sorumlu ekranında aynı satır. */
export function LoanRow({ unit, showHolder = false }: { unit: LoanedUnit; showHolder?: boolean }) {
  const left = remaining(unit.dueAt);
  const name = fullName(unit);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${showHolder ? `${unit.holderName}, ` : ''}${left.text}, dönüş ${when(unit.dueAt)}`}
      onPress={() => router.navigate({ pathname: '/tool/[id]', params: { id: unit.toolId } })}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
    >
      <ToolPhoto path={unit.photoPath} category={unit.category} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="strong">{name}</T>
        {showHolder && <T v="small">{unit.holderName}</T>}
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
