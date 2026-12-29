import { getStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Notice, Page, T } from '@/components/ui';
import { AppError } from '@/lib/errors';
import { readCode } from '@/lib/invite';
import { color } from '@/theme';

/** Davetli ve telefonu değişen kişi buradan girer. E-posta ve şifre istenmez. */
export default function Join() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const go = (from: string, problem: string) => {
    const code = readCode(from);
    setError(code ? null : problem);
    if (code) router.navigate({ pathname: '/invite', params: { code } });
  };
  const paste = async () => {
    const copied = await getStringAsync().catch(() => '');
    go(copied, 'Kopyaladığın yazıda kod bulunamadı. Gelen mesajı kopyala, telefon yapıştırmayı sorarsa izin ver.');
  };
  const submit = () => go(text, new AppError('code_invalid').message);
  return (
    <Page>
      <T tint={color.quiet}>Sorumludan aldığın kodu kullan. E-posta ve şifre gerekmez.</T>
      <Button icon="qrcode-scan" label="Karekodu okut" onPress={() => router.navigate('/scan')} />
      <Button kind="plain" icon="content-paste" label="Gelen mesajı yapıştır" onPress={paste} />
      <Field label="Ya da kodu yaz" value={text} onChangeText={setText} placeholder="8 harf veya rakam"
        autoCapitalize="characters" autoCorrect={false} onSubmitEditing={submit} />
      {error && <Notice tone="error" text={error} />}
      {!!text.trim() && <Button label="Devam" onPress={submit} />}
    </Page>
  );
}
