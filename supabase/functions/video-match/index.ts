// Film / dizi / anime içe aktarma eşleştirmesi: Netflix, Letterboxd, IMDb dosyaları (TMDB),
// AniList kullanıcı listesi ve MyAnimeList dışa aktarması (AniList), Goodreads / StoryGraph kitapları (Open Library).
// Uygulama partiler hâlinde çağırır.

import { anilistByMalIds, anilistUserList } from "../_shared/anilist.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { tmdbFindImdb, tmdbMatch, type CatalogItem } from "../_shared/tmdb.ts";
import { matchBooks } from "../_shared/openlibrary.ts";
import { withLang, L } from "../_shared/i18n.ts";

const MAX_ITEMS = 40;
const MAX_MAL = 100;
const MAX_BOOKS = 25;
const CONCURRENCY = 6;

interface ItemIn {
  title?: string;
  year?: number | null;
  kind?: "movie" | "tv" | "any";
  imdbId?: string | null;
}

async function pool<I, O>(items: I[], fn: (i: I) => Promise<O | null>): Promise<(O | null)[]> {
  const out: (O | null)[] = new Array(items.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++;
        try {
          out[i] = await fn(items[i]);
        } catch (e) {
          console.warn("Eşleştirme hatası:", e);
        }
      }
    }),
  );
  return out;
}

const toResult = (item: CatalogItem | null, id: string | undefined) =>
  item && id
    ? {
        id,
        type: item.type,
        title: item.title,
        originalTitle: item.original_title,
        year: item.year,
        posterUrl: item.poster_url,
        genres: item.genres,
        voteAverage: (item.metadata.vote_average as number | null) ?? null,
        voteCount: (item.metadata.vote_count as number) ?? 0,
      }
    : null;

const ANILIST_USER_NOT_FOUND = "anilist_user_not_found";

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const limitDb = db;
  const limitUser = await getUserId(req, limitDb);
  if (!limitUser) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  const limited = await rateLimited(limitDb, limitUser, "video-match", 60, 600);
  if (limited) return limited;

  let body: { items?: ItemIn[]; anilistUser?: string; malIds?: number[]; books?: { title?: unknown; author?: unknown; isbn?: unknown }[] };
  try {
    body = await req.json();
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }

  const upsert = async (source: string, items: CatalogItem[]) => {
    const unique = [...new Map(items.map((i) => [i.external_id, i])).values()];
    if (unique.length === 0) return new Map<string, string>();
    const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: unique });
    if (error) throw error;
    return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
  };

  try {
    // AniList kullanıcı listesi: durum ve puan listeden gelir.
    if (body.anilistUser) {
      const user = String(body.anilistUser).trim().slice(0, 50);
      if (!/^[\w-]{2,50}$/.test(user)) return json({ error: L("Geçersiz AniList kullanıcı adı", "Invalid AniList username") }, 400);
      const entries = await anilistUserList(user).catch((e) => {
        throw new Error(/not found/i.test(String(e)) ? ANILIST_USER_NOT_FOUND : String(e));
      });
      // Çok büyük listelerde ilk 1000 kayıt.
      entries.splice(1000);
      const ids = await upsert(
        "anilist",
        entries.map((e) => e.item),
      );
      return json({
        anilist: entries
          .map((e) => ({ result: toResult(e.item, ids.get(e.item.external_id)), status: e.status, rating: e.rating }))
          .filter((e) => e.result),
      });
    }

    // MyAnimeList kimlikleri → AniList
    if (body.malIds?.length) {
      const malIds = body.malIds.filter((n) => Number.isInteger(n) && n > 0).slice(0, MAX_MAL);
      const byMal = await anilistByMalIds(malIds);
      const ids = await upsert("anilist", [...byMal.values()]);
      return json({ mal: malIds.map((m) => toResult(byMal.get(m) ?? null, ids.get(byMal.get(m)?.external_id ?? ""))) });
    }

    // Kitaplar: ISBN, yoksa ad + yazar → Open Library
    if (Array.isArray(body.books)) {
      const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
      const hits = await matchBooks(
        body.books.slice(0, MAX_BOOKS).map((b) => ({
          title: text(b?.title),
          author: text(b?.author) || null,
          isbn: /^(\d{9}[\dX]|\d{13})$/.test(text(b?.isbn)) ? text(b?.isbn) : null,
        })),
      );
      const found = hits.filter((h): h is CatalogItem => !!h);
      // Katalogda olan kitap yeniden yazılmaz: adı aramada özenle seçilmiş Türkçe baskının adı olabilir.
      const { data: known, error } = await db
        .from("external_ids")
        .select("external_id, media_id, media_items!inner(title, poster_url)")
        .eq("source", "openlibrary")
        .in("external_id", found.map((h) => h.external_id));
      if (error) throw error;
      const catalog = new Map(
        (known as unknown as { external_id: string; media_id: string; media_items: { title: string; poster_url: string | null } }[]).map(
          (k) => [k.external_id, k],
        ),
      );
      const ids = await upsert(
        "openlibrary",
        found.filter((h) => !catalog.has(h.external_id)),
      );
      return json({
        books: hits.map((h) => {
          const k = h && catalog.get(h.external_id);
          return k ? toResult({ ...h, ...k.media_items }, k.media_id) : toResult(h, h ? ids.get(h.external_id) : undefined);
        }),
      });
    }

    // Ad / yıl / IMDb kimliğiyle TMDB
    const items = (body.items ?? []).slice(0, MAX_ITEMS).map((i) => ({
      title: String(i.title ?? "")
        .trim()
        .slice(0, 200),
      year: typeof i.year === "number" && i.year > 1800 ? i.year : null,
      kind: i.kind === "movie" || i.kind === "tv" ? i.kind : ("any" as const),
      imdbId: typeof i.imdbId === "string" && /^tt\d{5,10}$/.test(i.imdbId) ? i.imdbId : null,
    }));
    const hits = await pool(items, async (i) => {
      if (i.imdbId) {
        const exact = await tmdbFindImdb(i.imdbId);
        if (exact) return exact;
      }
      return i.title ? tmdbMatch(i.title, i.year, i.kind) : null;
    });
    const ids = await upsert(
      "tmdb",
      hits.filter((h): h is CatalogItem => !!h),
    );
    return json({ items: hits.map((h) => toResult(h, h ? ids.get(h.external_id) : undefined)) });
  } catch (e) {
    console.error(e);
    const msg = e instanceof Error && e.message === ANILIST_USER_NOT_FOUND ? L("AniList kullanıcısı bulunamadı", "AniList user not found") : L("Eşleştirme yapılamadı", "Couldn't match the titles");
    return json({ error: msg }, 500);
  }
}));
