// Birleşik arama: TMDB (film, dizi, anime) + AniList (anime, manga, novel) + IGDB (oyun) + Open Library (kitap)
// + OpenAlex (makale) + Apple Music (müzik) + iTunes (podcast, sesli kitap) + Apple Books / GCD (çizgi roman).
// Aynı anime iki kaynakta da varsa tek kayıt olarak birleştirilir (TMDB kaydına AniList kimliği bağlanır).
// Sonuçlar katalog önbelleğine (media_items) yazılır ve media_id ile döner.

import { adminClient, cors, getUserId, rateLimited } from "../_shared/http.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { searchAudiobooks, searchPodcasts, type PodcastSearchItem } from "../_shared/itunes.ts";
import { searchComics, type ComicSearchItem } from "../_shared/comics.ts";
import { searchYoutube, youtubeHandleLookup, type YoutubeSearchItem } from "../_shared/youtube.ts";
import { searchArtists, searchMusic, type ArtistResult, type MusicSearchItem } from "../_shared/applemusic.ts";
import { isSameAnime, searchAnilistAll, type AnilistSearchItem } from "../_shared/anilist.ts";
import { searchIgdb, searchIgdbCompanies, type IgdbSearchItem, type StudioResult } from "../_shared/igdb.ts";
import {
  searchOpenAlex,
  searchOpenAlexAuthors,
  type ArticleSearchItem,
  type ScholarResult,
} from "../_shared/openalex.ts";
import { cachedBookResult, isOffLanguageItem, searchOpenLibrary, searchOpenLibraryAuthors } from "../_shared/openlibrary.ts";
import {
  isbndbEnabled,
  isbndbItem,
  knownWorks,
  matchWorks,
  searchIsbndb,
  type IsbndbWork,
} from "../_shared/isbndb.ts";
import { nameMatchScore, titleMatchScore } from "../_shared/text.ts";
import {
  searchTmdb,
  searchTmdbCompanies,
  searchTmdbPeople,
  type CatalogItem,
  type CompanyResult,
  type PersonResult,
} from "../_shared/tmdb.ts";
import { withLang, L, displayTitles } from "../_shared/i18n.ts";
import { fillMomentaRatings, momentaRatings } from "../_shared/momenta-rating.ts";
import { steamPositiveOf } from "../_shared/steam.ts";

/** Diğer kaynaklar bittikten sonra Open Library için ek bekleme süresi. */
const BOOK_GRACE_MS = 700;

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };


function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function upsert(db: SupabaseClient, source: string, items: CatalogItem[]): Promise<Map<string, string>> {
  if (items.length === 0) return new Map();
  const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: items });
  if (error) throw error;
  return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
}

/** IGDB oyunlarından Steam kimliği katalogda olanların IGDB kimliğini o kayda bağlar. */
async function linkGamesToSteam(db: SupabaseClient, games: IgdbSearchItem[]) {
  const withSteam = games.filter((g) => g.steamAppId);
  if (withSteam.length === 0) return;
  const { data } = await db
    .from("external_ids")
    .select("media_id, external_id")
    .eq("source", "steam")
    .in(
      "external_id",
      withSteam.map((g) => `game:${g.steamAppId}`),
    );
  const mediaBySteam = new Map((data ?? []).map((r) => [r.external_id, r.media_id]));
  const rows = withSteam
    .filter((g) => mediaBySteam.has(`game:${g.steamAppId}`))
    .map((g) => ({
      media_id: mediaBySteam.get(`game:${g.steamAppId}`)!,
      source: "igdb",
      external_id: g.item.external_id,
    }));
  if (rows.length) {
    await db.from("external_ids").upsert(rows, { onConflict: "source,external_id", ignoreDuplicates: true });
  }
}

/** Kataloğa daha önce düşmüş kitaplarda başlık/yazar araması (Open Library yanıt vermezse). */
async function searchCachedBooks(db: SupabaseClient, query: string) {
  const pattern = `%${query.replace(/[%_]/g, "")}%`;
  const { data } = await db
    .from("media_items")
    .select("id, type, title, original_title, year, poster_url, genres, metadata")
    .eq("type", "book")
    // Eser adı ve İngilizce ad da: kayıtlı ad Türkçe baskının adı olabilir ("goblet of fire" → Ateş Kadehi).
    .or(
      `title.ilike.${pattern},original_title.ilike.${pattern},metadata->>work_title.ilike.${pattern},metadata->en->>title.ilike.${pattern}`,
    )
    .limit(20);
  // Open Library aramasındaki dil filtresi burada da (dil bilgisi olmayan eski kayıtlar elenmez).
  const rows = (data ?? [])
    .filter((m) => !isOffLanguageItem({ title: m.title, metadata: (m.metadata ?? {}) as Record<string, unknown> }, query))
    .slice(0, 8);
  return rows.map((m) => ({ ...cachedBookResult(m, query), id: m.id as string }));
}

