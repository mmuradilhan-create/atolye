import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import { findTwin } from '@/components/merge-tool';
import { ToolRow } from '@/components/tool-row';
import { URGENCY } from '@/components/unit-row';
import { Button, Card, Empty, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { remaining, when } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit, ToolUnit } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

const isLate = (u: LoanedUnit) => remaining(u.dueAt).urgency === 'late';

/** Kişi başına bir grup; dönüşü en yakın (veya en çok geciken) kişi başta. */
function byPerson(list: LoanedUnit[]): LoanedUnit[][] {
  const people = new Map<string, LoanedUnit[]>();
  for (const u of list) people.set(u.holderId, [...(people.get(u.holderId) ?? []), u]);
  return [...people.values()];
}

const open = (u: ToolUnit) => router.push({ pathname: '/tool/[id]', params: { id: u.toolId } });

export default function Manager() {
  const { units, types, out, loading, error, refresh } = useTools();
  const [refreshing, setRefreshing] = useState(false);
  const late = out.filter(isLate);
  const onTime = out.filter((u) => !isLate(u));
  const lost = units.filter((u) => u.status === 'lost');
  const broken = units.filter((u) => u.status === 'broken');
  const problems = [...lost, ...broken];
  // Her çift bir kez görünsün: eşi listede kendinden sonra gelenler.
  const twins = types.filter((t, i) => {
    const twin = findTwin(t, types);
    return twin && types.indexOf(twin) > i;
  });

  const nameOf = (u: ToolUnit) => {
    const many = types.some((t) => t.typeId === u.typeId && t.units.length > 1);
    return many ? `${fullName(u)}, numara ${u.unitNo}` : fullName(u);
  };

  return (
    <Page refreshing={refreshing} onRefresh={async () => {
      setRefreshing(true);
      await refresh();
      setRefreshing(false);
    }}>
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
      {units.length > 0 && (
        <Card style={styles.stats}>
          <Stat count={late.length} label="Geciken" tint={color.red} />
          <Stat count={problems.length} label="Kayıp, bozuk" tint={color.amber} />
          <Stat count={out.length} label="Dışarıda" />
          <Stat count={units.length - out.length - problems.length} label="Atölyede" />
        </Card>
      )}
      <Button kind="plain" icon="account-group-outline" label="Kişiler ve davetler"
        onPress={() => router.push('/manage/people')} />
      {loading && <Loading />}
      {!loading && !error && units.length === 0 && (
        <Empty icon="toolbox-outline" title="Henüz alet yok"
          text="Ekibini davet et. Liste, alet alındıkça kendiliğinden oluşur." />
      )}
      {units.length > 0 && late.length + problems.length === 0 && (
        <Notice tone="done" text="Geciken, kayıp veya bozuk alet yok." />
      )}

      {late.length > 0 && <T v="heading" tint={color.red}>{`Geciken (${late.length})`}</T>}
      {byPerson(late).map((list) => (
        <LatePerson key={list[0].holderId} list={list} nameOf={nameOf} />
      ))}

      {problems.length > 0 && (
        <>
          <T v="heading">{`Kayıp veya bozuk (${problems.length})`}</T>
          <Card style={styles.list}>
            {problems.map((u, i) => (
              <ToolRow key={u.toolId} tool={u} title={nameOf(u)} line={i > 0} bold
                detail={u.status === 'lost' ? 'Kayıp' : 'Bozuk'}
                tint={u.status === 'lost' ? color.red : color.amber} onPress={() => open(u)} />
            ))}
          </Card>
        </>
      )}

      {twins.length > 0 && (
        <>
          <T v="heading">{`İki kez kaydolmuş (${twins.length})`}</T>
          <Card style={styles.list}>
            {twins.map((t, i) => (
              <ToolRow key={t.typeId} tool={t} title={fullName(t)} line={i > 0}
                detail="Aynı alet iki ayrı kayıtta. Bak ve birleştir."
                onPress={() => router.push({
                  pathname: '/manage/type', params: { id: t.units[0].toolId },
                })} />
            ))}
          </Card>
        </>
      )}

      {onTime.length > 0 && <T v="heading">{`Süresi dolmayan (${onTime.length})`}</T>}
      {byPerson(onTime).map((list) => (
        <Person key={list[0].holderId} list={list} nameOf={nameOf} />
      ))}
    </Page>
  );
}

