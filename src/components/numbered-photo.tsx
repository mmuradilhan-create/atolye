import { Image } from 'expo-image';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import type { RawPhoto } from '@/lib/photo';
import type { Box } from '@/lib/types';
import { color, MAX_WIDTH, radius, space } from '@/theme';
import { T } from './ui';

/** Dik fotoğraf bundan uzun durmaz, kısa ekranda daha da kısalır; altındaki ilk alet de ekranda kalsın. */
const NARROWEST = 0.96;
const TALLEST = 0.42;
/** Bırakırken fotoğraf düzeltilmez, yalnızca bakılır; aletlerin listesi ekranda kalsın. */
const TALLEST_BACK = 0.32;

export type Mark = { key: string; no: number; box: Box; waiting: boolean };

/** Çekilen fotoğraf: tanınan aletler numaralı. Numarasız kalan alet hemen göze çarpar. */
export function NumberedPhoto({ photo, marks, back = false }: {
  photo: RawPhoto; marks: Mark[]; back?: boolean;
}) {
  const ratio = photo.width / photo.height;
  const { width, height } = useWindowDimensions();
  const narrowest = Math.max(NARROWEST, (Math.min(width, MAX_WIDTH) - 2 * space.l) / (height * (back ? TALLEST_BACK : TALLEST)));
  const source = { uri: photo.uri };
  const label = marks.length > 0
    ? `Çektiğin fotoğraf, ${marks.length} alet numaralı` : 'Çektiğin fotoğraf';
  return (
    <View style={[styles.frame, { aspectRatio: Math.max(ratio, narrowest) }]}>
      {ratio < narrowest && (
        <Image source={source} style={styles.back} contentFit="cover" blurRadius={24} accessible={false} />
      )}
      <View style={{ height: '100%', aspectRatio: ratio }}>
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain"
          accessibilityLabel={label} />
        {marks.map(({ key, no, box, waiting }) => (
          <View key={key} pointerEvents="none" accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[styles.outline, {
              left: `${box.x * 100}%`, top: `${box.y * 100}%`,
              width: `${box.width * 100}%`, height: `${box.height * 100}%`,
            }]}>
            <View style={[styles.box, waiting && { borderColor: color.yellow }]}>
              <View style={[
                styles.badge, box.y < 0.04 && { top: 0 }, box.x < 0.04 && { left: 0 },
              ]}>
                <NumberBadge no={no} back={back} />
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Fotoğraftaki numaranın aynısı, aletin kartında. back: bırakılan alet, yeşil. */
export function NumberBadge({ no, back = false }: { no: number; back?: boolean }) {
  return (
    <View style={[styles.number, back && { backgroundColor: color.green }]}>
      <T v="small" tint={back ? color.onGreen : color.onYellow} allowFontScaling={false} style={{ fontWeight: '800' }}>{no}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%', borderRadius: radius.m, overflow: 'hidden', backgroundColor: color.sunk,
    alignItems: 'center', justifyContent: 'center',
  },
  back: { position: 'absolute', top: '-20%', bottom: '-20%', left: '-20%', right: '-20%', opacity: 0.5 },
  // Beyaz çerçeve açık renk tezgâhta da seçilsin diye dışında ince koyu çizgi var.
  outline: { position: 'absolute', borderRadius: radius.s, borderWidth: 1, borderColor: '#00000099' },
  box: { flex: 1, borderRadius: radius.s - 1, borderWidth: 2.5, borderColor: '#FFFFFF' },
  badge: { position: 'absolute', top: -12, left: -12 },
  number: {
    minWidth: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: '#FFFFFF',
    paddingHorizontal: 4, backgroundColor: color.yellow, alignItems: 'center', justifyContent: 'center',
  },
});
