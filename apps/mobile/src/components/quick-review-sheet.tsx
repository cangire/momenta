import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Modal, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { ReviewComposer } from "@/components/reviews-section";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { holdFinished } from "@/lib/finished-event";
import { t } from "@/lib/i18n";
import { saveLibraryEntry } from "@/lib/library";
import { saveReview } from "@/lib/reviews";
import { shareUrl } from "@/lib/share";
import { useAuth } from "@/providers/auth-provider";

/**
 * "İzledim / Okudum / Oynadım" deyince: "Nasıldı?" penceresi. Puan + kısa yorum + spoiler kutusu; paylaşınca yorum
 * takipçilerin Akış'ına düşer. Sonra istersen dışarıda da paylaşırsın (spoiler işaretliyse yorum metni gitmez).
 */
export function QuickReviewSheet({
  visible,
  mediaId,
  title,
  initialRating,
  onClose,
  onSaved,
}: {
  visible: boolean;
  mediaId: string;
  title: string;
  initialRating: number | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const [done, setDone] = useState<{ body: string; hasSpoiler: boolean; rating: number | null } | null>(null);

  // Rozet kutlaması bu pencerenin arkasında kalmasın: kapanınca çıkar.
  useEffect(() => (visible ? holdFinished() : undefined), [visible]);

  function close() {
    setDone(null);
    onClose();
  }

  async function shareOutside() {
    if (!done) return;
    const lines = [
      `${title}${done.rating ? ` · ★ ${done.rating}/10` : ""}`,
      // Spoiler işaretliyse yorum metni dışarıya gitmez.
      done.hasSpoiler ? t("quickReview.spoilerHidden") : `“${done.body.trim()}”`,
      profile ? shareUrl("user", profile.username) : "",
    ].filter(Boolean);
    await Share.share({ message: lines.join("\n") }).catch(() => {});
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={2}>
            {done ? t("quickReview.thanks") : t("quickReview.title", { title })}
          </Text>
          <Pressable onPress={close} hitSlop={10} accessibilityLabel={t("common.close")}>
            <Ionicons name="close" size={26} color={colors.textMuted} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {done ? (
            <View style={styles.done}>
              <Ionicons name="checkmark-circle" size={44} color={colors.accent} />
              <Text style={styles.lead}>{t("quickReview.posted")}</Text>
              <Button title={t("quickReview.shareOutside")} onPress={shareOutside} />
              <Button variant="ghost" title={t("common.ok")} onPress={close} />
            </View>
          ) : (
            <>
              <Text style={styles.lead}>{t("quickReview.lead")}</Text>
              {userId ? (
                <ReviewComposer
                  initial={null}
                  mediaTitle={title}
                  initialRating={initialRating}
                  onCancel={close}
                  onSubmit={async ({ rating, ...input }) => {
                    await saveReview(userId, mediaId, input);
                    if (rating !== initialRating)
                      await saveLibraryEntry(userId, mediaId, { status: "completed", rating });
                    onSaved?.();
                    setDone({ ...input, rating });
                  }}
                />
              ) : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 20 },
  title: { flex: 1, color: colors.text, fontSize: 18, fontFamily: fonts.display },
  body: { paddingHorizontal: 20, paddingBottom: 30, gap: 12 },
  lead: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  done: { alignItems: "stretch", gap: 12, paddingTop: 20 },
});
