// "Bunlar ilgini çekebilir": kişiye özel öneriler.
//
// İki kaynak:
//  1) Benzerler — sevdiğin (puan ≥ 7) ya da bitirdiğin / devam ettiğin içeriklerden yola çıkarak
//     TMDB "bunu sevenler şunu da sevdi", IGDB benzer oyunlar, Apple Music sanatçının popüler şarkıları.
//  2) Arkadaşlar — takip ettiklerinin yüksek puan verdiği, senin kütüphanende olmayanlar.
// Kütüphanende olanlar elenir; türler karıştırılır. Hiç veri yoksa haftanın popülerleri.
// Son adım (Claude Haiku 5.5): model yalnızca bu adaylar arasından, kullanıcının sevdiklerine göre sıralar, uymayanları
// eler ve her birine kısa, kişisel bir gerekçe yazar. Model hata verirse / geç kalırsa kural tabanlı liste aynen döner.
// Sonuç birkaç saat önbellekte; kütüphanedeki "tohumlar" değişince yeniden hesaplanır.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk/helpers/zod";
import { z } from "npm:zod";
import { alternate, type GenrePick, spreadByGenre } from "../_shared/genre-picks.ts";
import { logAi } from "../_shared/ai-log.ts";
import { seriesKey } from "../_shared/series.ts";
import { anilistReadRecommendations } from "../_shared/anilist.ts";
import { artistTopTracks } from "../_shared/applemusic.ts";
import { allRows } from "../_shared/all-rows.ts";
import { notSuggestedIds } from "../_shared/not-suggested.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { aiPausedResponse } from "../_shared/ai-gate.ts";
import { igdbIdForSteam, igdbSimilar } from "../_shared/igdb.ts";
import { tmdbRecommendations, type CatalogItem } from "../_shared/tmdb.ts";
import { withLang, L, lang, displayTitles, titleMode, withTitles } from "../_shared/i18n.ts";

const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_SEEDS = 10;
const MAX_PER_TYPE_SEEDS = 4;
const LIMIT = 30;
const MODEL = "claude-haiku-5-5";
const AI_TIMEOUT_MS = 20_000;
/** İsteğe bağlı hata ayıklama çıktısı (debug: true). */
const debugLog: string[] = [];

interface Seed {
  media_id: string;
  rating: number | null;
  status: string;
  updated_at: string;
  playtime_minutes: number | null;
  media: {
    id: string;
    type: string;
    title: string;
    genres: string[] | null;
    year: number | null;
    metadata: Record<string, unknown> | null;
  } | null;
}

interface Suggestion {
  id: string;
  type: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterUrl: string | null;
  genres: string[];
  voteAverage: number | null;
  voteCount: number;
  reason: string;
}

const VERB: Record<string, string> = {
  movie: "izlediğin",
  tv: "izlediğin",
  anime: "izlediğin",
  manga: "okuduğun",
  novel: "okuduğun",
  game: "oynadığın",
  music: "dinlediğin",
  podcast: "dinlediğin",
  book: "okuduğun",
  article: "okuduğun",
  audiobook: "dinlediğin",
  comic: "okuduğun",
  youtube: "izlediğin",
};

const VERB_EN: Record<string, string> = {
  movie: "watched",
  tv: "watched",
  anime: "watched",
  manga: "read",
  novel: "read",
  game: "played",
  music: "listened to",
  podcast: "listened to",
  book: "read",
  article: "read",
  audiobook: "listened to",
  comic: "read",
  youtube: "watched",
};

