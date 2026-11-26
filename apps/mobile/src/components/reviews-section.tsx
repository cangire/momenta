import { REVIEW_MAX_LENGTH, type Review } from "@momenta/shared";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Button, ErrorText } from "@/components/form";
import { colors } from "@/constants/colors";
import { deleteReview, listReviews, saveReview, timeAgoTr } from "@/lib/reviews";
import { useAuth } from "@/providers/auth-provider";

export function ReviewsSection({ mediaId }: { mediaId: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  // `version` artınca liste yeniden yüklenir (yazma/silme sonrası).
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ key: string; reviews: Review[]; error: string | null } | null>(null);
  const key = `${mediaId}:${version}`;

  useEffect(() => {
    let cancelled = false;
    listReviews(mediaId)
      .then((reviews) => !cancelled && setState({ key, reviews, error: null }))
      .catch(() => !cancelled && setState({ key, reviews: [], error: "Yorumlar yüklenemedi." }));
    return () => {
      cancelled = true;
    };
  }, [mediaId, key]);

  // Yeniden yüklenirken eski listeyi göstermeye devam et (aynı içerikse).
  const current = state && state.key.startsWith(`${mediaId}:`) ? state : null;
  const reviews = current?.reviews ?? [];
  const mine = reviews.find((r) => r.author.id === userId) ?? null;
  const others = reviews.filter((r) => r !== mine);
  const [editing, setEditing] = useState(false);
  const reload = () => setVersion((v) => v + 1);

  function confirmDelete(review: Review) {
    Alert.alert("Yorumu sil", "Yorumun kalıcı olarak silinecek.", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          if (!userId) return;
          try {
            await deleteReview(userId, review.id);
            reload();
          } catch {
            Alert.alert("Silinemedi", "Tekrar dene.");
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>
        Yorumlar {reviews.length > 0 ? <Text style={styles.count}>{reviews.length}</Text> : null}
      </Text>

      {userId && (!mine || editing) ? (
        <ReviewComposer
          key={mine?.id ?? "new"}
          initial={mine}
          onCancel={mine ? () => setEditing(false) : undefined}
          onSubmit={async (input) => {
            await saveReview(userId, mediaId, input, mine?.id);
            setEditing(false);
            reload();
          }}
        />
      ) : null}

      {mine && !editing ? (
        <ReviewCard
          review={mine}
          own
          onEdit={() => setEditing(true)}
          onDelete={() => confirmDelete(mine)}
        />
      ) : null}

      {current?.error ? <Text style={styles.muted}>{current.error}</Text> : null}
      {current && !current.error && reviews.length === 0 ? (
        <Text style={styles.muted}>Henüz yorum yok. İlk yorumu sen yaz!</Text>
      ) : null}

      {others.map((r) => (
        <ReviewCard key={r.id} review={r} />
      ))}
    </View>
  );
}

function ReviewComposer({
  initial,
  onSubmit,
  onCancel,
}: {
  initial: Review | null;
  onSubmit: (input: { body: string; hasSpoiler: boolean }) => Promise<void>;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial?.body ?? "");
  const [hasSpoiler, setHasSpoiler] = useState(initial?.hasSpoiler ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!body.trim()) {
      setError("Yorum boş olamaz.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ body, hasSpoiler });
      if (!initial) {
        setBody("");
        setHasSpoiler(false);
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === "23505" ? "Bu içeriğe zaten yorum yazmışsın." : "Gönderilemedi, tekrar dene.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.composer}>
      <TextInput
        style={styles.input}
        placeholder="Ne düşünüyorsun?"
        placeholderTextColor={colors.textMuted}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={REVIEW_MAX_LENGTH}
        textAlignVertical="top"
      />
      <Pressable style={styles.spoilerToggle} onPress={() => setHasSpoiler((v) => !v)} hitSlop={6}>
        <View style={[styles.checkbox, hasSpoiler && styles.checkboxOn]}>
          {hasSpoiler ? <Text style={styles.checkmark}>✓</Text> : null}
        </View>
        <Text style={styles.spoilerLabel}>Spoiler içeriyor</Text>
      </Pressable>
      <ErrorText>{error}</ErrorText>
      <View style={styles.composerActions}>
        {onCancel ? (
          <View style={styles.flex}>
            <Button variant="ghost" title="Vazgeç" onPress={onCancel} />
          </View>
        ) : null}
        <View style={styles.flex}>
          <Button title={initial ? "Kaydet" : "Gönder"} onPress={submit} loading={saving} />
        </View>
      </View>
    </View>
  );
}

function ReviewCard({
  review,
  own,
  onEdit,
  onDelete,
}: {
  review: Review;
  own?: boolean;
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
            <Text style={styles.avatarLetter}>{name.charAt(0).toLocaleUpperCase("tr")}</Text>
          </View>
        )}
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
            {own ? <Text style={styles.muted}> (sen)</Text> : null}
          </Text>
          <Text style={styles.meta}>
            @{review.author.username} · {timeAgoTr(review.createdAt)}
            {review.updatedAt ? " · düzenlendi" : ""}
          </Text>
        </View>
        {review.authorRating ? <Text style={styles.rating}>★ {review.authorRating}/10</Text> : null}
      </View>

      {review.hasSpoiler && !revealed ? (
        <Pressable style={styles.spoilerCover} onPress={() => setRevealed(true)}>
          <Text style={styles.spoilerCoverText}>⚠︎ Spoiler içeriyor — göstermek için dokun</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => setExpanded((v) => !v)}>
          <Text style={styles.body} numberOfLines={expanded ? undefined : 6}>
            {review.body}
          </Text>
        </Pressable>
      )}

      {own ? (
        <View style={styles.ownActions}>
          <Pressable onPress={onEdit} hitSlop={6}>
            <Text style={styles.action}>Düzenle</Text>
          </Pressable>
          <Pressable onPress={onDelete} hitSlop={6}>
            <Text style={[styles.action, styles.actionDanger]}>Sil</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, marginTop: 28, gap: 12 },
  title: { color: colors.text, fontSize: 19, fontWeight: "800" },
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
  checkboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkmark: { color: colors.text, fontSize: 13, fontWeight: "800" },
  spoilerLabel: { color: colors.textSoft, fontSize: 14 },
  composerActions: { flexDirection: "row", gap: 10 },
  card: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, gap: 10 },
  cardOwn: { borderWidth: 1, borderColor: colors.accent },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  avatarEmpty: { backgroundColor: colors.border, alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: colors.text, fontWeight: "800" },
  name: { color: colors.text, fontSize: 14, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 12 },
  rating: { color: "#FBBF24", fontSize: 13, fontWeight: "700" },
  body: { color: colors.textSoft, fontSize: 15, lineHeight: 22 },
  spoilerCover: { backgroundColor: colors.bg, borderRadius: 8, paddingVertical: 16, alignItems: "center" },
  spoilerCoverText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  ownActions: { flexDirection: "row", gap: 18, justifyContent: "flex-end" },
  action: { color: colors.accent, fontSize: 13, fontWeight: "700" },
  actionDanger: { color: colors.danger },
});
