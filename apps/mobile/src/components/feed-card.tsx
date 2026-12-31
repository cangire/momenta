import Ionicons from "@expo/vector-icons/Ionicons";
import { type FeedItem } from "@momenta/shared";
import { Link, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { ReactionButton } from "@/components/reaction-button";
import { dateLocale, t } from "@/lib/i18n";
import { PollCard } from "@/components/poll-card";
import { PosterImage } from "@/components/poster-image";
import { ListCover } from "@/components/list-card";
import { MemeView } from "@/components/meme-view";
import { PersonAvatar } from "@/components/people-row";
import { FallbackCover } from "@/components/fallback-cover";
import { FeedCardMenu } from "@/components/feed-card-menu";
import { SendToChatSheet } from "@/components/send-to-chat-sheet";
import { colors } from "@/constants/colors";
import { fonts } from "@/constants/fonts";
import { bigPoster } from "@/lib/big-poster";
import { sendPostToChat } from "@/lib/chat-posts";
import { libraryActionText, type FeedGroup } from "@/lib/feed-groups";
import { tap } from "@/lib/haptics";
import {
  commentPreviews,
  postKey,
  postStats,
  setPostLike,
  setRepost,
  type CommentPreviews,
  type PostStats,
} from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";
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
          color={colors.star}
        />
      ))}
      <Text style={styles.ratingNumber}>{rating}/10</Text>
    </View>
  );
}

