import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerfClip } from "@/lib/list-perf";
import type { ListSummary } from "@momenta/shared";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ErrorText } from "@/components/form";
import { ListCover } from "@/components/list-card";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { addManyToList, addToList, createList, getUserLists, myListsWith, removeFromList } from "@/lib/lists";
import { useAuth } from "@/providers/auth-provider";
import { t } from "@/lib/i18n";

/** Detay sayfasında "Listeye ekle": listelerinde işaretle/kaldır, yeni liste oluştur. */
export function AddToListButton({
  mediaId,
  title,
  filled,
}: {
  mediaId: string;
  title: string;
  /** Dolu düğme: müzikte asıl eylem listeye eklemek. */
  filled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.trigger, filled && styles.triggerFilled, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="list" size={16} color={filled ? colors.text : colors.accent} />
        <Text style={[styles.triggerText, filled && { color: colors.text }]}>{t("addToList.title")}</Text>
      </Pressable>
      <ListPickerSheet mediaId={mediaId} title={title} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Liste seçme penceresi (detay sayfası ve basılı tutma menüsü). `many` verilirse (toplu seçim) dokunulan ya da yeni
 * oluşturulan listeye hepsi birden eklenir ve `onAdded` çağrılır.
 */
export function ListPickerSheet({
  mediaId,
  title,
  open,
  onClose,
  many,
  onAdded,
}: {
  mediaId: string;
  title: string;
  open: boolean;
  onClose: () => void;
  many?: string[];
  onAdded?: (list: { id: string; title: string }) => void;
}) {
  const { session } = useAuth();
  const myId = session?.user.id;
  // `loadedFor`: listelerin hangi açılış için okunduğu — açılışta ve başka içerikte yeniden okunur.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [inLists, setInLists] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const isMany = many !== undefined;

  useEffect(() => {
    if (!open || !myId) return;
    let cancelled = false;
    Promise.all([
      getUserLists(myId).catch(() => [] as ListSummary[]),
      isMany ? new Set<string>() : myListsWith(mediaId, myId).catch(() => new Set<string>()),
    ]).then(([mine, containing]) => {
      if (cancelled) return;
      setLists(mine);
      setInLists(containing);
      setError(null);
      setLoadedFor(mediaId);
    });
    return () => {
      cancelled = true;
      setLoadedFor(null);
    };
  }, [open, mediaId, myId, isMany]);

  async function toggle(listId: string) {
    setBusy(listId);
    setError(null);
    try {
      if (many) {
        await addManyToList(listId, many);
        onAdded?.({ id: listId, title: lists?.find((l) => l.id === listId)?.title ?? "" });
        return;
      }
      const had = inLists.has(listId);
      if (had) await removeFromList(listId, mediaId);
      else await addToList(listId, mediaId);
      // Satırdaki öğe sayısı da hemen değişsin.
      setLists((prev) =>
        prev ? prev.map((l) => (l.id === listId ? { ...l, itemCount: l.itemCount + (had ? -1 : 1) } : l)) : prev,
      );
      setInLists((prev) => {
        const next = new Set(prev);
        if (next.has(listId)) next.delete(listId);
        else next.add(listId);
        return next;
      });
    } catch {
      setError(t("addToList.failed"));
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    if (!myId || !newTitle.trim()) return;
    setBusy("new");
    setError(null);
    try {
      const id = await createList({ title: newTitle, description: "", isPublic: true });
      if (many) {
        // Liste oluştu: ekleme başarısız olursa ikinci deneme yeni liste açmasın, listede görünsün.
        setNewTitle("");
        setLists(await getUserLists(myId));
        await addManyToList(id, many);
        onAdded?.({ id, title: newTitle.trim() });
        return;
      }
      await addToList(id, mediaId);
      setNewTitle("");
      setInLists((prev) => new Set(prev).add(id));
      setLists(await getUserLists(myId));
    } catch {
      setError(t("addToList.createFailed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} numberOfLines={1}>
              {t("addToList.titleWith", { title })}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={26} color={colors.textMuted} />
            </Pressable>
          </View>

          <View style={styles.newRow}>
            <TextInput
              style={styles.input}
              placeholder={t("addToList.newPlaceholder")}
              placeholderTextColor={colors.textMuted}
              value={newTitle}
              onChangeText={setNewTitle}
              maxLength={100}
              onSubmitEditing={create}
              returnKeyType="done"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.a11y.add")}
              onPress={create}
              disabled={!newTitle.trim() || busy === "new"}
              style={styles.newButton}
            >
              {busy === "new" ? (
                <ActivityIndicator color={colors.text} size="small" />
              ) : (
                <Ionicons name="add" size={22} color={colors.text} />
              )}
            </Pressable>
          </View>
          <ErrorText>{error}</ErrorText>

          {lists === null || loadedFor !== mediaId ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : lists.length === 0 ? (
            <Text style={styles.empty}>{t("addToList.empty")}</Text>
          ) : (
            <FlatList
              {...listPerfClip}
              data={lists}
              keyExtractor={(l) => l.id}
              style={styles.list}
              renderItem={({ item }) => {
                const on = inLists.has(item.id);
                return (
                  <Pressable onPress={() => toggle(item.id)} disabled={busy === item.id} style={styles.row}>
                    <ListCover covers={item.covers} size={48} />
                    <View style={styles.flex}>
                      <Text style={styles.name} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.meta}>
                        {t("list.itemCount", { count: item.itemCount })}
                        {item.isPublic ? "" : ` · ${t("list.private")}`}
                      </Text>
                    </View>
                    {busy === item.id ? (
                      <ActivityIndicator color={colors.accent} size="small" />
                    ) : (
                      <Ionicons
                        name={on ? "checkmark-circle" : "add-circle-outline"}
                        size={26}
                        color={on ? colors.accent : colors.textMuted}
                      />
                    )}
                  </Pressable>
                );
              }}
            />
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 4 },
  triggerFilled: {
    alignSelf: "stretch",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.accentFill,
  },
  triggerText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12, padding: 20 },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 18, fontFamily: fonts.display },
  newRow: { flexDirection: "row", gap: 8, paddingHorizontal: 20 },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    fontSize: 15,
    padding: 12,
  },
  newButton: {
    width: 46,
    borderRadius: 12,
    backgroundColor: colors.accentFill,
    alignItems: "center",
    justifyContent: "center",
  },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, lineHeight: 22, textAlign: "center", padding: 24 },
  list: { flex: 1, paddingHorizontal: 20, marginTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  flex: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 13 },
});
