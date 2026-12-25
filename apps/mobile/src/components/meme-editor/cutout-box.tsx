import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { cutOut, deleteCutout, listCutouts, type Cutout } from "@/lib/cutout";
import { t } from "@/lib/i18n";

import { styles } from "./styles";
import { ProLock } from "./tool";

/** Kayıtlı çıkartmalar ve kesme durumu (editör ekranı ile katman paneli paylaşır). */
export function useCutouts(userId: string | undefined, onError: (message: string | null) => void) {
  const [saved, setSaved] = useState<Cutout[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    listCutouts(userId)
      .then((l) => !cancelled && setSaved(l))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function cut(uri: string): Promise<Cutout | null> {
    if (!userId || busy) return null;
    setBusy(true);
    onError(null);
    try {
      const made = await cutOut(userId, uri);
      setSaved(await listCutouts(userId).catch(() => saved));
      return made;
    } catch (e) {
      onError(e instanceof Error ? e.message : t("cutout.failed"));
      return null;
    } finally {
      setBusy(false);
    }
  }

  function remove(c: Cutout) {
    if (!userId) return;
    Alert.alert(t("cutout.deleteTitle"), t("cutout.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          setSaved((l) => l.filter((x) => x.id !== c.id));
          deleteCutout(userId, c.id).catch(() => {});
        },
      },
    ]);
  }

  return { saved, busy, cut, remove };
}

/** "Fotoğraftan kes" düğmesi ve daha önce kesilenler: dokununca tuvale eklenir, basılı tutunca silinir. */
export function CutoutBox({
  saved,
  busy,
  locked,
  onPick,
  onAdd,
  onRemove,
}: {
  saved: Cutout[];
  busy: boolean;
  locked: boolean;
  onPick: () => void;
  onAdd: (c: Cutout) => void;
  onRemove: (c: Cutout) => void;
}) {
  return (
    <>
      <View style={styles.titleRow}>
        <Text style={styles.rowTitle}>{t("cutout.title")}</Text>
        {locked ? <ProLock /> : null}
      </View>
      <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickers}>
        <Pressable
          onPress={onPick}
          disabled={busy}
          accessibilityLabel={t("cutout.pick")}
          style={[styles.cutoutNew, locked && styles.dim]}
        >
          {busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Ionicons name="cut-outline" size={20} color={colors.accent} />
          )}
          <Text style={styles.toolText}>{t(busy ? "cutout.cutting" : "cutout.pick")}</Text>
        </Pressable>
        {locked
          ? null
          : saved.map((c, i) => (
              <Pressable
                key={c.id}
                testID={`cutout-${c.id}`}
                accessibilityLabel={t("cutout.saved", { n: i + 1 })}
                onPress={() => onAdd(c)}
                onLongPress={() => onRemove(c)}
                delayLongPress={350}
              >
                <Image source={c.outlined} style={styles.cutout} contentFit="contain" />
              </Pressable>
            ))}
      </ScrollView>
      {!locked && saved.length === 0 ? <Text style={styles.mutedSmall}>{t("cutout.hint")}</Text> : null}
    </>
  );
}
