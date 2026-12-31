// Asistan kedisi Deniz: kütüphanede bir şey eklenince / ilerletilince / bitirilince içerikle ilgili tek cümle (Claude).
// Günde en çok 5; hak dolduysa, yapay zekâ durdurulduysa ya da cümle uygun değilse line null döner ve uygulama hazır
// cümlesini gösterir. Hiçbir şey saklanmaz (yalnızca maliyet kaydı).

import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { aiAllowed } from "../_shared/ai-gate.ts";
import { logAi } from "../_shared/ai-log.ts";
import { cleanDenizLine, DENIZ_SYSTEM, denizPrompt, parseDenizAsk } from "../_shared/deniz-line.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { L, lang, shownTitle, withLang } from "../_shared/i18n.ts";

const MODEL = "claude-haiku-5-5";
const DAILY = 5;
const Line = z.object({ line: z.string() });

Deno.serve(
  withLang(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    const db = adminClient();
    const userId = await getUserId(req, db);
    if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
    const ask = parseDenizAsk(await req.json().catch(() => null));
    if (!ask) return json({ error: L("Geçersiz istek", "Invalid request") }, 400);

    const { data: media } = await db
      .from("media_items")
      .select("title, type, genres, metadata")
      .eq("id", ask.mediaId)
      .maybeSingle();
    if (!media || !(await aiAllowed(db))) return json({ line: null });
    if (await rateLimited(db, userId, "deniz", DAILY, 86_400)) return json({ line: null });

    try {
      const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY"), timeout: 5000, maxRetries: 0 });
      const res = await client.messages.parse({
        model: MODEL,
        max_tokens: 400,
        system: lang() === "en" ? `${DENIZ_SYSTEM}\n\nWrite the line in natural English.` : DENIZ_SYSTEM,
        messages: [
          { role: "user", content: denizPrompt(ask, { ...media, title: shownTitle(media.title, media.metadata) }) },
        ],
        output_config: { effort: "low", format: zodOutputFormat(Line) },
      });
      await logAi("deniz", MODEL, res.usage, userId);
      return json({ line: res.stop_reason === "refusal" ? null : cleanDenizLine(res.parsed_output?.line) });
    } catch (e) {
      console.error("Deniz:", e);
      return json({ line: null });
    }
  }),
);
