import { useState } from 'react';

import { Button, Card, Field, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import { roleLabel } from '@/lib/roles';
import { useMe, useSession } from '@/state/session';
import { color, space } from '@/theme';

export default function Account() {
  const me = useMe();
  const { signOut } = useSession();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'done' | 'error'; text: string } | null>(null);

  const change = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (password.length < 8) throw new AppError('password_weak');
      await backend.changePassword(password);
      setPassword('');
      setMessage({ tone: 'done', text: 'Şifren değişti.' });
    } catch (e) {
      setMessage({ tone: 'error', text: toAppError(e).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page>
      <Card>
        <T v="heading">{me.fullName}</T>
        <T tint={color.quiet}>{roleLabel(me)}</T>
        <T tint={color.quiet}>{me.workshop}</T>
      </Card>
      <Card style={{ gap: space.m }}>
        <Field label="Yeni şifre" value={password} onChangeText={setPassword} secureTextEntry
          autoCapitalize="none" autoComplete="new-password" hint="En az 8 karakter" />
        {message && <Notice {...message} />}
        <Button kind="plain" label="Şifreyi değiştir" busy={busy} disabled={!password} onPress={change} />
      </Card>
      <Button kind="danger" icon="logout" label="Çıkış yap" onPress={signOut} />
    </Page>
  );
}
