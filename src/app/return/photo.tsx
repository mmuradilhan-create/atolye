import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, Vibration, View } from 'react-native';

import { Camera } from '@/components/camera';
import { NumberBadge, NumberedPhoto } from '@/components/numbered-photo';
import { SlowNote } from '@/components/slow-note';
import { ToolPhoto } from '@/components/tool-photo';
import { Button, Card, Choice, Empty, Icon, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import type { ReturnCheck } from '@/lib/backend/types';
import { AppError, toAppError, type ErrorCode } from '@/lib/errors';
import { keepFull } from '@/lib/full-photos';
import { cropPhotos, normalizePhoto, type RawPhoto } from '@/lib/photo';
import { fullName } from '@/lib/tools';
import type { Checked, LoanedUnit, Photo } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

/** Kontrol bu kadar uzarsa kişi sonucu beklemeden de bırakabilir. */
const SLOW_MS = 12_000;
/** Bu sürede de bitmezse kontrol yapılamadı sayılır. */
const CHECK_MS = 45_000;

type Shot = { raw: RawPhoto; sent: Promise<Photo> };
type Check = ReturnCheck | 'working' | 'slow' | 'failed';

const LIMITS: Partial<Record<ErrorCode, string>> = {
  daily_limit: 'Bugünkü fotoğraf kontrol hakkın doldu.',
  monthly_limit: 'Atölyenin bu ayki fotoğraf kontrol hakkı doldu.',
};

const isMissing = (t: Checked) => t.seen === 'no' || t.missing !== null;
const names = (list: LoanedUnit[]) =>
  (list.length > 2 ? `${list.length} alet` : list.map(fullName).join(' ve '));

export default function ReturnPhoto() {
  const { loans = '' } = useLocalSearchParams<{ loans: string }>();
  const me = useMe();
  const { mine: held, out, refresh } = useTools();
  const [asked] = useState(() => out.filter((u) => loans.split(',').includes(u.loanId)));
  const [shot, setShot] = useState<Shot | null>(null);
  const [check, setCheck] = useState<Check>('working');
  /** Tanıma hakkı dolduysa yeniden denemek boşunadır; sebebi yazılır. */
  const [limit, setLimit] = useState<string | null>(null);
  /** Görünmeyen veya emin olunamayan aletin cevabı: true ise bırakılmadı, üstünde kalıyor. */
  const [stays, setStays] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  // Ekrandan çıkanın telefonu sonradan titremesin.
  useEffect(() => () => { turn.current++; }, []);
  /** Kayıt yarıda kalırsa ikinci denemede aynı fotoğraf gider; sunucu tekrarı böyle anlar. */
  const uploaded = useRef(new Map<Photo, string>());

  const run = async ({ raw, sent }: Shot) => {
    const mine = ++turn.current; // Yeniden çekilirse eski fotoğrafın cevabı yok sayılır.
    setShot({ raw, sent });
    setCheck('working');
    setStays({});
    setError(null);
    setLimit(null);
    const slow = setTimeout(() => { if (mine === turn.current) setCheck('slow'); }, SLOW_MS);
    let result: ReturnCheck | 'failed';
    try {
      result = await Promise.race([
        sent.then((photo) => backend.checkReturn(photo, units.map((u) => u.loanId))),
        new Promise<never>((_, reject) => setTimeout(() => reject(new AppError('too_slow')), CHECK_MS)),
      ]);
    } catch (e) {
      const { code } = toAppError(e);
      if (code === 'loan_gone') void refresh();
      if (mine === turn.current) setLimit(LIMITS[code] ?? null);
      result = 'failed';
    }
    clearTimeout(slow);
    if (mine !== turn.current) return;
    setCheck(result);
    if (result !== 'failed') {
      setStays(Object.fromEntries(result.tools.filter(isMissing).map((t) => [t.loanId, true])));
      // Sonucu beklerken telefona bakmayan kişi eksik çıktığını fark etsin.
      if (result.tools.some((t) => isMissing(t) || t.seen === 'unsure')) Vibration.vibrate(300);
    }
  };

  // Bu arada başkasına geçen alet listeden düşer; kayıt sürerken liste olduğu gibi kalsın.
  const units = busy ? asked : asked.filter((u) => out.some((o) => o.loanId === u.loanId));
  if (units.length === 0) {
    return (
      <Page footer={<Button label="Ana ekrana dön" onPress={() => router.dismissTo('/')} />}>
        <Stack.Screen options={{ headerShown: true, title: 'Bırak' }} />
        <Empty icon="check-circle-outline" title="Bırakılacak alet yok"
          text="Seçtiğin aletler zaten geri bırakılmış veya başkasına geçmiş." />
      </Page>
    );
  }

  const own = units.every((u) => u.holderId === me.id);
  const found = new Map(typeof check === 'object' ? check.tools.map((t) => [t.loanId, t]) : []);
  const pick = (test: (t: Checked) => boolean) =>
    units.filter((u) => { const t = found.get(u.loanId); return !!t && test(t); });
  const missing = pick(isMissing);
  const unsure = pick((t) => t.seen === 'unsure');
  const doubtful = [...missing, ...unsure];
  const clear = units.filter((u) => !doubtful.includes(u));
  const marks = [...doubtful, ...clear].flatMap((u) => {
    const box = found.get(u.loanId)?.box;
    return box ? [{ key: u.loanId, box, waiting: doubtful.includes(u) }] : [];
  }).map((m, i) => ({ ...m, no: i + 1 }));
  const numberOf = (u: LoanedUnit) => marks.find((m) => m.key === u.loanId)?.no;

  if (!shot) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <Camera sample="return" onPhoto={(raw) => run({ raw, sent: normalizePhoto(raw) })}
          hint={units.length === 1 ? `Yerine koy ve çek: ${fullName(units[0])}`
            : doubtful.length > 0 ? `Eksik çıkan: ${names(doubtful)}. Hepsini birlikte yeniden çek`
            : 'Aletleri yerine koy, hepsi görünsün'} />
      </>
    );
  }

  const waiting = check === 'working' || check === 'slow';
  const kept = units.filter((u) => stays[u.loanId]);
  const returning = units.filter((u) => !stays[u.loanId]);
  const open = unsure.filter((u) => stays[u.loanId] === undefined);

  const submit = async () => {
    setBusy(true);
    setError(null);
    if (waiting) {
      turn.current++; // Beklemeden bıraktı; geç gelen cevap ekranı değiştirmesin.
      setCheck('failed');
    }
    try {
      const crops: Record<string, string> = {};
      const seen = returning.flatMap(({ loanId }) => {
        const box = found.get(loanId)?.box;
        return box ? [{ loanId, box }] : [];
      });
      const cut = await cropPhotos(shot.raw, seen.map((s) => s.box));
      const [photoPath] = await Promise.all([
        shot.sent.then(async (p) => {
          const path = uploaded.current.get(p) ?? await backend.uploadPhoto(p);
          uploaded.current.set(p, path);
          return path;
        }),
        ...seen.map(async ({ loanId }, i) => {
          const crop = cut[i];
          try {
            if (crop) crops[loanId] = await backend.uploadPhoto(crop);
          } catch (e) {
            toAppError(e); // Kesilen parça olmasa da bırakma sürer, alet eski fotoğrafında kalır.
          }
        }),
      ]);
      await backend.giveBack({
        loanIds: returning.map((u) => u.loanId), photoPath, crops,
        checkId: typeof check === 'object' ? check.checkId : null,
      });
      void keepFull(shot.raw, [
        { path: photoPath, box: null },
        ...seen.flatMap(({ loanId, box }) => (crops[loanId] ? [{ path: crops[loanId], box }] : [])),
      ]);
      await refresh();
      const note = kept.length ? `${names(kept)} hâlâ ${own ? 'sende' : 'dışarıda'}`
        : own && held.length === returning.length ? 'Üstünde alet kalmadı' : undefined;
      router.dismissTo({
        pathname: '/', params: { done: `${returning.length} alet geri bırakıldı`, note },
      });
    } catch (e) {
      const failure = toAppError(e);
      setError(failure.code === 'loan_gone'
        ? 'Aletlerden biri artık burada görünmüyor, listeden çıkarıldı. Kalanları kontrol edip tekrar bas.'
        : failure.code === 'offline' ? 'Kayıt bitmedi. İnternetini kontrol edip yeniden bas.'
        : failure.message);
      await refresh();
      setBusy(false);
    }
  };

  const retake = () => { turn.current++; setShot(null); };
  const again = { label: 'Yeniden çek', icon: 'camera-retake-outline', disabled: busy, onPress: retake } as const;

  const picture = <NumberedPhoto photo={shot.raw} marks={marks} back />;

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Bırakmayı onayla' }} />
      <Page footer={
        <>
          {error && <Notice tone="error" text={error} />}
          {busy && <SlowNote />}
          {open.length > 0 && (
            <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
              {`Seçim yapman gerekiyor: ${names(open)}`}
            </T>
          )}
          {returning.length === 0 ? (
            <>
              <Button {...again} />
              <Button kind="plain" label="Vazgeç" onPress={() => router.back()} />
            </>
          ) : (
            <>
              <Button icon="check" busy={busy || check === 'working'} disabled={open.length > 0}
                onPress={submit}
                label={check === 'working' ? 'Kontrol ediliyor'
                  : check === 'slow' ? 'Beklemeden bırak'
                  : kept.length === 0 || open.length > 0 ? (own ? 'Bıraktım' : 'Geri alındı')
                  : `${returning.length} ${own ? 'aleti bıraktım' : 'alet geri alındı'}`} />
              <Button kind="plain" {...again} />
            </>
          )}
        </>
      }>
        <Result check={check} limit={limit} total={units.length} seen={pick((t) => t.seen === 'yes').length}
          missing={missing.length} unsure={unsure.length} onRetry={() => { if (!busy) void run(shot); }} />
        {/* Sorulacak alet varsa önce o görünsün, fotoğraf altında kalsın. */}
        {doubtful.length === 0 && picture}
        {doubtful.map((u) => (
          <Question key={u.loanId} unit={u} found={found.get(u.loanId)!} no={numberOf(u)} own={own}
            stays={stays[u.loanId]} onAnswer={(v) => setStays((s) => ({ ...s, [u.loanId]: v }))} />
        ))}
        {doubtful.length > 0 && picture}
        {clear.length > 0 && (
          <Card style={{ gap: space.m }}>
            <T v="small" tint={color.quiet}>
              {waiting ? 'Aranan aletler' : check === 'failed' ? 'Bırakılan aletler' : 'Fotoğrafta görünenler'}
            </T>
            {clear.map((u) => (
              <Tool key={u.loanId} unit={u} size={48} no={numberOf(u)}>
                {found.has(u.loanId) && <Icon name="check-circle" tint={color.green} />}
              </Tool>
            ))}
          </Card>
        )}
      </Page>
    </>
  );
}

