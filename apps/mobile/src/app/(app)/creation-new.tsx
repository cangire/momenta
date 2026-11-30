import Ionicons from "@expo/vector-icons/Ionicons";
import { type CreationKind } from "@momenta/shared";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CreationExtrasEditor, EMPTY_EXTRAS, type ExtrasDraft } from "@/components/creation-extras-editor";
import { DateField } from "@/components/date-field";
import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import {
  getCreation,
  getCreationExtras,
  linkLabel,
  publishCreation,
  updateCreation,
  uploadCreationImage,
} from "@/lib/community";
import { useAuth } from "@/providers/auth-provider";
import { creationKindLabels, creationLinkError } from "@/lib/labels";

const KINDS = Object.keys(creationKindLabels()) as CreationKind[];

const LINK_HINT: Record<CreationKind, string> = {
  article: "Yayımlandığı dergi / blog ya da doğrudan okuma bağlantısı",
  book: "Kitabın satıldığı ya da okunabildiği yer",
  film: "Fragman ya da film: YouTube veya Vimeo",
  series: "Fragman ya da bölümler: YouTube veya Vimeo",
  animation: "YouTube ya da Vimeo bağlantısı",
  game: "Steam / itch.io sayfası ya da YouTube fragmanı",
  music: "YouTube ya da Spotify bağlantısı",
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

  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    getCreationExtras(editId)
      .then((x) => {
        if (cancelled) return;
        setExtras({
          gallery: x.gallery.map((remote) => ({ remote })),
          videoUrl: x.videoUrl ?? "",
          credits: x.credits,
          links: x.links.map((l) => l.url),
        });
      })
      .catch(() => {});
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
      })
      .finally(() => !cancelled && setLoadingEdit(false));
    return () => {
      cancelled = true;
    };
  }, [editId]);

  async function pickCover() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    if ((a.fileSize ?? 0) > 8 * 1024 * 1024) {
      setError("Görsel en fazla 8 MB olabilir.");
      return;
    }
    setError(null);
    setCover({ uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" });
  }

  async function publish() {
    if (!session) return;
    // Bağlantı zorunlu (türe göre): boş / sahte paylaşımlar dolmasın. Makalede bağlantı ya da metin yeter (bağlantı
    // yoksa metin en az 100 karakter). Sunucu da aynı kuralla denetler.
    const text = body.trim();
    if (kind === "article" && !link.trim() && text && text.length < 100) {
      setError("Bağlantı vermeyeceksen makalenin metni en az 100 karakter olmalı.");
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
        router.back();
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
      router.replace({ pathname: "/creation/[id]", params: { id } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Paylaşılamadı.";
      setSaving(false);
      if (msg.includes("üretici üyeliği")) {
        Alert.alert("Üretici üyeliği", msg, [
          { text: "Vazgeç", style: "cancel" },
          { text: "Üyeliğe bak", onPress: () => router.push("/membership") },
        ]);
        return;
      }
      setError(msg);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {editId ? <Stack.Screen options={{ headerTitle: "Eseri düzenle" }} /> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Tür</Text>
        <View style={styles.kinds}>
          {KINDS.map((k) => (
            <Pressable key={k} onPress={() => setKind(k)} style={[styles.kind, kind === k && styles.kindOn]}>
              <Text style={[styles.kindText, kind === k && styles.kindTextOn]}>{creationKindLabels()[k]}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Başlık</Text>
        <TextField placeholder="Eserinin adı" value={title} onChangeText={setTitle} maxLength={120} />

        <Text style={styles.label}>Ne yaptın? Konusu ne?</Text>
        <TextInput
          style={[styles.area, styles.areaMedium]}
          placeholder="Eserini anlat: konusu, neden yaptın, nasıl yaptın, nelerde geri bildirim istiyorsun…"
          placeholderTextColor={colors.textMuted}
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={2000}
        />

        {kind === "article" ? (
          <>
            <Text style={styles.label}>Makale</Text>
            <TextInput
              style={[styles.area, styles.areaLarge]}
              placeholder="İsteğe bağlı: makalenin metni. Bağlantı vermezsen metni buraya yaz."
              placeholderTextColor={colors.textMuted}
              value={body}
              onChangeText={setBody}
              multiline
              maxLength={20000}
            />
          </>
        ) : null}

        <Text style={styles.label}>
          {kind === "article" ? "Bağlantı (metin yazdıysan isteğe bağlı)" : "Bağlantı (zorunlu)"}
        </Text>
        <TextField
          placeholder={LINK_HINT[kind]}
          value={link}
          onChangeText={setLink}
          autoCapitalize="none"
          keyboardType="url"
          maxLength={500}
        />

        <Text style={styles.label}>Çıkış tarihi</Text>
        <DateField
          value={release}
          onChange={setRelease}
          placeholder="Seç (isteğe bağlı; ileri bir tarihse takvime eklenebilir)"
        />

        <Text style={styles.label}>Kapak görseli</Text>
        <Pressable onPress={pickCover} style={styles.coverBox}>
          {cover || existingCover ? (
            <Image source={cover?.uri ?? existingCover} style={styles.cover} contentFit="cover" />
          ) : (
            <View style={styles.coverEmpty}>
              <Ionicons name="image-outline" size={26} color={colors.accent} />
              <Text style={styles.coverText}>Görsel ya da GIF seç (isteğe bağlı)</Text>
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
            <Text style={styles.rowTitle}>Spoiler içeriyor</Text>
            <Text style={styles.muted}>İşaretlersen içerik önce gizli görünür.</Text>
          </View>
          <Switch value={spoiler} onValueChange={setSpoiler} trackColor={{ true: colors.accent }} />
        </View>
        <Text style={styles.rules}>
          Yalnızca kendi yaptığın ya da paylaşma hakkın olan içerikleri paylaş. Hakaret, nefret söylemi ve müstehcenlik
          otomatik olarak engellenir; şikâyet edilen paylaşımlar kaldırılır.
        </Text>
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button title={editId ? "Kaydet" : "Paylaş"} onPress={publish} loading={saving || loadingEdit} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 30, gap: 8 },
  label: { color: colors.text, fontSize: 15, fontWeight: "800", marginTop: 10 },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kind: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 7 },
  kindOn: { backgroundColor: colors.accent, borderColor: colors.accent },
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
