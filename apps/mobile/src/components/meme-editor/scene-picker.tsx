import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { styles } from "./styles";
import type { Source } from "./use-source";

/** Galeri düğmesi ve içeriğin sahne kareleri. */
export function ScenePicker({ source }: { source: Source }) {
  return (
    <ScrollView
      horizontal
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.thumbs}
    >
      <Pressable onPress={source.pickFromGallery} style={[styles.thumb, styles.gallery]}>
        <Ionicons name="images-outline" size={22} color={colors.accent} />
        <Text style={styles.galleryText}>{t("memeNew.galleryGif")}</Text>
      </Pressable>
      {(source.images ?? []).map((img, i) => (
        <Pressable
          key={img.url}
          accessibilityLabel={t("common.a11y.sceneOption", { n: i + 1 })}
          accessibilityState={{ selected: source.picked?.url === img.url }}
          onPress={() => source.pickImage(img)}
        >
          <Image
            source={img.url}
            style={[styles.thumb, source.picked?.url === img.url && styles.thumbOn]}
            contentFit="cover"
          />
          {img.spoiler ? (
            <View style={styles.thumbBadge}>
              <Ionicons name="eye-off" size={12} color="#fff" />
            </View>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}
