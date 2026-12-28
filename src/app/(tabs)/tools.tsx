import { router, useScrollToTop } from 'expo-router';
import { memo, useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';

import { ToolPhoto } from '@/components/tool-photo';
import { Button, Chip, Empty, Icon, Loading, Notice, T } from '@/components/ui';
import { URGENCY } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { remaining, when } from '@/lib/dates';
import {
  countCategories, countFilters, fullName, inFilter, isLoaned, loaned, searchTypes, withoutSize,
  type Filter,
} from '@/lib/tools';
import type { ToolType, ToolUnit } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, MAX_WIDTH, radius, shadow, space } from '@/theme';

const FILTER: Record<Filter, string> = {
  available: 'Atölyede', out: 'Dışarıda', late: 'Geciken', lost: 'Kayıp', broken: 'Bozuk',
};

export default function Tools() {
  const me = useMe();
  const { types, loading, error, refresh } = useTools();
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const keyboard = useKeyboardState((s) => s.height);
  const list = useRef<FlatList<ToolType>>(null);
  useScrollToTop(list);

  // Uzun listede yazarken harfler takılmasın.
  const asked = useDeferredValue(query.trim());
  const result = useMemo(() => {
    const exact = searchTypes(asked, types, true);
    // Alet ölçüsü yazılmadan kaydedilmiş olabilir: "13 anahtar" yoksa bütün anahtarlar.
    const rest = exact.length > 0 ? '' : withoutSize(asked);
    return rest ? { matches: searchTypes(rest, types, true), noSize: true }
      : { matches: exact, noSize: false };
  }, [asked, types]);

  // Aranan alet seçili düğmenin altında yoksa sonuç boş görünmesin, seçim yok sayılsın.
  const { matches } = result;
  const inCategory = matches.filter((t) => t.category === category);
  const byCategory = inCategory.length > 0 ? inCategory : matches;
  const filters = countFilters(byCategory);
  const activeFilter = filters.some((f) => f.filter === filter) ? filter : null;
  const only = (some: ToolType[]) => (activeFilter
    ? some.filter((t) => t.units.some((u) => inFilter(u, activeFilter))) : some);
  const found = only(byCategory);
  const activeCategory = inCategory.length > 0 ? category : null;
  const categories = countCategories(only(matches));

  const search = (text: string) => {
    setQuery(text);
    list.current?.scrollToOffset({ offset: 0, animated: false });
  };
  const showAll = () => {
    setCategory(null);
    setFilter(null);
  };

  return (
    <View style={styles.page}>
      {backend.demo && <DemoBanner />}
      {types.length > 0 && <SearchBox value={query} onChange={search} />}
      <FlatList
        ref={list} data={found} keyExtractor={(t) => t.typeId} style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: space.xl + keyboard }]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={(
          <RefreshControl refreshing={refreshing} tintColor={color.green} onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }} />
        )}
        renderItem={({ item }) => (
          <TypeCard type={item} open={open === item.typeId} meId={me.id} everyone={asked !== ''}
            onToggle={setOpen} />
        )}
        ListHeaderComponent={(
          <>
            {(categories.length > 1 || activeCategory || activeFilter) && (
              <Chips>
                <Chip label="Hepsi" selected={!activeCategory && !activeFilter} onPress={showAll} />
                {categories.map((c) => (
                  <Chip key={c.name} label={`${c.name} ${c.count}`} selected={activeCategory === c.name}
                    onPress={() => setCategory(activeCategory === c.name ? null : c.name)} />
                ))}
              </Chips>
            )}
            {/* Aramada satırlar durumu zaten yazar; yer klavyeye ve sonuçlara kalsın. */}
            {(activeFilter || (!asked && countFilters(types).length > 1)) && (
              <Chips>
                {filters.map((f) => (
                  <Chip key={f.filter} label={`${FILTER[f.filter]} ${f.count}`}
                    selected={activeFilter === f.filter}
                    onPress={() => setFilter(activeFilter === f.filter ? null : f.filter)} />
                ))}
              </Chips>
            )}
            {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
            {result.noSize && matches.length > 0 && (
              <Notice text="Bu ölçü listede yok. Adı uyan aletler aşağıda, ölçüsü yazılmamış olabilir." />
            )}
          </>
        )}
        ListHeaderComponentStyle={styles.header}
        ListEmptyComponent={loading ? <Loading /> : types.length > 0 ? (
          <View style={{ gap: space.m }}>
            <Empty icon="magnify" title="Bulunamadı"
              text="Alet daha önce hiç alınmadıysa listede yoktur. Elindeyse Al ile fotoğrafını çek, listeye eklenir." />
            <Button kind="plain" label="Aramayı temizle" onPress={() => search('')} />
          </View>
        ) : error ? undefined : (
          <Empty icon="toolbox-outline" title="Liste henüz boş"
            text="İlk alet alındığında liste kendiliğinden oluşmaya başlar." />
        )}
      />
    </View>
  );
}

