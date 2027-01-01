import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { useUnread } from "@/providers/unread-provider";
import { SIDEBAR_WIDTH, useSideTabs } from "@/lib/wide-web";

export default function AppLayout() {
  const { count } = useUnread();
  // Bilgisayarda ve geniş tablet pencerelerinde sekmeler solda menü olarak, simgenin yanında adıyla.
  const wide = useSideTabs();
  const { top } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? "left" : "bottom",
        tabBarLabelPosition: wide ? "beside-icon" : undefined,
        // Sol menüde etkin sekmenin zemini (varsayılan mavi zeminde vurgu rengi okunmuyor).
        tabBarActiveBackgroundColor: wide ? colors.surface : undefined,
        tabBarStyle: wide
          ? {
              backgroundColor: colors.bg,
              borderRightColor: colors.border,
              width: SIDEBAR_WIDTH,
              // Tablette ilk sekme saatin altında kalmasın.
              paddingTop: top + 16,
            }
          : { backgroundColor: colors.bg, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.home"),
          tabBarIcon: ({ color, size }) => <Ionicons name="home" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t("common.search"),
          tabBarIcon: ({ color, size }) => <Ionicons name="search" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="feed"
        options={{
          title: t("tabs.feed"),
          tabBarButtonTestID: wide ? "feed-side" : "feed-bottom",
          // Gelen öneri ya da mesaj varsa sekmede rozet.
          tabBarBadge: count > 0 ? (count > 9 ? "9+" : count) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.dangerFill, fontSize: 11, fontWeight: "800" },
          tabBarIcon: ({ color, size }) => <Ionicons name="people" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: t("tabs.library"),
          tabBarIcon: ({ color, size }) => <Ionicons name="albums" color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tabs.profile"),
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle" color={color as string} size={size} />,
        }}
      />
    </Tabs>
  );
}
