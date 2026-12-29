import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ToolPhoto } from '@/components/tool-photo';
import { ToolRow } from '@/components/tool-row';
import { Button, Card, Chip, Icon, Loading, Notice, Page, T, type IconName } from '@/components/ui';
import { backend } from '@/lib/backend';
import {
  countDue, newPlaceName, nextCount, PLACE_KINDS, type CountPhoto, type CountPlace, type LastCount, type OpenCount,
} from '@/lib/count';
import { dayName, when } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { ToolUnit } from '@/lib/types';
import { countError, retryCountPhoto, useCount, type CountJob } from '@/state/count';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

/** Bundan eski yarım sayımın fotoğrafları bugünü göstermez. */
const STALE_DAYS = 7;
const DAY = 24 * 3_600_000;
const KIND_ICONS: Record<(typeof PLACE_KINDS)[number], IconName> = {
  Pano: 'view-grid-outline', Dolap: 'wardrobe-outline', Çekmece: 'archive-outline', Raf: 'bookshelf',
};

const shoot = (placeId: string) =>
  router.navigate({ pathname: '/count/camera', params: { place: placeId } });

export default function CountHome() {
  const { data, open, error, jobs, reload, change } = useCount();
  const { units, loading } = useTools();
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const act = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name);
    setFailed(null);
    try {
      await change(work);
    } catch (e) {
      setFailed(countError(e));
    }
    setBusy(null);
  };
  const add = (kind: string) => act(kind, async () =>
    shoot(await backend.saveCountPlace(newPlaceName(kind, data?.places ?? []))));

  const left = data?.places.filter((p) => !open?.photos.some((f) => f.placeId === p.placeId)
    && !jobs.some((j) => j.placeId === p.placeId)) ?? [];
  const next = left[0];
  const due = !data || countDue(data);
  const explain = <Explain first={!data?.last} empty={!loading && units.length === 0} />;
  const footer = !data ? null : !open ? (
    <Button icon="camera" label="Sayıma başla" busy={busy === 'start'} disabled={units.length === 0}
      onPress={() => act('start', () => backend.startCount())} />
  ) : (
    <>
      {next && <Button icon="camera" label={`Fotoğraf çek: ${next.name}`} onPress={() => shoot(next.placeId)} />}
      {(open.photos.length > 0 || !next) && (
        <Button kind={next ? 'plain' : 'primary'} icon="clipboard-check-outline" label="Sonuca bak"
          disabled={open.photos.length === 0} onPress={() => router.navigate('/count/result')} />
      )}
    </>
  );

  return (
    <Page footer={footer && <>{failed && <Notice tone="error" text={failed} />}{footer}</>}>
      <Stack.Screen options={{ title: 'Sayım' }} />
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={reload} />}
      {!data && !error && <Loading />}
      {data && !open && (
        <>
          {/* Sayım yeni bittiyse önce sonucu, zamanı geldiyse önce nasıl çekileceği okunur. */}
          {due && explain}
          {data.last && <Last last={data.last} units={units} />}
          <Card style={{ gap: space.m }}>
            <T v="strong">Ne sıklıkla sayılsın?</T>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {[3, 12].map((m) => (
                <Chip key={m} label={m === 3 ? '3 ayda bir' : 'Yılda bir'} selected={m === data.months}
                  onPress={() => act('months', () => backend.setCountMonths(m))} />
              ))}
            </View>
            {data.last && (
              <T v="small" tint={color.quiet}>
                {`${due ? 'Sıradaki sayımın zamanı geldi' : 'Sıradaki sayım'}: ${
                  dayName(nextCount(data.last.finishedAt, data.months))}.`}
              </T>
            )}
          </Card>
          {!due && explain}
        </>
      )}
      {data && open && (
        <>
          <Progress open={open} total={data.places.length} busy={busy === 'cancel'}
            onCancel={() => act('cancel', () => backend.cancelCount(open.countId))} />
          {data.places.length > 0 && (
            <Card style={styles.list}>
              {data.places.map((p, i) => (
                <Place key={p.placeId} place={p} line={i > 0}
                  photo={open.photos.find((f) => f.placeId === p.placeId)}
                  job={jobs.find((j) => j.placeId === p.placeId)} />
              ))}
            </Card>
          )}
          <T v="heading" style={styles.heading}>Yer ekle</T>
          <T v="small" tint={color.quiet}>
            Bir fotoğrafa sığan kısım bir yerdir. Geniş panoyu ikiye böl, her çekmeceyi ayrı çek.
          </T>
          <View style={styles.kinds}>
            {PLACE_KINDS.map((kind) => (
              <Button key={kind} kind="plain" icon={KIND_ICONS[kind]} label={kind} style={styles.kind}
                busy={busy === kind} disabled={!!busy} onPress={() => add(kind)} />
            ))}
          </View>
        </>
      )}
    </Page>
  );
}

function Explain({ first, empty }: { first: boolean; empty: boolean }) {
  if (empty) return <Notice text="Listede henüz alet yok. Aletler alındıkça liste oluşur, sonra sayılır." />;
  return (
    <Card style={{ gap: space.m }}>
      {first && (
        <T>Pano, dolap ve çekmecelerin fotoğrafını çek. Listede olup hiçbirinde görünmeyen aletler çıkar.</T>
      )}
      <Tip icon="camera-outline" text="Aletler yerindeyken, mümkünse gün sonunda çek." />
      <Tip icon="archive-outline" text="Çekmeceleri aç. Üst üste duran ve kapalı kutudaki alet görünmez." />
      <Tip icon="magnify-plus-outline" text="Anahtar gibi ölçüsü küçük yazan aletleri ayrı ve yakından çek." />
      <Tip icon="account-arrow-right-outline" text="Şu an birinin üstünde olan aletler aranmaz." />
    </Card>
  );
}

