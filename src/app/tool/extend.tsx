import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DueChoice } from '@/components/due-choice';
import { Button, Empty, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { dueError } from '@/lib/due-error';
import { fullName } from '@/lib/tools';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color } from '@/theme';

export default function Extend() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const navigation = useNavigation();
  const { out, refresh } = useTools();
  const loan = out.find((u) => u.toolId === id);
  // Açılıştaki dönüş: kaydedince liste yenilenir, ekran kapanırken seçenekler değişmesin.
  const [opened] = useState(loan?.dueAt);
  const [due, setDue] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loan) {
    return <Page><Empty icon="check-circle-outline" title="Bu alet artık dışarıda değil"
      text="Uzatılacak bir süre yok." /></Page>;
  }
  const current = opened ?? loan.dueAt;
  const submit = async () => {
    if (!due) return;
    setBusy(true);
    setError(null);
    try {
      await backend.extend(loan.loanId, due);
      await refresh();
      // Beklerken kendisi geri döndüyse bir ekran daha kapanmasın.
      if (navigation.isFocused()) router.back();
    } catch (e) {
      setError(dueError(e, due).message);
      await refresh();
      setBusy(false);
    }
  };
  // "Uzat" kısaltmamalı; geçmişte de uzatma diye görünür.
  const early = due !== null && due <= current;
  return (
    <Page footer={
      <>
        {early && <Notice text={`Alet zaten ${when(current)} için ayarlı. Daha ileri bir zaman seç.`} />}
        {error && <Notice tone="error" text={error} />}
        <Button label="Süreyi uzat" busy={busy} disabled={!due || early} onPress={submit} />
      </>
    }>
      <View style={{ gap: 2 }}>
        <T v="heading">{fullName(loan)}</T>
        <T tint={color.quiet}>
          {`${loan.holderId === me.id ? 'Şu' : `${loan.holderName}, şu`} anki dönüş: ${when(current)}`}
        </T>
      </View>
      <DueChoice value={due} onChange={setDue} after={current} />
    </Page>
  );
}
