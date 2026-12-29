import { router, Stack, useLocalSearchParams } from 'expo-router';

import { Camera } from '@/components/camera';
import { Button, Empty, Loading, Page } from '@/components/ui';
import type { RawPhoto } from '@/lib/photo';
import { sendCountPhoto, useCount } from '@/state/count';

/** Çekilen fotoğraf arkada incelenir; kişi beklemeden sıradaki yere geçer. */
export default function CountCamera() {
  const { place: placeId } = useLocalSearchParams<{ place: string }>();
  const { data, open, jobs } = useCount();
  const place = data?.places.find((p) => p.placeId === placeId);
  if (!open || !place) {
    return (
      <Page noHeader footer={<Button kind="plain" label="Geri" onPress={() => router.back()} />}>
        <Stack.Screen options={{ headerShown: false }} />
        {data ? <Empty icon="camera-off" title="Bu yer artık yok" text="Sayım ekranından devam et." /> : <Loading />}
      </Page>
    );
  }
  const waiting = (id: string) => id !== placeId && !open.photos.some((p) => p.placeId === id)
    && !jobs.some((j) => j.placeId === id);
  const take = (raw: RawPhoto) => {
    const again = open.photos.some((p) => p.placeId === placeId);
    sendCountPhoto(open.countId, placeId, raw);
    const next = again ? undefined : data!.places.find((p) => waiting(p.placeId));
    if (next) router.setParams({ place: next.placeId });
    else router.dismissTo('/count');
  };
  return (
    <>
      <Stack.Screen options={{ headerShown: false, animation: 'fade' }} />
      <Camera key={placeId} sample="return" onPhoto={take}
        hint={`${place.name}. Bütün aletler kadraja girsin, düz karşıdan çek`} />
    </>
  );
}
