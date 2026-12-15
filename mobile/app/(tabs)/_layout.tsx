import React from 'react';
import { View } from 'react-native';
import { Tabs, useIsFocused } from 'expo-router';
import { BottomTabBar } from '@/components/ui/BottomTabBar';

const renderTabBar = (props: any) => <BottomTabBar {...props} />;

// Scenes are transparent so the shared photo background shows through, which also means an
// unfocused tab would show through the focused one. Hide unfocused tabs; they stay mounted.
function FocusedOnly({ children }: { children: React.ReactNode }) {
  const isFocused = useIsFocused();
  return <View style={{ flex: 1, display: isFocused ? 'flex' : 'none' }}>{children}</View>;
}

const renderScreenLayout = ({ children }: { children: React.ReactNode }) => (
  <FocusedOnly>{children}</FocusedOnly>
);

export default function TabLayout() {
  return (
    <Tabs
      tabBar={renderTabBar}
      screenLayout={renderScreenLayout}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Analyze',
          tabBarAccessibilityLabel: 'Analyze Tab',
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarAccessibilityLabel: 'Explore Tab',
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: 'Saved',
          tabBarAccessibilityLabel: 'Saved Places Tab',
        }}
      />
    </Tabs>
  );
}
