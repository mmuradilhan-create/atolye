import { router, Tabs, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Share, StyleSheet, useWindowDimensions, View } from 'react-native';

import { HeaderButton, HeaderButtons } from '@/components/header-button';
import { Initial } from '@/components/initial';
import { MoreButton } from '@/components/more-button';
import { TwoShots } from '@/components/photo-examples';
import { ShoppingList } from '@/components/shopping-list';
import { ToolRow } from '@/components/tool-row';
import { Button, Card, Icon, Loading, Notice, Page, T } from '@/components/ui';
import { URGENCY } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { remaining, when } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit, PhotoUsage, ShoppingItem, Summary, ToolUnit } from '@/lib/types';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

/** Gecikeni olan kişinin önce bu kadar aleti görünür, gerisi istenince açılır. Gecikenler hep görünür. */
const SHOWN = 2;
/** Gecikeni olmayanların önce bu kadarı görünür; kayıplar ve alınacaklar çok aşağıda kalmasın. */
const PEOPLE_SHOWN = 5;
/** Dışarıda bu kadar veya daha az alet varken herkesin aletleri dokunmadan görünür. */
const FEW_OUT = 5;
/** Özet satırındaki dönem; Özet ekranı da bununla açılır. */
const SUMMARY_DAYS = 30;
/** Otomatik tanıma hakkının bu kadarı kullanılınca haber verilir. */
const USAGE_WARNING = 0.8;

/** Bu kadar alet kaydeden kişi hâlâ tekse tek başına çalışıyordur; ona ekip kurması söylenmez. */
const ALONE = 10;

const isLate = (u: LoanedUnit) => remaining(u.dueAt).urgency === 'late';

/** Kişi başına bir grup; dönüşü en yakın (veya en çok geciken) kişi başta. */
function byPerson(list: LoanedUnit[]): LoanedUnit[][] {
  const people = new Map<string, LoanedUnit[]>();
  for (const u of list) people.set(u.holderId, [...(people.get(u.holderId) ?? []), u]);
  return [...people.values()];
}

const open = (u: ToolUnit) => router.navigate({ pathname: '/tool/[id]', params: { id: u.toolId } });

type PersonProps = { list: LoanedUnit[]; nameOf: (u: ToolUnit) => string };

export default function Manager() {
  const me = useMe();
  const { units, types, out, loading, error, refresh } = useTools();
  const [refreshing, setRefreshing] = useState(false);
  const [shopping, setShopping] = useState<ShoppingItem[]>([]);
  const [usage, setUsage] = useState<PhotoUsage | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [allPeople, setAllPeople] = useState(false);
  /** Ekipte veya bekleyen davetlerde başkası var mı? null: henüz bilinmiyor. */
  const [team, setTeam] = useState<boolean | null>(null);
  const hasTeam = useRef(false);
  const reload = useCallback(async () => {
    // Okunamazsa eski hali kalır; sebebini alet listesinin hatası zaten söylüyor.
    await Promise.all([
      refresh(),
      backend.shopping().then(setShopping, () => undefined),
      backend.photoUsage().then(setUsage, () => undefined),
      backend.summary(SUMMARY_DAYS).then(setSummary, () => undefined),
      // Ekip bir kez kurulduysa her açılışta yeniden sorulmaz.
      hasTeam.current || Promise.all([backend.people(), backend.invites()]).then(([p, i]) => {
        hasTeam.current = p.length + i.length > 1;
        setTeam(hasTeam.current);
      }, () => undefined),
    ]);
  }, [refresh]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const problems = [
    ...units.filter((u) => u.status === 'lost'), ...units.filter((u) => u.status === 'broken'),
  ];

  const unseen = units.filter((u) => u.unseen);
  // Liste dönüş zamanına göre sıralı gelir; kişinin ilk aleti gecikmediyse öbürleri de gecikmemiştir.
  const people = byPerson(out);
  const latePeople = people.filter(([first]) => isLate(first));
  const others = people.filter(([first]) => !isLate(first));
  // Tek kişi kalıyorsa düğme de aynı yeri kaplar; kişinin kendisi görünsün.
  const hiddenPeople = others.length > PEOPLE_SHOWN + 1 ? others.length - PEOPLE_SHOWN : 0;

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
        await reload();
        setRefreshing(false);
      }}>
        {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
        {loading && <Loading />}
        {!loading && !error && team !== null && (units.length === 0 || (!team && units.length < ALONE)) && (
          <Start tools={units.length > 0} team={team} />
        )}
        {units.length > 0 && <Status units={units} out={out} />}
        {units.length > 0 && <SummaryLink summary={summary} />}
        {usage && usage.used >= usage.allowed * USAGE_WARNING && (
          <Notice text={`Son 30 günde ${usage.allowed} otomatik tanıma hakkının ${usage.used} tanesi kullanıldı. ${
            usage.used >= usage.allowed ? 'Hak doldu:' : 'Dolarsa'} aletler elle eklenir, bırakma fotoğrafı kontrol edilmez.`} />
        )}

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

        {out.length > 0 && (
          <View style={styles.heading}>
            <T v="heading">Kimde ne var</T>
            <T v="small" tint={color.quiet}>{`${people.length} kişide ${out.length} alet`}</T>
          </View>
        )}
        {latePeople.map((list) => (
          <LatePerson key={list[0].holderId} list={list} nameOf={nameOf} />
        ))}
        {others.length > 0 && (
          <Card style={styles.list}>
            {(allPeople || !hiddenPeople ? others : others.slice(0, PEOPLE_SHOWN)).map((list, i) => (
              <Person key={list[0].holderId} list={list} nameOf={nameOf} line={i > 0}
                open={out.length <= FEW_OUT} />
            ))}
            {hiddenPeople > 0 && (
              <MoreButton expanded={allPeople} label={`${hiddenPeople} kişi`}
                onPress={() => setAllPeople(!allPeople)} />
            )}
          </Card>
        )}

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

        {shopping.length > 0 && <ShoppingList items={shopping} onChange={reload} />}
      </Page>
    </View>
  );
}

