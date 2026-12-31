import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { MODE_ICON, MODE_LABEL, type Mode } from "./constants";
import { styles } from "./styles";

/** Anlık / kesit / kendi videon. Kesitler herkese görünür (kilitli): üretici olmayan basınca neden açılmadığı söylenir. */
export function ModeTabs({
  modes,
  mode,
  pro,
  onSelect,
}: {
  modes: Mode[];
  mode: Mode;
  pro: boolean;
  onSelect: (m: Mode) => void;
}) {
  if (modes.length < 2) return null;
  return (
    <View style={styles.modes}>
      {modes.map((m) => (
        <Pressable
          key={m}
          testID={`mode-${m}`}
          onPress={() => onSelect(m)}
          style={[styles.modeTab, mode === m && styles.modeOn, m !== "image" && !pro && styles.dim]}
        >
          <Ionicons name={MODE_ICON[m]} size={18} color={mode === m ? colors.bg : colors.text} />
          <Text style={[styles.modeText, mode === m && styles.modeTextOn]} numberOfLines={1}>
            {t(MODE_LABEL[m])}
          </Text>
          {m !== "image" && !pro ? (
            <Ionicons name="lock-closed" size={12} color={colors.accent} style={styles.modeLock} />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}
