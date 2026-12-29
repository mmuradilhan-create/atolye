import { Tabs } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, T, type IconName } from '@/components/ui';
import { useMe } from '@/state/session';
import { color } from '@/theme';

/** Telefonun yazısı çok büyütülse de üç sekmenin adı yan yana sığsın. */
const MAX_LABEL_SCALE = 1.5;
/**
 * iPhone'da başlık çubuğu 44 birimdir ve büyümez; daha büyük yazı ortasından kesilirdi. Dar ekranda da
 * Yönetim başlığı yanındaki Kişiler düğmesine değerdi.
 */
const MAX_TITLE_SCALE = 1.3;

export default function TabsLayout() {
  const me = useMe();
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const labelHeight = 16 * Math.min(Math.max(fontScale, 1), MAX_LABEL_SCALE);
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: color.green, tabBarInactiveTintColor: color.quiet,
      tabBarStyle: {
        height: 50 + labelHeight + bottom, paddingTop: 3, backgroundColor: color.surface,
        borderTopColor: color.line,
      },
      tabBarLabelPosition: 'below-icon', tabBarIconStyle: { width: 60, height: 30 },
      tabBarLabel: ({ focused, color: tint, children }) => (
        <T v="small" tint={String(tint)} numberOfLines={1} maxFontSizeMultiplier={MAX_LABEL_SCALE}
          style={{ fontSize: 12, lineHeight: 16, fontWeight: focused ? '700' : '500' }}>
          {children}
        </T>
      ),
      headerStyle: { backgroundColor: color.page }, headerShadowVisible: false,
      headerTitleAlign: 'left',
      headerTitle: ({ children }) => (
        <T v="title" numberOfLines={1} maxFontSizeMultiplier={MAX_TITLE_SCALE}>{children}</T>
      ),
    }}>
      <Tabs.Screen name="index" options={{
        title: 'Bendekiler', tabBarIcon: tabIcon('hand-back-right', 'hand-back-right-outline'),
      }} />
      <Tabs.Screen name="tools" options={{
        title: 'Aletler', tabBarIcon: tabIcon('toolbox', 'toolbox-outline'),
      }} />
      <Tabs.Screen name="manager" options={{
        title: 'Yönetim', href: me.role === 'manager' ? undefined : null,
        tabBarIcon: tabIcon('clipboard-check', 'clipboard-check-outline'),
      }} />
    </Tabs>
  );
}

/** Açık sekme yalnızca renkle değil, dolu simge ve zeminle de belli olur. */
const tabIcon = (on: IconName, off: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return (
      <View style={{
        width: 60, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
        backgroundColor: focused ? color.greenTint : 'transparent',
      }}>
        <Icon name={focused ? on : off} size={24} tint={focused ? color.green : color.quiet} />
      </View>
    );
  };