/** Bir tohumdan benzer içerikler (kaynağına göre). */
async function similarTo(seed: Seed): Promise<{ source: string; items: CatalogItem[] }> {
  const m = seed.media!.metadata ?? {};
  if (typeof m.tmdb_id === "number" && (m.tmdb_type === "movie" || m.tmdb_type === "tv")) {
    return { source: "tmdb", items: await tmdbRecommendations(m.tmdb_type, m.tmdb_id) };
  }
  if (typeof m.igdb_id === "number") return { source: "igdb", items: await igdbSimilar(m.igdb_id) };
  // Steam'den gelen oyunlarda IGDB kimliği yok: Steam kimliğinden bul.
  if (typeof m.steam_appid === "number") {
    const igdbId = await igdbIdForSteam(m.steam_appid);
    if (igdbId) return { source: "igdb", items: await igdbSimilar(igdbId) };
  }
  // iTunes benzer sanatçı vermiyor: sanatçının (tohum dışındaki) popüler şarkıları.
  if (typeof m.apple_artist_id === "number") {
    const items = await artistTopTracks(m.apple_artist_id);
    return { source: "applemusic", items: items.filter((i) => i.metadata.apple_music_id !== m.apple_music_id) };
  }
  if ((seed.media!.type === "manga" || seed.media!.type === "novel") && typeof m.anilist_id === "number") {
    return { source: "anilist", items: await anilistReadRecommendations(m.anilist_id) };
  }
  return { source: "", items: [] };
}

async function upsert(db: SupabaseClient, source: string, items: CatalogItem[]) {
  const unique = [...new Map(items.map((i) => [i.external_id, i])).values()];
  if (unique.length === 0) return new Map<string, string>();
  const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: unique });
  if (error) throw error;
  return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
}

/** Türleri karıştır: en yüksek puanlıdan başlayarak tür tür sırayla al. */
function interleave(list: (Suggestion & { score: number })[]): Suggestion[] {
  const byType = new Map<string, (Suggestion & { score: number })[]>();
  for (const s of [...list].sort((a, b) => b.score - a.score)) {
    byType.set(s.type, [...(byType.get(s.type) ?? []), s]);
  }
  const out: Suggestion[] = [];
  while (out.length < LIMIT && [...byType.values()].some((l) => l.length)) {
    // Her turda türleri en iyi kalan öğelerinin puanına göre sırala.
    const order = [...byType.entries()].filter(([, l]) => l.length).sort((a, b) => b[1][0].score - a[1][0].score);
    for (const [, l] of order) {
      const { score: _s, ...rest } = l.shift()!;
      out.push(rest);
      if (out.length >= LIMIT) break;
    }
  }
  return out;
}

/** Aynı içerik farklı kaynaklardan ayrı kayıt olabilir (Xbox / Steam / IGDB): tür + başlıkla da ele. */
// Öneri kuralları: benzerlik servisleri bazen alakasız şeyler döndürüyor (ör. "Naruto" → "Mortal Kombat").
// - Anime / animasyon ile canlı çekim karışmaz: animasyon sevenlere canlı çekim önerilmez, tersi zayıf tutulur.
// - Türlerden en az biri ortak olmalı (ikisinde de tür bilgisi varsa); ortak tür arttıkça puan artar.
// - Çocuk / aile içeriği, tohum öyle değilse geri planda; puanı 6'nın altındaki yapımlar önerilmez.
const ANIMATED = /animasyon|animation|anime/i;
const FAMILY = /aile|çocuk|family|kids/i;
const normGenre = (g: string) => g.toLocaleLowerCase("tr").replace(/[^\p{L}]+/gu, "");
function relevance(
  seed: { type: string; genres: string[] },
  cand: { type: string; genres: string[]; vote: number | null },
): number {
  if (cand.vote != null && cand.vote > 0 && cand.vote < 6) return 0;
  const animated = (x: { type: string; genres: string[] }) => x.type === "anime" || x.genres.some((g) => ANIMATED.test(g));
  const sa = animated(seed);
  const ca = animated(cand);
  if (sa && !ca) return 0;
  let w = !sa && ca ? 0.3 : 1;
  if (cand.genres.some((g) => FAMILY.test(g)) && !seed.genres.some((g) => FAMILY.test(g))) w *= 0.3;
  const sg = new Set(seed.genres.map(normGenre).filter((g) => !ANIMATED.test(g)));
  const cg = cand.genres.map(normGenre).filter((g) => !ANIMATED.test(g));
  if (sg.size && cg.length) {
    const overlap = cg.filter((g) => sg.has(g)).length;
    if (overlap === 0) return 0;
    w *= 0.6 + (0.4 * overlap) / cg.length;
  }
  return w;
}

