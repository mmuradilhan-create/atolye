import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { DeleteWorkshop } from '@/components/delete-workshop';
import { HandOver } from '@/components/hand-over';
import { Button, Card, Field, Loading, Notice, Page } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import type { Ownership, Profile } from '@/lib/types';
import { useMe, useSession } from '@/state/session';
import { space } from '@/theme';

/** Yalnızca atölye sahibi açabilir. */
export default function Workshop() {
  const { id, workshop: current } = useMe();
  const { refresh } = useSession();
  const [name, setName] = useState(current);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'done' | 'error'; text: string } | null>(null);
  const [ownership, setOwnership] = useState<Ownership | null>(null);
  const [team, setTeam] = useState<Profile[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, people] = await Promise.all([backend.ownership(), backend.people()]);
      // Önerilen kişi devraldıysa bu ekran artık onundur; yetki yeniden okununca kapanır.
      if (o.owner.id !== id) return refresh();
      setOwnership(o);
      setTeam(people.filter((p) => p.active && p.id !== id));
      setError(null);
    } catch (e) {
      setError(toAppError(e).message);
    }
  }, [id, refresh]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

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
      {error ? <Notice tone="error" text={error} action="Tekrar dene" onAction={load} />
        : !ownership ? <Loading /> : (
          <>
            <HandOver offer={ownership.offer} team={team} onChange={load} />
            <DeleteWorkshop deleteAt={ownership.deleteAt} people={team.length} onChange={load} />
          </>
        )}
    </Page>
  );
}