function Header({ user, text, at }: { user: FeedItem["user"]; text?: string; at: string }) {
  const name = user.displayName ?? user.username;
  return (
    <Link href={{ pathname: "/user/[username]", params: { username: user.username } }} asChild>
      <Pressable style={styles.header}>
        <PersonAvatar name={name} photoUrl={user.avatarUrl} size={40} />
        <View style={styles.flex}>
          <Text style={styles.headerText} numberOfLines={2}>
            <Text style={styles.name}>{name}</Text>
            {text ? ` ${text}` : null}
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
  const item = group.kind === "library" ? (group.items.length === 1 ? group.items[0] : null) : group.item;
  const banner = item?.reposts ? <RepostBanner reposts={item.reposts} /> : null;
  // Şikâyet / engelleme menüsü (kartın sağ üstünde): kütüphane grubunda kişi aynı, ilk öğe yeterli.
  const first = group.kind === "library" ? group.items[0] : group.item;
  return (
    <View>
      {banner}
      <View>
        <FeedCardBody group={group} />
        {first ? <FeedCardMenu item={first} onImage={isWide(group)} /> : null}
      </View>
    </View>
  );
}

/** Kart geniş kapakla mı çiziliyor (menü düğmesi görselin üstüne gelir). */
export function isWide(group: FeedGroup): boolean {
  if (group.kind === "review") return !!group.item.body && !!group.item.media.posterUrl;
  return group.kind === "library" && group.items.length === 1
    ? !!group.items[0].review && !!group.items[0].media.posterUrl
    : false;
}

/** "Ayşe yeniden gönderdi", "Ayşe ve Can yeniden gönderdi", "Ayşe ve 3 kişi daha yeniden gönderdi". */
function RepostBanner({ reposts }: { reposts: NonNullable<FeedItem["reposts"]> }) {
  const [a, b] = reposts.names;
  const text =
    reposts.count === 1 || !b
      ? reposts.count > 1
        ? t("feedCard.repostedMany", { name: a, count: reposts.count - 1 })
        : t("feedCard.reposted", { name: a })
      : reposts.count === 2
        ? t("feedCard.repostedTwo", { a, b })
        : t("feedCard.repostedMany", { name: a, count: reposts.count - 1 });
  return (
    <View style={styles.banner}>
      <Ionicons name="repeat" size={14} color={colors.textMuted} />
      <Text style={styles.bannerText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function FeedCardBody({ group }: { group: FeedGroup }) {
  if (group.kind === "review") return <ReviewCard item={group.item} />;
  if (group.kind === "list") return <ListFeedCard item={group.item} />;
  if (group.kind === "meme") return <MemeFeedCard item={group.item} />;
  if (group.kind === "creation") return <CreationFeedCard item={group.item} />;
  if (group.kind === "post") return <PostFeedCard item={group.item} />;

  const { items, status, user, at } = group;
  const single = items.length === 1 ? items[0] : null;
  if (single?.review && single.media.posterUrl) {
    return (
      <WideReview
        item={single}
        poster={single.media.posterUrl}
        body={single.review.body}
        hasSpoiler={single.review.hasSpoiler}
        commentHref={{ pathname: "/activity", params: { user: user.id, media: single.media.id } }}
      />
    );
  }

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
        <ScrollView
          horizontal
          scrollsToTop={false}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
        >
          {items.map((i) => (
            <Poster key={i.media.id} item={i} width={104} />
          ))}
        </ScrollView>
      )}
      {single ? (
        <ActionBar
          item={single}
          commentHref={{ pathname: "/activity", params: { user: user.id, media: single.media.id } }}
        />
      ) : null}
    </View>
  );
}

/**
 * Kartın altı: beğen, yorum, yeniden gönder (sayılarıyla), sohbete gönder. Sayılar akış yüklenince toplu istenir. Listelerde beğeni,
 * yorumda (henüz) yorum düğmesi yok; kendi gönderini yeniden gönderemezsin.
 */
function ActionBar({ item, commentHref }: { item: FeedItem; commentHref?: Href }) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const key = postKey(item);
  const withComments = !!commentHref;
  const [sending, setSending] = useState(false);
  const [stats, setStats] = useState<{ key: string; s: PostStats; previews: CommentPreviews | null } | null>(null);
  // Ekrana her dönüşte yenilenir: yorum sayfasından ya da başka karttan dönünce sayılar ve son yorumlar güncel olsun.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([postStats(item), withComments ? commentPreviews(item) : Promise.resolve(null)]).then(
        ([s, previews]) => active && s && setStats({ key, s, previews }),
      );
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, withComments]),
  );
  const current = stats?.key === key ? stats : null;
  const s = current?.s ?? { likes: 0, liked: false, reposts: 0, reposted: false };
  const mine = item.user.id === myId;

  function patch(next: Partial<PostStats>) {
    setStats({ key, s: { ...s, ...next }, previews: current?.previews ?? null });
  }

  async function like() {
    const on = !s.liked;
    patch({ liked: on, likes: s.likes + (on ? 1 : -1) });
    if (on) tap();
    await setPostLike(item, on).catch(() => patch({ liked: !on, likes: s.likes }));
  }

  async function repost() {
    if (mine) {
      Alert.alert(t("feedCard.ownRepostTitle"), t("feedCard.ownRepostBody"));
      return;
    }
    if (s.locked) {
      Alert.alert(t("feedCard.lockedRepostTitle"), t("feedCard.lockedRepostBody"));
      return;
    }
    const on = !s.reposted;
    patch({ reposted: on, reposts: s.reposts + (on ? 1 : -1) });
    if (on) tap();
    await setRepost(item, on).catch((e: unknown) => {
      patch({ reposted: !on, reposts: s.reposts });
      Alert.alert(t("feedCard.repostFailed"), e instanceof Error ? e.message : "");
    });
  }

  const previews = current?.previews;
  return (
    <View style={styles.actionsWrap}>
      <View style={styles.actions}>
        {item.kind !== "list" ? (
          <ReactionButton
            effect="like"
            active={s.liked}
            icon={s.liked ? "heart" : "heart-outline"}
            size={17}
            color={s.liked ? colors.danger : colors.textMuted}
            onPress={like}
            hitSlop={6}
            style={styles.action}
            accessibilityLabel={t("common.a11y.like")}
          >
            {s.likes ? <Text style={styles.actionText}>{s.likes}</Text> : null}
          </ReactionButton>
        ) : null}
        {commentHref ? (
          <Link href={commentHref} asChild>
            <Pressable hitSlop={6} style={styles.action}>
              <Ionicons name="chatbubble-outline" size={16} color={colors.textMuted} />
              <Text style={styles.actionText}>
                {previews?.total
                  ? t("activityComments.comments", { count: previews.total })
                  : t("activityComments.comment")}
              </Text>
            </Pressable>
          </Link>
        ) : null}
        {/* Kendi gönderinde düğme soluk: dokununca neden yeniden gönderilemediği söylenir; sayı yine görünür. */}
        <ReactionButton
          effect="repeat"
          active={s.reposted}
          icon={s.locked ? "lock-closed-outline" : "repeat"}
          size={s.locked ? 15 : 18}
          color={s.reposted ? colors.accent : colors.textMuted}
          onPress={repost}
          hitSlop={6}
          style={[styles.action, (mine || s.locked) && styles.actionDim]}
          accessibilityState={{ disabled: mine || s.locked }}
        >
          <Text style={[styles.actionText, s.reposted && { color: colors.accent }]}>
            {mine
              ? s.reposts
                ? t("feedCard.repostCount", { count: s.reposts })
                : t("feedCard.repost")
              : s.reposted
                ? t("feedCard.youReposted")
                : t("feedCard.repost")}
            {!mine && s.reposts ? ` · ${s.reposts}` : ""}
          </Text>
        </ReactionButton>
        <Pressable
          onPress={() => setSending(true)}
          hitSlop={10}
          style={styles.actionSend}
          accessibilityRole="button"
          accessibilityLabel={t("sendToChat.postTitle")}
          testID="send-post"
        >
          <Ionicons name="paper-plane-outline" size={17} color={colors.textMuted} />
        </Pressable>
      </View>
      {sending ? (
        <SendToChatSheet
          title={t("sendToChat.postTitle")}
          sentBody={(name) => t("sendToChat.postSent", { name })}
          onSend={(to) => sendPostToChat(to, item)}
          onClose={() => setSending(false)}
        />
      ) : null}
      {previews && commentHref ? <CommentPreviewList previews={previews} href={commentHref} myId={myId} /> : null}
    </View>
  );
}

