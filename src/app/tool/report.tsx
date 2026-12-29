import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Field, Notice, Page, T } from '@/components/ui';
import { UnitHead } from '@/components/unit-row';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { isLoaned } from '@/lib/tools';
import { useMe } from '@/state/session';
import { useTools } from '@/state/tools';
import { color, space } from '@/theme';

const LOST = {
  title: 'Kayıp bildir', word: 'kayıp', button: 'Kayıp olarak bildir', hint: 'En son nerede gördün?',
  quick: ['Yerinde yok', 'Dışarıda unutuldu'],
};
const BROKEN = {
  title: 'Bozuk bildir', word: 'bozuk', button: 'Bozuk olarak bildir', hint: 'Eklemek istediğin varsa yaz',
  quick: ['Çalışmıyor', 'Kırıldı', 'Parçası eksik'],
};

export default function Report() {
  const { id, status } = useLocalSearchParams<{ id: string; status: 'lost' | 'broken' }>();
  const me = useMe();
  const navigation = useNavigation();
  const { units, refresh } = useTools();
  const unit = units.find((u) => u.toolId === id);
  const loan = unit && isLoaned(unit) ? unit : null;
  /** Eldivenle yazmak zor: tek dokunuşla not. */
  const [quick, setQuick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = status === 'lost' ? LOST : BROKEN;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.report(id, status, [quick, note.trim()].filter(Boolean).join('. '));
      await refresh();
      // Beklerken kendisi geri döndüyse bir ekran daha kapanmasın.
      if (navigation.isFocused()) router.back();
    } catch (e) {
      setError(toAppError(e).message);
      await refresh();
      setBusy(false);
    }
  };
  return (
    <Page footer={
      <>
        {error && <Notice tone="error" text={error} />}
        <Button kind="danger" label={text.button} busy={busy} onPress={submit} />
      </>
    }>
      <Stack.Screen options={{ title: text.title }} />
      {unit && <UnitHead unit={unit} />}
      <T>
        {`Alet herkese ${text.word} görünür, sorumlu da kendi listesinde görür.${
          loan ? ` Artık ${loan.holderId === me.id ? 'senin' : loan.holderName} üstünde görünmez.` : ''}`}
      </T>
      <View style={{ gap: space.xs }}>
        <T v="small" tint={color.quiet}>Ne oldu?</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {text.quick.map((q) => (
            <Chip key={q} label={q} selected={quick === q}
              onPress={() => setQuick(quick === q ? null : q)} />
          ))}
        </View>
      </View>
      <Field label="Not (isteğe bağlı)" multiline maxLength={450} value={note} onChangeText={setNote}
        placeholder={text.hint} returnKeyType="done" submitBehavior="blurAndSubmit" />
    </Page>
  );
}
