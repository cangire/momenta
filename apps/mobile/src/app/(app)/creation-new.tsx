import Ionicons from "@expo/vector-icons/Ionicons";
import { type CreationKind } from "@momenta/shared";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useLeaveGuard } from "@/components/leave-guard";
import { Pressable } from "@/components/pressable";
import { logError } from "@/lib/report-error";
import { CreationExtrasEditor, EMPTY_EXTRAS, type ExtrasDraft } from "@/components/creation-extras-editor";
import { HowToLink } from "@/components/how-to-link";
import { DateField } from "@/components/date-field";
import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import {
  getCreation,
  getCreationExtras,
  linkLabel,
  publishCreation,
  updateCreation,
  uploadCreationImage,
} from "@/lib/community";
import { AiReportButton } from "@/components/ai-report-button";
import { polishCreation, type PolishResult } from "@/lib/creator";
import { useAuth } from "@/providers/auth-provider";
import { t, type TKey } from "@/lib/i18n";
import { creationKindLabels, creationLinkError } from "@/lib/labels";

const KINDS: CreationKind[] = ["article", "book", "film", "series", "animation", "game", "music"];

const LINK_HINT: Record<CreationKind, TKey> = {
  article: "creationNew.hintArticle",
  book: "creationNew.hintBook",
  film: "creationNew.hintFilm",
  series: "creationNew.hintSeries",
  animation: "creationNew.hintAnimation",
  game: "creationNew.hintGame",
  music: "creationNew.hintMusic",
};

/**
 * Eser paylaş: tür, başlık, ne yaptığını anlatan açıklama, kapak görseli, bağlantı (makalede metnin kendisi).
 * Metinler gönderilmeden önce sunucuda dil denetiminden geçer.
 */
