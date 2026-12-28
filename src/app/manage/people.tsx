import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';

import { Button, Card, Choice, Field, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { roleLabel } from '@/lib/roles';
import type { Invite, Profile, Role } from '@/lib/types';
import { useMe } from '@/state/session';
import { color, space } from '@/theme';

const share = (i: Pick<Invite, 'email' | 'code'>) =>
  Share.share({
    message: [
      'Atölye uygulamasına davetlisin.',
      backend.installUrl && `Android için indir: ${backend.installUrl}`,
      `E-posta: ${i.email}`,
      `Davet kodu: ${i.code}`,
      'Uygulamayı açınca "Davet kodum var" seçeneğine bas.',
    ].filter(Boolean).join('\n'),
  }).catch(() => undefined);

export default function People() {
  const me = useMe();
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [password, setPassword] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [p, i] = await Promise.all([backend.people(), backend.invites()]);
      setPeople(p);
      setInvites(i);
    } catch (e) {
      setError(toAppError(e).message);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      {error && <Notice tone="error" text={error} />}
      {adding
        ? <InviteForm onDone={() => { setAdding(false); void load(); }} />
        : <Button label="Kişi davet et" icon="account-plus-outline" onPress={() => setAdding(true)} />}

      {invites.length > 0 && <T v="heading">Bekleyen davetler</T>}
      {invites.map((i) => (
        <Card key={i.email} style={{ gap: space.s }}>
          <View>
            <T v="strong">{i.fullName}</T>
            <T v="small" tint={color.quiet}>{i.email}</T>
          </View>
          <T v="title" selectable style={{ letterSpacing: 3 }}>{i.code}</T>
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <Button kind="plain" icon="share-variant" label="Paylaş" style={{ flex: 1 }}
              onPress={() => share(i)} />
            <Button kind="danger" label="İptal et" style={{ flex: 1 }} disabled={busy}
              onPress={() => act(() => backend.cancelInvite(i.email))} />
          </View>
        </Card>
      ))}

      <T v="heading">Ekip</T>
      {!people && !error && <Loading />}
      {people?.map((p) => {
        const self = p.id === me.id;
        const status = !p.active ? 'Hesabı kapalı' : roleLabel(p);
        // Diğer sorumlular yalnızca rol değiştirir; kapalı hesaba ve admine dokunamaz.
        const editable = !self && (me.isAdmin || (p.active && !p.isAdmin));
        return (
          <Card key={p.id} style={{ gap: space.s }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              <View style={{ flex: 1 }}>
                <T v="strong">{self ? `${p.fullName} (sen)` : p.fullName}</T>
                <T v="small" tint={p.active ? color.quiet : color.red}>{status}</T>
              </View>
              {editable && (
                <Button kind="plain" label={open === p.id ? 'Kapat' : 'Düzenle'}
                  onPress={() => { setOpen(open === p.id ? null : p.id); setPassword(null); }} />
              )}
            </View>
            {editable && open === p.id && (
              <>
                {p.active && (
                  <Button kind="plain" disabled={busy}
                    label={p.role === 'manager' ? 'Sorumluluğu kaldır' : 'Sorumlu yap'}
                    onPress={() => act(() => backend.setMember(
                      p.id, p.role === 'manager' ? 'member' : 'manager', true))} />
                )}
                {me.isAdmin && p.active && (
                  <Button kind="plain" label="Geçici şifre ver" disabled={busy}
                    onPress={() => act(async () =>
                      setPassword({ id: p.id, text: await backend.resetPassword(p.id) }))} />
                )}
                {password?.id === p.id && (
                  <Notice text={`Geçici şifre: ${password.text}. Kişiye ilet; bir daha gösterilmez.`} />
                )}
                {me.isAdmin && (
                  <Button kind={p.active ? 'danger' : 'plain'} disabled={busy}
                    label={p.active ? 'Hesabı kapat' : 'Hesabı yeniden aç'}
                    onPress={() => act(() => backend.setMember(p.id, p.role, !p.active))} />
                )}
              </>
            )}
          </Card>
        );
      })}
    </Page>
  );
}

function InviteForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.invite(email, name, role);
      onDone();
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.m }}>
      <Field label="Ad soyad" value={name} onChangeText={setName} autoFocus maxLength={80} />
      <Field label="E-posta" value={email} onChangeText={setEmail} autoCapitalize="none"
        autoCorrect={false} keyboardType="email-address" />
      <View style={{ gap: space.s }} accessibilityRole="radiogroup">
        <Choice label="Kullanıcı" detail="Alır, bırakır, listeyi görür" selected={role === 'member'}
          onPress={() => setRole('member')} />
        <Choice label="Sorumlu" detail="Ayrıca kişileri ve listeyi yönetir" selected={role === 'manager'}
          onPress={() => setRole('manager')} />
      </View>
      {error && <Notice tone="error" text={error} />}
      <Button label="Davet kodu oluştur" busy={busy} disabled={name.trim().length < 2 || !email.trim()}
        onPress={submit} />
      <Button kind="plain" label="Vazgeç" onPress={onDone} />
    </Card>
  );
}