const titleKey = (type: string, title: string) =>
  `${type}|${title.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "")}`;

async function compute(
  db: SupabaseClient,
  userId: string,
  seeds: Seed[],
  owned: Set<string>,
  ownedTitles: Set<string>,
) {
  const candidates = new Map<string, Suggestion & { score: number }>();
  const add = (s: Suggestion, score: number) => {
    if (owned.has(s.id) || ownedTitles.has(titleKey(s.type, s.title))) return;
    const prev = candidates.get(s.id);
    if (prev) prev.score += score;
    else candidates.set(s.id, { ...s, score });
  };

  // 1) Benzerler
  const results = await Promise.all(
    seeds.map((seed) =>
      similarTo(seed)
        .then((r) => ({ seed, ...r }))
        .catch((e) => {
          console.warn("Benzer içerik alınamadı:", seed.media?.title, e);
          debugLog.push(`${seed.media?.title}: HATA ${String(e).slice(0, 200)}`);
          return { seed, source: "", items: [] as CatalogItem[] };
        }),
    ),
  );
  for (const r of results)
    debugLog.push(`${r.seed.media?.title} [${r.seed.media?.type}] → ${r.source || "-"}: ${r.items.length}`);
  const bySource = new Map<string, CatalogItem[]>();
  for (const r of results) if (r.source) bySource.set(r.source, [...(bySource.get(r.source) ?? []), ...r.items]);
  const ids = new Map<string, string>();
  for (const [source, items] of bySource)
    for (const [k, v] of await upsert(db, source, items)) ids.set(`${source}|${k}`, v);

  for (const r of results) {
    const weight = r.seed.rating ? r.seed.rating / 10 : 0.6;
    const seedTitle = r.seed.media!.title;
    const verb = VERB[r.seed.media!.type] ?? "beğendiğin";
    const seedShape = { type: r.seed.media!.type, genres: r.seed.media!.genres ?? [] };
    r.items.forEach((item, rank) => {
      const id = ids.get(`${r.source}|${item.external_id}`);
      if (!id) return;
      const fit = relevance(seedShape, {
        type: item.type,
        genres: item.genres ?? [],
        vote: (item.metadata.vote_average as number | null) ?? null,
      });
      if (fit === 0) {
        debugLog.push(`elendi: ${seedShape.type} ${r.seed.media!.title} → ${item.type} ${item.title}`);
        return;
      }
      add(
        {
          id,
          type: item.type,
          ...displayTitles(item),
          year: item.year,
          posterUrl: item.poster_url,
          genres: item.genres,
          voteAverage: (item.metadata.vote_average as number | null) ?? null,
          voteCount: (item.metadata.vote_count as number) ?? 0,
          reason: L(
            `“${seedTitle}” ${r.seed.rating && r.seed.rating >= 8 ? "sevdiğin" : verb} için`,
            `Because you ${r.seed.rating && r.seed.rating >= 8 ? "loved" : (VERB_EN[r.seed.media!.type] ?? "liked")} “${seedTitle}”`,
          ),
        },
        (weight * fit) / Math.sqrt(rank + 1),
      );
    });
  }

  // 2) Arkadaşlar: takip ettiklerinin yüksek puanlıları
  const { data: follows } = await db.from("follows").select("following_id").eq("follower_id", userId);
  const friendIds = (follows ?? []).map((f) => f.following_id as string);
  if (friendIds.length) {
    const { data: liked } = await db
      .from("user_library")
      .select(
        "user_id, rating, media:media_items(id, type, title, original_title, year, poster_url, genres, metadata), profile:profiles(display_name, username)",
      )
      .in("user_id", friendIds)
      .gte("rating", 8)
      .order("updated_at", { ascending: false })
      .limit(300);
    type Row = {
      rating: number;
      media: {
        id: string;
        type: string;
        title: string;
        original_title: string | null;
        year: number | null;
        poster_url: string | null;
        genres: string[] | null;
        metadata: Record<string, unknown> | null;
      } | null;
      profile: { display_name: string | null; username: string } | null;
    };
    const byMedia = new Map<string, { row: Row; names: string[]; score: number }>();
    for (const r of (liked ?? []) as unknown as Row[]) {
      if (!r.media || owned.has(r.media.id)) continue;
      const e = byMedia.get(r.media.id) ?? { row: r, names: [], score: 0 };
      e.names.push(r.profile?.display_name ?? r.profile?.username ?? L("Arkadaşın", "Your friend"));
      e.score += r.rating / 10;
      byMedia.set(r.media.id, e);
    }
    for (const { row, names, score } of byMedia.values()) {
      const m = row.media!;
      add(
        {
          id: m.id,
          type: m.type,
          ...displayTitles(m),
          year: m.year,
          posterUrl: m.poster_url,
          genres: m.genres ?? [],
          voteAverage: (m.metadata?.vote_average as number | null) ?? null,
          voteCount: (m.metadata?.vote_count as number) ?? 0,
          reason: L(
            names.length === 1 ? `${names[0]} sevdi` : `${names[0]} ve ${names.length - 1} arkadaşın sevdi`,
            names.length === 1 ? `${names[0]} loved this` : `${names[0]} and ${names.length - 1} other friends loved this`,
          ),
        },
        // Arkadaş beğenisi güçlü bir işaret: benzerlerden biraz önde.
        0.8 + score,
      );
    }
  }

  // Popülerler öne: alaka puanına oy sayısı (logaritmik) ve ortalama puan eklenir.
  // Kaynakların oy ölçekleri farklı (TMDB binler, IGDB yüzler) — logaritma bunu dengeler.
  const ranked = [...candidates.values()].map((c) => ({
    ...c,
    score: c.score + 0.4 * Math.log10((c.voteCount ?? 0) + 1) + 0.08 * (c.voteAverage ?? 6),
  }));
  return interleave(ranked);
}

