import Ionicons from "@expo/vector-icons/Ionicons";
import * as WebBrowser from "expo-web-browser";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";

// Kitapçılar fiyatlarını açık bir arayüzle vermiyor (çoğu otomatik okumayı da yasaklıyor); bu yüzden fiyatlar
// mağazanın kendi aramasında görülür. Karşılaştırma için önce Akakçe (birçok kitapçıyı tek sayfada sıralar).
const STORES: { name: string; url: (q: string) => string }[] = [
  { name: "Kitapyurdu", url: (q) => `https://www.kitapyurdu.com/index.php?route=product/search&filter_name=${q}` },
  { name: "D&R", url: (q) => `https://www.dr.com.tr/search?q=${q}` },
  { name: "Idefix", url: (q) => `https://www.idefix.com/search?q=${q}` },
  { name: "BKM Kitap", url: (q) => `https://www.bkmkitap.com/arama?q=${q}` },
  { name: "Amazon", url: (q) => `https://www.amazon.com.tr/s?k=${q}&i=stripbooks` },
  { name: "Trendyol", url: (q) => `https://www.trendyol.com/sr?q=${q}` },
];

/** Kitap sayfası: fiyat karşılaştırma (Akakçe) ve kitapçılarda arama. Arama: ad + yazar. */
export function BookStores({ title, author }: { title: string; author?: string | null }) {
  const q = encodeURIComponent([title, author].filter(Boolean).join(" "));
  const open = (url: string) => WebBrowser.openBrowserAsync(url);

  return (
    <View style={styles.box}>
      <Text style={styles.title}>{t("bookStores.whereBuy")}</Text>
      <Pressable
        onPress={() => open(`https://www.akakce.com/arama/?q=${q}`)}
        style={({ pressed }) => [styles.compare, pressed && { opacity: 0.8 }]}
      >
        <Ionicons name="pricetags-outline" size={18} color={colors.text} />
        <View style={styles.flex}>
          <Text style={styles.compareTitle}>{t("bookStores.compare")}</Text>
          <Text style={styles.compareSub}>{t("bookStores.compareSub")}</Text>
        </View>
        <Ionicons name="open-outline" size={16} color={colors.text} />
      </Pressable>
      <View style={styles.stores}>
        {STORES.map((s) => (
          <Pressable
            key={s.name}
            onPress={() => open(s.url(q))}
            style={({ pressed }) => [styles.store, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.storeText}>{s.name}</Text>
            <Ionicons name="open-outline" size={12} color={colors.textMuted} />
          </Pressable>
        ))}
      </View>
      <Text style={styles.source}>{t("bookStores.source")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 24, marginHorizontal: 20, gap: 10 },
  title: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  compare: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: colors.accentFill,
  },
  flex: { flex: 1 },
  compareTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  compareSub: { color: colors.text, fontSize: 12, marginTop: 1 },
  stores: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  store: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  storeText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  source: { color: colors.textMuted, fontSize: 12, lineHeight: 15 },
});
