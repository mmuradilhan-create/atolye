import { useState } from 'react';

import { Button, Card, Field, Notice, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import { space } from '@/theme';

/** Atölye kendisine önerilen kişinin cevabı. Sahip e-posta ve şifreyle girer, ona kod verecek kimse yoktur. */
export function TakeOver({ owner, onDone }: { owner: string; onDone: (accepted: boolean) => void }) {
  const [accepting, setAccepting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answer = async (accepted: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (accepted && password.length < 8) throw new AppError('password_weak');
      await (accepted ? backend.takeOver(email, password) : backend.offerWorkshop(null));
      onDone(accepted);
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  const complete = !!email.trim() && !!password;
  return (
    <Card style={{ gap: space.m }}>
      <T v="heading">{`${owner} atölyeyi sana devretmek istiyor`}</T>
      <T>Kabul edersen atölyenin sahibi sen olursun. Kişileri ve atölye ayarlarını sen yönetirsin.</T>
      {accepting && (
        <>
          <T>Atölye sahibi e-posta ve şifreyle girer. Kendi bilgilerini yaz:</T>
          <Field label="E-posta" value={email} onChangeText={setEmail} keyboardType="email-address"
            autoCapitalize="none" autoCorrect={false} autoComplete="email" />
          <Field label="Şifre" value={password} onChangeText={setPassword} secureTextEntry
            autoCapitalize="none" autoComplete="new-password" hint="En az 8 karakter"
            onSubmitEditing={() => complete && answer(true)} />
        </>
      )}
      {error && <Notice tone="error" text={error} />}
      {accepting ? (
        <>
          <Button label="Atölyeyi devral" busy={busy} disabled={!complete} onPress={() => answer(true)} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setAccepting(false)} />
        </>
      ) : (
        <>
          <Button label="Kabul et" disabled={busy} onPress={() => setAccepting(true)} />
          <Button kind="plain" label="İstemiyorum" busy={busy} onPress={() => answer(false)} />
        </>
      )}
    </Card>
  );
}
