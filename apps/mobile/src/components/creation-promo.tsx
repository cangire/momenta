import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button, ErrorText, TextField } from "@/components/form";
import { colors } from "@/constants/colors";
import { getMyCreationPromo, requestCreationPromo, type CreationPromo } from "@/lib/ads";

const DAYS = [7, 14, 30] as const;

const dateTr = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });

/**
 * Üretici kendi eser sayfasında: eserini akışta öne çıkarma başvurusu (yönetici onaylar) ve sonuçları.
 */
export function CreationPromoPanel({ creationId, title }: { creationId: string; title: string }) {
  const [promo, setPromo] = useState<CreationPromo | null | undefined>(undefined);
  const [form, setForm] = useState<{ title: string; body: string; days: (typeof DAYS)[number] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getMyCreationPromo(creationId)
      .then(setPromo)
      .catch(() => setPromo(null));
  }, [creationId]);
  useFocusEffect(load);

  async function submit() {
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      await requestCreationPromo(creationId, form.title, form.body, form.days);
      setForm(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gönderilemedi, tekrar dene.");
    } finally {
      setSaving(false);
    }
  }

  if (promo === undefined) return null;
  const running = promo?.status === "approved" && (!promo.endsAt || new Date(promo.endsAt) > new Date());

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Ionicons name="megaphone-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>Öne çıkar</Text>
      </View>

      {promo?.status === "pending" ? (
        <Text style={styles.text}>&quot;{promo.title}&quot; başvurun onay bekliyor. Onaylanınca bildirim gelecek.</Text>
      ) : running && promo ? (
        <Text style={styles.text}>
          Akışta gösteriliyor{promo.endsAt ? ` (${dateTr(promo.endsAt)} tarihine kadar)` : ""}: {promo.views} kişi
          gördü, {promo.clicks} kişi tıkladı.
        </Text>
      ) : form ? (
        <View style={styles.form}>
          <TextField
            placeholder="Kartta görünecek başlık"
            value={form.title}
            onChangeText={(t) => setForm({ ...form, title: t })}
            maxLength={80}
          />
          <TextField
            placeholder="Kısa tanıtım (isteğe bağlı)"
            value={form.body}
            onChangeText={(t) => setForm({ ...form, body: t })}
            maxLength={200}
            multiline
          />
          <View style={styles.days}>
            {DAYS.map((d) => (
              <Pressable
                key={d}
                onPress={() => setForm({ ...form, days: d })}
                style={[styles.day, form.days === d && styles.dayOn]}
              >
                <Text style={styles.dayText}>{d} gün</Text>
              </Pressable>
            ))}
          </View>
          <ErrorText>{error}</ErrorText>
          <Button title="Başvur" onPress={submit} loading={saving} />
          <Pressable onPress={() => setForm(null)} hitSlop={8}>
            <Text style={styles.cancel}>Vazgeç</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {promo?.status === "rejected" ? (
            <Text style={styles.text}>Son başvurun onaylanmadı{promo.reviewNote ? `: ${promo.reviewNote}` : "."}</Text>
          ) : promo ? (
            <Text style={styles.text}>
              Son öne çıkarman bitti: {promo.views} gösterim, {promo.clicks} tıklama.
            </Text>
          ) : null}
          <Text style={styles.text}>
            Eserin, bu türü seven kişilerin akışında &quot;Sponsorlu&quot; kart olarak görünsün. Başvurular kısa bir
            incelemeden sonra yayına girer.
          </Text>
          <Button title="Başvur" variant="ghost" onPress={() => setForm({ title, body: "", days: 7 })} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  text: { color: colors.textSoft, fontSize: 13, lineHeight: 19 },
  form: { gap: 10 },
  days: { flexDirection: "row", gap: 8 },
  day: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { color: colors.text, fontSize: 13, fontWeight: "700" },
  cancel: { color: colors.textMuted, fontSize: 13, textAlign: "center" },
});
