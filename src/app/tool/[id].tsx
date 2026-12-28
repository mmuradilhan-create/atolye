import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PhotoViewer } from '@/components/photo-viewer';
import { ToolPhoto } from '@/components/tool-photo';
import { URGENCY } from '@/components/unit-row';
import {
  Button, Card, Empty, Icon, Loading, Notice, Page, T, type IconName,
} from '@/components/ui';
import { backend } from '@/lib/backend';
import { remaining, when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { fullName, isLoaned } from '@/lib/tools';
import type { EventKind, ToolEvent, ToolStatus } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, radius, space } from '@/theme';

/** Geçmiş satırı: "Ahmet Usta geri bıraktı". */
const EVENT: Record<EventKind, { verb: string; icon: IconName; tint: string }> = {
  added: { verb: 'listeye ekledi', icon: 'plus', tint: color.quiet },
  taken: { verb: 'aldı', icon: 'arrow-top-right', tint: color.ink },
  returned: { verb: 'geri bıraktı', icon: 'keyboard-return', tint: color.green },
  extended: { verb: 'süreyi uzattı', icon: 'clock-plus-outline', tint: color.quiet },
  transferred: { verb: 'devraldı', icon: 'swap-horizontal', tint: color.ink },
  lost: { verb: 'kayıp bildirdi', icon: 'alert-circle-outline', tint: color.red },
  broken: { verb: 'bozuk bildirdi', icon: 'wrench-outline', tint: color.amber },
  restored: { verb: 'yeniden kullanıma açtı', icon: 'check', tint: color.green },
  removed: { verb: 'listeden kaldırdı', icon: 'close', tint: color.quiet },
};
const STATUS: Record<Exclude<ToolStatus, 'out'>, { text: string; icon: IconName; tint: string }> = {
  available: { text: 'Atölyede', icon: 'check-circle-outline', tint: color.green },
  lost: { text: 'Kayıp', icon: 'alert-circle-outline', tint: color.red },
  broken: { text: 'Bozuk', icon: 'wrench-outline', tint: color.amber },
};
/** Geçmişte önce bu kadarı görünür; aranan çoğu zaman son birkaç kayıttadır. */
const RECENT = 8;
const PHOTO = 108;

const sentence = (e: ToolEvent) => `${e.actorName} ${EVENT[e.kind].verb}`;
const isTaking = (e: ToolEvent) => e.kind === 'taken' || e.kind === 'transferred';

/** Olaydan hemen önce alet başka birinin üstündeyse o kişi (sorumlu onun yerine işlem yapmış). */
function takenBy(events: ToolEvent[], index: number): string | null {
  const before = events.slice(index + 1).find((e) => e.kind !== 'extended');
  return before && isTaking(before) && before.actorName !== events[index].actorName
    ? before.actorName : null;
}

