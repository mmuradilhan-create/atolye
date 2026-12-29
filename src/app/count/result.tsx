import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ToolPhoto } from '@/components/tool-photo';
import { ToolRow } from '@/components/tool-row';
import { Button, Card, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import {
  countResult, toUnseen, unitToReport, type CountExtra, type CountGroup, type CountLine,
} from '@/lib/count';
import { fullName } from '@/lib/tools';
import { countError, useCount } from '@/state/count';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';
import { CONSUMABLE } from '../../../supabase/functions/_shared/categories';

export default function CountResultScreen() {
  const { data, open, error, jobs, change } = useCount();
  const { units, loading, refresh } = useTools();
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Bu arada alınan alet "görülmedi" çıkmasın.
  useEffect(() => { void refresh(); }, [refresh]);

  if (!data || !open || loading) {
    return (
      <Page footer={data && !open && <Button label="Sayım ekranına dön" onPress={() => router.back()} />}>
        <Stack.Screen options={{ title: 'Sayım sonucu' }} />
        {error ? <Notice tone="error" text={error} />
          : data && !open ? <Notice text="Süren sayım yok." /> : <Loading />}
      </Page>
    );
  }

  const act = async (name: string, work: () => Promise<unknown>, then?: () => void) => {
    setBusy(name);
    setFailed(null);
    try {
      await change(work);
      await refresh();
      then?.();
    } catch (e) {
      setFailed(countError(e));
    }
    setBusy(null);
  };
  const result = countResult(units, open);
  const before = new Set(data.last?.unseen.filter((u) => !u.unsure).map((u) => u.typeId));
  const left = data.places.filter((p) => !open.photos.some((f) => f.placeId === p.placeId));
  const missing = result.expected - result.seen;

  const finish = () => act('finish', () => backend.finishCount(open.countId, {
    expected: result.expected, seen: result.seen, unseen: toUnseen(result),
  }), () => router.dismissTo('/count'));

  const line = (l: CountLine, divided: boolean) => {
    const { type } = l;
    const consumable = CONSUMABLE.includes(type.category);
    const unit = unitToReport(type, open.moved);
    return (
      <Missing key={type.typeId} line={l} divided={divided} again={before.has(type.typeId)} busy={busy === type.typeId}
        disabled={!!busy} consumable={consumable}
        onHere={() => act(type.typeId, () => backend.setCountByHand(
          open.countId, type.typeId, (open.byHand[type.typeId] ?? 0) + 1))}
        onGone={!unit ? undefined : consumable
          ? () => act(type.typeId, () => backend.finish(unit.toolId))
          : () => router.navigate({ pathname: '/tool/report', params: { id: unit.toolId, status: 'lost' } })} />
    );
  };

  return (
    <Page footer={
      <>
        {failed && <Notice tone="error" text={failed} />}
        {asking ? (
          <>
            <T style={{ textAlign: 'center' }}>
              {`Bulunamayan ${missing} alet sonuca yazılır, kayıp sayılmaz. Biten sayıma fotoğraf eklenemez.`}
            </T>
            <Button label="Evet, bitir" icon="check" busy={busy === 'finish'} onPress={finish} />
            <Button kind="plain" label="Vazgeç" disabled={!!busy} onPress={() => setAsking(false)} />
          </>
        ) : (
          <Button label="Sayımı bitir" icon="check" busy={busy === 'finish'}
            disabled={open.photos.length === 0 || jobs.length > 0}
            onPress={missing > 0 ? () => setAsking(true) : finish} />
        )}
      </>
    }>
      <Stack.Screen options={{ title: 'Sayım sonucu' }} />
      <Card style={styles.head}>
        <Icon name={missing ? 'magnify' : 'check-circle'} size={34} tint={missing ? color.amber : color.green} />
        <View style={{ flex: 1 }}>
          <T v="heading">{missing ? `${result.seen} alet görüldü` : 'Aletlerin hepsi görüldü'}</T>
          <T v="small" tint={color.quiet}>
            {`Atölyede ${result.expected} alet olmalı.${
              result.out ? ` Dışarıdaki ${result.out} alet aranmadı.` : ''}`}
          </T>
        </View>
      </Card>
      {jobs.length > 0 && <Notice text={`${jobs.length} fotoğrafın sonucu henüz gelmedi.`} />}
      {left.length > 0 && (
        <Notice text={`Çekilmeyen yer: ${left.map((p) => p.name).join(', ')}. Oradaki aletler görülmemiş çıkar.`}
          action="Fotoğraf çek"
          onAction={() => router.navigate({ pathname: '/count/camera', params: { place: left[0].placeId } })} />
      )}

      {result.unseen.length > 0 && (
        <>
          <T v="heading" style={styles.heading}>Görülmedi</T>
          <T v="small" tint={color.quiet}>Başka yerde duruyor ya da üstü örtülü olabilir. Önce yerine bak.</T>
          <Card style={styles.list}>{result.unseen.map((l, i) => line(l, i > 0))}</Card>
        </>
      )}
      {result.groups.length > 0 && <T v="heading" style={styles.heading}>Emin olunamadı</T>}
      {result.groups.map((g) => (
        <Card key={g.lines[0].type.typeId} style={styles.list}>
          <T style={styles.group}>{groupText(g)}</T>
          {g.lines.map((l) => line(l, true))}
        </Card>
      ))}

      {result.extras.length > 0 && (
        <>
          <T v="heading" style={styles.heading}>Kaydı yanlış olabilir</T>
          <Card style={styles.list}>
            {result.extras.map((e, i) => <Extra key={e.type.typeId} extra={e} line={i > 0} />)}
          </Card>
        </>
      )}
      {result.unlisted.length > 0 && (
        <T v="small" tint={color.quiet}>
          {`Fotoğraflarda olup listede olmayanlar: ${result.unlisted.join(', ')}.`}
        </T>
      )}
    </Page>
  );
}

/** Ölçüsü okunamayan aletlerde sayı tutuyorsa muhtemelen hepsi yerindedir; tutmuyorsa biri kesin yoktur. */
function groupText({ lines, doubts, missing }: CountGroup): string {
  const seen = lines.length === 1 ? `Buna benzeyen ${doubts} alet görüldü ama o olduğu kesin değil.`
    : doubts === 1 ? 'Bunlardan birine benzeyen 1 alet görüldü ama hangisi olduğu belli değil.'
    : `Bunlara benzeyen ${doubts} alet görüldü ama hangileri olduğu belli değil.`;
  return doubts < missing ? `${seen} En az ${missing - doubts} tanesi fotoğraflarda yok.`
    : `${seen} Yerine bakıp onayla.`;
}

function Missing({
  line: { type, expected, seen, missing }, divided, again, consumable, busy, disabled, onHere, onGone,
}: {
  line: CountLine; divided: boolean; again: boolean; consumable: boolean; busy: boolean; disabled: boolean;
  onHere: () => void; onGone?: () => void;
}) {
  return (
    <View style={[styles.missing, divided && styles.divided]}>
      <View style={styles.row}>
        <ToolPhoto path={type.photoPath} category={type.category} size={56} />
        <View style={{ flex: 1 }}>
          <T v="strong">{fullName(type)}</T>
          {expected > 1 && <T v="small" tint={color.quiet}>{`${expected} tane olmalı, ${seen} tane görüldü`}</T>}
          {again && (
            <T v="small" tint={color.red} style={{ fontWeight: '700' }}>Geçen sayımda da görülmemişti</T>
          )}
        </View>
      </View>
      <View style={styles.actions}>
        <Button kind="plain" icon="check" label={missing > 1 ? 'Biri yerinde' : 'Yerinde'}
          style={styles.action} busy={busy} disabled={disabled} onPress={onHere} />
        {onGone && (
          <Button kind={consumable ? 'plain' : 'danger'} label={consumable ? 'Bitti' : 'Kayıp bildir'}
            style={styles.action} disabled={disabled} onPress={onGone} />
        )}
      </View>
    </View>
  );
}

function Extra({ extra: { type, lost, out }, line }: { extra: CountExtra; line: boolean }) {
  const unit = lost ?? out!;
  return (
    <ToolRow tool={type} title={fullName(type)} line={line} tint={color.amber}
      detail={lost ? 'Kayıp yazıyor ama fotoğrafta var'
        : `${out!.holderName} üstünde yazıyor ama fotoğrafta var`}
      onPress={() => router.navigate({ pathname: '/tool/[id]', params: { id: unit.toolId } })} />
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: space.s },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  list: { paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  missing: { gap: space.s, paddingVertical: space.m },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  group: { paddingVertical: space.s },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  action: { flexGrow: 1, flexBasis: '45%', minWidth: 120 },
});
