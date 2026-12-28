import { router, Tabs } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, useWindowDimensions, View } from 'react-native';

import { HeaderButton, HeaderButtons } from '@/components/header-button';
import { ToolRow } from '@/components/tool-row';
import { Button, Card, Empty, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { URGENCY } from '@/components/unit-row';
import { remaining, when } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit, ToolUnit } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

/** Bir kişinin önce bu kadar aleti görünür, gerisi istenince açılır. Gecikenler hep görünür. */
const SHOWN = 2;

const isLate = (u: LoanedUnit) => remaining(u.dueAt).urgency === 'late';

/** Kişi başına bir grup; dönüşü en yakın (veya en çok geciken) kişi başta. */
function byPerson(list: LoanedUnit[]): LoanedUnit[][] {
  const people = new Map<string, LoanedUnit[]>();
  for (const u of list) people.set(u.holderId, [...(people.get(u.holderId) ?? []), u]);
  return [...people.values()];
}

const open = (u: ToolUnit) => router.navigate({ pathname: '/tool/[id]', params: { id: u.toolId } });

export default function Manager() {
  const me = useMe();
  const { units, types, out, loading, error, refresh } = useTools();
  const [refreshing, setRefreshing] = useState(false);
  const problems = [
    ...units.filter((u) => u.status === 'lost'), ...units.filter((u) => u.status === 'broken'),
  ];

  const unseen = units.filter((u) => u.unseen);

  const nameOf = (u: ToolUnit) => {
    const many = types.some((t) => t.typeId === u.typeId && t.units.length > 1);
    return many ? `${fullName(u)}, numara ${u.unitNo}` : fullName(u);
  };

  return (
    <View style={{ flex: 1 }}>
      <Tabs.Screen options={{
        headerRight: () => (
          <HeaderButtons>
            <HeaderButton named icon="account-group-outline" label="Kişiler" to="/manage/people" />
            {me.isAdmin && <HeaderButton icon="cog-outline" label="Atölye ayarları" to="/manage/workshop" />}
          </HeaderButtons>
        ),
      }} />
      <Page refreshing={refreshing} onRefresh={async () => {
        setRefreshing(true);
        await refresh();
        setRefreshing(false);
      }}>
        {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
        {loading && <Loading />}
        {!loading && !error && units.length === 0 && (
          <>
            <Empty icon="toolbox-outline" title="Henüz alet yok"
              text="Ekibini davet et. Liste, alet alındıkça kendiliğinden oluşur." />
            <Button kind="plain" icon="account-group-outline" label="Kişiler ve davetler"
              onPress={() => router.navigate('/manage/people')} />
          </>
        )}
        {units.length > 0 && <Status units={units} out={out} />}

        {unseen.length > 0 && (
          <>
            <T v="heading" style={styles.heading}>Fotoğrafta görülmedi</T>
            <Card style={styles.list}>
              {unseen.map((u, i) => (
                <ToolRow key={u.toolId} tool={u} title={nameOf(u)} line={i > 0} tint={color.amber}
                  bold detail={unseenDetail(u)} onPress={() => open(u)} />
              ))}
            </Card>
          </>
        )}

        {out.length > 0 && <T v="heading" style={styles.heading}>Kimde ne var</T>}
        {byPerson(out).map((list) => (
          <Person key={list[0].holderId} list={list} nameOf={nameOf} />
        ))}

        {problems.length > 0 && (
          <>
            <T v="heading" style={styles.heading}>Kayıp veya bozuk</T>
            <Card style={styles.list}>
              {problems.map((u, i) => (
                <ToolRow key={u.toolId} tool={u} title={nameOf(u)} line={i > 0} bold
                  detail={u.status === 'lost' ? 'Kayıp' : 'Bozuk'}
                  tint={u.status === 'lost' ? color.red : color.amber} onPress={() => open(u)} />
              ))}
            </Card>
          </>
        )}
      </Page>
    </View>
  );
}

/** Takımın eksik parçası da yazar; hiç görünmeyeni başlık zaten söylüyor. */
function unseenDetail({ unseen }: ToolUnit): string {
  if (!unseen) return '';
  const who = `${unseen.by} bıraktı, ${when(unseen.at)}`;
  return unseen.note.startsWith('Takımda') ? `${unseen.note}\n${who}` : who;
}

/** Bütün aletlerin durumu: tek cümle, altında payları gösteren çubuk ve sayılar. */
function Status({ units, out }: { units: ToolUnit[]; out: LoanedUnit[] }) {
  const late = out.filter(isLate).length;
  const lost = units.filter((u) => u.status === 'lost').length;
  const broken = units.filter((u) => u.status === 'broken').length;
  const unseen = units.filter((u) => u.unseen).length;
  // Bölünmez boşluk: "1 alet kayıp" satır sonunda ikiye ayrılmasın.
  const bad = [
    [late, 'gecikti'], [lost, 'kayıp'], [broken, 'bozuk'], [unseen, 'fotoğrafta görülmedi'],
  ]
    .filter(([count]) => count).map(([count, state]) => `${count}\u00a0alet\u00a0${state}`);
  const tint = late || lost ? color.red : broken || unseen ? color.amber : color.green;
  const parts = [
    { count: units.length - out.length - lost - broken, label: 'atölyede', fill: color.green },
    { count: out.length - late, label: 'dışarıda', fill: color.yellow },
    { count: late, label: 'geciken', fill: color.red },
    {
      count: lost + broken, fill: color.quiet,
      label: lost && broken ? 'kayıp, bozuk' : lost ? 'kayıp' : 'bozuk',
    },
  ].filter((p) => p.count > 0);
  return (
    <Card style={styles.status}>
      <View style={styles.sentence}>
        <Icon name={bad.length ? 'alert-circle' : 'check-circle'} size={34} tint={tint} />
        <View style={{ flex: 1 }}>
          <T v="heading" tint={tint}>{bad.length ? bad.join(', ') : 'Her şey yolunda'}</T>
          <T v="small" tint={color.quiet}>
            {bad.length ? `Toplam ${units.length} alet` : 'Geciken, kayıp veya bozuk alet yok'}
          </T>
        </View>
      </View>
      {/* Aynı bilgi altında yazıyla da var. */}
      <View style={styles.bar} accessible={false} importantForAccessibility="no-hide-descendants">
        {parts.map((p) => (
          <View key={p.label} style={[styles.part, { flexGrow: p.count, backgroundColor: p.fill }]} />
        ))}
      </View>
      <View style={styles.counts}>
        {parts.map((p) => (
          <View key={p.label} accessible accessibilityLabel={`${p.count} ${p.label}`} style={styles.count}>
            <View style={[styles.dot, { backgroundColor: p.fill }]} />
            <T v="small" tint={color.quiet}>
              <T style={styles.number}>{p.count}</T>{` ${p.label}`}
            </T>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Bir kişi ve üstündeki aletler. Gecikeni varsa hatırlatma hazır mesajla gider. */
function Person({ list, nameOf }: { list: LoanedUnit[]; nameOf: (u: ToolUnit) => string }) {
  const { holderId, holderName } = list[0];
  const self = useMe().id === holderId;
  const [expanded, setExpanded] = useState(false);
  // Ad en az bu kadar yer bulamazsa Hatırlat alt satıra iner. Yazı büyüdükçe adın yeri de büyür,
  // yoksa kelime ortadan bölünür. flexBasis yetmez: iPhone satırı bölmek yerine adı sıkıştırır.
  const nameWidth = 120 * Math.min(Math.max(useWindowDimensions().fontScale, 1), 1.8);
  // Liste dönüş zamanına göre sıralı gelir; gecikenler baştadır.
  const late = list.filter(isLate);
  const limit = Math.max(SHOWN, late.length);
  // Tek alet kalıyorsa düğme de aynı yeri kaplar; aletin kendisi görünsün.
  const shown = expanded || list.length <= limit + 1 ? list : list.slice(0, limit);
  const hidden = list.length - shown.length;
  const remind = () => Share.share({
    message: [
      `Merhaba ${holderName}, ${late.length > 1 ? 'şu aletlerin' : 'şu aletin'} dönüş zamanı geçti:`,
      ...late.map((u) => `- ${nameOf(u)} (${when(u.dueAt)})`),
      'Geri koyduysan Atölye uygulamasında Bırak düğmesine bas. İşin sürüyorsa süreyi uzat.',
    ].join('\n'),
  }).catch(() => undefined);
  return (
    <Card style={styles.list}>
      <View style={styles.person}>
        <View style={[styles.initial, late.length > 0 && { backgroundColor: color.redTint }]}
          accessible={false} importantForAccessibility="no-hide-descendants">
          <T v="strong" tint={late.length ? color.red : color.green} allowFontScaling={false}>
            {holderName.trim().charAt(0).toLocaleUpperCase('tr')}
          </T>
        </View>
        <View style={[styles.name, { minWidth: nameWidth }]}>
          <T v="strong">{self ? `${holderName} (sen)` : holderName}</T>
          <T v="small" tint={late.length ? color.red : color.quiet}>
            {late.length === 0 ? `${list.length} alet`
              : late.length === list.length ? `${late.length} alet gecikti`
              : `${list.length} alet, ${late.length} gecikti`}
          </T>
        </View>
        {late.length > 0 && !self && (
          <Button kind="plain" icon="share-variant" label="Hatırlat" onPress={remind} />
        )}
      </View>
      {shown.map((u) => {
        const left = remaining(u.dueAt);
        const due = when(u.dueAt);
        return (
          <ToolRow key={u.toolId} tool={u} title={nameOf(u)} line tint={URGENCY[left.urgency]}
            bold={left.urgency === 'late'} onPress={() => open(u)}
            detail={left.urgency === 'late' ? `${left.text}, ${due}`
              : `${due[0].toUpperCase()}${due.slice(1)}, ${left.text}`} />
        );
      })}
      {(hidden > 0 || expanded) && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
          onPress={() => setExpanded(!expanded)}
          style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
          <T v="strong" tint={color.green}>{expanded ? 'Daha az göster' : `${hidden} alet daha göster`}</T>
        </Pressable>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: space.s },
  status: { gap: space.m },
  sentence: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  bar: { flexDirection: 'row', gap: 2, height: 12 },
  // Yüzlerce alet içindeki tek kayıp da çubukta seçilsin.
  part: { flexBasis: 0, minWidth: 10, borderRadius: 4 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m, rowGap: space.xs },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  number: { fontWeight: '700' },
  list: { paddingVertical: space.xs },
  person: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.m, minHeight: 54,
    paddingVertical: space.s,
  },
  initial: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.greenTint,
  },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  more: {
    minHeight: 48, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
});
