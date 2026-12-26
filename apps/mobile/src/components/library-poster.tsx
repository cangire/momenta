import Ionicons from "@expo/vector-icons/Ionicons";
import { type LibraryItem, isSquareCover } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { PosterImage } from "@/components/poster-image";
import { FallbackCover } from "@/components/fallback-cover";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { libraryStatusLabel, mediaTypeLabels, shortProvider } from "@/lib/labels";
import { t } from "@/lib/i18n";
import { saveProgress } from "@/lib/library";
import { isSteppable, progressLabel, stepProgress } from "@/lib/progress";
import { useAuth } from "@/providers/auth-provider";

export type ProgressHandler = (item: LibraryItem, progress: { season: number; episode: number }, done: boolean) => void;

function playtime(minutes: number): string {
  return minutes < 60
    ? t("libraryPoster.minutes", { count: minutes })
    : t("libraryPoster.hours", { count: Math.round(minutes / 60) });
}

/** Kaynak rozeti: Steam / Xbox'tan gelenler ya da sahip olunanlar. */
function SourceBadge({ item }: { item: LibraryItem }) {
  // Birleşmiş kayıtlarda (aynı oyun hem Steam hem Xbox) iki rozet de görünür.
  const sources = item.mergedSources ?? [item.ownedPlatform ?? item.source];
  const steam = item.source.startsWith("steam") || sources.some((s) => s.startsWith("steam"));
  const xbox = item.source === "xbox" || sources.includes("xbox");
  if (!steam && !xbox && !item.owned) return null;
  return (
    <View style={[styles.badge, styles.sourceBadge]}>
      <Ionicons
        name={steam ? "logo-steam" : xbox ? "logo-xbox" : "checkmark"}
        size={11}
        color={xbox ? "#5DC21E" : steam ? "#C7D5E0" : "#34D399"}
      />
    </View>
  );
}

/**
 * Kütüphane kartı: poster, üstünde puan / kaynak / oynama süresi rozetleri, altında başlık ve durum.
 * `showStatus`: bölüm başlığı durumu zaten söylüyorsa gizlenebilir.
 */
export function LibraryPoster({
  item,
  width,
  showStatus,
  onProgress,
  onLongPress,
}: {
  item: LibraryItem;
  /** Basılı tutunca (ör. durum menüsü). */
  onLongPress?: () => void;
  width: number;
  showStatus?: boolean;
  /**
   * Verilirse "devam ediyorum" kartlarında − / + ile ilerleme (bölüm, cilt…) sayfaya gitmeden değişir.
   * `done`: son bölüme gelindi, içerik "bitti" yapıldı.
   */
  onProgress?: ProgressHandler;
}) {
  const stepper = !!onProgress && item.status === "in_progress" && isSteppable(item.media.type, item.track);
  const square = isSquareCover(item.media.type);
  const height = square ? width : Math.round(width * 1.5);
  // Düğmeli kartta kare kapak 2:3 çerçeveye oturur (komşularla hizalı).
  const framed = stepper && square;
  const meta = showStatus
    ? libraryStatusLabel(item.media.type, item.status)
    : item.media.originalTitle && square
      ? item.media.originalTitle
      : mediaTypeLabels()[item.media.type];

  // − / + bağlantının dışında: dokununca içerik sayfası açılmasın (web'de tıklama üst bağlantıya da gidiyordu).
  return (
    <View style={{ width }}>
      <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }} onLongPress={onLongPress} delayLongPress={350}>
          <View style={{ width }}>
            {/*
              Düğmeli kartlarda kare kapak (podcast) 2:3 çerçevede: arkası kapağın bulanık hâli, kapak ortada. Kart
              komşularıyla aynı boyda kalır, düğmeler hizalı; üstte boşluk kalmaz.
            */}
            <View style={framed ? [styles.frame, { width, height: Math.round(width * 1.5) }] : undefined}>
              {framed && item.media.posterUrl ? (
                <>
                  <Image
                    source={item.media.posterUrl}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    blurRadius={30}
                    testID="square-backdrop"
                  />
                  <View style={[StyleSheet.absoluteFill, styles.frameShade]} />
                </>
              ) : null}
              {item.media.posterUrl ? (
                <PosterImage
                  source={item.media.posterUrl}
                  title={item.media.title}
                  type={item.media.type}
                  style={[styles.poster, { width, height }]}
                  contentFit="cover"
                  transition={150}
                  recyclingKey={item.media.id}
                />
              ) : (
                <FallbackCover
                  title={item.media.title}
                  type={item.media.type}
                  subtitle={item.media.originalTitle}
                  width={width}
                  height={framed ? Math.round(width * 1.5) : height}
                />
              )}
              {item.rating ? (
                <View style={[styles.badge, styles.ratingBadge]}>
                  <Ionicons name="star" size={10} color="#FBBF24" />
                  <Text style={styles.badgeText}>{item.rating}</Text>
                </View>
              ) : null}
              {stepper ? null : item.progress && item.progress.episode > 0 && item.status === "in_progress" ? (
                <View style={[styles.badge, styles.timeBadge]}>
                  <Text style={styles.badgeText}>
                    {item.media.type === "book"
                      ? progressLabel("book", null, item.progress)
                      : t("libraryPoster.progress", { season: item.progress.season, episode: item.progress.episode })}
                  </Text>
                </View>
              ) : item.playtimeMinutes ? (
                <View style={[styles.badge, styles.timeBadge]}>
                  <Text style={styles.badgeText}>{playtime(item.playtimeMinutes)}</Text>
                </View>
              ) : null}
              <SourceBadge item={item} />
              {item.watchProvider && !item.owned ? (
                <View style={[styles.badge, styles.watchBadge]} testID="watch-badge">
                  <Text style={styles.badgeText} numberOfLines={1}>
                    {shortProvider(item.watchProvider)}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.title, stepper && styles.titleTwoLines]} numberOfLines={2}>
              {item.media.title}
            </Text>
            {stepper ? null : (
              <Text style={styles.meta} numberOfLines={1}>
                {meta}
              </Text>
            )}
          </View>
        </Pressable>
      </Link>
      {stepper ? <ProgressStepper item={item} onProgress={onProgress!} /> : null}
    </View>
  );
}

