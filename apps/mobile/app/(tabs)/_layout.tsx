import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { useTheme } from '../../src/theme/useTheme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IconName, focusedName: IconName) {
  return ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={focused ? focusedName : name} color={typeof color === 'string' ? color : undefined} size={size} />
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.foreground,
        headerTitleStyle: { fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Əsas', tabBarIcon: tabIcon('home-outline', 'home') }}
      />
      <Tabs.Screen
        name="labs"
        options={{ title: 'Analizlər', tabBarIcon: tabIcon('flask-outline', 'flask') }}
      />
      <Tabs.Screen
        name="meals"
        options={{ title: 'Yeməklər', tabBarIcon: tabIcon('restaurant-outline', 'restaurant') }}
      />
      <Tabs.Screen
        name="diary"
        options={{ title: 'Gündəlik', tabBarIcon: tabIcon('book-outline', 'book') }}
      />
      <Tabs.Screen
        name="fluids"
        options={{ title: 'Maye', tabBarIcon: tabIcon('water-outline', 'water') }}
      />
    </Tabs>
  );
}
