import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Field, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import { readInvite } from '@/lib/invite';
import { color, radius, space } from '@/theme';

type Mode = 'login' | 'join' | 'open';

const TEXT: Record<Mode, { title: string; detail: string; submit: string; link: string }> = {
  login: {
    title: 'Atölyeye giriş', detail: 'Hangi alet kimde, ne zaman geri gelecek: hepsi burada.',
    submit: 'Giriş yap', link: 'Hesabım var, giriş yap',
  },
  join: {
    title: 'Davet koduyla katıl',
    detail: 'Sorumlunun verdiği kodu ve kendi belirleyeceğin şifreyi yaz.',
    submit: 'Hesap aç', link: 'Davet kodum var',
  },
  open: {
    title: 'Yeni atölye aç',
    detail: 'Atölyenin sahibi sen olursun. Ekibini sonra uygulamadan davet edersin.',
    submit: 'Atölyeyi aç', link: 'Yeni atölye aç',
  },
};

export default function Login() {
  const [mode, setMode] = useState<Mode>('login');
  const [canOpen, setCanOpen] = useState(false);
  const [workshop, setWorkshop] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Ulaşılamazsa seçenek görünmez; giriş ve davet yine çalışır.
    backend.signupOpen().then(setCanOpen, () => undefined);
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') {
        await backend.signIn(email, password);
        return;
      }
      if (password.length < 8) throw new AppError('password_weak');
      if (mode === 'join') await backend.join(email, code, password);
      else await backend.openWorkshop({ workshop, fullName, email, password });
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const complete = !!email.trim() && !!password
    && (mode !== 'join' || !!code.trim())
    && (mode !== 'open' || (workshop.trim().length >= 2 && fullName.trim().length >= 2));
  const others = (['login', 'join', 'open'] as const)
    .filter((m) => m !== mode && (m !== 'open' || canOpen));
  return (
    <Page noHeader>
      <View style={{ paddingTop: space.xl, gap: space.l }}>
        <View style={{ gap: space.m }}>
          <View style={{
            width: 64, height: 64, borderRadius: radius.l, backgroundColor: color.yellow,
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Image source={require('../../assets/images/splash-icon.png')} style={{ width: 52, height: 52 }} />
          </View>
          <T v="title">{TEXT[mode].title}</T>
          <T tint={color.quiet}>{TEXT[mode].detail}</T>
        </View>
        {mode === 'open' && (
          <>
            <Field label="Atölyenin adı" value={workshop} onChangeText={setWorkshop} maxLength={80} />
            <Field label="Adın soyadın" value={fullName} onChangeText={setFullName} maxLength={80}
              autoComplete="name" />
          </>
        )}
        <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address"
          autoCapitalize="none" autoCorrect={false} autoComplete="email" />
        {mode === 'join' && (
          <Field label="Davet kodu" value={code} autoCapitalize="characters" autoCorrect={false}
            hint="Gelen mesajın tamamını da yapıştırabilirsin."
            onChangeText={(text) => {
              const invite = readInvite(text);
              setCode(invite.code || text);
              if (invite.email) setEmail(invite.email);
            }} />
        )}
        <Field label="Şifre" value={password} onChangeText={setPassword} secureTextEntry
          autoCapitalize="none" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          hint={mode === 'login' ? undefined : 'En az 8 karakter'}
          onSubmitEditing={() => complete && submit()} />
        {error && <Notice tone="error" text={error} />}
        <Button label={TEXT[mode].submit} busy={busy} disabled={!complete} onPress={submit} />
        {others.map((m) => (
          <Pressable key={m} accessibilityRole="button" onPress={() => { setMode(m); setError(null); }}
            style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.m }}>
            <T v="strong" tint={color.green}>{TEXT[m].link}</T>
          </Pressable>
        ))}
        {mode === 'login' && (
          <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
            Şifreni unuttuysan atölye sahibinden geçici şifre iste.
          </T>
        )}
      </View>
    </Page>
  );
}
