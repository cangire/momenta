import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { LOGO_MARK } from "@/constants/logo";
import { fonts } from "@/constants/fonts";
import { t } from "@/lib/i18n";
import { rememberInviter } from "@/lib/invite";
import { APP_STORE_URL, inAppPath, type ShareKind } from "@/lib/share";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

type Preview = Record<string, unknown> & { kind: ShareKind };

const KINDS: ShareKind[] = ["user", "list", "creation", "meme", "group"];
const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : 0);

/**
 * Paylaşılan bağlantının sayfası (oturum gerekmez). Uygulamada oturum açıksa doğrudan ilgili ekrana geçer; web'de
 * oturumsuz ziyaretçiye önizleme, "Uygulamada aç" ve App Store düğmesi gösterir.
 */
export default function SharePage() {
  const { kind: kindParam, id, invite } = useLocalSearchParams<{ kind: string; id: string; invite?: string }>();
  const kind = KINDS.includes(kindParam as ShareKind) ? (kindParam as ShareKind) : null;
  const { session } = useAuth();
  const [data, setData] = useState<Preview | null | undefined>(undefined);

  // Oturum açık (uygulama ya da web): doğrudan ilgili ekran. Grup davetinin kendi ekranı var, oturum gerekmez.
  const leaving = !!session || kind === "group";
  useEffect(() => {
    if (leaving && kind && id) router.replace(inAppPath(kind, id));
  }, [leaving, kind, id]);

  // Davet bağlantısı oturumsuz açıldı: kayıt olursa profil oluştururken davet eden önceden dolu gelir.
  useEffect(() => {
    if (!session && kind === "user" && id && invite) rememberInviter(id);
  }, [session, kind, id, invite]);

  useEffect(() => {
    if (!kind || !id || leaving) return;
    let active = true;
    supabase.rpc("share_preview", { p_kind: kind, p_id: id }).then(({ data: d }) => {
      if (active) setData((d as Preview | null) ?? null);
    });
    return () => {
      active = false;
    };
  }, [kind, id, leaving]);

  if (leaving || data === undefined) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ headerShown: false, title: "Momenta" }} />
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const deepLink =
    kind && id
      ? Linking.createURL(`/s/${kind}/${encodeURIComponent(id)}`, {
          scheme: "momenta",
          queryParams: invite ? { invite: "1" } : undefined,
        })
      : null;

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ headerShown: false, title: data ? titleOf(data) : "Momenta" }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brand}>
          <Image source={LOGO_MARK} style={styles.logo} contentFit="contain" />
          <Text style={styles.brandName}>Momenta</Text>
        </View>

        {invite && data?.kind === "user" ? (
          <Text style={styles.body}>{t("invite.landing", { name: str(data.name) ?? "" })}</Text>
        ) : null}
        {data === null ? <Text style={styles.muted}>{t("share.notFound")}</Text> : <Body d={data} />}

        <View style={styles.actions}>
          {deepLink ? (
            <Pressable style={[styles.button, styles.primary]} onPress={() => Linking.openURL(deepLink)}>
              <Ionicons name="open-outline" size={18} color={colors.text} />
              <Text style={styles.buttonText}>{t("share.openInApp")}</Text>
            </Pressable>
          ) : null}
          {APP_STORE_URL ? (
            <Pressable style={[styles.button, styles.secondary]} onPress={() => Linking.openURL(APP_STORE_URL ?? "")}>
              <Ionicons name="logo-apple" size={18} color={colors.text} />
              <Text style={[styles.buttonText, { color: colors.text }]}>{t("share.getApp")}</Text>
            </Pressable>
          ) : (
            <Text style={styles.muted}>{t("share.comingSoon")}</Text>
          )}
          <Text style={styles.tagline}>{t("share.tagline")}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function titleOf(d: Preview): string {
  return str(d.name) ?? str(d.title) ?? str(d.author) ?? "Momenta";
}

