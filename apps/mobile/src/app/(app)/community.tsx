import Ionicons from "@expo/vector-icons/Ionicons";
import { LoadError } from "@/components/load-error";
import { Pressable } from "@/components/pressable";
import { listPerf } from "@/lib/list-perf";
import type { CreationKind, UserSummary } from "@momenta/shared";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { klipyAvailable } from "@/lib/klipy";
import { t } from "@/lib/i18n";
import { CommunityTile, entryKey, mergeEntries, type CommunityEntry } from "@/components/community-tile";
import { entryTarget, useEntryMenu } from "@/components/entry-menu";
import { FeaturedStrip } from "@/components/featured-strip";
import { TextField } from "@/components/form";
import { PersonAvatar } from "@/components/people-row";
import { FilterChoice } from "@/components/filter-choice";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { getCreations } from "@/lib/community";
import { getMemes, type MemeKind } from "@/lib/memes";
import { searchUsers } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { useDebounced } from "@/lib/use-debounced";

type Filter = "all" | MemeKind | CreationKind;

const filters = (): [Filter, string][] => [
  ["all", t("communityScreen.all")],
  ["still", t("communityScreen.still")],
  ["clip", t("communityScreen.clip")],
  ["film", t("communityScreen.film")],
  ["series", t("communityScreen.series")],
  ["animation", t("communityScreen.animation")],
  ["game", t("communityScreen.game")],
  ["music", t("communityScreen.music")],
  ["book", t("communityScreen.book")],
  ["article", t("communityScreen.article")],
];

const COLUMNS = 3;
const GAP = 10;

/**
 * Sizden gelenler: kullanıcıların kendi yaptıkları ve GIF / memeler; küçük kutular hâlinde, aranabilir.
 * Dokununca ayrıntı (açıklama, yorum, eleştiri) açılır.
 */
