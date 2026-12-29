import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { DeleteAccount } from '@/components/delete-account';
import { TakeOver } from '@/components/take-over';
import { Button, Card, Field, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { dayName } from '@/lib/dates';
import { AppError, toAppError } from '@/lib/errors';
import { roleLabel } from '@/lib/roles';
import { loaned } from '@/lib/tools';
import type { Ownership } from '@/lib/types';
import { appVersion } from '@/lib/version';
import { useMe, useSession } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

export default function Account() {
  const me = useMe();
  const { signOut, refresh } = useSession();
  const { units } = useTools();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<{ tone: 'done' | 'error'; text: string } | null>(null);
  const [ownership, setOwnership] = useState<Ownership | null>(null);
  const [tookOver, setTookOver] = useState(false);

  // Okunamazsa öneri görünmez; ekranın geri kalanı yine çalışır.
  const load = useCallback(() => { backend.ownership().then(setOwnership, () => undefined); }, []);
  useFocusEffect(load);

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
  if (deleting) {
    return (
      <Page>
        <DeleteAccount owner={me.isAdmin} onCancel={() => setDeleting(false)}
          tools={loaned(units).filter((u) => u.holderId === me.id).length} />
      </Page>
    );
  }
  return (
    <Page>
      {tookOver && <Notice tone="done" text="Atölyenin sahibi artık sensin. Bundan sonra e-posta ve şifrenle gir." />}
      {ownership?.offer?.userId === me.id && (
        <TakeOver owner={ownership.owner.name} onDone={(accepted) => {
          setTookOver(accepted);
          setOwnership(null);
          if (accepted) refresh();
        }} />
      )}
      {ownership?.deleteAt && (
        <Notice text={`Bu atölye ${dayName(ownership.deleteAt)} silinecek. Hesabın da silinir.`} />
      )}
      <Card>
        <T v="heading">{me.fullName}</T>
        <T tint={color.quiet}>{roleLabel(me)}</T>
        <T tint={color.quiet}>{me.workshop}</T>
      </Card>
      {!me.codeOnly && (
        <Card style={{ gap: space.m }}>
          <Field label="Yeni şifre" value={password} onChangeText={setPassword} secureTextEntry
            autoCapitalize="none" autoComplete="new-password" hint="En az 8 karakter" />
          {message && <Notice {...message} />}
          <Button kind="plain" label="Şifreyi değiştir" busy={busy} disabled={!password} onPress={change} />
        </Card>
      )}
      {leaving ? (
        <Card style={{ gap: space.m }}>
          <T>Yeniden girmek için atölye sahibinden giriş kodu istemen gerekir.</T>
          <Button kind="danger" icon="logout" label="Evet, çıkış yap" onPress={signOut} />
          <Button kind="plain" label="Vazgeç" onPress={() => setLeaving(false)} />
        </Card>
      ) : (
        <Button kind="danger" icon="logout" label={backend.demo ? 'Örnek atölyeden çık' : 'Çıkış yap'}
          onPress={me.codeOnly && !backend.demo ? () => setLeaving(true) : signOut} />
      )}
      <Button kind="danger" icon="account-remove-outline" label="Hesabımı sil" onPress={() => setDeleting(true)} />
      <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>{`Sürüm ${appVersion}`}</T>
    </Page>
  );
}
