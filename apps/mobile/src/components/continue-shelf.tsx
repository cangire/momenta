import type { LibraryItem } from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";

import { LibraryPoster, type ProgressHandler } from "@/components/library-poster";
import { useMediaMenu } from "@/components/media-menu";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { useHiddenTypes } from "@/lib/content-types";
import { t } from "@/lib/i18n";
import { listInProgress } from "@/lib/library";
import { isSteppable } from "@/lib/progress";
import { logError } from "@/lib/report-error";

const CARD = 108;
const LIMIT = 10;

/**
 * Ana sayfa: "Devam ettiklerin". Uygulamada en sık yapılan iş bölüm / cilt işaretlemek; kütüphaneye ya da içerik
 * sayfasına gitmeden − / + ile yapılır (kartlar kütüphanedekiyle aynı). Ekrana her dönüldüğünde yenilenir; biten
 * içerik raftan düşer. Hiç devam eden yoksa raf görünmez. Bölüm düğmesi olmayanlar (oyun, müzik…) rafa girmez; kitap girer.
 */
export function ContinueShelf({ userId }: { userId: string }) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const hidden = useHiddenTypes();

  const load = useCallback(() => {
    let cancelled = false;
    // Yalnızca − / + ile ilerletilen içerikler (dizi, anime, okunanlar, podcast, YouTube serisi) ve kitap (sayfası kartta yazar,
    // sayfasından değişir); oyun, müzik, film, makale değil.
    listInProgress(userId, LIMIT * 2)
      .then(
        (list) =>
          !cancelled &&
          setItems(list.filter((i) => i.media.type === "book" || isSteppable(i.media.type, i.track)).slice(0, LIMIT)),
      )
      .catch((e) => logError(e, "continueShelf.load"));
    return () => {
      cancelled = true;
    };
  }, [userId]);
  useFocusEffect(load);
  const media = useMediaMenu(load);

  const onProgress: ProgressHandler = (item, progress, done) => {
    setItems((prev) =>
      done ? prev.filter((i) => i.media.id !== item.media.id) : prev.map((i) => (i === item ? { ...i, progress } : i)),
    );
  };

  const visible = items.filter((i) => !hidden.has(i.media.type));
  if (visible.length === 0) return media.menu;

  return (
    <View style={styles.box} testID="continue-shelf">
      <View style={styles.head}>
        <Text style={styles.title}>{t("home.continue")}</Text>
        <Link href="/library" asChild>
          <Pressable hitSlop={8} accessibilityRole="link">
            <Text style={styles.all}>{t("home.continueAll")}</Text>
          </Pressable>
        </Link>
      </View>
      <FlatList
        horizontal
        scrollsToTop={false}
        data={visible}
        keyExtractor={(i) => i.media.id}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        renderItem={({ item }) => (
          <LibraryPoster
            item={item}
            width={CARD}
            onProgress={onProgress}
            onLongPress={() =>
              media.open({
                id: item.media.id,
                type: item.media.type,
                title: item.media.title,
                ytKind: item.media.ytKind,
              })
            }
          />
        )}
      />
      {media.menu}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 26, gap: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 },
  title: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  all: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  row: { paddingHorizontal: 20, gap: 12 },
});