function Tip({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.row}>
      <Icon name={icon} size={24} tint={color.green} />
      <T style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

function Last({ last, units }: { last: LastCount; units: ToolUnit[] }) {
  const missing = last.expected - last.seen;
  return (
    <>
      <T v="heading" style={styles.heading}>{`Son sayım, ${dayName(last.finishedAt)}`}</T>
      <Notice tone={missing > 0 ? 'info' : 'done'}
        text={missing > 0 ? `${last.expected} alet arandı, ${last.seen} alet görüldü.`
          : `${last.expected} aletin hepsi görüldü.`} />
      {last.unseen.length > 0 && (
        <Card style={styles.list}>
          {last.unseen.map((u, i) => {
            const same = units.filter((x) => x.typeId === u.typeId);
            const unit = same[0];
            // Aynı aletlerin biri dışarıda, öteki atölyedeyse görülmeyenin hangisi olduğu söylenemez.
            const now = same.every((x) => x.status === unit?.status) && unit ? `. Şimdi ${STATUS[unit.status]}` : '';
            const text = `${u.units > 1 ? `${u.units} tane ` : ''}${u.unsure ? 'emin olunamadı' : 'görülmedi'}`;
            const title = fullName(u);
            return unit ? (
              <ToolRow key={u.typeId} tool={unit} title={title} line={i > 0} tint={color.amber}
                detail={`${text[0].toLocaleUpperCase('tr')}${text.slice(1)}${now}`}
                onPress={() => router.navigate({ pathname: '/tool/[id]', params: { id: unit.toolId } })} />
            ) : (
              <View key={u.typeId} style={[styles.row, styles.gone, i > 0 && styles.line]}>
                <T style={{ flex: 1 }} tint={color.quiet}>{`${title}: ${text}, sonra listeden kaldırıldı`}</T>
              </View>
            );
          })}
        </Card>
      )}
    </>
  );
}

const STATUS = {
  available: 'atölyede görünüyor', out: 'dışarıda', lost: 'kayıp', broken: 'bozuk',
} satisfies Record<ToolUnit['status'], string>;

/** Süren sayımın özeti. Eskiyse ya da yanlışlıkla başladıysa silinebilir. */
function Progress({ open, total, busy, onCancel }: {
  open: OpenCount; total: number; busy: boolean; onCancel: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [now] = useState(() => Date.now());
  const stale = now - open.startedAt.getTime() > STALE_DAYS * DAY;
  return (
    <Card style={{ gap: space.m }}>
      <View>
        <T v="heading">
          {total === 0 ? 'Önce bir yer ekle' : open.photos.length === 0 ? `${total} yer çekilecek`
            : `${total} yerin ${open.photos.length} tanesi çekildi`}
        </T>
        <T v="small" tint={color.quiet}>
          {`${open.startedBy} başlattı, ${when(open.startedAt)}. Ara verebilirsin, kaldığın yerden sürer.`}
        </T>
      </View>
      {stale && <T tint={color.amber}>Bu sayım eskidi. Aletler yer değiştirmiş olabilir, baştan başlamak daha doğru.</T>}
      {asking ? (
        <View style={{ gap: space.s }}>
          <T>Bu sayımın fotoğrafları sonuçtan çıkar. Yerler kalır.</T>
          <Button kind="danger" label="Evet, sayımı sil" busy={busy} onPress={onCancel} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setAsking(false)} />
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setAsking(true)} style={styles.cancel}>
          <T v="small" tint={color.quiet} style={{ fontWeight: '700' }}>Bu sayımı sil</T>
        </Pressable>
      )}
    </Card>
  );
}

function Place({ place, photo, job, line }: {
  place: CountPlace; photo?: CountPhoto; job?: CountJob; line: boolean;
}) {
  const asked = photo?.items.filter((i) => i.open).length ?? 0;
  const failed = job?.state === 'failed';
  const text = failed ? `${job.error} Yeniden denemek için dokun.`
    : job ? 'Fotoğrafa bakılıyor'
    : !photo ? 'Çekilmedi'
    : photo.items.length === 0 ? 'Fotoğrafta alet bulunamadı'
    : `${photo.items.length} alet bulundu${asked ? `, ${asked} tanesi sana soruluyor` : ''}`;
  const tint = failed ? color.red : photo && !job ? (asked || !photo.items.length ? color.amber : color.green) : color.quiet;
  const icon: IconName = failed ? 'refresh' : !photo ? 'camera-outline'
    : asked ? 'help-circle' : photo.items.length === 0 ? 'alert-circle-outline' : 'check-circle';
  const press = () => (failed ? retryCountPhoto(job)
    : photo ? router.navigate({ pathname: '/count/place', params: { id: place.placeId } })
    : shoot(place.placeId));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${place.name}, ${text}`}
      disabled={!!job && !failed} onPress={press}
      style={({ pressed }) => [styles.row, styles.place, line && styles.line, pressed && { opacity: 0.7 }]}>
      <ToolPhoto uri={job?.raw.uri} path={place.photoPath} size={56} />
      <View style={{ flex: 1 }}>
        <T v="strong">{place.name}</T>
        <T v="small" tint={tint}>{text}</T>
      </View>
      {job && !failed ? <ActivityIndicator color={color.green} /> : <Icon name={icon} size={26} tint={tint} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: space.s },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  list: { paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  place: { minHeight: 72, paddingVertical: space.s },
  gone: { minHeight: 48, paddingVertical: space.s },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  kind: { flexGrow: 1, flexBasis: '45%' },
  cancel: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
