import { Pressable, StyleSheet, View } from 'react-native';

import { findType, sameChoice, splitSize, type Option, type PlannedItem } from '@/lib/plan';
import { fullName, searchTypes } from '@/lib/tools';
import type { ToolType } from '@/lib/types';
import { useDraft } from '@/state/draft';
import { color, space } from '@/theme';
import { ToolPhoto } from './tool-photo';
import { Button, Card, Chip, Choice, Field, Icon, T } from './ui';

/** Fotoğraftan kesilen tek alet: adı, kaydı ve gerekirse sorusu. */
export function DraftCard({ planned, types, editing, onEdit }: {
  planned: PlannedItem; types: ToolType[]; editing: boolean; onEdit: (on: boolean) => void;
}) {
  const { update, remove } = useDraft();
  const { item, options, selected, available, mine, nameMissing } = planned;
  const type = types.find((t) => t.typeId === item.typeId);
  const title = !nameMissing ? fullName(item) : editing ? 'Yeni alet' : 'Adı yazılmadı';

  const rename = (name: string, size: string | null) => {
    const match = findType(name, size, types);
    update(item.key, {
      name, size, sure: true, choice: null, typeId: match?.typeId ?? null,
      category: match?.category ?? item.category,
    });
  };
  /** Ad yazılıp bitince: listedeki alet kendi adını alır, ada yazılan ölçü kendi kutusuna geçer. */
  const tidy = () => {
    const { name, size } = type ?? splitSize(item.name, item.size);
    update(item.key, { name, size, sure: true });
  };
  const close = () => { tidy(); onEdit(false); };

  const shown = !!selected || (nameMissing && !editing);
  const status = nameMissing ? { text: 'Aletin adını yaz', tint: color.red }
    : !item.sure ? { text: 'Emin değilim, adını kontrol et', tint: color.amber }
    : !type ? { text: 'Listeye yeni eklenecek', tint: color.quiet }
    : selected?.kind === 'transfer' ? { text: 'Kayıt sana geçecek', tint: color.green }
    : selected?.kind === 'new_unit'
      ? { text: 'Listeye bir tane daha eklenecek', tint: color.quiet }
    : mine > 0
      ? { text: `Üstünde zaten ${mine} tane var, aynı aletse çıkar`, tint: color.amber }
    : { text: 'Listede var', tint: color.green };

  // Yeni sanılan alet, listede ölçüsüyle duruyor olabilir; düzeltmeye girmeden de sorulur.
  const suggestions = (editing || !type) && item.name.trim().length > 1
    ? searchTypes(item.name, types).filter((t) => t.typeId !== item.typeId).slice(0, 4) : [];
  // Tek seçenek varsa sorma. Atölyede varsa da sorma; "bu başka bir tane" düzenlemede durur.
  const ask = !!type && options.length + mine > 1
    && (!selected || editing || item.choice !== null);

  return (
    <Card style={[{ gap: space.m }, !selected && !editing && styles.waiting]}>
      <View style={styles.row}>
        <ToolPhoto uri={item.cropUri} category={item.category} size={84} label={title} />
        <Pressable style={{ flex: 1, gap: 2 }} accessibilityRole="button"
          accessibilityLabel={`${title}, ${shown ? `${status.text}, ` : ''}düzelt`}
          onPress={() => (editing ? close() : onEdit(true))}>
          <T v="strong">{title}</T>
          {shown && <T v="small" tint={status.tint}>{status.text}</T>}
          {!editing && <T v="small" tint={color.green} style={{ fontWeight: '700' }}>Düzelt</T>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title}, çıkar`}
          onPress={() => remove(item.key)} style={styles.remove}>
          <Icon name="close" tint={color.quiet} />
        </Pressable>
      </View>

      {editing && (
        <Field label="Aletin adı" value={item.name} autoFocus={nameMissing} maxLength={80}
          placeholder="Örneğin kargaburun" onChangeText={(t) => rename(t, item.size)} />
      )}
      {suggestions.length > 0 && (
        <View style={{ gap: space.xs }}>
          <T v="small" tint={color.quiet}>{editing ? 'Listeden seç' : 'Listedeki bunlardan biriyse seç'}</T>
          <View style={styles.chips}>
            {suggestions.map((t) => (
              <Chip key={t.typeId} label={fullName(t)}
                onPress={() => { rename(t.name, t.size); onEdit(false); }} />
            ))}
          </View>
        </View>
      )}
      {editing && (
        <Field label="Ölçü (varsa)" value={item.size ?? ''} maxLength={40} placeholder="13 mm"
          onFocus={tidy} onChangeText={(t) => rename(item.name, t || null)} />
      )}

      {ask && (
        <View style={{ gap: space.s }} accessibilityRole="radiogroup">
          <T v="strong">
            {available > 0 ? 'Elindeki hangisi?' : 'Kayıtlara göre atölyede kalmadı. Elindeki hangisi?'}
          </T>
          {mine > 0 && (
            <Choice label="Zaten üstümde olan" detail="Listeden çıkar, ikinci kez kaydedilmesin"
              selected={false} onPress={() => remove(item.key)} />
          )}
          {options.map((o) => {
            const text = describe(o, type);
            return (
              <Choice key={text.label + (o.unit?.toolId ?? '')} {...text}
                selected={sameChoice(o.choice, selected)}
                onPress={() => update(item.key, { choice: o.choice })} />
            );
          })}
        </View>
      )}
      {editing && <Button kind="plain" label="Tamam" disabled={nameMissing} onPress={close} />}
    </Card>
  );
}

function describe({ choice, unit }: Option, type: ToolType): { label: string; detail?: string } {
  if (choice.kind === 'existing') return { label: 'Atölyedekilerden biri' };
  if (choice.kind !== 'transfer' || !unit) {
    return { label: 'Yeni bir tane', detail: 'Daha önce kaydedilmemiş' };
  }
  const no = type.units.length > 1 ? ` (${type.name} ${unit.unitNo})` : '';
  if (unit.holderName) {
    return { label: `Devraldım: ${unit.holderName}`, detail: `Şu an onun üstünde görünüyor${no}` };
  }
  return unit.status === 'lost'
    ? { label: 'Kayıp olanı buldum', detail: `Kayıp görünüyor${no}` }
    : { label: 'Bozuk olanı aldım', detail: `Bozuk görünüyor${no}` };
}

const styles = StyleSheet.create({
  waiting: { borderWidth: 2, borderColor: color.yellow },
  row: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
