// "Bu akşam ne izlesem?" asistanı (Claude Haiku 5.5).
//
// Model yalnızca bizim seçtiğimiz adaylar arasından seçer (kullanıcının izleyeceğim listesi + kişisel öneriler),
// böylece var olmayan bir içerik uyduramaz ve "nerede izlenir" bilgisi hep doğrudur. Yanıt yapılandırılmış JSON:
// kısa bir giriş + 3–5 seçim (aday kimliği ve tek cümlelik Türkçe gerekçe). Kullanıcı başına günlük sınır var.

import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { allRows } from "../_shared/all-rows.ts";
import { notSuggestedIds } from "../_shared/not-suggested.ts";
import { adminClient, cors, getUserId, json } from "../_shared/http.ts";
import { aiPausedResponse } from "../_shared/ai-gate.ts";
import { tmdbProviders } from "../_shared/tmdb.ts";
import { withLang, L, lang } from "../_shared/i18n.ts";
import { logAi } from "../_shared/ai-log.ts";

const MODEL = "claude-haiku-5-5";
const DAILY_LIMIT = 20;
// Daha kısa aday listesi = daha az girdi token'ı; seçim kalitesi 40 adayda yeterli.
const MAX_CANDIDATES = 40;

const TYPE_TR: Record<string, string> = {
  movie: "film",
  tv: "dizi",
  anime: "anime",
  manga: "manga",
  novel: "light novel",
  game: "oyun",
  book: "kitap",
  article: "makale",
  music: "müzik",
  podcast: "podcast",
  audiobook: "sesli kitap",
  comic: "çizgi roman",
  youtube: "YouTube kanalı / serisi",
};

// Sabit yönergeler (önbelleğe alınır): kişiye ve soruya özel her şey kullanıcı mesajında.
const SYSTEM = `Sen Momenta'nın öneri asistanısın. Kullanıcı ne izlemek, oynamak, okumak ya da dinlemek istediğini anlatır; sen ona verilen ADAYLAR listesinden en uygun 3-5 tanesini seçersin.

Kurallar:
- Yalnızca ADAYLAR listesindeki içerikleri seç ve "id" alanını aynen kullan. Listede olmayan hiçbir şeyi önerme, uydurma.
- Kullanıcının isteğine (süre, ruh hali, kiminle, tür, platform) en çok uyanları seç. Süre verdiyse süreyi aşan filmleri seçme; dizi ya da oyun için bunu gerekçede belirt.
- Her seçim için gerekçe: Türkçe, en fazla 20 kelime, samimi ve somut. Uygunsa platformu ("Netflix'te var") ya da kullanıcının sevdiği bir içerikle benzerliği söyle.
- "intro": isteği bir cümleyle karşıladığını gösteren kısa bir giriş (en fazla 15 kelime).
- Uygun aday yoksa "picks" boş olsun ve "intro"da kibarca bunu söyle; kütüphanesine birkaç şey eklemesini öner.
- Kullanıcı bir platform belirttiyse önce o platformda olanları seç; yeterince yoksa bunu açıkça söyle.
- Benzerlik kurarken yalnızca gerçekten benzeyen sevdiği içeriği an; zorlama bağlantı kurma, gerekirse hiç anma.
- Spoiler verme.`;

const Answer = z.object({
  intro: z.string(),
  picks: z.array(z.object({ id: z.string(), reason: z.string() })),
});