// Page içindekinin aynısı; Page kaydırılan sayfadır, uzun liste onun içine konamaz.
function DemoBanner() {
  return (
    <View style={styles.demo}>
      <T v="small" style={{ textAlign: 'center' }}>
        Deneme sürümü: kayıtlar geçici, tanıma sonucu örnek
      </T>
    </View>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return (
    <View style={styles.searchArea}>
      <View style={styles.search}>
        <Icon name="magnify" tint={color.quiet} />
        <TextInput accessibilityLabel="Alet ara" placeholder="Alet veya kişi ara"
          placeholderTextColor="#7D8A82" value={value} onChangeText={onChange} autoCorrect={false}
          returnKeyType="search" style={styles.input} />
        {value !== '' && (
          <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle"
            onPress={() => onChange('')} style={styles.clear}>
            <Icon name="close" tint={color.quiet} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={styles.chips} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

const go = (u: ToolUnit) => router.push({ pathname: '/tool/[id]', params: { id: u.toolId } });

const TypeCard = memo(function TypeCard({ type, open, meId, everyone, onToggle }: {
  type: ToolType; open: boolean; meId: string; everyone: boolean;
  onToggle: (typeId: string | null) => void;
}) {
  const single = type.units.length === 1;
  const lines = single ? [unitStatus(type.units[0], meId)] : typeStatus(type, meId, everyone);
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={[fullName(type), ...lines.map((l) => l.text)].join(', ')}
        accessibilityState={single ? undefined : { expanded: open }}
        onPress={() => (single ? go(type.units[0]) : onToggle(open ? null : type.typeId))}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
        <ToolPhoto path={type.photoPath} category={type.category} size={56} />
        <View style={{ flex: 1 }}>
          <T v="strong">{fullName(type)}</T>
          {(open ? lines.slice(0, 1) : lines).map((l) => <Line key={l.key} line={l} />)}
        </View>
        <Icon name={single ? 'chevron-right' : open ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />
      </Pressable>
      {open && !single && type.units.map((u) => {
        const line = unitStatus(u, meId);
        return (
          <Pressable key={u.toolId} accessibilityRole="button"
            accessibilityLabel={`Numara ${u.unitNo}, ${line.text}`} onPress={() => go(u)}
            style={({ pressed }) => [styles.unit, pressed && { opacity: 0.7 }]}>
            <T v="strong" style={{ minWidth: 28 }}>{u.unitNo}</T>
            <View style={{ flex: 1 }}><Line line={line} /></View>
            <Icon name="chevron-right" size={20} tint={color.quiet} />
          </Pressable>
        );
      })}
    </View>
  );
});

type StatusLine = { key: string; text: string; tint: string; late?: boolean };

function Line({ line: { text, tint, late } }: { line: StatusLine }) {
  return <T v="small" tint={tint} style={late && { fontWeight: '700' }}>{text}</T>;
}

function unitStatus(u: ToolUnit, meId: string): StatusLine {
  if (isLoaned(u)) {
    const left = remaining(u.dueAt);
    const late = left.urgency === 'late';
    // Satır "yarın" ile saatin arasından bölünmesin.
    const back = when(u.dueAt).replace(/ (?=\S+$)/, '\u00a0');
    return {
      key: u.toolId, late, tint: URGENCY[left.urgency],
      text: `${u.holderId === meId ? 'Sende' : u.holderName}, ${late ? left.text : `dönüş ${back}`}`,
    };
  }
  if (u.status === 'lost') return { key: u.toolId, text: 'Kayıp', tint: color.red };
  if (u.status === 'broken') return { key: u.toolId, text: 'Bozuk', tint: color.amber };
  return { key: u.toolId, text: 'Atölyede', tint: color.green };
}

/** Birden çok olan alet: kaçı yerinde, ötekiler kimde. Aramada (everyone) kişilerin hepsi yazılır. */
function typeStatus({ units }: ToolType, meId: string, everyone: boolean): StatusLine[] {
  const count = (status: ToolUnit['status']) => units.filter((u) => u.status === status).length;
  const here = count('available');
  const out = loaned(units);
  const shown = everyone || out.length <= 3 ? out : out.slice(0, 2);
  const more = out.length - shown.length;
  const lines: StatusLine[] = [
    { key: 'here', tint: here ? color.green : color.quiet,
      text: here === units.length ? `${here} tanesi de atölyede`
        : here ? `${units.length} taneden ${here} tanesi atölyede`
        : `${units.length} taneden hiçbiri atölyede değil` },
    ...shown.map((u) => unitStatus(u, meId)),
  ];
  if (more) lines.push({ key: 'more', text: `${more} tanesi daha dışarıda`, tint: color.quiet });
  if (count('lost')) lines.push({ key: 'lost', text: `${count('lost')} tanesi kayıp`, tint: color.red });
  if (count('broken')) lines.push({ key: 'broken', text: `${count('broken')} tanesi bozuk`, tint: color.amber });
  return lines;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.page },
  demo: { backgroundColor: color.yellowTint, paddingVertical: 6, paddingHorizontal: space.l },
  searchArea: {
    paddingHorizontal: space.l, paddingVertical: space.s, width: '100%', maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  search: {
    flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingLeft: space.m,
    borderWidth: 1, borderColor: color.line, borderRadius: radius.s, backgroundColor: color.surface,
  },
  input: {
    flex: 1, minWidth: 0, alignSelf: 'stretch', paddingHorizontal: space.s,
    paddingVertical: space.s, fontSize: 16, color: color.ink,
  },
  clear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  content: {
    paddingHorizontal: space.l, gap: space.s, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center',
  },
  header: { gap: space.s, paddingBottom: space.xs },
  // Düğmeler sayfa kenarına kadar kaysın.
  chips: { marginHorizontal: -space.l, flexGrow: 0 },
  chipRow: { gap: space.s, paddingHorizontal: space.l },
  card: { backgroundColor: color.surface, borderRadius: radius.m, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m },
  unit: {
    flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 48, paddingHorizontal: space.l,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line,
  },
});
