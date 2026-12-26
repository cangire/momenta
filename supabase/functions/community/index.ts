// Sizden gelenler: eser paylaşma ve yorum / eleştiri yazma. Metinler yayından önce dil denetiminden geçer
// (_shared/moderation.ts); tablolara yalnızca bu fonksiyon yazar.

import { parseEpisodeTarget } from "../_shared/episode-target.ts";
import { adminClient, cors, getUserId, json, pokeSendPush, rateLimited } from "../_shared/http.ts";
import { parseAttachment } from "../_shared/comment-attachment.ts";
import { creationLinkError } from "../_shared/creation-link.ts";
import { moderate } from "../_shared/moderation.ts";
import { parsePoll } from "../_shared/poll-input.ts";
import { withLang, L, localesOf, pick } from "../_shared/i18n.ts";

const KINDS = ["article", "book", "film", "series", "animation", "game", "music"];
const UUID_RE = /^[0-9a-f-]{36}$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const isVideo = (u: string) => {
  try {
    const h = new URL(u).hostname.toLowerCase().replace(/^www\.|^m\./, "");
    return (
      u.startsWith("https://") && ["youtube.com", "youtu.be", "vimeo.com"].some((d) => h === d || h.endsWith(`.${d}`))
    );
  } catch {
    return false;
  }
};

/**
 * Zengin eser sayfası alanları: galeri (en fazla 6, kişinin kendi klasöründen), fragman / video (YouTube, Vimeo),
 * ekip (ad + görev, en fazla 20), ek bağlantılar (https, en fazla 5). Hata metni ya da alanlar ve denetim metni.
 */
