import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import {
  findType, guesses, guessLabels, sameChoice, sizeMissing, splitSize, type Option, type PlannedItem,
} from '@/lib/plan';
import { fullName, searchTypes } from '@/lib/tools';
import type { ToolType } from '@/lib/types';
import { useDraft } from '@/state/draft';
import { color, space } from '@/theme';
import { NumberBadge } from './numbered-photo';
import { ToolPhoto } from './tool-photo';
import { Button, Card, Chip, Choice, Field, Icon, T } from './ui';

/** Fotoğraftan kesilen tek alet: adı, kaydı ve gerekirse sorusu. */
export function DraftCard({ planned, types, editing, no, onEdit }: {
  planned: PlannedItem; types: ToolType[]; editing: boolean; onEdit: (on: boolean) => void;
  /** Fotoğraftaki numarası; elle eklenende yok. */
  no?: number;
}) {
  const { update, remove } = useDraft();
  // Çok büyük yazıda ad fotoğrafın yanına sığmaz, kelime ortasından bölünür; altına geçer.
  const below = useWindowDimensions().fontScale >= 1.6;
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

  const unsure = !item.sure && !nameMissing && !editing;
  const shown = !unsure && (!!selected || (nameMissing && !editing));
  const status = nameMissing ? { text: 'Aletin adını yaz', tint: color.red }
    : !type ? { text: 'Listeye yeni eklenecek', tint: color.quiet }
    : selected?.kind === 'transfer' ? { text: 'Kayıt sana geçecek', tint: color.green }
    : selected?.kind === 'new_unit'
      ? { text: 'Listeye bir tane daha eklenecek', tint: color.quiet }
    : mine > 0
      ? { text: `Üstünde zaten ${mine} tane var, aynı aletse çıkar`, tint: color.amber }
    : null; // Listede var: söylenecek bir şey yok.

  // Yeni sanılan alet, listede ölçüsüyle duruyor olabilir; düzeltmeye girmeden de sorulur.
  const suggestions = (editing || (!type && !unsure)) && item.name.trim().length > 1
    ? searchTypes(item.name, types).filter((t) => t.typeId !== item.typeId).slice(0, 4) : [];
  // Tek seçenek varsa sorma. Atölyede varsa da sorma; "bu başka bir tane" düzenlemede durur.
  const ask = !!type && !unsure && options.length + mine > 1
    && (!selected || editing || item.choice !== null);

  return (
    <Card style={[{ gap: space.m }, !selected && !editing && styles.waiting]}>
      <View style={[styles.row, below && { flexWrap: 'wrap' }]}>
        <View>
          <ToolPhoto uri={item.cropUri} category={item.category} size={72} label={title} />
          {no && <View style={styles.no} accessible={false}><NumberBadge no={no} /></View>}
        </View>
        <Pressable style={[styles.name, below && { flexBasis: '100%' }]} accessibilityRole="button"
          accessibilityLabel={`${title}, ${shown && status ? `${status.text}, ` : ''}düzelt`}
          onPress={() => (editing ? close() : onEdit(true))}>
          <T v="strong">{title}</T>
          {shown && status && <T v="small" tint={status.tint}>{status.text}</T>}
          {!editing && <T v="small" tint={color.green} style={{ fontWeight: '700' }}>Düzelt</T>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${title}, çıkar`}
          onPress={() => remove(item.key)} style={[styles.remove, below && styles.corner]}>
          <Icon name="close" tint={color.quiet} />
        </Pressable>
      </View>

      {unsure && (
        <Guess text={sizeMissing(item, types) ? 'Ölçüsü okunmuyor. Hangisi?' : 'Emin değilim. Hangisi?'}
          list={guesses(item, types)} onPick={rename} onOther={() => onEdit(true)} />
      )}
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

/** Emin olunmayan alet: benzerlerden biri tek dokunuşla seçilir, hiçbiri değilse adı yazılır. */
function Guess({ text, list, onPick, onOther }: {
  text: string; list: ReturnType<typeof guesses>; onPick: (name: string, size: string | null) => void;
  onOther: () => void;
}) {
  const labels = guessLabels(list);
  const only = list.length === 1;
  return (
    <View style={{ gap: space.s }}>
      <T v="small" tint={color.amber} style={{ fontWeight: '700' }}>
        {only ? 'Emin değilim. Adı doğru mu?' : text}
      </T>
      <View style={styles.chips}>
        {list.map((g, i) => (
          <Button key={labels[i]} kind="plain" label={only ? 'Evet, doğru' : labels[i]}
            style={styles.guess} onPress={() => onPick(g.name, g.size)} />
        ))}
        <Button kind="plain" label={only ? 'Hayır, düzelt' : 'Başka'} style={styles.guess}
          onPress={onOther} />
      </View>
    </View>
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
  corner: { position: 'absolute', top: 0, right: 0 },
  name: { flex: 1, minHeight: 44, justifyContent: 'center', gap: 2 },
  no: { position: 'absolute', top: -10, left: -10 },
  guess: { flexGrow: 1, minWidth: 88 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
