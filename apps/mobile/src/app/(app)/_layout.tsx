import { Stack } from "expo-router";
import { useEffect } from "react";

import { BadgeUnlock } from "@/components/badge-unlock";
import { OfflinePill } from "@/components/offline-pill";
import { t } from "@/lib/i18n";
import { initCallKit } from "@/lib/callkit";
import { listenForNotificationTaps, registerForPush } from "@/lib/push";
import { useAuth } from "@/providers/auth-provider";

import { HelpButton } from "@/components/help-button";
import { colors } from "@/constants/colors";
import { NotSuggestedBar } from "@/components/not-suggested-bar";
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
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="person/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "",
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="profile-edit"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.editProfile"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="bulk-add"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.bulkAdd"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="user/[username]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: "",
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
          }}
        />
        <Stack.Screen
          name="inbox"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.messages"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerRight: () => <HelpButton topic="groups" />,
          }}
        />
        <Stack.Screen
          name="video-import"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.importScreen"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="music-import"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.importMusic"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="guide"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.guide"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="list/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.list"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="list-edit"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.list"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerRight: () => <HelpButton topic="lists" />,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="group/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.group"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-ads"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.ads"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="membership"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.membership"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="community"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.fromYou"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="creation-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.shareCreation"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="creation/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.fromYou"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="gifs"
          options={{
            headerShown: true,
            headerTitle: t("klipy.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="meme-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.makeMoment"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.settings"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="feedback"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.feedback"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-feedback"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.feedbacks"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="voice"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.voiceChat"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="meme-list"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.moments"),
            headerBackTitle: t("appLayout.back"),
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
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="group-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.newGroup"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="group-info"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.groupInfo"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="upcoming"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.upcoming"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="calendar"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.calendar"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerRight: () => <HelpButton topic="calendar" />,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="creator"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.creatorPanel"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="follows"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("follows.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="follow-requests"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("followRequests.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="privacy-settings"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("privacy.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="notification-settings"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.notifications"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="appeals"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.removedPosts"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="activity"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("activityComments.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="supporter-theme"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("supporterTheme.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="badges"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("badges.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="episode"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("episodeTalk.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="post-new"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("post.newTitle"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="post/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("post.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="muted"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("muted.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="not-suggested"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("notSuggested.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="content-types"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("contentTypes.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="discover"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("discover.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="data-sources"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("dataSources.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-members"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("adminMembers.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-team"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("adminTeam.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-security"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("adminMfa.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-usage"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("adminUsage.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin-appeals"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.appeals"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="stats"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.myStats"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="year-summary"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="genres"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.favGenres"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="taste"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.getToKnowTaste"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="find-friends"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("findFriends.title"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="admin"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.moderation"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="user-library"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.library"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="assistant"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.assistant"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerRight: () => <HelpButton topic="assistant" />,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="notifications"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.notifications"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
        <Stack.Screen
          name="recommendation/[id]"
          options={{
            headerShown: true,
            headerTransparent: true,
            headerTitle: t("appLayout.chat"),
            headerBackTitle: t("appLayout.back"),
            headerTintColor: colors.text,
            headerStyle: { backgroundColor: colors.bg },
          }}
        />
      </Stack>
      <OfflinePill />
      {userId ? <BadgeUnlock key={userId} userId={userId} /> : null}
      {userId ? <NotSuggestedBar userId={userId} /> : null}
    </UnreadProvider>
  );
}
