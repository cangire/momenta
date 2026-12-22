import Ionicons from "@expo/vector-icons/Ionicons";
import type { SearchResult } from "@momenta/shared";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FallbackCover } from "@/components/fallback-cover";
import { Button, ErrorText } from "@/components/form";
import { MediaSearchSheet } from "@/components/media-link-picker";
import { PosterImage } from "@/components/poster-image";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { success } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { mediaTypeLabels } from "@/lib/labels";
import {
  createPoll,
  POLL_HOURS,
  POLL_MAX,
  POLL_MIN,
  POLL_QUESTION_MAX,
  POLL_TOPICS,
  pollTypes,
  type PollHours,
} from "@/lib/polls";

const presets = () => POLL_TOPICS.map((x) => t(x.ask));
const hourLabel = (h: PollHours) => (h === 24 ? t("poll.day") : t("poll.days", { count: h / 24 }));

/**
 * Anket aç: soru (hazır ya da kendi sorun), 2-6 içerik, süre. `groupId` ya da `recommendationId`
 * (kişi sohbeti) verilirse o sohbete, yoksa akışa gider.
 */
export function PollSheet({
  groupId = null,
  recommendationId = null,
  onClose,
  onCreated,
}: {
  groupId?: string | null;
  recommendationId?: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const inChat = !!(groupId || recommendationId);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<SearchResult[]>([]);
  const [hours, setHours] = useState<PollHours>(72);
  const [followersOnly, setFollowersOnly] = useState(false);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Önce soru: seçenek araması sorunun türlerine göre daralır.
  const asked = question.trim().length >= 2;
  /** Soru seçilmeden "İçerik ekle"ye basıldı: uyarı öne çıkar. */
  const [nudged, setNudged] = useState(false);
  /** Kişi, sorunun türleriyle yetinmeyip hepsinde aramak istedi. */
  const [searchAll, setSearchAll] = useState(false);
  const topicTypes = pollTypes(question);
  const types = searchAll ? undefined : topicTypes;

  function ask(text: string) {
    setQuestion(text);
    setSearchAll(false);
  }

  function toggle(m: SearchResult) {
    setOptions((prev) =>
      prev.some((x) => x.id === m.id)
        ? prev.filter((x) => x.id !== m.id)
        : prev.length < POLL_MAX
          ? [...prev, m]
          : prev,
    );
  }

  async function submit() {
    if (sending) return;
    const text = question.trim();
    if (text.length < 2) return setError(t("poll.needQuestion"));
    if (options.length < POLL_MIN) return setError(t("poll.needOptions"));
    setSending(true);
    setError(null);
    try {
      await createPoll({
        question: text,
        mediaIds: options.map((o) => o.id),
        hours,
        groupId,
        recommendationId,
        followersOnly,
      });
      success();
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("poll.failed"));
      setSending(false);
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t("poll.new")}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.close")}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={styles.label}>{t("poll.question")}</Text>
          <View style={styles.chips}>
            {presets().map((q) => (
              <Chip key={q} label={q} on={question === q} onPress={() => ask(q)} />
            ))}
          </View>
          <TextInput
            value={question}
            onChangeText={ask}
            placeholder={t("poll.questionPlaceholder")}
            placeholderTextColor={colors.textMuted}
            maxLength={POLL_QUESTION_MAX}
            style={styles.input}
          />

          <Text style={styles.label}>{t("poll.options", { count: options.length, max: POLL_MAX })}</Text>
          <View style={styles.options}>
            {options.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => toggle(o)}
                accessibilityRole="button"
                accessibilityLabel={t("poll.removeOption", { title: o.title })}
              >
                {o.posterUrl ? (
                  <PosterImage
                    source={o.posterUrl}
                    title={o.title}
                    type={o.type}
                    style={styles.poster}
                    contentFit="cover"
                  />
                ) : (
                  <FallbackCover title={o.title} type={o.type} width={80} height={120} radius={8} />
                )}
                <View style={styles.remove}>
                  <Ionicons name="close" size={14} color={colors.text} />
                </View>
              </Pressable>
            ))}
            {options.length < POLL_MAX ? (
              <Pressable
                onPress={() => (asked ? setPicking(true) : setNudged(true))}
                accessibilityRole="button"
                accessibilityHint={asked ? undefined : t("poll.questionFirst")}
                style={[styles.poster, styles.add, !asked && styles.addOff]}
              >
                <Ionicons name="add" size={24} color={colors.accent} />
                <Text style={styles.addText}>{t("poll.addOption")}</Text>
              </Pressable>
            ) : null}
          </View>
          {!asked ? (
            <Text style={[styles.muted, nudged && styles.warn]} accessibilityLiveRegion="polite">
              {t("poll.questionFirst")}
            </Text>
          ) : types ? (
            <View style={styles.scope}>
              <Text style={styles.muted}>
                {t("poll.searchIn", { types: types.map((x) => mediaTypeLabels()[x]).join(", ") })}
              </Text>
              <Pressable onPress={() => setSearchAll(true)} hitSlop={10} accessibilityRole="button">
                <Text style={styles.scopeLink}>{t("poll.searchAll")}</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.muted}>{searchAll ? t("poll.searchingAll") : t("poll.topicUnknown")}</Text>
          )}

          <Text style={styles.label}>{t("poll.duration")}</Text>
          <View style={styles.chips}>
            {POLL_HOURS.map((h) => (
              <Chip key={h} label={hourLabel(h)} on={hours === h} onPress={() => setHours(h)} />
            ))}
          </View>

          {inChat ? null : (
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{t("post.followersOnly")}</Text>
                <Text style={styles.muted}>{t("post.followersOnlyHint")}</Text>
              </View>
              <Switch
                value={followersOnly}
                onValueChange={setFollowersOnly}
                accessibilityLabel={t("post.followersOnly")}
              />
            </View>
          )}
          <Text style={styles.muted}>{inChat ? t("poll.namesVisible") : t("poll.namesHidden")}</Text>
          <ErrorText>{error}</ErrorText>
          <Button title={t("poll.start")} onPress={submit} loading={sending} />
        </ScrollView>
        {picking ? (
          <MediaSearchSheet
            title={t("poll.pickTitle", { count: options.length, max: POLL_MAX })}
            picked={new Set(options.map((o) => o.id))}
            types={types}
            onPick={toggle}
            onClose={() => setPicking(false)}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.chip, on && styles.chipOn]}
    >
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  label: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  input: { color: colors.text, fontSize: 16, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  poster: { width: 80, height: 120, borderRadius: 8 },
  remove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.veil,
  },
  add: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  addOff: { opacity: 0.45 },
  warn: { color: colors.danger, fontWeight: "700" },
  scope: { gap: 6, alignItems: "flex-start" },
  scopeLink: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  addText: { color: colors.text, fontSize: 12, fontWeight: "700", textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
});