/** Ekranın en üstündeki tek cümle: sonuç ne, şimdi ne yapmalı. */
function Result({ check, limit, total, seen, missing, unsure, onRetry }: {
  check: Check; limit: string | null; total: number; seen: number; missing: number; unsure: number; onRetry: () => void;
}) {
  if (check === 'working') {
    return <Notice text="Aletler fotoğrafta aranıyor. Birkaç saniye sürer, sonra onaylarsın." />;
  }
  if (check === 'slow') {
    return <Notice text="Kontrol uzun sürdü. Bekleyebilirsin ya da aletlerin yerinde olduğuna kendin bakıp bırakabilirsin." />;
  }
  if (check === 'failed' && limit) {
    return <Notice text={`${limit} Aletlerin yerinde olduğuna kendin bak, sonra bırak.`} />;
  }
  if (check === 'failed') {
    return <Notice action="Tekrar kontrol et" onAction={onRetry}
      text="Fotoğraf kontrol edilemedi. Bütün aletlerin yerinde olduğuna kendin bak, sonra bırak." />;
  }
  if (missing > 0) {
    return <Notice tone="error" text={seen === 0
      ? `${total === 1 ? 'Alet' : 'Aletlerin hiçbiri'} fotoğrafta görünmüyor. Unuttuysan yerine koy, karanlıksa ışığı aç ve yeniden çek.`
      : 'Fotoğrafta eksik var. Unuttuysan yerine koyup yeniden çek.'} />;
  }
  if (unsure > 0) {
    return <Notice text={`${unsure} aletten emin olamadım. Yerinde mi, kendin bak.`} />;
  }
  return <Notice tone="done" text={total === 1
    ? 'Alet fotoğrafta görünüyor.' : `${total} aletin hepsi fotoğrafta görünüyor.`} />;
}

