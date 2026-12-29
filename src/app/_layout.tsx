import { Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, Loading, Notice, Page } from '@/components/ui';
import { VersionGate } from '@/components/version-gate';
import { atScreen, sendErrors, watchCrashes } from '@/lib/error-report';
import { AppError } from '@/lib/errors';
import { DraftProvider } from '@/state/draft';
import { SessionProvider, useSession } from '@/state/session';
import { ToolsProvider } from '@/state/tools';
import { color } from '@/theme';

export { CrashScreen as ErrorBoundary } from '@/components/crash-screen';

const OFFLINE = new AppError('offline').message;
const RETRY_MS = 10_000;
/** Dönen çark bu kadar sürerse ne beklendiği yazılır. */
const SLOW_MS = 5_000;

watchCrashes();

export default function RootLayout() {
  useEffect(() => { void sendErrors(); }, []);
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <StatusBar style="dark" />
        <SessionProvider>
          <VersionGate>
            <Gate>
              <Screens />
            </Gate>
          </VersionGate>
        </SessionProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

/** Oturum belli olana kadar bekletir; içerideyse alet verisini yükler. */
function Gate({ children }: { children: ReactNode }) {
  const { me, error, refresh, signOut } = useSession();
  const offline = error === OFFLINE;
  // Bir kez ulaşılamadıysa uyarı, sonuç belli olana kadar kalır; her denemede kaybolup dönmez.
  const [lost, setLost] = useState(false);
  if (offline && !lost) setLost(true);
  if (lost && !offline && (error || me !== undefined)) setLost(false);

  useEffect(() => {
    if (!offline) return;
    const timer = setTimeout(refresh, RETRY_MS);
    return () => clearTimeout(timer);
  }, [offline, refresh]);

  if (lost && me === undefined) {
    // Çıkış burada önerilmez: kodla giren kişi yeniden girmek için yeni kod istemek zorunda kalırdı.
    return (
      <Page noHeader>
        <Notice tone="error" action="Tekrar dene" onAction={refresh}
          text="Sunucuya ulaşılamadı. İnternet bağlantını kontrol et. Bağlantı gelince uygulama kendiliğinden açılır." />
        {!offline && <Loading text="Yeniden deneniyor" />}
      </Page>
    );
  }
  if (error && !offline) {
    return (
      <Page noHeader footer={<Button kind="plain" label="Çıkış yap" onPress={signOut} />}>
        <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />
      </Page>
    );
  }
  if (me === undefined) return <Page noHeader><Opening /></Page>;
  if (me === null) return children;
  return (
    <ToolsProvider key={me.id}>
      <DraftProvider>{children}</DraftProvider>
    </ToolsProvider>
  );
}

function Opening() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return <Loading text={slow ? 'Sunucuya bağlanılıyor. İnternet yavaşsa biraz sürebilir.' : undefined} />;
}

function Screens() {
  const { me } = useSession();
  const screen = useSegments().join('/');
  useEffect(() => atScreen(screen), [screen]);
  const { fontScale } = useWindowDimensions();
  // Girince, çıkınca veya yetki kalkınca ekranı kapanan kişinin düşeceği yer.
  const start = me ? '(tabs)' : 'welcome';
  return (
    <Stack screenOptions={{
      headerTintColor: color.ink, headerTitleStyle: { fontSize: 20 * Math.min(1, 1.2 / fontScale), fontWeight: '700' },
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
        <Stack.Screen name="count/index" options={{ title: 'Sayım' }} />
        <Stack.Screen name="count/camera" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="count/place" options={{ title: 'Sayım' }} />
        <Stack.Screen name="count/result" options={{ title: 'Sayım sonucu' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!me?.isAdmin} redirectTo={start}>
        <Stack.Screen name="manage/workshop" options={{ title: 'Atölye ayarları' }} />
      </Stack.Protected>
      <Stack.Screen name="+not-found" options={{ headerShown: false }} />
    </Stack>
  );
}
