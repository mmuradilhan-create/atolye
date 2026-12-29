import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Choice, Field, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { INVITE_DAYS, LOGIN_CODE_DAYS } from '@/lib/invite';
import { roleLabel } from '@/lib/roles';
import type { Invite, Profile, Role } from '@/lib/types';
import { useMe } from '@/state/session';
import { color, space } from '@/theme';

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

const showCode = (code: string, name: string, until: Date, login = false) => router.navigate({
  pathname: '/manage/code',
  params: { code, name, until: until.toISOString(), ...(login && { login: '1' }) },
});

/** Yanlışlıkla basınca geri dönüşü zor olan iş, ikinci dokunuşla olur. */
type Question = { id: string; text: string; yes: string; danger?: boolean; work: () => Promise<unknown> };

export default function People() {
  const me = useMe();
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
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
      setQuestion(null);
      await load();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const asking = (id: string) => question?.id === id && (
    <>
      <T>{question.text}</T>
      <Button kind={question.danger ? 'danger' : 'primary'} label={question.yes} busy={busy}
        onPress={() => act(question.work)} />
      <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setQuestion(null)} />
    </>
  );

  return (
    <Page>
      {error && <Notice tone="error" text={error} />}
      {adding
        ? <InviteForm onDone={() => { setAdding(false); void load(); }} />
        : <Button label="Kişi ekle" icon="account-plus-outline" onPress={() => setAdding(true)} />}

      {invites.length > 0 && <T v="heading" style={{ marginTop: space.s }}>Bekleyen davetler</T>}
      {invites.map((i) => (
        <Card key={i.key} style={{ gap: space.s }}>
          <View>
            <T v="strong">{i.fullName}</T>
            <T v="small" tint={i.expired ? color.amber : color.quiet}>
              {i.expired ? 'Kodun süresi doldu'
                : `${roleLabel({ role: i.role, isAdmin: false })}, kod ${when(i.until)} zamanına kadar geçerli`}
            </T>
          </View>
          {asking(i.key) || (
            <View style={{ flexDirection: 'row', gap: space.s }}>
              {i.expired ? (
                <Button kind="plain" icon="refresh" label="Yenile" style={{ flex: 1 }} disabled={busy}
                  onPress={() => act(async () => showCode(
                    await backend.invite(i.fullName, i.role, i.key), i.fullName, inDays(INVITE_DAYS)))} />
              ) : (
                <Button kind="plain" icon="qrcode" label="Kodu göster" style={{ flex: 1 }}
                  onPress={() => showCode(i.code, i.fullName, i.until)} />
              )}
              <Button kind="danger" label={i.expired ? 'Sil' : 'İptal et'} style={{ flex: 1 }} disabled={busy}
                onPress={() => setQuestion({
                  id: i.key, danger: true, yes: i.expired ? 'Evet, sil' : 'Evet, iptal et',
                  text: i.expired ? 'Davet listeden kalkar.' : 'Gönderdiğin kod artık çalışmaz.',
                  work: () => backend.cancelInvite(i.key),
                })} />
            </View>
          )}
        </Card>
      ))}

      <T v="heading" style={{ marginTop: space.s }}>Ekip</T>
      {!people && !error && <Loading />}
      {people?.map((p) => {
        const self = p.id === me.id;
        const status = !p.active ? 'Hesabı kapalı' : roleLabel(p);
        const editable = me.isAdmin && !self;
        return (
          <Card key={p.id} style={{ gap: space.s }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
              <View style={{ flex: 1 }}>
                <T v="strong">{self ? `${p.fullName} (sen)` : p.fullName}</T>
                <T v="small" tint={p.active ? color.quiet : color.red}>{status}</T>
              </View>
              {editable && (
                <Button kind="plain" label={open === p.id ? 'Kapat' : 'Düzenle'}
                  onPress={() => {
                    setOpen(open === p.id ? null : p.id);
                    setQuestion(null);
                  }} />
              )}
            </View>
            {editable && open === p.id && (asking(p.id) || (
              <>
                {p.active && (
                  <Button kind="plain" disabled={busy}
                    label={p.role === 'manager' ? 'Sorumluluğu kaldır' : 'Sorumlu yap'}
                    onPress={() => act(() => backend.setMember(
                      p.id, p.role === 'manager' ? 'member' : 'manager', true))} />
                )}
                {p.active && (
                  <Button kind="plain" icon="qrcode" label="Giriş kodu ver" disabled={busy}
                    onPress={() => act(async () => showCode(
                      await backend.loginCode(p.id), p.fullName, inDays(LOGIN_CODE_DAYS), true))} />
                )}
                <Button kind={p.active ? 'danger' : 'plain'} disabled={busy}
                  label={p.active ? 'Hesabı kapat' : 'Hesabı yeniden aç'}
                  onPress={() => (p.active ? setQuestion({
                    id: p.id, danger: true, yes: 'Evet, hesabı kapat',
                    text: `${p.fullName} artık uygulamaya giremez. Geçmişi durur, istersen yeniden açarsın.`,
                    work: () => backend.setMember(p.id, p.role, false),
                  }) : act(() => backend.setMember(p.id, p.role, true)))} />
              </>
            ))}
          </Card>
        );
      })}
    </Page>
  );
}

/** Kod ekranından dönünce açık kalır, sıradaki kişinin adı hemen yazılır. */
function InviteForm({ onDone }: { onDone: () => void }) {
  const me = useMe();
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = name.trim().length >= 2;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      showCode(await backend.invite(name, role), name.trim(), inDays(INVITE_DAYS));
      setName('');
      setRole('member');
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.m }}>
      <Field label="Ad soyad" value={name} onChangeText={setName} autoFocus maxLength={80}
        hint="E-posta gerekmez, kişi kodla girer" onSubmitEditing={() => ready && submit()} />
      {me.isAdmin && (
        <View style={{ gap: space.s }} accessibilityRole="radiogroup">
          <Choice label="Kullanıcı" detail="Alır, bırakır, listeyi görür"
            selected={role === 'member'} onPress={() => setRole('member')} />
          <Choice label="Sorumlu" detail="Ayrıca kişi ekler ve listeyi yönetir"
            selected={role === 'manager'} onPress={() => setRole('manager')} />
        </View>
      )}
      {error && <Notice tone="error" text={error} />}
      <Button icon="qrcode" label="Karekod oluştur" busy={busy} disabled={!ready} onPress={submit} />
      <Button kind="plain" label="Kapat" onPress={onDone} />
    </Card>
  );
}
