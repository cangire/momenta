import Ionicons from "@expo/vector-icons/Ionicons";
import { isSquareCover, type SearchResult } from "@momenta/shared";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { FallbackCover } from "@/components/fallback-cover";
import { Button } from "@/components/form";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { HEADER_SPACE } from "@/constants/layout";
import { useHiddenTypes } from "@/lib/content-types";
import { useNotSuggested } from "@/lib/not-suggested";
import { t } from "@/lib/i18n";
import { importLibraryEntries } from "@/lib/library";
import { showError } from "@/lib/report-error";
import { getSuggestions, type Suggestion } from "@/lib/suggestions";

const SHOWN = 6;

/**
 * İlk girişin son adımı: seçtikleri kütüphanesinde, onlara göre öneriler hemen altında. Öneriler gecikirse ya da
 * gelmezse beklemeden devam edilebilir.
 */
export function TasteResult({
  picks,
  onFriends,
  onDone,
}: {
  picks: SearchResult[];
  onFriends: () => void;
  onDone: () => void;
}) {
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const hidden = useHiddenTypes();
  const unwanted = useNotSuggested();

  useEffect(() => {
    let cancelled = false;
    getSuggestions()
      .then((r) => !cancelled && setItems(r))
      // Yan bilgi: öneri gelmezse bölüm kalkar, kütüphane ve devam düğmesi durur.
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const pickedIds = new Set(picks.map((p) => p.id));
  const shown = (items ?? []).filter((i) => !hidden.has(i.type) && !unwanted.has(i.id) && !pickedIds.has(i.id)).slice(0, SHOWN);

  function add(id: string) {
    if (added.has(id)) return;
    setAdded((prev) => new Set(prev).add(id));
    importLibraryEntries([{ mediaId: id, status: "planned" }]).catch((e: unknown) => {
      setAdded((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      showError(e, "tasteResult.add", t("taste.saveFailed"));
    });
  }

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} testID="taste-result">
        <Text style={styles.title}>{t("taste.resultTitle")}</Text>
        <View style={styles.picks}>
          {picks.slice(0, 5).map((p) => {
            const square = isSquareCover(p.type);
            return p.posterUrl ? (
              <PosterImage
                key={p.id}
                source={p.posterUrl}
                title={p.title}
                type={p.type}
                style={[styles.small, square && styles.smallSquare]}
                contentFit="cover"
              />
            ) : (
              <FallbackCover key={p.id} title={p.title} type={p.type} width={56} height={square ? 56 : 84} />
            );
          })}
        </View>
        {items === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.sub}>{t("taste.resultLoading")}</Text>
          </View>
        ) : shown.length > 0 ? (
          <>
            <Text style={styles.section}>{t("taste.resultForYou")}</Text>
            <Text style={styles.sub}>{t("taste.resultHint")}</Text>
            <View style={styles.grid}>
              {shown.map((item) => {
                const on = added.has(item.id);
                const square = isSquareCover(item.type);
                return (
                  <Pressable
                    key={item.id}
                    testID={`suggest-${item.id}`}
                    onPress={() => add(item.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={styles.cell}
                  >
                    <View>
                      {item.posterUrl ? (
                        <PosterImage
                          source={item.posterUrl}
                          title={item.title}
                          type={item.type}
                          style={[styles.poster, square && styles.square]}
                          contentFit="cover"
                        />
                      ) : (
                        <FallbackCover title={item.title} type={item.type} width={100} height={square ? 100 : 150} />
                      )}
                      <View style={[styles.mark, on && styles.markOn]}>
                        <Ionicons name={on ? "checkmark" : "add"} size={18} color={colors.text} />
                      </View>
                    </View>
                    <Text style={styles.name} numberOfLines={2}>
                      {item.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button title={t("taste.resultDone")} onPress={onDone} />
        <Button variant="ghost" title={t("findFriends.title")} onPress={onFriends} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 30 },
  title: { color: colors.text, fontSize: 24, fontFamily: fonts.display },
  picks: { flexDirection: "row", gap: 8, marginTop: 14, alignItems: "flex-end" },
  small: { width: 56, height: 84, borderRadius: 8, backgroundColor: colors.surface },
  smallSquare: { height: 56 },
  loading: { marginTop: 32, gap: 10, alignItems: "center" },
  section: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 28 },
  sub: { color: colors.textMuted, fontSize: 14, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  cell: { width: 100 },
  poster: { width: 100, height: 150, borderRadius: 10, backgroundColor: colors.surface },
  square: { height: 100 },
  mark: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  markOn: { backgroundColor: colors.accentFill },
  name: { color: colors.text, fontSize: 12, fontWeight: "600", marginTop: 4 },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
