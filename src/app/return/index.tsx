import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ToolPhoto } from '@/components/tool-photo';
import { URGENCY } from '@/components/unit-row';
import { Button, Empty, Icon, Page, T } from '@/components/ui';
import { remaining } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, radius, space } from '@/theme';

export default function Return() {
  // Alet ayrıntısından gelindiyse o alet seçilidir. Sorumlu, kişinin öbür aletlerini de görür;
  // hepsini birlikte getirdiyse tek fotoğraf yeter.
  const { loan } = useLocalSearchParams<{ loan?: string }>();
  const me = useMe();
  const { width, fontScale } = useWindowDimensions();
  const { mine, out } = useTools();
  const from = out.find((u) => u.loanId === loan);
  const other = from && from.holderId !== me.id ? from : null;
  const list = !loan ? mine : other ? out.filter((u) => u.holderId === other.holderId)
    : from ? [from] : [];
  // Tek alet varsa seçecek bir şey yok, doğrudan kameraya. Liste sonradan kısalırsa atlama.
  const [only] = useState(list.length === 1 ? list[0].loanId : null);
  const [picked, setPicked] = useState<string[]>(loan ? [loan] : []);
  const chosen = list.filter((u) => picked.includes(u.loanId));
  const all = chosen.length === list.length;

  if (only) return <Redirect href={{ pathname: '/return/photo', params: { loans: only } }} />;
  if (list.length === 0) {
    return <Page><Empty icon="check-circle-outline" title="Bırakılacak alet yok"
      text="Üstünde görünen bütün aletler geri bırakılmış." /></Page>;
  }
  return (
    <Page footer={
      // En dar telefonda da yan yana sığar; yazı büyütülmüşse alt alta geçer.
      <View style={width / fontScale >= 350 ? styles.sideBySide : styles.stacked}>
        {list.length > 1 && (
          <Button kind="plain" label={all ? 'Temizle' : 'Hepsini seç'}
            // "Temizle" yazınca düğme daralıp yanındakini oynatmasın.
            style={{ minWidth: 126 * fontScale }}
            onPress={() => setPicked(all ? [] : list.map((u) => u.loanId))} />
        )}
        <Button icon="camera" disabled={chosen.length === 0} style={styles.photo}
          label={chosen.length ? `Fotoğraf çek (${chosen.length})` : 'Önce aletleri seç'}
          onPress={() => router.navigate({
            pathname: '/return/photo', params: { loans: chosen.map((u) => u.loanId).join(',') },
          })} />
      </View>
    }>
      {other && <Stack.Screen options={{ title: 'Neler geri geldi?' }} />}
      {other && <T v="strong">{`${other.holderName} üstündeki aletler`}</T>}
      {list.map((u) => (
        <Row key={u.loanId} unit={u} selected={picked.includes(u.loanId)}
          onPress={() => setPicked((p) =>
            p.includes(u.loanId) ? p.filter((x) => x !== u.loanId) : [...p, u.loanId])} />
      ))}
    </Page>
  );
}

function Row({ unit, selected, onPress }: {
  unit: LoanedUnit; selected: boolean; onPress: () => void;
}) {
  const left = remaining(unit.dueAt);
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={`${fullName(unit)}, ${left.text}`}
      accessibilityState={{ checked: selected }} onPress={onPress}
      style={({ pressed }) => [styles.row, selected && styles.on, pressed && { opacity: 0.8 }]}>
      <Icon name={selected ? 'checkbox-marked' : 'checkbox-blank-outline'} size={28}
        tint={selected ? color.green : color.quiet} />
      <ToolPhoto path={unit.photoPath} category={unit.category} size={56} />
      <View style={{ flex: 1 }}>
        <T v="strong">{fullName(unit)}</T>
        <T v="small" tint={URGENCY[left.urgency]}>{left.text}</T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sideBySide: { flexDirection: 'row', gap: space.s },
  stacked: { gap: space.s },
  photo: { flexGrow: 1, flexShrink: 1 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m,
    borderRadius: radius.m, borderWidth: 1, borderColor: color.edge, backgroundColor: color.surface,
  },
  on: { borderColor: color.green, backgroundColor: color.greenTint },
});
