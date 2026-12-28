import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { Camera } from '@/components/camera';
import { ToolPhoto } from '@/components/tool-photo';
import { Button, Card, Choice, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import type { ReturnCheck } from '@/lib/backend/types';
import { AppError, toAppError } from '@/lib/errors';
import { cropPhoto, normalizePhoto, photoForRecognition, type RawPhoto } from '@/lib/photo';
import { fullName } from '@/lib/tools';
import type { Checked } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

/** Kontrol bu sürede bitmezse kişi bekletilmez, kontrolsüz bırakabilir. */
const CHECK_MS = 45_000;

const isMissing = (t: Checked) => t.seen === 'no' || t.missing !== null;

export default function ReturnPhoto() {
  const { loans = '' } = useLocalSearchParams<{ loans: string }>();
  const ids = loans.split(',').filter(Boolean);
  const me = useMe();
  const { out, refresh } = useTools();
  const [photo, setPhoto] = useState<RawPhoto | null>(null);
  const [check, setCheck] = useState<ReturnCheck | 'working' | 'failed'>('working');
  /** Fotoğrafta görünmediği için bırakılmayacak olanlar. */
  const [kept, setKept] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);

  const onPhoto = async (raw: RawPhoto) => {
    const mine = ++turn.current; // Yeniden çekilirse eski fotoğrafın cevabı yok sayılır.
    setPhoto(raw);
    setCheck('working');
    setKept([]);
    setError(null);
    let result: ReturnCheck | 'failed';
    try {
      result = await Promise.race([
        photoForRecognition(raw).then((sent) => backend.checkReturn(sent, ids)),
        new Promise<never>((_, reject) => setTimeout(() => reject(new AppError('offline')), CHECK_MS)),
      ]);
    } catch (e) {
      toAppError(e);
      result = 'failed';
    }
    if (mine !== turn.current) return;
    setCheck(result);
    if (result !== 'failed') setKept(result.tools.filter(isMissing).map((t) => t.loanId));
  };

  if (!photo) {
    return <Camera hint="Aletleri yerine koy, hepsi görünecek şekilde çek" onPhoto={onPhoto} />;
  }

  const units = out.filter((u) => ids.includes(u.loanId));
  const nameOf = (loanId: string) => {
    const unit = units.find((u) => u.loanId === loanId);
    return unit ? fullName(unit) : 'Alet';
  };
  const tools = typeof check === 'object' ? check.tools : [];
  const missing = tools.filter(isMissing);
  const unsure = tools.filter((t) => t.seen === 'unsure');
  const returning = ids.filter((id) => !kept.includes(id));
  const own = units.every((u) => u.holderId === me.id);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const crops: Record<string, string> = {};
      const [photoPath] = await Promise.all([
        normalizePhoto(photo).then((p) => backend.uploadPhoto(p)),
        ...tools.filter((t) => t.box && returning.includes(t.loanId)).map(async (t) => {
          try {
            crops[t.loanId] = await backend.uploadPhoto(await cropPhoto(photo, t.box!));
          } catch (e) {
            toAppError(e); // Kesilen parça olmasa da bırakma sürer, alet eski fotoğrafında kalır.
          }
        }),
      ]);
      await backend.giveBack({
        loanIds: returning, photoPath, crops,
        checkId: typeof check === 'object' ? check.checkId : null,
      });
      await refresh();
      const rest = kept.length ? ` ${kept.length} alet hâlâ ${own ? 'sende' : 'dışarıda'}.` : '';
      router.dismissTo({
        pathname: '/', params: { done: `${returning.length} alet geri bırakıldı.${rest}` },
      });
    } catch (e) {
      setError(toAppError(e).message);
      await refresh();
      setBusy(false);
    }
  };

  const retake = () => { turn.current++; setPhoto(null); };
  const label = kept.length === 0 ? 'Bıraktım'
    : returning.length === 0 ? 'Bırakılan alet yok' : `${returning.length} aleti bıraktım`;

  // Eksik varsa önce o görünsün, fotoğraf altında kalsın.
  const picture = <ToolPhoto uri={photo.uri} wide label="Bıraktığın yerin fotoğrafı" />;

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Bırakmayı onayla' }} />
      <Page footer={
        <>
          {error && <Notice tone="error" text={error} />}
          <Button label={label} icon="check" busy={busy}
            disabled={check === 'working' || returning.length === 0} onPress={submit} />
          <Button kind="plain" label="Yeniden çek" disabled={busy} onPress={retake} />
        </>
      }>
        {missing.length === 0 && picture}
        {check === 'working' && <Loading text="Aletler fotoğrafta aranıyor" />}
        {check === 'failed' && (
          <Notice text="Fotoğraf şu an kontrol edilemedi. Bütün aletlerin yerinde olduğuna kendin bak, sonra bırak." />
        )}
        {typeof check === 'object' && missing.length === 0 && unsure.length === 0 && (
          <Notice tone="done" text={ids.length === 1
            ? 'Alet fotoğrafta görünüyor.' : `${ids.length} aletin hepsi fotoğrafta görünüyor.`} />
        )}
        {missing.length > 0 && (
          <Notice tone="error" text="Fotoğrafta eksik var. Unuttuysan yerine koyup yeniden çek." />
        )}
        {missing.map((t) => {
          const stays = kept.includes(t.loanId);
          return (
            <Card key={t.loanId} style={{ gap: space.s }}>
              <T v="strong">{nameOf(t.loanId)}</T>
              <T v="small" tint={color.red}>
                {t.missing ? `Takımda eksik görünen: ${t.missing}` : 'Fotoğrafta görünmüyor'}
              </T>
              <Choice label={own ? 'Bende kalsın' : 'Geri gelmedi'}
                detail={own ? 'Üstünde görünmeye devam eder' : 'Kişinin üstünde görünmeye devam eder'}
                selected={stays}
                onPress={() => setKept((k) => (k.includes(t.loanId) ? k : [...k, t.loanId]))} />
              <Choice label={t.missing ? 'Böyle bıraktım' : 'Bıraktım, fotoğrafta çıkmadı'}
                detail="Aletin geçmişine not düşülür" selected={!stays}
                onPress={() => setKept((k) => k.filter((id) => id !== t.loanId))} />
            </Card>
          );
        })}
        {missing.length > 0 && picture}
        {unsure.length > 0 && (
          <Notice text={`Emin olamadım, yerinde olduklarına bak: ${unsure.map((t) => nameOf(t.loanId)).join(', ')}`} />
        )}
        <T v="small" tint={color.quiet}>
          {`Bırakılan: ${returning.map(nameOf).join(', ') || 'yok'}`}
        </T>
      </Page>
    </>
  );
}