// ---- Yapay zekâ ile sıralama ve gerekçe ----

const TYPE_TR: Record<string, string> = {
  movie: "film",
  tv: "dizi",
  anime: "anime",
  manga: "manga",
  novel: "light novel",
  game: "oyun",
  book: "kitap",
  article: "makale",
  music: "şarkı",
  podcast: "podcast",
  audiobook: "sesli kitap",
  comic: "çizgi roman",
  youtube: "YouTube",
};

// Sabit yönergeler (önbelleğe alınır); kişiye özel her şey kullanıcı mesajında.
const SYSTEM = `Sen Momenta'nın kişisel öneri editörüsün. Sana kullanıcının SEVDİKLERİ ve otomatik toplanmış ÖNERİ ADAYLARI verilir. Her adayın yanında neden aday olduğu (kaynak) yazar.

Görevin:
- Adayları bu kullanıcıya uygunluğuna göre sırala (en uygun önce). Yalnızca ADAYLAR listesindeki "id"leri aynen kullan; listede olmayan hiçbir şey ekleme, uydurma.
- Seçici ol: her aday için kendine "bu kullanıcı bunu gerçekten sever mi?" diye sor. Bağlantı yalnızca geniş bir türe dayanıyorsa ("bilim kurgu", "aksiyon", "fantastik", "macera") ya da ton / hedef kitle farklıysa (ör. karanlık bir yapımı sevene neşeli aile filmi, komedi sevene korku) o adayı listeye alma. Somut ortak nokta (aynı evren / seri, benzer tema, ton, mizah tarzı, anlatım, oynanış, yaratıcı) varsa tut; aynı tarz mizah ya da aynı ton güçlü bir bağdır.
- Aynı seriden en fazla 2 öğe seç (ör. bir filmin 3 devam filmi varsa en uygun ikisi).
- Doğruluk: iki içerik arasında olgusal bağ (aynı evren, aynı yaratıcı, devam / önceki, aynı stüdyo) yalnızca kesinlikle biliyorsan yaz. Emin değilsen olgu iddia etme; yalnızca ton / tema benzerliğini söyle. Farklı seriler aynı evren değildir (ör. Boruto, Naruto'nun devamıdır; Dragon Ball ile ilgisi yoktur).
- Bağlantıyı zorlama: gerekçeyi yazarken iki içeriği ancak gerçekten benziyorlarsa karşılaştır; benzerlik zayıfsa o aday zaten listede olmamalı.
- Türleri karıştır: aynı türden (film, oyun, şarkı…) art arda en fazla 2 öğe gelsin.
- Her seçim için gerekçe: Türkçe, en fazla 12 kelime, samimi ve somut. Kaynaktaki bağlantıyı (hangi sevdiği içerik ya da hangi arkadaşı) koru ama neden benzediğini söyle (ton, tema, oynanış, tür). Arkadaş kaynaklıysa arkadaşın adını an.
- Spoiler verme. Abartılı övgü ve ünlem kullanma.`;

