// Kişi sayfası verisi: oyuncu / yönetmen (TMDB), stüdyo (IGDB), yazar (Open Library),
// akademisyen (OpenAlex) ya da sanatçı (Apple Music) ve tüm eserleri. Eserler kataloğa yazılır.
// Hem `person` fonksiyonu hem de takip edilen kişilerin yeni eserlerini tarayan iş kullanır.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { getArtist } from "./applemusic.ts";
import { getIgdbCompany } from "./igdb.ts";
import { getOpenAlexAuthor } from "./openalex.ts";
import { getOpenLibraryAuthor } from "./openlibrary.ts";
import { L } from "./i18n.ts";
import { getTmdbCompany, getTmdbPerson, type CatalogItem } from "./tmdb.ts";

export const PERSON_ID_RE = /^(tmdb:\d{1,10}|tmdbco:\d{1,10}|igdb:\d{1,10}|ol:OL\d{1,12}A|oa:A\d{1,15}|am:\d{1,12})$/;

export interface PersonWork {
  id: string;
  type: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  posterUrl: string | null;
  genres: string[];
  voteAverage: number | null;
  voteCount: number;
  credit: string | null;
}

export interface PersonPayload {
  id: string;
  name: string;
  role: string;
  photoUrl: string | null;
  bio: string | null;
  born: string | null;
  /** key: dilden bağımsız grup anahtarı (gece işleri buna bakar); title: isteğin dilinde. */
  groups: { key: string; title: string; items: PersonWork[] }[];
}

const isWork = (w: PersonWork | null): w is PersonWork => w !== null;

export async function loadPerson(db: SupabaseClient, id: string): Promise<PersonPayload | null> {
  const upsert = async (source: string, items: CatalogItem[]) => {
    if (items.length === 0) return new Map<string, string>();
    const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: items });
    if (error) throw error;
    return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
  };
  const toResult = (item: CatalogItem, mediaId: string | undefined, credit: string | null): PersonWork | null =>
    mediaId
      ? {
          id: mediaId,
          type: item.type,
          title: item.title,
          originalTitle: item.original_title,
          year: item.year,
          posterUrl: item.poster_url,
          genres: item.genres,
          voteAverage: typeof item.metadata.vote_average === "number" ? item.metadata.vote_average : null,
          voteCount: typeof item.metadata.vote_count === "number" ? item.metadata.vote_count : 0,
          credit,
        }
      : null;

  if (id.startsWith("tmdb:")) {
    const p = await getTmdbPerson(Number(id.slice(5)));
    // Aynı yapım birden çok grupta olabilir; kataloğa bir kez yaz.
    const unique = new Map<string, CatalogItem>();
    for (const g of p.groups) for (const { item } of g.items) unique.set(item.external_id, item);
    const ids = await upsert("tmdb", [...unique.values()]);
    return {
      id,
      name: p.name,
      role: p.role,
      photoUrl: p.photoUrl,
      bio: p.bio,
      born: p.born,
      groups: p.groups.map((g) => ({
        key: g.key,
        title: g.title,
        items: g.items.map(({ item, credit }) => toResult(item, ids.get(item.external_id), credit)).filter(isWork),
      })),
    };
  }

  if (id.startsWith("tmdbco:")) {
    const c = await getTmdbCompany(Number(id.slice(7)));
    const ids = await upsert("tmdb", [...c.movies, ...c.shows]);
    return {
      id,
      name: c.name,
      role: L("Yapım şirketi", "Production company"),
      photoUrl: c.logoUrl,
      bio: c.description,
      born: c.headquarters ? `${L("Merkez", "Headquarters")}: ${c.headquarters}` : null,
      groups: [
        {
          key: "movies",
          title: L("Filmleri", "Movies"),
          items: c.movies.map((m) => toResult(m, ids.get(m.external_id), null)).filter(isWork),
        },
        {
          key: "shows",
          title: L("Dizileri", "TV shows"),
          items: c.shows.map((m) => toResult(m, ids.get(m.external_id), null)).filter(isWork),
        },
      ].filter((g) => g.items.length > 0),
    };
  }

  if (id.startsWith("igdb:")) {
    const c = await getIgdbCompany(Number(id.slice(5)));
    if (!c) return null;
    const ids = await upsert("igdb", [...c.developed, ...c.published]);
    return {
      id,
      name: c.name,
      role: L("Stüdyo", "Studio"),
      photoUrl: c.logoUrl,
      bio: c.description,
      born: c.founded ? `${L("Kuruluş", "Founded")}: ${c.founded}` : null,
      groups: [
        {
          key: "developed",
          title: L("Geliştirdiği", "Developed"),
          items: c.developed.map((g) => toResult(g, ids.get(g.external_id), null)).filter(isWork),
        },
        {
          key: "published",
          title: L("Yayımladığı", "Published"),
          items: c.published.map((g) => toResult(g, ids.get(g.external_id), null)).filter(isWork),
        },
      ].filter((g) => g.items.length > 0),
    };
  }

  if (id.startsWith("am:")) {
    const ar = await getArtist(Number(id.slice(3)));
    const ids = await upsert("applemusic", [...ar.topTracks, ...ar.albums]);
    const albums = ar.albums.filter((a) => a.genres[0] === "Albüm");
    const singles = ar.albums.filter((a) => a.genres[0] !== "Albüm");
    return {
      id,
      name: ar.name,
      role: L("Sanatçı", "Artist"),
      photoUrl: ar.photoUrl,
      bio: null,
      born: ar.genre,
      groups: [
        {
          key: "topTracks",
          title: L("Popüler şarkılar", "Top songs"),
          items: ar.topTracks
            .map((t) => toResult(t, ids.get(t.external_id), (t.metadata.album_title as string) ?? null))
            .filter(isWork),
        },
        {
          key: "albums",
          title: L("Albümler", "Albums"),
          items: albums.map((a) => toResult(a, ids.get(a.external_id), null)).filter(isWork),
        },
        {
          key: "singles",
          title: L("Single ve EP'ler", "Singles & EPs"),
          items: singles.map((a) => toResult(a, ids.get(a.external_id), a.genres[0])).filter(isWork),
        },
      ].filter((g) => g.items.length > 0),
    };
  }

  if (id.startsWith("oa:")) {
    const sch = await getOpenAlexAuthor(id.slice(3));
    const ids = await upsert("openalex", sch.works);
    return {
      id,
      name: sch.name,
      role: L("Akademisyen", "Scholar"),
      photoUrl: null,
      bio: null,
      born: [
        sch.institution,
        L(
          `${sch.worksCount} yayın · ${sch.citations.toLocaleString("tr-TR")} atıf`,
          `${sch.worksCount} works · ${sch.citations.toLocaleString("en-US")} citations`,
        ),
      ]
        .filter((x): x is string => !!x)
        .join(" · "),
      groups: [
        {
          key: "topCited",
          title: L("En çok atıf alan yayınlar", "Most cited works"),
          items: sch.works.map((w) => toResult(w, ids.get(w.external_id), null)).filter(isWork),
        },
      ],
    };
  }

  const a = await getOpenLibraryAuthor(id.slice(3));
  const ids = await upsert("openlibrary", a.books);
  return {
    id,
    name: a.name,
    role: L("Yazar", "Author"),
    photoUrl: a.photoUrl,
    bio: a.bio,
    born: a.born,
    groups: [
      {
        key: "books",
        title: L("Kitaplar", "Books"),
        items: a.books.map((b) => toResult(b, ids.get(b.external_id), null)).filter(isWork),
      },
    ],
  };
}
