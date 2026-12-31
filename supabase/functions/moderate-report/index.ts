// Şikâyet incelemesi (yapay zekâ, Claude Haiku 5.5): şikâyet gelince veritabanı tetikler (gizli başlıkla).
// - Açık ihlal (hakaret, nefret, taciz, müstehcenlik, şiddet övgüsü, kişisel bilgi, spam): içerik kaldırılır,
//   kopyası moderation_log'a yazılır, aynı hedefin açık şikâyetleri kapanır.
// - Spoiler şikâyeti ve gerçekten spoiler: içerik silinmez, spoiler olarak işaretlenir.
// - Uygun ya da emin değilse: şikâyet yönetici kuyruğunda yapay zekânın notuyla bekler.
// - Kullanıcı ve mesaj şikâyetlerinde otomatik işlem yok; yalnızca değerlendirme notu (karar yöneticinin).

import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";
import { logAi } from "../_shared/ai-log.ts";

const SYSTEM = `Sen Momenta'nın (film, dizi, oyun, kitap topluluğu) içerik denetçisisin. Bir kullanıcının şikâyet ettiği içeriği ve şikâyet nedenini değerlendirirsin.

"violation" YALNIZCA açık ve ciddi ihlallerde:
- Bir kişiye / gruba hakaret, aşağılama, küfürle saldırı; nefret söylemi (din, etnik köken, cinsiyet, cinsel yönelim, engellilik…)
- Taciz, tehdit, zorbalık, kendine zarara teşvik
- Müstehcen / cinsel içerik (görselde de), reşit olmayanlarla ilgili her türlü cinsel ima
- Şiddeti, suçu ya da terörü övme
- Başkasının kişisel bilgisi (telefon, adres, kimlik), dolandırıcılık, spam / reklam
"ok": esere yönelik sert eleştiri, hafif argo, karanlık konuları anlatma, zevk farkı, alakasız ama zararsız içerik.
"unsure": bağlama göre değişen, sınırda ya da emin olamadığın durumlar (yönetici bakacak).

"spoiler": metin ya da görsel bir eserin önemli olay örgüsü sürprizini (ölüm, son, katil, büyük dönüş) açıkça veriyorsa true.

"reason": yöneticiye Türkçe, en fazla 25 kelimelik gerekçe; ihlalse hangi kısmın sorunlu olduğunu söyle.`;

const Verdict = z.object({
  verdict: z.enum(["violation", "ok", "unsure"]),
  spoiler: z.boolean(),
  reason: z.string(),
});

const TABLE: Record<string, string> = {
  review: "reviews",
  reply: "review_replies",
  comment: "comments",
  meme: "memes",
  creation: "creations",
  post: "posts",
  poll: "polls",
};
/** Spoiler olarak işaretlenebilen tablolar. */
const SPOILER_OK = new Set(["review", "reply", "meme", "creation", "post"]);

type Block =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "url"; url: string } };

