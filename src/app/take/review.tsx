import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DraftCard } from '@/components/draft-card';
import { ToolPhoto } from '@/components/tool-photo';
import { Button, Empty, Loading, Notice, Page, T } from '@/components/ui';
import { planItems } from '@/lib/plan';
import { useDraft } from '@/state/draft';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

export default function Review() {
  const me = useMe();
  const { types } = useTools();
  const { photoUri, status, error, items, add } = useDraft();
  const [editing, setEditing] = useState<string | null>(null);
  const planned = planItems(items, types, me.id);
  const open = planned.filter((p) => !p.selected).length;

  if (!photoUri) {
    return (
      <Page footer={<Button label="Fotoğraf çek" icon="camera"
        onPress={() => router.replace('/take/camera')} />}>
        <Empty icon="camera" title="Önce fotoğraf çek" text="Aldığın aletler fotoğrafla kaydedilir." />
      </Page>
    );
  }

  return (
    <Page footer={
      <>
        {open > 0 && status === 'ready' && (
          <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
            {`${open} alet için seçim yapman gerekiyor`}
          </T>
        )}
        <Button
          label={items.length ? `Devam (${items.length} alet)` : 'Devam'}
          disabled={status !== 'ready' || items.length === 0 || open > 0}
          onPress={() => router.push('/take/due')}
        />
      </>
    }>
      <ToolPhoto uri={photoUri} wide label="Çektiğin fotoğraf" />
      {status === 'working' ? <Loading text="Aletler tanınıyor…" /> : (
        <>
          {error && <Notice text={error} />}
          {planned.map((p) => (
            <DraftCard key={p.item.key} planned={p} types={types} editing={editing === p.item.key}
              onEdit={(on) => setEditing(on ? p.item.key : null)} />
          ))}
          <View style={{ flexDirection: 'row', gap: space.s }}>
            <Button kind="plain" icon="plus" label="Alet ekle" style={{ flex: 1 }}
              onPress={() => setEditing(add())} />
            <Button kind="plain" icon="camera-retake-outline" label="Yeniden çek" style={{ flex: 1 }}
              onPress={() => router.replace('/take/camera')} />
          </View>
        </>
      )}
    </Page>
  );
}
