import type { PersonSummary } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { dateLocale, t } from "@/lib/i18n";
import { imageFailed, imageLoaded, imageLoadStarted } from "@/lib/image-perf";

/** Aramada çıkan kişiler: yatay kaydırılan kartlar, dokununca kişi sayfası. */
export function PeopleRow({ people }: { people: PersonSummary[] }) {
  if (people.length === 0) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t("search.people")}</Text>
      <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {people.map((p) => (
          <Link key={p.id} href={{ pathname: "/person/[id]", params: { id: p.id } }} asChild>
            <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <View style={styles.card}>
                <PersonAvatar name={p.name} photoUrl={p.photoUrl} size={56} />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={styles.role}>{p.role}</Text>
                  {p.knownFor ? (
                    <Text style={styles.known} numberOfLines={1}>
                      {p.knownFor}
                    </Text>
                  ) : null}
                </View>
              </View>
            </Pressable>
          </Link>
        ))}
      </ScrollView>
    </View>
  );
}

export function PersonAvatar({ name, photoUrl, size }: { name: string; photoUrl: string | null; size: number }) {
  const style = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.avatarEmpty, style]}>
      <Text style={[styles.initial, { fontSize: size / 2.6 }]}>{name.charAt(0).toLocaleUpperCase(dateLocale())}</Text>
      {photoUrl ? <Image
          source={photoUrl}
          recyclingKey={photoUrl}
          cachePolicy="memory-disk"
          onLoadStart={() => imageLoadStarted(photoUrl)}
          onLoad={(e) => imageLoaded(photoUrl, e.cacheType)}
          onError={() => imageFailed(photoUrl)}
          style={[StyleSheet.absoluteFill, style]}
          contentFit="cover"
        /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: 16 },
  title: { color: colors.text, fontSize: 18, fontFamily: fonts.display, marginBottom: 8 },
  row: { gap: 10 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 10,
    width: 240,
  },
  info: { flex: 1 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  role: { color: colors.accent, fontSize: 12, fontWeight: "700", marginTop: 1 },
  known: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  avatarEmpty: { backgroundColor: colors.border, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  initial: { color: colors.text, fontWeight: "800" },
});
