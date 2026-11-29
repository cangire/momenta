import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { linkLabel, type CreationCredit } from "@/lib/community";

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
    onError(ok.length < result.assets.length ? "8 MB'tan büyük görseller eklenmedi." : null);
    onChange({
      ...value,
      gallery: [...value.gallery, ...ok.map((a) => ({ uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" }))],
    });
  }

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} style={styles.toggle}>
        <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
        <Text style={styles.toggleText}>Galeri, fragman, ekip ve bağlantılar ekle (isteğe bağlı)</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.label}>
        Görseller ({value.gallery.length}/{MAX_GALLERY})
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gallery}>
        {value.gallery.map((g, i) => (
          <View key={"remote" in g ? g.remote : g.uri}>
            <Image source={"remote" in g ? g.remote : g.uri} style={styles.shot} contentFit="cover" />
            <Pressable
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
            <Text style={styles.addText}>Ekle</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Text style={styles.label}>Fragman / video</Text>
      <TextField
        placeholder="YouTube ya da Vimeo bağlantısı"
        value={value.videoUrl}
        onChangeText={(t) => onChange({ ...value, videoUrl: t })}
        autoCapitalize="none"
        keyboardType="url"
        maxLength={500}
      />

      <Text style={styles.label}>Diğer bağlantılar ({value.links.length}/5)</Text>
      {value.links.map((l, i) => (
        <View key={i} style={styles.inline}>
          <View style={styles.flex}>
            <TextField
              placeholder="https://… (Steam, Spotify, Instagram…)"
              value={l}
              onChangeText={(t) => onChange({ ...value, links: value.links.map((x, j) => (j === i ? t : x)) })}
              autoCapitalize="none"
              keyboardType="url"
              maxLength={500}
            />
            {/^https:\/\/\S+\.\S+/.test(l.trim()) ? <Text style={styles.hint}>{linkLabel(l.trim())}</Text> : null}
          </View>
          <Pressable onPress={() => onChange({ ...value, links: value.links.filter((_, j) => j !== i) })} hitSlop={8}>
            <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      {value.links.length < 5 ? (
        <Pressable onPress={() => onChange({ ...value, links: [...value.links, ""] })} hitSlop={6}>
          <Text style={styles.addLink}>+ Bağlantı ekle</Text>
        </Pressable>
      ) : null}

      <Text style={styles.label}>Ekip ve emeği geçenler ({value.credits.length}/20)</Text>
      {value.credits.map((c, i) => (
        <View key={i} style={styles.inline}>
          <View style={styles.flex}>
            <TextField
              placeholder="Ad"
              value={c.name}
              onChangeText={(t) =>
                onChange({ ...value, credits: value.credits.map((x, j) => (j === i ? { ...x, name: t } : x)) })
              }
              maxLength={60}
            />
          </View>
          <View style={styles.flex}>
            <TextField
              placeholder="Görev (yönetmen, müzik…)"
              value={c.role}
              onChangeText={(t) =>
                onChange({ ...value, credits: value.credits.map((x, j) => (j === i ? { ...x, role: t } : x)) })
              }
              maxLength={40}
            />
          </View>
          <Pressable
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
          <Text style={styles.addLink}>+ Kişi ekle</Text>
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
  hint: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  addLink: { color: colors.accent, fontSize: 14, fontWeight: "700", marginTop: 2 },
});
