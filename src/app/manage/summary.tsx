import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DayChart } from '@/components/day-chart';
import { MoreButton } from '@/components/more-button';
import { ToolPhoto } from '@/components/tool-photo';
import { Card, Chip, Empty, Icon, Loading, Notice, Page, T, type IconName } from '@/components/ui';
import { backend } from '@/lib/backend';
import { dayName } from '@/lib/dates';
import { toAppError } from '@/lib/errors';
import { fullName } from '@/lib/tools';
import type { Alerts, Summary, SummaryTool } from '@/lib/types';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

const PERIODS = [30, 7];
/** Bundan az dönüşte tek alet yüzdeyi çok oynatır; yüzde yerine dönüşler tek tek sayılır. */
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
  const taken = !!s && s.daily.some((d) => d.taken);
  const few = !!s && s.returns < ENOUGH;
  // Çok dönüşü olan atölyede tek gecikme listeyi doldurmasın; az dönüşü olanda her biri görünsün.
  const late = s?.late.filter((t) => few || t.late > 1) ?? [];
  return (
    <Page>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {PERIODS.map((d) => (
          <Chip key={d} label={`Son ${d} gün`} selected={d === days} onPress={() => setDays(d)} />
        ))}
      </View>
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={load} />}
      {!s && !error && <Loading />}
      {s && !taken && s.returns === 0 && (
        <Empty icon="chart-bar" title="Bu dönemde alınan alet yok"
          text="Aletler alınıp bırakıldıkça burası kendiliğinden dolar." />
      )}
      {s && s.returns > 0 && <Returns summary={s} days={days} />}
      {s && (taken || s.returns > 0) && <Checks summary={s} />}
      {s && taken && <Card><DayChart key={days} days={s.daily} /></Card>}

      {s && s.short.length > 0 && (
        <Section title="Yetişmeyen aletler" note={`Günün çoğunda hiçbiri atölyede değildi. ${s.days} iş günü sayıldı.`}
          items={s.short} row={(t) => ({
            value: `${t.days} gün`, share: t.days / s.days,
            detail: `${t.units} tane var${t.handovers ? `, ${t.handovers} kez elden ele geçti` : ''}`,
          })} />
      )}
      {s && late.length > 0 && (
        <Section title="Geç dönen aletler" items={late} fill={color.red} track={color.redTint} row={(t) => ({
          value: `${t.late} kez`, detail: `Toplam ${t.returns} dönüş`,
          share: few ? undefined : t.late / t.returns,
        })} />
      )}
      {s && s.used.length > 0 && s.used[0].times > 1 && (
        <Section title="En çok alınan aletler" note="Bakım ve yedek için önce bunlara bak." items={s.used}
          row={(t) => ({
            value: `${t.times} kez`, detail: `${t.units} tane var`, share: t.times / s.used[0].times,
          })} />
      )}
      {s && s.idle.length > 0 && (
        <Section title="60 gündür alınmayanlar" note="Yerinde duruyor mu, bir bak." items={s.idle}
          row={(t) => ({ detail: `En son ${dayName(t.lastTaken)} alındı` })} />
      )}
    </Page>
  );
}

