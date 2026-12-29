import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Ring } from '@/components/ring';
import { ToolPhoto } from '@/components/tool-photo';
import { Card, Chip, Empty, Icon, Loading, Notice, Page, T, type IconName } from '@/components/ui';
import { backend } from '@/lib/backend';
import { dayName } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { fullName } from '@/lib/tools';
import type { Summary, SummaryTool } from '@/lib/types';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

const PERIODS = [30, 7];
/** Bundan az dönüşte tek alet yüzdeyi çok oynatır; yüzde yerine "6/7" yazar. */
const ENOUGH = 20;
/** Listelerin önce bu kadarı görünür. */
const SHOWN = 3;

const percent = (part: number, all: number) => Math.round((part / all) * 100);

/** Sorumlunun özeti. Kişi adı yoktur: aletleri anlatır, insanları karşılaştırmaz. */
export default function SummaryScreen() {
  const [days, setDays] = useState(PERIODS[0]);
  const [data, setData] = useState<{ days: number; summary: Summary } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const summary = await backend.summary(days);
      setData({ days, summary });
      setError(null);
    } catch (e) {
      setError(toAppError(e).message);
    }
  }, [days]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // Öbür dönemin sayıları yeni seçilen dönemin altında durmasın.
  const s = data?.days === days ? data.summary : null;
  return (
    <Page>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {PERIODS.map((d) => (
          <Chip key={d} label={`Son ${d} gün`} selected={d === days} onPress={() => setDays(d)} />
        ))}
      </View>
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={load} />}
      {!s && !error && <Loading />}
      {s && s.returns === 0 && (
        <Empty icon="chart-donut" title="Bu dönemde dönen alet yok"
          text="Aletler alınıp bırakıldıkça burası kendiliğinden dolar." />
      )}
      {s && s.returns > 0 && <OnTime summary={s} days={days} />}

      {s && s.short.length > 0 && (
        <Section title="Yetişmeyen aletler" note={`Günün çoğunda hiçbiri atölyede değildi. ${s.days} iş günü sayıldı.`}
          items={s.short} row={(t) => ({
            value: `${t.days} gün`, share: t.days / s.days, fill: color.yellow, track: color.yellowTint,
            detail: `${t.units} tane var${t.handovers ? `, ${t.handovers} kez elden ele geçti` : ''}`,
          })} />
      )}
      {s && s.late.length > 0 && (
        <Section title="Geç dönen aletler" items={s.late} row={(t) => ({
          value: `${t.late} kez`, share: t.late / t.returns, fill: color.red, track: color.redTint,
          detail: `Toplam ${t.returns} dönüş`,
        })} />
      )}
      {s && s.returns > 0 && s.short.length + s.late.length === 0 && (
        <Notice tone="done" text="Sık geç dönen veya yetişmeyen alet yok." />
      )}
      {s && s.idle.length > 0 && (
        <Section title="60 gündür alınmayanlar" note="Yerinde duruyor mu, bir bak." items={s.idle}
          row={(t) => ({ detail: `En son ${dayName(t.lastTaken)} alındı` })} />
      )}
    </Page>
  );
}