Deno.serve(withLang(async (req) => {
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;

  let reportId = "";
  try {
    ({ reportId = "" } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  const { data: report } = await db.from("reports").select("*").eq("id", reportId).maybeSingle();
  if (!report || report.resolved_at) return json({ ok: true, skipped: true });

  const setReport = (fields: Record<string, unknown>) =>
    db.from("reports").update({ ...fields, ai_checked_at: new Date().toISOString() }).eq("id", reportId);

  // 1) Şikâyet edilen içerik
  const content: Block[] = [];
  let target: Record<string, unknown> | null = null;
  const t = report.target_type as string;
  if (t === "user") {
    const { data: p } = await db
      .from("profiles")
      .select("username, display_name, avatar_url")
      .eq("id", report.target_id)
      .maybeSingle();
    if (!p) {
      await setReport({ ai_status: "ok", ai_reason: "Kullanıcı artık yok." });
      return json({ ok: true });
    }
    const [{ data: rv }, { data: cm }, { data: mm }] = await Promise.all([
      db.from("reviews").select("body").eq("user_id", report.target_id).order("created_at", { ascending: false }).limit(8),
      db.from("comments").select("body").eq("user_id", report.target_id).neq("body", "").order("created_at", { ascending: false }).limit(8),
      db.from("memes").select("top_text, bottom_text").eq("user_id", report.target_id).order("created_at", { ascending: false }).limit(5),
    ]);
    content.push({
      type: "text",
      text:
        `KULLANICI: @${p.username} (${p.display_name ?? "-"})\n` +
        `SON YORUMLARI:\n${[...(rv ?? []), ...(cm ?? [])].map((r) => `- ${r.body}`).join("\n") || "-"}\n` +
        `MEME YAZILARI:\n${(mm ?? []).map((m) => `- ${[m.top_text, m.bottom_text].filter(Boolean).join(" / ")}`).join("\n") || "-"}`,
    });
    if (p.avatar_url) content.push({ type: "image", source: { type: "url", url: p.avatar_url } });
  } else if (t === "group_photo") {
    const { data: m } = await db.from("reported_messages").select("snapshot").eq("report_id", reportId).maybeSingle();
    // Dosya herkese açık değil: yalnızca bu inceleme için kısa süreli bağlantı.
    const path = m?.snapshot?.photo_path;
    const { data: signed } = path ? await db.storage.from("group-photos").createSignedUrl(path, 600) : { data: null };
    if (!signed?.signedUrl) {
      await setReport({ ai_status: "ok", ai_reason: "Fotoğraf artık yok (değiştirilmiş ya da kaldırılmış)." });
      return json({ ok: true });
    }
    content.push({ type: "text", text: `İÇERİK TÜRÜ: grup fotoğrafı\nGRUP ADI: ${m!.snapshot.group ?? "-"}` });
    content.push({ type: "image", source: { type: "url", url: signed.signedUrl } });
  } else if (t === "message" || t === "group_message") {
    // Yalnızca şikâyet edilen mesajın kopyası; sohbetin geri kalanı okunmaz.
    const { data: m } = await db.from("reported_messages").select("snapshot").eq("report_id", reportId).maybeSingle();
    if (!m) {
      await setReport({ ai_status: "error", ai_reason: "Mesajın kopyası yok." });
      return json({ ok: true });
    }
    const s = m.snapshot;
    content.push({
      type: "text",
      text:
        `İÇERİK TÜRÜ: ${t === "message" ? "özel mesaj" : "grup mesajı"}\nMETİN: ${s.body || "-"}` +
        (s.poll ? `\nANKET: ${s.poll}` : "") +
        (s.media?.title ? `\nEKLİ ESER: ${s.media.title}` : "") +
        (s.gif ? `\nEKLİ KLIPY GIF'İ: ${s.gif.slug || "-"}` : "") +
        (s.meme ? `\nEKLİ MEME YAZISI: ${[s.meme.topText, s.meme.bottomText].filter(Boolean).join(" / ") || "(yazısız)"}` : ""),
    });
    const img = s.meme?.imageUrl;
    if (typeof img === "string" && /^https:\/\//.test(img) && !/^https:\/\/static\d*\.klipy\.com\//.test(img))
      content.push({ type: "image", source: { type: "url", url: img } });
  } else {
    const table = TABLE[t];
    if (!table) return json({ ok: true, skipped: "tür" });
    const { data } = await db.from(table).select("*").eq("id", report.target_id).maybeSingle();
    if (!data) {
      await setReport({ ai_status: "ok", ai_reason: "İçerik zaten kaldırılmış.", resolved_at: new Date().toISOString() });
      return json({ ok: true });
    }
    target = data;
    const text =
      t === "meme"
        ? `MEME YAZISI: ${[data.top_text, data.bottom_text].filter(Boolean).join(" / ") || "(yazısız)"}`
        : t === "creation"
          ? `BAŞLIK: ${data.title}\nAÇIKLAMA: ${data.description}\n${data.body ? `METİN: ${String(data.body).slice(0, 4000)}` : ""}`
          : `METİN: ${data.body}`;
    content.push({ type: "text", text: `İÇERİK TÜRÜ: ${t}\n${text}` });
    // Yoruma eklenen GIF / anlık. KLIPY görseli sunucudan indirilmez (şartlar); yalnızca adı yazılır.
    if (t === "comment" && data.gif) content.push({ type: "text", text: `EKLİ KLIPY GIF'İ: ${data.gif.slug || "-"}` });
    if (t === "comment" && data.meme_id) {
      const { data: m } = await db.from("memes").select("image_url, top_text, bottom_text").eq("id", data.meme_id).maybeSingle();
      if (m) {
        content.push({ type: "text", text: `EKLİ MEME YAZISI: ${[m.top_text, m.bottom_text].filter(Boolean).join(" / ") || "(yazısız)"}` });
        if (/^https:\/\//.test(m.image_url) && !/^https:\/\/static\d*\.klipy\.com\//.test(m.image_url))
          content.push({ type: "image", source: { type: "url", url: m.image_url } });
      }
    }
    const img = t === "meme" ? data.image_url : t === "creation" ? data.cover_url : null;
    if (typeof img === "string" && img.startsWith("https://")) content.push({ type: "image", source: { type: "url", url: img } });
  }
  content.push({ type: "text", text: `ŞİKÂYET NEDENİ: ${report.reason}` });

  // 2) Yapay zekâ değerlendirmesi
  let verdict: z.infer<typeof Verdict>;
  try {
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
    const res = await client.messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 400,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
      output_config: { effort: "low", format: zodOutputFormat(Verdict) },
    });
    await logAi("moderate-report", "claude-haiku-5-5", res.usage, null);
    if (!res.parsed_output) throw new Error(`çözümlenemedi: ${res.stop_reason}`);
    verdict = res.parsed_output;
  } catch (e) {
    console.error("Şikâyet incelenemedi:", e);
    await setReport({ ai_status: "error", ai_reason: "Otomatik inceleme yapılamadı; elle bakılmalı." });
    return json({ ok: false });
  }
  const reason = verdict.reason.slice(0, 500);

  // 3) Karar
  if (t === "user" || !target) {
    await setReport({ ai_status: verdict.verdict, ai_reason: reason, auto_action: "none" });
    return json({ ok: true, verdict: verdict.verdict });
  }

  // İtirazı kabul edilip geri yüklenmiş içerik: yapay zekâ işlem yapmaz, şikâyet yöneticiye kalır.
  if (verdict.verdict === "violation" || verdict.spoiler) {
    const { data: exempt } = await db.rpc("ai_exempt", { p_target: report.target_id });
    if (exempt === true) {
      await setReport({
        ai_status: verdict.verdict,
        ai_reason: `${reason} (İtirazla geri yüklenmiş içerik: otomatik işlem yapılmadı, yönetici karar verecek.)`.slice(0, 500),
        auto_action: "none",
      });
      return json({ ok: true, skipped: "itirazla geri yüklendi" });
    }
  }

  const now = new Date().toISOString();
  const closeAll = (action: "removed" | "spoiler") =>
    db
      .from("reports")
      .update({ resolved_at: now, ai_status: "violation", ai_reason: reason, ai_checked_at: now, auto_action: action })
      .eq("target_id", report.target_id)
      .is("resolved_at", null);

  if (verdict.verdict === "violation") {
    await db.from("moderation_log").insert({
      report_id: reportId,
      target_type: t,
      target_id: report.target_id,
      target_user: target.user_id ?? null,
      action: "removed",
      reason,
      snapshot: target,
    });
    await db.from(TABLE[t]).delete().eq("id", report.target_id);
    await closeAll("removed");
    if (target.user_id) {
      await db.rpc("notify_moderation", { p_user: target.user_id, p_type: t, p_action: "removed", p_reason: reason });
    }
    console.log(`Şikâyet ${reportId}: ${t} kaldırıldı — ${reason}`);
    return json({ ok: true, action: "removed" });
  }

  if (verdict.spoiler && /spoiler/i.test(report.reason) && SPOILER_OK.has(t) && !target.has_spoiler) {
    await db.from("moderation_log").insert({
      report_id: reportId,
      target_type: t,
      target_id: report.target_id,
      target_user: target.user_id ?? null,
      action: "spoiler",
      reason,
      snapshot: target,
    });
    await db.from(TABLE[t]).update({ has_spoiler: true }).eq("id", report.target_id);
    await closeAll("spoiler");
    if (target.user_id) {
      await db.rpc("notify_moderation", { p_user: target.user_id, p_type: t, p_action: "spoiler", p_reason: reason });
    }
    return json({ ok: true, action: "spoiler" });
  }

  await setReport({ ai_status: verdict.verdict, ai_reason: reason, auto_action: "none" });
  return json({ ok: true, verdict: verdict.verdict });
}));
