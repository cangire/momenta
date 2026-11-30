import Ionicons from "@expo/vector-icons/Ionicons";
import { type MediaType } from "@momenta/shared";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DateField } from "@/components/date-field";
import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { deleteAd, getAdStats, reviewPromo, saveAd, setAdActive, uploadAdImage, type AdStat } from "@/lib/ads";
import { mediaTypeLabels } from "@/lib/labels";

const TYPES = Object.keys(mediaTypeLabels()) as MediaType[];

interface Draft {
  id: string | null;
  advertiser: string;
  title: string;
  body: string;
  ctaLabel: string;
  linkUrl: string;
  imageUrl: string | null;
  pickedImage: { uri: string; mimeType: string } | null;
  targetTypes: MediaType[];
  genres: string;
  endsAt: string;
  weight: number;
  active: boolean;
}

const emptyDraft = (): Draft => ({
  id: null,
  advertiser: "",
  title: "",
  body: "",
  ctaLabel: "İncele",
  linkUrl: "",
  imageUrl: null,
  pickedImage: null,
  targetTypes: [],
  genres: "",
  endsAt: "",
  weight: 1,
  active: true,
});

const ctr = (a: AdStat) => (a.views ? `%${((a.clicks / a.views) * 100).toFixed(1)}` : "—");

/**
 * Reklamlar (yalnızca yöneticiler): Akış'taki sponsorlu kartları ekle, düzenle, durdur; tekil gösterim / tıklama.
 * Hedefleme: içerik türleri ve tür (genre) adları; boş bırakılırsa herkese.
 */
