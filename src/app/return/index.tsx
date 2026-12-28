import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, Choice, Empty, Page } from '@/components/ui';
import { remaining } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import { useTools } from '@/state/tools';

export default function Return() {
  // Sorumlu, başkasının üstündeki tek bir aleti ayrıntı ekranından geri alabilir.
  const { loan } = useLocalSearchParams<{ loan?: string }>();
  const { mine, out } = useTools();
  const list = loan ? out.filter((u) => u.loanId === loan) : mine;
  const [picked, setPicked] = useState<string[]>(loan ? [loan] : []);
  const chosen = list.filter((u) => picked.includes(u.loanId));
  const all = chosen.length === list.length;

  if (list.length === 0) {
    return <Page><Empty icon="check-circle-outline" title="Bırakılacak alet yok"
      text="Üstünde görünen bütün aletler geri bırakılmış." /></Page>;
  }
  return (
    <Page footer={
      <Button icon="camera" disabled={chosen.length === 0}
        label={chosen.length ? `Fotoğraf çek (${chosen.length} alet)` : 'Fotoğraf çek'}
        onPress={() => router.push({
          pathname: '/return/photo', params: { loans: chosen.map((u) => u.loanId).join(',') },
        })} />
    }>
      {list.length > 1 && (
        <Button kind="plain" label={all ? 'Seçimi temizle' : 'Hepsini seç'}
          onPress={() => setPicked(all ? [] : list.map((u) => u.loanId))} />
      )}
      {list.map((u) => (
        <Choice key={u.loanId} multiple label={fullName(u)}
          detail={loan ? u.holderName : remaining(u.dueAt).text}
          selected={picked.includes(u.loanId)}
          onPress={() => setPicked((p) =>
            p.includes(u.loanId) ? p.filter((x) => x !== u.loanId) : [...p, u.loanId])} />
      ))}
    </Page>
  );
}
