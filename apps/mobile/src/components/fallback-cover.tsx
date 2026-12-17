import Ionicons from "@expo/vector-icons/Ionicons";
import type { MediaType } from "@momenta/shared";
import { StyleSheet, Text, View } from "react-native";

const ICONS: Record<MediaType, keyof typeof Ionicons.glyphMap> = {
  movie: "film",
  tv: "tv",
  anime: "sparkles",
  manga: "albums",
  novel: "library",
  game: "game-controller",
  book: "book",
  article: "document-text",
  music: "musical-notes",
  podcast: "mic",
  audiobook: "headset",
  comic: "flash",
  youtube: "logo-youtube",
};

/** Koyu temaya uyan, birbirinden ayrışan renk çiftleri (üst / alt). */
const PALETTE: [string, string][] = [
  ["#4C1D95", "#7C3AED"],
  ["#1E3A8A", "#2563EB"],
  ["#134E4A", "#0D9488"],
  ["#7C2D12", "#EA580C"],
  ["#831843", "#DB2777"],
  ["#3F3F46", "#71717A"],
  ["#14532D", "#16A34A"],
  ["#713F12", "#CA8A04"],
];

/** Aynı başlık her yerde aynı rengi alsın. */
function colorsFor(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}

/**
 * Görseli olmayan içerikler (çoğu makale, bazı kitaplar) için üretilen kapak:
 * başlıktan türetilen renk, tür simgesi, başlık ve (yer varsa) yazar / yayın.
 * Küçük boyutlarda yalnızca simge gösterilir.
 */
export function FallbackCover({
  title,
  type,
  subtitle,
  width,
  height,
  radius = 10,
}: {
  title: string;
  type: MediaType;
  subtitle?: string | null;
  width: number;
  height: number;
  radius?: number;
}) {
  const [top, bottom] = colorsFor(title);
  const compact = width < 70;
  return (
    <View style={[styles.box, { width, height, borderRadius: radius, backgroundColor: bottom }]}>
      {/* Basit iki tonlu degrade: üst yarı koyu ton. */}
      <View style={[styles.topHalf, { backgroundColor: top, height: height * 0.55 }]} />
      <Ionicons
        name={ICONS[type] ?? "document-text"}
        size={compact ? Math.round(width * 0.42) : 20}
        color="rgba(255,255,255,0.9)"
        style={compact ? styles.iconCenter : styles.icon}
      />
      {compact ? null : (
        <View style={styles.text}>
          <Text style={[styles.title, width < 100 && styles.titleSmall]} numberOfLines={width < 100 ? 4 : 5}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", justifyContent: "space-between" },
  topHalf: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0.85 },
  icon: { margin: 10 },
  iconCenter: { alignSelf: "center", marginTop: "auto", marginBottom: "auto" },
  text: { padding: 10, gap: 4 },
  title: { color: "#FFFFFF", fontSize: 13, fontWeight: "800", lineHeight: 17 },
  titleSmall: { fontSize: 11, lineHeight: 14 },
  subtitle: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "600" },
});
