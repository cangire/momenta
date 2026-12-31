import Ionicons from "@expo/vector-icons/Ionicons";
import { ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { TEMPLATES, type EditorTemplate } from "@/lib/editor-presets";
import { t } from "@/lib/i18n";

import { styles } from "./styles";
import { ProLock } from "./tool";

export function TemplateRow({ pro, onSelect }: { pro: boolean; onSelect: (tpl: EditorTemplate) => void }) {
  return (
    <>
      <View style={styles.proHead}>
        <Text style={styles.section}>{t("editor.templates")}</Text>
        {!pro ? <ProLock /> : null}
      </View>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stickers}
      >
        {TEMPLATES.map((tpl) => (
          <Pressable
            key={tpl.key}
            onPress={() => onSelect(tpl)}
            style={[styles.tplChip, tpl.key !== "classic" && !pro && styles.dim]}
          >
            <Ionicons name={tpl.icon as keyof typeof Ionicons.glyphMap} size={16} color={colors.accent} />
            <Text style={styles.chipText}>{t(tpl.label)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </>
  );
}
