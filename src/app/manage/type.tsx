import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { MergeConfirm, MergeTool } from '@/components/merge-tool';
import { PhotoButton, PhotoViewer } from '@/components/photo-viewer';
import { ToolPhoto } from '@/components/tool-photo';
import { Button, Card, Chip, Empty, Field, Loading, Notice, Page, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { fullName, matchType } from '@/lib/tools';
import type { ToolType, ToolUnit } from '@/lib/types';
import { CATEGORIES } from '../../../supabase/functions/_shared/categories';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

// Açıldığı sekmeye döner; kaldırılan aletin ekranında kalmaz.
const leave = () => (router.canDismiss() ? router.dismissAll() : router.replace('/tools'));

export default function EditType() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { units, types, loading } = useTools();
  const [merged, setMerged] = useState<string | null>(null);
  const unit = units.find((u) => u.toolId === id);
  const type = types.find((t) => t.typeId === (merged ?? unit?.typeId));
  if (merged && type) return <Merged type={type} back={unit ? router.back : leave} />;
  if (!unit || !type) {
    return <Page>{loading ? <Loading />
      : <Empty icon="toolbox-outline" title="Alet listede yok" text="Listeyi yenile." />}</Page>;
  }
  return <Form key={type.typeId} unit={unit} type={type} onMerged={setMerged} />;
}

function Form({ unit, type, onMerged }: {
  unit: ToolUnit; type: ToolType; onMerged: (typeId: string) => void;
}) {
  const { types, refresh } = useTools();
  const navigation = useNavigation();
  const [name, setName] = useState(type.name);
  const [size, setSize] = useState(type.size ?? '');
  const [category, setCategory] = useState(type.category);
  const [sameId, setSameId] = useState<string | null>(null);
  const same = types.find((t) => t.typeId === sameId);
  const [enlarged, setEnlarged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const existing = matchType(name, size, types);
    if (existing && existing.typeId !== type.typeId) {
      Keyboard.dismiss();
      setSameId(existing.typeId);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await backend.updateType(type.typeId, name, size.trim() || null, category);
      await refresh();
      // Beklerken kendisi geri döndüyse bir ekran daha kapanmasın.
      if (navigation.isFocused()) router.back();
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };

  const changed = name.trim() !== type.name || (size.trim() || null) !== type.size
    || category !== type.category;
  const categories = [...new Set<string>([...CATEGORIES, type.category])];
  const picture = unit.photoPath;

  return (
    <Page keyboardGap={240}>
      {picture && (
        // Doğru ad ve ölçü çoğu zaman aletin üstünde yazar; yazarken göz önünde dursun.
        <View style={styles.unit}>
          <PhotoButton label={fullName(unit)} onPress={() => setEnlarged(true)}>
            <ToolPhoto path={picture} category={unit.category} size={108} />
          </PhotoButton>
          <T tint={color.quiet} style={{ flex: 1 }}>
            Ölçü aletin üstünde yazıyorsa fotoğrafı büyütüp bak.
          </T>
        </View>
      )}
      {type.units.length > 1 && (
        <T v="small" tint={color.quiet}>{`Bu aletten ${type.units.length} tane var. Değişiklik hepsini etkiler.`}</T>
      )}
      {enlarged && picture && (
        <PhotoViewer path={picture} caption={fullName(unit)} onClose={() => setEnlarged(false)} />
      )}
      <Field label="Ad" value={name} onChangeText={(t) => { setName(t); setSameId(null); }} maxLength={80} />
      <Field label="Ölçü (varsa)" value={size} onChangeText={(t) => { setSize(t); setSameId(null); }}
        maxLength={40} placeholder="13 mm" hint="Ölçüyü ada değil buraya yaz." />
      <View style={{ gap: space.xs }}>
        <T v="small" tint={color.quiet}>Kategori</T>
        <View style={styles.chips}>
          {categories.map((c) => (
            <Chip key={c} label={c} selected={c === category} onPress={() => setCategory(c)} />
          ))}
        </View>
      </View>
      {error && <Notice tone="error" text={error} />}
      {same ? (
        <>
          <Notice text="Bu adla bir kayıt zaten var. Aynı aletse birleştir, değilse adı değiştir." />
          <MergeConfirm type={type} other={same} keepOther onMerged={onMerged}
            onCancel={() => setSameId(null)} />
        </>
      ) : (
        <Button label="Değişiklikleri kaydet" busy={busy}
          disabled={!changed || name.trim().length < 2} onPress={save} />
      )}

      {!same && <View style={styles.section}><MergeTool type={type} onMerged={onMerged} /></View>}

      <View style={[styles.section, { gap: space.s }]}>
        <T v="heading">Listeden kaldır</T>
        <T tint={color.quiet}>
          {unit.status === 'lost' || unit.status === 'broken'
            ? 'Aleti bulmaktan veya onarmaktan vazgeçtiysen kaldır.'
            : 'Yanlışlıkla kaydedilen veya elden çıkarılan alet için. Kaybolan ya da bozulan aleti kaldırma, aletin ekranındaki Kayıp veya Bozuk düğmesiyle bildir.'}
        </T>
        <RemoveUnit unit={unit} many={type.units.length > 1} onRemoved={leave} />
      </View>
    </Page>
  );
}

/** Birleştirme sonrası: aynı alet iki kez kaydolduysa listede fazladan bir tane kalmıştır. */
function Merged({ type, back }: { type: ToolType; back: () => void }) {
  const count = type.units.length;
  return (
    <Page footer={<Button label="Tamam" onPress={back} />}>
      <Notice tone="done" text={`Birleşti. Tek kayıt kaldı: ${fullName(type)}.`} />
      {count > 1 && (
        <>
          <T v="heading">{`Bundan gerçekten ${count} tane var mı?`}</T>
          <T tint={color.quiet}>Varsa Tamam düğmesine bas. Daha az varsa fazla olanı kaldır.</T>
          {type.units.map((u) => <RemoveUnit key={u.toolId} unit={u} many />)}
        </>
      )}
    </Page>
  );
}

const STATUS = { available: 'Atölyede', lost: 'Kayıp', broken: 'Bozuk' } as const;

function RemoveUnit({ unit, many, onRemoved }: {
  unit: ToolUnit; many: boolean; onRemoved?: () => void;
}) {
  const { refresh } = useTools();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = many ? `${fullName(unit)}, numara ${unit.unitNo}` : fullName(unit);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.remove(unit.toolId);
      await refresh();
      onRemoved?.();
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.m }}>
      <View style={styles.unit}>
        <ToolPhoto path={unit.photoPath} category={unit.category} size={56} />
        <View style={{ flex: 1 }}>
          <T v="strong">{title}</T>
          <T v="small" tint={color.quiet}>
            {unit.status === 'out' ? `Dışarıda: ${unit.holderName}. Önce geri alınmalı.` : STATUS[unit.status]}
          </T>
        </View>
      </View>
      {error && <Notice tone="error" text={error} />}
      {asking ? (
        <>
          <T>Alet ve geçmişi listeden kalkar. Bu işlem geri alınamaz.</T>
          <Button kind="danger" busy={busy} onPress={submit}
            label={many ? `Evet, numara ${unit.unitNo} kaldırılsın` : 'Evet, kaldırılsın'} />
          <Button kind="plain" label="Vazgeç" disabled={busy} onPress={() => setAsking(false)} />
        </>
      ) : unit.status !== 'out' && (
        <Button kind="danger" label="Kaldır" onPress={() => setAsking(true)} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  section: { marginTop: space.l },
  unit: { flexDirection: 'row', alignItems: 'center', gap: space.m },
});
