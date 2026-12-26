import Ionicons from "@expo/vector-icons/Ionicons";
import { Modal, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { KlipyGrid } from "@/components/klipy-grid";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { klipyCustomerId, klipyShared, toChatGif, type ChatGif } from "@/lib/klipy";

/** Mesaja tepki olarak KLIPY çıkartması seç. */
export function StickerPicker({
  visible,
  userId,
  onClose,
  onPick,
}: {
  visible: boolean;
  userId: string | undefined;
  onClose: () => void;
  onPick: (sticker: ChatGif) => void;
}) {
  const customerId = klipyCustomerId(userId ?? "guest");
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title}>{t("messageReactions.pickSticker")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <KlipyGrid
          kind="stickers"
          customerId={customerId}
          columns={3}
          onPick={(item, q) => {
            onClose();
            // Küçük gösterildiği için Klipy'nin küçük dosyası yeter.
            onPick(toChatGif("stickers", { ...item, full: item.preview }));
            klipyShared("stickers", item.slug, customerId, q);
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
});
