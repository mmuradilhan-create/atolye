import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import {
  GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { backend } from '@/lib/backend';
import { AppError, toAppError } from '@/lib/errors';
import { MAX_WIDTH, radius, space } from '@/theme';
import { Button, Icon, T, type IconName } from './ui';

const MAX_ZOOM = 6;

/** Dokununca büyüyen fotoğraf. */
export function PhotoButton({ label, small = false, onPress, children }: {
  label: string; small?: boolean; onPress: () => void; children: ReactNode;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, fotoğrafı büyüt`}
      onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.8 }}>
      {children}
      {!small && (
        <View style={styles.badge}><Icon name="magnify-plus-outline" size={20} tint="#FFFFFF" /></View>
      )}
    </Pressable>
  );
}

/**
 * Fotoğrafı tam ekran açar. İki parmakla veya çift dokunarak yakınlaşır; eldivenle ya da tek elle
 * kullanan için aynı işi yapan düğmeler var.
 */
export function PhotoViewer({ path, caption, onClose }: {
  path: string; caption: string; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState<string | null>(null);
  const [fullUrl, setFullUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    backend.photoUrl(path).then(
      (u) => live && setUrl(u), (e) => live && setError(toAppError(e).message));
    // Tam boyu olmayan fotoğraf küçük haliyle kalır.
    backend.fullPhotoUrl(path).then((u) => live && setFullUrl(u), () => undefined);
    return () => { live = false; };
  }, [path, attempt]);
  const retry = () => {
    setError(null);
    setAttempt(attempt + 1);
  };

  const area = useSharedValue({ width: 0, height: 0 });
  const view = useSharedValue({ scale: 1, x: 0, y: 0 });

  /** Ekrandaki (fx, fy) noktası yerinde kalacak şekilde yakınlaştırır, sonra (dx, dy) kaydırır. */
  const move = (factor: number, fx: number, fy: number, dx = 0, dy = 0) => {
    'worklet';
    const { scale, x, y } = view.get();
    const { width, height } = area.get();
    const next = Math.min(MAX_ZOOM, Math.max(1, scale * factor));
    const limit = (value: number, size: number) => {
      const edge = (size * (next - 1)) / 2;
      return Math.min(edge, Math.max(-edge, value));
    };
    const shift = (focus: number, size: number, from: number) => {
      const f = focus - size / 2;
      return f - (f - from) * (next / scale);
    };
    return {
      scale: next,
      x: limit(shift(fx, width, x) + dx, width),
      y: limit(shift(fy, height, y) + dy, height),
    };
  };
  const step = (factor: number) => {
    const { width, height } = area.get();
    view.set(withTiming(move(factor, width / 2, height / 2)));
  };

  const pinch = usePinchGesture({
    onUpdate: (e) => { view.set(move(e.scaleChange, e.focalX, e.focalY)); },
  });
  const pan = usePanGesture({
    averageTouches: true,
    onUpdate: (e) => { view.set(move(1, 0, 0, e.changeX, e.changeY)); },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => { view.set(withTiming(move(view.get().scale > 1.1 ? 0 : 3, e.x, e.y))); },
  });
  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const zoomed = useAnimatedStyle(() => {
    const { scale, x, y } = view.get();
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });

  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent
      onShow={() => setShown(true)} onRequestClose={onClose}>
      {/* iPhone, pencere açılmadan istenen rengi yok sayar; saat siyah zeminde kaybolurdu. */}
      {shown && <StatusBar style="light" />}
      <GestureHandlerRootView style={[styles.root, { paddingTop: insets.top }]}>
        <GestureDetector gesture={gesture}>
          <View style={styles.area} collapsable={false}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              area.set({ width, height });
            }}>
            {!error && <ActivityIndicator size="large" color="#FFFFFF" style={StyleSheet.absoluteFill} />}
            {url && (
              <Animated.View key={attempt} style={[StyleSheet.absoluteFill, zoomed]}>
                <Image source={{ uri: url, cacheKey: path }} style={StyleSheet.absoluteFill}
                  contentFit="contain" accessibilityLabel={caption}
                  onError={() => setError(new AppError('photo_missing').message)} />
                {/* Orijinali inince küçüğün üstüne oturur; o zamana kadar ekran boş kalmaz. */}
                {fullUrl && (
                  <Image source={{ uri: fullUrl, cacheKey: `${path}#tam` }}
                    style={StyleSheet.absoluteFill} contentFit="contain" accessible={false}
                    // Yakınlaşınca ayrıntı görünsün diye ekrana göre küçültülmez.
                    allowDownscaling={false} onLoad={() => setError(null)} />
                )}
              </Animated.View>
            )}
          </View>
        </GestureDetector>
        <View style={[styles.bar, { paddingBottom: insets.bottom + space.m }]}>
          <T tint="#FFFFFF">{error ?? caption}</T>
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <Button kind="plain" label="Kapat" icon="close" onPress={onClose} style={{ flex: 1 }} />
            {error ? <Button kind="plain" label="Tekrar dene" onPress={retry} style={{ flex: 1 }} /> : (
              <>
                <Zoom icon="magnify-minus-outline" label="Uzaklaştır" onPress={() => step(0.5)} />
                <Zoom icon="magnify-plus-outline" label="Yakınlaştır" onPress={() => step(2)} />
              </>
            )}
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function Zoom({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.zoom, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={28} tint="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute', right: space.xs, bottom: space.xs, padding: space.xs,
    borderRadius: radius.s, backgroundColor: 'rgba(0,0,0,0.6)',
  },
  root: { flex: 1, backgroundColor: '#000000' },
  area: { flex: 1, overflow: 'hidden' },
  bar: {
    width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: space.m, padding: space.l,
  },
  zoom: {
    width: 64, minHeight: 54, borderRadius: 12, borderWidth: 1, borderColor: '#FFFFFF80',
    alignItems: 'center', justifyContent: 'center',
  },
});
