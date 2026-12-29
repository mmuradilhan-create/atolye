import { CameraView } from 'expo-camera';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CameraGate, Side, useLightStatusBar } from '@/components/camera';
import { T } from '@/components/ui';
import { readCode } from '@/lib/invite';
import { radius, space } from '@/theme';

export default function Scan() {
  return <CameraGate why="Karekodu okutmak için kamera gerekiyor."><Scanner /></CameraGate>;
}

function Scanner() {
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  const [problem, setProblem] = useState<string | null>(null);
  /** Kamera aynı karekodu saniyede birkaç kez bildirir; ekran bir kez açılsın. */
  const done = useRef(false);

  const read = (data: string) => {
    if (done.current) return;
    const code = readCode(data);
    if (!code) {
      setProblem('Bu karekod atölyeye ait değil');
      return;
    }
    done.current = true;
    router.replace({ pathname: '/invite', params: { code } });
  };
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <CameraView style={StyleSheet.absoluteFill} facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => read(data)}
        onMountError={() => setProblem('Kamera açılamadı. Başka bir uygulama kullanıyor olabilir.')} />
      <View style={styles.middle}><View style={styles.frame} /></View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.l }]}>
        <T v="strong" tint="#FFFFFF" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
          {problem ?? 'Karekodu çerçevenin içine getir'}
        </T>
        <Side icon="close" text="Kapat" label="Kapat" onPress={() => router.back()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 240, height: 240, borderRadius: radius.l, borderWidth: 4, borderColor: '#FFFFFF' },
  bottom: {
    gap: space.m, paddingTop: space.l, paddingHorizontal: space.l, alignItems: 'center',
    backgroundColor: '#000000B3',
  },
});