export default function Tool() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { units, types, loading, error: listError, refresh } = useTools();
  const unit = units.find((u) => u.toolId === id);
  const [events, setEvents] = useState<ToolEvent[] | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [photo, setPhoto] = useState<{ path: string; caption: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Aletin durumu değiştiyse geçmişine satır eklenmiştir; başkası değiştirse de yeniden okunur.
  const version = `${unit?.status} ${unit?.loanId} ${unit?.dueAt?.getTime()}`;
  useEffect(() => {
    let live = true;
    backend.events(id).then((list) => {
      if (!live) return;
      setEvents(list);
      setHistoryError(null);
    }, (e) => live && setHistoryError(toAppError(e).message));
    return () => { live = false; };
  }, [id, version, attempt]);

  if (!unit) {
    return (
      <Page>
        {loading ? <Loading />
          : listError ? <Notice tone="error" text={listError} action="Tekrar dene" onAction={refresh} />
            : <Empty icon="toolbox-outline" title="Alet listede yok"
              text="Kaldırılmış veya başka bir kayıtla birleştirilmiş olabilir." />}
      </Page>
    );
  }

  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.restore(unit.toolId);
      await refresh();
      setConfirming(false);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const manager = me.role === 'manager';
  const loan = isLoaned(unit) ? unit : null;
  const mine = loan?.holderId === me.id;
  const left = loan && remaining(loan.dueAt);
  const canAct = loan && (mine || manager);
  const problem = unit.status === 'lost' || unit.status === 'broken';
  const many = (types.find((t) => t.typeId === unit.typeId)?.units.length ?? 1) > 1;
  const report = (status: 'lost' | 'broken') =>
    router.navigate({ pathname: '/tool/report', params: { id: unit.toolId, status } });
  const enlarge = (path: string, caption: string) => setPhoto({ path, caption });

  const picture = unit.photoPath;
  const thumb = <ToolPhoto path={picture} category={unit.category} size={PHOTO} />;
  return (
    <Page>
      <View style={styles.head}>
        {picture ? (
          <PhotoButton label={fullName(unit)} onPress={() => enlarge(picture, fullName(unit))}>
            {thumb}
          </PhotoButton>
        ) : thumb}
        <View style={{ flex: 1, gap: 2 }}>
          <T v="title">{fullName(unit)}</T>
          <T tint={color.quiet}>{many ? `${unit.category}, numara ${unit.unitNo}` : unit.category}</T>
        </View>
      </View>
      {error && <Notice tone="error" text={error} />}
      <Card style={{ gap: space.m }}>
        {loan && left ? (
          <View style={{ gap: space.xs }}>
            {!mine && <T v="small" tint={color.quiet}>Şu an bu kişide</T>}
            <T v="heading">{mine ? 'Sende' : loan.holderName}</T>
            <T v="strong" tint={URGENCY[left.urgency]}>{left.text}</T>
            <T>{`Dönüş: ${when(loan.dueAt)}`}</T>
            <T v="small" tint={color.quiet}>{`Alındı: ${when(loan.takenAt)}`}</T>
          </View>
        ) : unit.status !== 'out' && (
          <>
            <View style={styles.status}>
              <Icon name={STATUS[unit.status].icon} tint={STATUS[unit.status].tint} />
              <T v="heading" tint={STATUS[unit.status].tint}>{STATUS[unit.status].text}</T>
            </View>
            {events ? <LastSeen events={events} status={unit.status} onPhoto={enlarge} />
              : !historyError && <Loading />}
          </>
        )}
        {loan && !canAct && (
          <T v="small" tint={color.quiet}>
            Aleti ondan aldıysan Al ile fotoğrafını çek, kayıt sana geçer.
          </T>
        )}
        {problem && !manager && (
          <T v="small" tint={color.quiet}>
            {`${unit.status === 'lost' ? 'Bulduysan' : 'Onarıldıysa'} sorumluya söyle, yeniden kullanıma o açar.`}
          </T>
        )}
      </Card>

      {canAct && (
        <View style={styles.pair}>
          <Button kind="primary" style={{ flex: 1 }} label={mine ? 'Bırak' : 'Geri alındı'}
            onPress={() => router.navigate({ pathname: '/return', params: { loan: loan.loanId } })} />
          <Button kind="plain" label="Süreyi uzat" style={{ flex: 1 }}
            onPress={() => router.navigate({ pathname: '/tool/extend', params: { id: unit.toolId } })} />
        </View>
      )}
      {!problem && (!loan || canAct) && (
        <View style={styles.pair}>
          <Button kind="danger" label="Kayıp bildir" style={{ flex: 1 }} onPress={() => report('lost')} />
          <Button kind="danger" label="Bozuk bildir" style={{ flex: 1 }} onPress={() => report('broken')} />
        </View>
      )}
      {problem && manager && (confirming ? (
        <>
          <T>Alet yeniden Atölyede görünecek ve herkes alabilecek.</T>
          <Button label="Evet, kullanıma aç" busy={busy} onPress={restore} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setConfirming(false)} />
        </>
      ) : (
        <Button label={unit.status === 'lost' ? 'Bulundu, kullanıma aç' : 'Onarıldı, kullanıma aç'}
          onPress={() => setConfirming(true)} />
      ))}
      {manager && (
        <Button kind="plain" icon="pencil-outline" label="Kaydı düzenle"
          onPress={() => router.navigate({ pathname: '/manage/type', params: { id: unit.toolId } })} />
      )}

      <T v="heading" style={{ marginTop: space.s }}>Geçmiş</T>
      {historyError && (
        <Notice tone="error" text={historyError} action="Tekrar dene"
          onAction={() => setAttempt((n) => n + 1)} />
      )}
      {!events && !historyError && <Loading />}
      {events?.slice(0, showAll ? undefined : RECENT).map((e, i) => (
        <EventRow key={e.id} event={e} takenBy={takenBy(events, i)} onPhoto={enlarge} />
      ))}
      {events && events.length > RECENT && !showAll && (
        <Button kind="plain" label="Daha eskileri göster" onPress={() => setShowAll(true)} />
      )}
      {photo && <PhotoViewer {...photo} onClose={() => setPhoto(null)} />}
    </Page>
  );
}

type OnPhoto = (path: string, caption: string) => void;

