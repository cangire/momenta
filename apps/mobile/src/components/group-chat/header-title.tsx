import { Link } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { GroupCover } from "@/components/group-cover";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import type { GroupSummary } from "@/lib/groups";

/** Sohbetin başlığı: grubun seçilmiş görseli ve adı; dokununca grup bilgisi. */
export function GroupHeaderTitle({ group }: { group: GroupSummary }) {
  return (
    <Link href={{ pathname: "/group-info", params: { id: group.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={group.name}>
        <View style={styles.row}>
          <GroupCover group={group} width={group.photo ? 32 : 22} />
          <Text style={styles.name} numberOfLines={1}>
            {group.name}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: 210 },
  name: { flexShrink: 1, color: colors.text, fontSize: 17, fontFamily: fonts.display },
});
