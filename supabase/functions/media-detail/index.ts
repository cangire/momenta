// İçerik detayı + "nerede izlenir".
// Kaynaklar: TMDB (film/dizi/anime, TR platformları) ve AniList (anime: açıklama, karakterler,
// uluslararası yayın linkleri; manga / novel: özet, yazar / çizer, bölüm / cilt, yayın durumu, okuma linkleri); diğer
// türlerinki sources.ts'te. Veri 24 saat önbellekte tutulur.
//
// Adımlar: sources.ts (kaynakları sor) → merge.ts (birleştir) → availability.ts (platformlar) → extras.ts (bölge, fiyat,
// İngilizce) → response.ts (yanıt).

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { adminClient, cors, getUserId, internalOnly, json, rateLimited } from "../_shared/http.ts";
import { L, withLang } from "../_shared/i18n.ts";
import { canServeOld } from "../_shared/metadata.ts";
import { momentaRatings } from "../_shared/momenta-rating.ts";
import { linkRows, replaceAvailability, saveAvailability } from "./availability.ts";
import { CACHE_MS, COUNTRY, DETAIL_VERSION, GLOBAL, type Media, type Meta, MetaStore, str0 } from "./common.ts";
import { englishLayer, gamePrices, regionalProviders } from "./extras.ts";
import { catalogColumns, mergeMeta, pickGenres } from "./merge.ts";
import { buildResponse } from "./response.ts";
import { fetchSources } from "./sources.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

Deno.serve(
  withLang(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    // Dış API kotalarını korumak için yalnızca oturum açmış kullanıcılar (uygulama her zaman oturumla çağırır).
    const limitDb = adminClient();
    const limitUser = await getUserId(req, limitDb);
    // Sunucu işleri (tmdb-refresh, toplu tazeleme) gizli başlıkla çağırır: oturum ve istek sınırı yok.
    const internal = !limitUser && req.headers.has("x-internal-secret") && !(await internalOnly(req, limitDb));
    if (!limitUser && !internal) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
    const limited = internal ? null : await rateLimited(limitDb, limitUser!, "detail", 120, 60);
    if (limited) return limited;

    let id = "";
    // Uygulama eski bilgiyi gösterdikten sonra yenisini `fresh` ile ister.
    let fresh = false;
    try {
      ({ id = "", fresh = false } = await req.json());
    } catch {
      return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
    }
    if (!UUID_RE.test(id)) return json({ error: L("Geçersiz içerik kimliği", "Invalid content ID") }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    return detail(db, id, internal || fresh === true);
  }),
);

/** Kaynaklardan tazeleyip kaydeder; yeni türleri döner. */
async function refresh(db: SupabaseClient, media: Media, store: MetaStore): Promise<string[]> {
  const sources = await fetchSources(db, media, store);
  store.meta = mergeMeta(media, store.meta, sources);
  const genres = pickGenres(media.genres, sources);
  await store.save();
  const { error } = await db
    .from("media_items")
    .update({ genres, ...catalogColumns(media, sources), updated_at: new Date().toISOString() })
    .eq("id", media.id);
  if (error) throw error;
  await saveAvailability(db, media, store.meta, sources);
  return genres;
}

/** İçerik ayrıntısı. `wait`: süresi geçmiş bilgi dış kaynaklardan tazelenmeden yanıt verilmez. Hata fırlatmaz. */
async function detail(db: SupabaseClient, id: string, wait: boolean): Promise<Response> {
  try {
    const { data, error } = await db
      .from("media_items")
      .select("id, type, title, original_title, year, poster_url, genres, metadata")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: L("İçerik bulunamadı", "Content not found") }, 404);

    const media = data as Media;
    const meta = (data.metadata ?? {}) as Meta;
    const store = new MetaStore(db, id, meta);
    let genres = media.genres;

    // Makale köşesindeki (RSS) yazılar dış kaynaktan tazelenmez: bilgileri akıştan gelir; "Oku" yayının sayfasına.
    const feedArticle = typeof meta.feed_source === "string" && typeof meta.article_url === "string";
    if (feedArticle) {
      const link = { provider: str0(meta.venue) ?? "Yayın", kind: "free", url: meta.article_url as string };
      await replaceAvailability(db, id, COUNTRY, linkRows(id, COUNTRY, [link]));
    }

    const fetchedAt = typeof meta.detail_fetched_at === "string" ? Date.parse(meta.detail_fetched_at) : 0;
    const stale = !feedArticle && (Date.now() - fetchedAt > CACHE_MS || meta.detail_version !== DETAIL_VERSION);
    // Elde yakın tarihli bilgi varsa sayfa dış kaynakları beklemez: o gösterilir, arkada tazelenir; uygulama birkaç
    // saniye sonra yenisini ister (`refreshing`).
    const refreshing = stale && !wait && canServeOld(fetchedAt);
    if (refreshing) EdgeRuntime.waitUntil(detail(db, id, true));
    if (stale && !refreshing) genres = await refresh(db, media, store);

    const country = await regionalProviders(db, media, store);
    const storePrices = await gamePrices(media, store, refreshing);
    // Birbirinden bağımsız iki okuma: paralel.
    const [{ data: avail, error: avErr }, { data: fresh }] = await Promise.all([
      db
        .from("availability")
        .select("provider, kind, provider_logo_url, url, price, currency, country")
        .eq("media_id", id)
        .in("country", [country, GLOBAL])
        .order("display_priority"),
      db.from("media_items").select("title, original_title, poster_url, year").eq("id", id).single(),
    ]);
    if (avErr) throw avErr;
    const en = await englishLayer(store);
    const rating = (await momentaRatings(db, [id])).get(id) ?? null;
    return json({
      ...(refreshing ? { refreshing: true } : {}),
      ...buildResponse({ media, meta: store.meta, genres, fresh, en, avail, storePrices, rating }),
    });
  } catch (e) {
    console.error(e);
    return json({ error: L("Detay şu an alınamıyor", "Details are unavailable right now") }, 500);
  }
}