const MAX_PER_SERIES = 2;
const Ranked = z.object({ picks: z.array(z.object({ id: z.string(), reason: z.string() })) });

async function aiRank(seeds: Seed[], list: Suggestion[], userId: string): Promise<Suggestion[] | null> {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key || list.length < 4) return null;
  const typeName = (t: string) => (lang() === "en" ? t : (TYPE_TR[t] ?? t));
  const loved = seeds
    .filter((s) => s.media)
    .map((s) => {
      const m = s.media!;
      return `${m.title} (${typeName(m.type)}${m.year ? `, ${m.year}` : ""}${s.rating ? `, puan ${s.rating}/10` : ""}${m.genres?.length ? `, ${m.genres.slice(0, 3).join("/")}` : ""})`;
    });
  // Kısa kimlikler (a1, a2…): daha az token, uydurma kimlik kolayca elenir.
  const byKey = new Map(list.map((c, i) => [`a${i + 1}`, c]));
  const lines = [...byKey.entries()].map(([k, c]) =>
    [k, typeName(c.type), c.title + (c.year ? ` (${c.year})` : ""), c.genres?.slice(0, 3).join("/") || null, `kaynak: ${c.reason}`]
      .filter(Boolean)
      .join(" | "),
  );
  const client = new Anthropic({ apiKey: key, timeout: AI_TIMEOUT_MS, maxRetries: 0 });
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 3000,
    system: [
      {
        type: "text",
        text: lang() === "en" ? `${SYSTEM}\n\nWrite every reason in English instead of Turkish.` : SYSTEM,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [{ role: "user", content: `SEVDİKLERİ: ${loved.join("; ") || "-"}\n\nADAYLAR:\n${lines.join("\n")}` }],
    output_config: { effort: "low", format: zodOutputFormat(Ranked) },
  });
  await logAi("suggestions", MODEL, response.usage, userId);
  const picks = response.parsed_output?.picks;
  if (!picks?.length) return null;
  const seen = new Set<string>();
  const perSeries = new Map<string, number>();
  const out: Suggestion[] = [];
  for (const p of picks) {
    const c = byKey.get(p.id);
    if (!c || seen.has(p.id)) continue;
    seen.add(p.id);
    // Aynı seriden en fazla 2 (model bu kurala her zaman uymuyor).
    const sk = seriesKey(c.type, c.title);
    if ((perSeries.get(sk) ?? 0) >= MAX_PER_SERIES) continue;
    perSeries.set(sk, (perSeries.get(sk) ?? 0) + 1);
    const reason = p.reason.trim();
    out.push({ ...c, reason: reason && reason.length <= 120 ? reason : c.reason });
  }
  // Model çok fazla elediyse ya da bozuk yanıt verdiyse kural tabanlı liste kalsın.
  return out.length >= Math.min(5, list.length) ? out : null;
}

/** Kütüphanede bu kadar sevilen içerik olana dek seçilen türlerden öneriler de katılır. */
const GENRE_UNTIL_SEEDS = 5;
const PER_TYPE_GENRE = 8;

