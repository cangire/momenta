import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { FlatList, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { KlipyGrid } from "@/components/klipy-grid";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { klipyAvailable, klipyCustomerId, klipyShared, toChatGif } from "@/lib/klipy";
import type { ReactionValue } from "@/lib/message-reactions";
import { searchReactions } from "@/lib/reaction-emojis";

interface Props {
  visible: boolean;
  userId: string | undefined;
  onClose: () => void;
  onPick: (value: ReactionValue) => void;
}

/** Tepki menüsündeki "+": aranabilen emojiler ve KLIPY çıkartmaları. */
export function ReactionSheet(props: Props) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {/* Kapanınca arama sıfırlansın diye içerik yalnızca açıkken. */}
      {props.visible ? <Content {...props} /> : null}
    </Modal>
  );
}

function Content({ userId, onClose, onPick }: Props) {
  const [tab, setTab] = useState<"emoji" | "stickers">("emoji");
  const [q, setQ] = useState("");
  const customerId = klipyCustomerId(userId ?? "guest");
  const pick = (value: ReactionValue) => {
    onClose();
    onPick(value);
  };
  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Text style={styles.title}>{t("messageReactions.pick")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressable>
      </View>
      {klipyAvailable ? (
        <View style={styles.tabs}>
          {(["emoji", "stickers"] as const).map((k) => (
            <Pressable
              key={k}
              onPress={() => setTab(k)}
              style={[styles.tab, tab === k && styles.tabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === k }}
            >
              <Text style={[styles.tabText, tab === k && styles.tabTextOn]}>
                {k === "emoji" ? "Emoji" : t("memePicker.tabStickers")}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {tab === "stickers" ? (
        <KlipyGrid
          kind="stickers"
          customerId={customerId}
          columns={3}
          onPick={(item, query) => {
            // Küçük gösterildiği için Klipy'nin küçük dosyası yeter.
            pick(toChatGif("stickers", { ...item, full: item.preview }));
            klipyShared("stickers", item.slug, customerId, query);
          }}
        />
      ) : (
        <>
          <View style={styles.search}>
            <Ionicons name="search" size={16} color={colors.textMuted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t("messageReactions.search")}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="while-editing"
            />
          </View>
          <FlatList
            data={searchReactions(q)}
            keyExtractor={(e) => e}
            numColumns={COLUMNS}
            contentContainerStyle={styles.grid}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            renderItem={({ item }) => (
              <Pressable
                onPress={() => pick(item)}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityLabel={t("messageReactions.react", { emoji: item })}
              >
                <Text style={styles.emoji}>{item}</Text>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={styles.empty}>{t("messageReactions.noResults")}</Text>}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const COLUMNS = 7;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  tabs: {
    flexDirection: "row",
    marginHorizontal: 12,
    marginBottom: 4,
    padding: 3,
    backgroundColor: colors.surface,
    borderRadius: 10,
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8 },
  tabOn: { backgroundColor: colors.accentFill },
  tabText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  tabTextOn: { color: colors.text },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 10 },
  grid: { paddingHorizontal: 12, paddingBottom: 24 },
  cell: { width: `${100 / COLUMNS}%`, height: 50, alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: 30, lineHeight: 38 },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: "center", marginTop: 32, paddingHorizontal: 24 },
});
