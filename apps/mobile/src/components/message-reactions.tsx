import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { REACTIONS, groupReactions, type MessageReaction } from "@/lib/message-reactions";

export interface ReactionPick {
  /** Şu anki tepkin; yeniden basınca kalkar. */
  mine: string | null;
  onPick: (emoji: string) => void;
}

/** Mesaja basılı tutunca menünün üstünde çıkan tepkiler. */
export function ReactionPicker({ mine, onPick }: ReactionPick) {
  return (
    <View style={styles.picker}>
      {REACTIONS.map((e) => (
        <Pressable
          key={e}
          onPress={() => onPick(e)}
          style={[styles.option, mine === e && styles.optionOn]}
          accessibilityRole="button"
          accessibilityLabel={t("messageReactions.react", { emoji: e })}
          accessibilityState={{ selected: mine === e }}
        >
          <Text style={styles.optionText}>{e}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Mesaj balonunun altındaki tepkiler; dokununca kimin verdiği görünür. */
export function MessageReactions({
  reactions,
  myId,
  right,
  onPress,
}: {
  reactions: MessageReaction[];
  myId: string | undefined;
  /** Kendi mesajın: balonla birlikte sağa yaslanır. */
  right: boolean;
  onPress: () => void;
}) {
  if (!reactions.length) return null;
  const groups = groupReactions(reactions);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 10, left: 8, right: 8 }}
      style={[styles.chips, right && styles.chipsRight, reactions.some((r) => r.userId === myId) && styles.chipsMine]}
      accessibilityRole="button"
      accessibilityLabel={`${t("messageReactions.title")}: ${groups.map((g) => `${g.emoji} ${g.userIds.length}`).join(", ")}`}
    >
      <Text style={styles.chipText}>{groups.map((g) => g.emoji).join(" ")}</Text>
      {reactions.length > 1 ? <Text style={styles.count}>{reactions.length}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picker: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 8 },
  option: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", flexShrink: 1 },
  optionOn: { backgroundColor: colors.accentFill },
  optionText: { fontSize: 26, lineHeight: 34 },
  // Balonun alt kenarına biner.
  chips: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    marginTop: -6,
    marginHorizontal: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipsRight: { alignSelf: "flex-end" },
  chipsMine: { borderColor: colors.accent },
  chipText: { fontSize: 14, lineHeight: 19 },
  count: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
});
