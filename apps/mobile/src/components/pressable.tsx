import type { ComponentProps } from "react";
import { Pressable as NativePressable, StyleSheet } from "react-native";

type Props = ComponentProps<typeof NativePressable> & {
  /** Tam ekran görüntüleyici gibi, dokununca bütün ekranın solmaması gereken yerlerde `false`. */
  feedback?: boolean;
};

export const PRESSED_OPACITY = 0.7;

/**
 * Uygulamanın ortak dokunma alanı: basılıyken hafifçe solar. Kendi işlev biçimli stilini veren düğme kendi tepkisini
 * kullanır. `Link asChild` işlev biçimli stili düşürdüğü için oradaki kartlar da tepkiyi buradan alır.
 * Pencere perdeleri (`accessible={false}`) solmaz: içindeki pencere de onlarla birlikte solardı.
 */
export function Pressable({ style, feedback = true, ...props }: Props) {
  if (typeof style === "function" || !feedback || props.accessible === false) {
    return <NativePressable {...props} style={style} />;
  }
  const own = StyleSheet.flatten(style)?.opacity;
  const opacity = (typeof own === "number" ? own : 1) * PRESSED_OPACITY;
  return <NativePressable {...props} style={({ pressed }) => [style, pressed && { opacity }]} />;
}
