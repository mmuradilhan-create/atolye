import { useState } from 'react';
import { Keyboard, View } from 'react-native';

import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { foldText, fullName, searchTypes } from '@/lib/tools';
import type { ToolType } from '@/lib/types';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';
import { ToolPhoto } from './tool-photo';
import { ToolRow } from './tool-row';
import { Button, Card, Choice, Field, Notice, T } from './ui';

const LIMIT = 5;

/** Ölçü birinde ada yazılmış, ötekinde ayrı duruyor: "Matkap 18V" ile "Matkap" + "18 V". */
export function findTwin(type: ToolType, types: ToolType[]): ToolType | undefined {
  const key = foldText(fullName(type));
  return types.find((t) => t.typeId !== type.typeId && foldText(fullName(t)) === key);
}

const wordsOf = (t: ToolType) =>
  fullName(t).split(/\s+/).flatMap((w) => foldText(w).match(/\d+|[a-z]+/g) ?? []);
const numbersOf = (words: string[]) => words.filter((w) => /\d/.test(w)).sort().join(' ');

/** Birinin adı ötekinin içinde geçenler, en yakını başta. 13 mm ile 17 mm benzer sayılmaz. */
export function findSimilar(type: ToolType, types: ToolType[]): ToolType[] {
  const mine = wordsOf(type);
  return types.flatMap((t) => {
    const words = wordsOf(t);
    const [few, many] = words.length < mine.length ? [words, mine] : [mine, words];
    const numbers = numbersOf(few);
    const alike = t.typeId !== type.typeId && few.length > 0 && few.every((w) => many.includes(w))
      && (!numbers || numbers === numbersOf(many));
    return alike ? [{ t, gap: many.length - few.length }] : [];
  }).sort((a, b) => a.gap - b.gap).map(({ t }) => t);
}

/** Aynı aletin öteki kaydını buldurur, sonra onaylatır. */
export function MergeTool({ type, onMerged }: { type: ToolType; onMerged: (typeId: string) => void }) {
  const { types } = useTools();
  const twin = findTwin(type, types);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(twin?.typeId ?? null);
  const other = types.find((t) => t.typeId === picked);

  if (other) {
    return (
      <View style={{ gap: space.s }}>
        <T v="heading">{other === twin ? 'Bu alet iki ayrı kayıtta duruyor' : 'Başka kayıtla birleştir'}</T>
        <MergeConfirm key={other.typeId} type={type} other={other} onMerged={onMerged}
          onCancel={() => setPicked(null)} />
      </View>
    );
  }
  // Bir şey yazılmadıysa benzer adlı kayıtlar önerilir; çoğu zaman aranan onlardan biridir.
  const typed = query.trim().length > 1;
  const found = typed ? searchTypes(query, types).filter((t) => t.typeId !== type.typeId)
    : findSimilar(type, types);
  return (
    <View style={{ gap: space.s }}>
      <T v="heading">Başka kayıtla birleştir</T>
      <T tint={color.quiet}>Aynı alet iki farklı adla kaydolduysa öteki kaydı seç.</T>
      <Field label="Öteki kayıt hangisi?" value={query} placeholder="Alet ara"
        onChangeText={setQuery} autoCorrect={false} />
      {typed && found.length === 0 && <T v="small" tint={color.quiet}>Bu adla başka kayıt yok.</T>}
      {!typed && found.length > 0 && <T v="small" tint={color.quiet}>Benzer kayıtlar</T>}
      {found.length > 0 && (
        <Card style={{ paddingVertical: space.xs }}>
          {found.slice(0, LIMIT).map((t, i) => (
            <ToolRow key={t.typeId} tool={t} title={fullName(t)} detail={`${t.units.length} tane`}
              line={i > 0} onPress={() => { Keyboard.dismiss(); setPicked(t.typeId); }} />
          ))}
        </Card>
      )}
      {found.length > LIMIT && (
        <T v="small" tint={color.quiet}>Daha fazlası var. Adı biraz daha yaz.</T>
      )}
    </View>
  );
}

/** İki kaydı yan yana gösterir. keepOther: kalacak ad zaten belli, sorma. */
export function MergeConfirm({ type, other, keepOther = false, onMerged, onCancel }: {
  type: ToolType; other: ToolType; keepOther?: boolean;
  onMerged: (typeId: string) => void; onCancel: () => void;
}) {
  const { refresh } = useTools();
  const [keepId, setKeepId] = useState((keepOther ? other : better(type, other)).typeId);
  const [keep, drop] = keepId === type.typeId ? [type, other] : [other, type];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = !keepOther && foldText(fullName(type)) !== foldText(fullName(other));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.mergeTypes(drop.typeId, keep.typeId);
      await refresh();
      onMerged(keep.typeId);
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.m }}>
      <T v="strong">Bu ikisi aynı alet mi?</T>
      <View style={{ flexDirection: 'row', gap: space.m }}>
        {[type, other].map((t) => (
          <View key={t.typeId} style={{ flex: 1, gap: space.xs }}>
            <ToolPhoto path={t.photoPath} category={t.category} wide label={fullName(t)} />
            <T v="small">{fullName(t)}</T>
            <T v="small" tint={color.quiet}>{`${t.units.length} tane`}</T>
          </View>
        ))}
      </View>
      {ask && (
        <View style={{ gap: space.s }} accessibilityRole="radiogroup">
          <T v="strong">Hangi ad kalsın?</T>
          {[type, other].map((t) => (
            <Choice key={t.typeId} label={fullName(t)} selected={keep === t}
              onPress={() => setKeepId(t.typeId)} />
          ))}
        </View>
      )}
      <T>
        {`Tek kayıt kalır: ${fullName(keep)}, ${type.units.length + other.units.length} tane. `}
        Fotoğraflar ve geçmiş silinmez. Birleştirme geri alınamaz.
      </T>
      {error && <Notice tone="error" text={error} />}
      <Button label="Birleştir" busy={busy} onPress={submit} />
      <Button kind="plain" label="Vazgeç" disabled={busy} onPress={onCancel} />
    </Card>
  );
}

/** Ölçüsü ayrı yazılmış kayıt daha düzgündür; eşitse aleti çok olan kalsın. */
function better(a: ToolType, b: ToolType): ToolType {
  if (!a.size !== !b.size) return a.size ? a : b;
  return a.units.length > b.units.length ? a : b;
}