function parseExtras(input: Record<string, unknown>, ownPrefix: string) {
  const gallery = (Array.isArray(input.gallery) ? input.gallery : [])
    .map((x) => str(x, 500))
    .filter(Boolean)
    .slice(0, 6);
  if (gallery.some((u) => !u.startsWith(ownPrefix)))
    return { error: L("Galeri görseli kullanılamaz.", "A gallery image can't be used.") };
  const videoUrl = str(input.videoUrl, 500);
  if (videoUrl && !isVideo(videoUrl))
    return {
      error: L("Fragman için YouTube ya da Vimeo bağlantısı ekle.", "Add a YouTube or Vimeo link for the trailer."),
    };
  const credits = (Array.isArray(input.credits) ? input.credits : [])
    .map((c) => ({ name: str((c as { name?: unknown })?.name, 60), role: str((c as { role?: unknown })?.role, 40) }))
    .filter((c) => c.name)
    .slice(0, 20);
  const links = (Array.isArray(input.links) ? input.links : [])
    .map((l) => ({ url: str((l as { url?: unknown })?.url, 500), label: str((l as { label?: unknown })?.label, 30) }))
    .filter((l) => l.url)
    .slice(0, 5);
  for (const l of links) {
    try {
      if (new URL(l.url).protocol !== "https:")
        return { error: L("Bağlantılar https:// ile başlamalı.", "Links must start with https://.") };
    } catch {
      return { error: L("Bağlantılardan biri geçersiz.", "One of the links is invalid.") };
    }
  }
  return {
    fields: { gallery_urls: gallery, video_url: videoUrl || null, credits, extra_links: links },
    text: [
      credits.length ? `EKİP: ${credits.map((c) => `${c.name} (${c.role})`).join(", ")}` : "",
      links.length ? `BAĞLANTI ADLARI: ${links.map((l) => l.label).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

Deno.serve(
  withLang(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const db = adminClient();
    const userId = await getUserId(req, db);
    if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);

    let input: Record<string, unknown>;
    try {
      input = await req.json();
    } catch {
      return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
    }

    if (input.action === "publish") {
      // Üretici üyeliği: app_config.creator_paywall açıksa yalnızca aboneler paylaşabilir (kapalıyken herkes).
      const { data: canPublish } = await db.rpc("is_creator", { p_user: userId });
      if (canPublish === false) {
        return json(
          {
            error: L(
              "Eser paylaşmak için üretici üyeliği gerekiyor.",
              "Sharing a creation requires a creator membership.",
            ),
            needsMembership: true,
          },
          402,
        );
      }
      const limited = await rateLimited(db, userId, "creation", 10, 86400);
      if (limited) return limited;
      const kind = String(input.kind);
      const title = str(input.title, 120);
      const description = str(input.description, 2000);
      const body = str(input.body, 20000);
      const coverUrl = str(input.coverUrl, 500);
      const linkUrl = str(input.linkUrl, 500);
      // İsteğe bağlı çıkış tarihi (YYYY-AA-GG): gelecekteyse takvime düşer.
      const releaseDate = str(input.releaseDate, 10);
      if (releaseDate && (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate) || Number.isNaN(Date.parse(releaseDate))))
        return json({ error: L("Çıkış tarihi geçersiz.", "The release date is invalid.") }, 400);
      if (!KINDS.includes(kind)) return json({ error: L("Tür seç.", "Pick a type.") }, 400);
      if (title.length < 2) return json({ error: L("Bir başlık yaz.", "Write a title.") }, 400);
      if (description.length < 10)
        return json(
          {
            error: L(
              "Ne yaptığını biraz anlat (en az 10 karakter).",
              "Tell us a bit about what you made (at least 10 characters).",
            ),
          },
          400,
        );
      // Makale: bağlantı ya da metin yeter. Bağlantı yoksa metin makalenin kendisi olur: en az 100 karakter.
      if (kind === "article" && !linkUrl && body && body.length < 100)
        return json(
          {
            error: L(
              "Bağlantı vermeyeceksen makalenin metni en az 100 karakter olmalı.",
              "If you don't add a link, the article text must be at least 100 characters.",
            ),
          },
          400,
        );
      const textOnlyArticle = kind === "article" && !linkUrl && body.length >= 100;
      const linkError = textOnlyArticle ? null : creationLinkError(kind, linkUrl);
      if (linkError) return json({ error: linkError }, 400);
      const ownPrefix = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/creations/${userId}/`;
      if (coverUrl && !coverUrl.startsWith(ownPrefix))
        return json({ error: L("Görsel kullanılamaz.", "The image can't be used.") }, 400);
      const extras = parseExtras(input, ownPrefix);
      if ("error" in extras) return json({ error: extras.error }, 400);

      const verdict = await moderate(
        `BAŞLIK: ${title}\nAÇIKLAMA: ${description}\n${body ? `METİN: ${body}\n` : ""}${extras.text}`,
      );
      if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);

      const { data, error } = await db
        .from("creations")
        .insert({
          user_id: userId,
          kind,
          title,
          description,
          body: kind === "article" ? body : null,
          cover_url: coverUrl || null,
          link_url: linkUrl || null,
          has_spoiler: input.hasSpoiler === true,
          release_date: releaseDate || null,
          ...extras.fields,
        })
        .select("id")
        .single();
      if (error) {
        console.error(error);
        return json({ error: L("Paylaşılamadı.", "Couldn't share.") }, 500);
      }
      return json({ id: data.id });
    }

    // Kendi eserini düzenle: aynı kurallar ve dil denetimi; içerik kaydı ve takvim tetikleyiciyle güncellenir.
    if (input.action === "update") {
      const limited = await rateLimited(db, userId, "creation-edit", 30, 3600);
      if (limited) return limited;
      const id = String(input.id);
      if (!UUID_RE.test(id)) return json({ error: L("Geçersiz eser", "Invalid creation") }, 400);
      const { data: existing } = await db.from("creations").select("user_id").eq("id", id).maybeSingle();
      if (!existing || existing.user_id !== userId)
        return json({ error: L("Bu eseri düzenleyemezsin.", "You can't edit this creation.") }, 403);
      const kind = String(input.kind);
      const title = str(input.title, 120);
      const description = str(input.description, 2000);
      const body = str(input.body, 20000);
      const coverUrl = str(input.coverUrl, 500);
      const linkUrl = str(input.linkUrl, 500);
      const releaseDate = str(input.releaseDate, 10);
      if (!KINDS.includes(kind)) return json({ error: L("Tür seç.", "Pick a type.") }, 400);
      if (title.length < 2) return json({ error: L("Bir başlık yaz.", "Write a title.") }, 400);
      if (description.length < 10)
        return json(
          {
            error: L(
              "Ne yaptığını biraz anlat (en az 10 karakter).",
              "Tell us a bit about what you made (at least 10 characters).",
            ),
          },
          400,
        );
      // Makale: bağlantı ya da metin yeter. Bağlantı yoksa metin makalenin kendisi olur: en az 100 karakter.
      if (kind === "article" && !linkUrl && body && body.length < 100)
        return json(
          {
            error: L(
              "Bağlantı vermeyeceksen makalenin metni en az 100 karakter olmalı.",
              "If you don't add a link, the article text must be at least 100 characters.",
            ),
          },
          400,
        );
      const textOnlyArticle = kind === "article" && !linkUrl && body.length >= 100;
      const linkError = textOnlyArticle ? null : creationLinkError(kind, linkUrl);
      if (linkError) return json({ error: linkError }, 400);
      if (releaseDate && (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate) || Number.isNaN(Date.parse(releaseDate))))
        return json({ error: L("Çıkış tarihi geçersiz.", "The release date is invalid.") }, 400);
      const ownPrefix = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/creations/${userId}/`;
      if (coverUrl && !coverUrl.startsWith(ownPrefix))
        return json({ error: L("Görsel kullanılamaz.", "The image can't be used.") }, 400);
      const extras = parseExtras(input, ownPrefix);
      if ("error" in extras) return json({ error: extras.error }, 400);
      const verdict = await moderate(
        `BAŞLIK: ${title}\nAÇIKLAMA: ${description}\n${body ? `METİN: ${body}\n` : ""}${extras.text}`,
      );
      if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);
      const { error } = await db
        .from("creations")
        .update({
          kind,
          title,
          description,
          body: kind === "article" ? body : null,
          cover_url: coverUrl || null,
          link_url: linkUrl || null,
          has_spoiler: input.hasSpoiler === true,
          release_date: releaseDate || null,
          ...extras.fields,
        })
        .eq("id", id);
      if (error) {
        console.error(error);
        return json({ error: L("Kaydedilemedi.", "Couldn't save.") }, 500);
      }
      return json({ id });
    }

    // Eser güncellemesi: üretici kısa bir duyuru paylaşır; eseri kütüphanesine ekleyenlere ve beğenenlere bildirim.
    if (input.action === "postUpdate") {
      const limited = await rateLimited(db, userId, "creation-update", 10, 86400);
      if (limited) return limited;
      const creationId = String(input.creationId);
      if (!UUID_RE.test(creationId)) return json({ error: L("Geçersiz eser", "Invalid creation") }, 400);
      const { data: c } = await db
        .from("creations")
        .select("user_id, title, media_id")
        .eq("id", creationId)
        .maybeSingle();
      if (!c || c.user_id !== userId)
        return json(
          {
            error: L(
              "Yalnızca kendi eserine güncelleme ekleyebilirsin.",
              "You can only add updates to your own creation.",
            ),
          },
          403,
        );
      const body = str(input.body, 500);
      const linkUrl = str(input.linkUrl, 500);
      if (body.length < 2) return json({ error: L("Bir şey yaz.", "Write something.") }, 400);
      if (linkUrl && !linkUrl.startsWith("https://"))
        return json({ error: L("Bağlantı https:// ile başlamalı.", "The link must start with https://.") }, 400);
      const verdict = await moderate(`ESER GÜNCELLEMESİ: ${body}`);
      if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);
      const { data: row, error } = await db
        .from("creation_updates")
        .insert({ creation_id: creationId, user_id: userId, body, link_url: linkUrl || null })
        .select("id")
        .single();
      if (error) {
        console.error(error);
        return json({ error: L("Paylaşılamadı.", "Couldn't share.") }, 500);
      }
      // Bildirim: kütüphanesinde olanlar ve beğenenler (sahibi hariç, engelliler hariç).
      const [{ data: lib }, { data: likes }] = await Promise.all([
        c.media_id
          ? db.from("user_library").select("user_id").eq("media_id", c.media_id).limit(5000)
          : Promise.resolve({ data: [] as { user_id: string }[] }),
        db.from("creation_likes").select("user_id").eq("creation_id", creationId).limit(5000),
      ]);
      const ids = [...new Set([...(lib ?? []), ...(likes ?? [])].map((r) => r.user_id as string))].filter(
        (u) => u !== userId,
      );
      const { data: blocked } = ids.length
        ? await db.from("blocks").select("blocker_id, blocked_id").or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`)
        : { data: [] };
      const skip = new Set((blocked ?? []).flatMap((b) => [b.blocker_id as string, b.blocked_id as string]));
      const langs = await localesOf(db, ids);
      const rows = ids
        .filter((u) => !skip.has(u))
        .map((u) => ({
          user_id: u,
          actor_id: userId,
          kind: "creation",
          title: pick(langs.get(u) ?? "tr", `${c.title}: yeni güncelleme`, `${c.title}: new update`),
          body: body.slice(0, 180),
          url: `/creation/${creationId}`,
        }));
      for (let i = 0; i < rows.length; i += 500) await db.from("notifications").insert(rows.slice(i, i + 500));
      if (rows.length) await pokeSendPush(db);
      return json({ id: row.id, notified: rows.length });
    }

    // Kendi memenin yazısını / spoiler işaretini düzenle (dil denetimiyle).
    if (input.action === "updateMeme") {
      const limited = await rateLimited(db, userId, "creation-edit", 30, 3600);
      if (limited) return limited;
      const id = String(input.id);
      if (!UUID_RE.test(id)) return json({ error: L("Geçersiz paylaşım", "Invalid post") }, 400);
      const { data: existing } = await db
        .from("memes")
        .select("user_id, media_id, clip_youtube_id")
        .eq("id", id)
        .maybeSingle();
      if (!existing || existing.user_id !== userId)
        return json({ error: L("Bunu düzenleyemezsin.", "You can't edit this.") }, 403);
      // İçeriğe bağla / bağlantıyı kaldır (verilmezse değişmez). Sahne dublajı kendi içeriğine bağlı kalır.
      const link: { media_id?: string | null } = {};
      if (input.mediaId !== undefined) {
        const mediaId = input.mediaId === null ? null : String(input.mediaId);
        if (mediaId !== existing.media_id) {
          if (existing.clip_youtube_id)
            return json(
              {
                error: L(
                  "Sahne dublajının bağlı içeriği değiştirilemez.",
                  "The linked content of a scene dub can't be changed.",
                ),
              },
              400,
            );
          if (mediaId !== null) {
            if (!UUID_RE.test(mediaId)) return json({ error: L("Geçersiz içerik", "Invalid content") }, 400);
            const { data: m } = await db.from("media_items").select("id").eq("id", mediaId).maybeSingle();
            if (!m) return json({ error: L("İçerik bulunamadı", "Content not found") }, 404);
          }
          link.media_id = mediaId;
        }
      }
      const topText = str(input.topText, 120);
      const bottomText = str(input.bottomText, 120);
      const verdict = await moderate(`${topText}\n${bottomText}`);
      if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);
      const { error } = await db
        .from("memes")
        .update({
          top_text: topText || null,
          bottom_text: bottomText || null,
          has_spoiler: input.hasSpoiler === true,
          ...link,
        })
        .eq("id", id);
      if (error) {
        console.error(error);
        return json({ error: L("Kaydedilemedi.", "Couldn't save.") }, 500);
      }
      return json({ id });
    }

    // Akıştan gönderi: serbest metin, isteğe bağlı bir içeriğe bağlı, spoiler işaretli olabilir.
    if (input.action === "post") {
      const limited = await rateLimited(db, userId, "post", 20, 86400);
      if (limited) return limited;
      const body = str(input.body, 1000);
      if (body.length < 2) return json({ error: L("Bir şey yaz.", "Write something.") }, 400);
      let mediaId: string | null = null;
      if (input.mediaId) {
        mediaId = String(input.mediaId);
        if (!UUID_RE.test(mediaId)) return json({ error: L("Geçersiz içerik", "Invalid content") }, 400);
        const { data: m } = await db.from("media_items").select("id").eq("id", mediaId).maybeSingle();
        if (!m) return json({ error: L("İçerik bulunamadı", "Content not found") }, 404);
      }
      const verdict = await moderate(`GÖNDERİ: ${body}`);
      if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);
      const { data, error } = await db
        .from("posts")
        .insert({
          user_id: userId,
          body,
          media_id: mediaId,
          has_spoiler: input.hasSpoiler === true,
          followers_only: input.followersOnly === true,
        })
        .select("id")
        .single();
      if (error) {
        console.error(error);
        return json({ error: L("Paylaşılamadı.", "Couldn't share.") }, 500);
      }
      return json({ id: data.id });
    }

    // Anket: soru ve 2-6 içerik; sohbete (groupId / recommendationId) ya da akışa gönderi olarak.
    if (input.action === "poll") {
      const poll = parsePoll(input);
      if ("error" in poll) return json({ error: poll.error }, 400);
      const limited = await rateLimited(db, userId, "poll", 20, 86400);
      if (limited) return limited;
      const verdict = await moderate(`ANKET SORUSU: ${poll.question}`);
      if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);
      const { data, error } = await db.rpc("create_poll", {
        p_user: userId,
        p_body: poll.question,
        p_media: poll.mediaIds,
        p_hours: poll.hours,
        p_group: poll.groupId,
        p_followers_only: poll.followersOnly,
        p_recommendation: poll.recommendationId,
      });
      if (error) {
        if (error.message === "poll_group")
          return json({ error: L("Bu sohbete erişimin yok.", "You don't have access to this chat.") }, 403);
        console.error(error);
        return json({ error: L("Anket açılamadı.", "Couldn't start the poll.") }, 500);
      }
      return json(data);
    }

    if (input.action === "comment") {
      const limited = await rateLimited(db, userId, "comment", 30, 600);
      if (limited) return limited;
      const targetType = String(input.targetType);
      const targetId = String(input.targetId);
      const body = str(input.body, 2000);
      if (!["creation", "meme", "library", "post", "episode"].includes(targetType) || !UUID_RE.test(targetId))
        return json({ error: L("Geçersiz hedef", "Invalid target") }, 400);
      const attach = parseAttachment(input);
      if (!attach) return json({ error: L("Bu GIF kullanılamaz.", "This GIF can't be used.") }, 400);
      if (!body && !attach.gif && !attach.memeId)
        return json({ error: L("Bir şey yaz.", "Write something.") }, 400);
      // Cevap: aynı gönderideki bir ana yoruma (cevaba cevap yok).
      const parentId = input.parentId ? String(input.parentId) : null;
      if (parentId) {
        if (!UUID_RE.test(parentId)) return json({ error: L("Geçersiz yorum", "Invalid comment") }, 400);
        const { data: parent } = await db
          .from("comments")
          .select("target_type, target_id, parent_id, user_id")
          .eq("id", parentId)
          .maybeSingle();
        if (!parent || parent.parent_id || parent.target_type !== targetType || parent.target_id !== targetId)
          return json({ error: L("Bu yoruma cevap verilemez.", "You can't reply to this comment.") }, 400);
        const { data: pBlocked } = await db
          .from("blocks")
          .select("blocker_id")
          .or(
            `and(blocker_id.eq.${userId},blocked_id.eq.${parent.user_id}),and(blocker_id.eq.${parent.user_id},blocked_id.eq.${userId})`,
          )
          .limit(1);
        if (pBlocked?.length)
          return json(
            { error: L("Bu kişiyle etkileşimin kapalı.", "Interaction with this person is turned off.") },
            403,
          );
      }

      // Bölüm sohbetinin sahibi yok; ilk yorumda açılır.
      const episode = targetType === "episode" ? parseEpisodeTarget(input.episode) : null;
      if (targetType === "episode") {
        const { data: media } = episode
          ? await db.from("media_items").select("type").eq("id", episode.media_id).maybeSingle()
          : { data: null };
        const { data: threadId } = episode
          ? await db.rpc("episode_thread_id", {
              p_media: episode.media_id,
              p_season: episode.season,
              p_episode: episode.episode,
            })
          : { data: null };
        if (!episode || !["tv", "anime"].includes(media?.type) || threadId !== targetId)
          return json({ error: L("Geçersiz hedef", "Invalid target") }, 400);
      } else {
        // Hedef var mı ve sahibiyle aranızda engel yok mu?
        const { data: target } = await db
          .from(
            targetType === "creation"
              ? "creations"
              : targetType === "library"
                ? "user_library"
                : targetType === "post"
                  ? "posts"
                  : "memes",
          )
          .select("user_id")
          .eq("id", targetId)
          .maybeSingle();
        if (!target) return json({ error: L("Bulunamadı", "Not found") }, 404);
        const { data: blocked } = await db
          .from("blocks")
          .select("blocker_id")
          .or(
            `and(blocker_id.eq.${userId},blocked_id.eq.${target.user_id}),and(blocker_id.eq.${target.user_id},blocked_id.eq.${userId})`,
          )
          .limit(1);
        if (blocked?.length)
          return json({ error: L("Bu kişiyle etkileşimin kapalı.", "Interaction with this person is turned off.") }, 403);
        // Sahibinin yorum izni ("takipçilerim") ve kilitli gönderiyi görebilme.
        const { data: allowed } = await db.rpc("comment_allowed", { p_commenter: userId, p_owner: target.user_id });
        if (allowed !== true)
          return json(
            {
              error: L("Yalnızca takipçileri yorum yazabilir.", "Only their followers can comment."),
              code: "followers_only",
            },
            403,
          );
        if (targetType === "post" && target.user_id !== userId) {
          const { data: post } = await db.from("posts").select("followers_only").eq("id", targetId).maybeSingle();
          if (post?.followers_only) {
            const { data: f } = await db
              .from("follows")
              .select("follower_id")
              .eq("follower_id", userId)
              .eq("following_id", target.user_id)
              .maybeSingle();
            if (!f) return json({ error: L("Bulunamadı", "Not found") }, 404);
          }
        }
      }

      // GIF'ler KLIPY'nin süzgecinden, anlıklar paylaşılırken denetimden geçti; burada yalnızca yazı denetlenir.
      if (body) {
        const verdict = await moderate(body);
        if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);
      }

      if (episode) {
        const { error: tErr } = await db
          .from("episode_threads")
          .upsert({ id: targetId, ...episode }, { onConflict: "id", ignoreDuplicates: true });
        if (tErr) throw tErr;
      }
      const { data, error } = await db
        .from("comments")
        .insert({
          target_type: targetType,
          target_id: targetId,
          user_id: userId,
          body,
          is_critique:
            !!body && !parentId && (targetType === "creation" || targetType === "meme") && input.isCritique === true,
          parent_id: parentId,
          gif: attach.gif,
          meme_id: attach.memeId,
        })
        .select("id, created_at")
        .single();
      if (error) {
        if (error.message === "Bu paylaşım kullanılamaz")
          return json({ error: L("Bu paylaşım artık kullanılamıyor.", "This post is no longer available.") }, 400);
        console.error(error);
        return json({ error: L("Gönderilemedi.", "Couldn't send.") }, 500);
      }
      return json({ id: data.id, createdAt: data.created_at });
    }

    return json({ error: L("Bilinmeyen işlem", "Unknown action") }, 400);
  }),
);
