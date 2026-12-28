import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, Icon, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import { color, radius, space } from '@/theme';

export default function Login() {
  const insets = useSafeAreaInsets();
  const [joining, setJoining] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (joining) {
        if (password.length < 8) throw new AppError('password_weak');
        await backend.join(email, code, password);
      } else {
        await backend.signIn(email, password);
      }
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const complete = email.trim() && password && (!joining || code.trim());
  return (
    <Page>
      <View style={{ paddingTop: insets.top + space.xl, gap: space.l }}>
        <View style={{ gap: space.m }}>
          <View style={{
            width: 64, height: 64, borderRadius: radius.l, backgroundColor: color.yellow,
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon name="toolbox" size={36} tint={color.onYellow} />
          </View>
          <T v="title">{joining ? 'Davet koduyla katıl' : 'Atölyeye giriş'}</T>
          <T tint={color.quiet}>
            {joining
              ? 'Sorumlunun verdiği kodu ve kendi belirleyeceğin şifreyi yaz.'
              : 'Hangi alet kimde, ne zaman geri gelecek: hepsi burada.'}
          </T>
        </View>
        <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address"
          autoCapitalize="none" autoCorrect={false} autoComplete="email" />
        {joining && (
          <Field label="Davet kodu" value={code} onChangeText={setCode} autoCapitalize="characters"
            autoCorrect={false} maxLength={12} />
        )}
        <Field label="Şifre" value={password} onChangeText={setPassword} secureTextEntry
          autoCapitalize="none" autoComplete={joining ? 'new-password' : 'current-password'}
          hint={joining ? 'En az 8 karakter' : undefined} onSubmitEditing={() => complete && submit()} />
        {error && <Notice tone="error" text={error} />}
        <Button label={joining ? 'Hesap aç' : 'Giriş yap'} busy={busy} disabled={!complete}
          onPress={submit} />
        <Pressable accessibilityRole="button" hitSlop={12} style={{ alignSelf: 'center', padding: space.s }}
          onPress={() => { setJoining((j) => !j); setError(null); }}>
          <T v="strong" tint={color.green}>
            {joining ? 'Hesabım var, giriş yap' : 'Davet kodum var'}
          </T>
        </Pressable>
        {!joining && (
          <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
            Şifreni unuttuysan sorumludan geçici şifre iste.
          </T>
        )}
      </View>
    </Page>
  );
}
