import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Icon, LinkButton, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { useSession } from '@/state/session';
import { color, radius, space } from '@/theme';

/** Çizimdeki aletlerin adı ve etiketinin yeri. */
const TAGS = [
  { name: 'Pense', left: '7%', top: '41%' },
  { name: 'Akülü matkap', left: '38%', top: '38%' },
  { name: 'Düz tornavida', left: '50%', top: '67%' },
  { name: 'Kombine anahtar', left: '34%', top: '88%' },
] as const;

/** İlk açılış: uygulamanın ne yaptığı ve üç giriş yolu. */
export default function Welcome() {
  const { visitSample } = useSession();
  const [canOpen, setCanOpen] = useState(false);
  useEffect(() => {
    // Ulaşılamazsa seçenek görünmez; öteki girişler yine çalışır.
    backend.signupOpen().then(setCanOpen, () => undefined);
  }, []);
  return (
    <Page noHeader footer={
      <>
        <Button icon="qrcode-scan" label="Kodla giriş yap" onPress={() => router.navigate('/join')} />
        <Button kind="plain" icon="toolbox-outline" label="Örnek atölyeyi gez" onPress={visitSample} />
        {canOpen && <LinkButton label="Yeni atölye aç" onPress={() => router.navigate('/open-workshop')} />}
        <LinkButton label="E-postayla giriş yap" onPress={() => router.navigate('/sign-in')} />
      </>
    }>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Image source={require('@/assets/images/splash-icon.png')} style={{ width: 38, height: 38 }} />
        </View>
        <T v="heading">Atölye</T>
      </View>
      <View style={styles.picture} accessible accessibilityRole="image"
        accessibilityLabel="Tezgâhta dört alet, her birinin üstünde adı yazıyor">
        <Image source={require('@/assets/ornek/karsilama.webp')} style={StyleSheet.absoluteFill} />
        {TAGS.map(({ name, left, top }) => (
          <View key={name} style={[styles.tag, { left, top }]}>
            <Icon name="check-circle" size={18} tint={color.green} />
            <T v="small" maxFontSizeMultiplier={1.1} style={{ fontWeight: '600' }}>{name}</T>
          </View>
        ))}
      </View>
      <T v="title">Hangi alet kimde, kayıtlı</T>
      <T tint={color.quiet}>
        Alet alınırken ve geri bırakılırken fotoğrafı çekilir. Kimde olduğu ve ne zaman döneceği kayıt altında kalır.
      </T>
    </Page>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  logo: {
    width: 46, height: 46, borderRadius: radius.m, backgroundColor: color.yellow,
    alignItems: 'center', justifyContent: 'center',
  },
  picture: { width: '100%', aspectRatio: 10 / 9, borderRadius: radius.m, overflow: 'hidden' },
  tag: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: space.xs,
    backgroundColor: color.surface, borderRadius: radius.l, paddingVertical: 3, paddingLeft: 6,
    paddingRight: 10,
  },
});
