import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { color, radius, space } from '@/theme';
import { Icon, T, type IconName } from './ui';

const PHOTO = {
  sideBySide: require('@/assets/help/yan-yana.webp'),
  piled: require('@/assets/help/ust-uste.webp'),
  inPlace: require('@/assets/help/yerinde.webp'),
};

/** Doğru ve yanlış fotoğraf yan yana. */
export function PhotoExamples({ kind }: { kind: 'take' | 'return' }) {
  return (
    <View style={styles.pair}>
      <Shot photo={kind === 'take' ? 'sideBySide' : 'inPlace'} icon="check-circle" tint={color.green}
        title={kind === 'take' ? 'Yan yana koy' : 'Hepsi yerinde ve görünüyor'} />
      <Shot photo="piled" icon="close-circle" tint={color.red}
        title={kind === 'take' ? 'Üst üste koyma' : 'Üst üste, seçilmiyor'} />
    </View>
  );
}

/** Üstünde alet olmayana uygulamanın tamamı: alırken çek, bırakırken yine çek. */
export function FirstSteps() {
  return (
    <View style={{ gap: space.m }}>
      <T v="heading">Üstünde alet yok</T>
      <TwoShots onTake={() => router.navigate('/take/camera')} />
    </View>
  );
}

/** onTake: çizimdeki çekim düğmesine basmayı deneyen kişi kamerayı bulsun. */
export function TwoShots({ onTake }: { onTake?: () => void }) {
  return (
    <View style={styles.pair}>
      <Shot photo="sideBySide" title="Alırken çek" text="Aletleri yan yana koy, Al düğmesine bas."
        onPress={onTake} />
      <Shot photo="inPlace" title="Bırakırken yine çek" text="Yerine koy, Bırak düğmesine bas." />
    </View>
  );
}

function Shot({ photo, title, text, icon, tint, onPress }: {
  photo: keyof typeof PHOTO; title: string; text?: string; icon?: IconName; tint?: string;
  onPress?: () => void;
}) {
  const picture = <Image source={PHOTO[photo]} style={styles.photo} />;
  return (
    <View style={styles.shot}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Al, fotoğraf çek" onPress={onPress}
          style={({ pressed }) => pressed && { opacity: 0.8 }}>{picture}</Pressable>
      ) : picture}
      <View style={styles.caption}>
        {icon && <Icon name={icon} size={20} tint={tint} />}
        {/* Dar sütunda "Bırakırken" sığsın. */}
        <T v="strong" maxFontSizeMultiplier={1.5} style={{ flex: 1 }}>{title}</T>
      </View>
      {text && <T v="small" tint={color.quiet}>{text}</T>}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.m },
  shot: { flex: 1, gap: space.xs },
  photo: { width: '100%', aspectRatio: 4 / 5, borderRadius: radius.s },
  caption: { flexDirection: 'row', gap: space.xs },
});
