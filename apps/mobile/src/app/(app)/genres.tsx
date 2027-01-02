import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { useHiddenTypes } from "@/lib/content-types";
import { takeFindFriendsPrompt } from "@/lib/find-friends";
import { chipId, genreSections, getMyGenres, picksOf, saveMyGenres, selectedOf } from "@/lib/genre-picks";
import { genreLabel } from "@/lib/genres";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { useAuth } from "@/providers/auth-provider";

/** İlk girişte istenen tür sayısı. "Şimdilik geç" hep açık. */
const FIRST_GOAL = 3;

/**
 * Sevdiğin türler. Yeni kullanıcının ilk adımı: binlerce içerik arasından eser aramak yerine birkaç türe dokunur;
 * "Bunlar ilgini çekebilir", Sana özel ve kişi önerileri ilk günden buna göre gelir.
 */
export default function GenresScreen() {
  const userId = useAuth().session?.user.id;
  const first = useLocalSearchParams<{ first?: string }>().first === "1";
  const sections = genreSections(useHiddenTypes());
  // null: kullanıcı henüz dokunmadı, kayıtlı seçim gösterilir.
  const [touched, setTouched] = useState<Set<string> | null>(null);
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof getMyGenres>> | null>(first ? [] : null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = touched ?? selectedOf(sections, saved ?? []);
  // Çoğu içerik türünü kapatan kullanıcıda etiket az kalabilir; hedef var olandan fazla olmasın.
  const goal = Math.min(FIRST_GOAL, sections.flatMap((x) => x.chips).length);
  const missing = first ? goal - selected.size : 0;

  useEffect(() => {
    if (first || !userId) return;
    let cancelled = false;
    getMyGenres(userId)
      .then((g) => !cancelled && setSaved(g))
      .catch((e) => {
        logError(e, "genres.load");
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [first, userId]);

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setTouched(next);
  }

  // Yeni kullanıcıda sıradaki adım bir kez "Arkadaşlarını bul" (kimseyi takip etmeyenin akışı boş kalıyor).
  async function leave() {
    if (first && userId && (await takeFindFriendsPrompt(userId))) {
      router.replace({ pathname: "/find-friends", params: { first: "1" } });
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await saveMyGenres(picksOf(sections, selected));
      await leave();
    } catch (e) {
      logError(e, "genres.save");
      setError(t("taste.saveFailed"));
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t(first ? "genrePicks.leadFirst" : "genrePicks.lead")}</Text>
        {sections.map((s) => (
          <View key={s.key} style={styles.block}>
            <Text style={styles.section}>{t(`genrePicks.${s.key}`)}</Text>
            <View style={styles.chips}>
              {s.chips.map((c) => {
                const id = chipId(s.key, c);
                const on = selected.has(id);
                return (
                  <Pressable
                    key={id}
                    testID={id}
                    onPress={() => toggle(id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={styles.chipText}>{genreLabel(c.label)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        {/* Belli başlı sevdikleri aklında olan için isteğe bağlı yol; ilk girişte akışı bölmesin diye gösterilmez. */}
        {first ? null : (
          <Link href="/taste" asChild>
            <Pressable style={styles.more} accessibilityRole="button">
              <Text style={styles.moreText}>{t("genrePicks.pickTitles")}</Text>
            </Pressable>
          </Link>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error ?? (loadFailed ? t("genrePicks.loadFailed") : null)}</ErrorText>
        <Button
          title={
            missing > 0 ? t("genrePicks.pickMore", { count: missing }) : t(first ? "common.continue" : "common.save")
          }
          // Kayıtlı seçim yüklenmeden kaydetmek eskisini silerdi.
          disabled={missing > 0 || saved === null}
          onPress={save}
          loading={saving}
        />
        {first ? (
          <Pressable onPress={() => void leave()} style={styles.skip} hitSlop={8} accessibilityRole="button">
            <Text style={styles.skipText}>{t("taste.skip")}</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 30 },
  lead: { color: colors.textSoft, fontSize: 15, lineHeight: 21 },
  block: { marginTop: 22 },
  section: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  more: { marginTop: 26, minHeight: 44, justifyContent: "center" },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  skip: { alignSelf: "center", padding: 4 },
  skipText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
});