export default function CreationNewScreen() {
  // `id` verilirse düzenleme: alanlar mevcut eserle dolar, kaydedince güncellenir.
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const { session } = useAuth();
  const [existingCover, setExistingCover] = useState<string | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(!!editId);
  const [kind, setKind] = useState<CreationKind>("film");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  /** YYYY-AA-GG ya da boş. */
  const [release, setRelease] = useState("");
  const [cover, setCover] = useState<{ uri: string; mimeType: string } | null>(null);
  const [spoiler, setSpoiler] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extras, setExtras] = useState<ExtrasDraft>(EMPTY_EXTRAS);
  /** Açılıştaki hali: değişiklik var mı diye bakılır. */
  const [savedFields, setSavedFields] = useState(() => JSON.stringify([null, "", "", "", "", "", false]));
  const [savedExtras, setSavedExtras] = useState(() => JSON.stringify(EMPTY_EXTRAS));
  const [ai, setAi] = useState<PolishResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    getCreationExtras(editId)
      .then((x) => {
        if (cancelled) return;
        const loaded: ExtrasDraft = {
          gallery: x.gallery.map((remote) => ({ remote })),
          videoUrl: x.videoUrl ?? "",
          credits: x.credits,
          links: x.links.map((l) => l.url),
        };
        setExtras(loaded);
        setSavedExtras(JSON.stringify(loaded));
      })
      .catch((e) => logError(e, "creation-new.load"));
    getCreation(editId)
      .then((c) => {
        if (cancelled || !c) return;
        setKind(c.kind);
        setTitle(c.title);
        setDescription(c.description);
        setBody(c.body ?? "");
        setLink(c.linkUrl ?? "");
        setRelease(c.releaseDate ?? "");
        setSpoiler(c.hasSpoiler);
        setExistingCover(c.coverUrl);
        setSavedFields(
          JSON.stringify([
            c.kind,
            c.title,
            c.description,
            c.body ?? "",
            c.linkUrl ?? "",
            c.releaseDate ?? "",
            c.hasSpoiler,
          ]),
        );
      })
      .finally(() => !cancelled && setLoadingEdit(false));
    return () => {
      cancelled = true;
    };
  }, [editId]);

  const fields = JSON.stringify([editId ? kind : null, title, description, body, link, release, spoiler]);
  const { guard, leave } = useLeaveGuard(
    !loadingEdit && (fields !== savedFields || !!cover || JSON.stringify(extras) !== savedExtras),
  );

  async function pickCover() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    if ((a.fileSize ?? 0) > 8 * 1024 * 1024) {
      setError(t("creationNew.imageTooBig"));
      return;
    }
    setError(null);
    setCover({ uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" });
  }

  async function askAi() {
    setAiLoading(true);
    setError(null);
    try {
      setAi(await polishCreation({ kind, title, description }, t("creationNew.aiFailed")));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("creationNew.aiFailed"));
    } finally {
      setAiLoading(false);
    }
  }

  async function publish() {
    if (!session) return;
    // Bağlantı zorunlu (türe göre): boş / sahte paylaşımlar dolmasın. Makalede bağlantı ya da metin yeter (bağlantı
    // yoksa metin en az 100 karakter). Sunucu da aynı kuralla denetler.
    const text = body.trim();
    if (kind === "article" && !link.trim() && text && text.length < 100) {
      setError(t("creationNew.articleTooShort"));
      return;
    }
    const linkError = kind === "article" && !link.trim() && text.length >= 100 ? null : creationLinkError(kind, link);
    if (linkError) {
      setError(linkError);
      return;
    }
    const releaseDate = release;
    setSaving(true);
    setError(null);
    try {
      const coverUrl = cover ? await uploadCreationImage(session.user.id, cover.uri, cover.mimeType) : existingCover;
      // Galeri: yeni seçilenler yüklenir, öncekiler olduğu gibi kalır.
      const gallery = await Promise.all(
        extras.gallery.map((g) => ("remote" in g ? g.remote : uploadCreationImage(session.user.id, g.uri, g.mimeType))),
      );
      const links = extras.links.map((u) => u.trim()).filter(Boolean);
      const more = {
        gallery,
        videoUrl: extras.videoUrl.trim(),
        credits: extras.credits.map((c) => ({ name: c.name.trim(), role: c.role.trim() })).filter((c) => c.name),
        links: links.map((url) => ({ url, label: linkLabel(url) })),
      };
      if (editId) {
        await updateCreation(editId, {
          kind,
          title,
          description,
          body: kind === "article" ? body : "",
          coverUrl,
          linkUrl: link.trim(),
          hasSpoiler: spoiler,
          releaseDate,
          ...more,
        });
        leave(() => router.back());
        return;
      }
      const id = await publishCreation({
        kind,
        title,
        description,
        body: kind === "article" ? body : "",
        coverUrl,
        linkUrl: link.trim(),
        hasSpoiler: spoiler,
        releaseDate,
        ...more,
      });
      leave(() => router.replace({ pathname: "/creation/[id]", params: { id } }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : t("creationNew.publishFailed");
      setSaving(false);
      if (msg.includes("üretici üyeliği") || msg.includes("creator membership")) {
        Alert.alert(t("creationNew.membershipTitle"), msg, [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("creationNew.viewMembership"), onPress: () => router.push("/membership") },
        ]);
        return;
      }
      setError(msg);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {editId ? <Stack.Screen options={{ headerTitle: t("creationNew.editTitle") }} /> : null}
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        <View style={styles.top}>
          <Text style={[styles.label, styles.first]}>{t("creationNew.kind")}</Text>
          <HowToLink topic="community" />
        </View>
        <View style={styles.kinds}>
          {KINDS.map((k) => (
            <Pressable key={k} onPress={() => setKind(k)} style={[styles.kind, kind === k && styles.kindOn]}>
              <Text style={[styles.kindText, kind === k && styles.kindTextOn]}>{creationKindLabels()[k]}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>{t("creationNew.title")}</Text>
        <TextField
          placeholder={t("creationNew.titlePlaceholder")}
          value={title}
          onChangeText={setTitle}
          maxLength={120}
        />

        <Text style={styles.label}>{t("creationNew.descLabel")}</Text>
        <TextInput
          style={[styles.area, styles.areaMedium]}
          placeholder={t("creationNew.descPlaceholder")}
          placeholderTextColor={colors.textMuted}
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={2000}
        />

        <Button title={t("creationNew.aiButton")} variant="ghost" onPress={askAi} loading={aiLoading} />
        {ai ? (
          <View style={styles.aiBox}>
            <Text style={styles.aiHead}>{t("creationNew.aiTitle")}</Text>
            {ai.fixedTitle && ai.fixedTitle !== title ? (
              <AiRow label={t("creationNew.aiFixedTitle")} text={ai.fixedTitle} onUse={() => setTitle(ai.fixedTitle)} />
            ) : null}
            {ai.titles.map((x) => (
              <AiRow key={x} label={t("creationNew.aiAltTitles")} text={x} onUse={() => setTitle(x)} />
            ))}
            {ai.description && ai.description !== description ? (
              <AiRow
                label={t("creationNew.aiDesc")}
                text={ai.description}
                onUse={() => setDescription(ai.description)}
              />
            ) : null}
            {ai.kind !== kind ? (
              <AiRow
                label={t("creationNew.aiKind", { kind: creationKindLabels()[ai.kind] })}
                text=""
                onUse={() => setKind(ai.kind)}
              />
            ) : null}
            {ai.tips.map((x) => (
              <Text key={x} style={styles.muted}>
                • {x}
              </Text>
            ))}
            <AiReportButton
              feature="creatorPolish"
              output={[ai.fixedTitle, ...ai.titles, ai.description, ...ai.tips].filter(Boolean).join("\n")}
            />
            <Pressable onPress={() => setAi(null)}>
              <Text style={styles.aiClose}>{t("creationNew.aiClose")}</Text>
            </Pressable>
          </View>
        ) : null}

        {kind === "article" ? (
          <>
            <Text style={styles.label}>{t("creationNew.article")}</Text>
            <TextInput
              style={[styles.area, styles.areaLarge]}
              placeholder={t("creationNew.articlePlaceholder")}
              placeholderTextColor={colors.textMuted}
              value={body}
              onChangeText={setBody}
              multiline
              maxLength={20000}
            />
          </>
        ) : null}

        <Text style={styles.label}>
          {kind === "article" ? t("creationNew.linkOptional") : t("creationNew.linkRequired")}
        </Text>
        <TextField
          placeholder={t(LINK_HINT[kind])}
          value={link}
          onChangeText={setLink}
          autoCapitalize="none"
          keyboardType="url"
          maxLength={500}
        />

        <Text style={styles.label}>{t("creationNew.release")}</Text>
        <DateField value={release} onChange={setRelease} placeholder={t("creationNew.releasePlaceholder")} />

        <Text style={styles.label}>{t("creationNew.coverLabel")}</Text>
        <Pressable onPress={pickCover} style={styles.coverBox}>
          {cover || existingCover ? (
            <Image source={cover?.uri ?? existingCover} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={styles.coverEmpty}>
              <Ionicons name="image-outline" size={26} color={colors.accent} />
              <Text style={styles.coverText}>{t("creationNew.coverPick")}</Text>
            </View>
          )}
        </Pressable>

        <CreationExtrasEditor
          key={loadingEdit ? "loading" : "ready"}
          value={extras}
          onChange={setExtras}
          onError={setError}
        />

        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{t("creationNew.spoiler")}</Text>
            <Text style={styles.muted}>{t("creationNew.spoilerHint")}</Text>
          </View>
          <Switch value={spoiler} onValueChange={setSpoiler} trackColor={{ true: colors.accent }} />
        </View>
        <Text style={styles.rules}>{t("creationNew.rules")}</Text>
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button
          title={editId ? t("common.save") : t("common.share")}
          onPress={publish}
          loading={saving || loadingEdit}
        />
      </View>
      {guard}
    </SafeAreaView>
  );
}

function AiRow({ label, text, onUse }: { label: string; text: string; onUse: () => void }) {
  return (
    <View style={styles.aiRow}>
      <View style={styles.flex}>
        <Text style={styles.aiLabel}>{label}</Text>
        {text ? <Text style={styles.aiText}>{text}</Text> : null}
      </View>
      <Pressable onPress={onUse} style={styles.aiUse}>
        <Text style={styles.aiUseText}>{t("creationNew.aiUse")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  aiBox: { gap: 10, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  aiHead: { color: colors.accent, fontSize: 13, fontWeight: "800" },
  aiRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  aiLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  aiText: { color: colors.text, fontSize: 14, marginTop: 2 },
  aiUse: { borderRadius: 999, borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 12, paddingVertical: 6 },
  aiUseText: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  aiClose: { color: colors.textMuted, fontSize: 12, textAlign: "right" },
  container: { flex: 1, backgroundColor: colors.bg },
  first: { marginTop: 0 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  content: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 30, gap: 8 },
  label: { color: colors.text, fontSize: 15, fontWeight: "800", marginTop: 10 },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kind: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  kindOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  kindText: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  kindTextOn: { color: colors.text },
  area: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    color: colors.text,
    fontSize: 15,
    padding: 12,
    textAlignVertical: "top",
  },
  areaMedium: { minHeight: 110 },
  areaLarge: { minHeight: 240 },
  coverBox: { borderRadius: 12, overflow: "hidden" },
  cover: { width: "100%", aspectRatio: 16 / 9 },
  coverEmpty: {
    aspectRatio: 16 / 9,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
    borderRadius: 12,
  },
  coverText: { color: colors.textMuted, fontSize: 13 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 13 },
  rules: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
