import Ionicons from "@expo/vector-icons/Ionicons";
import { threadPoster, threadTitle, type RecommendationThread } from "@momenta/shared";
import { Link } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { PersonAvatar } from "@/components/people-row";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { isPlainChat, unreadOf } from "@/lib/conversations";
import { useUnread } from "@/providers/unread-provider";

/** Raftaki en fazla içerik; hepsi "Tümü" ile öneri kutusunda. */
const MAX = 10;

interface Group {
  key: string;
  title: string;
  posterUrl: string | null;
  /** Bu içeriği öneren sohbetler: okunmamışlar önce, sonra en yeni. */
  threads: RecommendationThread[];
  unread: boolean;
}

/** Aynı içerik birden çok kez önerildiyse tek kart: önerenler birlikte gösterilir. */
function groupByMedia(threads: RecommendationThread[]): Group[] {
  const byMedia = new Map<string, Group>();
  for (const t of threads) {
    const key = t.media ? `m:${t.media.id}` : `l:${t.list?.id}`;
    const g = byMedia.get(key) ?? {
      key,
      title: threadTitle(t),
      posterUrl: threadPoster(t),
      threads: [],
      unread: false,
    };
    g.threads.push(t);
    g.unread ||= unreadOf(t) > 0;
    byMedia.set(key, g);
  }
  // Gelen liste zaten sıralı (okunmamış önce, en yeni önce); ilk görülme sırası korunur.
  return [...byMedia.values()];
}

function senders(g: Group): string {
  const names = [...new Set(g.threads.map((t) => t.other.displayName ?? t.other.username))];
  return names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`;
}

function Card({ g }: { g: Group }) {
  // Dokununca en önemli sohbet açılır (okunmamış varsa o).
  const target = g.threads[0];
  const people = [...new Map(g.threads.map((t) => [t.other.id, t.other])).values()].slice(0, 3);
  return (
    <Link href={{ pathname: "/recommendation/[id]", params: { id: target.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={styles.card}>
          <View>
            {g.posterUrl ? (
              <PosterImage
                source={g.posterUrl}
                title={g.title}
                style={styles.poster}
                contentFit="cover"
                transition={150}
              />
            ) : (
              <FallbackCover title={g.title} type={g.threads[0].media?.type ?? "book"} width={112} height={168} />
            )}
            {/* Önerenlerin fotoğrafları posterin köşesinde üst üste. */}
            <View style={styles.avatars}>
              {people.map((p, i) => (
                <View key={p.id} style={[styles.avatarRing, i > 0 && styles.avatarOverlap]}>
                  <PersonAvatar name={p.displayName ?? p.username} photoUrl={p.avatarUrl} size={24} />
                </View>
              ))}
            </View>
            {g.unread ? <View style={styles.dot} /> : null}
          </View>
          <Text style={[styles.title, !g.unread && styles.titleRead]} numberOfLines={2}>
            {g.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {t("incomingRecs.recommended", { name: senders(g) })}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

/** Ana sayfa: okunmamış önerilerin, diğer raflar gibi yan yana. Hepsi okununca raf kaybolur. */
export function IncomingRecommendations() {
  const { incoming } = useUnread();
  // Yalnızca okunmamışlar: okunanlar zaten Öneriler kutusunda; ana sayfada boşa yer kaplamasın.
  const groups = groupByMedia(incoming.filter((t) => unreadOf(t) > 0 && !isPlainChat(t)));
  if (groups.length === 0) return null;
  const unreadCount = groups.filter((g) => g.unread).length;

  return (
    <View style={styles.shelf}>
      <View style={styles.header}>
        <Ionicons name="paper-plane" size={18} color={colors.accent} />
        <Text style={styles.heading}>{t("incomingRecs.title")}</Text>
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{t("incomingRecs.new", { count: unreadCount })}</Text>
          </View>
        ) : null}
        <View style={styles.flex} />
        <Link href="/inbox" asChild>
          <Pressable hitSlop={8}>
            <Text style={styles.all}>
              {groups.length > MAX ? `${t("incomingRecs.all")} (${groups.length})` : t("incomingRecs.all")}
            </Text>
          </Pressable>
        </Link>
      </View>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {groups.slice(0, MAX).map((g) => (
          <Card key={g.key} g={g} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  shelf: { marginTop: 26 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, marginBottom: 10 },
  heading: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  flex: { flex: 1 },
  badge: { backgroundColor: colors.dangerFill, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "800" },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  row: { paddingHorizontal: 20, gap: 12 },
  card: { width: 112 },
  poster: { width: 112, height: 168, borderRadius: 10, backgroundColor: colors.surface },
  posterEmpty: { borderWidth: 1, borderColor: colors.border, padding: 8, justifyContent: "flex-end" },
  posterFallback: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  avatars: { position: "absolute", left: 6, bottom: 6, flexDirection: "row" },
  avatarRing: { borderWidth: 2, borderColor: colors.bg, borderRadius: 14 },
  avatarOverlap: { marginLeft: -10 },
  dot: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.accentFill,
    borderWidth: 2,
    borderColor: colors.bg,
  },
  title: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6 },
  titleRead: { fontWeight: "600", color: colors.textSoft },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