export default function AdminAdsScreen() {
  const [ads, setAds] = useState<AdStat[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getAdStats()
      .then(setAds)
      .catch(() => setAds([]));
  }, []);
  useFocusEffect(load);

  function edit(a: AdStat) {
    setError(null);
    setDraft({
      id: a.id,
      advertiser: a.advertiser,
      title: a.title,
      body: a.body ?? "",
      ctaLabel: a.ctaLabel,
      linkUrl: a.linkUrl ?? "",
      imageUrl: a.imageUrl,
      pickedImage: null,
      targetTypes: a.targetTypes,
      genres: a.targetGenres.join(", "),
      endsAt: a.endsAt ? a.endsAt.slice(0, 10) : "",
      weight: a.weight,
      active: a.active,
    });
  }

  async function pickImage() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (r.canceled || !r.assets[0] || !draft) return;
    setDraft({ ...draft, pickedImage: { uri: r.assets[0].uri, mimeType: r.assets[0].mimeType ?? "image/jpeg" } });
  }

  async function save() {
    if (!draft) return;
    if (draft.advertiser.trim().length < 2 || draft.title.trim().length < 2) {
      setError("Reklamveren ve başlık gerekli.");
      return;
    }
    if (!/^https:\/\/\S+$/.test(draft.linkUrl.trim())) {
      setError("https:// ile başlayan bir bağlantı gir.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const imageUrl = draft.pickedImage
        ? await uploadAdImage(draft.pickedImage.uri, draft.pickedImage.mimeType)
        : draft.imageUrl;
      await saveAd(draft.id, {
        advertiser: draft.advertiser,
        title: draft.title,
        body: draft.body,
        imageUrl,
        ctaLabel: draft.ctaLabel,
        linkUrl: draft.linkUrl,
        targetTypes: draft.targetTypes,
        targetGenres: draft.genres
          .split(",")
          .map((g) => g.trim())
          .filter(Boolean),
        endsAt: draft.endsAt ? `${draft.endsAt}T23:59:59+03:00` : null,
        weight: draft.weight,
        active: draft.active,
      });
      setDraft(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function review(a: AdStat, approve: boolean) {
    try {
      await reviewPromo(a.id, approve);
    } catch {
      Alert.alert("Olmadı", "Tekrar dene.");
    }
    load();
  }

  function remove(a: AdStat) {
    Alert.alert("Reklamı sil", `"${a.title}" ve istatistikleri silinecek.`, [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          await deleteAd(a.id).catch(() => {});
          load();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={ads ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <Text style={styles.lead}>
              Sponsorlu kartlar Akış&apos;ta her 6 gönderide bir, kullanıcının zevkine uyanlar arasından gösterilir ve
              &quot;Sponsorlu&quot; olarak etiketlenir. Gösterim ve tıklama kişi başına günde bir kez sayılır.
            </Text>
            <Button
              title="Yeni reklam"
              onPress={() => {
                setError(null);
                setDraft(emptyDraft());
              }}
            />
          </View>
        }
        ListEmptyComponent={
          ads === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>Henüz reklam yok.</Text>
          )
        }
        renderItem={({ item: a }) => (
          <View style={styles.card}>
            <View style={styles.cardHead}>
              {a.imageUrl ? <Image source={a.imageUrl} style={styles.thumb} contentFit="cover" /> : null}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>
                  {a.title}
                </Text>
                <Text style={styles.meta}>
                  {a.advertiser}
                  {a.requestedBy
                    ? ` · @${a.requestedBy} başvurusu · ${a.days ?? 7} gün${a.paid ? " · ödendi" : ""}`
                    : ""}
                </Text>
                {a.status !== "approved" ? (
                  <Text style={[styles.meta, styles.status]}>
                    {a.status === "pending" ? "Onay bekliyor" : a.status === "unpaid" ? "Ödeme bekliyor" : "Reddedildi"}
                  </Text>
                ) : null}
                {a.body ? (
                  <Text style={styles.meta} numberOfLines={3}>
                    {a.body}
                  </Text>
                ) : null}
                <Text style={styles.meta}>
                  {a.views} gösterim · {a.clicks} tıklama · {ctr(a)}
                </Text>
                {a.targetTypes.length || a.targetGenres.length ? (
                  <Text style={styles.meta} numberOfLines={1}>
                    Hedef: {[...a.targetTypes.map((t) => mediaTypeLabels()[t]), ...a.targetGenres].join(", ")}
                  </Text>
                ) : (
                  <Text style={styles.meta}>Hedef: herkes</Text>
                )}
              </View>
              <Switch
                value={a.active}
                onValueChange={async (v) => {
                  setAds((prev) => (prev ?? []).map((x) => (x.id === a.id ? { ...x, active: v } : x)));
                  await setAdActive(a.id, v).catch(load);
                }}
                trackColor={{ true: colors.accent }}
              />
            </View>
            <View style={styles.actions}>
              {a.status === "pending" ? (
                <>
                  <Pressable onPress={() => review(a, true)} style={[styles.action, styles.approve]}>
                    <Text style={styles.actionText}>Onayla</Text>
                  </Pressable>
                  <Pressable onPress={() => review(a, false)} style={[styles.action, styles.danger]}>
                    <Text style={styles.actionText}>Reddet</Text>
                  </Pressable>
                </>
              ) : null}
              {a.creationId ? (
                <Pressable
                  onPress={() => router.push({ pathname: "/creation/[id]", params: { id: a.creationId! } })}
                  style={styles.action}
                >
                  <Text style={styles.actionText}>Eser</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => edit(a)} style={styles.action}>
                <Text style={styles.actionText}>Düzenle</Text>
              </Pressable>
              <Pressable onPress={() => remove(a)} style={[styles.action, styles.danger]}>
                <Text style={styles.actionText}>Sil</Text>
              </Pressable>
            </View>
          </View>
        )}
      />

      <Modal
        visible={draft !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setDraft(null)}
      >
        {draft ? (
          <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
            <View style={styles.formHeader}>
              <Text style={styles.formTitle}>{draft.id ? "Reklamı düzenle" : "Yeni reklam"}</Text>
              <Pressable onPress={() => setDraft(null)} hitSlop={10}>
                <Ionicons name="close" size={26} color={colors.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Reklamveren</Text>
              <TextField
                value={draft.advertiser}
                onChangeText={(t) => setDraft({ ...draft, advertiser: t })}
                maxLength={60}
              />
              <Text style={styles.label}>Başlık</Text>
              <TextField value={draft.title} onChangeText={(t) => setDraft({ ...draft, title: t })} maxLength={80} />
              <Text style={styles.label}>Açıklama</Text>
              <TextField value={draft.body} onChangeText={(t) => setDraft({ ...draft, body: t })} maxLength={200} />
              <Text style={styles.label}>Düğme yazısı</Text>
              <TextField
                value={draft.ctaLabel}
                onChangeText={(t) => setDraft({ ...draft, ctaLabel: t })}
                maxLength={24}
              />
              <Text style={styles.label}>Bağlantı</Text>
              <TextField
                value={draft.linkUrl}
                onChangeText={(t) => setDraft({ ...draft, linkUrl: t })}
                placeholder="https://…"
                autoCapitalize="none"
                keyboardType="url"
              />
              <Text style={styles.label}>Görsel (16:9)</Text>
              <Pressable onPress={pickImage} style={styles.imageBox}>
                {draft.pickedImage || draft.imageUrl ? (
                  <Image source={draft.pickedImage?.uri ?? draft.imageUrl} style={styles.image} contentFit="cover" />
                ) : (
                  <Text style={styles.meta}>Görsel seç</Text>
                )}
              </Pressable>
              <Text style={styles.label}>Hedef içerik türleri (boşsa herkes)</Text>
              <View style={styles.chips}>
                {TYPES.map((t) => {
                  const on = draft.targetTypes.includes(t);
                  return (
                    <Pressable
                      key={t}
                      onPress={() =>
                        setDraft({
                          ...draft,
                          targetTypes: on ? draft.targetTypes.filter((x) => x !== t) : [...draft.targetTypes, t],
                        })
                      }
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <Text style={styles.chipText}>{mediaTypeLabels()[t]}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.label}>Hedef türler (virgülle: Korku, Bilim Kurgu…)</Text>
              <TextField value={draft.genres} onChangeText={(t) => setDraft({ ...draft, genres: t })} />
              <Text style={styles.label}>Bitiş tarihi (isteğe bağlı)</Text>
              <DateField
                value={draft.endsAt}
                onChange={(d) => setDraft({ ...draft, endsAt: d })}
                placeholder="Süresiz"
              />
              <Text style={styles.label}>Öncelik: {draft.weight}</Text>
              <View style={styles.chips}>
                {[1, 2, 3, 5, 10].map((w) => (
                  <Pressable
                    key={w}
                    onPress={() => setDraft({ ...draft, weight: w })}
                    style={[styles.chip, draft.weight === w && styles.chipOn]}
                  >
                    <Text style={styles.chipText}>{w}</Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.label}>Yayında</Text>
                <Switch
                  value={draft.active}
                  onValueChange={(v) => setDraft({ ...draft, active: v })}
                  trackColor={{ true: colors.accent }}
                />
              </View>
              <ErrorText>{error}</ErrorText>
              <Button title="Kaydet" onPress={save} loading={saving} />
            </ScrollView>
          </SafeAreaView>
        ) : null}
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: 100, paddingBottom: 40, gap: 12 },
  headerBlock: { gap: 12, marginBottom: 6 },
  lead: { color: colors.textSoft, fontSize: 13, lineHeight: 19 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 30 },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 12, gap: 10 },
  cardHead: { flexDirection: "row", gap: 10, alignItems: "center" },
  thumb: { width: 72, height: 44, borderRadius: 6 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  actions: { flexDirection: "row", gap: 8 },
  action: { backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  danger: { backgroundColor: colors.danger },
  approve: { backgroundColor: colors.accent },
  status: { color: colors.accent, fontWeight: "800" },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  formHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16 },
  formTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  form: { padding: 16, paddingTop: 0, gap: 8, paddingBottom: 40 },
  label: { color: colors.text, fontSize: 14, fontWeight: "800", marginTop: 6 },
  imageBox: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  image: { width: "100%", height: "100%" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
