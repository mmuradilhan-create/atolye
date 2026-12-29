import { router } from 'expo-router';

import { Button, Empty, Page } from '@/components/ui';

/** Eski veya eksik bir bağlantıyla açılınca çıkar. */
export default function NotFound() {
  return (
    <Page noHeader footer={<Button label="Ana ekrana dön" onPress={() => router.replace('/')} />}>
      <Empty icon="link-off" title="Bu sayfa bulunamadı"
        text="Bağlantı eski veya eksik olabilir. Ana ekrandan devam edebilirsin." />
    </Page>
  );
}
