import { useState } from 'react';
import { Alert, Share, View } from 'react-native';

import { Button, Card, Choice, Field, Notice, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { dayName } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { toolList } from '@/lib/tool-list';
import { foldText, loaned } from '@/lib/tools';
import { useMe, useSession } from '@/state/session';
import { useTools } from '@/state/tools';
import { space } from '@/theme';

/** Atölyeyi 30 gün sonraya işaretler ya da hemen siler. people: sahip dışındaki hesap sayısı. */
export function DeleteWorkshop({ deleteAt, people, onChange }: {
  deleteAt: Date | null; people: number; onChange: () => Promise<unknown>;
}) {
  const { workshop } = useMe();
  const { signOut } = useSession();
  const { units } = useTools();
  const [open, setOpen] = useState(false);
  const [chosenNow, setNow] = useState(false);
  // Günü belliyse geriye tek seçenek kalır: beklememek.
  const now = chosenNow || !!deleteAt;
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const schedule = (on: boolean) => act(async () => {
    await backend.scheduleWorkshopDeletion(on);
    setOpen(false);
    await onChange();
  });
  const remove = () => act(async () => {
    await backend.deleteWorkshop(name);
    await signOut();
    Alert.alert('Atölye silindi', 'Hesabın da silindi.');
  });
  const share = () => Share.share({ message: `${workshop} alet listesi:\n${toolList(units)}` })
    .catch(() => undefined);

  if (!open && !deleteAt) {
    return <Button kind="danger" icon="delete-outline" label="Atölyeyi sil" onPress={() => setOpen(true)} />;
  }
  const out = loaned(units).length;
  return (
    <Card style={{ gap: space.m }}>
      <T v="heading">Atölyeyi sil</T>
      {deleteAt && (
        <Notice tone="error" action={busy ? undefined : 'Silmekten vazgeç'} onAction={() => schedule(false)}
          text={`Atölye ${dayName(deleteAt)} silinecek. O güne kadar uygulama her zamanki gibi çalışır.`} />
      )}
      {open ? (
        <>
          <T>
            {`Aletler, geçmiş ve fotoğraflar silinir. ${people > 0
              ? `Senin hesabın ve ekipteki ${people} kişinin hesabı da silinir.` : 'Hesabın da silinir.'}`}
          </T>
          {out > 0 && <T>{`Şu an ${out} alet dışarıda. Silmeden önce geri topla.`}</T>}
          {units.length > 0 && (
            <Button kind="plain" icon="share-variant" label="Alet listesini kendine gönder" onPress={share} />
          )}
          {!deleteAt && (
            <View style={{ gap: space.s }} accessibilityRole="radiogroup">
              <Choice label="30 gün sonra sil" detail="O güne kadar vazgeçebilirsin"
                selected={!now} onPress={() => setNow(false)} />
              <Choice label="Hemen sil" detail="Geri alınamaz" selected={now} onPress={() => setNow(true)} />
            </View>
          )}
          {now && (
            <Field label={`Onaylamak için atölyenin adını yaz: ${workshop}`} value={name} onChangeText={setName}
              autoCorrect={false} maxLength={80} />
          )}
          {error && <Notice tone="error" text={error} />}
          <Button kind="danger" busy={busy} label={now ? 'Atölyeyi hemen sil' : 'Atölyeyi 30 gün sonra sil'}
            disabled={now && foldText(name) !== foldText(workshop)}
            onPress={now ? remove : () => schedule(true)} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setOpen(false)} />
        </>
      ) : (
        <>
          {error && <Notice tone="error" text={error} />}
          <Button kind="danger" label="Beklemeden sil" onPress={() => setOpen(true)} />
        </>
      )}
    </Card>
  );
}
