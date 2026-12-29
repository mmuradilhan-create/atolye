import { router, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DraftCard } from '@/components/draft-card';
import { NumberedPhoto } from '@/components/numbered-photo';
import { Button, Empty, Loading, Notice, Page, T } from '@/components/ui';
import type { RawPhoto } from '@/lib/photo';
import { planItems, type PlannedItem } from '@/lib/plan';
import { fullName } from '@/lib/tools';
import { useDraft } from '@/state/draft';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { space } from '@/theme';

/** Tanıma genelde 5 saniye sürer; bu kadar uzarsa elle ekleme önerilir. */
const SLOW_MS = 10_000;

export default function Review() {
  const { photo } = useDraft();
  if (!photo) {
    return (
      <Page footer={<Button label="Fotoğraf çek" icon="camera"
        onPress={() => router.replace('/take/camera')} />}>
        <Empty icon="camera" title="Önce fotoğraf çek" text="Aldığın aletler fotoğrafla kaydedilir." />
      </Page>
    );
  }
  return <Items key={photo.uri} photo={photo} />;
}

function Items({ photo }: { photo: RawPhoto }) {
  const me = useMe();
  const { types, loading, refresh } = useTools();
  const { status, error, items, removed, retry, skip, add, undo } = useDraft();
  const [editing, setEditing] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  /** Üstte duracak kartlar. round artınca sayfa baştan açılır; soru en üste, fotoğraf alta geçer. */
  const [top, setTop] = useState<{ keys: string[]; round: number } | null>(null);
  const [leave, setLeave] = useState<{ go: () => void } | null>(null);

  const planned = planItems(items, types, me.id);
  const waiting = planned.filter((p) => !p.selected);
  const bringUp = (round: number) => setTop({ keys: waiting.map((p) => p.item.key), round });
  // Cevap bekleyenler başta öne alınır; cevap verdikçe kartlar yer değiştirmesin.
  if (status === 'ready' && !top) bringUp(0);
  const isTop = (p: PlannedItem) => !!top?.keys.includes(p.item.key);
  const shown = [...planned.filter(isTop), ...planned.filter((p) => !isTop(p))];

  // Liste hiç gelmediyse kayıtlı alet yeni sanılır.
  useEffect(() => { if (loading) void refresh(); }, [loading, refresh]);

  useEffect(() => {
    if (status !== 'working') return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [status]);

  // Kenardan kaydırınca yanlışlıkla çıkılıyor; onaysız çıkılırsa bütün liste gider.
  usePreventRemove(items.length > 0 && !leave, ({ repeat }) => setLeave({ go: repeat }));

  const showWaiting = () => {
    bringUp((top?.round ?? 0) + 1);
    if (waiting[0].nameMissing) setEditing(waiting[0].item.key);
  };
  const marks = planned.flatMap(({ item: { key, box }, selected }) =>
    (box ? [{ key, box, waiting: !selected }] : [])).map((m, i) => ({ ...m, no: i + 1 }));
  const picture = <NumberedPhoto photo={photo} marks={marks} />;
  const addButton = (
    <Button kind={error?.retry ? 'plain' : 'primary'} icon="plus" label="Alet ekle"
      style={{ flex: 1 }} onPress={() => setEditing(add())} />
  );
  const retake = (
    <Button kind="plain" icon="camera-retake-outline" label="Yeniden çek" style={{ flex: 1 }}
      onPress={() => router.navigate('/take/camera')} />
  );

  return (
    <Page key={top?.round ?? 0} keyboardGap={240} footer={leave ? (
      <>
        <Notice text="Aletler henüz kaydedilmedi. Çıkarsan bu liste silinir." />
        <View style={styles.pair}>
          <Button kind="danger" label="Çık" style={{ flex: 1 }} onPress={leave.go} />
          <Button label="Burada kal" style={{ flex: 1 }} onPress={() => setLeave(null)} />
        </View>
      </>
    ) : status !== 'ready' ? (
      <>
        {slow && <Button kind="plain" icon="plus" label="Beklemeden elle ekle"
          onPress={() => { skip(); setEditing(add()); }} />}
        <View style={styles.pair}>{retake}</View>
      </>
    ) : (
      <>
        {removed && <Notice text={`${fullName(removed)} çıkarıldı.`} action="Geri al" onAction={undo} />}
        {items.length === 0 ? (
          <>
            {error?.retry && <Button icon="refresh" label="Tekrar dene"
              onPress={() => { setTop(null); retry(); }} />}
            <View style={styles.pair}>{addButton}{retake}</View>
          </>
        ) : waiting.length > 0 ? (
          <>
            <T v="small" style={{ textAlign: 'center' }}>{waiting.length > 1
              ? `${waiting.length} alet cevap bekliyor`
              : waiting[0].nameMissing ? 'Bir aletin adı yazılmadı'
              : `Cevap bekliyor: ${fullName(waiting[0].item)}`}</T>
            <Button kind="take" label={waiting[0].nameMissing ? 'Adını yaz' : 'Soruyu cevapla'}
              onPress={showWaiting} />
          </>
        ) : (
          <Button kind="take" label={`Devam (${items.length} alet)`} disabled={loading}
            onPress={() => router.navigate('/take/due')} />
        )}
      </>
    )}>
      {!top?.round && picture}
      {status !== 'ready' ? (
        <Loading text={slow ? 'Biraz uzadı, hâlâ bakılıyor' : 'Aletler tanınıyor, birkaç saniye sürer'} />
      ) : (
        <>
          {error && items.length === 0 && <Notice text={error.text} />}
          {items.length > 0 && (
            <View style={styles.missed}>
              <T v="small" style={{ flex: 1 }}>
                {marks.length > 0 ? 'Numarasız alet kaldıysa ekle.' : 'Eksik alet varsa ekle.'}
              </T>
              <Button kind="plain" icon="plus" label="Alet ekle" onPress={() => setEditing(add())} />
            </View>
          )}
          {shown.map((p) => (
            <DraftCard key={p.item.key} planned={p} types={types} editing={editing === p.item.key}
              no={marks.find((m) => m.key === p.item.key)?.no} onEdit={(on) => setEditing(on ? p.item.key : null)} />
          ))}
          {items.length > 0 && <View style={styles.pair}>{retake}</View>}
        </>
      )}
      {!!top?.round && picture}
    </Page>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.s },
  missed: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
