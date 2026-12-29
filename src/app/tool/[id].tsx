import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LastSeen } from '@/components/last-seen';
import { PhotoViewer } from '@/components/photo-viewer';
import { ToolPhoto } from '@/components/tool-photo';
import { URGENCY } from '@/components/unit-row';
import {
  Button, Card, Empty, Icon, Loading, Notice, Page, T, type IconName,
} from '@/components/ui';
import { backend } from '@/lib/backend';
import { remaining, when } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { isFinished, isTaking, lastSeen } from '@/lib/history';
import { fullName, isLoaned } from '@/lib/tools';
import type { EventKind, ToolEvent, ToolStatus } from '@/lib/types';
import { CONSUMABLE } from '../../../supabase/functions/_shared/categories';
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

/** Aynı olay türü öncesine göre başka şey anlatır. before: hemen önceki olay, yoksa undefined. */
function verb(e: ToolEvent, before: ToolEvent | undefined): string {
  if (isFinished(e)) return 'bitti dedi';
  if (e.kind === 'restored' && before) {
    if (isFinished(before)) return 'yenisini ekledi';
    // Bırakma fotoğrafındaki eksiğe bakmış; alet o sırada yeniden alınmış da olabilir.
    if (before.kind !== 'lost' && before.kind !== 'broken') return 'yerinde gördü';
  }
  return EVENT[e.kind].verb;
}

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
  const [confirming, setConfirming] = useState<'restore' | 'finish' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Aletin durumu değiştiyse geçmişine satır eklenmiştir; başkası değiştirse de yeniden okunur.
  const version =
    `${unit?.status} ${unit?.loanId} ${unit?.dueAt?.getTime()} ${unit?.unseen?.at.getTime()}`;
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
      setConfirming(null);
    } catch (e) {
      setError(toAppError(e).message);
      await refresh(); // İşlem olmuş, yalnızca cevabı gelmemiş olabilir.
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.finish(unit.toolId);
      router.dismissTo({
        pathname: '/',
        params: { done: `${fullName(unit)} bitti olarak kaydedildi, Alınacaklar listesine yazıldı.` },
      });
      await refresh();
    } catch (e) {
      setError(toAppError(e).message);
      await refresh();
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
  const usable = !problem && (!loan || canAct);
  const consumable = CONSUMABLE.includes(unit.category);
  const story = unit.status === 'lost' && events ? lastSeen(events) : null;
  const report = (status: 'lost' | 'broken') =>
    router.navigate({ pathname: '/tool/report', params: { id: unit.toolId, status } });
  const enlarge = (path: string, caption: string) => setPhoto({ path, caption });

  const incomplete = unit.unseen?.note.startsWith('Takımda');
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
          {unit.status !== 'out' && (
            <View style={styles.status}>
              <Icon name={STATUS[unit.status].icon} size={22} tint={STATUS[unit.status].tint} />
              <T v="strong" tint={STATUS[unit.status].tint}>{STATUS[unit.status].text}</T>
            </View>
          )}
        </View>
      </View>
      {error && <Notice tone="error" text={error} />}
      {loan && left && (
        <Card style={{ gap: space.xs }}>
          {!mine && <T v="small" tint={color.quiet}>Şu an bu kişide</T>}
          <T v="heading">{mine ? 'Sende' : loan.holderName}</T>
          <T v="strong" tint={URGENCY[left.urgency]}>{left.text}</T>
          <T>{`Dönüş: ${when(loan.dueAt)}`}</T>
          <T v="small" tint={color.quiet}>{`Alındı: ${when(loan.takenAt)}`}</T>
          {!canAct && (
            <T v="small" tint={color.quiet}>
              Aleti ondan aldıysan Al ile fotoğrafını çek, kayıt sana geçer.
            </T>
          )}
        </Card>
      )}
      {problem && !manager && (
        <T tint={color.quiet}>
          {`${unit.status === 'lost' ? 'Bulduysan' : 'Onarıldıysa'} sorumluya söyle, yeniden kullanıma o açar.`}
        </T>
      )}

      {story && (
        <LastSeen story={story} photo={story.seen?.photoPath && (
          <PhotoButton label="En son görüldüğü fotoğraf"
            onPress={() => enlarge(story.seen!.photoPath!,
              `${story.seen!.actorName}, ${when(story.seen!.createdAt)}`)}>
            <ToolPhoto path={story.seen.photoPath} wide />
          </PhotoButton>
        )} />
      )}

      {unit.unseen && manager && (
        <Card style={{ gap: space.m }}>
          <Warning text={unit.unseen.note} />
          <T>
            {`${unit.unseen.by} bıraktı, ${when(unit.unseen.at)}. ${incomplete
              ? 'Parça bulununca aşağıdaki düğmeye bas, uyarı o zamana kadar durur.'
              : 'Yerine bak, yoksa kayıp bildir.'}`}
          </T>
          <Button label={incomplete ? 'Parça tamam' : 'Yerinde, gördüm'} icon="check"
            busy={busy && !confirming} disabled={busy} onPress={restore} />
        </Card>
      )}
      {usable && consumable && (
        <Card style={{ gap: space.m }}>
          {confirming === 'finish' ? (
            <>
              <T>{`${fullName(unit)} bitti mi? Listeden kalkar, yenisi alınınca geri gelir.`}</T>
              <Button label="Evet, bitti" icon="check" busy={busy} onPress={finish} />
              <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setConfirming(null)} />
            </>
          ) : (
            <>
              <Button label="Bitti" icon="check" disabled={busy} onPress={() => setConfirming('finish')} />
              <T v="small" tint={color.quiet}>
                {`${mine ? 'Geri getirmen gerekmez, üstünden düşer. ' : ''}Sorumlunun Alınacaklar listesine yazılır.`}
              </T>
            </>
          )}
        </Card>
      )}
      {canAct && (
        <View style={styles.pair}>
          <Button kind={consumable ? 'plain' : 'primary'} style={{ flex: 1 }}
            label={!mine ? 'Geri alındı' : consumable ? 'Kalanı bırak' : 'Bırak'}
            onPress={() => router.navigate({ pathname: '/return', params: { loan: loan.loanId } })} />
          <Button kind="plain" label="Süreyi uzat" style={{ flex: 1 }}
            onPress={() => router.navigate({ pathname: '/tool/extend', params: { id: unit.toolId } })} />
        </View>
      )}
      {usable && (
        <View style={styles.pair}>
          <Button kind="danger" label="Kayıp bildir" style={{ flex: 1 }} onPress={() => report('lost')} />
          {!consumable && (
            <Button kind="danger" label="Bozuk bildir" style={{ flex: 1 }} onPress={() => report('broken')} />
          )}
        </View>
      )}
      {problem && manager && (confirming === 'restore' ? (
        <>
          <T>Alet yeniden Atölyede görünecek ve herkes alabilecek.</T>
          <Button label="Evet, kullanıma aç" busy={busy} onPress={restore} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setConfirming(null)} />
        </>
      ) : (
        <Button label={unit.status === 'lost' ? 'Bulundu, kullanıma aç' : 'Onarıldı, kullanıma aç'}
          onPress={() => setConfirming('restore')} />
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
        <EventRow key={e.id} event={e} takenBy={takenBy(events, i)} onPhoto={enlarge}
          text={`${e.actorName} ${verb(e, events[i + 1])}`} />
      ))}
      {events && events.length > RECENT && !showAll && (
        <Button kind="plain" label="Daha eskileri göster" onPress={() => setShowAll(true)} />
      )}
      {photo && <PhotoViewer {...photo} onClose={() => setPhoto(null)} />}
    </Page>
  );
}

