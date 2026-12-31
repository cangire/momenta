import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { styles } from "./styles";
import type { Look } from "./use-look";

/** Görselin altında "Kırp"; kırpma kutusu açıkken sıfırla / bitti. */
export function CropBar({ look, onOpen }: { look: Look; onOpen: () => void }) {
  return (
    <View style={styles.cropBar}>
      {look.cropEditing ? (
        <>
          <Text style={[styles.muted, styles.flex]}>{t("memeFx.cropHint")}</Text>
          <Pressable
            onPress={() => {
              look.setRegion(null);
              look.setCropEditing(false);
            }}
            style={styles.chip}
          >
            <Text style={styles.chipText}>{t("memeFx.cropReset")}</Text>
          </Pressable>
          <Pressable onPress={() => look.setCropEditing(false)} style={[styles.chip, styles.chipOn]}>
            <Text style={[styles.chipText, { color: colors.bg }]}>{t("memeFx.cropDone")}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable
          onPress={() => {
            onOpen();
            look.setCrop(null);
            look.setCropEditing(true);
          }}
          style={styles.chip}
        >
          <Text style={[styles.chipText, look.region && { color: colors.accent }]}>
            <Ionicons name="crop-outline" size={13} /> {t("memeFx.cropAdjust")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