function Body({ d }: { d: Preview }) {
  if (d.kind === "user") {
    const covers = (Array.isArray(d.covers) ? d.covers : []) as string[];
    return (
      <View style={styles.card}>
        {str(d.avatarUrl) ? <Image source={str(d.avatarUrl)} style={styles.avatar} contentFit="cover" /> : null}
        <Text style={styles.title}>{str(d.name)}</Text>
        <Text style={styles.muted}>@{str(d.username)}</Text>
        <Text style={styles.meta}>
          {t("share.followers", { n: num(d.followers) })} · {t("share.libraryCount", { n: num(d.library) })}
        </Text>
        {covers.length ? (
          <View style={styles.covers}>
            {covers.map((c) => (
              <Image key={c} source={c} style={styles.cover} contentFit="cover" />
            ))}
          </View>
        ) : null}
      </View>
    );
  }
  if (d.kind === "list") {
    const items = (Array.isArray(d.items) ? d.items : []) as { title: string; posterUrl: string | null }[];
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{str(d.title)}</Text>
        <Text style={styles.muted}>
          {t("share.by", { name: str(d.owner) ?? "" })} · {t("share.items", { n: num(d.count) })}
        </Text>
        {str(d.description) ? <Text style={styles.body}>{str(d.description)}</Text> : null}
        <View style={styles.covers}>
          {items.map((i, n) =>
            i.posterUrl ? (
              <Image key={`${i.title}-${n}`} source={i.posterUrl} style={styles.cover} contentFit="cover" />
            ) : null,
          )}
        </View>
        {items.map((i, n) => (
          <Text key={`t-${n}`} style={styles.row} numberOfLines={1}>
            {n + 1}. {i.title}
          </Text>
        ))}
      </View>
    );
  }
  if (d.kind === "creation") {
    return (
      <View style={styles.card}>
        {str(d.coverUrl) ? <Image source={str(d.coverUrl)} style={styles.hero} contentFit="cover" /> : null}
        <Text style={styles.title}>{str(d.title)}</Text>
        <Text style={styles.muted}>
          {t("share.by", { name: str(d.author) ?? "" })} · {t("share.likes", { n: num(d.likes) })}
        </Text>
        {str(d.description) ? <Text style={styles.body}>{str(d.description)}</Text> : null}
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {d.hasSpoiler ? (
        <Text style={styles.meta}>{t("share.spoiler")}</Text>
      ) : str(d.imageUrl) ? (
        <Image
          source={str(d.imageUrl)}
          style={[styles.hero, { aspectRatio: Math.max(0.6, Math.min(2, num(d.aspect) || 1)) }]}
          contentFit="contain"
        />
      ) : null}
      {str(d.topText) || str(d.bottomText) ? (
        <Text style={styles.body}>{[str(d.topText), str(d.bottomText)].filter(Boolean).join(" / ")}</Text>
      ) : null}
      <Text style={styles.muted}>
        {t("share.by", { name: str(d.author) ?? "" })}
        {str(d.mediaTitle) ? ` · ${str(d.mediaTitle)}` : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  content: { padding: 24, gap: 20, maxWidth: 560, width: "100%", alignSelf: "center" },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  logo: { width: 36, height: 36 },
  brandName: { color: colors.text, fontSize: 20, fontFamily: fonts.display },
  card: { gap: 8, padding: 16, borderRadius: 16, backgroundColor: colors.surface },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  title: { color: colors.text, fontSize: 22, fontFamily: fonts.display },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  meta: { color: colors.textSoft, fontSize: 13 },
  body: { color: colors.textSoft, fontSize: 15, lineHeight: 22 },
  row: { color: colors.text, fontSize: 14 },
  covers: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginVertical: 4 },
  cover: { width: 64, height: 96, borderRadius: 8, backgroundColor: colors.bg },
  hero: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: colors.bg },
  actions: { gap: 10, alignItems: "stretch" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
  },
  primary: { backgroundColor: colors.accentFill },
  secondary: { backgroundColor: colors.surface },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: "800" },
  tagline: { color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 6 },
});
