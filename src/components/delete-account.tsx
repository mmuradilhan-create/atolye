import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { Button, Card, Notice, T } from '@/components/ui';
import { backend } from '@/lib/backend';
import { toAppError } from '@/lib/errors';
import { useSession } from '@/state/session';
import { space } from '@/theme';

/** owner: atölyeyi bırakmadan hesabını silemez. tools: üstünde kayıtlı alet sayısı. */
export function DeleteAccount({ owner, tools, onCancel }: {
  owner: boolean; tools: number; onCancel: () => void;
}) {
  const { signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await backend.deleteAccount();
      await signOut();
      Alert.alert('Hesabın silindi', tools > 0 ? 'Üstündeki aletler geri alınınca adın da silinir.' : undefined);
    } catch (e) {
      setError(toAppError(e).message);
      setBusy(false);
    }
  };
  if (owner) {
    return (
      <Card style={{ gap: space.m }}>
        <T v="heading">Hesabını sil</T>
        <T>Atölyenin sahibi sensin. Hesabını silmek için iki yol var:</T>
        <T>Atölyeyi ekipten birine devret, sonra hesabını buradan sil.</T>
        <T>Ya da atölyeyi sil. Senin hesabın ve ekibin hesapları da silinir.</T>
        <Button icon="cog-outline" label="Atölye ayarlarını aç" onPress={() => router.navigate('/manage/workshop')} />
        <Button kind="plain" label="Vazgeç" onPress={onCancel} />
      </Card>
    );
  }
  return (
    <Card style={{ gap: space.m }}>
      <T v="heading">Hesabını sil</T>
      <T>Adın, giriş bilgilerin ve çektiğin fotoğraflar silinir. Bu işlem geri alınamaz.</T>
      <T>
        Alet kayıtları atölyede kalır, senin adın yerine Ayrılan kişi yazar. Bir aletin şu anki fotoğrafını ve son
        görüldüğü fotoğrafı sen çektiysen, yenisi çekilene kadar durur.
      </T>
      {tools > 0 && (
        <Notice action="Aletleri bırak" onAction={() => router.navigate('/return')}
          text={`Üstünde ${tools} alet var. Bırakmadan silersen adın, aletler geri alınana kadar, en çok 30 gün daha görünür.`} />
      )}
      {error && <Notice tone="error" text={error} />}
      <Button kind="danger" icon="account-remove-outline" label="Evet, hesabımı sil" busy={busy} onPress={remove} />
      <Button kind="plain" label="Vazgeç" disabled={busy} onPress={onCancel} />
    </Card>
  );
}
