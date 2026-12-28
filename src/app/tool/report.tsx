import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { fullName } from '@/lib/tools';
import { useTools } from '@/state/tools';

export default function Report() {
  const { id, status } = useLocalSearchParams<{ id: string; status: 'lost' | 'broken' }>();
  const { units, refresh } = useTools();
  const unit = units.find((u) => u.toolId === id);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const word = status === 'lost' ? 'kayıp' : 'bozuk';

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.report(id, status, note);
      await refresh();
      router.back();
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  return (
    <Page footer={
      <>
        {error && <Notice tone="error" text={error} />}
        <Button kind="danger" label={status === 'lost' ? 'Kayıp olarak bildir' : 'Bozuk olarak bildir'}
          busy={busy} onPress={submit} />
      </>
    }>
      <T v="heading">{unit ? fullName(unit) : 'Alet'}</T>
      <T>{`Alet ${word} görünecek ve sorumlunun listesine düşecek.${unit?.loanId ? ' Ödünç kaydı kapanacak.' : ''}`}</T>
      <Field label="Not (isteğe bağlı)" multiline maxLength={500} value={note} onChangeText={setNote}
        placeholder={status === 'lost' ? 'En son nerede gördün?' : 'Ne oldu?'} />
    </Page>
  );
}