/** Fotoğrafta görünmeyen veya emin olunamayan alet: gerçekten bırakıldı mı? */
function Question({ unit, found, no, own, stays, onAnswer }: {
  unit: LoanedUnit; found: Checked; no?: number; own: boolean; stays: boolean | undefined;
  onAnswer: (stays: boolean) => void;
}) {
  const unsure = found.seen === 'unsure';
  // Büyük yazıda alet adına yer kalsın.
  const size = useWindowDimensions().fontScale < 1.6 ? 64 : 48;
  const tint = unsure ? color.amber : color.red;
  const back = own ? 'bıraktım' : 'geri geldi';
  return (
    <Card style={[{ gap: space.s }, stays === undefined && styles.waiting]}>
      <Tool unit={unit} size={size} no={no}>
        <Icon name={unsure ? 'help-circle' : 'alert-circle'} size={28} tint={tint} />
      </Tool>
      <T v="small" tint={tint} style={{ fontWeight: '700' }}>
        {unsure ? 'Emin değilim, yerinde mi?'
          : found.missing ? `Takımda eksik görünen: ${found.missing}` : 'Fotoğrafta görünmüyor'}
      </T>
      <Choice label={own ? 'Bende kalsın' : 'Geri gelmedi'}
        detail={own ? 'Üstünde görünmeye devam eder' : `${unit.holderName} üstünde görünmeye devam eder`}
        selected={stays === true} onPress={() => onAnswer(true)} />
      <Choice
        label={unsure ? `Yerinde, ${back}` : found.missing ? `Böyle ${back}`
          : own ? 'Bıraktım, fotoğrafta çıkmadı' : 'Geri geldi, fotoğrafta çıkmadı'}
        detail={unsure ? undefined : 'Geçmişine yazılır, sorumlu yerine bakar'}
        selected={stays === false} onPress={() => onAnswer(false)} />
    </Card>
  );
}

function Tool({ unit, size, no, children }: {
  unit: LoanedUnit; size: number; no?: number; children?: ReactNode;
}) {
  return (
    <View style={styles.tool}>
      <View>
        <ToolPhoto path={unit.photoPath} category={unit.category} size={size} />
        {no !== undefined && <View style={styles.no}><NumberBadge no={no} back /></View>}
      </View>
      <T v="strong" style={{ flex: 1 }}>{fullName(unit)}</T>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  waiting: { borderWidth: 2, borderColor: color.yellow },
  no: { position: 'absolute', top: -8, left: -8 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
