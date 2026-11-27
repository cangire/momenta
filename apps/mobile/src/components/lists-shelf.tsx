import Ionicons from "@expo/vector-icons/Ionicons";
import type { ListSummary } from "@momenta/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { ListCard } from "@/components/list-card";
import { colors } from "@/constants/colors";
import { getUserLists } from "@/lib/lists";

const CARD = 132;

/** Profilde listeler rafı. Kendi profilinde "Yeni liste" kartı da var; başkasının profilinde boşsa gizli. */
export function ListsShelf({ userId, own, title }: { userId: string; own?: boolean; title: string }) {
  const [lists, setLists] = useState<{ userId: string; items: ListSummary[] } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getUserLists(userId)
        .then((items) => !cancelled && setLists({ userId, items }))
        .catch(() => !cancelled && setLists({ userId, items: [] }));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const items = lists?.userId === userId ? lists.items : [];
  if (!own && items.length === 0) return null;

  return (
    <View style={styles.block}>
      <Text style={styles.title}>
        {title} {items.length ? <Text style={styles.count}>{items.length}</Text> : null}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {own ? (
          <Link href="/list-edit" asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <View style={styles.newCard}>
                <Ionicons name="add" size={32} color={colors.accent} />
                <Text style={styles.newText}>Yeni liste</Text>
              </View>
            </Pressable>
          </Link>
        ) : null}
        {items.map((l) => (
          <ListCard key={l.id} list={l} width={CARD} />
        ))}
      </ScrollView>
      {own && items.length === 0 ? (
        <Text style={styles.hint}>
          Film, oyun, albüm, podcast… karışık listeler yap: “Yaz playlist&apos;im”, “Kış için 10 film”. Herkese açık listeler
          profilinde ve arkadaşlarının Akış&apos;ında görünür.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: 26 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800", marginBottom: 10 },
  count: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
  row: { gap: 12 },
  newCard: {
    width: CARD,
    height: CARD,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  newText: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 10 },
});
