import Ionicons from "@expo/vector-icons/Ionicons";
import { type SearchResult } from "@momenta/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { draftKey, saveDraft, useDraft } from "@/lib/drafts";
import { useAuth } from "@/providers/auth-provider";
import { Button, ErrorText } from "@/components/form";
import { MediaLinkPicker } from "@/components/media-link-picker";
import { PollSheet } from "@/components/poll-sheet";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { createPost } from "@/lib/community";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";

const MAX = 1000;

/**
 * Akıştan gönderi yaz: "Şunu izlediniz mi?", "Kitap kulübümüzün yeni kitabı bu, katılmak için yorum yazın". İsteğe
 * bağlı bir içeriğe bağlanır; spoiler işaretliyse akışta dokunana kadar gizli kalır. Dil denetiminden geçer.
 * `body` parametresiyle hazır metinle açılır (ör. yıl özeti); kullanıcı düzenleyip paylaşır.
 */
export default function NewPostScreen() {
  const params = useLocalSearchParams<{ body?: string }>();
  const [body, setBody] = useState(() => (typeof params.body === "string" ? params.body.slice(0, MAX) : ""));
  const [linked, setLinked] = useState<SearchResult | null>(null);
  const [spoiler, setSpoiler] = useState(false);
  const [followersOnly, setFollowersOnly] = useState(false);
  const [polling, setPolling] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hazır metinle açıldıysa (yıl özeti) taslağa dokunulmaz.
  const userId = useAuth().session?.user.id;
  const key = userId && !params.body ? draftKey(userId, "post") : null;
  const restored = useDraft(key, body, setBody);

  async function share() {
    const text = body.trim();
    if (text.length < 2 || sending) return;
    setSending(true);
    setError(null);
    try {
      await createPost({ body: text, mediaId: linked?.id ?? null, hasSpoiler: spoiler, followersOnly });
      if (key) await saveDraft(key, "");
      tap();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("post.failed"));
      setSending(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        <TextInput
          value={body}
          onChangeText={(v) => setBody(v.slice(0, MAX))}
          placeholder={t("post.placeholder")}
          placeholderTextColor={colors.textMuted}
          multiline
          autoFocus={!params.body}
          style={styles.input}
          maxLength={MAX}
        />
        {restored && body ? (
          <View style={styles.row}>
            <Text style={[styles.muted, styles.flex]}>{t("draft.restored")}</Text>
            <Pressable onPress={() => setBody("")} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.draftRemove}>{t("draft.remove")}</Text>
            </Pressable>
          </View>
        ) : null}
        <Text style={styles.count}>
          {body.length}/{MAX}
        </Text>
        <Pressable onPress={() => setPolling(true)} accessibilityRole="button" style={styles.poll}>
          <Ionicons name="podium-outline" size={18} color={colors.accent} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{t("poll.new")}</Text>
            <Text style={styles.muted}>{t("poll.feedHint")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
        <MediaLinkPicker value={linked} onChange={setLinked} hint={t("post.linkHint")} />
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{t("post.spoiler")}</Text>
            <Text style={styles.muted}>{t("post.spoilerHint")}</Text>
          </View>
          <Switch value={spoiler} onValueChange={setSpoiler} />
        </View>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{t("post.followersOnly")}</Text>
            <Text style={styles.muted}>{t("post.followersOnlyHint")}</Text>
          </View>
          <Switch value={followersOnly} onValueChange={setFollowersOnly} />
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title={sending ? t("post.sharing") : t("post.share")} onPress={share} loading={sending} />
      </ScrollView>
      {polling ? (
        <PollSheet
          onClose={() => setPolling(false)}
          onCreated={() => {
            setPolling(false);
            router.back();
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingTop: HEADER_SPACE + 10, gap: 14 },
  input: {
    minHeight: 140,
    color: colors.text,
    fontSize: 17,
    lineHeight: 24,
    textAlignVertical: "top",
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 14,
  },
  count: { color: colors.textMuted, fontSize: 12, alignSelf: "flex-end", marginTop: -8 },
  poll: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  draftRemove: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 13 },
});
