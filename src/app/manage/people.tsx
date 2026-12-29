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

const share = (workshop: string, i: Pick<Invite, 'email' | 'code'>) =>
  Share.share({
    message: [
      `${workshop} seni Atölye uygulamasına davet ediyor.`,
      backend.installUrl && `Android için indir: ${backend.installUrl}`,
      `E-posta: ${i.email}`,
      `Davet kodu: ${i.code}`,
      'Uygulamayı açınca "Davet kodum var" seçeneğine bas.',
    ].filter(Boolean).join('\n'),
  }).catch(() => undefined);

const sendPassword = (workshop: string, password: string) =>
  Share.share({
    message: [
      `${workshop} için geçici şifren: ${password}`,
      'Uygulamaya e-postan ve bu şifreyle gir, sonra kişi simgesine basıp şifreni değiştir.',
    ].join('\n'),
  }).catch(() => undefined);

/** Yanlışlıkla basınca geri dönüşü zor olan iş, ikinci dokunuşla olur. */
type Question = { id: string; text: string; yes: string; danger?: boolean; work: () => Promise<unknown> };

export default function People() {
  const me = useMe();
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [password, setPassword] = useState<{ id: string; text: string } | null>(null);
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
        : <Button label="Kişi davet et" icon="account-plus-outline" onPress={() => setAdding(true)} />}

      {invites.length > 0 && <T v="heading" style={{ marginTop: space.s }}>Bekleyen davetler</T>}
      {invites.map((i) => (
        <Card key={i.email} style={{ gap: space.s }}>
          <View>
            <T v="strong">{i.fullName}</T>
            <T v="small" tint={color.quiet}>{i.email}</T>
          </View>
          {i.expired
            ? <T tint={color.amber}>Davetin süresi doldu. Yenilersen yeni bir kod çıkar.</T>
            : <T v="title" selectable style={{ letterSpacing: 3 }}>{i.code}</T>}
          {asking(i.email) || (
            <View style={{ flexDirection: 'row', gap: space.s }}>
              {i.expired ? (
                <Button kind="plain" icon="refresh" label="Yenile" style={{ flex: 1 }} disabled={busy}
                  onPress={() => act(() => backend.invite(i.email, i.fullName, i.role))} />
              ) : (
                <Button kind="plain" icon="share-variant" label="Paylaş" style={{ flex: 1 }}
                  onPress={() => share(me.workshop, i)} />
              )}
              <Button kind="danger" label={i.expired ? 'Sil' : 'İptal et'} style={{ flex: 1 }} disabled={busy}
                onPress={() => setQuestion({
                  id: i.email, danger: true, yes: i.expired ? 'Evet, sil' : 'Evet, iptal et',
                  text: i.expired ? 'Davet listeden kalkar.' : 'Gönderdiğin kod artık çalışmaz.',
                  work: () => backend.cancelInvite(i.email),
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
                    setPassword(null);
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
                  <Button kind="plain" label="Geçici şifre ver" disabled={busy}
                    onPress={() => setQuestion({
                      id: p.id, yes: 'Evet, geçici şifre ver',
                      text: `${p.fullName} artık eski şifresiyle giremez. Yeni şifreyi sen iletirsin.`,
                      work: async () =>
                        setPassword({ id: p.id, text: await backend.resetPassword(p.id) }),
                    })} />
                )}
                {password?.id === p.id && (
                  <>
                    <Notice text="Geçici şifre aşağıda. Kişiye ilet, bir daha gösterilmez." />
                    <T v="title" selectable>{password.text}</T>
                    <Button icon="share-variant" label="Şifreyi paylaş"
                      onPress={() => sendPassword(me.workshop, password.text)} />
                  </>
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

function InviteForm({ onDone }: { onDone: () => void }) {
  const me = useMe();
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
      {me.isAdmin && (
        <View style={{ gap: space.s }} accessibilityRole="radiogroup">
          <Choice label="Kullanıcı" detail="Alır, bırakır, listeyi görür"
            selected={role === 'member'} onPress={() => setRole('member')} />
          <Choice label="Sorumlu" detail="Ayrıca kişi davet eder ve listeyi yönetir"
            selected={role === 'manager'} onPress={() => setRole('manager')} />
        </View>
      )}
      {error && <Notice tone="error" text={error} />}
      <Button label="Davet kodu oluştur" busy={busy} disabled={name.trim().length < 2 || !email.trim()}
        onPress={submit} />
      <Button kind="plain" label="Vazgeç" onPress={onDone} />
    </Card>
  );
}