/** İlk adımın düğme metni: türüne göre bölüm / cilt / sayı / video. */
function firstStepLabel(type: LibraryItem["media"]["type"]) {
  if (type === "tv" || type === "anime") return t("libraryPoster.firstEpisode");
  if (type === "novel") return t("libraryPoster.firstVolume");
  if (type === "comic") return t("libraryPoster.firstIssue");
  if (type === "youtube") return t("libraryPoster.firstVideo");
  if (type === "podcast") return t("libraryPoster.firstPodcast");
  return t("libraryPoster.firstChapter");
}

/** Kart altında "−  S2 · B5  +": dokununca hemen kaydeder, sona gelince içeriği bitirir. */
function ProgressStepper({ item, onProgress }: { item: LibraryItem; onProgress: ProgressHandler }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [cur, setCur] = useState({ season: item.progress?.season ?? 1, episode: item.progress?.episode ?? 0 });
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const type = item.media.type;
  const next = stepProgress(type, item.track, cur, 1);
  const prev = stepProgress(type, item.track, cur, -1);

  async function go(step: typeof next) {
    if (!userId || !step || saving) return;
    const before = cur;
    setCur({ season: step.season, episode: step.episode });
    setSaving(true);
    setFailed(false);
    try {
      await saveProgress(userId, item.media.id, step, step.done ? "completed" : undefined);
      onProgress(item, { season: step.season, episode: step.episode }, step.done);
    } catch {
      setCur(before);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  // Hiç başlanmamış: ortadaki "Başla" düğme gibi görünüp bir şey yapmıyordu; tek ve açık bir düğme ("1. bölümü izledim").
  if (cur.episode === 0 && next && !saving) {
    return (
      <Pressable
        onPress={() => go(next)}
        hitSlop={6}
        style={({ pressed }) => [styles.stepper, styles.firstBtn, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        testID="progress-first"
      >
        <Text style={[styles.firstText, failed && { color: colors.danger }]} numberOfLines={1} adjustsFontSizeToFit>
          {firstStepLabel(type)}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.stepper}>
      <Pressable
        onPress={() => go(prev)}
        disabled={!prev || saving}
        hitSlop={6}
        style={[styles.stepBtn, !prev && styles.stepOff]}
        accessibilityLabel={t("libraryPoster.stepBack")}
      >
        <Ionicons name="remove" size={14} color={colors.text} />
      </Pressable>
      {saving ? (
        <ActivityIndicator size="small" color={colors.textMuted} style={styles.stepText} />
      ) : (
        <Text style={[styles.stepText, failed && { color: colors.danger }]} numberOfLines={1}>
          {progressLabel(type, item.track, { season: cur.season, episode: cur.episode })}
        </Text>
      )}
      <Pressable
        onPress={() => go(next)}
        disabled={!next || saving}
        hitSlop={6}
        style={[styles.stepBtn, styles.stepPlus, !next && styles.stepOff]}
        accessibilityLabel={t("libraryPoster.stepForward")}
      >
        <Ionicons name="add" size={14} color={colors.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  firstBtn: {
    height: 22,
    borderRadius: 6,
    backgroundColor: colors.accentFill,
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  firstText: { flex: 1, color: colors.text, fontSize: 11, fontWeight: "700", letterSpacing: -0.2, textAlign: "center" },
  stepBtn: {
    width: 24,
    height: 22,
    borderRadius: 6,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepPlus: { backgroundColor: colors.accentFill },
  stepOff: { opacity: 0.35 },
  stepText: { flex: 1, color: colors.textMuted, fontSize: 12, fontWeight: "700", textAlign: "center" },
  poster: { borderRadius: 10, backgroundColor: colors.surface },
  frame: { borderRadius: 10, overflow: "hidden", justifyContent: "center", backgroundColor: colors.surface },
  frameShade: { backgroundColor: "rgba(0,0,0,0.25)" },
  empty: { borderWidth: 1, borderColor: colors.border, padding: 8, justifyContent: "flex-end" },
  fallback: { color: colors.textSoft, fontSize: 12, fontWeight: "700" },
  badge: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "rgba(0,0,0,0.72)",
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  ratingBadge: { left: 5, bottom: 5 },
  timeBadge: { right: 5, bottom: 5 },
  sourceBadge: { right: 5, top: 5, paddingHorizontal: 4, paddingVertical: 3 },
  watchBadge: { right: 5, top: 5, maxWidth: "80%" },
  badgeText: { color: colors.onImage, fontSize: 11, fontWeight: "800" },
  title: { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 6, lineHeight: 17 },
  // Yalnızca bölüm düğmeli kartta iki satır yüksekliği: tek satırlık başlıkta (ör. "Gibi") − / + düğmeleri yanındaki
  // kartlardakiyle aynı hizada kalsın. Tür etiketi gibi bilgiler başlığın hemen altında durur (boşluk bırakılmaz).
  titleTwoLines: { minHeight: 34 },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
});
