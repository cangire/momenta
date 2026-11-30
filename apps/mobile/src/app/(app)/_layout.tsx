import { Stack } from "expo-router";
import { useEffect } from "react";

import { initCallKit } from "@/lib/callkit";
import { listenForNotificationTaps, registerForPush } from "@/lib/push";
import { useAuth } from "@/providers/auth-provider";

import { colors } from "@/constants/colors";
import { UnreadProvider } from "@/providers/unread-provider";

export default function AppLayout() {
  const { session } = useAuth();
  const userId = session?.user.id;

  // Giriş yapılmış uygulama açılınca cihazı bildirimler için kaydet ve dokunmaları dinle.
  useEffect(() => {
    if (!userId) return;
    registerForPush(userId);
    const stopTaps = listenForNotificationTaps();
    // iOS: birebir sesli sohbet telefon araması gibi (VoIP push + CallKit).
    const stopCalls = initCallKit();
    return () => {
      stopTaps();
      stopCalls();
    };
  }, [userId]);

  return (
    <UnreadProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="reels" options={{ headerShown: false, animation: "fade_from_bottom" }} />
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
        <Stack.Screen
          name="user/[username]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="inbox"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Öneriler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="video-import"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Film, dizi, anime aktar",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="music-import"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Müzik kitaplığını aktar",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="guide"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Kullanım rehberi",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="list/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Liste",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="list-edit"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Liste",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="group/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Grup",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-ads"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Reklamlar",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="membership"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Üyelik",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="community"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Sizden gelenler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="creation-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Eser paylaş",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="creation/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Sizden gelenler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="meme-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Anlık yap",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Ayarlar",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="feedback"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Geri bildirim",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-feedback"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Geri bildirimler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="voice"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Sesli sohbet",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="meme-list"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Anlıklar",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="meme/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="group-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Yeni grup",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="group-info"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Grup bilgisi",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="upcoming"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Yakında gelecekler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="calendar"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Takvim",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="creator"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Üretici paneli",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="notification-settings"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Bildirimler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="appeals"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Kaldırılan paylaşımlarım",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-appeals"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "İtirazlar",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="stats"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "İstatistiklerim",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="taste"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Zevkini tanıyalım",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Moderasyon",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="user-library"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Kütüphane",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="assistant"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Asistan",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="notifications"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Bildirimler",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="recommendation/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "Sohbet",
            headerBackTitle: "Geri",
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
      </Stack>
    </UnreadProvider>
  );
}
