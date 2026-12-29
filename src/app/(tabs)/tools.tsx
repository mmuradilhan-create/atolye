import { router, useScrollToTop } from 'expo-router';
import { memo, useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';

import { ToolPhoto } from '@/components/tool-photo';
import {
  Button, Chip, DemoBanner, Empty, Icon, Loading, Notice, T, type IconName,
} from '@/components/ui';
import { shownName, URGENCY } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { remaining, when } from '@/lib/dates';
import {
  countCategories, countFilters, foldText, fullName, inFilter, isLoaned, loaned, searchTypes,
  withoutSize, type Filter,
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
    // Adla bulunmayıp kişiyle bulunduysa o kişinin üstündekiler aranıyordur.
    const person = exact.length > 0 && searchTypes(asked, types).length === 0 ? asked : null;
    return rest ? { matches: searchTypes(rest, types, true), noSize: true, person }
      : { matches: exact, noSize: false, person };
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
            filter={activeFilter} person={result.person} onToggle={setOpen} />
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

function SearchBox({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return (
    <View style={styles.searchArea}>
      <View style={styles.search}>
        <Icon name="magnify" tint={color.quiet} />
        <TextInput accessibilityLabel="Alet ara" placeholder="Alet veya kişi ara"
          placeholderTextColor={color.hint} value={value} onChangeText={onChange} autoCorrect={false}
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

const go = (u: ToolUnit) => router.navigate({ pathname: '/tool/[id]', params: { id: u.toolId } });

/** person: aramada yazılan söz; içinde kişinin adı geçiyordur ("Ahmet'te matkap"). */
function isHeldBy(u: ToolUnit, person: string): boolean {
  const holder = foldText(u.holderName ?? '');
  return holder !== '' && person.split(/\s+/).some((word) => {
    const name = foldText(word.split(/['’]/)[0]);
    return name !== '' && holder.includes(name);
  });
}

/** Aynı aletten çok varsa satır, seçili duruma ya da aranan kişiye uyanları anlatır. */
const TypeCard = memo(function TypeCard({ type, open, meId, everyone, filter, person, onToggle }: {
  type: ToolType; open: boolean; meId: string; everyone: boolean;
  filter: Filter | null; person: string | null;
  onToggle: (typeId: string | null) => void;
}) {
  const wanted = type.units.filter((u) =>
    (!filter || inFilter(u, filter)) && (!person || isHeldBy(u, person)));
  const units = wanted.length > 0 ? wanted : type.units;
  const many = type.units.length > 1;
  const single = units.length === 1;
  const lines = !single ? typeStatus(units, type.units.length, meId, everyone)
    : [...(many ? [numberLine(units[0])] : []), unitStatus(units[0], meId)];
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={[fullName(type), ...lines.map(spoken)].join(', ')}
        accessibilityState={single ? undefined : { expanded: open }}
        onPress={() => (single ? go(units[0]) : onToggle(open ? null : type.typeId))}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
        <ToolPhoto category={type.category}
          path={(single ? units[0].photoPath : null) ?? type.photoPath} />
        <View style={{ flex: 1 }}>
          <T v="strong">{shownName(type)}</T>
          {(open && !single ? lines.slice(0, 1) : lines).map((l) => <Line key={l.key} line={l} />)}
        </View>
        <Icon name={single ? 'chevron-right' : open ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />
      </Pressable>
      {open && !single && units.map((u) => {
        const line = unitStatus(u, meId);
        return (
          <Pressable key={u.toolId} accessibilityRole="button"
            accessibilityLabel={`Numara ${u.unitNo}, ${spoken(line)}`} onPress={() => go(u)}
            style={({ pressed }) => [styles.unit, pressed && { opacity: 0.7 }]}>
            <ToolPhoto path={u.photoPath} category={u.category} size={44} />
            <View style={{ flex: 1 }}>
              <T v="small" style={{ fontWeight: '600' }}>{`Numara ${u.unitNo}`}</T>
              <Line line={line} />
            </View>
            <Icon name="chevron-right" size={20} tint={color.quiet} />
          </Pressable>
        );
      })}
    </View>
  );
});

/** back: dönüş zamanı. Satıra sığmazsa kişinin adından sonra bölünür. */
type StatusLine = {
  key: string; text: string; back?: string; tint: string; icon?: IconName; late?: boolean;
};

const spoken = ({ text, back }: StatusLine) => (back ? `${text}, ${back}` : text);

function Line({ line: { text, back, tint, icon, late } }: { line: StatusLine }) {
  const style = { flexShrink: 1, fontWeight: late ? '700' : undefined } as const;
  return (
    <View style={styles.line}>
      {icon && <View style={styles.lineIcon}><Icon name={icon} size={16} tint={tint} /></View>}
      <View style={styles.lineText}>
        <T v="small" tint={tint} style={style}>{back ? `${text},` : text}</T>
        {back && <T v="small" tint={tint} style={style}>{back}</T>}
      </View>
    </View>
  );
}

const numberLine = (u: ToolUnit): StatusLine => ({
  key: 'no', text: `Numara ${u.unitNo}`, tint: color.quiet,
});

const LOST = { tint: color.red, icon: 'alert-circle-outline' } as const;
const BROKEN = { tint: color.amber, icon: 'wrench-outline' } as const;
const HERE = { tint: color.green, icon: 'check-circle-outline' } as const;

function unitStatus(u: ToolUnit, meId: string): StatusLine {
  const key = u.toolId;
  if (isLoaned(u)) {
    const left = remaining(u.dueAt);
    const late = left.urgency === 'late';
    const mine = u.holderId === meId;
    return {
      key, late, tint: URGENCY[left.urgency],
      icon: late ? 'clock-alert-outline' : mine ? 'hand-back-right-outline' : 'account-outline',
      text: mine ? 'Sende' : u.holderName, back: late ? left.text : `dönüş ${when(u.dueAt)}`,
    };
  }
  if (u.status === 'lost') return { key, text: 'Kayıp', ...LOST };
  if (u.status === 'broken') return { key, text: 'Bozuk', ...BROKEN };
  return { key, text: 'Atölyede', ...HERE };
}

/**
 * Birden çok olan alet: total taneden kaçı yerinde, ötekiler kimde. Aramada (everyone) kişilerin
 * hepsi yazılır. units seçili duruma uyanlarsa yalnızca onlar anlatılır.
 */
function typeStatus(
  units: ToolUnit[], total: number, meId: string, everyone: boolean,
): StatusLine[] {
  const count = (status: ToolUnit['status']) => units.filter((u) => u.status === status).length;
  const here = count('available');
  const out = loaned(units);
  const shown = everyone || out.length <= 3 ? out : out.slice(0, 2);
  const more = out.length - shown.length;
  const lines: StatusLine[] = shown.map((u) => unitStatus(u, meId));
  if (here) {
    lines.unshift({ key: 'here', ...HERE,
      text: here === total ? `${here} tanesi de atölyede` : `${total} taneden ${here} tanesi atölyede` });
  } else if (units.length === total) {
    lines.unshift({ key: 'here', tint: color.quiet, text: `${total} taneden hiçbiri atölyede değil` });
  }
  if (more) lines.push({ key: 'more', text: `${more} tanesi daha dışarıda`, tint: color.quiet });
  if (count('lost')) lines.push({ key: 'lost', text: `${count('lost')} tanesi kayıp`, ...LOST });
  if (count('broken')) lines.push({ key: 'broken', text: `${count('broken')} tanesi bozuk`, ...BROKEN });
  return lines;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.page },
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
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.s, paddingRight: space.m,
  },
  line: { flexDirection: 'row', gap: space.xs },
  lineIcon: { paddingTop: 2 },
  lineText: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xs },
  unit: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 60, paddingVertical: space.s,
    // Küçük fotoğraf üstteki büyüğün ortasına gelsin.
    paddingLeft: space.s + 10, paddingRight: space.m,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line,
  },
});
