import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { PoweredByKlipy } from "@/components/chat-gif";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";
import {
  KLIPY_SEARCH_PLACEHOLDER,
  KLIPY_TOPICS,
  KlipyBusyError,
  klipyAvailable,
  klipyList,
  type KlipyItem,
  type KlipyKind,
} from "@/lib/klipy";

/**
 * Klipy ızgarası: arama boşken trend, yazınca ya da hazır konu seçince arama sonuçları (Klipy'nin verdiği sırayla,
 * araya başka içerik katılmadan). Seçilince `onPick(item, q)`; q, Klipy'ye paylaşım bildirirken gerekir.
 */
export function KlipyGrid({
  kind,
  customerId,
  initialQuery = "",
  columns = 2,
  onPick,
}: {
  kind: KlipyKind;
  customerId: string;
  initialQuery?: string;
  columns?: number;
  onPick: (item: KlipyItem, q: string) => void;
}) {
  const [input, setInput] = useState(initialQuery);
  const [typed, setTyped] = useState(initialQuery);
  // Seçili hazır konu; yazmaya başlayınca kalkar.
  const [topic, setTopic] = useState<string | null>(null);
  const q = topic ?? typed;
  const [state, setState] = useState<{
    key: string;
    items: KlipyItem[];
    page: number;
    hasNext: boolean;
    error: "failed" | "busy" | null;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const key = `${kind}:${q}`;

  // Yazmayı bitirince ara (her harfte istek gitmesin).
  useEffect(() => {
    const id = setTimeout(() => setTyped(input.trim()), 450);
    return () => clearTimeout(id);
  }, [input]);

  useEffect(() => {
    let cancelled = false;
    klipyList(kind, { q, page: 1, customerId })
      .then((p) => !cancelled && setState({ key, items: p.items, page: 1, hasNext: p.hasNext, error: null }))
      .catch(
        (e) =>
          !cancelled &&
          setState({ key, items: [], page: 1, hasNext: false, error: e instanceof KlipyBusyError ? "busy" : "failed" }),
      );
    return () => {
      cancelled = true;
    };
  }, [kind, q, customerId, key]);

  const current = state?.key === key ? state : null;

  async function more() {
    if (!current || !current.hasNext || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = await klipyList(kind, { q, page: current.page + 1, customerId });
      setState((s) =>
        s && s.key === key ? { ...s, items: [...s.items, ...p.items], page: s.page + 1, hasNext: p.hasNext } : s,
      );
    } catch {
      // Sonraki kaydırmada yeniden dener.
    } finally {
      setLoadingMore(false);
    }
  }

  function type(text: string) {
    setTopic(null);
    setInput(text);
  }

  /** Hazır konu (null: trend): yazılan arama silinir. */
  function choose(next: string | null) {
    setInput("");
    setTyped("");
    setTopic(next);
  }

  if (!klipyAvailable) {
    return <Text style={styles.empty}>{t("klipy.unavailable")}</Text>;
  }

  return (
    <View style={styles.flex}>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={input}
          onChangeText={type}
          placeholder={KLIPY_SEARCH_PLACEHOLDER}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          returnKeyType="search"
          onSubmitEditing={() => setTyped(input.trim())}
          autoCorrect={false}
        />
        {input ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.a11y.clear")}
            onPress={() => choose(null)}
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <PoweredByKlipy />
      </View>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        style={styles.topics}
        contentContainerStyle={styles.topicsContent}
      >
        {[{ id: "trend", q: null } as const, ...KLIPY_TOPICS].map((c) => {
          const on = c.q === null ? !topic && !input.trim() : topic === c.q;
          return (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => choose(c.q)}
              hitSlop={{ top: 6, bottom: 6 }}
              style={[styles.topic, on && styles.topicOn]}
            >
              <Text style={[styles.topicText, on && styles.topicTextOn]}>{t(`klipy.topics.${c.id}`)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {!current ? (
        <ActivityIndicator color={colors.accent} style={styles.loading} />
      ) : (
        <FlatList
          {...listPerfClip}
          data={current.items}
          key={columns}
          numColumns={columns}
          keyExtractor={(i) => i.slug}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          columnWrapperStyle={columns > 1 ? styles.row : undefined}
          contentContainerStyle={styles.list}
          onEndReached={more}
          onEndReachedThreshold={0.6}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}
              onPress={() => onPick(item, q)}
              accessibilityLabel={item.title}
            >
              <Image
                source={item.preview.url}
                recyclingKey={item.slug}
                style={[styles.media, kind === "stickers" && styles.sticker]}
                contentFit={kind === "stickers" ? "contain" : "cover"}
                autoplay
              />
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {current.error === "busy" ? t("klipy.busy") : current.error ? t("klipy.failed") : t("klipy.noResults")}
            </Text>
          }
          ListFooterComponent={
            <View style={styles.footer}>{loadingMore ? <ActivityIndicator color={colors.accent} /> : null}</View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  topics: { flexGrow: 0, flexShrink: 0, marginBottom: 8 },
  topicsContent: { paddingHorizontal: 12, gap: 6 },
  topic: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.surface },
  topicOn: { backgroundColor: colors.accentFill },
  topicText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  topicTextOn: { color: colors.text },
  loading: { marginTop: 40 },
  list: { paddingHorizontal: 12, paddingBottom: 24, gap: 6 },
  row: { gap: 6 },
  cell: { flex: 1, borderRadius: 8, overflow: "hidden", backgroundColor: colors.surface },
  media: { width: "100%", aspectRatio: 1 },
  sticker: { backgroundColor: "transparent" },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 40, paddingHorizontal: 24 },
  footer: { alignItems: "center", gap: 8, paddingVertical: 16 },
});
