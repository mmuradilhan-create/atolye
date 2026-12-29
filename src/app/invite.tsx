import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { TwoShots } from '@/components/photo-examples';
import { Button, Card, Field, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import type { CodeOwner } from '@/lib/types';
import { color, space } from '@/theme';

/** Kod okunduktan sonra: kime ait olduğunu gösterir, kişi onaylayınca girer. */
export default function Invite() {
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const [owner, setOwner] = useState<CodeOwner | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; retry: boolean } | null>(null);

  const load = useCallback(() => backend.codeOwner(code).then(setOwner, (e) => {
    const { code: why, message } = toAppError(e);
    setError({ text: message, retry: why === 'offline' });
  }), [code]);
  useEffect(() => { void load(); }, [load]);

  if (!owner) {
    return (
      <Page>
        {error ? (
          <>
            <Notice tone="error" text={error.text} action={error.retry ? 'Tekrar dene' : undefined}
              onAction={() => { setError(null); void load(); }} />
            <Button kind="plain" label="Geri dön" onPress={() => router.back()} />
          </>
        ) : <Loading text="Kod kontrol ediliyor" />}
      </Page>
    );
  }

  const enter = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!owner.email) await backend.enter(code);
      else if (password.length < 8) throw new AppError('password_weak');
      else await backend.join(owner.email, code, password);
    } catch (e) {
      setError({ text: toAppError(e).message, retry: false });
      setBusy(false);
    }
  };
  const detail = owner.email ? 'Atölyenin sahibi olarak başlıyorsun'
    : owner.login ? 'Kayıtların yerinde duruyor'
    : owner.role === 'manager' ? 'Sorumlu olarak katılıyorsun' : 'Kullanıcı olarak katılıyorsun';
  return (
    <Page footer={
      <>
        {error && <Notice tone="error" text={error.text} />}
        <Button icon="check" busy={busy} disabled={!!owner.email && !password} onPress={enter}
          label={owner.email ? 'Atölyeyi aç' : owner.login ? 'Bu telefonda giriş yap' : 'Atölyeye katıl'} />
        <Button kind="plain" label="Bu ben değilim" disabled={busy} onPress={() => router.back()} />
      </>
    }>
      <View>
        <T v="title">{`Merhaba ${owner.name}`}</T>
        {owner.by && <T tint={color.quiet}>{`${owner.by} seni ekibe ekledi.`}</T>}
      </View>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <Icon name="warehouse" size={32} tint={color.green} />
        <View style={{ flex: 1 }}>
          <T v="strong">{owner.workshop}</T>
          <T v="small" tint={color.quiet}>{detail}</T>
        </View>
      </Card>
      {owner.email && (
        <>
          <T tint={color.quiet}>{`Sonraki girişlerde ${owner.email} adresini ve aşağıda belirlediğin şifreyi kullanırsın.`}</T>
          <Field label="Şifre belirle" value={password} onChangeText={setPassword} secureTextEntry
            autoCapitalize="none" autoComplete="new-password" hint="En az 8 karakter" />
        </>
      )}
      {owner.login && <T tint={color.quiet}>Giriş yapınca eski telefonundaki oturum kapanır.</T>}
      {!owner.email && !owner.login && (
        <>
          <T v="heading" style={{ marginTop: space.s }}>İki iş yapacaksın</T>
          <TwoShots />
          <T v="small" tint={color.quiet}>Telefonun değişirse atölye sahibinden yeni giriş kodu istersin.</T>
        </>
      )}
    </Page>
  );
}
