import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { MemeView } from "@/components/meme-view";
import { colors } from "@/constants/colors";
import { createMeme, getMediaImages, uploadMemeImage, type MemeImageChoice } from "@/lib/memes";
import { useAuth } from "@/providers/auth-provider";

type Picked = MemeImageChoice & { local?: { uri: string; mimeType: string } };

/**
 * Meme yapıcı: içeriğin sahne karelerinden birini (ya da galeriden kendi resmini / GIF'ini) seç,
 * üst ve alt yazıyı yaz, canlı önizlemeyle paylaş. Ör. "Say my name" repliği, başka bir karakterin karesiyle.
 */
export default function MemeNewScreen() {
  const { mediaId, title } = useLocalSearchParams<{ mediaId?: string; title?: string }>();
  const { session } = useAuth();
  const [images, setImages] = useState<MemeImageChoice[] | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [top, setTop] = useState("");
  const [bottom, setBottom] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // İçeriğe bağlı olmayan (Sizden gelenler) meme: yalnızca galeriden.
    if (!mediaId) return;
    let cancelled = false;
    getMediaImages(mediaId)
      .then((list) => {
        if (cancelled) return;
        setImages(list);
        setPicked((p) => p ?? list[0] ?? null);
      })
      .catch(() => !cancelled && setImages([]));
    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  async function pickFromGallery() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      // GIF'ler GIF olarak kalsın (iOS aksi halde JPEG'e çevirebiliyor).
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    const mimeType = a.mimeType ?? "image/jpeg";
    if ((a.fileSize ?? 0) > 5 * 1024 * 1024) {
      setError("Görsel en fazla 5 MB olabilir.");
      return;
    }
    setError(null);
    setPicked({
      url: a.uri,
      aspect: a.width && a.height ? a.width / a.height : 1,
      local: { uri: a.uri, mimeType },
    });
  }

  async function share() {
    if (!picked || !session) return;
    if (!top.trim() && !bottom.trim() && picked.local?.mimeType !== "image/gif") {
      setError("Üste ya da alta bir şey yaz.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const imageUrl = picked.local
        ? await uploadMemeImage(session.user.id, picked.local.uri, picked.local.mimeType)
        : picked.url;
      const id = await createMeme({
        mediaId: mediaId ?? null,
        imageUrl,
        aspect: picked.aspect,
        topText: top,
        bottomText: bottom,
        hasSpoiler: spoiler,
      });
      router.replace({ pathname: "/meme/[id]", params: { id } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(msg.includes("sınır") ? msg : "Paylaşılamadı, tekrar dene.");
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {title ? <Text style={styles.lead}>{title}</Text> : null}
        {picked ? (
          <MemeView meme={{ imageUrl: picked.url, aspect: picked.aspect, topText: top, bottomText: bottom }} />
        ) : (
          <View style={styles.placeholder}>
            {images === null && mediaId ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={styles.muted}>Galeriden bir görsel seç.</Text>
            )}
          </View>
        )}

        <View style={styles.fields}>
          <TextField placeholder="Üst yazı" value={top} onChangeText={setTop} maxLength={120} />
          <TextField placeholder="Alt yazı" value={bottom} onChangeText={setBottom} maxLength={120} />
        </View>

        <Text style={styles.section}>Görsel</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          <Pressable onPress={pickFromGallery} style={[styles.thumb, styles.gallery]}>
            <Ionicons name="images-outline" size={22} color={colors.accent} />
            <Text style={styles.galleryText}>Galeri / GIF</Text>
          </Pressable>
          {(images ?? []).map((img) => (
            <Pressable key={img.url} onPress={() => setPicked(img)}>
              <Image
                source={img.url}
                style={[styles.thumb, picked?.url === img.url && styles.thumbOn]}
                contentFit="cover"
              />
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>Spoiler içeriyor</Text>
            <Text style={styles.muted}>İşaretlersen önce bulanık görünür.</Text>
          </View>
          <Switch value={spoiler} onValueChange={setSpoiler} trackColor={{ true: colors.accent }} />
        </View>
        <Text style={styles.rules}>
          Hakaret, nefret söylemi ve başkasına ait kişisel görseller yasak; şikâyet edilen memeler kaldırılır.
        </Text>
      </ScrollView>
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button title="Paylaş" onPress={share} loading={saving} />
      </View>
    </SafeAreaView>
  );
}

const THUMB = 96;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 100, paddingBottom: 30, gap: 14 },
  lead: { color: colors.textSoft, fontSize: 14, fontWeight: "700" },
  placeholder: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  muted: { color: colors.textMuted, fontSize: 13 },
  fields: { gap: 10 },
  section: { color: colors.text, fontSize: 16, fontWeight: "800" },
  thumbs: { gap: 8 },
  thumb: { width: THUMB, height: THUMB * 0.62, borderRadius: 8, backgroundColor: colors.surface },
  thumbOn: { borderWidth: 3, borderColor: colors.accent },
  gallery: { alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderColor: colors.border },
  galleryText: { color: colors.accent, fontSize: 11, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  rules: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
