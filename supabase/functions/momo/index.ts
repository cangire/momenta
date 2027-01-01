// Asistan kedisi Momo: kütüphanede bir şeye başlanınca / sezonu ya da kendisi bitince içerikle ilgili tek cümle (Claude).
// Günde en çok 5 (yapay zekâya yazdırılan en çok 2); hak dolduysa, kişi o ana gelmemişse (momo-reached), yapay zekâ durdurulduysa ya da cümle uygun değilse line null döner ve uygulama hazır
// cümlesini gösterir. Yazılan cümle eser + işlem + sezon + dil için saklanır (momo_lines); yeterince birikince yeni cümle
// yazdırılmaz, saklananlardan biri döner. Çok bilinen eserlerin cümleleri hazır gelir (momo-seed). Kullanıcıya ait bir şey saklanmaz (yalnızca maliyet kaydı).

import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { aiAllowed } from "../_shared/ai-gate.ts";
import { logAi } from "../_shared/ai-log.ts";
import {
  cleanMomoLine,
  KEEP,
  KEEP_MAX,
  MOMO_SYSTEM,
  momoPrompt,
  parseMomoAsk,
  pickLine,
} from "../_shared/momo-line.ts";
import { reached } from "../_shared/momo-reached.ts";
import { readyLines, seedLines } from "../_shared/momo-seed.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { L, lang, shownTitle, withLang } from "../_shared/i18n.ts";

const MODEL = "claude-sonnet-5-5";
const DAILY = 5;
/** Kişi başına günde yapay zekâya en çok bu kadar cümle yazdırılır; sonrası hazır ve saklanmış cümlelerden. */
const DAILY_AI = 2;
// painful önce gelir: model şakadan önce konunun acı olup olmadığına karar verir.
const Line = z.object({ painful: z.boolean(), line: z.string() });

Deno.serve(
  withLang(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const db = adminClient();
    const userId = await getUserId(req, db);
    if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
    const ask = parseMomoAsk(await req.json().catch(() => null));
    if (!ask) return json({ error: L("Geçersiz istek", "Invalid request") }, 400);

    const [{ data: media }, { data: place }] = await Promise.all([
      db
        .from("media_items")
        .select("title, original_title, type, genres, metadata")
        .eq("id", ask.mediaId)
        .maybeSingle(),
      db
        .from("user_library")
        .select("status, progress_season, progress_episode")
        .eq("user_id", userId)
        .eq("media_id", ask.mediaId)
        .maybeSingle(),
    ]);
    if (!media || !reached(ask, place, media.metadata?.season_episodes) || !(await aiAllowed(db)))
      return json({ line: null });
    if (await rateLimited(db, userId, "momo", DAILY, 86_400)) return json({ line: null });

    const key = { media_id: ask.mediaId, lang: lang(), kind: ask.kind, season: ask.season };
    const { data: rows } = await db
      .from("momo_lines")
      .select("line, kind, season")
      .match({ media_id: key.media_id, lang: key.lang })
      .order("created_at")
      .order("id")
      .limit(300);
    const all = rows ?? [];
    let saved = all.filter((r) => r.kind === key.kind && r.season === key.season).map((r) => r.line as string);
    const ready = readyLines(media, lang(), ask);
    if (ready && !saved.length) {
      const { error } = await db.from("momo_lines").upsert(
        ready.map((line) => ({ ...key, line })),
        { onConflict: "media_id,lang,kind,season,line", ignoreDuplicates: true },
      );
      if (error) console.error("Hazır cümleler saklanamadı:", error.message);
      saved = [...ready];
    }
    // Hazır cümleler tabloya aynı anda girer: listedeki sıra korunmazsa başlama ile bitirme aynı cümleye denk gelebilir.
    if (ready) saved.sort((a, b) => ready.indexOf(a) - ready.indexOf(b));
    const { line: stored, fresh } = pickLine(saved, userId, ask);
    if (fresh ? saved.length >= (ready?.length ?? KEEP) : saved.length >= KEEP_MAX) return json({ line: stored });
    if (await rateLimited(db, userId, "momo-ai", DAILY_AI, 86_400)) return json({ line: stored });
    const written = [...new Set([...(seedLines(media, lang()) ?? []), ...all.map((r) => r.line as string)])].slice(-15);

    try {
      const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), timeout: 5000, maxRetries: 0 });
      const res = await client.messages.parse({
        model: MODEL,
        max_tokens: 1000,
        system: MOMO_SYSTEM[lang()],
        messages: [
          {
            role: "user",
            content: momoPrompt(ask, { ...media, title: shownTitle(media.title, media.metadata) }, written),
          },
        ],
        output_config: { effort: "low", format: zodOutputFormat(Line) },
      });
      await logAi("momo", MODEL, res.usage, userId);
      const line = res.stop_reason === "refusal" ? null : cleanMomoLine(res.parsed_output?.line);
      if (!line) return json({ line: stored });
      const { error } = await db.from("momo_lines").insert({ ...key, line });
      if (error && error.code !== "23505") console.error("Momo cümlesi saklanamadı:", error.message);
      return json({ line });
    } catch (e) {
      console.error("Momo:", e);
      return json({ line: stored });
    }
  }),
);
