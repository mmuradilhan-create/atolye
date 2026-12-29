import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, Loading, Notice, Page } from '@/components/ui';
import { DraftProvider } from '@/state/draft';
import { SessionProvider, useSession } from '@/state/session';
import { ToolsProvider } from '@/state/tools';
import { color } from '@/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <StatusBar style="dark" />
        <SessionProvider>
          <Gate>
            <Screens />
          </Gate>
        </SessionProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

/** Oturum belli olana kadar bekletir; içerideyse alet verisini yükler. */
function Gate({ children }: { children: ReactNode }) {
  const { me, error, refresh, signOut } = useSession();
  if (error) {
    return (
      <Page noHeader footer={<Button kind="plain" label="Çıkış yap" onPress={signOut} />}>
        <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />
      </Page>
    );
  }
  if (me === undefined) return <Page noHeader><Loading /></Page>;
  if (me === null) return children;
  return (
    <ToolsProvider key={me.id}>
      <DraftProvider>{children}</DraftProvider>
    </ToolsProvider>
  );
}

function Screens() {
  const { me } = useSession();
  // Girince, çıkınca veya yetki kalkınca ekranı kapanan kişinin düşeceği yer.
  const start = me ? '(tabs)' : 'welcome';
  return (
    <Stack screenOptions={{
      headerTintColor: color.ink, headerTitleStyle: { fontSize: 20, fontWeight: '700' },
      headerStyle: { backgroundColor: color.page },
      headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal',
      contentStyle: { backgroundColor: color.page },
    }}>
      <Stack.Protected guard={!me} redirectTo={start}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="join" options={{ title: 'Kodla giriş' }} />
        <Stack.Screen name="scan" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="invite" options={{ title: 'Kodla giriş' }} />
        <Stack.Screen name="sign-in" options={{ title: 'E-postayla giriş' }} />
        <Stack.Screen name="open-workshop" options={{ title: 'Yeni atölye aç' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!me} redirectTo={start}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Ana ekran' }} />
        <Stack.Screen name="take/camera" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="take/review" options={{ title: 'Aletleri kontrol et' }} />
        <Stack.Screen name="take/due" options={{ title: 'Ne zaman getireceksin?' }} />
        <Stack.Screen name="return/index" options={{ title: 'Neleri bırakıyorsun?' }} />
        <Stack.Screen name="return/photo" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="tool/[id]" options={{ title: 'Alet' }} />
        <Stack.Screen name="tool/extend" options={{ title: 'Süreyi uzat' }} />
        <Stack.Screen name="tool/report" options={{ title: 'Durum bildir' }} />
        <Stack.Screen name="account" options={{ title: 'Hesabım' }} />
        <Stack.Screen name="help" options={{ title: 'Yardım' }} />
      </Stack.Protected>
      <Stack.Protected guard={me?.role === 'manager'} redirectTo={start}>
        <Stack.Screen name="manage/people" options={{ title: 'Kişiler' }} />
        <Stack.Screen name="manage/code" options={{ title: 'Kod' }} />
        <Stack.Screen name="manage/summary" options={{ title: 'Özet' }} />
        <Stack.Screen name="manage/type" options={{ title: 'Aleti düzenle' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!me?.isAdmin} redirectTo={start}>
        <Stack.Screen name="manage/workshop" options={{ title: 'Atölye ayarları' }} />
      </Stack.Protected>
    </Stack>
  );
}
