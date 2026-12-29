import { router } from 'expo-router';
import { useState } from 'react';

import { DueChoice } from '@/components/due-choice';
import { SlowNote } from '@/components/slow-note';
import { Button, Notice, Page, T } from '@/components/ui';
import { shownName } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { planItems } from '@/lib/plan';
import { useDraft } from '@/state/draft';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color } from '@/theme';

export default function Due() {
  const me = useMe();
  const { types, loading, refresh, reminders } = useTools();
  const { items, save } = useDraft();
  const [due, setDue] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const planned = planItems(items, types, me.id);
  // Liste gelmeden kaydedilirse kayıtlı alet yeni sanılır.
  const ready = !loading && planned.length > 0 && planned.every((p) => p.selected);

  const submit = async () => {
    if (!due) return;
    setBusy(true);
    setError(null);
    try {
      await save(planned, due);
      await refresh();
      router.dismissTo({
        pathname: '/',
        params: { done: `${planned.length} alet kaydedildi`, note: `Dönüş: ${when(due)}`, kind: 'take' },
      });
    } catch (e) {
      const failure = toAppError(e);
      setError(failure.code === 'offline'
        ? 'Kayıt bitmedi. İnternetini kontrol edip yeniden bas.'
        : failure.message);
      // Bu arada başkası almış olabilir; önceki ekran güncel listeyle yeniden sorsun.
      await refresh();
      setBusy(false);
    }
  };

  return (
    <Page footer={
      <>
        {error && <Notice tone="error" text={error} />}
        {busy && <SlowNote />}
        {!ready && !busy && (
          <Button kind="plain" label="Aletlere dön" onPress={() => router.back()} />
        )}
        <Button kind="take" label="Kaydet" icon="check" busy={busy} disabled={!due || !ready}
          onPress={submit} />
      </>
    }>
      {/* Aletler az önce kontrol edildi; uzun liste seçenekleri aşağı itmesin. */}
      <T tint={color.quiet} numberOfLines={2}>
        {items.length > 1 && <T style={{ fontWeight: '700' }}>{`${items.length} alet: `}</T>}
        {items.map(shownName).join(', ')}
      </T>
      <DueChoice value={due} onChange={setDue} />
      {!backend.demo && reminders === 'on' && (
        <T v="small" tint={color.quiet}>Zamanı gelince telefonun hatırlatır.</T>
      )}
    </Page>
  );
}
