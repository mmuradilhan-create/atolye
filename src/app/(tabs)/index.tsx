import { router, Tabs, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo, Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions,
  Vibration, View,
} from 'react-native';

import { HeaderButton, HeaderButtons } from '@/components/header-button';
import { FirstSteps } from '@/components/photo-examples';
import { Button, Icon, Loading, Notice, Page, T, type IconName } from '@/components/ui';
import { LoanRow } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { dayName, remaining } from '@/lib/dates';
import { allowExactReminders } from '@/lib/reminders';
import type { LoanedUnit, Ownership } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, MAX_WIDTH, radius, space } from '@/theme';

/** Onay bu süre sonunda kalkar, altındaki liste görünür. */
const DONE_MS = 6_000;

/** done: ne oldu, note: sırada ne var. kind verilmezse zemin yeşildir. */
type Result = { done?: string; note?: string; kind?: 'take' };

// Bu ekranda push yerine navigate: hızlı iki dokunuş aynı ekranı (kamerayı da) iki kez açmasın.
export default function Home() {
  const me = useMe();
  const { units, mine, loading, error, refresh, reminders } = useTools();
  const { done, note, kind } = useLocalSearchParams<Result>();
  const navigation = useNavigation<{ setParams: (params: Result) => void }>();
  const [refreshing, setRefreshing] = useState(false);
  const [ownership, setOwnership] = useState<Ownership | null>(null);
  useFocusEffect(useCallback(() => {
    void refresh();
    backend.ownership().then(setOwnership, () => undefined);
  }, [refresh]));

  // router.setParams o an açık olan ekrana yazar; süre dolduğunda başka ekran açık olabilir.
  const clearDone = useCallback(
    () => navigation.setParams({ done: undefined, note: undefined, kind: undefined }), [navigation]);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(clearDone, DONE_MS);
    return () => clearTimeout(timer);
  }, [done, clearDone]);

  const pull = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <Tabs.Screen options={{
        headerRight: () => (
          <HeaderButtons>
            <HeaderButton icon="help-circle-outline" label="Yardım" to="/help" />
            <HeaderButton icon="account-circle-outline" label="Hesabım" to="/account" />
          </HeaderButtons>
        ),
      }} />
      <View style={{ flex: 1 }}>
        <Page onRefresh={pull} refreshing={refreshing}>
          {error && (
            <Notice tone="error" text={error} action={refreshing ? 'Deneniyor' : 'Tekrar dene'} onAction={pull} />
          )}
          {ownership?.offer?.userId === me.id && (
            <Notice text={`${ownership.owner.name} atölyeyi sana devretmek istiyor.`} action="Bak"
              onAction={() => router.navigate('/account')} />
          )}
          {ownership?.deleteAt && <Notice text={`Bu atölye ${dayName(ownership.deleteAt)} silinecek.`} />}
          {!error && reminders === 'off' && (
            <Notice text="Hatırlatma gelmez: bildirim izni kapalı." action="Ayarları aç"
              onAction={() => Linking.openSettings()} />
          )}
          {!error && reminders === 'late' && (
            <Notice text="Hatırlatma geç gelebilir. Açılan ekranda Atölye'ye izin ver."
              action="İzin ver" onAction={() => allowExactReminders().catch(() => Linking.openSettings())} />
          )}
          {loading && <Loading text={error ? 'Bağlantı gelince liste kendiliğinden açılır' : undefined} />}
          {!loading && !error && mine.length === 0 && <FirstSteps />}
          {!loading && !error && units.length === 0 && (
            <>
              <T tint={color.quiet}>
                Atölyede henüz kayıtlı alet yok. Listeyi önceden girmek gerekmez, alet alındıkça oluşur.
              </T>
              <Button kind="plain" icon="help-circle-outline" label="Yardım" onPress={() => router.navigate('/help')} />
              {me.role === 'manager' && (
                <Button kind="plain" icon="account-group-outline" label="Kişiler ve davetler"
                  onPress={() => router.navigate('/manage/people')} />
              )}
            </>
          )}
          {groups(mine).map(({ title, late, list }) => (
            <Fragment key={title}>
              <T v="heading" tint={late ? color.red : color.ink}>{`${title} (${list.length})`}</T>
              {list.map((u) => <LoanRow key={u.loanId} unit={u} />)}
            </Fragment>
          ))}
        </Page>
        {done && <Done text={done} note={note} take={kind === 'take'} onClose={clearDone} />}
      </View>
      {/* Tek elle, baş parmakla basılabilsin ve uzun listede de görünsün diye altta sabit. */}
      <View style={styles.bar}>
        <View style={styles.actions}>
          <Action label="Al" detail="Fotoğraf çek" icon="camera" bg={color.yellow}
            fg={color.onYellow} onPress={() => router.navigate('/take/camera')} />
          <Action label="Bırak" icon="keyboard-return" bg={color.green} fg={color.onGreen}
            detail={mine.length > 0 ? `Sende ${mine.length} alet var`
              : loading || error ? 'Liste bekleniyor' : 'Sende alet yok'}
            disabled={mine.length === 0} onPress={() => router.navigate('/return')} />
        </View>
      </View>
    </View>
  );
}