/** Yeni atölyenin ilk iki işi; ikisi de olunca kart kalkar. */
function Start({ tools, team }: { tools: boolean; team: boolean }) {
  const steps = [
    { done: tools, title: 'İlk aletleri al', to: '/take/camera',
      detail: 'Yan yana koy, fotoğrafını çek. Alet listesi kendiliğinden oluşur.' },
    { done: team, title: 'Ekibini ekle', to: '/manage/people',
      detail: 'Herkes aldığını kendi telefonundan kaydeder.' },
  ] as const;
  return (
    <>
      {!tools && (
        <View>
          <T v="title">Atölyen hazır</T>
          <T tint={color.quiet}>
            Aşağıdaki iki adımdan sonra hangi alet kimde, hangisi gecikti, hangisi kayıp burada görünür.
          </T>
        </View>
      )}
      <Card style={styles.list}>
        {steps.map(({ done, title, detail, to }, i) => (
          <Pressable key={to} accessibilityRole="button" disabled={done} onPress={() => router.navigate(to)}
            accessibilityLabel={done ? `${title}, yapıldı` : `${i + 1}. ${title}. ${detail}`}
            style={({ pressed }) => [styles.person, i > 0 && styles.line, pressed && { opacity: 0.7 }]}>
            {done ? <Icon name="check-circle" size={32} tint={color.green} /> : (
              <View style={styles.step}><T v="strong" allowFontScaling={false}>{i + 1}</T></View>
            )}
            <View style={{ flex: 1 }}>
              <T v="strong">{title}</T>
              <T v="small" tint={color.quiet}>{done ? 'Yapıldı' : detail}</T>
            </View>
            {!done && <Icon name="chevron-right" tint={color.quiet} />}
          </Pressable>
        ))}
      </Card>
      {!tools && (
        <>
          <T v="heading" style={styles.heading}>Ekibin iki iş yapacak</T>
          <TwoShots />
        </>
      )}
    </>
  );
}

