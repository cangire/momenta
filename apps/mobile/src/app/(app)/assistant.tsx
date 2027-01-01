import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Link } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { aiErrorMessage } from "@/lib/ai-error";
import { t } from "@/lib/i18n";
import { AiReportButton } from "@/components/ai-report-button";
import { PetMomo } from "@/components/pet-momo";
import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { useMomoHidden } from "@/lib/momo";
import { useOwnSeason } from "@/lib/own-season";
import { supabase } from "@/lib/supabase";
import { mediaTypeLabels } from "@/lib/labels";

interface Pick {
  id: string;
  type: MediaType;
  title: string;
  year: number | null;
  posterUrl: string | null;
  platforms: string[];
  inLibrary: boolean;
  reason: string;
}

const examples = () => [
  t("assistant.example1"),
  t("assistant.example2"),
  t("assistant.example3"),
  t("assistant.example4"),
  t("assistant.example5"),
];

/** "Bu akşam ne izlesem?" — yapay zekâ asistanı; kütüphanenden ve önerilerinden seçer. */
export default function AssistantScreen() {
  const hidden = useMomoHidden();
  const season = useOwnSeason();
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<{ q: string; intro: string; picks: Pick[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask(q: string) {
    const text = q.trim();
    if (text.length < 3 || loading) return;
    setLoading(true);
    setError(null);
    const { data, error: e } = await supabase.functions.invoke<{ intro: string; picks: Pick[]; error?: string }>(
      "assistant",
      { body: { question: text } },
    );
    if (e || !data || data.error) {
      const body = await (e as { context?: Response } | null)?.context?.json?.().catch(() => null);
      setError(aiErrorMessage(body?.error ?? data?.error, t("assistant.unavailable")));
    } else {
      setAnswer({ q: text, intro: data.intro, picks: data.picks });
      setQuestion("");
    }
    setLoading(false);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          {!answer && !loading ? (
            <View style={styles.hero}>
              {hidden === false ? (
                <PetMomo size={112} season={season} />
              ) : (
                <>
                  <Ionicons name="sparkles" size={30} color={colors.accent} />
                  <Text style={styles.heroTitle}>{t("assistant.heroTitle")}</Text>
                </>
              )}
              <Text style={styles.heroSub}>{t("assistant.heroSub")}</Text>
              <View style={styles.examples}>
                {examples().map((e) => (
                  <Pressable key={e} onPress={() => ask(e)} style={styles.example}>
                    <Text style={styles.exampleText}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {answer ? (
            <View style={styles.answer}>
              <View style={styles.bubble}>
                <Text style={styles.bubbleText}>{answer.q}</Text>
              </View>
              <Text style={styles.intro}>{answer.intro}</Text>
              {answer.picks.map((p) => (
                <Link key={p.id} href={{ pathname: "/media/[id]", params: { id: p.id } }} asChild>
                  <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
                    <View style={styles.pick}>
                      {p.posterUrl ? (
                        <PosterImage
                          source={p.posterUrl}
                          title={p.title}
                          type={p.type}
                          style={styles.poster}
                          contentFit="cover"
                        />
                      ) : (
                        <FallbackCover title={p.title} type={p.type} width={64} height={96} radius={8} />
                      )}
                      <View style={styles.flex}>
                        <Text style={styles.title} numberOfLines={2}>
                          {p.title}
                        </Text>
                        <Text style={styles.meta}>
                          {[mediaTypeLabels()[p.type], p.year].filter(Boolean).join(" · ")}
                          {p.inLibrary ? ` · ${t("assistant.inList")}` : ""}
                        </Text>
                        <Text style={styles.reason}>{p.reason}</Text>
                        {p.platforms.length ? (
                          <View style={styles.platforms}>
                            {p.platforms.slice(0, 3).map((pl) => (
                              <View key={pl} style={styles.platform}>
                                <Text style={styles.platformText}>{pl}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                </Link>
              ))}
              <AiReportButton
                feature="assistant"
                output={[answer.q, answer.intro, ...answer.picks.map((p) => `${p.title}: ${p.reason}`)].join("\n")}
              />
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.meta}>{t("assistant.picking")}</Text>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Text style={styles.note}>{t("assistant.note")}</Text>
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            placeholder={t("assistant.placeholder")}
            placeholderTextColor={colors.textMuted}
            value={question}
            onChangeText={setQuestion}
            onSubmitEditing={() => ask(question)}
            returnKeyType="send"
            maxLength={300}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.send")}
            // 40 pt düğme: dokunma alanı 48 pt (iOS 44 / Android 48 en az).
            hitSlop={4}
            onPress={() => ask(question)}
            disabled={loading || question.trim().length < 3}
            style={styles.send}
          >
            <Ionicons name="sparkles" size={18} color={colors.text} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1, gap: 3 },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 14, paddingBottom: 30 },
  hero: { alignItems: "center", gap: 10, marginTop: 10 },
  heroTitle: { color: colors.text, fontSize: 22, fontFamily: fonts.display, textAlign: "center" },
  heroSub: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: "center" },
  examples: { gap: 8, alignSelf: "stretch", marginTop: 8 },
  example: { backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11 },
  exampleText: { color: colors.textSoft, fontSize: 14 },
  answer: { gap: 12 },
  bubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    backgroundColor: colors.accentFill,
    borderRadius: 14,
    borderBottomRightRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bubbleText: { color: colors.text, fontSize: 15 },
  intro: { color: colors.textSoft, fontSize: 15, lineHeight: 21 },
  pick: { flexDirection: "row", gap: 12, backgroundColor: colors.surface, borderRadius: 12, padding: 10 },
  poster: { width: 64, height: 96, borderRadius: 8, backgroundColor: colors.border },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  reason: { color: colors.textSoft, fontSize: 13, lineHeight: 18, marginTop: 2 },
  platforms: { flexDirection: "row", gap: 6, flexWrap: "wrap", marginTop: 4 },
  platform: { backgroundColor: colors.bg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  platformText: { color: colors.text, fontSize: 12, fontWeight: "700" },
  loading: { alignItems: "center", gap: 8, marginTop: 20 },
  error: { color: colors.danger, fontSize: 13, textAlign: "center" },
  note: { color: colors.textMuted, fontSize: 12, textAlign: "center", marginTop: 10 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 18,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accentFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
