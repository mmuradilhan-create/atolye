import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { backend } from '@/lib/backend';
import type { CountItem, CountPhoto } from '@/lib/count';
import { fullName } from '@/lib/tools';
import type { Box, ToolType } from '@/lib/types';
import { color, radius, space } from '@/theme';
import { NumberBadge } from './numbered-photo';
import { Card, Chip, Icon, T } from './ui';

const CROP = 96;

/** Depodaki fotoğrafın süreli adresi. */
export function usePhotoUrl(path: string | undefined): string | null {
  const [found, setFound] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    backend.photoUrl(path).then((url) => live && setFound({ path, url }), () => undefined);
    return () => { live = false; };
  }, [path]);
  return found && found.path === path ? found.url : null;
}

/** Fotoğraftan tek aletin yeri. Yeni dosya kesilmez, fotoğraf büyütülüp kaydırılır. */
function Crop({ url, photo, box }: { url: string | null; photo: CountPhoto; box: Box }) {
  const scale = CROP / Math.max(box.width * photo.width, box.height * photo.height) * 0.9;
  const [width, height] = [photo.width * scale, photo.height * scale];
  return (
    <View style={styles.crop} accessible={false} importantForAccessibility="no-hide-descendants">
      {url && (
        <Image source={{ uri: url, cacheKey: photo.photoPath }} allowDownscaling={false} accessible={false}
          style={{
            position: 'absolute', width, height,
            left: CROP / 2 - (box.x + box.width / 2) * width,
            top: CROP / 2 - (box.y + box.height / 2) * height,
          }} />
      )}
    </View>
  );
}

/** Sayım fotoğrafındaki tek alet: hangisi olduğu, belli değilse ya da yanlışsa sorusu. */
export function CountItemCard({ no, item, photo, url, types, onAnswer }: {
  no: number; item: CountItem; photo: CountPhoto; url: string | null; types: ToolType[];
  onAnswer: (typeId: string | null) => void;
}) {
  const [changing, setChanging] = useState(false);
  const options = types.filter((t) => item.options.includes(t.typeId));
  const chosen = options.find((t) => t.typeId === item.typeId);
  const asking = item.open || changing;
  const oneName = options.every((t) => t.name === options[0]?.name);
  const single = options.length === 1;
  const question = single ? `${fullName(options[0])}, doğru mu?`
    : oneName ? `${options[0]?.name}: ölçüsü hangisi?` : 'Bu hangisi?';
  const answer = (typeId: string | null) => { setChanging(false); onAnswer(typeId); };
  return (
    <Card style={[styles.card, item.open && styles.waiting]}>
      <View style={styles.row}>
        <Crop url={url} photo={photo} box={item.box} />
        <View style={{ flex: 1, gap: space.xs }}>
          <View style={styles.title}>
            <NumberBadge no={no} />
            <T v="strong" style={{ flex: 1 }}>
              {asking ? question : chosen ? fullName(chosen) : item.name}
            </T>
          </View>
          {!asking && (
            <T v="small" tint={color.quiet}>
              {chosen ? 'Görüldü' : options.length > 0 ? 'Listedekilerden biri değil dedin' : 'Listede yok'}
            </T>
          )}
          {asking && oneName && !single && (
            <T v="small" tint={color.quiet}>Fotoğrafta okunmuyor, aletin üstüne bak.</T>
          )}
        </View>
        {!asking && options.length > 0 && (
          <Pressable accessibilityRole="button" onPress={() => setChanging(true)} style={styles.change}
            accessibilityLabel={`${no} numarayı düzelt: ${chosen ? fullName(chosen) : item.name}`}>
            <Icon name="pencil-outline" tint={color.quiet} />
          </Pressable>
        )}
      </View>
      {asking && (
        <View style={styles.chips}>
          {options.map((t) => (
            <Chip key={t.typeId} selected={!item.open && t.typeId === item.typeId}
              label={single ? 'Evet' : oneName ? t.size ?? 'Ölçüsü yazmayan' : fullName(t)}
              onPress={() => answer(t.typeId)} />
          ))}
          <Chip label={single ? 'Hayır' : 'Hiçbiri'} selected={!item.open && !item.typeId}
            onPress={() => answer(null)} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.m },
  waiting: { borderWidth: 2, borderColor: color.yellow },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  change: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  crop: {
    width: CROP, height: CROP, borderRadius: radius.s, overflow: 'hidden', backgroundColor: color.sunk,
  },
});
