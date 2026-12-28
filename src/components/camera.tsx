import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { RawPhoto } from '@/lib/photo';
import { color, space } from '@/theme';
import { Button, Empty, Icon, Loading, Page, T } from './ui';

/** Tam ekran kamera. Galeriden seçim bilerek yok: fotoğraf o anın kaydı olmalı. */
export function Camera({ hint, onPhoto }: { hint: string; onPhoto: (photo: RawPhoto) => void }) {
  const insets = useSafeAreaInsets();
  const [permission, ask] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!permission) return <Page><Loading /></Page>;
  if (!permission.granted) {
    return (
      <Page footer={
        <>
          {permission.canAskAgain
            ? <Button label="Kameraya izin ver" icon="camera" onPress={ask} />
            : <Button label="Ayarları aç" icon="cog" onPress={() => Linking.openSettings()} />}
          <Button kind="plain" label="Vazgeç" onPress={() => router.back()} />
        </>
      }>
        <Empty icon="camera-off" title="Kamera izni gerekiyor"
          text="Aletleri kaydetmek için fotoğraf çekmen lazım. Uygulama kamerayı yalnızca bu ekranda kullanır." />
      </Page>
    );
  }

  const shoot = async () => {
    if (!camera.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      onPhoto({ uri: shot.uri, width: shot.width, height: shot.height });
    } catch (e) {
      console.warn('Fotoğraf çekilemedi', e);
      setError('Fotoğraf çekilemedi. Tekrar dene.');
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <CameraView
        ref={camera} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch}
        onCameraReady={() => setReady(true)}
        onMountError={() => setError('Kamera açılamadı. Başka bir uygulama kullanıyor olabilir.')}
      />
      <View style={[styles.bar, { paddingTop: insets.top + space.s }]}>
        <Round icon="close" label="Kapat" onPress={() => router.back()} />
        <Round icon={torch ? 'flashlight' : 'flashlight-off'}
          label={torch ? 'Işığı kapat' : 'Işığı aç'} onPress={() => setTorch((t) => !t)} />
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.xl }]}>
        <T v="strong" tint="#FFFFFF" style={{ textAlign: 'center' }}>{error ?? hint}</T>
        <Pressable
          accessibilityRole="button" accessibilityLabel="Fotoğraf çek"
          accessibilityState={{ disabled: !ready || busy, busy }}
          disabled={!ready || busy} onPress={shoot}
          style={({ pressed }) => [
            styles.shutter, (!ready || busy) && { opacity: 0.4 }, pressed && { transform: [{ scale: 0.94 }] },
          ]}
        >
          <View style={styles.shutterInner} />
        </Pressable>
      </View>
    </View>
  );
}

function Round({ icon, label, onPress }: {
  icon: Parameters<typeof Icon>[0]['name']; label: string; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.round}>
      <Icon name={icon} size={26} tint="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', justifyContent: 'space-between' },
  bar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.l },
  round: {
    width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  bottom: {
    alignItems: 'center', gap: space.l, paddingTop: space.l, paddingHorizontal: space.xl,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  shutter: {
    width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: color.yellow },
});
