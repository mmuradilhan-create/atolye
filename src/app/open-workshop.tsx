import { useState } from 'react';

import { Button, Field, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import { color } from '@/theme';

export default function OpenWorkshop() {
  const [workshop, setWorkshop] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (password.length < 8) throw new AppError('password_weak');
      await backend.openWorkshop({ workshop, fullName, email, password });
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  const complete = workshop.trim().length >= 2 && fullName.trim().length >= 2 && !!email.trim() && !!password;
  return (
    <Page>
      <T tint={color.quiet}>Atölyenin sahibi sen olursun. Ekibini sonra uygulamadan davet edersin.</T>
      <Field label="Atölyenin adı" value={workshop} onChangeText={setWorkshop} maxLength={80} />
      <Field label="Adın soyadın" value={fullName} onChangeText={setFullName} maxLength={80}
        autoComplete="name" />
      <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address"
        autoCapitalize="none" autoCorrect={false} autoComplete="email" />
      <Field label="Şifre" value={password} onChangeText={setPassword} secureTextEntry
        autoCapitalize="none" autoComplete="new-password" hint="En az 8 karakter"
        onSubmitEditing={() => complete && submit()} />
      {error && <Notice tone="error" text={error} />}
      <Button label="Atölyeyi aç" busy={busy} disabled={!complete} onPress={submit} />
    </Page>
  );
}
