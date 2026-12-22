import type { Dispatch, SetStateAction } from "react";
import { Text, View } from "react-native";

import { CaptionBand, captionFontStyle, captionText } from "@/components/meme-view";
import { Pressable } from "@/components/pressable";
import { CAPTION_ALIGNS, CAPTION_BGS, CAPTION_FONTS, type CaptionStyle } from "@/lib/meme-fx";
import { t } from "@/lib/i18n";

import { styles } from "./styles";

export function CaptionPanel({
  klipyPick,
  caption,
  captionStyle,
  setCaptionStyle,
  memeFonts,
}: {
  klipyPick: unknown;
  caption: string;
  captionStyle: CaptionStyle;
  setCaptionStyle: Dispatch<SetStateAction<CaptionStyle>>;
  memeFonts: boolean;
}) {
  return (
    <View style={styles.panel}>
      {!klipyPick ? (
        <View style={styles.bandPreview}>
          <CaptionBand text={caption} style={captionStyle} width={340} />
        </View>
      ) : null}
      <View style={styles.colors}>
        {CAPTION_BGS.map((c) => (
          <Pressable
            key={c}
            accessibilityLabel={c}
            onPress={() => setCaptionStyle((s) => ({ ...s, bg: c }))}
            style={[styles.swatch, { backgroundColor: c }, captionStyle.bg === c && styles.swatchOn]}
          />
        ))}
      </View>
      <View style={styles.colors}>
        {CAPTION_FONTS.map((f) => (
          <Pressable
            key={f}
            onPress={() => setCaptionStyle((s) => ({ ...s, font: f }))}
            style={[styles.chip, captionStyle.font === f && styles.chipOn]}
          >
            <Text style={[styles.chipText, captionFontStyle(f, 13, "#ffffff", memeFonts)]}>
              {captionText(f, t(`memeNew.captionFonts.${f}`))}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.colors}>
        {CAPTION_ALIGNS.map((a) => (
          <Pressable
            key={a}
            onPress={() => setCaptionStyle((s) => ({ ...s, align: a }))}
            style={[styles.chip, captionStyle.align === a && styles.chipOn]}
          >
            <Text style={styles.chipText}>{t(`memeNew.captionAligns.${a}`)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
