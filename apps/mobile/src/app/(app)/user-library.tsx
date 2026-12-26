import { type LibraryItem, type MediaType } from "@momenta/shared";
import { LoadError } from "@/components/load-error";
import { listPerfClip } from "@/lib/list-perf";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useLayoutEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useMediaMenu } from "@/components/media-menu";
import { LibraryPoster } from "@/components/library-poster";
import { sectionTitles, sectionItems, type FriendSection } from "@/components/user-library-shelves";
import { ScrollButton } from "@/components/scroll-button";
import { useScrollTop } from "@/lib/use-scroll-top";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { listLibrary } from "@/lib/library";
import { mediaTypeLabels } from "@/lib/labels";
import { t } from "@/lib/i18n";
import { useAuth } from "@/providers/auth-provider";

const COLUMNS = 3;
const GAP = 10;

/** Arkadaşın bir kütüphane bölümünün tamamı (ör. "Cantest · İstedikleri · Oyun"), 3 sütunlu ızgara. */
export default function UserLibraryScreen() {
  const { list: scroll, toTop, far } = useScrollTop();
  const media = useMediaMenu();
  const { userId, name, section, type } = useLocalSearchParams<{
    userId: string;
    name: string;
    section: FriendSection;
    type?: MediaType | "all";
  }>();
  const myId = useAuth().session?.user.id;
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  useLayoutEffect(() => {
    const own =
      userId === myId && section === "done"
        ? t("profile.ownDone")
        : userId === myId && section === "now"
          ? t("profile.ownNow")
          : null;
    const parts = [name, own ?? sectionTitles()[section] ?? "", type && type !== "all" ? mediaTypeLabels()[type] : ""];
    navigation.setOptions({ headerTitle: parts.filter(Boolean).join(" · ") });
  }, [navigation, name, section, type, userId, myId]);

  useEffect(() => {
    let cancelled = false;
    listLibrary(userId)
      .then((list) => {
        if (cancelled) return;
        const filtered = type && type !== "all" ? list.filter((i) => i.media.type === type) : list;
        setItems(sectionItems(filtered, section));
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [userId, section, type, attempt]);

  const cell = Math.floor((width - 40 - GAP * (COLUMNS - 1)) / COLUMNS);

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerfClip}
        {...scroll}
        data={items ?? []}
        numColumns={COLUMNS}
        keyExtractor={(i) => i.media.id}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        initialNumToRender={12}
        ListEmptyComponent={
          items === null && failed ? (
            <LoadError onRetry={retry} style={styles.spinner} />
          ) : items === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>{t("userLibrary.empty")}</Text>
          )
        }
        renderItem={({ item }) => (
          <View>
            <LibraryPoster
              item={item}
              width={cell}
              showStatus={section === "favorites"}
              onLongPress={() =>
                media.open({
                  id: item.media.id,
                  type: item.media.type,
                  title: item.media.title,
                  ytKind: item.media.ytKind,
                })
              }
            />
          </View>
        )}
      />
      {media.menu}
      <ScrollButton to="up" visible={far} onPress={() => toTop()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  row: { gap: GAP, marginBottom: 16 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 30 },
});
