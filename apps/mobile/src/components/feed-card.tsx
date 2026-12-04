import Ionicons from "@expo/vector-icons/Ionicons";
import { type FeedItem } from "@momenta/shared";
import { Link, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { dateLocale, t } from "@/lib/i18n";
import { PosterImage } from "@/components/poster-image";
import { ListCover } from "@/components/list-card";
import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { FallbackCover } from "@/components/fallback-cover";
import { colors } from "@/constants/colors";
import { libraryActionText, type FeedGroup } from "@/lib/feed-groups";
import { libraryCommentCount } from "@/lib/community";
import { getMemeAudio } from "@/lib/meme-audio";
import { timeAgoTr } from "@/lib/reviews";
import { creationKindLabels, mediaTypeLabels } from "@/lib/labels";

/** 10'luk puanı 5 yıldıza çevirip yarım yıldızla gösterir. */
function Stars({ rating }: { rating: number }) {
  const stars = rating / 2;
  return (
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={stars >= i ? "star" : stars >= i - 0.5 ? "star-half" : "star-outline"}
          size={13}
          color="#FBBF24"
        />
      ))}
      <Text style={styles.ratingNumber}>{rating}/10</Text>
    </View>
  );
}

function Header({ user, text, at }: { user: FeedItem["user"]; text: string; at: string }) {
  const name = user.displayName ?? user.username;
  return (
    <Link href={{ pathname: "/user/[username]", params: { username: user.username } }} asChild>
      <Pressable style={styles.header}>
        <PersonAvatar name={name} photoUrl={user.avatarUrl} size={40} />
        <View style={styles.flex}>
          <Text style={styles.headerText} numberOfLines={2}>
            <Text style={styles.name}>{name}</Text> {text}
          </Text>
          <Text style={styles.time}>{timeAgoTr(at)}</Text>
        </View>
      </Pressable>
    </Link>
  );
}

