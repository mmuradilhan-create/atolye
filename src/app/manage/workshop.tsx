import { useState } from 'react';

import { Button, Card, Field, Notice, Page } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { useMe, useSession } from '@/state/session';
import { space } from '@/theme';

/** Yalnızca atölye sahibi açabilir. */
export default function Workshop() {
  const current = useMe().workshop;
  const { refresh } = useSession();
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'done' | 'error'; text: string } | null>(null);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await backend.renameWorkshop(name);
      setMessage({ tone: 'done', text: 'Atölyenin adı değişti.' });
      void refresh();
    } catch (e) {
      setMessage({ tone: 'error', text: toAppError(e).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page>
      <Card style={{ gap: space.m }}>
        <Field label="Atölyenin adı" value={name} onChangeText={setName} maxLength={80} />
        {message && <Notice {...message} />}
        <Button label="Adı kaydet" busy={busy} onPress={save}
          disabled={name.trim().length < 2 || name.trim() === current} />
      </Card>
    </Page>
  );
}
