import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { backend } from '@/lib/backend';
import { color, radius } from '@/theme';
import { Icon, type IconName } from './ui';

const ICONS: Record<string, IconName> = {
  Tornavida: 'screwdriver', Anahtar: 'wrench', Pense: 'pliers', 'Çekiç ve keski': 'hammer',
  Kesim: 'saw-blade', Ölçüm: 'ruler', 'Elektrikli alet': 'power-plug',
  'Uç ve aksesuar': 'screw-lag', 'Yapıştırıcı ve sprey': 'spray', Güvenlik: 'hard-hat',
};

/** Depodaki fotoğraf (path) veya telefondaki dosya (uri); yoksa kategori simgesi. */
export function ToolPhoto({ path, uri, category, size = 64, wide = false, label }: {
  path?: string | null; uri?: string | null; category?: string; size?: number; wide?: boolean;
  label?: string;
}) {
  const [remote, setRemote] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    backend.photoUrl(path).then((url) => live && setRemote({ path, url }), () => undefined);
    return () => { live = false; };
  }, [path]);

  const url = uri ?? (remote && remote.path === path ? remote.url : null);
  const empty = !url && !path;
  const box = !wide ? { width: size, height: size }
    : { width: '100%' as const, ...(empty ? { height: 120 } : { aspectRatio: 4 / 3 }) };
  return (
    <View style={[styles.box, box]}>
      {url ? (
        <Image
          source={{ uri: url, cacheKey: path ?? undefined }} style={StyleSheet.absoluteFill}
          // Tornavida, anahtar gibi uzun aletler kırpılmadan, bütün görünsün.
          contentFit="contain" accessibilityLabel={label}
        />
      ) : (
        <Icon name={ICONS[category ?? ''] ?? 'toolbox-outline'}
          size={wide ? 64 : size * 0.45} tint={color.quiet} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.s, backgroundColor: color.page, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
});
