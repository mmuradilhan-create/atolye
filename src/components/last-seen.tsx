import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { when } from '@/lib/dates';
import type { LastSeen as Seen } from '@/lib/history';
import type { ToolEvent } from '@/lib/types';
import { color, space } from '@/theme';
import { Card, Icon, T, type IconName } from './ui';

const upper = (text: string) => text.charAt(0).toLocaleUpperCase('tr') + text.slice(1);

/** Kayıp alette ilk bakılacak şey: en son hangi fotoğrafta, ne zaman, kiminle görüldü. */
export function LastSeen({ story, photo }: { story: Seen; photo: ReactNode }) {
  const { lost, seen, between } = story;
  return (
    <Card style={{ gap: space.m }}>
      <T v="heading">En son görüldüğü an</T>
      {seen ? photo : <T tint={color.quiet}>Fotoğraflarda kesin görüldüğü bir an yok.</T>}
      <View>
        {seen && (
          <Step icon="check-circle" tint={color.green} title={`${upper(when(seen.createdAt))}, fotoğrafta görüldü`}
            detail={`${seen.actorName} ${seen.kind === 'returned' ? 'bıraktı' : 'aldı'}`} />
        )}
        {between.map((e: ToolEvent) => (
          <Step key={e.id} icon="help-circle" tint={color.amber}
            title={`${upper(when(e.createdAt))}, ${e.actorName} bıraktı`} detail={e.note ?? ''} />
        ))}
        <Step last icon="alert-circle" tint={color.red} title={`${upper(when(lost.createdAt))}, kayıp bildirildi`}
          detail={[lost.actorName, lost.note && `Not: ${lost.note}`].filter(Boolean).join('. ')} />
      </View>
    </Card>
  );
}

function Step({ icon, tint, title, detail, last = false }: {
  icon: IconName; tint: string; title: string; detail: string; last?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: space.m }}>
      <View style={{ alignItems: 'center' }}>
        <Icon name={icon} size={24} tint={tint} />
        {!last && <View style={styles.line} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : space.m }}>
        <T v="strong">{title}</T>
        <T v="small" tint={color.quiet}>{detail}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flex: 1, width: 2, backgroundColor: color.line, marginVertical: 2 },
});
