import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Camera } from '@/components/camera';
import { ToolPhoto } from '@/components/tool-photo';
import { Button, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { normalizePhoto, type RawPhoto } from '@/lib/photo';
import { fullName } from '@/lib/tools';
import { useTools } from '@/state/tools';

export default function ReturnPhoto() {
  const { loans = '' } = useLocalSearchParams<{ loans: string }>();
  const ids = loans.split(',').filter(Boolean);
  const { out, refresh } = useTools();
  const [photo, setPhoto] = useState<RawPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!photo) {
    return <Camera hint="Aletleri bıraktığın yerde çek" onPhoto={setPhoto} />;
  }

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const path = await backend.uploadPhoto(await normalizePhoto(photo));
      await backend.giveBack(ids, path);
      await refresh();
      router.dismissTo({ pathname: '/', params: { done: `${ids.length} alet geri bırakıldı.` } });
    } catch (e) {
      setError(toAppError(e).message);
      await refresh();
      setBusy(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Bırakmayı onayla' }} />
      <Page footer={
        <>
          {error && <Notice tone="error" text={error} />}
          <Button label="Bıraktım" icon="check" busy={busy} onPress={submit} />
          <Button kind="plain" label="Yeniden çek" disabled={busy} onPress={() => setPhoto(null)} />
        </>
      }>
        <ToolPhoto uri={photo.uri} wide label="Bıraktığın yerin fotoğrafı" />
        <T v="strong">
          {out.filter((u) => ids.includes(u.loanId)).map(fullName).join(', ')}
        </T>
      </Page>
    </>
  );
}
