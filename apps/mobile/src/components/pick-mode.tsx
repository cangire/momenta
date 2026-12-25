import Ionicons from "@expo/vector-icons/Ionicons";
import type { LibraryStatus, SearchResult } from "@momenta/shared";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { ListPickerSheet } from "@/components/add-to-list-button";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { tap } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { libraryStatusLabel } from "@/lib/labels";
import { saveLibraryEntries } from "@/lib/library";
import { useAuth } from "@/providers/auth-provider";

const STATUSES: LibraryStatus[] = ["planned", "in_progress", "completed"];
/** Tek seferde yazılacak en çok içerik (yazma sınırına takılmasın). */
export const MAX_PICK = 100;

/**
 * Toplu seçim (arama, öneriler, filtreyle keşif). Seçim arama ya da süzgeç değişince korunur; alttaki çubuktan
 * hepsine tek seferde durum verilir ya da hepsi bir listeye eklenir.
 */
export function usePick() {
  const userId = useAuth().session?.user.id;
  // null = seçim kapalı.
  const [picked, setPicked] = useState<Map<string, SearchResult> | null>(null);
  const [saving, setSaving] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [added, setAdded] = useState<{ id: string; title: string; count: number } | null>(null);

  function start(item?: SearchResult) {
    tap();
    setAdded(null);
    setPicked(new Map(item ? [[item.id, item]] : []));
  }

  function toggle(item: SearchResult) {
    tap();
    if (picked && picked.size >= MAX_PICK && !picked.has(item.id)) {
      Alert.alert(t("search.pick.max", { count: MAX_PICK }));
      return;
    }
    setPicked((cur) => {
      const next = new Map(cur ?? []);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  }

  async function apply(status: LibraryStatus) {
    if (!userId || !picked || picked.size === 0) return;
    setSaving(true);
    try {
      await saveLibraryEntries(userId, [...picked.keys()], { status });
      tap();
      Alert.alert(t("search.pick.saved", { count: picked.size }));
      setPicked(null);
    } catch {
      Alert.alert(t("search.pick.failed"));
    } finally {
      setSaving(false);
    }
  }

  const items = [...(picked?.values() ?? [])];
  const same = items.length > 0 && items.every((i) => i.type === items[0].type) ? items[0].type : null;
  // YouTube'da kanal ve video durumları farklı adlandırılır: ortak ad kullanılır.
  const type = same === "youtube" ? null : same;
  // Müzikte asıl iş liste yapmak: dolu düğme o olur.
  const listFirst = type === "music";
  const off = items.length === 0 || saving;

  const bar = picked ? (
    <View style={styles.bar}>
      <View style={styles.head}>
        <Text style={styles.count}>
          {items.length > 0 ? t("bulkAdd.selectedCount", { count: items.length }) : t("search.pick.hint")}
        </Text>
        <Pressable onPress={() => setPicked(null)} hitSlop={8} accessibilityRole="button">
          <Text style={styles.cancel}>{t("common.cancel")}</Text>
        </Pressable>
      </View>
      <View style={styles.actions}>
        {STATUSES.map((s) => (
          <Pressable
            key={s}
            onPress={() => apply(s)}
            disabled={off}
            accessibilityRole="button"
            style={[styles.button, styles.cell, !listFirst && styles.main, off && styles.off]}
          >
            {/* Tek türde kendi adı ("İzledim"), karışıkta herkese uyan ad ("Bitirdim"). */}
            <Text style={[styles.buttonText, styles.small]} numberOfLines={1} adjustsFontSizeToFit>
              {type ? libraryStatusLabel(type, s) : t(`search.pick.${s as "planned"}`)}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={() => setListOpen(true)}
        disabled={off}
        accessibilityRole="button"
        style={[styles.button, styles.list, listFirst && styles.main, off && styles.off]}
      >
        <Ionicons name="list" size={16} color={colors.text} />
        <Text style={styles.buttonText}>{t("addToList.title")}</Text>
      </Pressable>
      <ListPickerSheet
        many={items.map((i) => i.id)}
        mediaId=""
        title={t("search.pick.items", { count: items.length })}
        open={listOpen}
        onClose={() => setListOpen(false)}
        onAdded={(list) => {
          setListOpen(false);
          setAdded({ ...list, count: items.length });
          setPicked(null);
        }}
      />
    </View>
  ) : added ? (
    <View style={[styles.bar, styles.head]}>
      <Ionicons name="checkmark-circle" size={20} color={colors.ok} />
      <Text style={[styles.count, styles.addedText]} numberOfLines={2}>
        {t("search.pick.addedToList", { count: added.count, title: added.title })}
      </Text>
      <Pressable
        onPress={() => {
          setAdded(null);
          router.push({ pathname: "/list/[id]", params: { id: added.id } });
        }}
        hitSlop={8}
        accessibilityRole="button"
      >
        <Text style={styles.open}>{t("search.pick.openList")}</Text>
      </Pressable>
      <Pressable
        onPress={() => setAdded(null)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t("common.close")}
      >
        <Ionicons name="close" size={20} color={colors.textMuted} />
      </Pressable>
    </View>
  ) : null;

  return { picked, start, toggle, bar };
}

/** Seçimi başlatan görünür düğme (basılı tutmayı bilmeyenler için). */
export function PickButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={styles.start} accessibilityRole="button">
      <Ionicons name="checkbox-outline" size={16} color={colors.accent} />
      <Text style={styles.startText}>{t("search.pick.select")}</Text>
    </Pressable>
  );
}

/** Seçim açıkken satır: dokununca sayfaya gitmez, işaretlenir. */
export function PickRow({ on, onPress, children }: { on: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <Ionicons
        name={on ? "checkmark-circle" : "ellipse-outline"}
        size={24}
        color={on ? colors.accent : colors.textMuted}
      />
      <View style={styles.flex}>{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  start: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 6 },
  startText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  count: { color: colors.text, fontSize: 14, fontWeight: "700", flex: 1 },
  addedText: { marginVertical: 6 },
  cancel: { color: colors.textMuted, fontSize: 14, fontWeight: "700" },
  open: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 8 },
  cell: { flex: 1 },
  button: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 11,
    paddingHorizontal: 4,
    alignItems: "center",
  },
  main: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  list: { flexDirection: "row", justifyContent: "center", gap: 6 },
  small: { fontSize: 13 },
  off: { opacity: 0.4 },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: "800" },
});
