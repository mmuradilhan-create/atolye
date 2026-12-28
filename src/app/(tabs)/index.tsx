import { router, Tabs, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Empty, Icon, Loading, Notice, Page, T, type IconName } from '@/components/ui';
import { LoanRow } from '@/components/unit-row';
import { useTools } from '@/state/tools';
import { color, radius, space } from '@/theme';

export default function Home() {
  const { mine, loading, error, refresh } = useTools();
  const { done } = useLocalSearchParams<{ done?: string }>();
  const [refreshing, setRefreshing] = useState(false);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const pull = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  return (
    <Page onRefresh={pull} refreshing={refreshing}>
      <Tabs.Screen options={{
        headerRight: () => (
          <View style={styles.tools}>
            <HeaderButton icon="help-circle-outline" label="Yardım" to="/help" />
            <HeaderButton icon="account-circle-outline" label="Hesabım" to="/account" />
          </View>
        ),
      }} />
      <View style={styles.actions}>
        <Action label="Al" detail="Fotoğraf çek, kaydet" icon="camera" bg={color.yellow}
          fg={color.onYellow} onPress={() => router.push('/take/camera')} />
        <Action label="Bırak" detail="Aldığını geri koy" icon="keyboard-return" bg={color.green}
          fg={color.onGreen} disabled={mine.length === 0} onPress={() => router.push('/return')} />
      </View>
      {done && <Notice tone="done" text={done} action="Tamam" onAction={() => router.setParams({ done: undefined })} />}
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
      {loading ? <Loading /> : mine.length === 0 && !error ? (
        <Empty icon="toolbox-outline" title="Üstünde alet yok"
          text="Atölyeden bir şey alırken Al düğmesine bas ve fotoğrafını çek." />
      ) : mine.map((u) => <LoanRow key={u.loanId} unit={u} />)}
    </Page>
  );
}

function HeaderButton({ icon, label, to }: { icon: IconName; label: string; to: Href }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.headerButton}
      onPress={() => router.push(to)}>
      <Icon name={icon} size={26} />
    </Pressable>
  );
}

function Action({ label, detail, icon, bg, fg, onPress, disabled = false }: {
  label: string; detail: string; icon: IconName; bg: string; fg: string; onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${detail}`}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        styles.action, { backgroundColor: bg }, disabled && { opacity: 0.4 }, pressed && { opacity: 0.85 },
      ]}>
      <Icon name={icon} size={34} tint={fg} />
      <View>
        <T tint={fg} style={{ fontSize: 26, lineHeight: 32, fontWeight: '800' }}>{label}</T>
        <T v="small" tint={fg}>{detail}</T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', paddingRight: space.s },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: space.m },
  action: {
    flex: 1, minHeight: 138, borderRadius: radius.l, padding: space.l, justifyContent: 'space-between',
  },
});
