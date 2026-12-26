import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FallbackCover } from "@/components/fallback-cover";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import { listPerfClip } from "@/lib/list-perf";
import { listNotSuggested, suggestAgain, type NotSuggestedMedia } from "@/lib/not-suggested";
import { logError, showError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

/** Önerilmeyenler: "Bunu bana önerme" denen içerikler; buradan yeniden önerilebilir yapılır. */
export default function NotSuggestedScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<NotSuggestedMedia[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    listNotSuggested(userId)
      .then((x) => !cancelled && setItems(x))
      .catch((e) => {
        logError(e, "notSuggested.list");
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function allow(item: NotSuggestedMedia) {
    if (!userId) return;
    try {
      await suggestAgain(userId, item.id);
      setItems((list) => list?.filter((x) => x.id !== item.id) ?? null);
    } catch (e) {
      showError(e, "notSuggested.allow", t("notSuggested.failed"));
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {!items && !error ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <FlatList
          {...listPerfClip}
          data={items ?? []}
          keyExtractor={(i) => i.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={<Text style={styles.hint}>{t("notSuggested.lead")}</Text>}
          ListEmptyComponent={
            <Text style={styles.empty}>{t(error ? "notSuggested.loadFailed" : "notSuggested.empty")}</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.row}>
              <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
                <Pressable style={styles.flex}>
                  <View style={styles.info}>
                    {item.posterUrl ? (
                      <PosterImage
                        source={item.posterUrl}
                        title={item.title}
                        type={item.type}
                        style={styles.poster}
                        contentFit="cover"
                      />
                    ) : (
                      <FallbackCover title={item.title} type={item.type} width={44} height={66} radius={6} />
                    )}
                    <View style={styles.flex}>
                      <Text style={styles.title} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.meta}>{mediaTypeLabels()[item.type]}</Text>
                    </View>
                  </View>
                </Pressable>
              </Link>
              <Pressable
                onPress={() => allow(item)}
                hitSlop={8}
                style={styles.button}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}: ${t("notSuggested.undo")}`}
              >
                <Text style={styles.buttonText}>{t("notSuggested.undo")}</Text>
              </Pressable>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  loading: { marginTop: 140 },
  list: { paddingHorizontal: 16, paddingTop: HEADER_SPACE, paddingBottom: 32 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginVertical: 12 },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 32 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  info: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  flex: { flex: 1 },
  poster: { width: 44, height: 66, borderRadius: 6, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
  button: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surface },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
