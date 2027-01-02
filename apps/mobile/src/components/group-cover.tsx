import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { colors } from "@/constants/colors";
import { useGroupPhotoUrl } from "@/lib/group-photo";
import type { GroupSummary } from "@/lib/groups";

/** Grubun görseli: yöneticinin koyduğu fotoğraf (kare) ya da eser kapağı, yoksa grubun eseri, o da yoksa simge. */
export function GroupCover({
  group,
  width,
}: {
  group: Pick<GroupSummary, "photo" | "cover" | "media">;
  width: number;
}) {
  const path = group.photo?.path ?? null;
  const url = useGroupPhotoUrl(path);
  const title = group.cover ?? group.media;
  const square = [styles.box, { width, height: width, borderRadius: width / 4 }];
  if (path) {
    return (
      <Image
        source={url ? { uri: url, cacheKey: path } : null}
        style={square}
        contentFit="cover"
        testID="group-photo"
      />
    );
  }
  if (title?.posterUrl)
    return (
      <PosterImage
        source={title.posterUrl}
        title={title.title}
        type={title.type}
        style={[styles.box, { width, height: width * 1.5, borderRadius: Math.min(6, width / 6) }]}
        contentFit="cover"
      />
    );
  return (
    <View style={[square, styles.empty]}>
      <Ionicons name="chatbubbles" size={Math.round(width * 0.46)} color={colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.surface },
  empty: { alignItems: "center", justifyContent: "center" },
});
