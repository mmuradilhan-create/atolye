import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui';
import { useMe } from '@/state/session';
import { color } from '@/theme';

export default function TabsLayout() {
  const me = useMe();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{
      tabBarActiveTintColor: color.green, tabBarInactiveTintColor: color.quiet,
      tabBarStyle: { height: 60 + bottom, paddingTop: 4, backgroundColor: color.surface },
      tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
      headerStyle: { backgroundColor: color.page }, headerShadowVisible: false,
      headerTitleAlign: 'left', headerTitleStyle: { fontSize: 24, fontWeight: '700', color: color.ink },
    }}>
      <Tabs.Screen name="index" options={{
        title: 'Bendekiler',
        tabBarIcon: ({ color: tint }) => <Icon name="hand-back-right-outline" size={24} tint={String(tint)} />,
      }} />
      <Tabs.Screen name="tools" options={{
        title: 'Aletler',
        tabBarIcon: ({ color: tint }) => <Icon name="toolbox-outline" size={24} tint={String(tint)} />,
      }} />
      <Tabs.Screen name="manager" options={{
        title: 'Sorumlu', href: me.role === 'manager' ? undefined : null,
        tabBarIcon: ({ color: tint }) => <Icon name="clipboard-check-outline" size={24} tint={String(tint)} />,
      }} />
    </Tabs>
  );
}
