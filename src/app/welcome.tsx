import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { NumberBadge } from '@/components/numbered-photo';
import { Button, Card, LinkButton, Page, T } from '@/components/ui';
import { URGENCY } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { useSession } from '@/state/session';
import { color, radius, space } from '@/theme';

/** Çizimdeki aletler, numaralarının yeri ve altlarında duran örnek kayıt. */
const TOOLS = [
  { name: 'Pense', status: 'Zeynep Kaya, 2 saat gecikti', tint: URGENCY.late, left: '9%', top: '5%' },
  { name: 'Matkap', status: 'Ahmet Usta, 3 saat kaldı', tint: color.quiet, left: '52%', top: '5%' },
  { name: 'Düz tornavida', status: 'Atölyede', tint: color.green, left: '7%', top: '70%' },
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
        <View style={styles.links}>
          {canOpen && <LinkButton label="Yeni atölye aç" onPress={() => router.navigate('/open-workshop')} />}
          <LinkButton label="E-postayla giriş yap" onPress={() => router.navigate('/sign-in')} />
        </View>
      </>
    }>
      <View style={styles.brand}>
        <View style={styles.logo}>
          <Image source={require('@/assets/images/splash-icon.png')} style={{ width: 38, height: 38 }} />
        </View>
        <T v="heading">Atölye</T>
      </View>
      <T v="title">Hangi alet kimde, kayıtlı</T>
      {/* Uygulamanın yaptığı iş tek kartta: fotoğraftaki numara, altındaki kaydın numarasıdır. */}
      <Card style={styles.sample}>
        <View style={styles.picture} accessible accessibilityRole="image"
          accessibilityLabel="Tezgâhta fotoğrafı çekilmiş üç alet, her birinin üstünde numarası var">
          <Image source={require('@/assets/ornek/karsilama.webp')} style={styles.bench} />
          {TOOLS.map(({ name, left, top }, i) => (
            <View key={name} style={[styles.number, { left, top }]}><NumberBadge no={i + 1} /></View>
          ))}
        </View>
        {TOOLS.map(({ name, status, tint }, i) => (
          <View key={name} accessible accessibilityLabel={`${name}. ${status}`}
            style={[styles.row, i > 0 && styles.line]}>
            <NumberBadge no={i + 1} />
            <View style={styles.record}>
              <T v="strong">{name}</T>
              <T v="small" tint={tint} style={{ fontWeight: tint === URGENCY.late ? '700' : '400' }}>{status}</T>
            </View>
          </View>
        ))}
      </Card>
      <T tint={color.quiet}>
        Alet alınırken ve geri bırakılırken fotoğrafı çekilir. Kimde olduğu ve ne zaman döneceği kayıt altında kalır.
      </T>
    </Page>
  );
}

const styles = StyleSheet.create({
  // Sığmazsa alt alta iner.
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  logo: {
    width: 46, height: 46, borderRadius: radius.m, backgroundColor: color.yellow,
    alignItems: 'center', justifyContent: 'center',
  },
  sample: { padding: 0, overflow: 'hidden' },
  // Çizimin üst kısmı: dördüncü alet dışarıda kalır, küçük telefonda kayıtlara yer açılır.
  picture: { width: '100%', aspectRatio: 1.64, overflow: 'hidden' },
  bench: { width: '100%', aspectRatio: 10 / 9 },
  number: { position: 'absolute' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 46,
    paddingHorizontal: space.m, paddingVertical: space.s,
  },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  // Durum, adın yanına sığmazsa altına iner.
  record: {
    flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space.s,
    justifyContent: 'space-between',
  },
});
