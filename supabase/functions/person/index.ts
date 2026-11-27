// Kişi sayfası: oyuncu / yönetmen (TMDB) ya da yazar (Open Library) ve tüm eserleri.
// Eserler kataloğa yazılır, böylece her biri detay sayfasına açılabilir.

import { adminClient, cors, json } from "../_shared/http.ts";
import { getDeezerArtist } from "../_shared/deezer.ts";
import { getIgdbCompany } from "../_shared/igdb.ts";
import { getOpenAlexAuthor } from "../_shared/openalex.ts";
import { getOpenLibraryAuthor } from "../_shared/openlibrary.ts";
import { getTmdbPerson, type CatalogItem } from "../_shared/tmdb.ts";

const ID_RE = /^(tmdb:\d{1,10}|igdb:\d{1,10}|ol:OL\d{1,12}A|oa:A\d{1,15}|dz:\d{1,12})$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  let id = "";
  try {
    ({ id = "" } = await req.json());
  } catch {
    return json({ error: "Geçersiz istek" }, 400);
  }
  if (!ID_RE.test(id)) return json({ error: "Geçersiz kişi kimliği" }, 400);

  const db = adminClient();
  const upsert = async (source: string, items: CatalogItem[]) => {
    if (items.length === 0) return new Map<string, string>();
    const { data, error } = await db.rpc("upsert_media_batch", { p_source: source, p_items: items });
    if (error) throw error;
    return new Map((data as { external_id: string; media_id: string }[]).map((r) => [r.external_id, r.media_id]));
  };
  const toResult = (item: CatalogItem, mediaId: string | undefined, credit: string | null) =>
    mediaId
      ? {
          id: mediaId,
          type: item.type,
          title: item.title,
          originalTitle: item.original_title,
          year: item.year,
          posterUrl: item.poster_url,
          genres: item.genres,
          voteAverage: item.metadata.vote_average ?? null,
          voteCount: item.metadata.vote_count ?? 0,
          credit,
        }
      : null;

  try {
    if (id.startsWith("tmdb:")) {
      const p = await getTmdbPerson(Number(id.slice(5)));
      // Aynı yapım birden çok grupta olabilir; kataloğa bir kez yaz.
      const unique = new Map<string, CatalogItem>();
      for (const g of p.groups) for (const { item } of g.items) unique.set(item.external_id, item);
      const ids = await upsert("tmdb", [...unique.values()]);
      return json({
        id,
        name: p.name,
        role: p.role,
        photoUrl: p.photoUrl,
        bio: p.bio,
        born: p.born,
        groups: p.groups.map((g) => ({
          title: g.title,
          items: g.items.map(({ item, credit }) => toResult(item, ids.get(item.external_id), credit)).filter(Boolean),
        })),
      });
    }

    if (id.startsWith("igdb:")) {
      const c = await getIgdbCompany(Number(id.slice(5)));
      if (!c) return json({ error: "Stüdyo bulunamadı" }, 404);
      const ids = await upsert("igdb", [...c.developed, ...c.published]);
      return json({
        id,
        name: c.name,
        role: "Stüdyo",
        photoUrl: c.logoUrl,
        bio: c.description,
        born: c.founded ? `Kuruluş: ${c.founded}` : null,
        groups: [
          { title: "Geliştirdiği", items: c.developed.map((g) => toResult(g, ids.get(g.external_id), null)).filter(Boolean) },
          { title: "Yayımladığı", items: c.published.map((g) => toResult(g, ids.get(g.external_id), null)).filter(Boolean) },
        ].filter((g) => g.items.length > 0),
      });
    }

    if (id.startsWith("dz:")) {
      const ar = await getDeezerArtist(Number(id.slice(3)));
      const ids = await upsert("deezer", [...ar.topTracks, ...ar.albums]);
      const albums = ar.albums.filter((a) => a.genres[0] === "Albüm");
      const singles = ar.albums.filter((a) => a.genres[0] !== "Albüm");
      return json({
        id,
        name: ar.name,
        role: "Sanatçı",
        photoUrl: ar.photoUrl,
        bio: null,
        born: ar.fans ? `${ar.fans.toLocaleString("tr-TR")} hayran (Deezer)` : null,
        groups: [
          {
            title: "Popüler şarkılar",
            items: ar.topTracks
              .map((t) => toResult(t, ids.get(t.external_id), (t.metadata.album_title as string) ?? null))
              .filter(Boolean),
          },
          { title: "Albümler", items: albums.map((a) => toResult(a, ids.get(a.external_id), null)).filter(Boolean) },
          {
            title: "Single ve EP'ler",
            items: singles.map((a) => toResult(a, ids.get(a.external_id), a.genres[0])).filter(Boolean),
          },
        ].filter((g) => g.items.length > 0),
      });
    }

    if (id.startsWith("oa:")) {
      const sch = await getOpenAlexAuthor(id.slice(3));
      const ids = await upsert("openalex", sch.works);
      return json({
        id,
        name: sch.name,
        role: "Akademisyen",
        photoUrl: null,
        bio: null,
        born: [sch.institution, `${sch.worksCount} yayın · ${sch.citations.toLocaleString("tr-TR")} atıf`]
          .filter(Boolean)
          .join(" · "),
        groups: [
          {
            title: "En çok atıf alan yayınlar",
            items: sch.works.map((w) => toResult(w, ids.get(w.external_id), null)).filter(Boolean),
          },
        ],
      });
    }

    const a = await getOpenLibraryAuthor(id.slice(3));
    const ids = await upsert("openlibrary", a.books);
    return json({
      id,
      name: a.name,
      role: "Yazar",
      photoUrl: a.photoUrl,
      bio: a.bio,
      born: a.born,
      groups: [
        {
          title: "Kitaplar",
          items: a.books.map((b) => toResult(b, ids.get(b.external_id), null)).filter(Boolean),
        },
      ],
    });
  } catch (e) {
    console.error(e);
    return json({ error: "Kişi bilgisi alınamadı" }, 500);
  }
});
