import Ionicons from "@expo/vector-icons/Ionicons";
import { LoadError } from "@/components/load-error";
import { logError } from "@/lib/report-error";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { Link, useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PersonAvatar } from "@/components/people-row";
import { ScrollButton } from "@/components/scroll-button";
import { useScrollTop } from "@/lib/use-scroll-top";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { getNotifications, markAllNotificationsRead, type AppNotification } from "@/lib/notifications";
import { getFollowedPeople, type FollowedPerson } from "@/lib/person-follows";
import { timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  release: "sparkles",
  video: "logo-youtube",
  follow: "person-add",
  recommendation: "paper-plane",
  message: "chatbubble",
  reply: "chatbubbles",
  like: "heart",
  group: "chatbubbles",
  comment: "chatbox-ellipses",
  price: "pricetag",
  suggestion: "sparkles",
  moderation: "shield-checkmark",
  feedback: "mail-open",
  list: "list",
  voice: "mic",
  promo: "megaphone",
  creation: "color-palette",
  concert: "ticket",
};

/** Bildirimler: yeni eserler (takip edilen kişiler) ve sosyal olaylar. Açılınca hepsi okundu sayılır. */
export default function NotificationsScreen() {
  const { list: scroll, toTop, far } = useScrollTop();
  const { session } = useAuth();
  const myId = session?.user.id;
  const router = useRouter();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [people, setPeople] = useState<FollowedPerson[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  useFocusEffect(
    useCallback(() => {
      if (!myId) return;
      let cancelled = false;
      Promise.all([getNotifications(), getFollowedPeople()])
        .then(([n, p]) => {
          if (cancelled) return;
          setItems(n);
          setPeople(p);
          setFailed(false);
          // Okunmamış vurgusu bu ziyarette kalsın; sunucuda okundu işaretle.
          if (n.some((x) => !x.readAt)) markAllNotificationsRead(myId);
        })
        .catch((e) => {
          if (cancelled) return;
          setFailed(true);
          logError(e, "notifications.load");
        });
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt: "Tekrar dene"
    }, [myId, attempt]),
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerfClip}
        {...scroll}
        data={items ?? []}
        keyExtractor={(n) => n.id}
        contentContainerStyle={styles.list}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <View style={styles.peopleBlock}>
            <Text style={styles.blockTitle}>{t("notifications.following")}</Text>
            {people.length === 0 ? (
              <Text style={styles.muted}>{t("notifications.followingEmpty")}</Text>
            ) : (
              <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people}>
                {people.map((p) => (
                  <Link key={p.personId} href={{ pathname: "/person/[id]", params: { id: p.personId } }} asChild>
                    <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                      <View style={styles.person}>
                        <PersonAvatar name={p.name} photoUrl={p.photoUrl} size={56} />
                        <Text style={styles.personName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        {p.role ? (
                          <Text style={styles.personRole} numberOfLines={1}>
                            {p.role}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  </Link>
                ))}
              </ScrollView>
            )}
            <Text style={[styles.blockTitle, styles.spaced]}>{t("notifications.title")}</Text>
          </View>
        }
        ListEmptyComponent={
          items === null && failed ? (
            <LoadError onRetry={retry} style={styles.spinner} />
          ) : items === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.muted}>{t("notifications.empty")}</Text>
          )
        }
        renderItem={({ item }) => {
          const unread = !item.readAt;
          return (
            <Pressable
              disabled={!item.url}
              onPress={() => item.url && router.push(item.url as Href)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              {item.actor ? (
                <PersonAvatar
                  name={item.actor.displayName ?? item.actor.username}
                  photoUrl={item.actor.avatarUrl}
                  size={40}
                />
              ) : (
                <View style={styles.icon}>
                  <Ionicons name={ICONS[item.kind] ?? "notifications"} size={20} color={colors.accent} />
                </View>
              )}
              <View style={styles.flex}>
                <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.body} numberOfLines={2}>
                  {item.body}
                </Text>
                <Text style={styles.time}>{timeAgoTr(item.createdAt)}</Text>
              </View>
              {unread ? <View style={styles.dot} /> : null}
            </Pressable>
          );
        }}
      />
      <ScrollButton to="up" visible={far} onPress={() => toTop()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  flex: { flex: 1, gap: 2 },
  spinner: { marginTop: 30 },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 14 },
  peopleBlock: { gap: 10, marginBottom: 6 },
  blockTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  spaced: { marginTop: 14 },
  people: { gap: 14 },
  person: { width: 72, alignItems: "center", gap: 4 },
  personName: { color: colors.text, fontSize: 12, fontWeight: "700", textAlign: "center" },
  personRole: { color: colors.textMuted, fontSize: 12 },
  separator: { height: 1, backgroundColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.textSoft, fontSize: 15, fontWeight: "600" },
  titleUnread: { color: colors.text, fontWeight: "800" },
  body: { color: colors.textMuted, fontSize: 13 },
  time: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.accent },
});
