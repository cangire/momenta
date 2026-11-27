import { Stack } from "expo-router";

import { colors } from "@/constants/colors";

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="media/[id]"
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: "",
          headerBackTitle: "Geri",
          headerTintColor: colors.text,
        }}
      />
      <Stack.Screen
        name="person/[id]"
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: "",
          headerBackTitle: "Geri",
          headerTintColor: colors.text,
        }}
      />
      <Stack.Screen
        name="profile-edit"
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: "Profili düzenle",
          headerBackTitle: "Geri",
          headerTintColor: colors.text,
        }}
      />
      <Stack.Screen
        name="bulk-add"
        options={{
          headerShown: true,
          headerTransparent: true,
          headerTitle: "Toplu ekle",
          headerBackTitle: "Geri",
          headerTintColor: colors.text,
        }}
      />
    </Stack>
  );
}
