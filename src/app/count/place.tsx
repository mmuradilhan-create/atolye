import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CountItemCard, usePhotoUrl } from '@/components/count-item';
import { NumberedPhoto } from '@/components/numbered-photo';
import { PhotoViewer } from '@/components/photo-viewer';
import { Button, Empty, Field, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { countError, useCount } from '@/state/count';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

/** Tek yerin fotoğrafı: ne bulundu, hangisinden emin olunamadı. */
export default function CountPlaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, open, error, change } = useCount();
  const { types } = useTools();
  const place = data?.places.find((p) => p.placeId === id);
  const photo = open?.photos.find((p) => p.placeId === id);
  const url = usePhotoUrl(photo?.photoPath);
  const [large, setLarge] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const act = async (work: () => Promise<unknown>, then?: () => void) => {
    setBusy(true);
    setFailed(null);
    try {
      await change(work);
      then?.();
    } catch (e) {
      setFailed(countError(e));
    }
    setBusy(false);
  };

  if (!place || !photo) {
    return (
      <Page>
        <Stack.Screen options={{ title: 'Sayım' }} />
        {error && <Notice tone="error" text={error} />}
        {data ? <Empty icon="camera-off" title="Fotoğraf yok" text="Bu yer henüz çekilmedi." />
          : !error && <Loading />}
      </Page>
    );
  }
  // Numara fotoğraftaki sıradır; sorulanlar öne gelse de değişmez.
  const items = photo.items.map((item, i) => ({ item, i }));
  const asked = items.filter(({ item }) => item.open);
  const rest = items.filter(({ item }) => !item.open);
  const card = ({ item, i }: (typeof items)[number]) => (
    <CountItemCard key={`${photo.photoPath}-${i}`} no={i + 1} item={item} photo={photo} url={url} types={types}
      onAnswer={(typeId) => act(() => backend.answerCountItem(photo.photoPath, i, typeId))} />
  );
  return (
    <Page footer={
      <>
        {failed && <Notice tone="error" text={failed} />}
        <Button label="Tamam" icon="check" onPress={() => router.back()} />
        <Button kind="plain" label="Yeniden çek" icon="camera-retake-outline"
          onPress={() => router.navigate({ pathname: '/count/camera', params: { place: id } })} />
      </>
    }>
      <Stack.Screen options={{ title: place.name }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Fotoğrafı büyüt" onPress={() => setLarge(true)}>
        <NumberedPhoto photo={{ uri: url ?? '', width: photo.width, height: photo.height }}
          marks={items.map(({ item, i }) => ({ key: String(i), no: i + 1, box: item.box, waiting: item.open }))} />
      </Pressable>
      <T v="small" tint={color.quiet}>
        {`${when(photo.at)} çekildi. Numarasız kalan alet varsa daha yakından yeniden çek.`}
      </T>
      {asked.length > 0 && <T v="heading">Bunlardan emin olunamadı</T>}
      {asked.map(card)}
      {rest.length > 0 && <T v="heading">Bulunanlar</T>}
      {rest.map(card)}
      {photo.items.length === 0 && (
        <Notice text="Fotoğrafta alet bulunamadı. Işığı aç, biraz yaklaş ve yeniden çek." />
      )}

      <View style={{ gap: space.m, marginTop: space.l }}>
        <Field label="Yerin adı" value={name ?? place.name} onChangeText={setName} maxLength={40} />
        {name !== null && name.trim() !== place.name && (
          <Button kind="plain" label="Adı kaydet" busy={busy}
            onPress={() => act(() => backend.saveCountPlace(name, id), () => setName(null))} />
        )}
        {asking ? (
          <>
            <T>Bu yer sonraki sayımlarda da sorulmaz. Fotoğrafı bu sayımdan çıkar.</T>
            <Button kind="danger" label="Evet, yeri kaldır" busy={busy}
              onPress={() => act(() => backend.removeCountPlace(id), () => router.back())} />
            <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setAsking(false)} />
          </>
        ) : <Button kind="danger" label="Bu yeri kaldır" onPress={() => setAsking(true)} />}
      </View>
      {large && (
        <PhotoViewer path={photo.photoPath} caption={`${place.name}, ${when(photo.at)}`}
          onClose={() => setLarge(false)} />
      )}
    </Page>
  );
}
