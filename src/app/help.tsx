import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { PhotoExamples } from '@/components/photo-examples';
import { Button, Icon, Page, T } from '@/components/ui';
import { HELP, type HelpItem } from '@/content/help';
import { backend } from '@/lib/backend';
import { useMe } from '@/state/session';
import { color, radius, shadow, space } from '@/theme';

// Mağazadan kurulan uygulama yalnızca mağazadan güncellenir, dosya indirme düğmesi orada bulunamaz.
const updateUrl = () =>
  (Platform.OS === 'android' && process.env.EXPO_PUBLIC_APK === '1' ? backend.installUrl : null);

export default function Help() {
  const me = useMe();
  const update = updateUrl();
  return (
    <Page>
      {HELP.filter((g) => !g.manager || me.role === 'manager').map((g) => (
        <View key={g.title} style={styles.group}>
          <T v="heading">{g.title}</T>
          <View style={styles.card}>
            {g.items.filter((item) => item.button !== 'update' || update).map((item, i) => (
              <Question key={item.title} item={item} first={i === 0} />
            ))}
          </View>
        </View>
      ))}
    </Page>
  );
}

// Her soru kendi başına açılır: üstteki kapanırsa basılan satır ekrandan kayıp gidiyordu.
function Question({ item, first }: { item: HelpItem; first: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={!first && styles.line}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)} style={({ pressed }) => [styles.head, pressed && { opacity: 0.7 }]}>
        <T style={{ flex: 1, fontWeight: open ? '700' : '400' }}>{item.title}</T>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />
      </Pressable>
      {open && <Answer item={item} />}
    </View>
  );
}

function Answer({ item: { photos, lead, steps = [], points, note, android, button } }: { item: HelpItem }) {
  const update = updateUrl();
  const extra = Platform.OS === 'ios' ? undefined : android;
  return (
    <View style={styles.body}>
      {photos && <PhotoExamples kind={photos} />}
      {lead && <Words text={lead} />}
      {[...steps, ...(extra?.steps ?? [])].map((s, i) => (
        <View key={s} style={styles.step}>
          <View style={styles.number}>
            <T v="small" maxFontSizeMultiplier={1.2} style={{ fontWeight: '700' }}>{i + 1}</T>
          </View>
          <View style={{ flex: 1 }}><Words text={s} /></View>
        </View>
      ))}
      {points?.map((p) => (
        <View key={p.text} style={{ gap: 2 }}>
          {p.title && <T v="strong">{p.title}</T>}
          <Words text={p.text} />
        </View>
      ))}
      {note && <Words text={note} tint={color.quiet} />}
      {extra && <Words text={extra.note} tint={color.quiet} />}
      {button === 'settings' && (
        <Button kind="plain" icon="cog" label="Ayarları aç" onPress={() => Linking.openSettings()} />
      )}
      {button === 'update' && update && (
        <Button kind="plain" icon="download" label="Yeni sürümü indir"
          onPress={() => Linking.openURL(update)} />
      )}
    </View>
  );
}

/** Yıldız arasındaki düğme ve ekran adlarını koyu yazar. */
function Words({ text, tint }: { text: string; tint?: string }) {
  return (
    <T tint={tint}>
      {text.split('*').map((part, i) =>
        (i % 2 ? <T key={i} tint={tint} style={{ fontWeight: '700' }}>{part}</T> : part))}
    </T>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.s, marginBottom: space.m },
  card: { backgroundColor: color.surface, borderRadius: radius.m, ...shadow },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  head: {
    flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: space.l,
    paddingVertical: space.s, gap: space.s,
  },
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
  step: { flexDirection: 'row', gap: space.m },
  number: {
    width: 26, height: 26, borderRadius: 13, backgroundColor: color.yellow, alignItems: 'center',
    justifyContent: 'center',
  },
});
