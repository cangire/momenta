// Comic Vine API: Batı çizgi romanları. Seri = Comic Vine "volume", ilerleme sayı (issue) bazında.
// Anahtar `COMIC_VINE_API_KEY` secret'ında (https://comicvine.gamespot.com/api/ → ücretsiz hesapla alınır); yoksa
// arama sessizce boş döner. Kaynak başına saatte 200 istek: istekler aralıklı, aramalar 24 saat önbellekte.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import type { CatalogItem } from "./tmdb.ts";
import { titleMatchScore } from "./text.ts";
import { providerAlert } from "./provider-alert.ts";

const BASE = "https://comicvine.gamespot.com/api";
const TIMEOUT_MS = 7000;
const GAP_MS = 1000;
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000;

export const comicVineEnabled = () => !!Deno.env.get("COMIC_VINE_API_KEY");

let nextSlot = 0;
async function cv<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = Deno.env.get("COMIC_VINE_API_KEY");
  if (!key) throw new Error("COMIC_VINE_API_KEY tanımlı değil");
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + GAP_MS;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const qs = new URLSearchParams({ ...params, api_key: key, format: "json" });
  const res = await fetch(`${BASE}${path}?${qs}`, {
    // Comic Vine varsayılan istemci adlarını engelliyor: kendi adımız.
    headers: { "User-Agent": "momenta-app/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await providerAlert("comicvine", res);
  if (!res.ok) throw new Error(`Comic Vine hatası: ${res.status}`);
  const json = (await res.json()) as { status_code: number; error: string; results: T };
  if (json.status_code !== 1) throw new Error(`Comic Vine: ${json.error}`);
  return json.results;
}

interface CvVolume {
  id: number;
  name: string;
  start_year: string | null;
  publisher: { name: string } | null;
  image: { original_url?: string; medium_url?: string; small_url?: string } | null;
  count_of_issues: number | null;
  deck: string | null;
}

const stripHtml = (s: string) =>
  s
    .replace(/<\/(p|h\d|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Comic Vine'ın "görsel yok" yer tutucusu kapak sayılmaz. */
const cover = (img: CvVolume["image"]) => {
  const u = img?.medium_url ?? img?.original_url ?? null;
  return u && !/\/6373148-blank\.png|img_broken/.test(u) ? u : null;
};

export function comicItem(v: CvVolume): CatalogItem {
  const year = Number(v.start_year);
  return {
    external_id: `comic:${v.id}`,
    type: "comic",
    title: v.name,
    original_title: null,
    year: Number.isFinite(year) && year > 1800 ? year : null,
    poster_url: cover(v.image),
    genres: [],
    metadata: {
      comicvine_id: v.id,
      publisher: v.publisher?.name ?? null,
      issues: v.count_of_issues ?? null,
      deck: v.deck ? stripHtml(v.deck) : null,
      // Oy yok: sayı sayısı popülerlik yerine (logaritmik).
      vote_count: v.count_of_issues ?? 0,
    },
  };
}

export interface ComicSearchItem {
  item: CatalogItem;
  score: number;
}

const VOLUME_FIELDS = "id,name,start_year,publisher,image,count_of_issues,deck";

/** Çizgi roman serisi araması (24 saat önbellekli). Anahtar yoksa boş. */
export async function searchComics(db: SupabaseClient, query: string): Promise<ComicSearchItem[]> {
  if (!comicVineEnabled()) return [];
  const key = `cv_search:${query.toLocaleLowerCase("en").trim()}`.slice(0, 200);
  const { data: hit } = await db.from("home_cache").select("payload, updated_at").eq("key", key).maybeSingle();
  let volumes: CvVolume[];
  if (hit && Date.now() - Date.parse(hit.updated_at) < SEARCH_CACHE_MS) {
    volumes = (hit.payload as { volumes: CvVolume[] }).volumes;
  } else {
    volumes = await cv<CvVolume[]>("/search/", {
      resources: "volume",
      query,
      limit: "10",
      field_list: VOLUME_FIELDS,
    });
    await db.from("home_cache").upsert({ key, payload: { volumes }, updated_at: new Date().toISOString() });
  }
  return volumes
    .map((v, i) => {
      const match = titleMatchScore([v.name], query);
      return {
        item: comicItem(v),
        match,
        // Uzun seriler (çok sayılı) öne; yan tür olduğu için hafif geride.
        score: match + 0.4 * Math.log10((v.count_of_issues ?? 0) + 1) - i * 0.1 - 0.3,
      };
    })
    .filter((r) => r.match > 0 && r.item.poster_url)
    .slice(0, 5)
    .map(({ item, score }) => ({ item, score }));
}

export interface ComicDetail {
  title: string;
  year: number | null;
  posterUrl: string | null;
  overview: string | null;
  publisher: string | null;
  issues: number | null;
  characters: { name: string; character: string | null; photoUrl: string | null }[];
  staff: { name: string; role: string }[];
  siteUrl: string | null;
  /** Son sayının kapak tarihi bir yıldan eskiyse seri bitmiş sayılır. */
  publishStatus: "releasing" | "finished" | null;
}

/** Comic Vine rolü → Türkçe rol (yanıtta istek diline çevrilir). */
function role(r: string): string | null {
  if (r === "writer") return "Yazar";
  if (r === "artist" || r === "penciler" || r === "penciller") return "Çizer";
  if (r === "inker") return "Mürekkep";
  if (r === "colorist") return "Renklendirme";
  if (r === "cover") return "Kapak";
  return null;
}

export async function getComicDetail(id: number): Promise<ComicDetail> {
  const v = await cv<
    CvVolume & {
      description: string | null;
      site_detail_url: string | null;
      characters: { id: number; name: string; count?: string }[] | null;
      first_issue: { id: number } | null;
      last_issue: { id: number } | null;
    }
  >(`/volume/4050-${id}/`, {
    field_list: `${VOLUME_FIELDS},description,site_detail_url,characters,first_issue,last_issue`,
  });

  // Yazar / çizer: Comic Vine rolleri sayı düzeyinde; ilk sayının künyesinden.
  const staff: ComicDetail["staff"] = [];
  let publishStatus: ComicDetail["publishStatus"] = null;
  try {
    const [first, last] = await Promise.all([
      v.first_issue
        ? cv<{ person_credits: { name: string; role: string }[] | null }>(`/issue/4000-${v.first_issue.id}/`, {
            field_list: "person_credits",
          })
        : null,
      v.last_issue
        ? cv<{ cover_date: string | null; store_date: string | null }>(`/issue/4000-${v.last_issue.id}/`, {
            field_list: "cover_date,store_date",
          })
        : null,
    ]);
    for (const p of first?.person_credits ?? []) {
      for (const r of p.role.split(",").map((s) => s.trim())) {
        const tr = role(r);
        if (tr && !staff.some((s) => s.name === p.name) && staff.length < 5) staff.push({ name: p.name, role: tr });
      }
    }
    const lastDate = last?.store_date ?? last?.cover_date ?? null;
    if (lastDate) publishStatus = Date.now() - Date.parse(lastDate) > 365 * 86400_000 ? "finished" : "releasing";
  } catch (e) {
    console.warn("Comic Vine künye alınamadı:", e);
  }

  // Karakterler: seride en çok görünenler (Comic Vine "count" verir).
  const chars = [...(v.characters ?? [])]
    .sort((a, b) => Number(b.count ?? 0) - Number(a.count ?? 0))
    .slice(0, 10)
    .map((c) => ({ name: c.name, character: null, photoUrl: null }));

  const year = Number(v.start_year);
  return {
    title: v.name,
    year: Number.isFinite(year) && year > 1800 ? year : null,
    posterUrl: cover(v.image),
    overview: v.description ? stripHtml(v.description).slice(0, 3000) : v.deck ? stripHtml(v.deck) : null,
    publisher: v.publisher?.name ?? null,
    issues: v.count_of_issues ?? null,
    characters: chars,
    staff,
    siteUrl: v.site_detail_url ?? null,
    publishStatus,
  };
}

/**
 * Takvim: serinin yakında çıkacak sayıları (mağaza tarihi bugünden sonra; en fazla 6).
 * Etiket Türkçe saklanır ("12. sayı"); istemci ve bildirim çevirir.
 */
export async function comicUpcomingIssues(id: number, today: string): Promise<{ kind: "release"; date: string; label: string }[]> {
  const issues = await cv<{ issue_number: string | null; store_date: string | null; cover_date: string | null }[]>(
    "/issues/",
    {
      filter: `volume:${id}`,
      sort: "cover_date:desc",
      limit: "8",
      field_list: "issue_number,store_date,cover_date",
    },
  );
  return issues
    .filter((i) => i.store_date && i.store_date > today && i.issue_number)
    .sort((a, b) => a.store_date!.localeCompare(b.store_date!))
    .slice(0, 6)
    .map((i) => ({ kind: "release" as const, date: i.store_date!, label: `${i.issue_number}. sayı` }));
}

/** Okuma / satın alma bağlantıları: Comic Vine sayfası + Kindle'da (eski ComiXology) arama. */
export function comicLinks(title: string, siteUrl: string | null) {
  const q = encodeURIComponent(title);
  return [
    ...(siteUrl ? [{ provider: "Comic Vine", url: siteUrl }] : []),
    { provider: "Amazon Kindle", url: `https://www.amazon.com/s?k=${q}&i=digital-text` },
  ];
}
