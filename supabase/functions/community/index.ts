// Sizden gelenler: eser paylaşma ve yorum / eleştiri yazma. Metinler yayından önce dil denetiminden geçer
// (_shared/moderation.ts); tablolara yalnızca bu fonksiyon yazar.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { creationLinkError } from "../_shared/creation-link.ts";
import { moderate } from "../_shared/moderation.ts";

const KINDS = ["article", "book", "film", "series", "animation", "game", "music"];
const UUID_RE = /^[0-9a-f-]{36}$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: "Giriş gerekli" }, 401);

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }

  if (input.action === "publish") {
    // Üretici üyeliği: app_config.creator_paywall açıksa yalnızca aboneler paylaşabilir (kapalıyken herkes).
    const { data: canPublish } = await db.rpc("is_creator", { p_user: userId });
    if (canPublish === false) {
      return json({ error: "Eser paylaşmak için üretici üyeliği gerekiyor.", needsMembership: true }, 402);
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
      return json({ error: "Çıkış tarihi geçersiz." }, 400);
    if (!KINDS.includes(kind)) return json({ error: "Tür seç." }, 400);
    if (title.length < 2) return json({ error: "Bir başlık yaz." }, 400);
    if (description.length < 10) return json({ error: "Ne yaptığını biraz anlat (en az 10 karakter)." }, 400);
    // Makale: bağlantı ya da metin yeter. Bağlantı yoksa metin makalenin kendisi olur: en az 100 karakter.
    if (kind === "article" && !linkUrl && body && body.length < 100)
      return json({ error: "Bağlantı vermeyeceksen makalenin metni en az 100 karakter olmalı." }, 400);
    const textOnlyArticle = kind === "article" && !linkUrl && body.length >= 100;
    const linkError = textOnlyArticle ? null : creationLinkError(kind, linkUrl);
    if (linkError) return json({ error: linkError }, 400);
    const ownPrefix = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/creations/${userId}/`;
    if (coverUrl && !coverUrl.startsWith(ownPrefix)) return json({ error: "Görsel kullanılamaz." }, 400);

    const verdict = await moderate(`BAŞLIK: ${title}\nAÇIKLAMA: ${description}\n${body ? `METİN: ${body}` : ""}`);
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
      })
      .select("id")
      .single();
    if (error) {
      console.error(error);
      return json({ error: "Paylaşılamadı." }, 500);
    }
    return json({ id: data.id });
  }

  // Kendi eserini düzenle: aynı kurallar ve dil denetimi; içerik kaydı ve takvim tetikleyiciyle güncellenir.
  if (input.action === "update") {
    const limited = await rateLimited(db, userId, "creation-edit", 30, 3600);
    if (limited) return limited;
    const id = String(input.id);
    if (!UUID_RE.test(id)) return json({ error: "Geçersiz eser" }, 400);
    const { data: existing } = await db.from("creations").select("user_id").eq("id", id).maybeSingle();
    if (!existing || existing.user_id !== userId) return json({ error: "Bu eseri düzenleyemezsin." }, 403);
    const kind = String(input.kind);
    const title = str(input.title, 120);
    const description = str(input.description, 2000);
    const body = str(input.body, 20000);
    const coverUrl = str(input.coverUrl, 500);
    const linkUrl = str(input.linkUrl, 500);
    const releaseDate = str(input.releaseDate, 10);
    if (!KINDS.includes(kind)) return json({ error: "Tür seç." }, 400);
    if (title.length < 2) return json({ error: "Bir başlık yaz." }, 400);
    if (description.length < 10) return json({ error: "Ne yaptığını biraz anlat (en az 10 karakter)." }, 400);
    // Makale: bağlantı ya da metin yeter. Bağlantı yoksa metin makalenin kendisi olur: en az 100 karakter.
    if (kind === "article" && !linkUrl && body && body.length < 100)
      return json({ error: "Bağlantı vermeyeceksen makalenin metni en az 100 karakter olmalı." }, 400);
    const textOnlyArticle = kind === "article" && !linkUrl && body.length >= 100;
    const linkError = textOnlyArticle ? null : creationLinkError(kind, linkUrl);
    if (linkError) return json({ error: linkError }, 400);
    if (releaseDate && (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate) || Number.isNaN(Date.parse(releaseDate))))
      return json({ error: "Çıkış tarihi geçersiz." }, 400);
    const ownPrefix = `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/creations/${userId}/`;
    if (coverUrl && !coverUrl.startsWith(ownPrefix)) return json({ error: "Görsel kullanılamaz." }, 400);
    const verdict = await moderate(`BAŞLIK: ${title}\nAÇIKLAMA: ${description}\n${body ? `METİN: ${body}` : ""}`);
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
      })
      .eq("id", id);
    if (error) {
      console.error(error);
      return json({ error: "Kaydedilemedi." }, 500);
    }
    return json({ id });
  }

  // Kendi memenin yazısını / spoiler işaretini düzenle (dil denetimiyle).
  if (input.action === "updateMeme") {
    const limited = await rateLimited(db, userId, "creation-edit", 30, 3600);
    if (limited) return limited;
    const id = String(input.id);
    if (!UUID_RE.test(id)) return json({ error: "Geçersiz paylaşım" }, 400);
    const { data: existing } = await db
      .from("memes")
      .select("user_id, media_id, clip_youtube_id")
      .eq("id", id)
      .maybeSingle();
    if (!existing || existing.user_id !== userId) return json({ error: "Bunu düzenleyemezsin." }, 403);
    // İçeriğe bağla / bağlantıyı kaldır (verilmezse değişmez). Sahne dublajı kendi içeriğine bağlı kalır.
    const link: { media_id?: string | null } = {};
    if (input.mediaId !== undefined) {
      const mediaId = input.mediaId === null ? null : String(input.mediaId);
      if (mediaId !== existing.media_id) {
        if (existing.clip_youtube_id) return json({ error: "Sahne dublajının bağlı içeriği değiştirilemez." }, 400);
        if (mediaId !== null) {
          if (!UUID_RE.test(mediaId)) return json({ error: "Geçersiz içerik" }, 400);
          const { data: m } = await db.from("media_items").select("id").eq("id", mediaId).maybeSingle();
          if (!m) return json({ error: "İçerik bulunamadı" }, 404);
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
      return json({ error: "Kaydedilemedi." }, 500);
    }
    return json({ id });
  }

  if (input.action === "comment") {
    const limited = await rateLimited(db, userId, "comment", 30, 600);
    if (limited) return limited;
    const targetType = String(input.targetType);
    const targetId = String(input.targetId);
    const body = str(input.body, 2000);
    if (!["creation", "meme"].includes(targetType) || !UUID_RE.test(targetId))
      return json({ error: "Geçersiz hedef" }, 400);
    if (!body) return json({ error: "Bir şey yaz." }, 400);

    // Hedef var mı ve sahibiyle aranızda engel yok mu?
    const { data: target } = await db
      .from(targetType === "creation" ? "creations" : "memes")
      .select("user_id")
      .eq("id", targetId)
      .maybeSingle();
    if (!target) return json({ error: "Bulunamadı" }, 404);
    const { data: blocked } = await db
      .from("blocks")
      .select("blocker_id")
      .or(
        `and(blocker_id.eq.${userId},blocked_id.eq.${target.user_id}),and(blocker_id.eq.${target.user_id},blocked_id.eq.${userId})`,
      )
      .limit(1);
    if (blocked?.length) return json({ error: "Bu kişiyle etkileşimin kapalı." }, 403);

    const verdict = await moderate(body);
    if (!verdict.allowed) return json({ error: verdict.reason, moderated: true }, 422);

    const { data, error } = await db
      .from("comments")
      .insert({
        target_type: targetType,
        target_id: targetId,
        user_id: userId,
        body,
        is_critique: input.isCritique === true,
      })
      .select("id, created_at")
      .single();
    if (error) {
      console.error(error);
      return json({ error: "Gönderilemedi." }, 500);
    }
    return json({ id: data.id, createdAt: data.created_at });
  }

  return json({ error: "Bilinmeyen işlem" }, 400);
});
