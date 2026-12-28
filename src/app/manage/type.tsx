import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, Choice, Empty, Field, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { fullName, searchTypes } from '@/lib/tools';
import type { ToolType, ToolUnit } from '@/lib/types';
import { CATEGORIES } from '../../../supabase/functions/_shared/categories';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

export default function EditType() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { units, types } = useTools();
  const unit = units.find((u) => u.toolId === id);
  const type = types.find((t) => t.typeId === unit?.typeId);
  if (!unit || !type) {
    return <Page><Empty icon="toolbox-outline" title="Alet listede yok" text="Listeyi yenile." /></Page>;
  }
  return <Form key={type.typeId} unit={unit} type={type} />;
}

function Form({ unit, type }: { unit: ToolUnit; type: ToolType }) {
  const { types, refresh } = useTools();
  const [name, setName] = useState(type.name);
  const [size, setSize] = useState(type.size ?? '');
  const [category, setCategory] = useState(type.category);
  const [query, setQuery] = useState('');
  const [into, setInto] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: string, work: () => Promise<void>, leave: () => void) => {
    setBusy(what);
    setError(null);
    try {
      await work();
      await refresh();
      leave();
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(null);
    }
  };

  const changed = name.trim() !== type.name || (size.trim() || null) !== type.size
    || category !== type.category;
  // Bir şey yazılmadıysa aynı adlı kayıtlar önerilir; çoğu zaman aranan onlardan biridir.
  const typed = query.trim().length > 1;
  const others = searchTypes(typed ? query : type.name, types)
    .filter((t) => t.typeId !== type.typeId).slice(0, 5);
  const categories = [...new Set<string>([...CATEGORIES, type.category])];

  return (
    <Page keyboardGap={240}>
      {error && <Notice tone="error" text={error} />}
      {type.units.length > 1 && (
        <T v="small" tint={color.quiet}>{`Ad değişikliği bu aletin ${type.units.length} kaydını da etkiler.`}</T>
      )}
      <Field label="Ad" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Ölçü (varsa)" value={size} onChangeText={setSize} maxLength={40} />
      <View style={{ gap: space.xs }}>
        <T v="small" tint={color.quiet}>Kategori</T>
        <View style={styles.chips}>
          {categories.map((c) => (
            <Chip key={c} label={c} selected={c === category} onPress={() => setCategory(c)} />
          ))}
        </View>
      </View>
      <Button label="Değişiklikleri kaydet" busy={busy === 'save'}
        disabled={!changed || name.trim().length < 2}
        onPress={() => run('save',
          () => backend.updateType(type.typeId, name, size.trim() || null, category), router.back)} />

      <View style={{ gap: space.s, marginTop: space.l }}>
        <T v="heading">Başka kayıtla birleştir</T>
        <T tint={color.quiet}>Aynı alet iki farklı adla kaydolduysa kullan. Geçmişleri korunur.</T>
        <Field label="Hangi kayda eklensin?" value={query} placeholder="Alet ara"
          onChangeText={(t) => { setQuery(t); setInto(null); }} autoCorrect={false} />
        {typed && others.length === 0 && <T v="small" tint={color.quiet}>Bu adla başka kayıt yok.</T>}
        {!typed && others.length > 0 && <T v="small" tint={color.quiet}>Benzer kayıtlar</T>}
        {others.map((t) => (
          <Choice key={t.typeId} label={fullName(t)} detail={`${t.units.length} kayıt`}
            selected={into === t.typeId} onPress={() => setInto(t.typeId)} />
        ))}
        {into && (
          <Button label="Birleştir" busy={busy === 'merge'}
            onPress={() => run('merge', () => backend.mergeTypes(type.typeId, into), router.back)} />
        )}
      </View>

      <View style={{ gap: space.s, marginTop: space.l }}>
        <T v="heading">Listeden kaldır</T>
        <T tint={color.quiet}>Yanlışlıkla kaydedilen veya artık atölyede olmayan alet için.</T>
        {confirmRemove ? (
          <>
            <Button kind="danger" label={`Evet, ${fullName(type)} numara ${unit.unitNo} kaldırılsın`}
              busy={busy === 'remove'}
              onPress={() => run('remove', () => backend.remove(unit.toolId), () => router.dismissTo('/tools'))} />
            <Button kind="plain" label="Vazgeç" onPress={() => setConfirmRemove(false)} />
          </>
        ) : (
          <Button kind="danger" label="Kaldır" disabled={unit.status === 'out'}
            onPress={() => setConfirmRemove(true)} />
        )}
        {unit.status === 'out' && (
          <T v="small" tint={color.quiet}>Alet şu an dışarıda. Önce geri alınmalı.</T>
        )}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