/** Bu dönemin dönüşleri: tek büyük sayı, altında zamanında ve geç dönenlerin payı. */
function Returns({ summary: s, days }: { summary: Summary; days: number }) {
  const late = s.returns - s.onTime;
  const few = s.returns < ENOUGH;
  const now = percent(s.onTime, s.returns);
  const before = percent(s.onTimeBefore, s.returnsBefore);
  const change = now - before;
  const trend: { icon: IconName; tint: string } = change > 0 ? { icon: 'trending-up', tint: color.green }
    : change < 0 ? { icon: 'trending-down', tint: color.red } : { icon: 'trending-neutral', tint: color.quiet };
  const comparable = !few && s.returnsBefore >= ENOUGH;
  const kinds = [{ count: s.onTime, label: 'zamanında', fill: color.green }, { count: late, label: 'geç', fill: color.red }]
    .filter((k) => k.count > 0);
  // Az dönüşte her parça bir dönüştür, çokta parçanın boyu paydır.
  const parts = few ? kinds.flatMap((k) => Array.from({ length: k.count }, () => ({ ...k, count: 1 }))) : kinds;
  return (
    <Card style={{ gap: space.m }}>
      <View style={styles.returns} accessible
        accessibilityLabel={`${s.returns} dönüşten ${s.onTime} tanesi zamanında, ${late} tanesi geç${
          comparable ? `, yüzde ${now}. Önceki ${days} gün yüzde ${before}` : ''}`}>
        <T style={styles.big} maxFontSizeMultiplier={1.4}>{few ? s.returns : `%${now}`}</T>
        <View style={styles.beside}>
          <T v="heading">{few ? 'dönüş' : 'zamanında döndü'}</T>
          {comparable && (
            <View style={styles.trend}>
              <Icon name={trend.icon} size={20} tint={trend.tint} />
              <T v="small" tint={color.quiet} style={{ flex: 1 }}>{`Önceki ${days} gün %${before}`}</T>
            </View>
          )}
        </View>
      </View>
      <View style={styles.bar} accessible={false} importantForAccessibility="no-hide-descendants">
        {parts.map((p, i) => (
          <View key={i} style={[styles.part, { flexGrow: p.count, backgroundColor: p.fill }]} />
        ))}
      </View>
      <View style={styles.counts} accessible={false} importantForAccessibility="no-hide-descendants">
        {kinds.map((k) => (
          <View key={k.label} style={styles.count}>
            <View style={[styles.dot, { backgroundColor: k.fill }]} />
            <T><T style={{ fontWeight: '700' }}>{k.count}</T>{` ${k.label}`}</T>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Dönemde ne eksildi? Sorun yokken de dördü birden durur: "yok" da cevaptır. */
function Checks({ summary: s }: { summary: Summary }) {
  const end = ({ tools, solved }: Alerts, yes: string, no: string) =>
    tools === 0 ? '' : `${solved === tools ? (tools > 1 ? 'Hepsi' : 'Sonra') : solved ? solved : 'Henüz'} ${solved ? yes : no}${
      solved && solved < tools ? `, ${tools - solved} ${no}` : ''}`;
  const rows = [
    { label: 'Kayıp bildirilen', count: s.lost.tools, open: s.lost.solved < s.lost.tools, tint: color.red,
      details: [end(s.lost, 'bulundu', 'bulunmadı')] },
    { label: 'Bozuk bildirilen', count: s.broken.tools, open: s.broken.solved < s.broken.tools, tint: color.amber,
      details: [end(s.broken, 'onarıldı', 'onarılmadı')] },
    { label: 'Fotoğrafta eksik çıkan', count: s.unseen.tools, open: s.unseen.solved < s.unseen.tools, tint: color.amber,
      details: [end(s.unseen, 'bulundu', 'bulunmadı'), s.unchecked && `${s.unchecked} dönüş kontrol edilmedi`] },
    { label: 'Yetişmeyen', count: s.short.length, open: s.short.length > 0, tint: color.amber, details: [] },
  ];
  return (
    <Card style={{ paddingVertical: space.xs }}>
      {rows.map(({ label, count, open, tint, details }, i) => {
        const detail = details.filter(Boolean).join(', ');
        const value = count ? `${count} alet` : 'Yok';
        return (
          <View key={label} accessible accessibilityLabel={[label, value, detail].filter(Boolean).join(', ')}
            style={[styles.check, i > 0 && styles.line]}>
            <Icon name={open ? 'alert-circle' : 'check-circle'} size={24} tint={open ? tint : color.green} />
            <View style={{ flex: 1 }}>
              <T>{label}</T>
              {!!detail && <T v="small" tint={color.quiet}>{detail}</T>}
            </View>
            <T v="strong" tint={open ? tint : color.ink}>{value}</T>
          </View>
        );
      })}
    </Card>
  );
}

type Row = { detail: string; value?: string; share?: number };

function Section<Item extends SummaryTool>({
  title, note, items, row, fill = color.yellow, track = color.yellowTint,
}: {
  title: string; note?: string; items: Item[]; row: (item: Item) => Row; fill?: string; track?: string;
}) {
  const { units } = useTools();
  const [all, setAll] = useState(false);
  // Tek alet kalıyorsa düğme de aynı yeri kaplar; aletin kendisi görünsün.
  const hidden = items.length > SHOWN + 1 ? items.length - SHOWN : 0;
  const shown = all || !hidden ? items : items.slice(0, SHOWN);
  return (
    <>
      <View style={{ marginTop: space.s }}>
        <T v="heading">{title}</T>
        {note && <T v="small" tint={color.quiet}>{note}</T>}
      </View>
      <Card style={{ paddingVertical: space.xs }}>
        {shown.map((item, i) => {
          const { detail, value, share } = row(item);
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
                  {value && <T v="strong" style={{ flexShrink: 0 }}>{value}</T>}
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
        {hidden > 0 && <MoreButton expanded={all} label={`${hidden} alet`} onPress={() => setAll(!all)} />}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  // Yazı büyütülmüşse sözü sayının altına iner.
  returns: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.m },
  big: { fontSize: 44, lineHeight: 50, fontWeight: '800' },
  beside: { flexGrow: 1, flexShrink: 1, flexBasis: 170 },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bar: { flexDirection: 'row', gap: 2, height: 14 },
  // Yüzlerce dönüş içindeki tek gecikme de seçilsin.
  part: { flexBasis: 0, minWidth: 6, borderRadius: 4 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.l, rowGap: space.xs },
  count: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  dot: { width: 12, height: 12, borderRadius: 6 },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 48, paddingVertical: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  name: { flexDirection: 'row', justifyContent: 'space-between', gap: space.s },
  track: { height: 8, borderRadius: 4, marginTop: space.s, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