export default function CommunityScreen() {
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 300);
  const { session } = useAuth();
  const myId = session?.user.id;
  const [loaded, setLoaded] = useState<{ key: string; entries: CommunityEntry[]; people: UserSummary[] } | null>(null);
  const [choosing, setChoosing] = useState(false);
  // Basılı tutma menüsünden değişiklik (silme vb.) olunca yeniden yükle.
  const [version, setVersion] = useState(0);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const { open, menu } = useEntryMenu(() => setVersion((v) => v + 1));
  const key = `${filter}|${q}`;
  const entries = loaded?.key === key ? loaded.entries : null;
  const people = loaded?.key === key ? loaded.people : [];
  const tile = Math.floor((width - 40 - GAP * (COLUMNS - 1)) / COLUMNS);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const memeFilter = filter === "still" || filter === "clip" ? filter : null;
      const wantMemes = filter === "all" || memeFilter !== null;
      const wantCreations = memeFilter === null;
      const search = q.length >= 2 ? q : undefined;
      Promise.all([
        wantCreations
          ? getCreations({ kind: filter === "all" ? undefined : (filter as CreationKind), query: search })
          : Promise.resolve([]),
        wantMemes ? getMemes({ query: search, kind: memeFilter ?? undefined }) : Promise.resolve([]),
        // Aramada kişiler de: profiline gidip yaptıklarını görmek için.
        search && myId ? searchUsers(search, myId).catch(() => []) : Promise.resolve([]),
      ])
        .then(([cs, ms, us]) => {
          if (cancelled) return;
          setLoaded({ key, entries: mergeEntries(cs, ms), people: us });
          setFailedKey(null);
        })
        .catch(() => !cancelled && setFailedKey(key));
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filter, q, key, myId, version]),
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerf}
        data={entries ?? []}
        keyExtractor={entryKey}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View>
            <TextField
              placeholder={t("communityScreen.search")}
              value={query}
              onChangeText={setQuery}
              clearButtonMode="while-editing"
              autoCorrect={false}
            />
            <View style={styles.chips}>
              <FilterChoice<Filter>
                title={t("filterChoice.type")}
                value={filter}
                onChange={setFilter}
                options={filters().map(([key, label]) => ({ key, label }))}
              />
            </View>
            {filter === "all" && q.length < 2 ? <FeaturedStrip /> : null}
            {people.length ? (
              <View style={styles.people}>
                <Text style={styles.peopleTitle}>{t("communityScreen.people")}</Text>
                <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.peopleRow}>
                  {people.map((u) => {
                    const name = u.displayName ?? u.username;
                    return (
                      <Link
                        key={u.id}
                        href={{ pathname: "/user/[username]", params: { username: u.username } }}
                        asChild
                      >
                        <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                          <View style={styles.person}>
                            <PersonAvatar name={name} photoUrl={u.avatarUrl} size={52} />
                            <Text style={styles.personName} numberOfLines={1}>
                              {name}
                            </Text>
                            <Text style={styles.personUser} numberOfLines={1}>
                              @{u.username}
                            </Text>
                          </View>
                        </Pressable>
                      </Link>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          entries === null && failedKey === key ? (
            <LoadError
              onRetry={() => {
                setFailedKey(null);
                setVersion((v) => v + 1);
              }}
              style={styles.spinner}
            />
          ) : entries === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>
              {q.length >= 2
                ? people.length
                  ? t("communityScreen.noCreationsPeople")
                  : t("communityScreen.noResults")
                : t("communityScreen.empty")}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <CommunityTile entry={item} width={tile} onLongPress={() => open(entryTarget(item))} />
        )}
      />

      <Pressable style={styles.fab} onPress={() => setChoosing(true)}>
        <Ionicons name="add" size={22} color={colors.text} />
        <Text style={styles.fabText}>{t("common.share")}</Text>
      </Pressable>

      <Modal visible={choosing} transparent animationType="fade" onRequestClose={() => setChoosing(false)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setChoosing(false)}
          accessible={false}
          onAccessibilityEscape={() => setChoosing(false)}
        >
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{t("communityScreen.whatToShare")}</Text>
            <Pressable
              style={styles.option}
              onPress={() => {
                setChoosing(false);
                router.push("/meme-new");
              }}
            >
              <Ionicons name="image-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.optionTitle}>{t("communityScreen.still")}</Text>
                <Text style={styles.optionSub}>{t("communityScreen.stillSub")}</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.option}
              onPress={() => {
                setChoosing(false);
                router.push({ pathname: "/meme-new", params: { mode: "own" } });
              }}
            >
              <Ionicons name="film-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.optionTitle}>{t("communityScreen.clip")}</Text>
                <Text style={styles.optionSub}>{t("communityScreen.clipSub")}</Text>
              </View>
            </Pressable>
            <Pressable
              style={styles.option}
              onPress={() => {
                setChoosing(false);
                router.push("/creation-new");
              }}
            >
              <Ionicons name="sparkles-outline" size={22} color={colors.accent} />
              <View style={styles.flex}>
                <Text style={styles.optionTitle}>{t("communityScreen.own")}</Text>
                <Text style={styles.optionSub}>{t("communityScreen.ownSub")}</Text>
              </View>
            </Pressable>
            {klipyAvailable ? (
              <Pressable
                style={styles.option}
                onPress={() => {
                  setChoosing(false);
                  router.push("/gifs");
                }}
              >
                <Ionicons name="happy-outline" size={22} color={colors.accent} />
                <View style={styles.flex}>
                  <Text style={styles.optionTitle}>{t("klipy.shareGif")}</Text>
                  <Text style={styles.optionSub}>{t("klipy.shareGifSub")}</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Modal>
      {menu}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 110 },
  row: { gap: GAP, marginBottom: 16 },
  chips: { paddingVertical: 12 },
  people: { marginBottom: 14, gap: 8 },
  peopleTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  peopleRow: { gap: 14 },
  person: { width: 72, alignItems: "center", gap: 2 },
  personName: { color: colors.text, fontSize: 12, fontWeight: "700", marginTop: 4 },
  personUser: { color: colors.textMuted, fontSize: 12 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 30 },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.accentFill,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  fabText: { color: colors.text, fontSize: 15, fontWeight: "800" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 4 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
  },
  flex: { flex: 1 },
  optionTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  optionSub: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
});