/**
 * Kartın altında son 2 yorum: tıklamadan okunur, dokununca yorum sayfası. Bağlı içeriği bitirmediysen başkalarının
 * yorumları "spoiler olabilir" diye kapalı (kendi yorumların açık).
 */
export function CommentPreviewList({ previews, href, myId }: { previews: CommentPreviews; href: Href; myId?: string }) {
  if (!previews.comments.length) return null;
  return (
    <Link href={href} asChild>
      <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
        <View style={styles.previews}>
          {previews.total > previews.comments.length ? (
            <Text style={styles.previewMore}>{t("feedCard.allComments", { count: previews.total })}</Text>
          ) : null}
          {previews.comments.map((c) => {
            const hidden = previews.guarded && c.user.id !== myId;
            return (
              <Text key={c.id} style={styles.previewText} numberOfLines={2}>
                <Text style={styles.previewName}>{c.user.displayName ?? c.user.username}</Text>{" "}
                {hidden ? (
                  <Text style={styles.previewHidden}>{t("feedCard.commentSpoiler")}</Text>
                ) : (
                  <>
                    {c.attachment ? (
                      <Text style={styles.previewHidden}>
                        {t(`feedCard.attached.${c.attachment}`)}
                        {c.body ? " · " : ""}
                      </Text>
                    ) : null}
                    {c.body}
                  </>
                )}
              </Text>
            );
          })}
        </View>
      </Pressable>
    </Link>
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
      <ActionBar item={item} />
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
      <ActionBar item={item} commentHref={{ pathname: "/meme/[id]", params: { id: meme.id } }} />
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
      <ActionBar item={item} commentHref={{ pathname: "/creation/[id]", params: { id: c.id } }} />
    </View>
  );
}

/**
 * Akıştan yazılan gönderi: metin (spoiler'lıysa dokununca açılır), varsa bağlı içerik satırı; dokununca gönderi sayfası
 * (yorumlar).
 */
