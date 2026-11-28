import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import {
  createList,
  deleteList,
  getList,
  getListCoverUrl,
  removeListCover,
  updateList,
  uploadListCover,
} from "@/lib/lists";
import { useAuth } from "@/providers/auth-provider";

/** Liste oluştur (id yoksa) ya da başlık / açıklama / görünürlük düzenle, sil. */
export default function ListEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [loaded, setLoaded] = useState(!id);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const { session } = useAuth();
  const userId = session?.user.id;
  // Kapak: sunucudaki adres, yeni seçilen (henüz yüklenmemiş) görsel ya da kaldırma isteği.
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [pickedCover, setPickedCover] = useState<{ uri: string; mimeType: string } | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    Promise.all([getList(id), getListCoverUrl(id)]).then(([r, cover]) => {
      if (cancelled || !r) return;
      setCoverUrl(cover);
      setTitle(r.summary.title);
      setDescription(r.summary.description ?? "");
      setIsPublic(r.summary.isPublic);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function pickCover() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    setPickedCover({ uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" });
    setRemoveCover(false);
  }

  async function applyCover(listId: string) {
    if (!userId) return;
    if (pickedCover) await uploadListCover(userId, listId, pickedCover.uri, pickedCover.mimeType);
    else if (removeCover && coverUrl) await removeListCover(userId, listId);
  }

  async function save() {
    if (!title.trim()) {
      setError("Listeye bir ad ver.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (id) {
        await updateList(id, { title, description, isPublic });
        await applyCover(id);
        router.back();
      } else {
        const newId = await createList({ title, description, isPublic });
        await applyCover(newId);
        // Yeni listede içerik seçme penceresi hemen açılsın.
        router.replace({ pathname: "/list/[id]", params: { id: newId, add: "1" } });
      }
    } catch {
      setError("Kaydedilemedi, tekrar dene.");
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    if (!id) return;
    Alert.alert("Listeyi sil", "Liste ve içindeki sıralama silinir; içerikler kütüphanende kalır.", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteList(id);
            router.dismissTo("/profile");
          } catch {
            setError("Silinemedi.");
          }
        },
      },
    ]);
  }

  if (!loaded) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Kapak</Text>
        <View style={styles.coverRow}>
          <Pressable onPress={pickCover} style={styles.cover}>
            {pickedCover || (coverUrl && !removeCover) ? (
              <Image source={pickedCover?.uri ?? coverUrl!} style={styles.coverImage} contentFit="cover" />
            ) : (
              <Ionicons name="image-outline" size={30} color={colors.textMuted} />
            )}
          </Pressable>
          <View style={styles.flex}>
            <Pressable onPress={pickCover} hitSlop={6}>
              <Text style={styles.link}>
                {pickedCover || (coverUrl && !removeCover) ? "Fotoğrafı değiştir" : "Fotoğraf seç"}
              </Text>
            </Pressable>
            {pickedCover || (coverUrl && !removeCover) ? (
              <Pressable
                onPress={() => {
                  setPickedCover(null);
                  setRemoveCover(true);
                }}
                hitSlop={6}
              >
                <Text style={styles.removeLink}>Kaldır (posterlerden kolaj kullanılır)</Text>
              </Pressable>
            ) : (
              <Text style={styles.hint}>Seçmezsen ilk 4 içeriğin posterlerinden kolaj yapılır.</Text>
            )}
          </View>
        </View>
        <Text style={styles.label}>Ad</Text>
        <TextField
          placeholder="ör. Yaz playlist'im, Kış için 10 film"
          value={title}
          onChangeText={setTitle}
          maxLength={100}
        />
        <Text style={styles.label}>Açıklama</Text>
        <TextField
          placeholder="Bu liste ne hakkında? (isteğe bağlı)"
          value={description}
          onChangeText={setDescription}
          maxLength={500}
          multiline
          style={styles.multiline}
        />
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <Text style={styles.switchTitle}>Herkese açık</Text>
            <Text style={styles.hint}>
              {isPublic
                ? "Profilinde ve takipçilerinin Akış'ında görünür, link olarak paylaşılabilir."
                : "Yalnızca sen görürsün."}
            </Text>
          </View>
          <Switch value={isPublic} onValueChange={setIsPublic} trackColor={{ true: colors.accent }} />
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title={id ? "Kaydet" : "Listeyi oluştur"} onPress={save} loading={saving} />
        {id ? (
          <Pressable onPress={remove} style={styles.delete} hitSlop={6}>
            <Text style={styles.deleteText}>Listeyi sil</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  content: { padding: 20, paddingTop: 100, gap: 10 },
  label: { color: colors.textSoft, fontSize: 13, fontWeight: "700", marginTop: 6 },
  multiline: { minHeight: 90, textAlignVertical: "top" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 },
  flex: { flex: 1, gap: 2 },
  switchTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  hint: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  delete: { alignItems: "center", marginTop: 16 },
  coverRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  cover: {
    width: 88,
    height: 88,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImage: { width: 88, height: 88 },
  link: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  removeLink: { color: colors.danger, fontSize: 13, marginTop: 6 },
  deleteText: { color: colors.danger, fontSize: 14, fontWeight: "700" },
});
