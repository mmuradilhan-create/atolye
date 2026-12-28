import {
  router, Tabs, useFocusEffect, useLocalSearchParams, useNavigation, type Href,
} from 'expo-router';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { FirstSteps } from '@/components/photo-examples';
import { Button, Icon, Loading, Notice, Page, T, type IconName } from '@/components/ui';
import { LoanRow } from '@/components/unit-row';
import { remaining } from '@/lib/dates';
import type { LoanedUnit } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, MAX_WIDTH, radius, space } from '@/theme';

/** Onay yazısı bu süre sonunda kalkar; yoksa ertesi gün hâlâ "bugün 18:00" derdi. */
const DONE_MS = 15_000;

// Bu ekranda push yerine navigate: hızlı iki dokunuş aynı ekranı (kamerayı da) iki kez açmasın.
export default function Home() {
  const me = useMe();
  const { units, mine, loading, error, refresh, remindersOff } = useTools();
  const { done } = useLocalSearchParams<{ done?: string }>();
  const navigation = useNavigation<{ setParams: (params: { done?: string }) => void }>();
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  // router.setParams o an açık olan ekrana yazar; süre dolduğunda başka ekran açık olabilir.
  const clearDone = useCallback(() => navigation.setParams({ done: undefined }), [navigation]);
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
          <View style={styles.tools}>
            <HeaderButton icon="help-circle-outline" label="Yardım" to="/help" />
            <HeaderButton icon="account-circle-outline" label="Hesabım" to="/account" />
          </View>
        ),
      }} />
      <Page onRefresh={pull} refreshing={refreshing}>
        {error && (
          <Notice tone="error" text={error} action={refreshing ? 'Deneniyor' : 'Tekrar dene'} onAction={pull} />
        )}
        {remindersOff && (
          <Notice text="Telefon bildirimlere izin vermiyor, hatırlatma gelmez." action="Ayarları aç"
            onAction={() => Linking.openSettings()} />
        )}
        {loading && <Loading />}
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
      {/* Tek elle, baş parmakla basılabilsin ve uzun listede de görünsün diye altta sabit. */}
      <View style={styles.bar}>
        <View style={styles.barInner}>
          {done && <Notice tone="done" text={done} action="Tamam" onAction={clearDone} />}
          <View style={styles.actions}>
            <Action label="Al" detail="Fotoğraf çek" icon="camera" bg={color.yellow}
              fg={color.onYellow} onPress={() => router.navigate('/take/camera')} />
            <Action label="Bırak" icon="keyboard-return" bg={color.green} fg={color.onGreen}
              detail={mine.length > 0 ? `Sende ${mine.length} alet var`
                : loading || error ? 'Aldığını geri koy' : 'Sende alet yok'}
              disabled={mine.length === 0} onPress={() => router.navigate('/return')} />
          </View>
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

function HeaderButton({ icon, label, to }: { icon: IconName; label: string; to: Href }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.navigate(to)}
      style={({ pressed }) => [styles.headerButton, pressed && { opacity: 0.5 }]}>
      <Icon name={icon} size={26} />
    </Pressable>
  );
}

function Action({ label, detail, icon, bg, fg, onPress, disabled = false }: {
  label: string; detail: string; icon: IconName; bg: string; fg: string; onPress: () => void;
  disabled?: boolean;
}) {
  const tint = disabled ? color.quiet : fg;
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
      <T v="small" tint={tint} maxFontSizeMultiplier={1.6}>{detail}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', paddingRight: space.s },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bar: {
    backgroundColor: color.surface, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line, paddingHorizontal: space.l, paddingVertical: space.m,
  },
  barInner: { width: '100%', maxWidth: MAX_WIDTH - 2 * space.l, alignSelf: 'center', gap: space.m },
  actions: { flexDirection: 'row', gap: space.m },
  action: {
    flex: 1, minHeight: 96, borderRadius: radius.l, padding: space.m, justifyContent: 'center',
  },
  actionTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.s },
  actionLabel: { fontSize: 26, lineHeight: 32, fontWeight: '800' },
});
