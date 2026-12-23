import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";

import { useColors } from "@/lib/theme";

const TABS: { name: string; title: string; icon: ComponentProps<typeof Ionicons>["name"] }[] = [
  { name: "index", title: "Keşfet", icon: "compass" },
  { name: "plan", title: "Planla", icon: "sparkles" },
  { name: "trip", title: "Rehberim", icon: "map" },
  { name: "costs", title: "Masraf", icon: "wallet" },
];

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.line },
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ color, size }) => <Ionicons name={t.icon} color={color as string} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
