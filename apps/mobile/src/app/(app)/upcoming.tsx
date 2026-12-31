import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useMediaMenu } from "@/components/media-menu";
import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { saveLibraryEntry } from "@/lib/library";
import { supabase } from "@/lib/supabase";
import { useHiddenTypes } from "@/lib/content-types";
import { useNotSuggested } from "@/lib/not-suggested";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel } from "@/lib/labels";
import { formatDate, t } from "@/lib/i18n";

interface UpcomingItem {
  id: string;
  type: MediaType;
  title: string;
  posterUrl: string | null;
  genres: string[];
  releaseDate: string | null;
  releaseLabel: string | null;
}

interface Shelf {
  key: string;
  title: string;
  items: UpcomingItem[];
}

function dateText(i: UpcomingItem): string | null {
  if (i.releaseDate) {
    const [y, m, d] = i.releaseDate.split("-").map(Number);
    const thisYear = new Date().getFullYear();
    return formatDate(new Date(y, m - 1, d), {
      day: "numeric",
      month: "short",
      year: y !== thisYear ? "numeric" : undefined,
    });
  }
  return i.releaseLabel;
}

const W = 120;

/**
 * Yakında gelecekler: çıkacak filmler, diziler, animeler, mangalar, novel'lar, oyunlar. Gizlenen türlerin rafları
 * gösterilmez. "+" ile İzleyeceğim / Oynayacağım'a eklenir;
 * çıkış günü takvim bildirimi gelir.
 */
export default function UpcomingScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [shelves, setShelves] = useState<Shelf[] | null>(null);
  const [error, setError] = useState(false);
  const [inLibrary, setInLibrary] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const hidden = useHiddenTypes();
  const unwanted = useNotSuggested();
  const media = useMediaMenu(undefined, { suggested: true });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase.functions.invoke<{ shelves: Shelf[] }>("upcoming").then(async ({ data, error: e }) => {
      if (cancelled) return;
      if (e || !data) {
        setError(true);
        setShelves([]);
        return;
      }
      setShelves(data.shelves);
      const ids = data.shelves.flatMap((s) => s.items.map((i) => i.id));
      const { data: rows } = await supabase
        .from("user_library")
        .select("media_id")
        .eq("user_id", userId)
        .in("media_id", ids);
      if (!cancelled) setInLibrary(new Set((rows ?? []).map((r) => r.media_id as string)));
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function add(item: UpcomingItem) {
    if (!userId || inLibrary.has(item.id)) return;
    setBusy(item.id);
    try {
      await saveLibraryEntry(userId, item.id, { status: "planned", rating: null });
      setInLibrary((prev) => new Set(prev).add(item.id));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("upcoming.lead")}</Text>
        {shelves === null ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
        {error ? <Text style={styles.empty}>{t("upcoming.loadFailed")}</Text> : null}
        {(shelves ?? [])
          .map((s) => ({ ...s, items: s.items.filter((i) => !hidden.has(i.type) && !unwanted.has(i.id)) }))
          .filter((s) => s.items.length > 0)
          .map((s) => (
            <View key={s.key} style={styles.shelf}>
              <Text style={styles.heading}>{s.title}</Text>
              <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {s.items.map((i) => {
                  const added = inLibrary.has(i.id);
                  const when = dateText(i);
                  return (
                    <View key={i.id} style={styles.card}>
                      <Link href={{ pathname: "/media/[id]", params: { id: i.id } }} asChild>
                        <Pressable
                          style={({ pressed }) => pressed && { opacity: 0.7 }}
                          onLongPress={() => media.open({ id: i.id, type: i.type, title: i.title })}
                          delayLongPress={350}
                        >
                          <View>
                            {i.posterUrl ? (
                              <PosterImage
                                source={i.posterUrl}
                                title={i.title}
                                type={i.type}
                                style={styles.poster}
                                contentFit="cover"
                                cachePolicy="memory-disk"
                                transition={150}
                              />
                            ) : (
                              <FallbackCover title={i.title} type={i.type} width={W} height={W * 1.5} />
                            )}
                            {when ? (
                              <View style={styles.date}>
                                <Text style={styles.dateText}>{when}</Text>
                              </View>
                            ) : null}
                          </View>
                        </Pressable>
                      </Link>
                      <Text style={styles.title} numberOfLines={2}>
                        {i.title}
                      </Text>
                      <Pressable
                        onPress={() => add(i)}
                        disabled={added || busy === i.id}
                        style={[styles.add, added && styles.added]}
                      >
                        <Ionicons name={added ? "checkmark" : "add"} size={15} color={colors.text} />
                        <Text style={styles.addText} numberOfLines={1}>
                          {added ? t("upcoming.added") : libraryStatusLabel(i.type, "planned")}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          ))}
      </ScrollView>
      {media.menu}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: HEADER_SPACE, paddingBottom: 40 },
  lead: { color: colors.textSoft, fontSize: 14, lineHeight: 20, paddingHorizontal: 20 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: "center", marginTop: 20 },
  shelf: { marginTop: 24 },
  heading: { color: colors.text, fontSize: 19, fontFamily: fonts.display, paddingHorizontal: 20, marginBottom: 10 },
  row: { paddingHorizontal: 20, gap: 12 },
  card: { width: W },
  poster: { width: W, height: W * 1.5, borderRadius: 10, backgroundColor: colors.surface },
  date: {
    position: "absolute",
    left: 6,
    top: 6,
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  dateText: { color: colors.onImage, fontSize: 11, fontWeight: "800" },
  title: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6, minHeight: 34 },
  add: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: 6,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.accentFill,
  },
  added: { backgroundColor: colors.surface },
  addText: { color: colors.text, fontSize: 12, fontWeight: "700" },
});
