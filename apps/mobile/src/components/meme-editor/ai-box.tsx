import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Text, View } from "react-native";

import { Button, TextField } from "@/components/form";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { styles } from "./styles";

export function AiBox({
  aiHistory,
  undoAi,
  aiText,
  setAiText,
  aiBusy,
  aiReply,
  runAi,
  locked = false,
}: {
  aiHistory: unknown[];
  undoAi: () => void;
  aiText: string;
  setAiText: (v: string) => void;
  aiBusy: boolean;
  aiReply: string | null;
  runAi: () => void;
  /** Üretici üyeliği yoksa: kutu yerine kısa tanıtım ve üyelik bağlantısı. */
  locked?: boolean;
}) {
  if (locked) {
    return (
      <Pressable onPress={() => router.push("/membership")} testID="ai-locked" accessibilityRole="button">
        <View style={styles.aiBox}>
          <View style={styles.aiHead}>
            <Ionicons name="sparkles" size={16} color={colors.accent} />
            <Text style={[styles.rowTitle, styles.flex]}>{t("memeFx.ai")}</Text>
            <Ionicons name="lock-closed" size={14} color={colors.accent} />
          </View>
          <Text style={styles.muted}>{t("memeFx.aiLocked")}</Text>
          <Text style={[styles.chipText, { color: colors.accent }]}>{t("memeFx.aiLockedCta")}</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <View style={styles.aiBox}>
      <View style={styles.aiHead}>
        <Ionicons name="sparkles" size={16} color={colors.accent} />
        <Text style={[styles.rowTitle, styles.flex]}>{t("memeFx.ai")}</Text>
        {aiHistory.length ? (
          <Pressable onPress={undoAi} hitSlop={6}>
            <Text style={[styles.chipText, { color: colors.accent }]}>
              <Ionicons name="arrow-undo" size={13} /> {t("memeFx.aiUndo")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <TextField
        value={aiText}
        onChangeText={setAiText}
        placeholder={t("memeFx.aiPlaceholder")}
        maxLength={500}
        multiline
        editable={!aiBusy}
        returnKeyType="send"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={runAi}
      />
      {aiReply ? <Text style={styles.aiReply}>{aiReply}</Text> : <Text style={styles.muted}>{t("memeFx.aiHint")}</Text>}
      <Button title={t("memeFx.aiSend")} onPress={runAi} loading={aiBusy} />
      <Text style={styles.mutedSmall}>{t("memeFx.aiPrivacy")}</Text>
    </View>
  );
}
