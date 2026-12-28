import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ToolPhoto } from '@/components/tool-photo';
import { URGENCY } from '@/components/unit-row';
import { Button, Card, Empty, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { remaining, when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { fullName, isLoaned } from '@/lib/tools';
import type { EventKind, ToolEvent } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

const EVENT: Record<EventKind, string> = {
  added: 'Listeye eklendi', taken: 'Alındı', returned: 'Geri bırakıldı', extended: 'Süre uzatıldı',
  transferred: 'Devralındı', lost: 'Kayıp bildirildi', broken: 'Bozuk bildirildi',
  restored: 'Yeniden kullanıma açıldı', removed: 'Listeden kaldırıldı',
};

export default function Tool() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { units, types, loading, refresh } = useTools();
  const unit = units.find((u) => u.toolId === id);
  const [events, setEvents] = useState<ToolEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setEvents(await backend.events(id));
    } catch (e) {
      setError(toAppError(e).message);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  if (!unit) {
    return <Page>{loading ? <Loading /> : <Empty icon="toolbox-outline" title="Alet listede yok"
      text="Kaldırılmış veya başka bir kayıtla birleştirilmiş olabilir." />}</Page>;
  }

  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await Promise.all([refresh(), load()]);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const manager = me.role === 'manager';
  const loan = isLoaned(unit) ? unit : null;
  const left = loan && remaining(loan.dueAt);
  const canAct = loan && (loan.holderId === me.id || manager);
  const problem = unit.status === 'lost' || unit.status === 'broken';
  const many = (types.find((t) => t.typeId === unit.typeId)?.units.length ?? 1) > 1;
  const report = (status: 'lost' | 'broken') =>
    router.push({ pathname: '/tool/report', params: { id: unit.toolId, status } });

  return (
    <Page>
      <ToolPhoto path={unit.photoPath} category={unit.category} wide label={fullName(unit)} />
      <View style={{ gap: 2 }}>
        <T v="title">{fullName(unit)}</T>
        <T tint={color.quiet}>{many ? `${unit.category}, numara ${unit.unitNo}` : unit.category}</T>
      </View>
      {error && <Notice tone="error" text={error} />}
      <Card style={{ gap: space.xs }}>
        {loan && left ? (
          <>
            <T v="strong">{loan.holderId === me.id ? 'Sende' : loan.holderName}</T>
            <T tint={URGENCY[left.urgency]}>{`${left.text}, dönüş ${when(loan.dueAt)}`}</T>
            <T v="small" tint={color.quiet}>{`Alındı: ${when(loan.takenAt)}`}</T>
          </>
        ) : (
          <T v="strong" tint={unit.status === 'lost' ? color.red
            : unit.status === 'broken' ? color.amber : color.green}>
            {unit.status === 'lost' ? 'Kayıp' : unit.status === 'broken' ? 'Bozuk' : 'Atölyede'}
          </T>
        )}
      </Card>

      {canAct && (
        <View style={styles.pair}>
          <Button kind="primary" style={{ flex: 1 }}
            label={loan.holderId === me.id ? 'Bırak' : 'Geri alındı'}
            onPress={() => router.push({ pathname: '/return', params: { loan: loan.loanId } })} />
          <Button kind="plain" label="Süreyi uzat" style={{ flex: 1 }}
            onPress={() => router.push({ pathname: '/tool/extend', params: { id: unit.toolId } })} />
        </View>
      )}
      {!problem && (!loan || canAct) && (
        <View style={styles.pair}>
          <Button kind="danger" label="Kayıp" style={{ flex: 1 }} onPress={() => report('lost')} />
          <Button kind="danger" label="Bozuk" style={{ flex: 1 }} onPress={() => report('broken')} />
        </View>
      )}
      {problem && manager && (
        <Button label={unit.status === 'lost' ? 'Bulundu, kullanıma aç' : 'Onarıldı, kullanıma aç'}
          busy={busy} onPress={() => act(() => backend.restore(unit.toolId))} />
      )}
      {manager && (
        <Button kind="plain" icon="pencil-outline" label="Kaydı düzenle"
          onPress={() => router.push({ pathname: '/manage/type', params: { id: unit.toolId } })} />
      )}

      <T v="heading" style={{ marginTop: space.s }}>Geçmiş</T>
      {!events && !error && <Loading />}
      {events?.map((e) => (
        <View key={e.id} style={styles.event}>
          <ToolPhoto path={e.photoPath} category={unit.category} size={48} />
          <View style={{ flex: 1 }}>
            <T v="strong">{EVENT[e.kind]}</T>
            <T v="small" tint={color.quiet}>{`${e.actorName}, ${when(e.createdAt)}`}</T>
            {e.dueAt && <T v="small" tint={color.quiet}>{`Dönüş: ${when(e.dueAt)}`}</T>}
            {e.note && (
              <T v="small">{e.kind === 'transferred' ? `Önceki kişi: ${e.note}` : e.note}</T>
            )}
          </View>
        </View>
      ))}
    </Page>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.s },
  event: { flexDirection: 'row', gap: space.m, alignItems: 'flex-start' },
});
