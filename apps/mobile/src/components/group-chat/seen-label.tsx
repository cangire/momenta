import { Text } from "react-native";

import { t } from "@/lib/i18n";

import { styles } from "./styles";

export function SeenLabel({ seen, at, others }: { seen: Map<string, string>; at: string; others: number }) {
  const n = [...seen.values()].filter((r) => r >= at).length;
  if (n === 0) return null;
  return (
    <Text style={styles.seen}>{n >= others && others > 0 ? t("groupChat.seenAll") : t("groupChat.seenBy", { n })}</Text>
  );
}
