import Ionicons from "@expo/vector-icons/Ionicons";
import { REVIEW_MAX_LENGTH, type LibraryEntry, type MediaType, type Review } from "@momenta/shared";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { dateLocale, t } from "@/lib/i18n";
import { Button, ErrorText } from "@/components/form";
import { RatingPicker } from "@/components/rating-picker";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { getLibraryEntry, saveLibraryEntry } from "@/lib/library";
import { deleteReview, listReviews, saveReview, timeAgoTr } from "@/lib/reviews";
import { ReportSheet } from "@/components/report-sheet";
import { ReviewThread } from "@/components/review-thread";
import { getBlockedIds } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
import { libraryStatusLabel } from "@/lib/labels";
import { checkSpoiler } from "@/lib/spoiler";
import { useDebounced } from "@/lib/use-debounced";

interface Props {
  mediaId: string;
  type: MediaType;
  /** Değişince liste yeniden okunur (ör. kütüphanede puan değiştiğinde). */
  syncKey?: number;
  /** Yorumla birlikte puan kaydedilince çağrılır — üstteki kütüphane butonları tazelensin. */
  onChange?: () => void;
  /** Eserin adı (spoiler kontrolü için). */
  title?: string;
}

export function ReviewsSection({ mediaId, type, syncKey = 0, onChange, title }: Props) {
  const { session } = useAuth();
  const userId = session?.user.id;
  // `version` artınca liste yeniden yüklenir (yazma/silme sonrası).
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{
    key: string;
    reviews: Review[];
    myEntry: LibraryEntry | null;
    blocked: Set<string>;
    error: string | null;
  } | null>(null);
  const [sort, setSort] = useState<"popular" | "newest">("popular");
  const key = `${mediaId}:${version}:${syncKey}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listReviews(mediaId),
      userId ? getLibraryEntry(userId, mediaId) : Promise.resolve(null),
      userId ? getBlockedIds(userId) : Promise.resolve(new Set<string>()),
    ])
      // Engellediğin kişilerin yorumları gösterilmez.
      .then(
        ([reviews, myEntry, blocked]) =>
          !cancelled &&
          setState({
            key,
            reviews: reviews.filter((r) => !blocked.has(r.author.id)),
            myEntry,
            blocked,
            error: null,
          }),
      )
      .catch(
        () =>
          !cancelled &&
          setState({
            key,
            reviews: [],
            myEntry: null,
            blocked: new Set<string>(),
            error: t("reviewsSection.loadFailed"),
          }),
      );
    return () => {
      cancelled = true;
    };
  }, [mediaId, userId, key]);

  // Yeniden yüklenirken eski listeyi göstermeye devam et (aynı içerikse).
  const current = state && state.key.startsWith(`${mediaId}:`) ? state : null;
  const reviews = current?.reviews ?? [];
  const mine = reviews.find((r) => r.author.id === userId) ?? null;
  // En beğenilen: beğeni + cevap; eşitlikte yeni olan önce.
  const others = reviews
    .filter((r) => r !== mine)
    .sort((a, b) =>
      sort === "popular"
        ? b.likes * 2 + b.replies - (a.likes * 2 + a.replies) || Date.parse(b.createdAt) - Date.parse(a.createdAt)
        : Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  const blocked = current?.blocked ?? new Set<string>();
  const [editing, setEditing] = useState(false);
  const reload = () => setVersion((v) => v + 1);
  const [reporting, setReporting] = useState<{ type: "review" | "reply"; id: string } | null>(null);

  function confirmDelete(review: Review) {
    Alert.alert(t("reviewsSection.deleteTitle"), t("reviewsSection.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          if (!userId) return;
          try {
            await deleteReview(userId, review.id);
            reload();
          } catch {
            Alert.alert(t("reviewsSection.deleteFailed"), t("reviewThread.tryAgain"));
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        {t("reviewsSection.title")} {reviews.length > 0 ? <Text style={styles.count}>{reviews.length}</Text> : null}
      </Text>

      {userId && (!mine || editing) ? (
        <ReviewComposer
          key={mine?.id ?? "new"}
          mediaTitle={title}
          initial={mine}
          initialRating={current?.myEntry?.rating ?? null}
          // Üstteki kütüphane düğmelerinde puan zaten görünüyorsa (kütüphanede, "izleyeceğim" dışında) ikinci kez sorulmaz.
          showRating={!current?.myEntry || current.myEntry.status === "planned"}
          onCancel={mine ? () => setEditing(false) : undefined}
          onSubmit={async ({ rating, ...input }) => {
            await saveReview(userId, mediaId, input, mine?.id);
            const entry = current?.myEntry ?? null;
            if (rating !== (entry?.rating ?? null)) {
              // Yorum yazıp puan veren içeriği bitirmiş sayılır; devam ediyorsa durumu korunur.
              const status = entry && entry.status !== "planned" ? entry.status : "completed";
              await saveLibraryEntry(userId, mediaId, { status, rating }, { quiet: true });
              onChange?.();
            }
            setEditing(false);
            reload();
          }}
        />
      ) : null}

      {mine && !editing ? (
        <ReviewCard review={mine} type={type} own onEdit={() => setEditing(true)} onDelete={() => confirmDelete(mine)}>
          <ReviewThread
            review={mine}
            blocked={blocked}
            onReportReply={(reply) => setReporting({ type: "reply", id: reply.id })}
          />
        </ReviewCard>
      ) : null}

      {current?.error ? <Text style={styles.muted}>{current.error}</Text> : null}
      {current && !current.error && reviews.length === 0 ? (
        <Text style={styles.muted}>{t("reviewsSection.empty")}</Text>
      ) : null}

      <ReportSheet
        visible={reporting !== null}
        onClose={() => setReporting(null)}
        targetType={reporting?.type ?? "review"}
        targetId={reporting?.id ?? ""}
        title={reporting?.type === "reply" ? t("reviewsSection.reportReply") : t("reviewsSection.reportReview")}
      />

      {others.length > 1 ? (
        <View style={styles.sortRow}>
          {(["popular", "newest"] as const).map((s) => (
            <Pressable key={s} onPress={() => setSort(s)} hitSlop={6}>
              <Text style={[styles.sortOption, sort === s && styles.sortOn]}>
                {s === "popular" ? t("reviewsSection.sortPopular") : t("reviewsSection.sortNewest")}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {others.map((r) => (
        <ReviewCard key={r.id} review={r} type={type} onReport={() => setReporting({ type: "review", id: r.id })}>
          <ReviewThread
            review={r}
            blocked={blocked}
            onReportReply={(reply) => setReporting({ type: "reply", id: reply.id })}
          />
        </ReviewCard>
      ))}
    </View>
  );
}

export function ReviewComposer({
  initial,
  initialRating,
  onSubmit,
  onCancel,
  mediaTitle,
  showRating = true,
}: {
  initial: Review | null;
  initialRating: number | null;
  /** Puan seçici; puan aynı ekranda başka yerde soruluyorsa gizlenir (gönderilen puan değişmez). */
  showRating?: boolean;
  /** Eserin adı: spoiler kontrolü neyin açık edildiğini bilsin. */
  mediaTitle?: string;
  onSubmit: (input: { body: string; hasSpoiler: boolean; rating: number | null }) => Promise<void>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial?.body ?? "");
  const [rating, setRating] = useState<number | null>(initialRating);
  // Puan yukarıdaki kütüphane butonlarından değişirse, yazılan metni kaybetmeden seçiciyi güncelle.
  const [syncedRating, setSyncedRating] = useState(initialRating);
  if (initialRating !== syncedRating) {
    setSyncedRating(initialRating);
    setRating(initialRating);
  }
  const [hasSpoiler, setHasSpoiler] = useState(initial?.hasSpoiler ?? false);
  // Yazmayı bırakınca (1,2 sn) yapay zekâ spoiler kontrolü; sonuç hangi metne aitse onunla tutulur.
  const settled = useDebounced(body.trim(), 1200);
  const [check, setCheck] = useState<{ text: string; spoiler: boolean; reason: string } | null>(null);
  useEffect(() => {
    if (hasSpoiler || settled.length < 12) return;
    let cancelled = false;
    checkSpoiler(settled, mediaTitle).then((r) => {
      if (!cancelled) setCheck({ text: settled, spoiler: r.spoiler, reason: r.reason });
    });
    return () => {
      cancelled = true;
    };
  }, [settled, hasSpoiler, mediaTitle]);
  const spoilerWarn = !hasSpoiler && check?.text === body.trim() && check.spoiler ? check : null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!body.trim()) {
      setError(t("reviewsSection.emptyBody"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ body, hasSpoiler, rating });
      if (!initial) {
        setBody("");
        setHasSpoiler(false);
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === "23505" ? t("reviewsSection.alreadyReviewed") : t("communityLib.sendFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.composer}>
      {showRating ? (
        <>
          <Text style={styles.ratingLabel}>
            {rating ? t("reviewsSection.yourRatingValue", { rating }) : t("reviewsSection.yourRatingOptional")}
          </Text>
          <RatingPicker value={rating} onChange={setRating} />
        </>
      ) : null}
      <TextInput
        style={styles.input}
        placeholder={t("reviewsSection.placeholder")}
        placeholderTextColor={colors.textMuted}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={REVIEW_MAX_LENGTH}
        textAlignVertical="top"
      />
      <Pressable style={styles.spoilerToggle} onPress={() => setHasSpoiler((v) => !v)} hitSlop={6}>
        <View style={[styles.checkbox, hasSpoiler && styles.checkboxOn]}>
          {hasSpoiler ? <Ionicons name="checkmark" size={14} color={colors.text} /> : null}
        </View>
        <Text style={styles.spoilerLabel}>{t("reviewThread.spoilerOff")}</Text>
      </Pressable>
      {/* Spoiler kararı kullanıcının; işaretlemediyse ve metin spoiler gibi duruyorsa uyar. */}
      {spoilerWarn ? (
        <View style={styles.spoilerWarn}>
          <Text style={styles.spoilerWarnText}>
            {t("reviewsSection.spoilerWarn")}
            {spoilerWarn.reason ? ` ${spoilerWarn.reason}` : ""}
          </Text>
          <Pressable onPress={() => setHasSpoiler(true)} hitSlop={6}>
            <Text style={styles.spoilerWarnAction}>{t("reviewsSection.spoilerMark")}</Text>
          </Pressable>
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <View style={styles.composerActions}>
        {onCancel ? (
          <View style={styles.flex}>
            <Button variant="ghost" title={t("common.cancel")} onPress={onCancel} />
          </View>
        ) : null}
        <View style={styles.flex}>
          <Button title={initial ? t("common.save") : t("common.send")} onPress={submit} loading={saving} />
        </View>
      </View>
    </View>
  );
}

function ReviewCard({
  review,
  type,
  own,
  onEdit,
  onDelete,
  onReport,
  children,
}: {
  review: Review;
  type: MediaType;
  own?: boolean;
  /** Kartın altına eklenecek beğeni / cevaplar. */
  children?: ReactNode;
  onReport?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  // Kendi spoiler'ını gizlemeye gerek yok.
  const [revealed, setRevealed] = useState(own ?? false);
  const [expanded, setExpanded] = useState(false);
  const name = review.author.displayName ?? review.author.username;

  return (
    <View style={[styles.card, own && styles.cardOwn]}>
      <View style={styles.cardHeader}>
        {review.author.avatarUrl ? (
          <Image source={review.author.avatarUrl} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarEmpty]}>
            <Text style={styles.avatarLetter}>{name.charAt(0).toLocaleUpperCase(dateLocale())}</Text>
          </View>
        )}
        <Link
          href={{
            pathname: "/user/[username]",
            params: { username: review.author.username },
          }}
          asChild
          disabled={own}
        >
          <Pressable style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
              {own ? <Text style={styles.muted}> {t("reviewsSection.you")}</Text> : null}
            </Text>
            <Text style={styles.meta}>
              @{review.author.username} · {timeAgoTr(review.createdAt)}
              {review.updatedAt ? ` · ${t("reviewsSection.edited")}` : ""}
            </Text>
          </Pressable>
        </Link>
        {review.authorRating ? (
          <Text style={styles.rating}>★ {review.authorRating}/10</Text>
        ) : review.authorStatus ? (
          <Text style={styles.statusTag}>{libraryStatusLabel(type, review.authorStatus)}</Text>
        ) : null}
      </View>

      {review.hasSpoiler && !revealed ? (
        <Pressable style={styles.spoilerCover} onPress={() => setRevealed(true)}>
          <Ionicons name="warning-outline" size={16} color={colors.textMuted} />
          <Text style={styles.spoilerCoverText}>{t("reviewsSection.spoilerCover")}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => setExpanded((v) => !v)}>
          <Text style={styles.body} numberOfLines={expanded ? undefined : 6}>
            {review.body}
          </Text>
        </Pressable>
      )}

      {children}
      {!own && onReport ? (
        <Pressable onPress={onReport} hitSlop={6} style={styles.reportWrap}>
          <Text style={styles.report}>{t("reviewThread.report")}</Text>
        </Pressable>
      ) : null}
      {own ? (
        <View style={styles.ownActions}>
          <Pressable onPress={onEdit} hitSlop={6}>
            <Text style={styles.action}>{t("common.edit")}</Text>
          </Pressable>
          <Pressable onPress={onDelete} hitSlop={6}>
            <Text style={[styles.action, styles.actionDanger]}>{t("common.delete")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  spoilerWarn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "rgba(245,158,11,0.12)",
  },
  spoilerWarnText: { flex: 1, color: colors.star, fontSize: 13, lineHeight: 18 },
  spoilerWarnAction: { color: colors.star, fontSize: 13, fontWeight: "800" },
  container: { paddingHorizontal: 20, marginTop: 28, gap: 12 },
  title: { color: colors.text, fontSize: 19, fontFamily: fonts.display },
  count: { color: colors.textMuted, fontSize: 16, fontWeight: "600" },
  muted: { color: colors.textMuted, fontSize: 14 },
  flex: { flex: 1 },
  composer: { gap: 10 },
  input: {
    minHeight: 90,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    fontSize: 15,
    padding: 14,
  },
  spoilerToggle: { flexDirection: "row", alignItems: "center", gap: 8 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  spoilerLabel: { color: colors.textSoft, fontSize: 14 },
  composerActions: { flexDirection: "row", gap: 10 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  cardOwn: { borderWidth: 1, borderColor: colors.accent },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  avatarEmpty: {
    backgroundColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { color: colors.text, fontWeight: "800" },
  name: { color: colors.text, fontSize: 14, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  rating: { color: colors.star, fontSize: 13, fontWeight: "700" },
  statusTag: { color: colors.textMuted, fontSize: 12, fontWeight: "600" },
  ratingLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  body: { color: colors.textSoft, fontSize: 15, lineHeight: 22 },
  spoilerCover: {
    backgroundColor: colors.bg,
    borderRadius: 8,
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    alignItems: "center",
  },
  spoilerCoverText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "600",
  },
  sortRow: { flexDirection: "row", gap: 16 },
  sortOption: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  sortOn: { color: colors.accent, fontWeight: "800" },
  reportWrap: { alignSelf: "flex-end" },
  report: { color: colors.textMuted, fontSize: 12 },
  ownActions: { flexDirection: "row", gap: 18, justifyContent: "flex-end" },
  action: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  actionDanger: { color: colors.danger },
});