function PostFeedCard({ item }: { item: FeedItem }) {
  const id = item.post?.id;
  const [revealed, setRevealed] = useState(false);
  if (!id) return null;
  const hidden = item.hasSpoiler && !revealed;
  return (
    <View style={styles.card}>
      <Header user={item.user} at={item.at} />
      {hidden ? (
        <Pressable onPress={() => setRevealed(true)} style={styles.spoiler}>
          <Ionicons name="eye-off-outline" size={14} color={colors.textMuted} />
          <Text style={styles.spoilerText}>{t("post.spoilerHidden")}</Text>
        </Pressable>
      ) : (
        <Link href={{ pathname: "/post/[id]", params: { id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <Text style={styles.postText} numberOfLines={12}>
              {item.body}
            </Text>
          </Pressable>
        </Link>
      )}
      {item.media.id ? (
        <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <View style={styles.postMedia}>
              {item.media.posterUrl ? (
                <PosterImage
                  source={item.media.posterUrl}
                  title={item.media.title}
                  type={item.media.type}
                  style={styles.postPoster}
                  contentFit="cover"
                />
              ) : (
                <FallbackCover title={item.media.title} type={item.media.type} width={40} height={60} radius={6} />
              )}
              <View style={styles.flex}>
                <Text style={styles.postMediaTitle} numberOfLines={2}>
                  {item.media.title}
                </Text>
                <Text style={styles.meta}>{mediaTypeLabels()[item.media.type]}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
          </Pressable>
        </Link>
      ) : null}
      {hidden ? null : <PollCard postId={id} />}
      <ActionBar item={item} commentHref={{ pathname: "/post/[id]", params: { id } }} />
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

/** Bundan uzun yorum başlık gibi değil, gövde yazısıyla gösterilir. */
const HEADLINE_MAX = 140;

/**
 * Yorumlu paylaşım: kapak kenardan kenara, altında yorumun kendisi başlık gibi, sonra kimin ne için yazdığı. Yorumsuz
 * hareketler (izledi, listesine ekledi) küçük posterle kalır: akışta yazılanlar öne çıkar.
 */
function WideReview({
  item,
  poster,
  body,
  hasSpoiler,
  commentHref,
}: {
  item: FeedItem;
  poster: string;
  body: string;
  hasSpoiler: boolean;
  commentHref?: Href;
}) {
  const [revealed, setRevealed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const long = body.length > HEADLINE_MAX;
  return (
    <View style={[styles.card, styles.wideCard]} testID="wide-review">
      <Link href={{ pathname: "/media/[id]", params: { id: item.media.id } }} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={item.media.title}>
          <View style={styles.wideBox}>
            <PosterImage
              source={bigPoster(poster)}
              title={item.media.title}
              type={item.media.type}
              style={styles.wideImage}
              contentFit="cover"
              contentPosition={{ top: "20%", left: "50%" }}
              transition={150}
            />
          </View>
        </Pressable>
      </Link>
      {hasSpoiler && !revealed ? (
        <Pressable onPress={() => setRevealed(true)} style={styles.spoiler}>
          <Ionicons name="eye-off-outline" size={14} color={colors.textMuted} />
          <Text style={styles.spoilerText}>{t("feedCard.spoiler")}</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => setExpanded((v) => !v)}>
          <Text style={long ? styles.quoteText : styles.headline} numberOfLines={expanded ? undefined : 6}>
            {body}
          </Text>
        </Pressable>
      )}
      <Header user={item.user} text={t("feedCard.wroteAbout", { title: item.media.title })} at={item.at} />
      {item.rating ? <Stars rating={item.rating} /> : null}
      <ActionBar item={item} commentHref={commentHref} />
    </View>
  );
}

function ReviewCard({ item }: { item: FeedItem }) {
  if (item.body && item.media.posterUrl) {
    return <WideReview item={item} poster={item.media.posterUrl} body={item.body} hasSpoiler={item.hasSpoiler} />;
  }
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
      <ActionBar item={item} />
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
  posterFallback: { color: colors.textSoft, fontSize: 11, fontWeight: "700" },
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
  posterRatingText: { color: colors.onImage, fontSize: 11, fontWeight: "800" },
  mediaTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  actionsWrap: { gap: 8 },
  actions: { flexDirection: "row", alignItems: "center", gap: 22, paddingTop: 2 },
  actionDim: { opacity: 0.5 },
  previews: { gap: 4 },
  previewMore: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  previewText: { color: colors.textSoft, fontSize: 14, lineHeight: 19 },
  previewName: { color: colors.text, fontWeight: "700" },
  previewHidden: { color: colors.textMuted, fontStyle: "italic" },
  action: { flexDirection: "row", alignItems: "center", gap: 5 },
  // Yalnız simge, satırın sağ ucunda.
  actionSend: { marginLeft: "auto" },
  actionText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  banner: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingBottom: 6 },
  bannerText: { color: colors.textMuted, fontSize: 12, fontWeight: "600", flexShrink: 1 },
  stars: { flexDirection: "row", alignItems: "center", gap: 1 },
  ratingNumber: { color: colors.textMuted, fontSize: 12, marginLeft: 4 },
  quote: { marginTop: 4 },
  // Akış listesinin 16'lık kenar boşluğunu aşar.
  wideCard: { paddingTop: 0 },
  wideBox: { marginHorizontal: -16 },
  wideImage: { width: "100%", height: 280, backgroundColor: colors.surface },
  headline: { color: colors.text, fontSize: 24, lineHeight: 28, letterSpacing: -0.3, fontFamily: fonts.display },
  quoteText: { color: colors.textSoft, fontSize: 15, lineHeight: 22 },
  postText: { color: colors.text, fontSize: 16, lineHeight: 23 },
  postMedia: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  postPoster: { width: 40, height: 60, borderRadius: 6 },
  postMediaTitle: { color: colors.text, fontSize: 14, fontWeight: "700" },
  spoiler: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  spoilerText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
});