interface Candidate {
  id: string;
  type: string;
  title: string;
  year: number | null;
  genres: string[];
  minutes: number | null;
  posterUrl: string | null;
  source: "planned" | "suggested";
  why: string | null;
  platforms: string[];
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);

  let question = "";
  try {
    ({ question = "" } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  question = String(question).trim().slice(0, 300);
  if (question.length < 3) return json({ error: L("Ne aradığını biraz anlat.", "Tell me a bit more about what you're looking for.") }, 400);

  // Aynı gün aynı soru: kayıtlı cevabı dön (model çağrılmaz, hak düşmez).
  const questionKey = question.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const { data: cached } = await db
    .from("assistant_cache")
    .select("answer")
    .eq("user_id", userId)
    .eq("day", today)
    .eq("question_key", questionKey)
    .maybeSingle();
  if (cached) return json({ ...(cached.answer as object), cached: true });

  // Acil durdurma: harcama sert limiti aştıysa ya da yönetici durdurduysa Claude çağrılmaz (hak da düşmez).
  const paused = await aiPausedResponse(db);
  if (paused) return paused;
  const { data: allowed } = await db.rpc("bump_ai_usage", { p_user: userId, p_limit: DAILY_LIMIT });
  if (!allowed) return json({ error: L(`Bugünlük ${DAILY_LIMIT} soru hakkın doldu; yarın tekrar sor.`, `You've used all ${DAILY_LIMIT} questions for today; ask again tomorrow.`) }, 429);

  try {
    // 1) Adaylar: izleyeceğim listesi (en yeni önce) + kişisel öneriler (önbellekten)
    type Row = {
      status: string;
      rating: number | null;
      media: {
        id: string;
        type: string;
        title: string;
        year: number | null;
        genres: string[] | null;
        poster_url: string | null;
        metadata: Record<string, unknown> | null;
      } | null;
    };
    const lib = await allRows<Row>(
      (from, to) =>
        db
          .from("user_library")
          .select("status, rating, updated_at, media:media_items(id, type, title, year, genres, poster_url, metadata)")
          .eq("user_id", userId)
          .order("updated_at", { ascending: false })
          .order("media_id")
          .range(from, to)
          .returns<Row[]>(),
      5000,
    );
    const rows = lib.filter((r) => r.media);
    const done = new Set(rows.filter((r) => r.status === "completed").map((r) => r.media!.id));

    const candidates = new Map<string, Candidate>();
    for (const r of rows.filter((r) => r.status === "planned" || r.status === "in_progress").slice(0, 25)) {
      const m = r.media!;
      candidates.set(m.id, {
        id: m.id,
        type: m.type,
        title: m.title,
        year: m.year,
        genres: m.genres ?? [],
        minutes: typeof m.metadata?.runtime_minutes === "number" ? m.metadata.runtime_minutes : null,
        posterUrl: m.poster_url,
        source: "planned",
        why: r.status === "in_progress" ? "devam ediyor" : "izleyeceğim listesinde",
        platforms: [],
      });
    }
    const [{ data: cache }, unwanted] = await Promise.all([
      db.from("suggestion_cache").select("payload").eq("user_id", userId).maybeSingle(),
      notSuggestedIds(db, userId),
    ]);
    for (const s of (
      (cache?.payload ?? []) as {
        id: string;
        type: string;
        title: string;
        year: number | null;
        genres: string[];
        posterUrl: string | null;
        reason: string;
      }[]
    ).slice(0, 30)) {
      if (candidates.has(s.id) || done.has(s.id) || unwanted.has(s.id) || candidates.size >= MAX_CANDIDATES) continue;
      candidates.set(s.id, {
        id: s.id,
        type: s.type,
        title: s.title,
        year: s.year,
        genres: s.genres ?? [],
        minutes: null,
        posterUrl: s.posterUrl,
        source: "suggested",
        why: s.reason,
        platforms: [],
      });
    }
    if (candidates.size === 0) {
      return json({
        intro: L(
          "Önerebileceğim bir şey bulamadım. Kütüphanene birkaç şey ekleyip puanlarsan sana göre seçebilirim.",
          "I couldn't find anything to recommend. Add a few things to your library and rate them, and I can pick based on your taste.",
        ),
        picks: [],
      });
    }

    // Türkiye'de izlenebildiği platformlar (abonelik / ücretsiz)
    const { data: avail } = await db
      .from("availability")
      .select("media_id, provider, kind")
      .eq("country", "TR")
      .in("kind", ["stream", "free"])
      .in("media_id", [...candidates.keys()]);
    for (const a of avail ?? []) {
      const c = candidates.get(a.media_id);
      if (c && !c.platforms.includes(a.provider)) c.platforms.push(a.provider);
    }
    // Platform bilgisi olmayan film / dizi / animeler için TMDB'den anında (paralel, en fazla 25).
    const missing = [...candidates.values()]
      .filter((c) => c.platforms.length === 0 && ["movie", "tv", "anime"].includes(c.type))
      .slice(0, 25);
    if (missing.length) {
      const { data: metas } = await db
        .from("media_items")
        .select("id, metadata")
        .in(
          "id",
          missing.map((c) => c.id),
        );
      await Promise.all(
        (metas ?? []).map(async (m) => {
          const meta = (m.metadata ?? {}) as Record<string, unknown>;
          if (typeof meta.tmdb_id !== "number") return;
          try {
            const { providers } = await tmdbProviders(meta.tmdb_type === "movie" ? "movie" : "tv", meta.tmdb_id);
            const c = candidates.get(m.id)!;
            c.platforms = [
              ...new Set(providers.filter((p) => p.kind === "stream" || p.kind === "free").map((p) => p.provider)),
            ];
            if (!c.minutes && typeof meta.runtime_minutes === "number") c.minutes = meta.runtime_minutes;
          } catch {
            // platform bilgisi olmadan devam
          }
        }),
      );
    }

    // 2) Zevk bağlamı: en yüksek puanlılar
    const loved = rows
      .filter((r) => (r.rating ?? 0) >= 8)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 12)
      .map((r) => `${r.media!.title} (${TYPE_TR[r.media!.type] ?? r.media!.type}, ${r.rating}/10)`);

    const list = [...candidates.values()].map((c) =>
      [
        `id=${c.id}`,
        `${c.title}${c.year ? ` (${c.year})` : ""}`,
        TYPE_TR[c.type] ?? c.type,
        c.genres.slice(0, 3).join("/"),
        c.minutes ? `${c.minutes} dk` : "",
        c.platforms.length ? `platform: ${c.platforms.slice(0, 3).join(", ")}` : "",
        c.why ? `not: ${c.why}` : "",
      ]
        .filter(Boolean)
        .join(" | "),
    );

    const userContent = `İSTEK: ${question}

SEVDİKLERİ: ${loved.length ? loved.join("; ") : "henüz puan vermemiş"}

ADAYLAR:
${list.join("\n")}`;

    // 3) Claude Haiku 5.5, yapılandırılmış çıktı
    const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      system: [{ type: "text", text: lang() === "en" ? `${SYSTEM}\n\nAnswer in English: write every "why" and the "intro" in English instead of Turkish.` : SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: userContent }],
      output_config: { effort: "low", format: zodOutputFormat(Answer) },
    });
    await logAi("assistant", MODEL, response.usage, userId);

    if (response.stop_reason === "refusal") {
      return json({ intro: L("Bu isteğe yardımcı olamıyorum; başka türlü sormayı dener misin?", "I can't help with that request; could you try asking differently?"), picks: [] });
    }
    const answer = response.parsed_output;
    if (!answer) throw new Error(`Yanıt çözümlenemedi (stop_reason: ${response.stop_reason})`);

    // Yalnızca gerçekten aday olanları döndür (model kimlik uydurursa elenir).
    const picks = answer.picks
      .filter((p) => candidates.has(p.id))
      .slice(0, 5)
      .map((p) => {
        const c = candidates.get(p.id)!;
        return {
          id: c.id,
          type: c.type,
          title: c.title,
          year: c.year,
          posterUrl: c.posterUrl,
          platforms: c.platforms,
          inLibrary: c.source === "planned",
          reason: p.reason,
        };
      });

    console.log(
      `assistant: ${candidates.size} aday, ${picks.length} seçim, in=${response.usage.input_tokens} cache=${response.usage.cache_read_input_tokens ?? 0} out=${response.usage.output_tokens}`,
    );
    const result = { intro: answer.intro, picks };
    await db
      .from("assistant_cache")
      .upsert({ user_id: userId, day: today, question_key: questionKey, answer: result })
      .then(() => {}, () => {});
    return json(result);
  } catch (e) {
    console.error(e);
    if (e instanceof Anthropic.RateLimitError)
      return json({ error: L("Asistan şu an yoğun, birazdan tekrar dene.", "The assistant is busy right now; try again in a moment.") }, 503);
    return json({ error: L("Asistan şu an cevap veremiyor.", "The assistant can't answer right now.") }, 500);
  }
}));
