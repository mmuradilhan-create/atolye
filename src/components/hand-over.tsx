import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Choice, Notice, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { roleLabel } from '@/lib/roles';
import type { Ownership, Profile } from '@/lib/types';
import { space } from '@/theme';

/** Atölye sahipliğini ekipten birine önerir; o kişi kabul edince geçer. */
export function HandOver({ offer, team, onChange }: {
  offer: Ownership['offer'];
  /** Sahibin dışındaki açık hesaplar. */
  team: Profile[];
  onChange: () => Promise<unknown>;
}) {
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (userId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await backend.offerWorkshop(userId);
      setChoosing(false);
      setChosen(null);
      await onChange();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.m }}>
      <T v="heading">Atölyeyi devret</T>
      {offer ? (
        <>
          <Notice text={`${offer.name} kabul edince atölye onun olur. Kendi telefonunda Hesabım ekranını açması gerekir.`} />
          <T>{`Öneri ${when(offer.until)} zamanına kadar geçerli.`}</T>
        </>
      ) : (
        <T>
          {team.length > 0 ? 'Atölyenin sahibi seçtiğin kişi olur. Sen sorumlu olarak kalırsın.'
            : 'Devretmek için önce Kişiler ekranından ekibe kişi ekle.'}
        </T>
      )}
      {choosing && !offer && (
        <View style={{ gap: space.s }} accessibilityRole="radiogroup">
          {team.map((p) => (
            <Choice key={p.id} label={p.fullName} detail={roleLabel(p)} selected={chosen === p.id}
              onPress={() => setChosen(p.id)} />
          ))}
        </View>
      )}
      {error && <Notice tone="error" text={error} />}
      {offer ? (
        <Button kind="plain" label="Öneriyi geri al" busy={busy} onPress={() => send(null)} />
      ) : choosing ? (
        <>
          <Button label="Devretmeyi öner" busy={busy} disabled={!chosen} onPress={() => send(chosen)} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setChoosing(false)} />
        </>
      ) : team.length > 0 && (
        <Button kind="plain" icon="account-switch-outline" label="Kişi seç" onPress={() => setChoosing(true)} />
      )}
    </Card>
  );
}
