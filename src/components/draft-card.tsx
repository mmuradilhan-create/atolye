import { Pressable, StyleSheet, View } from 'react-native';

import { sameChoice, type Option, type PlannedItem } from '@/lib/plan';
import { fullName, matchType, searchTypes } from '@/lib/tools';
import type { ToolType } from '@/lib/types';
import { useDraft } from '@/state/draft';
import { color, radius, space } from '@/theme';
import { ToolPhoto } from './tool-photo';
import { Button, Card, Choice, Field, Icon, T } from './ui';

/** Fotoğraftan kesilen tek alet: adı, kaydı ve gerekirse sorusu. */
export function DraftCard({ planned, types, editing, onEdit }: {
  planned: PlannedItem; types: ToolType[]; editing: boolean; onEdit: (on: boolean) => void;
}) {
  const { update, remove } = useDraft();
  const { item, options, selected, available, nameMissing } = planned;
  const type = types.find((t) => t.typeId === item.typeId);
  const title = nameMissing ? 'Adı yazılmadı' : fullName(item);

  const rename = (name: string, size: string | null) => {
    const match = matchType(name, size, types);
    update(item.key, {
      name, size, sure: true, choice: null, typeId: match?.typeId ?? null,
      category: match?.category ?? item.category,
    });
  };

  const status = nameMissing ? { text: 'Aletin adını yaz', tint: color.red }
    : !item.sure ? { text: 'Emin değilim, adını kontrol et', tint: color.amber }
    : !type ? { text: 'Listeye yeni eklenecek', tint: color.quiet }
    : selected?.kind === 'transfer'
      ? { text: 'Kayıt sana geçecek', tint: color.green }
    : selected?.kind === 'new_unit'
      ? { text: `Yeni kayıt: ${type.name} ${Math.max(...type.units.map((u) => u.unitNo)) + 1}`, tint: color.quiet }
    : { text: `Listede var, atölyede ${available} tane`, tint: color.green };

  const suggestions = editing && item.name.trim().length > 1
    ? searchTypes(item.name, types).filter((t) => t.typeId !== item.typeId).slice(0, 4) : [];
  // Tek seçenek varsa sorma. Atölyede varsa da sorma; "bu başka bir tane" düzenlemede durur.
  const ask = !!type && options.length > 1 && (!selected || editing || item.choice !== null);

  return (
    <Card style={[{ gap: space.m }, !selected && !editing && styles.waiting]}>
      <View style={styles.row}>
        <ToolPhoto uri={item.cropUri} category={item.category} size={84} label={title} />
        <Pressable style={{ flex: 1, gap: 2 }} accessibilityRole="button"
          accessibilityLabel={`${title}, düzenle`} onPress={() => onEdit(!editing)}>
          <T v="strong">{title}</T>
          {(selected || nameMissing) && <T v="small" tint={status.tint}>{status.text}</T>}
          {!editing && <T v="small" tint={color.green} style={{ fontWeight: '700' }}>Düzelt</T>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title}, çıkar`}
          onPress={() => remove(item.key)} style={styles.remove}>
          <Icon name="close" tint={color.quiet} />
        </Pressable>
      </View>

      {editing && (
        <View style={{ gap: space.m }}>
          <Field label="Aletin adı" value={item.name} autoFocus={nameMissing} maxLength={80}
            placeholder="Örneğin kargaburun" onChangeText={(t) => rename(t, item.size)} />
          {suggestions.length > 0 && (
            <View style={{ gap: space.xs }}>
              <T v="small" tint={color.quiet}>Listeden seç</T>
              <View style={styles.chips}>
                {suggestions.map((t) => (
                  <Pressable key={t.typeId} accessibilityRole="button" style={styles.chip}
                    onPress={() => { rename(t.name, t.size); onEdit(false); }}>
                    <T v="small">{fullName(t)}</T>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          <Field label="Ölçü (varsa)" value={item.size ?? ''} maxLength={40} placeholder="13 mm"
            onChangeText={(t) => rename(item.name, t || null)} />
        </View>
      )}

      {ask && (
        <View style={{ gap: space.s }} accessibilityRole="radiogroup">
          <T v="small">
            {available > 0 ? 'Hangisi?' : 'Atölyede kayıtlı kalmadı. Elindeki hangisi?'}
          </T>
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
      {!!type && options.length === 1 && !selected && (
        <View style={{ gap: space.s }}>
          <T v="small">Bu aletten zaten sende görünüyor. İkinci bir tane mi aldın?</T>
          <Button kind="plain" label="Evet, bu başka bir tane"
            onPress={() => update(item.key, { choice: options[0].choice })} />
          <Button kind="plain" label="Hayır, listeden çıkar" onPress={() => remove(item.key)} />
        </View>
      )}
      {editing && <Button kind="plain" label="Tamam" disabled={nameMissing} onPress={() => onEdit(false)} />}
    </Card>
  );
}

function describe({ choice, unit }: Option, type: ToolType): { label: string; detail?: string } {
  if (choice.kind === 'existing') return { label: 'Atölyedekilerden biri' };
  if (choice.kind !== 'transfer' || !unit) {
    return { label: 'Yeni bir tane', detail: 'Daha önce kaydedilmemiş' };
  }
  const no = type.units.length > 1 ? `${type.name} ${unit.unitNo}, ` : '';
  if (unit.holderName) {
    return { label: 'Ondan devraldım', detail: `${no}${unit.holderName} üstünde görünüyor` };
  }
  return unit.status === 'lost'
    ? { label: 'Kayıp olanı buldum', detail: `${no}kayıp görünüyor` }
    : { label: 'Bozuk olanı aldım', detail: `${no}bozuk görünüyor` };
}

const styles = StyleSheet.create({
  waiting: { borderWidth: 2, borderColor: color.yellow },
  row: { flexDirection: 'row', gap: space.m, alignItems: 'center' },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: {
    minHeight: 40, justifyContent: 'center', paddingHorizontal: space.m, borderRadius: radius.l,
    backgroundColor: color.greenTint,
  },
});
