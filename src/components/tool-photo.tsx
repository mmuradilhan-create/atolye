import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { backend } from '@/lib/backend';
import { color, radius } from '@/theme';
import { Icon, T, type IconName } from './ui';

const ICONS: Record<string, IconName> = {
  Tornavida: 'screwdriver', Anahtar: 'wrench', Pense: 'pliers', 'Çekiç ve keski': 'hammer',
  Kesim: 'saw-blade', Ölçüm: 'ruler', 'Elektrikli alet': 'power-plug',
  'Uç ve aksesuar': 'screw-lag', 'Yapıştırıcı ve sprey': 'spray', 'Sarf malzeme': 'package-variant',
  Güvenlik: 'hard-hat',
};

/** Depodaki fotoğraf (path) veya telefondaki dosya (uri); yoksa kategori simgesi. */
export function ToolPhoto({ path, uri, category, size = 64, wide = false, label }: {
  path?: string | null; uri?: string | null; category?: string; size?: number; wide?: boolean;
  label?: string;
}) {
  const [remote, setRemote] = useState<{ path: string; url: string | null } | null>(null);
  const [shown, setShown] = useState<{ url: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const done = (url: string | null) => live && setRemote({ path, url });
    backend.photoUrl(path).then(done, () => done(null));
    return () => { live = false; };
  }, [path]);

  const url = uri ?? (remote && remote.path === path ? remote.url : null);
  const loaded = !!url && shown?.url === url && shown.ok;
  const failed = !!url && shown?.url === url && !shown.ok;
  // Fotoğrafı olan alet yüklenirken simge çıkmasın; liste açılırken göz kırpıyor.
  const waiting = url ? !failed : !!path && remote?.path !== path;
  const none = !uri && !path;
  const box = !wide ? { width: size, height: size }
    : { width: '100%' as const, ...(none ? { height: 136 } : { aspectRatio: 4 / 3 }) };
  const source = { uri: url ?? undefined, cacheKey: path ?? undefined };
  return (
    <View style={[styles.box, box]}>
      {!waiting && (
        <>
          <Icon name={ICONS[category ?? ''] ?? 'toolbox-outline'}
            size={wide ? 64 : size * 0.52} tint={color.quiet} />
          {wide && <T v="small" tint={color.quiet}>{none ? 'Fotoğrafı yok' : 'Fotoğraf açılamadı'}</T>}
        </>
      )}
      {/* Uzun veya dar fotoğrafın iki yanı boş kalmasın: arkasını kendi bulanık hâli doldurur.
          Asıl fotoğraf indikten sonra açılır ki ikinci kez indirilmesin. */}
      {loaded && (
        <Image source={source} style={[styles.back, wide && { opacity: 0.5 }]} contentFit="cover"
          blurRadius={wide ? 24 : 8} accessible={false} />
      )}
      {url && !failed && (
        <Image
          source={source} style={StyleSheet.absoluteFill}
          // Tornavida, anahtar gibi uzun aletler kırpılmadan, bütün görünsün.
          contentFit="contain" accessibilityLabel={label}
          onLoad={() => setShown({ url, ok: true })} onError={() => setShown({ url, ok: false })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.s, backgroundColor: color.sunk, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
  // Bulanıklık kenarda solar; solan kısım kutunun dışında kalsın.
  back: { position: 'absolute', top: '-20%', bottom: '-20%', left: '-20%', right: '-20%' },
});