/** Alet kimsede değilken: sorun bildirildiyse kim ne demiş, en son kim nereye bırakmış. */
function LastSeen({ events, status, onPhoto }: {
  events: ToolEvent[]; status: ToolStatus; onPhoto: OnPhoto;
}) {
  const reported = events.find((e) => e.kind === status);
  const index = events.findIndex((e) => isTaking(e) || e.kind === 'returned'
    // Yeniden kullanıma açılan alet artık eski bırakıldığı yerde olmayabilir.
    || (status === 'available' && e.kind === 'restored'));
  const last = index < 0 ? null : events[index];
  return (
    <>
      {reported && (
        <View>
          <T>{`${sentence(reported)}, ${when(reported.createdAt)}`}</T>
          {reported.note && <T>{`Not: ${reported.note}`}</T>}
        </View>
      )}
      {last?.kind === 'returned' ? (
        <Place event={last} takenBy={takenBy(events, index)} onPhoto={onPhoto} />
      ) : last?.kind === 'restored' ? (
        <T>{`${sentence(last)}, ${when(last.createdAt)}`}</T>
      // Atölyedeki aletin son izi "aldı" ise geçmiş henüz yenilenmemiştir, yanlış iz gösterme.
      ) : last && status !== 'available' ? (
        <T>{`En son ${sentence(last)}, ${when(last.createdAt)}`}</T>
      ) : null}
    </>
  );
}

function Place({ event: e, takenBy: holder, onPhoto }: {
  event: ToolEvent; takenBy: string | null; onPhoto: OnPhoto;
}) {
  const photo = e.photoPath;
  const caption = `${sentence(e)}, ${when(e.createdAt)}`;
  return (
    <>
      <View style={styles.place}>
        {photo && (
          <PhotoButton label="Bırakıldığı yer" onPress={() => onPhoto(photo, caption)}>
            <ToolPhoto path={photo} size={PHOTO} />
          </PhotoButton>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          {photo && <T v="strong">En son buraya bırakıldı</T>}
          <T v="small">{caption}</T>
          {holder && <T v="small">{`Aleti alan: ${holder}`}</T>}
        </View>
      </View>
      {e.note && <Warning text={e.note} />}
    </>
  );
}

function EventRow({ event: e, takenBy: holder, onPhoto }: {
  event: ToolEvent; takenBy: string | null; onPhoto: OnPhoto;
}) {
  const { icon, tint } = EVENT[e.kind];
  const minor = e.kind === 'added' || e.kind === 'extended';
  const due = e.dueAt && `${e.kind === 'extended' ? 'Yeni dönüş' : 'Dönüş'}: ${when(e.dueAt)}`;
  const photo = e.photoPath;
  return (
    <View style={styles.event}>
      <Icon name={icon} tint={tint} />
      <View style={{ flex: 1 }}>
        <T v={minor ? 'body' : 'strong'} tint={tint === color.green ? color.ink : tint}>{sentence(e)}</T>
        <T v="small" tint={color.quiet}>{when(e.createdAt)}</T>
        {due && <T v="small" tint={color.quiet}>{due}</T>}
        {!isTaking(e) && holder && <T v="small">{`Aleti alan: ${holder}`}</T>}
        {e.note && (e.kind === 'returned' ? <Warning text={e.note} />
          : <T v="small">{`${e.kind === 'transferred' ? 'Önceki kişi' : 'Not'}: ${e.note}`}</T>)}
      </View>
      {photo && (
        <PhotoButton label={sentence(e)} small
          onPress={() => onPhoto(photo, `${sentence(e)}, ${when(e.createdAt)}`)}>
          <ToolPhoto path={photo} size={64} />
        </PhotoButton>
      )}
    </View>
  );
}

/** Bırakma fotoğrafında görünmeyen alet veya eksik parça: aranırken ilk bakılacak satır. */
function Warning({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.xs }}>
      <Icon name="alert-outline" size={18} tint={color.amber} />
      <T v="small" tint={color.amber} style={{ flex: 1, fontWeight: '700' }}>{text}</T>
    </View>
  );
}

function PhotoButton({ label, small = false, onPress, children }: {
  label: string; small?: boolean; onPress: () => void; children: ReactNode;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, fotoğrafı büyüt`}
      onPress={onPress} style={({ pressed }) => pressed && { opacity: 0.8 }}>
      {children}
      {!small && (
        <View style={styles.badge}><Icon name="magnify-plus-outline" size={20} tint="#FFFFFF" /></View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.s },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  head: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  place: { flexDirection: 'row', gap: space.m, alignItems: 'flex-start' },
  event: { flexDirection: 'row', gap: space.m, alignItems: 'flex-start' },
  badge: {
    position: 'absolute', right: space.xs, bottom: space.xs, padding: space.xs,
    borderRadius: radius.s, backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
