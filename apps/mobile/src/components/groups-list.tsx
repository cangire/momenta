import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { Link } from "expo-router";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import type { GroupSummary } from "@/lib/groups";
import { timeAgoTr } from "@/lib/reviews";

/** Öneri kutusundaki "Gruplar" sekmesi. */
export function GroupsList({
  groups,
  searching = false,
  onLongPress,
}: {
  groups: GroupSummary[];
  /** Arama sonucu gösteriliyor: "yeni grup" satırı gizlenir. */
  searching?: boolean;
  onLongPress: (g: GroupSummary) => void;
}) {
  return (
    <FlatList
      {...listPerfClip}
      data={groups}
      keyExtractor={(g) => g.id}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={
        searching ? undefined : (
          <Link href="/group-new" asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <View style={styles.newRow}>
                <Ionicons name="add-circle" size={22} color={colors.accent} />
                <Text style={styles.newText}>{t("groupsList.newGroup")}</Text>
              </View>
            </Pressable>
          </Link>
        )
      }
      ListEmptyComponent={<Text style={styles.empty}>{searching ? t("inbox.noMatch") : t("groupsList.empty")}</Text>}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderItem={({ item: g }) => {
        const preview = g.lastMessage
          ? g.lastMessage.deleted
            ? t("chatDelete.deleted")
            : g.lastMessage.reported
              ? t("chatReport.reported")
              : t("groupsList.preview", {
                  sender: g.lastMessage.sender,
                  text: g.lastMessage.spoiler ? t("groupsList.spoiler") : g.lastMessage.body || t("groupsList.shared"),
                })
          : t("groupsList.noMessages");
        return (
          <Link href={{ pathname: "/group/[id]", params: { id: g.id } }} asChild>
            <Pressable
              onLongPress={() => onLongPress(g)}
              delayLongPress={350}
              style={({ pressed }) => pressed && { opacity: 0.6 }}
            >
              <View style={styles.row}>
                <View>
                  {g.media?.posterUrl ? (
                    <PosterImage
                      source={g.media.posterUrl}
                      title={g.media.title}
                      type={g.media.type}
                      style={styles.poster}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.poster, styles.posterEmpty]}>
                      <Ionicons name="chatbubbles" size={22} color={colors.accent} />
                    </View>
                  )}
                  <View style={styles.avatars}>
                    {g.memberAvatars.slice(0, 2).map((a, i) => (
                      <View key={i} style={[styles.avatarRing, i > 0 && styles.overlap]}>
                        <PersonAvatar name={g.name} photoUrl={a} size={20} />
                      </View>
                    ))}
                  </View>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={1}>
                    {g.name}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {t("groupsList.members", { count: g.memberCount })}
                    {g.media ? ` · ${g.media.title}` : g.list ? ` · ${g.list.title}` : ""}
                  </Text>
                  <Text style={[styles.preview, g.unread > 0 && styles.previewUnread]} numberOfLines={2}>
                    {preview}
                  </Text>
                </View>
                <View style={styles.side}>
                  <Text style={styles.time}>{timeAgoTr(g.lastMessage?.at ?? g.updatedAt)}</Text>
                  {g.unread > 0 ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{g.unread}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          </Link>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  newRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  newText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 24 },
  separator: { height: 1, backgroundColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  poster: { width: 48, height: 72, borderRadius: 6, backgroundColor: colors.surface },
  posterEmpty: { alignItems: "center", justifyContent: "center" },
  avatars: { position: "absolute", right: -8, bottom: -6, flexDirection: "row" },
  avatarRing: { borderWidth: 2, borderColor: colors.bg, borderRadius: 12 },
  overlap: { marginLeft: -8 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  preview: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  previewUnread: { color: colors.text, fontWeight: "700" },
  side: { alignItems: "flex-end", gap: 6 },
  time: { color: colors.textMuted, fontSize: 12 },
  badge: {
    backgroundColor: colors.accentFill,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
});
