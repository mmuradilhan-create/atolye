import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ToolPhoto } from '@/components/tool-photo';
import { Chip, Empty, Field, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { remaining } from '@/lib/dates';
import { countCategories, fullName, isLoaned, searchTypes } from '@/lib/tools';
import type { ToolType, ToolUnit } from '@/lib/types';
import { useTools } from '@/state/tools';
import { color, radius, shadow, space } from '@/theme';

export default function Tools() {
  const { types, loading, error, refresh } = useTools();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const matches = searchTypes(query, types);
  const categories = countCategories(matches);
  // Aranan alet seçili kategoride yoksa sonuç boş görünmesin, hepsi gösterilsin.
  const active = categories.some((c) => c.name === category) ? category : null;
  const found = active ? matches.filter((t) => t.category === active) : matches;

  return (
    <Page refreshing={refreshing} onRefresh={async () => {
      setRefreshing(true);
      await refresh();
      setRefreshing(false);
    }}>
      {types.length > 0 && (
        <Field label="Alet ara" placeholder="Pense, 13 mm, elektrikli…" value={query}
          onChangeText={setQuery} autoCorrect={false} clearButtonMode="while-editing" />
      )}
      {countCategories(types).length > 1 && categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          style={styles.categories} contentContainerStyle={styles.categoryRow}>
          <Chip label="Hepsi" selected={!active} onPress={() => setCategory(null)} />
          {categories.map((c) => (
            <Chip key={c.name} label={`${c.name} ${c.count}`} selected={active === c.name}
              onPress={() => setCategory(c.name)} />
          ))}
        </ScrollView>
      )}
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
      {loading ? <Loading /> : types.length === 0 && !error ? (
        <Empty icon="toolbox-outline" title="Liste henüz boş"
          text="İlk alet alındığında liste kendiliğinden oluşmaya başlar." />
      ) : found.length === 0 && query ? (
        <Empty icon="magnify" title="Bulunamadı" text="Başka bir ad dene." />
      ) : found.map((t) => (
        <TypeCard key={t.typeId} type={t} open={open === t.typeId}
          onToggle={() => setOpen(open === t.typeId ? null : t.typeId)} />
      ))}
    </Page>
  );
}

const go = (u: ToolUnit) => router.push({ pathname: '/tool/[id]', params: { id: u.toolId } });

function TypeCard({ type, open, onToggle }: { type: ToolType; open: boolean; onToggle: () => void }) {
  const single = type.units.length === 1;
  const here = type.units.filter((u) => u.status === 'available').length;
  const summary = single ? unitStatus(type.units[0])
    : { text: `${type.units.length} taneden ${here} tanesi atölyede`, tint: here ? color.green : color.quiet };
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${fullName(type)}, ${summary.text}`}
        accessibilityState={single ? undefined : { expanded: open }}
        onPress={() => (single ? go(type.units[0]) : onToggle())}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
        <ToolPhoto path={type.photoPath} category={type.category} size={56} />
        <View style={{ flex: 1 }}>
          <T v="strong">{fullName(type)}</T>
          <T v="small" tint={summary.tint}>{summary.text}</T>
        </View>
        <Icon name={single ? 'chevron-right' : open ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />
      </Pressable>
      {open && !single && type.units.map((u) => {
        const s = unitStatus(u);
        return (
          <Pressable key={u.toolId} accessibilityRole="button" onPress={() => go(u)}
            style={({ pressed }) => [styles.unit, pressed && { opacity: 0.7 }]}>
            <T v="strong" style={{ width: 28 }}>{u.unitNo}</T>
            <T v="small" tint={s.tint} style={{ flex: 1 }}>{s.text}</T>
            <Icon name="chevron-right" size={20} tint={color.quiet} />
          </Pressable>
        );
      })}
    </View>
  );
}

function unitStatus(u: ToolUnit): { text: string; tint: string } {
  if (isLoaned(u)) {
    const left = remaining(u.dueAt);
    return {
      text: `${u.holderName}, ${left.text}`, tint: left.urgency === 'late' ? color.red : color.quiet,
    };
  }
  if (u.status === 'lost') return { text: 'Kayıp', tint: color.red };
  if (u.status === 'broken') return { text: 'Bozuk', tint: color.amber };
  return { text: 'Atölyede', tint: color.green };
}

const styles = StyleSheet.create({
  // Düğmeler sayfa kenarına kadar kaysın.
  categories: { marginHorizontal: -space.l, flexGrow: 0 },
  categoryRow: { gap: space.s, paddingHorizontal: space.l },
  card: { backgroundColor: color.surface, borderRadius: radius.m, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m },
  unit: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 48, paddingHorizontal: space.l,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line,
  },
});
