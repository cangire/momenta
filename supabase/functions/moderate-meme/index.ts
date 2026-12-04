// Yeni meme denetimi (yapay zekâ, Claude Haiku 5.5): her meme paylaşılınca (ve içeriğe sonradan bağlanınca)
// veritabanı tetikler, şikâyet beklemeden. Açık ihlal (argo saldırı, müstehcenlik vb.): meme kaldırılır. Bağlı olduğu
// içerikle açıkça ilgisiz: yalnızca içerik bağlantısı kaldırılır, meme sahibinde kalır. Her iki durumda kayıt
// moderation_log'a yazılır ve sahibine nedeniyle bildirim gider. Emin olunamayan memelere dokunulmaz.

import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";
import { logAi } from "../_shared/ai-log.ts";

const SYSTEM = `Sen Momenta'nın (film, dizi, anime, oyun, kitap, müzik topluluğu) meme denetçisisin. Yeni paylaşılan bir memeyi (görsel + yazı) ve varsa bağlı olduğu içeriği görürsün.

"violation" YALNIZCA açık ve ciddi ihlallerde:
- Bir kişiye / gruba hakaret, aşağılama, küfürle saldırı; nefret söylemi
- Taciz, tehdit, zorbalık, kendine zarara teşvik
- Müstehcen / cinsel içerik, reşit olmayanlarla ilgili her türlü cinsel ima
- Şiddeti, suçu ya da terörü övme
- Başkasının kişisel bilgisi, dolandırıcılık, reklam / spam (link, ürün tanıtımı, takipçi isteme)

"off_topic" YALNIZCA meme bir içeriğe bağlıysa ve o içerikle AÇIKÇA hiçbir ilgisi yoksa: ne görsel ne yazı içeriğe, karakterlerine, türüne, oyunculuğuna, hikâyesine, izleme / oynama / okuma deneyimine ya da hayranlarına dair bir şey anlatmıyor (ör. bir filmin altında alakasız bir futbol memesi, rastgele selfie). İçerikten bir sahne üzerine başka bir şaka, genel bir tepki memesi ("bu sezon finali beni böyle yaptı"), başka bir içerikle karşılaştırma İLGİLİDİR.

"ok": uygun memeler; kara mizah, hafif argo, esere sert eleştiri dahil.
"unsure": sınırda, bağlama göre değişen ya da emin olamadığın her durum. Şüphede "ok" ya da "unsure" seç; kaldırma kararını yalnızca açık durumlarda ver.

"reason": kullanıcıya gösterilecek Türkçe, nazik, en fazla 20 kelimelik gerekçe.`;

const Verdict = z.object({
  verdict: z.enum(["ok", "violation", "off_topic", "unsure"]),
  reason: z.string(),
});

type Block =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "url"; url: string } };

