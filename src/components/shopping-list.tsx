import { useState } from 'react';
import { Pressable, Share, StyleSheet, useWindowDimensions, View } from 'react-native';

import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { fullName } from '@/lib/tools';
import type { ShoppingItem } from '@/lib/types';
import { color, space } from '@/theme';
import { MoreButton } from './more-button';
import { ToolPhoto } from './tool-photo';
import { Button, Card, Notice, T } from './ui';

/** Listenin önce bu kadarı görünür. */
const SHOWN = 3;

/** "Bitti" denen malzemeler. Yenisi fotoğrafla alınınca satır kendiliğinden kalkar. */
export function ShoppingList({ items, onChange }: {
  items: ShoppingItem[]; onChange: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Büyük yazıda ad bu kadar yer bulamazsa Alındı düğmesi alt satıra iner.
  const nameWidth = 150 * Math.min(Math.max(useWindowDimensions().fontScale, 1), 1.6);
  const hidden = items.length > SHOWN + 1 ? items.length - SHOWN : 0;
  const [error, setError] = useState<string | null>(null);

  const settle = async (item: ShoppingItem, bought: boolean) => {
    setBusy(item.toolId);
    setError(null);
    try {
      await backend.settle(item.toolId, bought);
    } catch (e) {
      const failure = toAppError(e);
      // Yenisi bu arada fotoğraflandıysa satır zaten kalkmıştır; liste yenilenince görünür.
      if (failure.code !== 'type_gone') setError(failure.message);
    }
    await onChange();
    setBusy(null);
  };
  const share = () => Share.share({
    message: ['Atölyeye alınacaklar:', ...items.map((i) => `- ${fullName(i)}`)].join('\n'),
  }).catch(() => undefined);

  return (
    <>
      <View style={styles.head}>
        <T v="heading" style={{ flex: 1 }}>Alınacaklar</T>
        <Button kind="plain" icon="share-variant" label="Paylaş" onPress={share} />
      </View>
      {error && <Notice tone="error" text={error} />}
      <Card style={{ paddingVertical: space.xs }}>
        {(all || !hidden ? items : items.slice(0, SHOWN)).map((item, i) => {
          const name = fullName(item);
          const detail = `${item.by}, ${when(item.at)}`;
          const expanded = open === item.toolId;
          return (
            <View key={item.toolId} style={i > 0 && styles.line}>
              <View style={styles.row}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${detail}`}
                  accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : item.toolId)}
                  style={({ pressed }) => [styles.item, { minWidth: nameWidth }, pressed && { opacity: 0.7 }]}>
                  <ToolPhoto path={item.photoPath} category={item.category} size={48} />
                  <View style={{ flex: 1 }}>
                    <T v="strong">{name}</T>
                    <T v="small" tint={color.quiet}>{detail}</T>
                  </View>
                </Pressable>
                <Button kind="plain" label="Alındı" busy={busy === item.toolId} disabled={busy !== null}
                  onPress={() => settle(item, true)} />
              </View>
              {expanded && (
                <View style={{ gap: space.s, paddingBottom: space.m }}>
                  <T v="small" tint={color.quiet}>
                    Alındı dersen malzeme yeniden Atölyede görünür. Artık alınmayacaksa listeden çıkar.
                  </T>
                  <Button kind="danger" label="Alınmayacak, çıkar" disabled={busy !== null}
                    onPress={() => settle(item, false)} />
                </View>
              )}
            </View>
          );
        })}
        {hidden > 0 && <MoreButton expanded={all} label={`${hidden} malzeme`} onPress={() => setAll(!all)} />}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m, marginTop: space.s },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.s },
  item: {
    flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: 'row', alignItems: 'center', gap: space.m,
    paddingVertical: space.s,
  },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
