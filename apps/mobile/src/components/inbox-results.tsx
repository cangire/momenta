import { ActivityIndicator, SectionList, StyleSheet, Text, View } from "react-native";

import { ConversationRow } from "@/components/conversation-row";
import { GroupRow } from "@/components/groups-list";
import { LoadError } from "@/components/load-error";
import { colors } from "@/constants/colors";
import type { Conversation } from "@/lib/conversations";
import type { GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { listPerfClip } from "@/lib/list-perf";

type Row = { person: Conversation } | { group: GroupSummary };

/** Mesajlarda arama sonucu: üstte kişiler, altta gruplar; boş bölüm gösterilmez. */
export function InboxResults({
  people,
  groups,
  loading,
  failed,
  onRetry,
  onPersonLongPress,
  onGroupLongPress,
}: {
  people: Conversation[];
  groups: GroupSummary[];
  /** Listelerden biri daha gelmedi. */
  loading: boolean;
  /** Listelerden biri alınamadı: "sonuç yok" demek yanıltır. */
  failed: boolean;
  onRetry: () => void;
  onPersonLongPress: (c: Conversation) => void;
  onGroupLongPress: (g: GroupSummary) => void;
}) {
  const sections = [
    { title: t("inbox.people"), data: people.map((person): Row => ({ person })) },
    { title: t("inbox.groups"), data: groups.map((group): Row => ({ group })) },
  ].filter((s) => s.data.length > 0);
  const waiting = failed ? (
    <LoadError onRetry={onRetry} style={styles.status} />
  ) : loading ? (
    <ActivityIndicator color={colors.accent} style={styles.status} />
  ) : null;

  return (
    <SectionList
      {...listPerfClip}
      testID="inbox-results"
      sections={sections}
      keyExtractor={(r) => ("person" in r ? `p-${r.person.other.id}` : `g-${r.group.id}`)}
      contentContainerStyle={styles.list}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderSectionHeader={({ section }) => <Text style={styles.heading}>{section.title}</Text>}
      renderItem={({ item: r }) =>
        "person" in r ? (
          <ConversationRow conversation={r.person} onLongPress={() => onPersonLongPress(r.person)} />
        ) : (
          <GroupRow group={r.group} onLongPress={() => onGroupLongPress(r.group)} />
        )
      }
      ListFooterComponent={
        waiting ?? (sections.length === 0 ? <Text style={styles.empty}>{t("inbox.noMatch")}</Text> : undefined)
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  heading: { color: colors.textMuted, fontSize: 13, fontWeight: "700", marginTop: 14 },
  separator: { height: 1, backgroundColor: colors.border },
  status: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 30 },
});
