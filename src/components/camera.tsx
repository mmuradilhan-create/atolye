import { CameraView, PermissionStatus, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { router, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, AppState, Linking, Platform, Pressable, StyleSheet, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backend } from '@/lib/backend';
import type { RawPhoto } from '@/lib/photo';
import { SAMPLE_SHOT, samplePhoto, type SampleShot } from '@/lib/sample';
import { color, radius, space } from '@/theme';
import { Button, Empty, Icon, Loading, Page, T } from './ui';

/**
 * iPhone'da saatin ve pilin rengini StatusBar değil ekranın kendi ayarı belirler; verilmezse siyah
 * zeminde kaybolurlar. Kamera kapanınca geri alınır: bırakma onayı aynı ekranda, açık zeminde açılır.
 */
export function useLightStatusBar() {
  const navigation = useNavigation();
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    navigation.setOptions({ statusBarStyle: 'light' });
    return () => navigation.setOptions({ statusBarStyle: 'auto' });
  }, [navigation]);
}

/** Kamera izni yoksa ister, verilince içindekini gösterir. why: kameranın ne işe yarayacağı. */
export function CameraGate({ why, children }: { why: string; children: ReactNode }) {
  const [permission, ask, check] = useCameraPermissions();
  // İlk girişte telefonun izin sorusu kendiliğinden çıkar.
  const undecided = permission?.status === PermissionStatus.UNDETERMINED;
  useEffect(() => { if (undecided) void ask(); }, [undecided, ask]);
  // Ayarlardan izin verip dönen kişi izin ekranında takılı kalmasın.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => sub.remove();
  }, [check]);

  // iPhone'un kendi sorusu açıkken arkada "izin ver" ve "vazgeç" düğmesi durmaz (Apple 5.1.1 iv).
  const asking = undecided && Platform.OS === 'ios';
  if (!permission || asking) return <Page noHeader><Loading /></Page>;
  if (permission.granted) return children;
  return (
    <Page noHeader footer={
      <>
        {permission.canAskAgain
          ? <Button label="Kameraya izin ver" icon="camera" onPress={ask} />
          : <Button label="Ayarları aç" icon="cog" onPress={() => Linking.openSettings()} />}
        <Button kind="plain" label="Vazgeç" onPress={() => router.back()} />
      </>
    }>
      <Empty icon="camera-off" title="Kamera izni gerekiyor"
        text={permission.canAskAgain ? why
          : `${why} Ayarları aç, Kamera iznini ver ve buraya dön.`} />
    </Page>
  );
}

type CameraProps = {
  hint: string; onPhoto: (photo: RawPhoto) => void;
  /** Örnek atölyede kamera yerine gösterilecek çizim. */
  sample: SampleShot;
};

/** Tam ekran kamera. Galeriden seçim bilerek yok: fotoğraf o anın kaydı olmalı. */
export function Camera(props: CameraProps) {
  if (backend.demo) return <Viewfinder {...props} />;
  return (
    <CameraGate why="Alet alırken ve bırakırken fotoğraf çekilir."><Viewfinder {...props} /></CameraGate>
  );
}

function Viewfinder({ hint, onPhoto, sample }: CameraProps) {
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  const camera = useRef<CameraView>(null);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(backend.demo);
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shoot = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (backend.demo) return onPhoto(await samplePhoto(sample));
      const shot = await camera.current!.takePictureAsync({ quality: 0.9, exif: false });
      onPhoto({ uri: shot.uri, width: shot.width, height: shot.height });
    } catch (e) {
      console.warn('Fotoğraf çekilemedi', e);
      setError('Fotoğraf çekilemedi. Tekrar dene.');
      setBusy(false);
    }
  };

  // Fotoğraf 3:4 çekilir. Görüntü de o oranda durur ki kadrajda ne varsa fotoğrafta o olsun;
  // tam ekrana yayılınca kenarlar kırpılıyor, kişi gereksiz yere uzaklaşıyordu.
  const width = Math.min(area.width, (area.height * 3) / 4);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={styles.area} onLayout={(e) => setArea(e.nativeEvent.layout)}>
        {width > 0 && (
          <View style={{ width, height: (width * 4) / 3 }}>
            {backend.demo ? (
              <Image source={SAMPLE_SHOT[sample]} style={StyleSheet.absoluteFill} contentFit="cover"
                accessibilityLabel="Örnek fotoğraf" />
            ) : (
              <CameraView
                ref={camera} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch}
                onCameraReady={() => setReady(true)}
                onMountError={() => setError('Kamera açılamadı. Kapat, sonra yeniden dene.')}
              />
            )}
          </View>
        )}
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.l }]}>
        <View style={[styles.hint, error !== null && styles.failed]} accessibilityLiveRegion="polite">
          {error !== null && <Icon name="alert-circle" tint={color.red} />}
          <T v="strong" tint={error !== null ? color.red : '#FFFFFF'} maxFontSizeMultiplier={1.6}
            style={{ textAlign: 'center', flexShrink: 1 }}>
            {error ?? (busy ? 'Telefonu oynatma' : hint)}
          </T>
        </View>
        <View style={styles.controls}>
          <Side icon="close" text="Kapat" label="Kapat" onPress={() => router.back()} />
          <Pressable
            accessibilityRole="button" accessibilityLabel="Fotoğraf çek"
            accessibilityState={{ disabled: !ready || busy, busy }}
            disabled={!ready || busy} onPress={shoot} hitSlop={20}
            style={({ pressed }) => [
              styles.shutter, !ready && { opacity: 0.4 }, pressed && { transform: [{ scale: 0.94 }] },
            ]}
          >
            <View style={styles.shutterInner}>
              {busy && <ActivityIndicator size="large" color={color.onYellow} />}
            </View>
          </Pressable>
          {backend.demo ? <View style={styles.side} /> : (
            <Side icon={torch ? 'flashlight' : 'flashlight-off'} text={torch ? 'Işık açık' : 'Işık'}
              label={torch ? 'Işığı kapat' : 'Işığı aç'} on={torch} onPress={() => setTorch((t) => !t)} />
          )}
        </View>
      </View>
    </View>
  );
}

/** Kameranın altındaki yuvarlak düğme; tek elle, başparmakla erişilir. */
export function Side({ icon, text, label, on = false, onPress }: {
  icon: Parameters<typeof Icon>[0]['name']; text: string; label: string; on?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.side}>
      <View style={[styles.round, on && { backgroundColor: color.yellow }]}>
        <Icon name={icon} size={26} tint={on ? color.onYellow : '#FFFFFF'} />
      </View>
      <T v="small" tint="#FFFFFF" style={{ textAlign: 'center' }}>{text}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  area: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bottom: { gap: space.m, paddingTop: space.m, paddingHorizontal: space.l },
  // Yazı değişince kamera görüntüsü yer değiştirmesin.
  hint: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  failed: { backgroundColor: color.redTint, borderRadius: radius.m, paddingHorizontal: space.m },
  controls: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    width: '100%', maxWidth: 360, alignSelf: 'center',
  },
  side: { flex: 1, maxWidth: 88, alignItems: 'center', gap: space.xs },
  round: {
    width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#33403A',
  },
  shutter: {
    width: 88, height: 88, borderRadius: 44, borderWidth: 4, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  shutterInner: {
    width: 70, height: 70, borderRadius: 35, backgroundColor: color.yellow,
    alignItems: 'center', justifyContent: 'center',
  },
});