/** Halka: bu dönemin dönüşleri. Yanında sayılar ve bir önceki döneme göre değişim. */
function OnTime({ summary: s, days }: { summary: Summary; days: number }) {
  const late = s.returns - s.onTime;
  const now = percent(s.onTime, s.returns);
  const before = percent(s.onTimeBefore, s.returnsBefore);
  const comparable = Math.min(s.returns, s.returnsBefore) >= ENOUGH;
  const change = now - before;
  const trend: { icon: IconName; tint: string; text: string } =
    change > 0 ? { icon: 'trending-up', tint: color.green, text: `${change} puan daha iyi` }
    : change < 0 ? { icon: 'trending-down', tint: color.red, text: `${-change} puan daha kötü` }
    : { icon: 'trending-neutral', tint: color.quiet, text: 'Değişmedi' };
  const main = s.returns >= ENOUGH ? `%${now}` : `${s.onTime}/${s.returns}`;
  return (
    <Card style={styles.onTime}>
      <Ring good={s.onTime} total={s.returns} text={main} />
      <View style={styles.numbers} accessible
        accessibilityLabel={`${s.returns} dönüşten ${s.onTime} tanesi zamanında, ${late} tanesi geç${
          comparable ? `. Önceki ${days} gün yüzde ${before}, ${trend.text}` : ''}`}>
        <T v="heading">Zamanında dönüş</T>
        <View>
          <Count fill={color.green} count={s.onTime} label="zamanında" />
          <Count fill={color.red} count={late} label="geç" />
        </View>
        {comparable && (
          <View style={styles.trend}>
            <Icon name={trend.icon} size={22} tint={trend.tint} />
            <View style={{ flex: 1 }}>
              <T v="small" tint={trend.tint} style={{ fontWeight: '700' }}>{trend.text}</T>
              <T v="small" tint={color.quiet}>{`Önceki ${days} gün %${before}`}</T>
            </View>
          </View>
        )}
      </View>
    </Card>
  );
}

function Count({ fill, count, label }: { fill: string; count: number; label: string }) {
  return (
    <View style={styles.count}>
      <View style={[styles.dot, { backgroundColor: fill }]} />
      <T><T style={{ fontWeight: '700' }}>{count}</T>{` ${label}`}</T>
    </View>
  );
}

type Row = { detail: string; value?: string } & (
  { share: number; fill: string; track: string } | { share?: undefined; fill?: undefined; track?: undefined });

function Section<Item extends SummaryTool>({ title, note, items, row }: {
  title: string; note?: string; items: Item[]; row: (item: Item) => Row;
}) {
  const { units } = useTools();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <>
      <View style={{ marginTop: space.s }}>
        <T v="heading">{title}</T>
        {note && <T v="small" tint={color.quiet}>{note}</T>}
      </View>
      <Card style={{ paddingVertical: space.xs }}>
        {shown.map((item, i) => {
          const { detail, value, share, fill, track } = row(item);
          const unit = units.find((u) => u.toolId === item.toolId);
          const name = fullName(item);
          return (
            <Pressable key={item.toolId} accessibilityRole="button"
              accessibilityLabel={[name, value, detail].filter(Boolean).join(', ')}
              onPress={() => router.navigate({ pathname: '/tool/[id]', params: { id: item.toolId } })}
              style={({ pressed }) => [styles.row, i > 0 && styles.line, pressed && { opacity: 0.7 }]}>
              <ToolPhoto path={unit?.photoPath} category={unit?.category} size={48} />
              <View style={{ flex: 1 }}>
                <View style={styles.name}>
                  <T v="strong" style={{ flexShrink: 1 }}>{name}</T>
                  {value && <T v="strong">{value}</T>}
                </View>
                <T v="small" tint={color.quiet}>{detail}</T>
                {share !== undefined && (
                  <View style={[styles.track, { backgroundColor: track }]}>
                    <View style={[styles.fill, { width: `${Math.min(share, 1) * 100}%`, backgroundColor: fill }]} />
                  </View>
                )}
              </View>
              <Icon name="chevron-right" tint={color.quiet} />
            </Pressable>
          );
        })}
        {items.length > SHOWN && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }}
            onPress={() => setAll(!all)}
            style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
            <T v="strong" tint={color.green}>
              {all ? 'Daha az göster' : `${items.length - SHOWN} alet daha göster`}
            </T>
          </Pressable>
        )}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  // Yazı büyütülmüşse sayılar halkanın altına iner.
  onTime: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.l },
  numbers: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: space.s },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 12, height: 12, borderRadius: 6 },
  trend: { flexDirection: 'row', gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  name: { flexDirection: 'row', justifyContent: 'space-between', gap: space.s },
  track: { height: 8, borderRadius: 4, marginTop: space.s, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  more: {
    minHeight: 48, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
