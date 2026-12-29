import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Initial } from '@/components/initial';
import { Button, Card, Choice, Field, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { dayName } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { INVITE_DAYS, LOGIN_CODE_DAYS } from '@/lib/invite';
import { roleLabel } from '@/lib/roles';
import type { Invite, Profile, Role } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

const showCode = (code: string, name: string, until: Date, login = false) => router.navigate({
  pathname: '/manage/code',
  params: { code, name, until: until.toISOString(), ...(login && { login: '1' }) },
});

/** Atölye sahibi, sorumlular, kullanıcılar; hesabı kapalı olanlar en altta. */
const rank = (p: Profile) => (!p.active ? 3 : p.isAdmin ? 0 : p.role === 'manager' ? 1 : 2);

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
  /** at: hatanın yazacağı kişi veya davet; yoksa sayfanın başında yazar. */
  const [error, setError] = useState<{ text: string; at?: string } | null>(null);
  const { out } = useTools();

  const load = useCallback(async () => {
    try {
      const [p, i] = await Promise.all([backend.people(), backend.invites()]);
      setPeople(p);
      setInvites(i);
    } catch (e) {
      setError({ text: toAppError(e).message });
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const act = async (at: string, work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setQuestion(null);
      await load();
    } catch (e) {
      setError({ text: toAppError(e).message, at });
    } finally {
      setBusy(false);
    }
  };

  const problem = (at?: string) => error?.at === at && error && <Notice tone="error" text={error.text} />;
  const asking = (id: string) => question?.id === id && (
    <>
      <T>{question.text}</T>
      <Button kind={question.danger ? 'danger' : 'primary'} label={question.yes} busy={busy}
        onPress={() => act(id, question.work)} />
      <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setQuestion(null)} />
    </>
  );

  return (
    <Page>
      {problem()}
      {adding
        ? <InviteForm onDone={() => { setAdding(false); void load(); }} />
        : <Button label="Kişi ekle" icon="account-plus-outline" onPress={() => setAdding(true)} />}
      {!adding && people?.length === 1 && invites.length === 0 && (
        <T tint={color.quiet}>Adını yaz, çıkan karekodu kişi kendi telefonuyla okutsun. E-posta ve şifre gerekmez.</T>
      )}

      {invites.length > 0 && <T v="heading" style={{ marginTop: space.s }}>Bekleyen davetler</T>}
      {invites.map((i) => (
        <Card key={i.key} style={{ gap: space.s }}>
          <View>
            <T v="strong">{i.fullName}</T>
            <T v="small" tint={i.expired ? color.amber : color.quiet}>
              {i.expired ? 'Kodun süresi doldu'
                : `${roleLabel({ role: i.role, isAdmin: false })}, kodun son günü ${dayName(i.until)}`}
            </T>
          </View>
          {problem(i.key)}
          {asking(i.key) || (
            <View style={{ flexDirection: 'row', gap: space.s }}>
              {i.expired ? (
                <Button kind="plain" icon="refresh" label="Yenile" style={{ flex: 1 }} disabled={busy}
                  onPress={() => act(i.key, async () => showCode(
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

      <T v="heading" style={{ marginTop: space.s }}>
        {people && people.length > 1 ? `Ekip (${people.length})` : 'Ekip'}
      </T>
      {!people && !error && <Loading />}
      {people && (
        <Card style={{ paddingVertical: space.xs }}>
          {[...people].sort((a, b) => rank(a) - rank(b)).map((p, i) => {
            const self = p.id === me.id;
            const name = self ? `${p.fullName} (sen)` : p.fullName;
            const holds = out.filter((u) => u.holderId === p.id).length;
            const status = !p.active ? 'Hesabı kapalı'
              : roleLabel(p) + (holds ? `, üstünde ${holds} alet` : '');
            const editable = me.isAdmin && !self;
            const expanded = editable && open === p.id;
            return (
              <View key={p.id} style={i > 0 && styles.line}>
                <Pressable disabled={!editable} accessibilityRole={editable ? 'button' : 'text'}
                  accessibilityLabel={`${name}, ${status}`} accessibilityState={editable ? { expanded } : undefined}
                  onPress={() => {
                    setOpen(expanded ? null : p.id);
                    setQuestion(null);
                    setError(null);
                  }}
                  style={({ pressed }) => [styles.person, pressed && { opacity: 0.7 }]}>
                  <Initial name={p.fullName} off={!p.active} />
                  <View style={{ flex: 1 }}>
                    <T v="strong">{name}</T>
                    <T v="small" tint={p.active ? color.quiet : color.red}>{status}</T>
                  </View>
                  {editable && <Icon name={expanded ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />}
                </Pressable>
                {expanded && (
                  <View style={styles.actions}>
                    {problem(p.id)}
                    {asking(p.id) || (
                      <>
                        {p.active && (
                          <Button kind="plain" icon="qrcode" label="Giriş kodu ver" disabled={busy}
                            onPress={() => act(p.id, async () => showCode(
                              await backend.loginCode(p.id), p.fullName, inDays(LOGIN_CODE_DAYS), true))} />
                        )}
                        {p.active && (
                          <Button kind="plain" icon="account-key-outline" disabled={busy}
                            label={p.role === 'manager' ? 'Sorumluluğu kaldır' : 'Sorumlu yap'}
                            onPress={() => act(p.id, () => backend.setMember(
                              p.id, p.role === 'manager' ? 'member' : 'manager', true))} />
                        )}
                        <Button kind={p.active ? 'danger' : 'plain'} disabled={busy}
                          label={p.active ? 'Hesabı kapat' : 'Hesabı yeniden aç'}
                          onPress={() => (p.active ? setQuestion({
                            id: p.id, danger: true, yes: 'Evet, hesabı kapat',
                            text: `${p.fullName} artık uygulamaya giremez. Geçmişi durur, istersen yeniden açarsın.`,
                            work: () => backend.setMember(p.id, p.role, false),
                          }) : act(p.id, () => backend.setMember(p.id, p.role, true)))} />
                      </>
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </Card>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  person: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 60, paddingVertical: space.s,
  },
  actions: { gap: space.s, paddingTop: space.xs, paddingBottom: space.m },
});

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
