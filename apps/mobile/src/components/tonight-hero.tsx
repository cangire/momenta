import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { bigPoster } from "@/lib/big-poster";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { libraryStatusLabel, mediaTypeLabels } from "@/lib/labels";
import { getLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { logError } from "@/lib/report-error";
import type { TonightPick } from "@/lib/tonight";

export const HERO_HEIGHT = 500;

/**
 * Ana sayfanın açılışı: günün içeriği, kapağı ekranın üstünü kaplar. Tek dokunuşla listeye eklenir ya da sıradaki
 * önerilir; kapağa dokununca içeriğin sayfası.
 */
export function TonightHero({ picks, userId }: { picks: TonightPick[]; userId: string }) {
  const [index, setIndex] = useState(0);
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const pick = picks[index % picks.length];
  if (!pick?.posterUrl) return null;
  const isAdded = added.has(pick.id);

  async function add() {
    if (isAdded || saving) return;
    setSaving(true);
    try {
      // Kütüphanede zaten varsa (ör. bitirdiyse) durumunu ezme.
      if (!(await getLibraryEntry(userId, pick.id))) {
        await saveLibraryEntry(userId, pick.id, { status: "planned", rating: null });
      }
      tap();
      setAdded((prev) => new Set(prev).add(pick.id));
    } catch (e) {
      logError(e, "tonightHero.add");
      Alert.alert(t("home.tonightAddFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.box} testID="tonight-hero">
      <Link href={{ pathname: "/media/[id]", params: { id: pick.id } }} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={pick.title} style={StyleSheet.absoluteFill}>
          <PosterImage
            source={bigPoster(pick.posterUrl)}
            title={pick.title}
            type={pick.type}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            transition={200}
          />
        </Pressable>
      </Link>
      <View style={[styles.shade, { pointerEvents: "none" }]} />
      <View style={[styles.text, { pointerEvents: "box-none" }]}>
        <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
          {pick.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[mediaTypeLabels()[pick.type], pick.year, pick.shelf].filter(Boolean).join(", ")}
        </Text>
        <View style={styles.buttons}>
          <Pressable
            onPress={add}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{ selected: isAdded, busy: saving }}
            style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
          >
            <Ionicons name={isAdded ? "checkmark" : "add"} size={20} color={colors.bg} />
            <Text style={styles.primaryText} numberOfLines={1}>
              {isAdded ? t("home.tonightAdded") : libraryStatusLabel(pick.type, "planned")}
            </Text>
          </Pressable>
          {picks.length > 1 ? (
            <Pressable
              onPress={() => setIndex((i) => i + 1)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText} numberOfLines={1}>
                {t("home.tonightAnother")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { height: HERO_HEIGHT, justifyContent: "flex-end", backgroundColor: colors.surface },
  // Üstte durum çubuğu ve simgeler, altta başlık okunsun; alt kenar sayfa zeminine karışır.
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundImage: `linear-gradient(to bottom, rgba(43,13,20,0.7) 0%, rgba(43,13,20,0) 24%, rgba(43,13,20,0) 42%, rgba(43,13,20,0.82) 74%, ${colors.bg} 100%)`,
  },
  text: { paddingHorizontal: 20, paddingBottom: 6 },
  title: { color: colors.text, fontSize: 42, lineHeight: 44, letterSpacing: -0.8, fontFamily: fonts.display },
  meta: { color: colors.textSoft, fontSize: 15, marginTop: 6 },
  buttons: { flexDirection: "row", gap: 10, marginTop: 14 },
  button: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  pressed: { opacity: 0.8 },
  primary: { backgroundColor: colors.accent },
  primaryText: { color: colors.bg, fontSize: 16, fontWeight: "700", flexShrink: 1 },
  secondary: { backgroundColor: colors.surface },
  secondaryText: { color: colors.text, fontSize: 16, fontWeight: "600" },
});
