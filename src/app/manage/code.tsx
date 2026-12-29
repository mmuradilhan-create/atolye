import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, useWindowDimensions, View } from 'react-native';

import { QrCode } from '@/components/qr-code';
import { Button, Card, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { codeLink, spaced } from '@/lib/invite';
import { useMe } from '@/state/session';
import { color, space } from '@/theme';

/** Karekod gösterilirken "okuttu, girdi mi?" diye bu aralıkla bakılır. */
const LOOK_MS = 4_000;

/** Davet listeden düştü ve kişi ekipte göründü: karşıdaki katıldı. Giriş kodu için bilinemez. */
function useJoined(code: string, name: string, login: boolean) {
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    if (login || joined) return;
    let waiting = false;
    const timer = setInterval(async () => {
      try {
        if ((await backend.invites()).some((i) => i.code === code)) waiting = true;
        else if (waiting) setJoined((await backend.people()).some((p) => p.fullName === name));
      } catch { /* Bağlantı yoksa sıradaki bakışta anlaşılır. */ }
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [code, name, login, joined]);
  return joined;
}

/** Yeni kişinin davet kodu veya telefonu değişenin giriş kodu: karşıdaki okutur ya da mesajla alır. */
export default function Code() {
  const { code, name, until, login } =
    useLocalSearchParams<{ code: string; name: string; until: string; login?: string }>();
  const { workshop } = useMe();
  const { width } = useWindowDimensions();
  const valid = when(new Date(until));
  const joined = useJoined(code, name, !!login);
  const steps = [
    backend.installUrl && 'Uygulama yoksa telefonunun kamerasını karekoda tutar ve çıkan adresten indirir.',
    'Uygulamayı açar, “Kodla giriş yap” ve “Karekodu okut” der.',
    backend.installUrl ? 'Aynı karekodu bir kez daha okutur.' : 'Bu karekodu okutur.',
  ].filter(Boolean);

  const send = () => Share.share({
    message: [
      login ? `${workshop} için giriş kodun hazır.` : `${workshop} seni Atölye uygulamasına ekledi.`,
      '',
      ...[
        backend.installUrl && `Uygulamayı indir: ${backend.installUrl}`,
        'Uygulamayı aç, "Kodla giriş yap" seçeneğine bas.',
        'Bu mesajı kopyala, "Gelen mesajı yapıştır" düğmesine bas.',
      ].filter(Boolean).map((step, i) => `${i + 1}. ${step}`),
      '',
      `${login ? 'Giriş' : 'Davet'} kodu: ${code}`,
      `Son kullanma: ${valid}`,
    ].join('\n'),
  }).catch(() => undefined);

  if (joined) {
    return (
      <Page footer={<Button label="Tamam" onPress={() => router.back()} />}>
        <Stack.Screen options={{ title: 'Davet kodu' }} />
        <T v="title">{name}</T>
        <Notice tone="done" text="Atölyeye katıldı. Aldığı aletler artık Yönetim’de görünür." />
      </Page>
    );
  }
  return (
    <Page footer={
      <>
        <Button icon="share-variant" label="Mesajla gönder" onPress={send} />
        <Button kind="plain" label="Tamam" onPress={() => router.back()} />
      </>
    }>
      <Stack.Screen options={{ title: login ? 'Giriş kodu' : 'Davet kodu' }} />
      <View>
        <T v="title">{name}</T>
        <T tint={color.quiet}>
          {login ? 'Yeni telefonunda bu karekodu okutunca kaldığı yerden devam eder. Eski telefonundaki oturum kapanır.'
            : 'Bu karekodu kendi telefonuyla okutunca atölyeye katılır.'}
        </T>
      </View>
      <Card style={{ alignItems: 'center', gap: space.s }}>
        <QrCode text={codeLink(backend.installUrl, code)} width={Math.min(width - 72, 280)}
          label={`Karekod, kod ${spaced(code)}`} />
        <T v="title" selectable style={{ letterSpacing: 3 }}>{spaced(code)}</T>
        <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
          {`Bir kez kullanılır.\nSon kullanma: ${valid}`}
        </T>
      </Card>
      <Card style={{ gap: space.s }}>
        <T v="strong">Yanındaysa</T>
        {steps.map((step, i) => (
          <View key={step} style={{ flexDirection: 'row', gap: space.s }}>
            <T style={{ minWidth: 20 }}>{`${i + 1}.`}</T>
            <T style={{ flex: 1 }}>{step}</T>
          </View>
        ))}
        <T v="small" tint={color.quiet}>Yanında değilse kodu “Mesajla gönder” ile ilet.</T>
      </Card>
    </Page>
  );
}
