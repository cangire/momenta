import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { TextField } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { linkLabel, type CreationCredit } from "@/lib/community";
import { t } from "@/lib/i18n";

/** Galeri görseli: yüklenmiş (adres) ya da yeni seçilmiş (yerel dosya). */
export type GalleryItem = { remote: string } | { uri: string; mimeType: string };

export interface ExtrasDraft {
  gallery: GalleryItem[];
  videoUrl: string;
  credits: CreationCredit[];
  links: string[];
}

export const EMPTY_EXTRAS: ExtrasDraft = { gallery: [], videoUrl: "", credits: [], links: [] };

const MAX_GALLERY = 6;

/**
 * Eser formunun "Daha fazla" bölümü: görsel galerisi (en fazla 6), fragman / video bağlantısı, ek bağlantılar
 * (en fazla 5) ve ekip (ad + görev, en fazla 20). Hepsi isteğe bağlı; kapalı başlar (doluysa açık).
 */
export function CreationExtrasEditor({
  value,
  onChange,
  onError,
}: {
  value: ExtrasDraft;
  onChange: (v: ExtrasDraft) => void;
  onError: (msg: string | null) => void;
}) {
  const filled = value.gallery.length + value.credits.length + value.links.length > 0 || !!value.videoUrl;
  const [open, setOpen] = useState(filled);

  async function addImages() {
    const room = MAX_GALLERY - value.gallery.length;
    if (room <= 0) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: room,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
    });
    if (result.canceled) return;
    const ok = result.assets.filter((a) => (a.fileSize ?? 0) <= 8 * 1024 * 1024).slice(0, room);
    onError(ok.length < result.assets.length ? t("creationExtrasEditor.tooBig") : null);
    onChange({
      ...value,
      gallery: [...value.gallery, ...ok.map((a) => ({ uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" }))],
    });
  }

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} style={styles.toggle}>
        <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
        <Text style={styles.toggleText}>{t("creationExtrasEditor.toggle")}</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.label}>
        {t("creationExtrasEditor.images", { count: value.gallery.length, max: MAX_GALLERY })}
      </Text>
      <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gallery}>
        {value.gallery.map((g, i) => (
          <View key={"remote" in g ? g.remote : g.uri}>
            <Image source={"remote" in g ? g.remote : g.uri} style={styles.shot} contentFit="cover" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.a11y.remove")}
              onPress={() => onChange({ ...value, gallery: value.gallery.filter((_, j) => j !== i) })}
              style={styles.remove}
              hitSlop={6}
            >
              <Ionicons name="close" size={14} color="#fff" />
            </Pressable>
          </View>
        ))}
        {value.gallery.length < MAX_GALLERY ? (
          <Pressable onPress={addImages} style={[styles.shot, styles.addShot]}>
            <Ionicons name="images-outline" size={22} color={colors.accent} />
            <Text style={styles.addText}>{t("creationExtrasEditor.add")}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Text style={styles.label}>{t("creationExtrasEditor.video")}</Text>
      <TextField
        placeholder={t("creationExtrasEditor.videoPlaceholder")}
        value={value.videoUrl}
        onChangeText={(v) => onChange({ ...value, videoUrl: v })}
        autoCapitalize="none"
        keyboardType="url"
        maxLength={500}
      />

      <Text style={styles.label}>{t("creationExtrasEditor.otherLinks", { count: value.links.length })}</Text>
      {value.links.map((l, i) => (
        <View key={i} style={styles.inline}>
          <View style={styles.flex}>
            <TextField
              placeholder={t("creationExtrasEditor.linkPlaceholder")}
              value={l}
              onChangeText={(v) => onChange({ ...value, links: value.links.map((x, j) => (j === i ? v : x)) })}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={500}
            />
            {/^https:\/\/\S+\.\S+/.test(l.trim()) ? <Text style={styles.hint}>{linkLabel(l.trim())}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.delete")}
            onPress={() => onChange({ ...value, links: value.links.filter((_, j) => j !== i) })}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      {value.links.length < 5 ? (
        <Pressable onPress={() => onChange({ ...value, links: [...value.links, ""] })} hitSlop={6}>
          <Text style={styles.addLink}>{t("creationExtrasEditor.addLink")}</Text>
        </Pressable>
      ) : null}

      <Text style={styles.label}>{t("creationExtrasEditor.crew", { count: value.credits.length })}</Text>
      {value.credits.map((c, i) => (
        <View key={i} style={styles.inline}>
          <View style={styles.flex}>
            <TextField
              placeholder={t("creationExtrasEditor.name")}
              value={c.name}
              onChangeText={(v) =>
                onChange({ ...value, credits: value.credits.map((x, j) => (j === i ? { ...x, name: v } : x)) })
              }
              maxLength={60}
            />
          </View>
          <View style={styles.flex}>
            <TextField
              placeholder={t("creationExtrasEditor.role")}
              value={c.role}
              onChangeText={(v) =>
                onChange({ ...value, credits: value.credits.map((x, j) => (j === i ? { ...x, role: v } : x)) })
              }
              maxLength={40}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.delete")}
            onPress={() => onChange({ ...value, credits: value.credits.filter((_, j) => j !== i) })}
            hitSlop={8}
          >
            <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      {value.credits.length < 20 ? (
        <Pressable
          onPress={() => onChange({ ...value, credits: [...value.credits, { name: "", role: "" }] })}
          hitSlop={6}
        >
          <Text style={styles.addLink}>{t("creationExtrasEditor.addPerson")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  toggleText: { color: colors.text, fontSize: 14, fontWeight: "700", flex: 1 },
  box: { gap: 8 },
  label: { color: colors.text, fontSize: 15, fontWeight: "800", marginTop: 10 },
  gallery: { gap: 8 },
  shot: { width: 120, height: 80, borderRadius: 8, backgroundColor: colors.surface },
  addShot: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  addText: { color: colors.textMuted, fontSize: 12 },
  remove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  addLink: { color: colors.accent, fontSize: 14, fontWeight: "700", marginTop: 2 },
});