/** Seçilen türlerin kataloğumuzdaki en bilinen, beğenilen içerikleri (dış kaynağa istek atmadan). */
async function byGenre(db: SupabaseClient, picks: GenrePick[], owned: Set<string>): Promise<Suggestion[]> {
  const byType = new Map<string, string[]>();
  for (const p of picks) byType.set(p.type, [...(byType.get(p.type) ?? []), p.genre]);
  const lists = await Promise.all(
    [...byType].map(async ([type, genres]) => {
      const { data, error } = await db
        .from("media_items")
        .select("id, type, title, original_title, year, poster_url, genres, metadata")
        .eq("type", type)
        .overlaps("genres", genres)
        .lte("year", new Date().getFullYear())
        .order("metadata->vote_count", { ascending: false, nullsFirst: false })
        .limit(120);
      if (error) {
        console.warn("Türden öneri alınamadı:", type, error.message);
        return [];
      }
      // Puanı bilinen ve düşük olanlar önerilmez (kitaplarda puan çoğunlukla yok).
      const rows = (data ?? []).filter((m) => {
        const vote = m.metadata?.vote_average as number | null | undefined;
        return !owned.has(m.id) && (vote == null || vote === 0 || vote >= 6);
      });
      return spreadByGenre(rows, genres, PER_TYPE_GENRE).map(({ row, genre }, rank) => ({
        id: row.id as string,
        type: row.type as string,
        ...displayTitles(row),
        year: row.year as number | null,
        posterUrl: row.poster_url as string | null,
        genres: (row.genres ?? []) as string[],
        voteAverage: (row.metadata?.vote_average as number | null) ?? null,
        voteCount: (row.metadata?.vote_count as number) ?? 0,
        // Tür adları katalogda Türkçe: İngilizcede adı yazılmaz.
        reason: L(`Sevdiğin türden: ${genre}`, "A genre you like"),
        score: -rank,
      }));
    }),
  );
  return interleave(lists.flat());
}

/** Hiç veri yoksa: vitrindeki popülerler. */
// Keşfet: önerilerde hiç olmayan türlerden (kitap, makale, müzik, podcast…) birkaç popüler içerik. İlk açılışta
// liste yalnızca dizi / anime / oyundan oluşunca uygulama sadece bunlar içinmiş gibi görünüyordu.
const DISCOVER: { type: string; shelf: string; reason: string; reasonEn: string }[] = [
  { type: "book", shelf: "books", reason: "Keşfet · popüler kitaplar", reasonEn: "Discover · popular books" },
  { type: "article", shelf: "articles_v10", reason: "Keşfet · okunası yazılar", reasonEn: "Discover · articles worth reading" },
  { type: "music", shelf: "music_am_v2", reason: "Keşfet · bu hafta dinlenenler", reasonEn: "Discover · most listened to this week" },
  { type: "podcast", shelf: "podcasts", reason: "Keşfet · popüler podcastler", reasonEn: "Discover · popular podcasts" },
  { type: "game", shelf: "games", reason: "Keşfet · yeni oyunlar", reasonEn: "Discover · new games" },
  { type: "anime", shelf: "anime", reason: "Keşfet · bu sezonun animeleri", reasonEn: "Discover · this season's anime" },
  { type: "manga", shelf: "manga", reason: "Keşfet · gündemdeki mangalar", reasonEn: "Discover · trending manga" },
  { type: "novel", shelf: "novels", reason: "Keşfet · gündemdeki noveller", reasonEn: "Discover · trending light novels" },
  { type: "movie", shelf: "movies", reason: "Keşfet · vizyondaki filmler", reasonEn: "Discover · movies in theaters" },
  { type: "tv", shelf: "tv", reason: "Keşfet · popüler diziler", reasonEn: "Discover · popular series" },
];

