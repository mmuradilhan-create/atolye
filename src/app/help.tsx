import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, Page, T } from '@/components/ui';
import { HELP, type HelpSection } from '@/content/help';
import { color, radius, shadow, space } from '@/theme';

export default function Help() {
  const [open, setOpen] = useState(0);
  return (
    <Page>
      {HELP.map((section, i) => (
        <View key={section.title} style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === i }}
            onPress={() => setOpen(open === i ? -1 : i)} style={styles.head}>
            <T v="strong" style={{ flex: 1 }}>{section.title}</T>
            <Icon name={open === i ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />
          </Pressable>
          {open === i && <Body section={section} />}
        </View>
      ))}
    </Page>
  );
}

function Body({ section: { lead, steps, points, note } }: { section: HelpSection }) {
  return (
    <View style={styles.body}>
      {lead && <T>{lead}</T>}
      {steps?.map((s, i) => (
        <View key={s} style={styles.step}>
          <View style={styles.number}><T v="small" style={{ fontWeight: '700' }}>{i + 1}</T></View>
          <T style={{ flex: 1 }}>{s}</T>
        </View>
      ))}
      {points?.map((p) => (
        <View key={p.text} style={{ gap: 2 }}>
          {p.title && <T v="strong">{p.title}</T>}
          <T>{p.text}</T>
        </View>
      ))}
      {note && <T tint={color.quiet}>{note}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: color.surface, borderRadius: radius.m, ...shadow },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space.l, gap: space.s },
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
  step: { flexDirection: 'row', gap: space.m },
  number: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: color.yellow, alignItems: 'center',
    justifyContent: 'center',
  },
});
