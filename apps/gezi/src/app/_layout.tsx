import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

import { StoreProvider } from "@/lib/store";
import { HEADING, useColors } from "@/lib/theme";

export default function RootLayout() {
  const c = useColors();
  const [loaded, error] = useFonts({ [HEADING]: BricolageGrotesque_800ExtraBold });
  if (!loaded && !error) return null;
  return (
    <StoreProvider>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.ink,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: "Momenta Gezi" }} />
        <Stack.Screen name="city/[id]" options={{ title: "", headerBackTitle: "Geri" }} />
        <Stack.Screen name="guides" options={{ title: "Rehberler", headerBackTitle: "Geri" }} />
        <Stack.Screen name="guide/[id]" options={{ title: "", headerBackTitle: "Geri" }} />
      </Stack>
    </StoreProvider>
  );
}
