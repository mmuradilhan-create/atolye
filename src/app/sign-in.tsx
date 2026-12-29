import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Field, LinkButton, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { color } from '@/theme';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.signIn(email, password);
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  const complete = !!email.trim() && !!password;
  return (
    <Page>
      <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoCorrect={false} autoComplete="email" />
      <Field label="Şifre" value={password} onChangeText={setPassword} secureTextEntry
        autoCapitalize="none" autoComplete="current-password"
        onSubmitEditing={() => complete && submit()} />
      {error && <Notice tone="error" text={error} />}
      <Button label="Giriş yap" busy={busy} disabled={!complete} onPress={submit} />
      <View>
        <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
          Şifreni unuttuysan atölye sahibinden giriş kodu iste.
        </T>
        <LinkButton label="Kodla giriş yap" onPress={() => router.navigate('/join')} />
      </View>
    </Page>
  );
}
