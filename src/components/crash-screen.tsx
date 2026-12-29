import { reloadAppAsync } from 'expo';
import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Empty } from '@/components/ui';
import { recordError } from '@/lib/error-report';
import { color, MAX_WIDTH, space } from '@/theme';

/**
 * Bir ekran çizilemezse beyaz ekran yerine bu çıkar. Oturum da çökmüş olabilir; Page oturum
 * istediği için burada kullanılmaz.
 */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const insets = useSafeAreaInsets();
  useEffect(() => { void recordError(error, 'render'); }, [error]);
  return (
    <View style={[styles.page, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Empty icon="alert-circle-outline" title="Bir sorun çıktı"
          text="Uygulamayı yeniden başlat. Kaydettiklerin duruyor. Kaydetmediğin fotoğraf varsa yeniden çekmen gerekir." />
        <Button label="Yeniden başlat" icon="refresh"
          onPress={() => void reloadAppAsync().catch(retry)} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.page },
  content: {
    flexGrow: 1, justifyContent: 'center', padding: space.l,
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
});
