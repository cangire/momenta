import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerf } from "@/lib/list-perf";
import type { UserSummary } from "@momenta/shared";
import { useEffect, useState } from "react";
import { Alert, FlatList, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { logError } from "@/lib/report-error";
import { Button } from "@/components/form";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { success } from "@/lib/haptics";
import { getListSharedWith, shareList, unshareList } from "@/lib/lists";
import { searchUsers } from "@/lib/social";
import { supabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";

const quickMessages = () => [
  t("shareList.quick.watch"),
  t("shareList.quick.listen"),
  t("shareList.quick.read"),
  t("shareList.quick.play"),
];

type Person = Pick<UserSummary, "id" | "username" | "displayName" | "avatarUrl">;

async function getFollowing(myId: string): Promise<Person[]> {
  const { data: rows } = await supabase.from("follows").select("following_id").eq("follower_id", myId).limit(100);
  const ids = (rows ?? []).map((r) => r.following_id as string);
  if (ids.length === 0) return [];
  const { data } = await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", ids);
  return (data ?? []).map((p) => ({
    id: p.id as string,
    username: p.username as string,
    displayName: (p.display_name as string | null) ?? null,
    avatarUrl: (p.avatar_url as string | null) ?? null,
  }));
}

/**
 * Listeyi kişilerle paylaş: gizli liste olsa da seçilen kişiler görebilir (akışta görünmez). İsteğe bağlı kısa
 * mesaj ("Bunları izleyelim"); kişilere bildirim gider.
 */
export function ShareListSheet({
  listId,
  myId,
  isPublic,
  onClose,
}: {
  listId: string;
  myId: string;
  isPublic: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [following, setFollowing] = useState<Person[]>([]);
  const [found, setFound] = useState<{ q: string; people: Person[] } | null>(null);
  const [shared, setShared] = useState<Person[]>([]);
  const [selected, setSelected] = useState<Map<string, Person>>(new Map());
  const [message, setMessage] = useState(() => quickMessages()[0]);
  const [sending, setSending] = useState(false);
  const q = query.trim();

  useEffect(() => {
    getFollowing(myId)
      .then(setFollowing)
      .catch((e) => logError(e, "share-list-sheet.load"));
    getListSharedWith(listId)
      .then(setShared)
      .catch((e) => logError(e, "share-list-sheet.load"));
  }, [listId, myId]);

  useEffect(() => {
    if (q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchUsers(q)
        .then((p) => !cancelled && setFound({ q, people: p.filter((x) => x.followState !== "blocked") }))
        .catch((e) => logError(e, "share-list-sheet.load"));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, myId]);

  const sharedIds = new Set(shared.map((p) => p.id));
  const people = (q.length >= 2 ? (found?.q === q ? found.people : []) : following).filter((p) => !sharedIds.has(p.id));

  function toggle(p: Person) {
    const next = new Map(selected);
    if (next.has(p.id)) next.delete(p.id);
    else next.set(p.id, p);
    setSelected(next);
  }

  async function send() {
    if (selected.size === 0) return;
    setSending(true);
    try {
      await shareList(listId, [...selected.keys()], message);
      success();
      onClose();
      Alert.alert(t("shareList.sharedTitle"), t("shareList.sharedBody", { count: selected.size }));
    } catch (e) {
      Alert.alert(t("shareList.failedTitle"), e instanceof Error ? e.message : t("shareList.tryAgain"));
    } finally {
      setSending(false);
    }
  }

  async function remove(p: Person) {
    try {
      await unshareList(listId, p.id);
      setShared((prev) => prev.filter((x) => x.id !== p.id));
    } catch {
      Alert.alert(t("shareList.removeFailed"), t("shareList.tryAgain"));
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t("shareList.title")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={colors.text} />
          </Pressable>
        </View>
        <Text style={styles.note}>{isPublic ? t("shareList.notePublic") : t("shareList.notePrivate")}</Text>
        <View style={styles.quick}>
          {quickMessages().map((m) => (
            <Pressable key={m} onPress={() => setMessage(m)} style={[styles.chip, message === m && styles.chipOn]}>
              <Text style={[styles.chipText, message === m && styles.chipTextOn]}>{m}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          value={message}
          onChangeText={setMessage}
          placeholder={t("shareList.notePlaceholder")}
          placeholderTextColor={colors.textMuted}
          maxLength={120}
        />
        <TextInput
          style={styles.input}
          value={query}
          onChangeText={setQuery}
          placeholder={t("shareList.searchPlaceholder")}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
        />
        <FlatList
          {...listPerf}
          data={people}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            shared.length > 0 ? (
              <View style={styles.sharedBox}>
                <Text style={styles.section}>{t("shareList.sharedWith")}</Text>
                {shared.map((p) => (
                  <View key={p.id} style={styles.row}>
                    <PersonAvatar name={p.displayName ?? p.username} photoUrl={p.avatarUrl} size={34} />
                    <Text style={styles.name} numberOfLines={1}>
                      {p.displayName ?? p.username}
                    </Text>
                    <Pressable onPress={() => remove(p)} hitSlop={8}>
                      <Text style={styles.removeText}>{t("shareList.remove")}</Text>
                    </Pressable>
                  </View>
                ))}
                <Text style={styles.section}>{q.length >= 2 ? t("shareList.results") : t("shareList.following")}</Text>
              </View>
            ) : (
              <Text style={styles.section}>{q.length >= 2 ? t("shareList.results") : t("shareList.following")}</Text>
            )
          }
          ListEmptyComponent={
            <Text style={styles.note}>{q.length >= 2 ? t("shareList.nobody") : t("shareList.searchByUsername")}</Text>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => toggle(item)} style={styles.row}>
              <PersonAvatar name={item.displayName ?? item.username} photoUrl={item.avatarUrl} size={40} />
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.displayName ?? item.username}
                </Text>
                <Text style={styles.username}>@{item.username}</Text>
              </View>
              <Ionicons
                name={selected.has(item.id) ? "checkmark-circle" : "ellipse-outline"}
                size={24}
                color={selected.has(item.id) ? colors.accent : colors.textMuted}
              />
            </Pressable>
          )}
        />
        <View style={styles.footer}>
          <Button
            title={selected.size ? t("shareList.shareWithCount", { count: selected.size }) : t("shareList.pickPeople")}
            onPress={send}
            loading={sending}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
  note: { color: colors.textMuted, fontSize: 13, paddingHorizontal: 16 },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 16, paddingBottom: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  chipText: { color: colors.textSoft, fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: colors.text },
  input: {
    marginHorizontal: 16,
    marginTop: 8,
    color: colors.text,
    fontSize: 15,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  list: { padding: 16, gap: 12 },
  sharedBox: { gap: 10 },
  section: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700", flexShrink: 1 },
  username: { color: colors.textMuted, fontSize: 12 },
  removeText: { color: colors.danger, fontSize: 13, fontWeight: "700", marginLeft: "auto" },
  footer: { padding: 16 },
});
