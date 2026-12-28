import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { DueChoice } from '@/components/due-choice';
import { Button, Empty, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { fullName } from '@/lib/tools';
import { useTools } from '@/state/tools';
import { color } from '@/theme';

export default function Extend() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { out, refresh } = useTools();
  const loan = out.find((u) => u.toolId === id);
  const [due, setDue] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loan) {
    return <Page><Empty icon="check-circle-outline" title="Bu alet artık dışarıda değil"
      text="Uzatılacak bir süre yok." /></Page>;
  }
  const submit = async () => {
    if (!due) return;
    setBusy(true);
    setError(null);
    try {
      await backend.extend(loan.loanId, due);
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
        <Button label="Süreyi uzat" busy={busy} disabled={!due} onPress={submit} />
      </>
    }>
      <T tint={color.quiet}>{`${fullName(loan)}. Şu anki dönüş: ${when(loan.dueAt)}`}</T>
      <DueChoice value={due} onChange={setDue} />
    </Page>
  );
}
