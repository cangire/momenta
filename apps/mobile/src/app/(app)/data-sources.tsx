import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { t, type TKey } from "@/lib/i18n";

// TMDB'nin onaylı logosu (themoviedb.org/about/logos-attribution), kaynağından gösterilir; renk / oran değiştirilmez.
const TMDB_LOGO =
  "https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg";

const SOURCES: { name: string; what: TKey; url: string }[] = [
  { name: "TMDB", what: "dataSources.tmdb", url: "https://www.themoviedb.org" },
  { name: "JustWatch", what: "dataSources.justwatch", url: "https://www.justwatch.com" },
  { name: "IGDB", what: "dataSources.igdb", url: "https://www.igdb.com" },
  { name: "AniList", what: "dataSources.anilist", url: "https://anilist.co" },
  { name: "Open Library", what: "dataSources.openlibrary", url: "https://openlibrary.org" },
  { name: "OpenAlex", what: "dataSources.openalex", url: "https://openalex.org" },
  { name: "Apple (Apple Music, Podcasts, Books)", what: "dataSources.apple", url: "https://www.apple.com/itunes/" },
  { name: "Grand Comics Database", what: "dataSources.gcd", url: "https://www.comics.org" },
  { name: "Steam", what: "dataSources.steam", url: "https://store.steampowered.com" },
  { name: "Xbox (OpenXBL)", what: "dataSources.xbox", url: "https://xbl.io" },
  { name: "IsThereAnyDeal", what: "dataSources.itad", url: "https://isthereanydeal.com" },
  { name: "YouTube", what: "dataSources.youtube", url: "https://www.youtube.com/t/terms" },
];

/** Veri kaynakları ve atıflar (TMDB logosu ve bildirimi dahil). Ayarlar → Veri kaynakları. */
export default function DataSourcesScreen() {
  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>{t("dataSources.lead")}</Text>
        <View style={styles.tmdb}>
          <Image source={TMDB_LOGO} style={styles.tmdbLogo} contentFit="contain" accessibilityLabel="TMDB" />
          <Text style={styles.notice}>{t("dataSources.tmdbNotice")}</Text>
        </View>
        {SOURCES.map((s) => (
          <Pressable
            key={s.name}
            onPress={() => WebBrowser.openBrowserAsync(s.url)}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
          >
            <View style={styles.info}>
              <Text style={styles.name}>{s.name}</Text>
              <Text style={styles.what}>{t(s.what)}</Text>
            </View>
            <Ionicons name="open-outline" size={16} color={colors.textMuted} />
          </Pressable>
        ))}
        <Text style={styles.footer}>{t("dataSources.footer")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40, gap: 10 },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  tmdb: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, gap: 10, alignItems: "flex-start" },
  tmdbLogo: { width: 140, height: 28 },
  notice: { color: colors.text, fontSize: 13, lineHeight: 19 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  info: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  what: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  footer: { color: colors.textSoft, fontSize: 12, lineHeight: 17, marginTop: 8 },
});