type OnPhoto = (path: string, caption: string) => void;

function EventRow({ event: e, takenBy: holder, text, onPhoto }: {
  event: ToolEvent; takenBy: string | null; text: string; onPhoto: OnPhoto;
}) {
  const { icon, tint } = EVENT[e.kind];
  const minor = e.kind === 'added' || e.kind === 'extended';
  const due = e.dueAt && `${e.kind === 'extended' ? 'Yeni dönüş' : 'Dönüş'}: ${when(e.dueAt)}`;
  // İlk alışla aynı fotoğraf; hemen üstündeki satırda zaten duruyor.
  const photo = e.kind === 'added' ? null : e.photoPath;
  return (
    <View style={styles.event}>
      <Icon name={icon} tint={tint} />
      <View style={{ flex: 1 }}>
        <T v={minor ? 'body' : 'strong'} tint={tint === color.green ? color.ink : tint}>{text}</T>
        <T v="small" tint={color.quiet}>{when(e.createdAt)}</T>
        {due && <T v="small" tint={color.quiet}>{due}</T>}
        {!isTaking(e) && holder && <T v="small">{`Aleti alan: ${holder}`}</T>}
        {e.note && !isFinished(e) && (e.kind === 'returned' ? <Warning text={e.note} />
          : <T v="small">{`${e.kind === 'transferred' ? 'Önceki kişi' : 'Not'}: ${e.note}`}</T>)}
      </View>
      {photo && (
        <PhotoButton label={text} small onPress={() => onPhoto(photo, `${text}, ${when(e.createdAt)}`)}>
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
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs },
  head: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  event: { flexDirection: 'row', gap: space.m, alignItems: 'flex-start' },
  badge: {
    position: 'absolute', right: space.xs, bottom: space.xs, padding: space.xs,
    borderRadius: radius.s, backgroundColor: 'rgba(0,0,0,0.6)',
  },
});
