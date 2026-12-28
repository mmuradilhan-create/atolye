import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ToolPhoto } from '@/components/tool-photo';
import { Button, Card, Empty, Loading, Notice, Page, T } from '@/components/ui';
import { LoanRow } from '@/components/unit-row';
import { remaining } from '@/lib/dates';
import { fullName } from '@/lib/tools';
import type { LoanedUnit } from '@/lib/types';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

export default function Manager() {
  const { units, out, loading, error, refresh } = useTools();
  const [refreshing, setRefreshing] = useState(false);
  const isLate = (u: LoanedUnit) => remaining(u.dueAt).urgency === 'late';
  const late = out.filter(isLate);
  const onTime = out.filter((u) => !isLate(u));
  const problems = units.filter((u) => u.status === 'lost' || u.status === 'broken');

  return (
    <Page refreshing={refreshing} onRefresh={async () => {
      setRefreshing(true);
      await refresh();
      setRefreshing(false);
    }}>
      <Button kind="plain" icon="account-group-outline" label="Kişiler ve davetler"
        onPress={() => router.push('/manage/people')} />
      {error && <Notice tone="error" text={error} action="Tekrar dene" onAction={refresh} />}
      {loading ? <Loading /> : (
        <>
          {late.length > 0 && (
            <>
              <T v="heading" tint={color.red}>{`Geciken (${late.length})`}</T>
              {late.map((u) => <LoanRow key={u.loanId} unit={u} showHolder />)}
            </>
          )}
          {problems.length > 0 && (
            <>
              <T v="heading">{`Kayıp veya bozuk (${problems.length})`}</T>
              {problems.map((u) => (
                <Card key={u.toolId} style={{ gap: space.m }}>
                  <View style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}>
                    <ToolPhoto path={u.photoPath} category={u.category} size={56} />
                    <View style={{ flex: 1 }}>
                      <T v="strong">{fullName(u)}</T>
                      <T v="small" tint={u.status === 'lost' ? color.red : color.amber}>
                        {u.status === 'lost' ? 'Kayıp' : 'Bozuk'}
                      </T>
                    </View>
                  </View>
                  <Button kind="plain" label="Ayrıntı"
                    onPress={() => router.push({ pathname: '/tool/[id]', params: { id: u.toolId } })} />
                </Card>
              ))}
            </>
          )}
          <T v="heading">{`Dışarıda (${onTime.length})`}</T>
          {onTime.length === 0
            ? <Empty icon="check-circle-outline" title="Süresi devam eden alet yok"
                text={late.length ? 'Dışarıdakilerin hepsi gecikmiş.' : 'Bütün aletler atölyede.'} />
            : onTime.map((u) => <LoanRow key={u.loanId} unit={u} showHolder />)}
        </>
      )}
    </Page>
  );
}