function Stat({ count, label, tint = color.ink }: { count: number; label: string; tint?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${count}`} style={styles.stat}>
      <T v="title" tint={count ? tint : color.quiet}>{count}</T>
      <T v="small" tint={color.quiet}>{label}</T>
    </View>
  );
}

type PersonProps = { list: LoanedUnit[]; nameOf: (u: ToolUnit) => string };

function usePersonName(u: LoanedUnit) {
  const self = useMe().id === u.holderId;
  return { self, name: self ? `${u.holderName} (sen)` : u.holderName };
}

/** Gecikeni olan kişi: aletleri açık durur, hatırlatma hazır mesajla gider. */
function LatePerson({ list, nameOf }: PersonProps) {
  const { self, name } = usePersonName(list[0]);
  const remind = () => Share.share({
    message: [
      `Merhaba ${list[0].holderName}, ${list.length > 1 ? 'şu aletlerin' : 'şu aletin'} dönüş zamanı geçti:`,
      ...list.map((u) => `- ${nameOf(u)} (${when(u.dueAt)})`),
      'Geri koyduysan Atölye uygulamasında Bırak düğmesine bas. İşin sürüyorsa süreyi uzat.',
    ].join('\n'),
  }).catch(() => undefined);
  return (
    <Card style={styles.list}>
      <View style={styles.person}>
        <T v="strong" style={styles.name}>{name}</T>
        {!self && <Button kind="plain" icon="share-variant" label="Hatırlat" onPress={remind} />}
      </View>
      {list.map((u) => (
        <ToolRow key={u.toolId} tool={u} title={nameOf(u)} line bold tint={color.red}
          detail={`${remaining(u.dueAt).text}, ${when(u.dueAt)}`} onPress={() => open(u)} />
      ))}
    </Card>
  );
}

/** Süresi dolmamış aletler kişi başına özetlenir; birden çoksa dokununca açılır. */
function Person({ list, nameOf }: PersonProps) {
  const { name } = usePersonName(list[0]);
  const [expanded, setExpanded] = useState(false);
  const single = list.length === 1;
  const next = remaining(list[0].dueAt);
  const tools = list.map(nameOf).join(', ');
  const due = `${single ? 'Dönüş' : 'En yakın dönüş'} ${when(list[0].dueAt)}, ${next.text}`;
  return (
    <Card style={styles.list}>
      <Pressable accessibilityRole="button"
        accessibilityState={single ? undefined : { expanded }}
        accessibilityLabel={`${name}, ${list.length} alet: ${tools}. ${due}`}
        onPress={() => (single ? open(list[0]) : setExpanded(!expanded))}
        style={({ pressed }) => [styles.person, pressed && { opacity: 0.7 }]}>
        <View style={{ flex: 1 }}>
          <T v="strong">{`${name}, ${list.length} alet`}</T>
          {!expanded && <T v="small" numberOfLines={2}>{tools}</T>}
          <T v="small" tint={URGENCY[next.urgency]}>{due}</T>
        </View>
        <Icon name={single ? 'chevron-right' : expanded ? 'chevron-up' : 'chevron-down'}
          tint={color.quiet} />
      </Pressable>
      {expanded && list.map((u) => {
        const left = remaining(u.dueAt);
        return (
          <ToolRow key={u.toolId} tool={u} title={nameOf(u)} line tint={URGENCY[left.urgency]}
            detail={`${left.text}, ${when(u.dueAt)}`} onPress={() => open(u)} />
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  // Büyük yazıda sığmayan sayı alt satıra geçer.
  stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.l, rowGap: space.s },
  stat: { flexGrow: 1 },
  list: { paddingVertical: space.xs },
  person: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s, minHeight: 54,
    paddingVertical: space.xs,
  },
  // Ad en az bu kadar yer bulamazsa Hatırlat alt satıra iner.
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 120 },
});