async function discover(db: SupabaseClient, present: Set<string>, owned: Set<string>): Promise<Suggestion[]> {
  const wanted = DISCOVER.filter((d) => !present.has(d.type));
  if (wanted.length === 0) return [];
  const { data } = await db
    .from("home_cache")
    .select("key, payload")
    .in(
      "key",
      wanted.map((d) => d.shelf),
    );
  const byKey = new Map((data ?? []).map((r) => [r.key as string, r.payload as { items: Omit<Suggestion, "reason">[] }]));
  // Türler sırayla: kitap, makale, müzik, podcast, kitap, makale… (aynı tür art arda gelmesin).
  const lanes = wanted.map((d) =>
    (byKey.get(d.shelf)?.items ?? [])
      .filter((i) => !owned.has(i.id))
      .slice(0, 2)
      .map((i) => ({ ...withTitles(i), reason: L(d.reason, d.reasonEn) })),
  );
  const out: Suggestion[] = [];
  while (lanes.some((l) => l.length)) for (const l of lanes) if (l.length) out.push(l.shift()!);
  return out;
}

/** Keşfet önerilerini listeye serpiştir: her 4 kişisel öneriden sonra bir tane. */
function sprinkle(list: Suggestion[], extra: Suggestion[]): Suggestion[] {
  const out: Suggestion[] = [];
  let e = 0;
  list.forEach((item, i) => {
    out.push(item);
    if ((i + 1) % 4 === 0 && e < extra.length) out.push(extra[e++]);
  });
  while (e < extra.length && out.length < LIMIT + 8) out.push(extra[e++]);
  return out;
}