/** Özet'in sonucu satırın kendisinde yazar; ayrıntısı için dokunulur. */
function SummaryLink({ summary: s }: { summary: Summary | null }) {
  const late = s ? s.returns - s.onTime : 0;
  const lost = s ? s.lost.tools - s.lost.solved : 0;
  const detail = s?.returns ? [
    `Son ${SUMMARY_DAYS} günde ${s.returns} dönüş`, late && `${late}\u00a0geç`,
    lost && `${lost}\u00a0kayıp`,
  ].filter(Boolean).join(', ') : 'Dönüşler, kayıplar ve günlük kullanım';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Özet. ${detail}`}
      onPress={() => router.navigate('/manage/summary')} style={({ pressed }) => pressed && { opacity: 0.7 }}>
      <Card style={styles.toSummary}>
        <Icon name="chart-bar" size={28} tint={color.green} />
        <View style={{ flex: 1 }}>
          <T v="strong">Özet</T>
          <T v="small" tint={color.quiet}>{detail}</T>
        </View>
        <Icon name="chevron-right" tint={color.quiet} />
      </Card>
    </Pressable>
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

function usePersonName({ holderId, holderName }: LoanedUnit) {
  const self = useMe().id === holderId;
  return { self, name: self ? `${holderName} (sen)` : holderName };
}

function Loan({ unit: u, title }: { unit: LoanedUnit; title: string }) {
  const left = remaining(u.dueAt);
  const due = when(u.dueAt);
  return (
    <ToolRow tool={u} title={title} line tint={URGENCY[left.urgency]}
      bold={left.urgency === 'late'} onPress={() => open(u)}
      detail={left.urgency === 'late' ? `${left.text}, ${due}`
        : `${due[0].toUpperCase()}${due.slice(1)}, ${left.text}`} />
  );
}

/** Gecikeni olan kişi: aletleri açık durur, hatırlatma hazır mesajla gider. */
function LatePerson({ list, nameOf }: PersonProps) {
  const { self, name } = usePersonName(list[0]);
  const { holderName } = list[0];
  const [expanded, setExpanded] = useState(false);
  // Ad en az bu kadar yer bulamazsa Hatırlat alt satıra iner. Yazı büyüdükçe adın yeri de büyür,
  // yoksa kelime ortadan bölünür. flexBasis yetmez: iPhone satırı bölmek yerine adı sıkıştırır.
  const nameWidth = 120 * Math.min(Math.max(useWindowDimensions().fontScale, 1), 1.8);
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
      <View style={[styles.person, { flexWrap: 'wrap' }]}>
        <Initial name={holderName} late />
        <View style={[styles.name, { minWidth: nameWidth }]}>
          <T v="strong">{name}</T>
          <T v="small" tint={color.red}>
            {late.length === list.length ? `${late.length} alet gecikti`
              : `${list.length} alet, ${late.length} gecikti`}
          </T>
        </View>
        {!self && <Button kind="plain" icon="share-variant" label="Hatırlat" onPress={remind} />}
      </View>
      {shown.map((u) => <Loan key={u.toolId} unit={u} title={nameOf(u)} />)}
      {(hidden > 0 || expanded) && (
        <MoreButton expanded={expanded} label={`${hidden} alet`} onPress={() => setExpanded(!expanded)} />
      )}
    </Card>
  );
}

/**
 * Gecikeni olmayan kişi tek satırdır, dokununca aletleri açılır; kalabalık atölyede liste uzamasın.
 */
function Person({ list, nameOf, line, open: startsOpen }: PersonProps & { line: boolean; open: boolean }) {
  const { name } = usePersonName(list[0]);
  const [expanded, setExpanded] = useState(startsOpen);
  const count = `${list.length} alet`;
  const next = when(list[0].dueAt);
  return (
    <View style={line && styles.line}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${count}, ${list.length > 1 ? 'en yakın dönüş' : 'dönüş'} ${next}`}
        accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
        style={({ pressed }) => [styles.person, pressed && { opacity: 0.7 }]}>
        <Initial name={list[0].holderName} />
        <View style={{ flex: 1 }}>
          <T v="strong">{name}</T>
          <View style={styles.summary}>
            <T v="small">{count}</T>
            {/* Açıkken zaman her aletin kendi satırında yazar. */}
            {!expanded && (
              <T v="small" tint={URGENCY[remaining(list[0].dueAt).urgency]}>
                {list.length > 1 ? `en yakını ${next}` : next}
              </T>
            )}
          </View>
        </View>
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} tint={color.quiet} />
      </Pressable>
      {expanded && list.map((u) => <Loan key={u.toolId} unit={u} title={nameOf(u)} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: space.s },
  status: { gap: space.m },
  toSummary: { flexDirection: 'row', alignItems: 'center', gap: space.m },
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
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 54, paddingVertical: space.s,
  },
  // Sığmayan dönüş zamanı bölünmeden alt satıra iner.
  summary: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.s },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  step: {
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: color.yellow,
  },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
});