function Poster({ item, width }: { item: FeedItem; width: number }) {
  const height = Math.round(width * 1.5);
  return (
    <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
        <View style={{ width }}>
          {item.media.posterUrl ? (
            <PosterImage
              source={item.media.posterUrl}
              title={item.media.title}
              type={item.media.type}
              style={[styles.poster, { width, height }]}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <FallbackCover title={item.media.title} type={item.media.type} width={width} height={height} radius={8} />
          )}
          {item.rating ? (
            <View style={styles.posterRating}>
              <Ionicons name="star" size={10} color="#FBBF24" />
              <Text style={styles.posterRatingText}>{item.rating}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

export function FeedCard({ group }: { group: FeedGroup }) {
  if (group.kind === "review") return <ReviewCard item={group.item} />;
  if (group.kind === "list") return <ListFeedCard item={group.item} />;
  if (group.kind === "meme") return <MemeFeedCard item={group.item} />;
  if (group.kind === "creation") return <CreationFeedCard item={group.item} />;

  const { items, status, user, at } = group;
  const single = items.length === 1 ? items[0] : null;

  return (
    <View style={styles.card}>
      <Header user={user} text={libraryActionText(items, status)} at={at} />
      {single ? (
        // Tek içerik: büyük poster + başlık + puan.
        <View style={styles.single}>
          <Poster item={single} width={120} />
          <View style={styles.flex}>
            <Link href={{ pathname: "/media/[id]", params: { id: single.media.id } }}>
              <Text style={styles.mediaTitle} numberOfLines={3}>
                {single.media.title}
              </Text>
            </Link>
            <Text style={styles.meta}>{mediaTypeLabels()[single.media.type]}</Text>
            {single.rating ? <Stars rating={single.rating} /> : null}
            {single.review ? <ReviewQuote body={single.review.body} hasSpoiler={single.review.hasSpoiler} /> : null}
          </View>
        </View>
      ) : (
        // Birden çok içerik: yatay poster şeridi.
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
          {items.map((i) => (
            <Poster key={i.media.id} item={i} width={104} />
          ))}
        </ScrollView>
      )}
      {single ? <LibraryCommentLink userId={user.id} mediaId={single.media.id} /> : null}
    </View>
  );
}

/** Yorum düğmesi (sayısıyla); dokununca yorum sayfası. */
function CommentLink({ href, count }: { href: Href; count?: number }) {
  return (
    <Link href={href} asChild>
      <Pressable hitSlop={6}>
        <View style={styles.commentRow}>
          <Ionicons name="chatbubble-outline" size={16} color={colors.textMuted} />
          <Text style={styles.commentText}>
            {count ? t("activityComments.comments", { count }) : t("activityComments.comment")}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

/** Kütüphane hareketi ("izlemeye başladı") yorumları: sayı akış yüklenince toplu istenir. */
function LibraryCommentLink({ userId, mediaId }: { userId: string; mediaId: string }) {
  const key = `${userId}:${mediaId}`;
  const [count, setCount] = useState<{ key: string; n: number } | null>(null);
  useEffect(() => {
    let active = true;
    libraryCommentCount(userId, mediaId).then((n) => active && setCount({ key, n }));
    return () => {
      active = false;
    };
  }, [userId, mediaId, key]);
  return (
    <CommentLink
      href={{ pathname: "/activity", params: { user: userId, media: mediaId } }}
      count={count?.key === key ? count.n : 0}
    />
  );
}

/** Yeni liste: kolaj, başlık, açıklama; dokununca liste açılır. */
function ListFeedCard({ item }: { item: FeedItem }) {
  const list = item.list;
  if (!list) return null;
  return (
    <View style={styles.card}>
      <Header user={item.user} text={t("feedCard.newList")} at={item.at} />
      <Link href={{ pathname: "/list/[id]", params: { id: list.id } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <View style={styles.single}>
            <ListCover covers={list.covers} size={110} />
            <View style={styles.flex}>
              <Text style={styles.mediaTitle} numberOfLines={2}>
                {list.title}
              </Text>
              <Text style={styles.meta}>{t("feedCard.itemCount", { count: list.count })}</Text>
              {item.body ? (
                <Text style={styles.quoteText} numberOfLines={3}>
                  {item.body}
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
      </Link>
    </View>
  );
}

/** Meme: görsel tam genişlikte; dokununca meme sayfası (beğeni, şikâyet), altta içerik adı. */
function MemeFeedCard({ item }: { item: FeedItem }) {
  const meme = item.meme;
  // Akış kaydında tür yok: videolu mu (kesit) sesinden anlaşılır; ses önbellekte, oynatıcı da aynısını kullanır.
  const [clip, setClip] = useState(false);
  const memeId = meme?.id;
  useEffect(() => {
    if (!memeId) return;
    let active = true;
    getMemeAudio(memeId).then((a) => active && setClip(!!(a?.clip || a?.video)));
    return () => {
      active = false;
    };
  }, [memeId]);
  if (!meme) return null;
  return (
    <View style={styles.card}>
      <Header user={item.user} text={clip ? t("feedCard.sharedClip") : t("feedCard.sharedMoment")} at={item.at} />
      <Link href={{ pathname: "/meme/[id]", params: { id: meme.id } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.85 }}>
          <MemeView meme={{ ...meme, aspect: Math.max(meme.aspect, 0.8) }} spoiler={item.hasSpoiler} />
        </Pressable>
      </Link>
      {item.media.id ? (
        <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }}>
          <Text style={styles.meta} numberOfLines={1}>
            {item.media.title} · {mediaTypeLabels()[item.media.type]}
          </Text>
        </Link>
      ) : null}
      <CommentLink href={{ pathname: "/meme/[id]", params: { id: meme.id } }} />
    </View>
  );
}

/** Sizden gelenler: kapak, tür, başlık ve üreticinin kısa anlatımı; dokununca eser sayfası. */
function CreationFeedCard({ item }: { item: FeedItem }) {
  const c = item.creation;
  if (!c) return null;
  const label = creationKindLabels()[c.kind].toLocaleLowerCase(dateLocale());
  return (
    <View style={styles.card}>
      <Header user={item.user} text={t("feedCard.sharedCreation", { kind: label })} at={item.at} />
      <Link href={{ pathname: "/creation/[id]", params: { id: c.id } }} asChild>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.8 }}>
          <View>
            {item.media.posterUrl ? (
              <PosterImage
                source={item.media.posterUrl}
                title={item.media.title}
                type={item.media.type}
                style={styles.creationCover}
                contentFit="cover"
              />
            ) : null}
            <View style={styles.creationText}>
              <Text style={styles.creationKind}>{creationKindLabels()[c.kind]}</Text>
              <Text style={styles.mediaTitle} numberOfLines={2}>
                {item.media.title}
              </Text>
              {item.body && !item.hasSpoiler ? (
                <Text style={styles.quoteText} numberOfLines={3}>
                  {item.body}
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
      </Link>
      <CommentLink href={{ pathname: "/creation/[id]", params: { id: c.id } }} />
    </View>
  );
}

/** Yorum metni: spoiler'lıysa dokununca açılır; uzunsa dokununca tamamı. */
function ReviewQuote({ body, hasSpoiler }: { body: string; hasSpoiler: boolean }) {
  const [revealed, setRevealed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  return hasSpoiler && !revealed ? (
    <Pressable onPress={() => setRevealed(true)} style={styles.spoiler}>
      <Ionicons name="eye-off-outline" size={14} color={colors.textMuted} />
      <Text style={styles.spoilerText}>{t("feedCard.spoiler")}</Text>
    </Pressable>
  ) : (
    <Pressable onPress={() => setExpanded((v) => !v)} style={styles.quote}>
      <Text style={styles.quoteText} numberOfLines={expanded ? undefined : 5}>
        {body}
      </Text>
    </Pressable>
  );
}

function ReviewCard({ item }: { item: FeedItem }) {
  return (
    <View style={styles.card}>
      <Header user={item.user} text={t("feedCard.reviewed")} at={item.at} />
      <View style={styles.single}>
        <Poster item={item} width={92} />
        <View style={styles.flex}>
          <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }}>
            <Text style={styles.mediaTitle} numberOfLines={2}>
              {item.media.title}
            </Text>
          </Link>
          {item.rating ? <Stars rating={item.rating} /> : null}
          {item.body ? <ReviewQuote body={item.body} hasSpoiler={item.hasSpoiler} /> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Twitter / Instagram gibi: kutu yok, tam genişlik, gönderiler arasında ince çizgi.
  card: {
    paddingVertical: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  flex: { flex: 1, gap: 4 },
  creationCover: { width: "100%", aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: colors.surface },
  creationText: { gap: 4, marginTop: 10 },
  creationKind: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerText: { color: colors.textSoft, fontSize: 15, lineHeight: 20 },
  name: { color: colors.text, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  single: { flexDirection: "row", gap: 12 },
  strip: { gap: 8 },
  poster: { borderRadius: 8, backgroundColor: colors.border },
  posterEmpty: { padding: 6, justifyContent: "flex-end" },
  posterFallback: { color: colors.textSoft, fontSize: 10, fontWeight: "700" },
  posterRating: {
    position: "absolute",
    left: 4,
    bottom: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "rgba(0,0,0,0.7)",
    borderRadius: 6,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  posterRatingText: { color: colors.text, fontSize: 10, fontWeight: "800" },
  mediaTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  commentRow: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingTop: 2 },
  commentText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  stars: { flexDirection: "row", alignItems: "center", gap: 1 },
  ratingNumber: { color: colors.textMuted, fontSize: 12, marginLeft: 4 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: 10, marginTop: 4 },
  quoteText: { color: colors.textSoft, fontSize: 15, lineHeight: 22 },
  spoiler: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  spoilerText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
});