async function popular(db: SupabaseClient): Promise<Suggestion[]> {
  const { data } = await db.from("home_cache").select("key, payload");
  const items: Suggestion[] = [];
  for (const row of data ?? []) {
    // Makaleler ve henüz çıkmamış (yakında) içerikler popüler öneri değil.
    if (String(row.key).startsWith("articles") || String(row.key).startsWith("upcoming")) continue;
    const shelf = row.payload as { items: Omit<Suggestion, "reason">[] };
    for (const i of shelf.items.slice(0, 5)) {
      items.push({ ...withTitles(i), reason: L("Bu hafta popüler", "Popular this week") });
    }
  }
  return interleave(items.map((i, n) => ({ ...i, score: -n })));
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(db, userId, "suggestions", 30, 3600);
  if (limited) return limited;

  let refresh = false;
  let debug = false;
  debugLog.length = 0;
  try {
    ({ refresh = false, debug = false } = await req.json());
  } catch {
    // gövdesiz çağrı da olur
  }

  try {
    // Kütüphane ve önbellek aynı anda okunur (önbellek anahtarı kütüphaneden hesaplanıyor).
    const [rows, { data: cached }, { data: genreRows }, unwanted] = await Promise.all([
      allRows<Seed>(
        (from, to) =>
          db
            .from("user_library")
            .select("media_id, rating, status, updated_at, playtime_minutes, media:media_items(id, type, title, genres, year, metadata)")
            .eq("user_id", userId)
            .order("updated_at", { ascending: false })
            .order("media_id")
            .range(from, to)
            .returns<Seed[]>(),
        5000,
      ),
      refresh
        ? Promise.resolve({ data: null })
        : db.from("suggestion_cache").select("seed_key, payload, updated_at").eq("user_id", userId).maybeSingle(),
      db.from("user_genres").select("type, genre").eq("user_id", userId).order("type").order("genre"),
      notSuggestedIds(db, userId),
    ]);
    // "Bunu bana önerme" denenler kütüphanedekiler gibi elenir.
    const owned = new Set([...rows.map((r) => r.media_id), ...unwanted]);
    const ownedTitles = new Set(rows.filter((r) => r.media).map((r) => titleKey(r.media!.type, r.media!.title)));

    // Tohumlar: önce yüksek puanlılar, sonra bitirilen / devam edilenler; tür başına sınırlı.
    // Henüz çıkmamış (yılı belli değil ya da gelecekte) içerikler tohum olmaz: izlenmemiş bir şeyden "izlediğin için"
    // önerilmez (ör. yapım aşamasındaki canlı çekim "Naruto" filmi → "Mortal Kombat").
    const thisYear = new Date().getFullYear();
    const released = (r: Seed) => r.media!.type === "music" || (r.media!.year != null && r.media!.year <= thisYear);
    const ranked = rows
      .filter(
        (r) =>
          r.media &&
          released(r) &&
          ((r.rating ?? 0) >= 7 || (!r.rating && (r.status === "completed" || r.status === "in_progress"))),
      )
      .sort(
        (a, b) =>
          (b.rating ?? 6.5) - (a.rating ?? 6.5) ||
          // Steam oyunlarında en iyi işaret oynama süresi.
          (b.playtime_minutes ?? 0) - (a.playtime_minutes ?? 0) ||
          b.updated_at.localeCompare(a.updated_at),
      );
    const perType = new Map<string, number>();
    const seeds: Seed[] = [];
    for (const r of ranked) {
      const t = r.media!.type;
      if ((perType.get(t) ?? 0) >= MAX_PER_TYPE_SEEDS) continue;
      perType.set(t, (perType.get(t) ?? 0) + 1);
      seeds.push(r);
      if (seeds.length >= MAX_SEEDS) break;
    }
    const picks = seeds.length < GENRE_UNTIL_SEEDS ? ((genreRows ?? []) as GenrePick[]) : [];
    // "v2": öneri kuralları değişince eski önbellek kullanılmasın.
    // İçerik adı tercihi de anahtarda (öneri listesi adlarla birlikte saklanıyor); Otomatik'te eski anahtar korunur.
    const seedKey = `v9|${lang()}|${titleMode() === "auto" ? "" : `${titleMode()}|`}` + seeds.map((s) => `${s.media_id}:${s.rating ?? ""}`).join(",") +
      (picks.length ? `|g:${picks.map((p) => `${p.type}.${p.genre}`).join(",")}` : "");

    if (cached && cached.seed_key === seedKey && Date.now() - Date.parse(cached.updated_at) < TTL_MS) {
      return json({ results: (cached.payload as { id: string }[]).filter((r) => !unwanted.has(r.id)), cached: true });
    }

    // Acil durdurma: önbellek yanıtı verilir, yeni hesaplama (Claude) yapılmaz.
    const paused = await aiPausedResponse(db);
    if (paused) return paused;

    let results = await compute(db, userId, seeds, owned, ownedTitles);
    const fromGenres = picks.length ? await byGenre(db, picks, owned) : [];
    if (results.length + fromGenres.length < 6) {
      const extra = (await popular(db)).filter((p) => !owned.has(p.id) && !results.some((r) => r.id === p.id));
      results = [...results, ...extra].slice(0, LIMIT);
    }
    // Yapay zekâ ile sıralama + gerekçe (yalnızca kişisel öneriler varken; hata olursa kural tabanlı liste kalır).
    if (seeds.length) {
      const ranked = await aiRank(seeds, results, userId).catch((e) => {
        console.warn("Öneri sıralaması (yapay zekâ) başarısız:", e);
        return null;
      });
      if (ranked) results = ranked;
      debugLog.push(`ai: ${ranked ? `${ranked.length} seçim` : "kullanılmadı"}`);
    }
    // Seçilen türler yapay zekâ sıralamasından sonra katılır: model yalnızca geniş türe dayanan adayları eler.
    if (fromGenres.length) results = alternate(results, fromGenres, LIMIT);
    // Hiç bulunmayan türlerden keşfet önerileri (kitap, makale, müzik, podcast…).
    const present = new Set(results.map((r) => r.type));
    const extraTypes = await discover(db, present, owned).catch(() => []);
    results = sprinkle(
      results,
      extraTypes.filter((x) => !results.some((r) => r.id === x.id)),
    );
    await db
      .from("suggestion_cache")
      .upsert({ user_id: userId, seed_key: seedKey, payload: results, updated_at: new Date().toISOString() });
    return json({ results, ...(debug ? { debug: debugLog } : {}) });
  } catch (e) {
    console.error(e);
    return json({ error: L("Öneriler şu an hazırlanamıyor", "Suggestions can't be prepared right now") }, 500);
  }
}));
