import Ionicons from "@expo/vector-icons/Ionicons";
import type { ChatGif } from "@momenta/shared";
import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { KlipyWatermark } from "@/components/chat-gif";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import { groupReactions, reactionKey, type MessageReaction, type ReactionValue } from "@/lib/message-reactions";

export interface ReactionPick {
  /** Menüdeki satır: sık kullandıkların önce. */
  options: ReactionValue[];
  /** Şu anki tepkin; yeniden basınca kalkar. */
  mine: ReactionValue | null;
  onPick: (value: ReactionValue) => void;
  /** Bütün emojiler ve çıkartmalar. */
  onMore: () => void;
}

export interface ReactionWho {
  value: ReactionValue;
  names: string;
}

/** Balonun altında yan yana en çok bu kadar çıkartma; fazlası sayıyla. */
const MAX_STICKERS = 3;

/** Tepki olarak çıkartma: Klipy adresinden olduğu gibi, küçük boyda ve filigranıyla. */
function Sticker({ sticker, size }: { sticker: ChatGif; size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <Image source={sticker.url} style={StyleSheet.absoluteFill} contentFit="contain" autoplay />
      <View style={styles.watermark}>
        <KlipyWatermark size={size * 0.45} />
      </View>
    </View>
  );
}

/** Mesaja basılı tutunca menünün üstünde çıkan tepkiler. */
export function ReactionPicker({ options, mine, onPick, onMore }: ReactionPick) {
  return (
    <View style={styles.picker}>
      {options.map((v) => {
        const on = mine !== null && reactionKey(mine) === reactionKey(v);
        const name = typeof v === "string" ? v : t("messageReactions.sticker");
        return (
          <Pressable
            key={reactionKey(v)}
            onPress={() => onPick(v)}
            style={[styles.option, on && styles.optionOn]}
            accessibilityRole="button"
            accessibilityLabel={t("messageReactions.react", { emoji: name })}
            accessibilityState={{ selected: on }}
          >
            {typeof v === "string" ? <Text style={styles.optionText}>{v}</Text> : <Sticker sticker={v} size={36} />}
          </Pressable>
        );
      })}
      <Pressable
        onPress={onMore}
        style={[styles.option, styles.more]}
        accessibilityRole="button"
        accessibilityLabel={t("messageReactions.more")}
      >
        <Ionicons name="add" size={24} color={colors.text} />
      </Pressable>
    </View>
  );
}

/** Tepkilerin listesi: her tepkinin yanında verenler. */
export function WhoReacted({ who }: { who: ReactionWho[] }) {
  return (
    <View style={styles.who}>
      {who.map(({ value, names }) => (
        <View key={reactionKey(value)} style={styles.whoRow}>
          <View style={styles.whoValue}>
            {typeof value === "string" ? (
              <Text style={styles.optionText}>{value}</Text>
            ) : (
              <Sticker sticker={value} size={56} />
            )}
          </View>
          <Text style={styles.whoNames}>{names}</Text>
        </View>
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
  const emojis = groups.flatMap((g) => (typeof g.value === "string" ? [g.value] : []));
  const stickers = groups.flatMap((g) => (typeof g.value === "string" ? [] : [g.value]));
  const emojiCount = reactions.filter((r) => typeof r.value === "string").length;
  const stickerCount = reactions.length - emojiCount;
  const shown = stickers.slice(0, MAX_STICKERS);
  const mineEmoji = reactions.some((r) => r.userId === myId && typeof r.value === "string");
  const label = groups
    .map((g) => `${typeof g.value === "string" ? g.value : t("messageReactions.sticker")} ${g.userIds.length}`)
    .join(", ");
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 10, left: 8, right: 8 }}
      style={[styles.row, right && styles.rowRight]}
      accessibilityRole="button"
      accessibilityLabel={`${t("messageReactions.title")}: ${label}`}
    >
      {emojis.length ? (
        <View style={[styles.chips, mineEmoji && styles.chipsMine]}>
          <Text style={styles.chipText}>{emojis.join(" ")}</Text>
          {emojiCount > 1 ? <Text style={styles.count}>{emojiCount}</Text> : null}
        </View>
      ) : null}
      {shown.map((s) => (
        <Sticker key={s.url} sticker={s} size={48} />
      ))}
      {stickerCount > shown.length ? <Text style={[styles.count, styles.stickerCount]}>{stickerCount}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picker: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 8 },
  option: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", flexShrink: 1 },
  optionOn: { backgroundColor: colors.accentFill },
  optionText: { fontSize: 26, lineHeight: 34 },
  more: { width: 40, height: 40, marginTop: 2, borderWidth: 1, borderColor: colors.border },
  who: { paddingHorizontal: 20, paddingBottom: 6, gap: 6 },
  whoRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 40 },
  whoValue: { width: 56, alignItems: "center" },
  whoNames: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  row: { flexDirection: "row", alignSelf: "flex-start", gap: 6, marginHorizontal: 8 },
  rowRight: { alignSelf: "flex-end" },
  // Balonun alt kenarına biner.
  chips: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    marginTop: -6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipsMine: { borderColor: colors.accent },
  chipText: { fontSize: 14, lineHeight: 19 },
  count: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  stickerCount: { alignSelf: "center" },
  watermark: { width: "100%", height: "100%" },
});