/** iTunes yanıt vermezse (istek sınırı): kataloğa daha önce düşmüş müzik, podcast, sesli kitap, çizgi roman. */
async function searchCatalog(db: SupabaseClient, types: string[], query: string) {
  if (types.length === 0) return [];
  // Virgül ve ayraç PostgREST süzgecini bozar.
  const pattern = `%${query.replace(/[%_,()"\\]/g, " ").trim()}%`;
  const { data } = await db
    .from("media_items")
    .select("id, type, title, original_title, year, poster_url, genres, metadata")
    .in("type", types)
    .or(`title.ilike.${pattern},original_title.ilike.${pattern}`)
    .limit(12);
  return (data ?? []).map((m) => ({
    id: m.id as string,
    item: { ...m, external_id: "" } as unknown as CatalogItem,
    score: titleMatchScore([m.title, m.original_title], query),
  }));
}

/** Kataloğa daha önce düşmüş YouTube kanal / serileri (kota harcamadan). */
async function searchCachedYoutube(db: SupabaseClient, query: string): Promise<YoutubeSearchItem[]> {
  const pattern = `%${query.replace(/[%_]/g, "")}%`;
  const { data } = await db
    .from("media_items")
    .select("type, title, original_title, year, poster_url, genres, metadata, external_ids!inner(source, external_id)")
    .eq("type", "youtube")
    .eq("external_ids.source", "youtube")
    .or(`title.ilike.${pattern},original_title.ilike.${pattern}`)
    .limit(6);
  return (data ?? []).map((m) => {
    const meta = (m.metadata ?? {}) as Record<string, unknown>;
    const ext = (m.external_ids as { external_id: string }[])[0]?.external_id ?? "";
    const subs = typeof meta.subscribers === "number" ? meta.subscribers : 0;
    return {
      item: {
        external_id: ext,
        type: "youtube",
        title: m.title,
        original_title: m.original_title,
        year: m.year,
        poster_url: m.poster_url,
        genres: m.genres,
        metadata: meta,
      } as CatalogItem,
      score: titleMatchScore([m.title, m.original_title], query) + 0.3 * Math.log10(subs / 1000 + 1) - 0.5,
    };
  });
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Dış API kotalarını korumak için yalnızca oturum açmış kullanıcılar (uygulama her zaman oturumla çağırır).
  const limitDb = adminClient();
  const limitUser = await getUserId(req, limitDb);
  if (!limitUser) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(limitDb, limitUser, "search", 60, 60);
  if (limited) return limited;

  let query = "";
  let debug = false;
  // YouTube'un tam araması pahalı (günlük kotanın %1'i): yalnızca kullanıcı "YouTube'da ara" deyince.
  let youtube = false;
  try {
    ({ query = "", debug = false, youtube = false } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  query = String(query).trim();
  if (query.length < 2) return json({ results: [] });
  if (query.length > 100) return json({ error: L("Arama çok uzun", "Search is too long") }, 400);

  try {
    // Open Library bazen çok yavaş (8 sn'ye kadar). Aramayı onu beklemeden başlat;
    // diğer kaynaklar bitince en fazla BOOK_GRACE_MS daha bekle, yetişmezse önbellekteki kitaplara düş
    // ve sonuçları arka planda kataloğa yaz (bir sonraki aramada hazır olur).
    // Hangi kaynakların yanıt vermediği (hata ayıklama için yanıtta döner).
    const failed: string[] = [];
    // iTunes'tan alınamayan türler: katalogdaki kayıtlarla doldurulur.
    const missing: string[] = [];
    // İki harflik aramada yan türler gürültü; iTunes isteği harcanmaz (müzikte kalır: "U2").
    const sideTypes = query.length >= 3;
    const booksPromise = searchOpenLibrary(query).catch((e) => {
      console.warn("Open Library araması başarısız:", e);
      return null;
    });
    const authorsPromise = searchOpenLibraryAuthors(query).catch(() => []);

    // Yardımcı kaynaklardan biri düşerse (ör. AniList hız limiti) arama diğerleriyle devam eder.
    const [
      tmdb,
      anilist,
      games,
      tmdbPeople,
      studios,
      articles,
      scholars,
      music,
      artists,
      podcasts,
      companies,
      audiobooks,
      comics,
      youtubeItems,
    ] = await Promise.all([
        searchTmdb(query),
        searchAnilistAll(query).catch((e) => {
          console.warn("AniList araması başarısız:", e);
          return { anime: [] as AnilistSearchItem[], reads: [] as AnilistSearchItem[] };
        }),
        searchIgdb(query).catch((e) => {
          console.warn("IGDB araması başarısız:", e);
          return [] as IgdbSearchItem[];
        }),
        searchTmdbPeople(query).catch(() => [] as PersonResult[]),
        searchIgdbCompanies(query).catch(() => [] as StudioResult[]),
        searchOpenAlex(query).catch((e) => {
          console.warn("OpenAlex araması başarısız:", e);
          failed.push(`openalex: ${String(e).slice(0, 160)}`);
          return [] as ArticleSearchItem[];
        }),
        searchOpenAlexAuthors(query).catch(() => [] as ScholarResult[]),
        searchMusic(limitDb, query).catch((e) => {
          console.warn("Apple Music araması başarısız:", e);
          missing.push("music");
          failed.push(`applemusic: ${String(e).slice(0, 160)}`);
          return [] as MusicSearchItem[];
        }),
        searchArtists(limitDb, query).catch(() => [] as ArtistResult[]),
        !sideTypes ? [] : searchPodcasts(limitDb, query).catch((e) => {
          console.warn("iTunes podcast araması başarısız:", e);
          missing.push("podcast");
          failed.push(`itunes: ${String(e).slice(0, 160)}`);
          return [] as PodcastSearchItem[];
        }),
        searchTmdbCompanies(query).catch(() => [] as CompanyResult[]),
        !sideTypes ? [] : searchAudiobooks(limitDb, query).catch((e) => {
          console.warn("Sesli kitap araması başarısız:", e);
          missing.push("audiobook");
          failed.push(`audiobook: ${String(e).slice(0, 160)}`);
          return [] as PodcastSearchItem[];
        }),
        !sideTypes ? [] : searchComics(limitDb, query).catch((e) => {
          console.warn("Çizgi roman araması başarısız:", e);
          missing.push("comic");
          failed.push(`comics: ${String(e).slice(0, 160)}`);
          return [] as ComicSearchItem[];
        }),
        // YouTube: her aramada @kullanıcıadı (1 birim) + katalogdaki kanal / seriler; tam arama yalnızca istenince.
        Promise.all([
          youtubeHandleLookup(query).catch(() => [] as YoutubeSearchItem[]),
          youtube ? searchYoutube(limitDb, query) : Promise.resolve([] as YoutubeSearchItem[]),
          searchCachedYoutube(limitDb, query),
        ]).then(([a, b, c]) => {
          const seen = new Set<string>();
          return [...a, ...b, ...c].filter((x) => !seen.has(x.item.external_id) && seen.add(x.item.external_id));
        }).catch((e) => {
          console.warn("YouTube araması başarısız:", e);
          failed.push(`youtube: ${String(e).slice(0, 160)}`);
          return [] as YoutubeSearchItem[];
        }),
      ]);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    // ISBNdb (yeni Türkçe kitaplar, hızlı kapaklar): günlük hak sınırlı. Aranan şey başka bir türde birebir varsa
    // (film, oyun…) yalnızca kitap da birebir eşleşirse sorulur.
    const isbndb = () =>
      searchIsbndb(db, query).catch((e) => {
        console.warn("ISBNdb araması başarısız:", e);
        return [] as IsbndbWork[];
      });
    const exact = (list: { item: CatalogItem }[]) =>
      list.some((x) => titleMatchScore([x.item.title, x.item.original_title], query) === 2);
    const elsewhere = [tmdb, anilist.anime, anilist.reads, games].some(exact);
    const earlyWorks = isbndbEnabled(query) && !elsewhere ? isbndb() : null;

    const LATE = Symbol("late");
    const grace = () => new Promise<typeof LATE>((r) => setTimeout(() => r(LATE), BOOK_GRACE_MS));
    const [books, authors] = await Promise.all([
      Promise.race([booksPromise, grace()]),
      Promise.race([authorsPromise, grace()]),
    ]);

    // Yazarlar da kitaplarla aynı ek süreyi alır; yetişmezse bu aramada yazar gösterilmez.
    // Open Library'de aynı yazarın birden çok kaydı olabiliyor: ad + rol aynıysa birini tut.
    const seenPeople = new Set<string>();
    // Yazar ve akademisyen kayıtları çok gürültülü ("batman" → Batman soyadlı akademisyenler):
    // tek kelimelik aramalarda yalnızca adı tam eşleşenleri göster.
    const multiWord = query.trim().split(/\s+/).length >= 2;
    const strict = <T extends { name: string }>(list: T[]) =>
      multiWord ? list : list.filter((p) => p.name.toLocaleLowerCase("tr") === query.trim().toLocaleLowerCase("tr"));

    let cachedBooks: Awaited<ReturnType<typeof searchCachedBooks>> = [];
    if (books === LATE || books === null) {
      cachedBooks = await searchCachedBooks(db, query);
      if (books === LATE) {
        // Yanıt döndükten sonra da çalışmaya devam et: geç gelen kitapları kataloğa ekle.
        EdgeRuntime.waitUntil(
          booksPromise.then((late) =>
            late?.length
              ? upsert(
                  db,
                  "openlibrary",
                  late.map((b) => b.item),
                )
              : null,
          ),
        );
      }
    }
    const freshBooks = books === LATE || books === null ? [] : books;

    const works = earlyWorks
      ? await earlyWorks
      : isbndbEnabled(query) && exact([...freshBooks, ...cachedBooks])
        ? await isbndb()
        : [];
    const { matched, rest: newWorks } = matchWorks<{ item: CatalogItem; score: number; id?: string }>(works, [
      ...freshBooks,
      ...cachedBooks,
    ]);
    const workIds = await knownWorks(db, works);
    // Daha önce yalnızca ISBNdb'den bilinen kitap şimdi Open Library'de de çıktı: aynı kayda bağla, ikinci kayıt açılmasın.
    await Promise.all(
      matched
        .filter((m) => !m.book.id && workIds.has(m.work.externalId))
        .map((m) =>
          db
            .rpc("isbndb_adopt", {
              p_id: workIds.get(m.work.externalId)!,
              p_ol_external_id: m.book.item.external_id,
            })
            .then(({ error }) => {
              if (error) console.warn("ISBNdb kitabı Open Library'ye bağlanamadı:", error.message);
            }),
        ),
    );

    // Open Library yazar araması çok yavaş (≈10 sn) ve çoğu zaman bekleme süresine yetişmiyor: yazar kartı, kitap
    // sonuçlarındaki yazardan (adı aramayla eşleşiyorsa) oluşturulur — "agatha christie" → Agatha Christie (Yazar).
    const bookAuthors: { id: string; name: string; role: string; photoUrl: string | null; knownFor: string | null; score: number }[] = [];
    if (authors === LATE || authors.length === 0) {
      const seenKeys = new Set<string>();
      for (const b of [...freshBooks, ...cachedBooks]) {
        const meta = b.item.metadata as Record<string, unknown>;
        const name = (meta.authors as string[] | undefined)?.[0];
        const key = (meta.author_keys as string[] | undefined)?.[0];
        if (!name || !key || seenKeys.has(key) || nameMatchScore(name, query) === 0) continue;
        seenKeys.add(key);
        bookAuthors.push({
          id: `ol:${key}`,
          name,
          role: L("Yazar", "Author"),
          photoUrl: null,
          knownFor: b.item.title,
          score: nameMatchScore(name, query) + 1.5,
        });
      }
    }
    const people = [
      ...tmdbPeople,
      ...studios,
      ...companies,
      ...strict(authors === LATE ? [] : authors),
      ...bookAuthors,
      ...strict(scholars),
      ...artists,
    ]
      .sort((a, b) => b.score - a.score)
      .filter((p) => {
        const key = `${p.name.toLocaleLowerCase("tr")}|${p.role}`;
        if (seenPeople.has(key)) return false;
        seenPeople.add(key);
        return true;
      })
      .slice(0, 8)
      .map(({ score: _score, ...p }) => p);

    // AniList sonucunu TMDB'deki aynı animeyle eşleştir; eşleşmeyenler ayrı kayıt olur.
    const links: { tmdbExternalId: string; anilistId: number }[] = [];
    const anilistOnly: AnilistSearchItem[] = [];
    for (const a of anilist.anime) {
      const match = tmdb.find((t) => t.item.type === "anime" && isSameAnime(t, a));
      if (match) {
        links.push({ tmdbExternalId: match.item.external_id, anilistId: a.anilistId });
        // Animede AniList'in İngilizce/romaji adı ("Hunter x Hunter") Türkçe çeviriden daha tanıdık.
        match.item.title = a.item.title;
        match.item.original_title = a.item.original_title;
        match.score = Math.max(match.score, a.score);
      } else {
        anilistOnly.push(a);
      }
    }

    // Steam'den içe aktarılmış oyunlar zaten katalogda olabilir: IGDB kaydını onlara bağla,
    // böylece aynı oyun iki kez görünmez.
    await linkGamesToSteam(db, games);

    const [tmdbIds, anilistIds, gameIds, bookIds, articleIds, musicIds, podcastIds, comicIds, youtubeIds] =
      await Promise.all([
      upsert(
        db,
        "tmdb",
        tmdb.map((t) => t.item),
      ),
      upsert(
        db,
        "anilist",
        [...anilistOnly, ...anilist.reads].map((a) => a.item),
      ),
      upsert(
        db,
        "igdb",
        games.map((g) => g.item),
      ),
      upsert(
        db,
        "openlibrary",
        freshBooks.map((b) => b.item),
      ),
      upsert(
        db,
        "openalex",
        articles.map((a) => a.item),
      ),
      upsert(
        db,
        "applemusic",
        music.map((m) => m.item),
      ),
      upsert(
        db,
        "itunes",
        [...podcasts, ...audiobooks].map((p) => p.item),
      ),
      upsert(
        db,
        "applebooks",
        comics.map((c) => c.item),
      ),
      upsert(
        db,
        "youtube",
        youtubeItems.map((y) => y.item),
      ),
    ]);
    // ISBNdb: eşleşen kitaba kapak / tanıtım yazılır; kalanların bilinmeyenleri kataloğa eklenir.
    const attach = matched
      .map(({ work, book }) => ({
        id: book.id ?? bookIds.get(book.item.external_id),
        external_id: work.externalId,
        isbn: work.isbn,
        cover: work.cover,
        overview: work.overview,
      }))
      .filter((x) => x.id);
    const [newWorkIds] = await Promise.all([
      upsert(db, "isbndb", newWorks.filter((w) => !workIds.has(w.externalId)).map(isbndbItem)),
      attach.length
        ? db.rpc("isbndb_attach", { p_items: attach }).then(({ error }) => {
            if (error) console.warn("ISBNdb kapağı yazılamadı:", error.message);
          })
        : null,
    ]);
    const shownBooks = new Set([...bookIds.values(), ...cachedBooks.map((b) => b.id)]);
    const workBooks = newWorks
      .map((w) => ({
        item: isbndbItem(w),
        score: w.score,
        id: workIds.get(w.externalId) ?? newWorkIds.get(w.externalId),
      }))
      .filter((w) => w.id && !shownBooks.has(w.id));

    // Podcastte iTunes yıl vermiyor; başlangıç yılı katalogda (RSS'ten, podcast-years) varsa ondan.
    const podcastMediaIds = podcasts.map((p) => podcastIds.get(p.item.external_id)).filter((id): id is string => !!id);
    if (podcastMediaIds.length) {
      const { data: years } = await db.from("media_items").select("id, year").in("id", podcastMediaIds).not("year", "is", null);
      const yearOf = new Map((years ?? []).map((r) => [r.id as string, r.year as number]));
      for (const p of podcasts) {
        const id = podcastIds.get(p.item.external_id);
        if (id && yearOf.has(id)) p.item.year = yearOf.get(id)!;
      }
    }

    // Yeni oyunların Steam kimliğini de kaydet — sonradan Steam'den içe aktarılınca aynı kayda düşsün.
    const steamRows = games
      .filter((g) => g.steamAppId && gameIds.get(g.item.external_id))
      .map((g) => ({
        media_id: gameIds.get(g.item.external_id)!,
        source: "steam",
        external_id: `game:${g.steamAppId}`,
      }));
    if (steamRows.length) {
      await db.from("external_ids").upsert(steamRows, { onConflict: "source,external_id", ignoreDuplicates: true });
    }

    // Eşleşen animelerin AniList kimliğini TMDB kaydına bağla (zaten bağlıysa dokunma).
    const linkRows = links
      .map((l) => ({
        media_id: tmdbIds.get(l.tmdbExternalId),
        source: "anilist",
        external_id: `anime:${l.anilistId}`,
      }))
      .filter((r) => r.media_id);
    if (linkRows.length) {
      const { error } = await db
        .from("external_ids")
        .upsert(linkRows, { onConflict: "source,external_id", ignoreDuplicates: true });
      if (error) console.warn("AniList bağlantısı yazılamadı:", error.message);
    }

    const catalogRows = await searchCatalog(db, missing, query);
    const combined = [
      ...tmdb.map((t) => ({ item: t.item, score: t.score, id: tmdbIds.get(t.item.external_id) })),
      ...[...anilistOnly, ...anilist.reads].map((a) => ({
        item: a.item,
        score: a.score,
        id: anilistIds.get(a.item.external_id),
      })),
      ...games.map((g) => ({ item: g.item, score: g.score, id: gameIds.get(g.item.external_id) })),
      ...freshBooks.map((b) => ({ item: b.item, score: b.score, id: bookIds.get(b.item.external_id) })),
      ...cachedBooks,
      ...workBooks,
      ...catalogRows,
      ...articles.map((a) => ({ item: a.item, score: a.score, id: articleIds.get(a.item.external_id) })),
      ...music.map((m) => ({ item: m.item, score: m.score, id: musicIds.get(m.item.external_id) })),
      ...podcasts.map((p) => ({ item: p.item, score: p.score, id: podcastIds.get(p.item.external_id) })),
      ...audiobooks.map((a) => ({ item: a.item, score: a.score, id: podcastIds.get(a.item.external_id) })),
      ...comics.map((c) => ({ item: c.item, score: c.score, id: comicIds.get(c.item.external_id) })),
      ...youtubeItems.map((y) => ({ item: y.item, score: y.score, id: youtubeIds.get(y.item.external_id) })),
    ]
      .filter((x) => x.id)
      .sort((a, b) => b.score - a.score);

    // Kaynağın puanı olmayanlara Momenta puanı (müzik, podcast…).
    const results = fillMomentaRatings(
      combined.map(({ item, id }) => ({
        id: id!,
        type: item.type,
        ...displayTitles(item),
        year: item.year,
        posterUrl: item.poster_url,
        genres: item.genres,
        voteAverage: (item.metadata.vote_average as number | null | undefined) ?? null,
        voteCount: (item.metadata.vote_count as number | undefined) ?? 0,
        // Kitap, makale, manga ve novelde yazarlar (yazar filtresi için).
        ...(item.type === "book" ||
        item.type === "article" ||
        item.type === "manga" ||
        item.type === "novel" ||
        item.type === "audiobook"
          ? { authors: ((item.metadata.authors as string[] | undefined) ?? []).slice(0, 6) }
          : {}),
        // Makalede atıf sayısı (OpenAlex; RSS makalelerinde yok).
        ...(item.type === "article" ? { citations: (item.metadata.citations as number | undefined) ?? null } : {}),
        ...(item.type === "game" ? { steamPositive: steamPositiveOf(item.metadata) } : {}),
        // YouTube: kanal mı seri mi (kartta alt etiket, kütüphanede durum adları).
        ...(item.type === "youtube" ? { ytKind: item.metadata.yt_kind ?? null } : {}),
        // Manhwa / manhua / one-shot alt etiketi (kartlarda ve arama alt filtresinde).
        ...(item.type === "manga" || item.type === "novel" ? { readFormat: item.metadata.read_format ?? null } : {}),
      })),
      await momentaRatings(db, combined.map((c) => c.id!)),
    );
    // Oyunlarda Steam inceleme oranı katalogda (steam-reviews gece işi / oyun sayfası); arama kaynağında yok.
    const steamGameIds = results.filter((r) => r.type === "game").map((r) => r.id);
    if (steamGameIds.length) {
      const { data: steamRows } = await db.from("media_items").select("id, metadata->steam_reviews").in("id", steamGameIds);
      const pctOf = new Map(
        (steamRows ?? []).map((r) => [r.id as string, steamPositiveOf({ steam_reviews: r.steam_reviews })]),
      );
      for (const r of results) if (r.type === "game") (r as { steamPositive?: number | null }).steamPositive = pctOf.get(r.id) ?? null;
    }
    return json({
      ...(failed.length ? { failedSources: failed } : {}),
      ...(debug
        ? {
            debug: {
              articles: articles.map((a) => [a.item.title, a.score]),
              music: music.map((m) => [m.item.title, m.score]),
              top: combined.slice(0, 15).map((c) => [c.item.type, c.item.title, Number(c.score.toFixed(2))]),
            },
          }
        : {}),
      people,
      results,
    });
  } catch (e) {
    console.error(e);
    return json({ error: L("Arama şu an yapılamıyor", "Search is unavailable right now") }, 500);
  }
}));
