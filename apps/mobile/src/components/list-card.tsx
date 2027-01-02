import Ionicons from "@expo/vector-icons/Ionicons";
import type { ListSummary } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

/** 2×2 poster kolajı; az öğede boş kareler koyu kalır. */
export function ListCover({ covers, size }: { covers: string[]; size: number }) {
  const half = size / 2;
  if (covers.length === 0) {
    return (
      <View style={[styles.cover, styles.coverEmpty, { width: size, height: size }]}>
        <Ionicons name="list" size={size / 3} color={colors.textMuted} />
      </View>
    );
  }
  if (covers.length === 1) {
    return <Image source={covers[0]} style={[styles.cover, { width: size, height: size }]} contentFit="cover" />;
  }
  return (
    <View style={[styles.cover, styles.grid, { width: size, height: size }]}>
      {[0, 1, 2, 3].map((i) =>
        covers[i] ? (
          <Image key={i} source={covers[i]} style={{ width: half, height: half }} contentFit="cover" />
        ) : (
          <View key={i} style={{ width: half, height: half, backgroundColor: colors.border }} />
        ),
      )}
    </View>
  );
}

/** Raf kartı: kolaj, başlık, öğe ve beğeni sayısı. */
export function ListCard({ list, width = 140, showOwner }: { list: ListSummary; width?: number; showOwner?: boolean }) {
  return (
    <Link href={{ pathname: "/list/[id]", params: { id: list.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={{ width }}>
          <ListCover covers={list.covers} size={width} />
          <Text style={styles.title} numberOfLines={2}>
            {!list.isPublic ? <Ionicons name="lock-closed" size={11} color={colors.textMuted} /> : null}
            {!list.isPublic ? " " : ""}
            {list.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {showOwner ? `${list.owner.displayName ?? list.owner.username} · ` : ""}
            {t("list.itemCount", { count: list.itemCount })}
            {list.likeCount ? ` · ♥ ${list.likeCount}` : ""}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  cover: { borderRadius: 10, overflow: "hidden", backgroundColor: colors.surface },
  coverEmpty: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  title: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: 6 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
