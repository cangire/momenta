// "Nerede izlenir / okunur / dinlenir" satırları (availability tablosu).

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { comicLinks } from "../_shared/comics.ts";
import { audiobookLinks, podcastLinks } from "../_shared/itunes.ts";
import { YOK_TEZ_URL } from "../_shared/openalex.ts";
import { bookStoreLinks } from "../_shared/openlibrary.ts";
import type { TmdbDetailResult } from "../_shared/tmdb.ts";
import { COUNTRY, GLOBAL, num0, str0, type Media, type Meta } from "./common.ts";
import { isSearchFilled, type Sources } from "./sources.ts";

interface AvailabilityRow {
  media_id: string;
  country: string;
  provider: string;
  kind: string;
  provider_logo_url: string | null;
  display_priority: number;
  url: string | null;
  price?: number | null;
  currency?: string | null;
}

/** Bir ülkenin listesini baştan yazar. */
export async function replaceAvailability(
  db: SupabaseClient,
  mediaId: string,
  country: string,
  rows: AvailabilityRow[],
): Promise<void> {
  const { error: delErr } = await db.from("availability").delete().eq("media_id", mediaId).eq("country", country);
  if (delErr) throw delErr;
  if (rows.length) {
    const { error } = await db.from("availability").insert(rows);
    if (error) throw error;
  }
}

/** Logosu olmayan düz bağlantılar, verildiği sırayla. `kind` bağlantının kendisinde yoksa ortak olan kullanılır. */
export function linkRows(
  mediaId: string,
  country: string,
  links: { provider: string; url: string | null; kind?: string }[],
  kind = "stream",
): AvailabilityRow[] {
  return links.map((l, i) => ({
    media_id: mediaId,
    country,
    provider: l.provider,
    kind: l.kind ?? kind,
    provider_logo_url: null,
    display_priority: i,
    url: l.url,
  }));
}

/** TMDB / JustWatch platformları. */
export function providerRows(
  mediaId: string,
  country: string,
  providers: TmdbDetailResult["providers"],
  url: string | null,
): AvailabilityRow[] {
  return providers.map((p) => ({
    media_id: mediaId,
    country,
    provider: p.provider,
    kind: p.kind,
    provider_logo_url: p.logo_url,
    display_priority: p.display_priority,
    url,
  }));
}

/** Kaynaklardan gelen bütün listeleri yazar. `meta`: birleştirilmiş ek bilgi. */
export async function saveAvailability(db: SupabaseClient, media: Media, meta: Meta, s: Sources): Promise<void> {
  const { id, type, title } = media;
  const { tmdb, anilist, steam, article, music, podcast, book, comic } = s;
  const author = Array.isArray(meta.authors) ? (meta.authors[0] as string) : null;
  const put = (country: string, rows: AvailabilityRow[]) => replaceAvailability(db, id, country, rows);

  if (article) {
    const links = [
      ...(article.oaUrl ? [{ provider: "Açık erişim", kind: "free", url: article.oaUrl }] : []),
      ...(article.landingUrl && article.landingUrl !== article.oaUrl
        ? [{ provider: "Yayıncı sayfası", kind: "store", url: article.landingUrl }]
        : []),
      ...(article.isThesis ? [{ provider: "YÖK Tez Merkezi", kind: "store", url: YOK_TEZ_URL }] : []),
    ];
    await put(COUNTRY, linkRows(id, COUNTRY, links));
  }
  if (podcast) await put(GLOBAL, linkRows(id, GLOBAL, podcastLinks(podcast.title, podcast.appleUrl)));
  if (type === "audiobook")
    await put(GLOBAL, linkRows(id, GLOBAL, audiobookLinks(title, author, str0(meta.apple_url))));
  if (type === "youtube" && typeof meta.url === "string")
    await put(GLOBAL, linkRows(id, GLOBAL, [{ provider: "YouTube", kind: "free", url: meta.url }]));
  if (type === "comic") {
    const links = comicLinks(title, str0(meta.apple_url), comic?.gcdId ?? num0(meta.gcd_id));
    await put(GLOBAL, linkRows(id, GLOBAL, links, "store"));
  }
  // Dinleme linkleri bölgeye bağlı değil.
  if (music) await put(GLOBAL, linkRows(id, GLOBAL, music.links));
  if (book || meta.isbndb_only === true)
    await put(COUNTRY, linkRows(id, COUNTRY, bookStoreLinks(title, author), "store"));
  if (tmdb || steam) {
    const rows = providerRows(id, COUNTRY, tmdb?.providers ?? [], tmdb?.watch_link ?? null);
    if (steam) {
      rows.push({
        media_id: id,
        country: COUNTRY,
        provider: "Steam",
        kind: steam.isFree ? "free" : "store",
        provider_logo_url: null,
        display_priority: 0,
        url: steam.storeUrl,
        price: steam.isFree ? 0 : (steam.price?.amount ?? null),
        currency: steam.price?.currency ?? null,
      });
    }
    await put(COUNTRY, rows);
  }
  if (!music && !podcast && !isSearchFilled(type, meta)) {
    const rows = (anilist?.streaming ?? []).map((x, i) => ({
      media_id: id,
      country: GLOBAL,
      provider: x.site,
      kind: "stream",
      provider_logo_url: x.iconUrl,
      display_priority: i,
      url: x.url,
    }));
    await put(GLOBAL, rows);
  }
}
