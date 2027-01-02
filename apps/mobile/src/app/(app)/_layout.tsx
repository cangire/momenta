import { Stack } from "expo-router";
import { useEffect } from "react";

import { BadgeUnlock } from "@/components/badge-unlock";
import { MomoSays } from "@/components/momo-says";
import { OfflinePill } from "@/components/offline-pill";
import { t } from "@/lib/i18n";
import { initCallKit } from "@/lib/callkit";
import { loadOwnTheme } from "@/lib/own-season";
import { listenForNotificationTaps, registerForPush } from "@/lib/push";
import { useAuth } from "@/providers/auth-provider";

import { HelpButton } from "@/components/help-button";
import { colors } from "@/constants/colors";
import { NotSuggestedBar } from "@/components/not-suggested-bar";
import { UnreadProvider } from "@/providers/unread-provider";

/** Üstte başlık ve geri düğmesi; arkası saydam, içerik altından kayar. */
const clearHeader = (title: string) => ({
  headerShown: true,
  headerTransparent: true,
  headerTitle: title,
  headerBackTitle: t("appLayout.back"),
  headerTintColor: colors.text,
});
/** Aynısı, zemini uygulama renginde (uzun listelerde yazı başlığın altına karışmasın). */
const header = (title: string) => ({ ...clearHeader(title), headerStyle: { backgroundColor: colors.bg } });

export default function AppLayout() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const supporter = !!profile?.is_supporter;

  // Kutlama kutularının destekçi teması; üyelik açılınca ya da bitince yenilenir.
  useEffect(() => {
    void loadOwnTheme(userId, supporter);
  }, [userId, supporter]);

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
        <Stack.Screen name="media/[id]" options={clearHeader("")} />
        <Stack.Screen name="person/[id]" options={clearHeader("")} />
        <Stack.Screen name="profile-edit" options={clearHeader(t("appLayout.editProfile"))} />
        <Stack.Screen name="bulk-add" options={clearHeader(t("appLayout.bulkAdd"))} />
        <Stack.Screen name="user/[username]" options={clearHeader("")} />
        <Stack.Screen
          name="inbox"
          options={{ ...clearHeader(t("appLayout.messages")), headerRight: () => <HelpButton topic="groups" /> }}
        />
        <Stack.Screen name="video-import" options={header(t("appLayout.importScreen"))} />
        <Stack.Screen name="music-import" options={header(t("appLayout.importMusic"))} />
        <Stack.Screen name="guide" options={header(t("appLayout.guide"))} />
        <Stack.Screen name="list/[id]" options={header(t("appLayout.list"))} />
        <Stack.Screen
          name="list-edit"
          options={{ ...header(t("appLayout.list")), headerRight: () => <HelpButton topic="lists" /> }}
        />
        <Stack.Screen name="group/[id]" options={header(t("appLayout.group"))} />
        <Stack.Screen name="admin-ads" options={header(t("appLayout.ads"))} />
        <Stack.Screen name="membership" options={header(t("appLayout.membership"))} />
        <Stack.Screen name="community" options={header(t("appLayout.fromYou"))} />
        <Stack.Screen name="creation-new" options={header(t("appLayout.shareCreation"))} />
        <Stack.Screen name="creation/[id]" options={header(t("appLayout.fromYou"))} />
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
        <Stack.Screen name="meme-new" options={header(t("appLayout.makeMoment"))} />
        <Stack.Screen name="settings" options={header(t("appLayout.settings"))} />
        <Stack.Screen name="settings/[section]" options={header("")} />
        <Stack.Screen name="feedback" options={header(t("appLayout.feedback"))} />
        <Stack.Screen name="admin-feedback" options={header(t("appLayout.feedbacks"))} />
        <Stack.Screen name="voice" options={header(t("appLayout.voiceChat"))} />
        <Stack.Screen name="meme-list" options={header(t("appLayout.moments"))} />
        <Stack.Screen name="meme/[id]" options={header("")} />
        <Stack.Screen name="group-new" options={header(t("appLayout.newGroup"))} />
        <Stack.Screen name="group-info" options={header(t("appLayout.groupInfo"))} />
        <Stack.Screen name="upcoming" options={header(t("appLayout.upcoming"))} />
        <Stack.Screen
          name="calendar"
          options={{ ...header(t("appLayout.calendar")), headerRight: () => <HelpButton topic="calendar" /> }}
        />
        <Stack.Screen name="creator" options={header(t("appLayout.creatorPanel"))} />
        <Stack.Screen name="follows" options={header(t("follows.title"))} />
        <Stack.Screen name="follow-requests" options={header(t("followRequests.title"))} />
        <Stack.Screen name="privacy-settings" options={header(t("privacy.title"))} />
        <Stack.Screen name="notification-settings" options={header(t("appLayout.notifications"))} />
        <Stack.Screen name="appeals" options={header(t("appLayout.removedPosts"))} />
        <Stack.Screen name="activity" options={header(t("activityComments.title"))} />
        <Stack.Screen name="supporter-theme" options={header(t("supporterTheme.title"))} />
        <Stack.Screen name="badges" options={header(t("badges.title"))} />
        <Stack.Screen name="episode" options={header(t("episodeTalk.title"))} />
        <Stack.Screen name="post-new" options={header(t("post.newTitle"))} />
        <Stack.Screen name="post/[id]" options={header(t("post.title"))} />
        <Stack.Screen name="muted" options={header(t("muted.title"))} />
        <Stack.Screen name="blocked" options={header(t("blocked.title"))} />
        <Stack.Screen name="not-suggested" options={header(t("notSuggested.title"))} />
        <Stack.Screen name="content-types" options={header(t("contentTypes.title"))} />
        <Stack.Screen name="discover" options={header(t("discover.title"))} />
        <Stack.Screen name="data-sources" options={header(t("dataSources.title"))} />
        <Stack.Screen name="admin-members" options={header(t("adminMembers.title"))} />
        <Stack.Screen name="admin-team" options={header(t("adminTeam.title"))} />
        <Stack.Screen name="admin-security" options={header(t("adminMfa.title"))} />
        <Stack.Screen name="admin-usage" options={header(t("adminUsage.title"))} />
        <Stack.Screen name="admin-appeals" options={header(t("appLayout.appeals"))} />
        <Stack.Screen name="stats" options={header(t("appLayout.myStats"))} />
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
        <Stack.Screen name="genres" options={header(t("appLayout.favGenres"))} />
        <Stack.Screen name="taste" options={header(t("appLayout.getToKnowTaste"))} />
        <Stack.Screen name="find-friends" options={header(t("findFriends.title"))} />
        <Stack.Screen name="admin" options={header(t("appLayout.moderation"))} />
        <Stack.Screen name="user-library" options={header(t("appLayout.library"))} />
        <Stack.Screen
          name="assistant"
          options={{ ...header(t("appLayout.assistant")), headerRight: () => <HelpButton topic="assistant" /> }}
        />
        <Stack.Screen name="notifications" options={header(t("appLayout.notifications"))} />
        <Stack.Screen name="recommendation/[id]" options={header(t("appLayout.chat"))} />
      </Stack>
      <OfflinePill />
      {userId ? <MomoSays /> : null}
      {userId ? <BadgeUnlock key={userId} userId={userId} /> : null}
      {userId ? <NotSuggestedBar userId={userId} /> : null}
    </UnreadProvider>
  );
}
