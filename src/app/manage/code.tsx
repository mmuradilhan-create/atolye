import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Share, useWindowDimensions, View } from 'react-native';

import { QrCode } from '@/components/qr-code';
import { Button, Card, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { codeLink, spaced } from '@/lib/invite';
import { useMe } from '@/state/session';
import { color, space } from '@/theme';

/** Yeni kişinin davet kodu veya telefonu değişenin giriş kodu: karşıdaki okutur ya da mesajla alır. */
export default function Code() {
  const { code, name, until, login } =
    useLocalSearchParams<{ code: string; name: string; until: string; login?: string }>();
  const { workshop } = useMe();
  const { width } = useWindowDimensions();
  const valid = when(new Date(until));

  const send = () => Share.share({
    message: [
      login ? `${workshop} için giriş kodun hazır.` : `${workshop} seni Atölye uygulamasına ekledi.`,
      '',
      ...[
        backend.installUrl && `Android telefona indir: ${backend.installUrl}`,
        'Uygulamayı aç, "Kodla giriş yap" seçeneğine bas.',
        'Bu mesajı kopyala, "Gelen mesajı yapıştır" düğmesine bas.',
      ].filter(Boolean).map((step, i) => `${i + 1}. ${step}`),
      '',
      `${login ? 'Giriş' : 'Davet'} kodu: ${code}`,
      `Son kullanma: ${valid}`,
    ].join('\n'),
  }).catch(() => undefined);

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
        <T v="small" tint={color.quiet}>{`Tek kullanımlık. Son kullanma: ${valid}`}</T>
      </Card>
      <Card style={{ gap: space.xs }}>
        <T v="strong">Yanındaysa</T>
        <T tint={color.quiet}>
          {`${backend.installUrl ? 'Uygulama yoksa telefonunun kamerasıyla okutur, uygulama iner. Sonra uygulamada' : 'Uygulamada'} Kodla giriş yap, Karekodu okut der ve aynı karekodu bir kez daha okutur.`}
        </T>
      </Card>
    </Page>
  );
}