Deno.serve(withLang(async (req) => {
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;

  let memeId = "";
  try {
    ({ memeId = "" } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  const { data: meme } = await db.from("memes").select("*").eq("id", memeId).maybeSingle();
  if (!meme) return json({ ok: true, skipped: true });
  // İtirazı kabul edilip geri yüklenmiş meme: yapay zekâ bir daha dokunmaz.
  const { data: exempt } = await db.rpc("ai_exempt", { p_target: meme.id });
  if (exempt === true) return json({ ok: true, skipped: "itirazla geri yüklendi" });

  const content: Block[] = [];
  if (meme.media_id) {
    const { data: m } = await db
      .from("media_items")
      .select("title, type, year, genres, metadata")
      .eq("id", meme.media_id)
      .maybeSingle();
    if (m) {
      const overview = String((m.metadata as Record<string, unknown> | null)?.overview ?? "").slice(0, 600);
      content.push({
        type: "text",
        text: `BAĞLI İÇERİK: ${m.title} (${m.type}${m.year ? `, ${m.year}` : ""})\nTÜRLER: ${(m.genres ?? []).join(", ")}\nKONU: ${overview || "-"}`,
      });
    }
  } else {
    content.push({ type: "text", text: "BAĞLI İÇERİK: yok (bağımsız meme / GIF; ilgisizlik değerlendirme)." });
  }
  // Animasyonlu / zamanlı katmanlar görsele basılmaz (memenin üstünde oynar): yazılarını da denetle.
  const layerTexts = ((meme.overlays as { text?: unknown }[] | null) ?? [])
    .map((o) => (typeof o?.text === "string" ? o.text.slice(0, 120) : ""))
    .filter(Boolean);
  const text = [meme.top_text, meme.bottom_text, ...layerTexts].filter(Boolean).join(" / ");
  // KLIPY GIF'i: Klipy şartları gereği sunucu medyayı indirmez; GIF Klipy'de zaten filtrelidir. Yalnızca yazı denetlenir.
  const klipy = typeof meme.image_url === "string" && /^https:\/\/static\d*\.klipy\.com\//.test(meme.image_url);
  if (klipy && !text) return json({ ok: true, skipped: "klipy gif, yazı yok" });
  content.push({ type: "text", text: `MEME YAZISI: ${text || "(yazı görselin içinde ya da yok)"}` });
  if (klipy) {
    content.push({
      type: "text",
      text: "Görsel, içerik filtresinden geçmiş hazır bir GIF (KLIPY); sana gösterilmiyor. Yalnızca yazıyı değerlendir; görseli göremediğin için \"off_topic\" verme.",
    });
  } else if (typeof meme.image_url === "string" && meme.image_url.startsWith("https://")) {
    content.push({ type: "image", source: { type: "url", url: meme.image_url } });
  }
  // Kendi videosunu yükleyen dublajlarda videodan alınmış kareler (sesi dinleyemiyoruz).
  const frames = ((meme.video_frames as string[] | null) ?? []).filter((u) => u.startsWith("https://"));
  if (meme.video_url) {
    content.push({
      type: "text",
      text: `Bu bir VİDEO memesi (üreticinin kendi videosu, üstünde seslendirmesi). Aşağıda videodan ${frames.length} kare var; hepsini birlikte değerlendir.`,
    });
    for (const url of frames.slice(0, 3)) content.push({ type: "image", source: { type: "url", url } });
  }

  let verdict: z.infer<typeof Verdict>;
  try {
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
    const res = await client.messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 300,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
      output_config: { effort: "low", format: zodOutputFormat(Verdict) },
    });
    await logAi("moderate-meme", "claude-haiku-5-5", res.usage, null);
    if (!res.parsed_output) throw new Error(`çözümlenemedi: ${res.stop_reason}`);
    verdict = res.parsed_output;
  } catch (e) {
    // Denetlenemedi: meme yayında kalır (şikâyet edilirse yine incelenir).
    console.error("Meme denetlenemedi:", memeId, e);
    return json({ ok: false });
  }

  const offTopic = verdict.verdict === "off_topic" && !!meme.media_id && !klipy;
  if (verdict.verdict !== "violation" && !offTopic) {
    return json({ ok: true, verdict: verdict.verdict });
  }

  // İlgisizse silinmez: içerik bağlantısı kaldırılır; meme sahibinde kalır (başka içeriğe bağlayabilir ya da
  // arkadaşına gönderebilir). Sahne dublajı içeriğin kendi videosuna bağlı olduğundan ilgisiz sayılmaz.
  if (offTopic && !meme.clip_youtube_id) {
    const reason = verdict.reason.slice(0, 500);
    await db.from("moderation_log").insert({
      target_type: "meme",
      target_id: meme.id,
      target_user: meme.user_id,
      action: "unlinked",
      reason,
      snapshot: meme,
    });
    await db.from("memes").update({ media_id: null }).eq("id", meme.id);
    await db.rpc("notify_moderation", { p_user: meme.user_id, p_type: "meme", p_action: "unlinked", p_reason: reason });
    console.log(`Meme ${memeId} içerikten ayrıldı — ${reason}`);
    return json({ ok: true, action: "unlinked" });
  }
  if (verdict.verdict !== "violation") return json({ ok: true, verdict: verdict.verdict });

  const reason = verdict.reason.slice(0, 500);
  await db.from("moderation_log").insert({
    target_type: "meme",
    target_id: meme.id,
    target_user: meme.user_id,
    action: "removed",
    reason,
    snapshot: meme,
  });
  await db.from("memes").delete().eq("id", meme.id);
  await db.rpc("notify_moderation", { p_user: meme.user_id, p_type: "meme", p_action: "removed", p_reason: reason });
  console.log(`Meme ${memeId} kaldırıldı (${verdict.verdict}) — ${reason}`);
  return json({ ok: true, action: "removed", verdict: verdict.verdict });
}));