/** Aletler süresi en önce dolan başta gelir; gruplar da bu sırayla dizilir. */
function groups(mine: LoanedUnit[]) {
  const today = new Date().toDateString();
  const late = mine.filter((u) => remaining(u.dueAt).urgency === 'late');
  const rest = mine.filter((u) => !late.includes(u));
  return [
    { title: 'Geciken', late: true, list: late },
    { title: 'Bugün dönecek', late: false, list: rest.filter((u) => u.dueAt.toDateString() === today) },
    { title: 'Daha sonra', late: false, list: rest.filter((u) => u.dueAt.toDateString() !== today) },
  ].filter((g) => g.list.length > 0);
}

/**
 * İşin bittiği an: kol boyu uzaktan da seçilir. Alttaki düğmeleri örtmez, acelesi olan beklemeden
 * sıradaki işe geçer.
 */
function Done({ text, note, take, onClose }: {
  text: string; note?: string; take: boolean; onClose: () => void;
}) {
  const { fontScale } = useWindowDimensions();
  const tint = take ? color.onYellow : color.onGreen;
  const all = note ? `${text}. ${note}.` : text;
  useEffect(() => {
    Vibration.vibrate(60);
    AccessibilityInfo.announceForAccessibility(all);
  }, [all]);
  return (
    <ScrollView style={[StyleSheet.absoluteFill, { backgroundColor: take ? color.yellow : color.green }]}
      contentContainerStyle={{ flexGrow: 1 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${all} Tamam`} onPress={onClose}
        style={styles.done}>
        <Icon name="check-circle" size={fontScale < 1.5 ? 112 : 64} tint={tint} />
        <T tint={tint} maxFontSizeMultiplier={1.4} style={styles.doneText}>{text}</T>
        {note && <T tint={tint} maxFontSizeMultiplier={1.4} style={styles.doneNote}>{note}</T>}
        <View style={[styles.doneOk, { borderColor: tint }]}>
          <T v="strong" tint={tint} maxFontSizeMultiplier={1.4}>Tamam</T>
        </View>
      </Pressable>
    </ScrollView>
  );
}

function Action({ label, detail, icon, bg, fg, onPress, disabled = false }: {
  label: string; detail: string; icon: IconName; bg: string; fg: string; onPress: () => void;
  disabled?: boolean;
}) {
  const tint = disabled ? color.quiet : fg;
  // Çok büyük yazıda düğmeler listeye yer bırakmıyordu; açıklama orada yalnızca ekran okuyucuda kalır.
  const { fontScale } = useWindowDimensions();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${detail}`}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        styles.action, { backgroundColor: disabled ? color.sunk : bg }, pressed && { opacity: 0.85 },
      ]}>
      <View style={styles.actionTop}>
        <Icon name={icon} size={30} tint={tint} />
        {/* Yazı zaten büyük; sınırsız büyürse dar ekranda kelime ortadan bölünür. */}
        <T tint={tint} maxFontSizeMultiplier={1.4} style={styles.actionLabel}>{label}</T>
      </View>
      {fontScale < 1.6 && <T v="small" tint={tint}>{detail}</T>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.surface, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line, paddingHorizontal: space.l, paddingVertical: space.m,
  },
  actions: {
    flexDirection: 'row', gap: space.m, width: '100%', maxWidth: MAX_WIDTH - 2 * space.l,
    alignSelf: 'center',
  },
  action: {
    flex: 1, minHeight: 96, borderRadius: radius.l, padding: space.m, justifyContent: 'center',
  },
  actionTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.s },
  actionLabel: { fontSize: 26, lineHeight: 32, fontWeight: '800' },
  done: {
    flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.m, padding: space.l,
  },
  doneText: { fontSize: 28, lineHeight: 36, fontWeight: '800', textAlign: 'center' },
  doneNote: { fontSize: 19, lineHeight: 26, textAlign: 'center' },
  doneOk: {
    minWidth: 128, minHeight: 48, marginTop: space.s, borderRadius: 24, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.l,
  },
});
