import type { PersonDetail } from "@momenta/shared";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useMediaMenu } from "@/components/media-menu";
import { ConcertButton } from "@/components/concert-button";
import { FollowPersonButton } from "@/components/follow-person-button";
import { MediaRow } from "@/components/media-row";
import { PersonAvatar } from "@/components/people-row";
import { ScrollButton } from "@/components/scroll-button";
import { useScrollTop } from "@/lib/use-scroll-top";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { isMusician } from "@/lib/concerts";
import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

/** Her grupta başta gösterilen eser sayısı. */
const PREVIEW = 8;

export default function PersonScreen() {
  const { list: scroll, toTop, far } = useScrollTop();
  const media = useMediaMenu();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useState<{ id: string; person: PersonDetail | null; error: string | null } | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [bioOpen, setBioOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.functions.invoke<PersonDetail>("person", { body: { id } }).then(({ data, error }) => {
      if (cancelled) return;
      setState({ id, person: data ?? null, error: error || !data ? t("person.loadFailed") : null });
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const current = state?.id === id ? state : null;
  if (!current) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (current.error || !current.person) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{current.error}</Text>
      </View>
    );
  }

  const p = current.person;
  const activeGroup = group && p.groups.some((g) => g.title === group) ? group : null;
  // Tek grup seçiliyse hepsi; değilse her gruptan ön izleme.
  const sections = p.groups
    .filter((g) => !activeGroup || g.title === activeGroup)
    .map((g) => ({
      title: g.title,
      total: g.items.length,
      data: activeGroup ? g.items : g.items.slice(0, PREVIEW),
    }));

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <SectionList
        {...listPerfClip}
        {...scroll}
        sections={sections}
        keyExtractor={(item, index) => `${item.id}-${index}`}
        stickySectionHeadersEnabled={false}
        initialNumToRender={12}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.identity}>
              <PersonAvatar name={p.name} photoUrl={p.photoUrl} size={96} />
              <View style={styles.flex}>
                <Text style={styles.name}>{p.name}</Text>
                <Text style={styles.role}>{p.role}</Text>
                {p.born ? <Text style={styles.muted}>{p.born}</Text> : null}
              </View>
            </View>
            <FollowPersonButton person={p} />
            {isMusician(p.id) ? (
              <ConcertButton artist={{ personId: p.id, artist: p.name, photoUrl: p.photoUrl ?? null }} />
            ) : null}
            {p.bio ? (
              <Pressable onPress={() => setBioOpen((v) => !v)}>
                <Text style={styles.bio} numberOfLines={bioOpen ? undefined : 4}>
                  {p.bio}
                </Text>
              </Pressable>
            ) : null}
            {p.groups.length > 1 ? (
              <ScrollView
                horizontal
                scrollsToTop={false}
                showsHorizontalScrollIndicator={false}
                style={styles.chipScroll}
                contentContainerStyle={styles.chips}
              >
                {[null, ...p.groups.map((g) => g.title)].map((gt) => {
                  const selected = gt === activeGroup;
                  const count = gt ? (p.groups.find((g) => g.title === gt)?.items.length ?? 0) : null;
                  return (
                    <Pressable
                      key={gt ?? "all"}
                      onPress={() => setGroup(gt)}
                      style={[styles.chip, selected && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {gt ?? t("person.all")}
                        {count !== null ? ` ${count}` : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionHeader}>
            {section.title} <Text style={styles.sectionCount}>{section.total}</Text>
          </Text>
        )}
        renderItem={({ item }) => (
          <Link href={{ pathname: "/media/[id]", params: { id: item.id } }} asChild>
            <Pressable
              style={({ pressed }) => pressed && { opacity: 0.6 }}
              onLongPress={() => media.open({ id: item.id, type: item.type, title: item.title, ytKind: item.ytKind })}
              delayLongPress={350}
            >
              <MediaRow
                item={item}
                footer={
                  item.credit ? (
                    <Text style={styles.credit} numberOfLines={1}>
                      {item.credit}
                    </Text>
                  ) : undefined
                }
              />
            </Pressable>
          </Link>
        )}
        renderSectionFooter={({ section }) =>
          !activeGroup && section.data.length < section.total ? (
            <Pressable onPress={() => setGroup(section.title)} style={styles.more} hitSlop={6}>
              <Text style={styles.moreText}>{t("person.seeAll", { count: section.total })}</Text>
            </Pressable>
          ) : null
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
      {media.menu}
      <ScrollButton to="up" visible={far} onPress={() => toTop()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  header: { gap: 14 },
  identity: { flexDirection: "row", alignItems: "center", gap: 16 },
  name: { color: colors.text, fontSize: 26, fontFamily: fonts.display },
  role: { color: colors.accent, fontSize: 14, fontWeight: "700", marginTop: 2 },
  muted: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  bio: { color: colors.textSoft, fontSize: 14, lineHeight: 21 },
  chipScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  chipSelected: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textMuted, fontSize: 14, fontWeight: "600" },
  chipTextSelected: { color: colors.text },
  sectionHeader: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginTop: 20, marginBottom: 4 },
  sectionCount: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  credit: { color: colors.textSoft, fontSize: 13, fontStyle: "italic", marginTop: 2 },
  more: { paddingVertical: 12, alignItems: "center" },
  moreText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  separator: { height: 1, backgroundColor: colors.border },
});
