import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { Button, Empty, Notice, Page } from '@/components/ui';
import { backend } from '@/lib/backend';
import { isOlder, appVersion } from '@/lib/version';

const HOUR = 3_600_000;
const STORE = Platform.OS === 'ios' ? "App Store'dan" : 'uygulamayı indirdiğin yerden';

/** Sunucu bu sürümü artık desteklemiyorsa uygulamanın yerine güncelleme ekranı durur. */
export function VersionGate({ children }: { children: ReactNode }) {
  const [old, setOld] = useState<{ url: string | null } | null>(null);
  useEffect(() => {
    let next = 0;
    const ask = async () => {
      if (Date.now() < next) return;
      next = Date.now() + HOUR;
      try {
        const { minVersion, updateUrl } = await backend.requirements();
        const blocked = isOlder(appVersion, minVersion);
        setOld(blocked ? { url: updateUrl } : null);
        if (blocked) next = 0;
      } catch {
        next = 0; // Sorulamadıysa kimse engellenmez, uygulama öne gelince yeniden sorulur.
      }
    };
    void ask();
    const watch = AppState.addEventListener('change', (state) => {
      if (state === 'active') void ask();
    });
    return () => watch.remove();
  }, []);
  return old ? <UpdateScreen url={old.url} /> : children;
}

function UpdateScreen({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <Page noHeader footer={url && (
      <Button icon="download" label="Yeni sürümü al"
        onPress={() => Linking.openURL(url).catch(() => setFailed(true))} />
    )}>
      <Empty icon="cellphone-arrow-down" title="Yeni sürüm gerekli"
        text="Bu sürüm artık kullanılmıyor. Yenisini kurunca kaldığın yerden devam edersin, kayıtların ve girişin durur." />
      {(failed || !url) && <Notice text={`Yeni sürümü ${STORE} al.`} />}
    </Page>
  );
}
