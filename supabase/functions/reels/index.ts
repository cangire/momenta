// Reels: dikey kaydırılan kısa videolar. Film / dizi / anime / oyun fragmanları (TMDB, AniList, IGDB),
// Sizden gelenler'deki YouTube bağlantılı eserler ve araya kitap kartları. Önce sana özel öneriler, sonra
// yakında çıkacaklar ve popülerler. Fragman anahtarları media_items.metadata'da önbelleğe alınır (30 gün).
// Sayfalı: istemci `cursor` (sayfa no) gönderir, yanıttaki `nextCursor` ile kaydırdıkça sonraki sayfayı ister.
// `seen`: kullanıcının son günlerde gördüğü reels anahtarları, bunlar elenir. Akış bitince istemci `shuffle` ile
// baştan, görülenler dahil karışık sırayla devam eder.

import { notSuggestedIds } from "../_shared/not-suggested.ts";
import { allRows } from "../_shared/all-rows.ts";
import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { hiddenPrivateOwners } from "../_shared/private-owners.ts";
import { isShort, mediaVideos, VIDEOS_VERSION } from "../_shared/media-videos.ts";
import type { TmdbVideo } from "../_shared/tmdb.ts";
import { lang, localMedia, region, withLang, L } from "../_shared/i18n.ts";
import {
  type FlaggedScene,
  followedFirst,
  mixExtras,
  pickShorts,
  spreadByTitle,
  unflagged,
  weaveLanes,
} from "../_shared/reels-order.ts";
import { isSpoilerTitle, isTrailerTitle, searchScenes, youtubeEnabled, type SceneVideo } from "../_shared/youtube.ts";

/** Fragman listesi bu kadar sonra yeniden çekilir (TMDB / IGDB / AniList ucuz). */
const TRAILER_TTL_MS = 7 * 86400_000;
const MAX = 60;
/** Sayfalı akış: sayfa başına bu kadar yapım (fragman + kesitler), sahne, eser ve kitap. */
const PAGE_TITLES = 10;
const PAGE_SCENES = 3;
const PAGE_EXTRAS = 2;
/** Üretici eserleri: sayfa başına bu kadar (ilk videodan hemen sonra, sonra her 3 videoda bir). */
const PAGE_CREATIONS = 3;
const MAX_PAGES = 10;
/** Eski istemciler (cursor göndermeyen): tek seferde bu kadar sayfa. */
const LEGACY_PAGES = 3;
/** Sahneler (YouTube araması) 7 gün önbellekte; bir istekte en fazla bu kadar yeni arama (kota: arama 100 birim). */
const SCENE_TTL_MS = 7 * 86400_000;
const SCENE_SEARCHES_PER_REQUEST = 3;
const SCENE_SEARCHES_PER_DAY = 12;
/** Bütün kullanıcılar için günlük tavan (arama 100 birim, kota günde 10.000): kotanın yarısı kullanıcıların kendi
 * YouTube aramalarına kalsın. */
const SCENE_SEARCHES_ALL_PER_DAY = 50;
const ALL_USERS = "00000000-0000-0000-0000-000000000000";
const SCENE_V = 1;
/** Kısa sahneler havuzu: bakılan yapım sayısı, sayfa başına yapım, bir istekte en çok dikeylik sorgusu. */
const SHORTS_POOL = 120;
const SHORTS_PER_PAGE = 8;
const SHORTS_CHECKS_PER_REQUEST = 40;

type Source = "for_you" | "upcoming" | "popular" | "creation" | "book";

interface Reel {
  mediaId: string;
  type: string;
  title: string;
  posterUrl: string | null;
  year: number | null;
  youtubeId: string | null;
  /** trailer = fragman, clip = kesit, featurette = kamera arkası / tanıtım */
  videoKind: "trailer" | "clip" | "featurette" | null;
  /** Fragmanın diğer dillerdeki sürümleri (dil seçeneği): ilk eleman varsayılan (youtubeId). */
  trailers?: { key: string; lang: string | null; variant?: "dub" | "sub" | null; vertical?: boolean }[];
  /** Dikey video (YouTube Shorts): oynatıcı kırpmasın. */
  vertical?: boolean;
  /** Spoiler içerebilir (sahne başlığından): uygulama dokunulana kadar gizler. */
  spoiler?: boolean;
  source: Source;
  reason: string;
  overview: string | null;
  creationId: string | null;
  releaseDate: string | null;
  myStatus: string | null;
}

interface MediaRow {
  id: string;
  type: string;
  title: string;
  poster_url: string | null;
  year: number | null;
  metadata: Record<string, unknown> | null;
}

/** YouTube bağlantısından video kimliği. */
function youtubeId(url: string | null): string | null {
  if (!url) return null;
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(url);
  return m ? m[1] : null;
}

async function videosFor(m: MediaRow): Promise<TmdbVideo[]> {
  return await mediaVideos(m.metadata ?? {});
}

/** En fazla `n` işi aynı anda çalıştır. */
/**
 * Sahnelerin dikeyliğini (YouTube Shorts) bilinmeyenler için sor ve önbelleğe (scene_videos.vids[].vertical) yaz.
 * Önbellekteki tarih korunur: dikeylik sormak sahne listesini tazelemiş sayılmaz.
 */
async function flagVertical<V extends { key: string }>(m: MediaRow, vids: V[]): Promise<(V & { vertical?: boolean })[]> {
  const flagged = vids as (V & { vertical?: boolean })[];
  const unknown = flagged.filter((v) => v.vertical === undefined);
  if (!unknown.length) return flagged;
  const flags = new Map(await Promise.all(unknown.map(async (v) => [v.key, await isShort(v.key)] as const)));
  const out = flagged.map((v) => (flags.has(v.key) ? { ...v, vertical: flags.get(v.key)! } : v));
  const meta = m.metadata ?? {};
  const cache = meta.scene_videos as { vids?: { key: string; vertical?: boolean }[] } | undefined;
  if (cache?.vids) {
    const vids = cache.vids.map((v) => (flags.has(v.key) ? { ...v, vertical: flags.get(v.key)! } : v));
    const db = adminClient();
    await db.from("media_items").update({ metadata: { ...meta, scene_videos: { ...cache, vids } } }).eq("id", m.id);
    m.metadata = { ...meta, scene_videos: { ...cache, vids } };
  }
  return out;
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  let input: { action?: string; mediaId?: string; youtubeId?: string; cursor?: number; seen?: unknown; shuffle?: boolean } =
    {};
  try {
    input = await req.json();
  } catch {
    // gövde yok
  }

  // Oynatıcı hata verdi (ülkede yasaklı, gömmeye kapalı, silinmiş): bu video bir daha gösterilmesin.
  if (input.action === "blocked") {
    const limitedReport = await rateLimited(db, userId, "reels-report", 60, 600);
    if (limitedReport) return limitedReport;
    const key = String(input.youtubeId ?? "");
    if (!/^[\w-]{11}$/.test(key) || !/^[0-9a-f-]{36}$/i.test(String(input.mediaId))) return json({ ok: false }, 400);
    const { data: m } = await db.from("media_items").select("metadata").eq("id", input.mediaId).maybeSingle();
    if (m) {
      const meta = (m.metadata ?? {}) as Record<string, unknown>;
      const blocked = new Set([...((meta.reel_blocked as string[] | undefined) ?? []), key]);
      const vids = ((meta.reel_videos as TmdbVideo[] | undefined) ?? []).filter((v) => v.key !== key);
      await db
        .from("media_items")
        .update({ metadata: { ...meta, reel_blocked: [...blocked].slice(-20), reel_videos: vids } })
        .eq("id", input.mediaId);
    }
    return json({ ok: true });
  }

  // Sayfalı akış: cursor = sayfa numarası. Göndermeyen eski istemciler ilk birkaç sayfayı birden alır.
  const legacy = typeof input.cursor !== "number";
  const page = legacy ? 0 : Math.max(0, Math.min(MAX_PAGES - 1, Math.floor(input.cursor as number)));
  const pageCount = legacy ? LEGACY_PAGES : 1;
  const shuffle = input.shuffle === true;
  const seenKeys = new Set(
    !shuffle && Array.isArray(input.seen)
      ? input.seen.filter((k): k is string => typeof k === "string" && k.length <= 80).slice(0, 500)
      : [],
  );
  const limited = await rateLimited(db, userId, "reels", 60, 600);
  if (limited) return limited;

  // 1) Adaylar
  const [unwanted, { data: sugg }, { data: shelves }, { data: creations }, lib] = await Promise.all([
    notSuggestedIds(db, userId),
    db.from("suggestion_cache").select("payload").eq("user_id", userId).maybeSingle(),
    db.from("home_cache").select("key, payload"),
    db
      .from("creations")
      .select("id, kind, title, description, cover_url, link_url, media_id, release_date, user_id")
      .not("link_url", "is", null)
      .order("created_at", { ascending: false })
      .limit(30),
    allRows<{ media_id: string; status: string }>((from, to) =>
      db
        .from("user_library")
        .select("media_id, status")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .order("media_id")
        .range(from, to)
    ),
  ]);
  const myStatus = new Map(lib.map((r) => [r.media_id, r.status]));

  // lane: "list" = kütüphanede "Sonra" denmiş yapım (sana özel şeridin ayrı kolu).
  const picks: { id: string; source: Source; reason: string; lane?: "list" }[] = [];
  const seen = new Set<string>();
  const add = (id: string | undefined, source: Source, reason: string, lane?: "list") => {
    if (!id || seen.has(id) || myStatus.get(id) === "completed") return;
    // "Bunu bana önerme": kendi listesine eklediği yine gelir.
    if (lane !== "list" && unwanted.has(id)) return;
    seen.add(id);
    picks.push({ id, source, reason, lane });
  };

  for (const s of ((sugg?.payload ?? []) as { id: string; reason: string }[]).slice(0, 60)) {
    add(s.id, "for_you", s.reason || L("Sana özel", "Just for you"));
  }
  // Listende bekleyenler: "izlesem mi?" kararını fragmanla ver.
  for (const r of lib.filter((x) => x.status === "planned").slice(0, 20)) {
    add(r.media_id, "for_you", L("Listende", "On your list"), "list");
  }
  const shelf = (key: string) =>
    ((shelves ?? []).find((s) => s.key === key)?.payload as { items: { id: string }[] } | undefined)?.items ?? [];
  for (const key of ["upcoming_movies", "upcoming_games", "upcoming_tv", "upcoming_anime"]) {
    for (const i of shelf(key).slice(0, 12)) add(i.id, "upcoming", L("Yakında", "Coming soon"));
  }
  for (const key of ["movies", "tv", "games", "anime"]) {
    for (const i of shelf(key).slice(0, 10)) add(i.id, "popular", L("Popüler", "Popular"));
  }
  for (const i of shelf("books").slice(0, 10)) add(i.id, "book", L("Gündemdeki kitap", "Trending book"));

  // Sizden gelenler: YouTube bağlantılı eserler (engellenenler hariç).
  const { data: blocks } = await db
    .from("blocks")
    .select("blocker_id, blocked_id")
    .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
  const blocked = new Set((blocks ?? []).flatMap((b) => [b.blocker_id, b.blocked_id]));
  // Gizli hesapların eserleri yalnızca takipçilerine.
  const owners = [...new Set((creations ?? []).map((c) => c.user_id as string))];
  const [{ data: privateRows }, { data: followRows }, { data: closedRows }] = owners.length
    ? await Promise.all([
        db.from("profiles").select("id").in("id", owners).eq("is_private", true),
        db.from("follows").select("following_id").eq("follower_id", userId).in("following_id", owners),
        // Yöneticinin kapattığı ya da dondurduğu hesaplar.
        db.from("account_closures").select("user_id, until").in("user_id", owners),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const hidden = hiddenPrivateOwners(
    (privateRows ?? []).map((r) => r.id as string),
    (followRows ?? []).map((r) => r.following_id as string),
    userId,
  );
  for (const id of hidden) blocked.add(id);
  for (const c of closedRows ?? []) if (!c.until || Date.parse(c.until) > Date.now()) blocked.add(c.user_id);
  // Takip ettiğin üreticilerin eserleri önce.
  const followed = new Set((followRows ?? []).map((r) => r.following_id as string));
  const creationReels: Reel[] = followedFirst(
    (creations ?? []).map((c) => ({ ...c, ownerId: c.user_id as string })),
    followed,
  )
    .filter((c) => youtubeId(c.link_url) && c.media_id && !blocked.has(c.user_id))
    .slice(0, 20)
    .map((c) => ({
      mediaId: c.media_id!,
      type: "creation",
      title: c.title,
      posterUrl: c.cover_url,
      year: null,
      youtubeId: youtubeId(c.link_url),
      videoKind: null,
      source: "creation",
      reason: L("Sizden gelenler", "From creators"),
      overview: c.description,
      creationId: c.id,
      releaseDate: c.release_date,
      myStatus: myStatus.get(c.media_id!) ?? null,
    }));

  // 2) İçerik bilgileri ve fragmanlar
  const ids = picks.map((p) => p.id);
  const { data: media } = ids.length
    ? await db.from("media_items").select("id, type, title, poster_url, year, metadata").in("id", ids)
    : { data: [] };
  const byId = new Map(((media ?? []) as MediaRow[]).map((m) => [m.id, m]));

  // Yalnızca güncel olanlar: son 2 yılda (sana özel önerilerde son 5 yılda) çıkmış ya da yakında çıkacak (kitaplar
  // hariç; gündemdekiler zaten güncel).
  const thisYear = new Date().getUTCFullYear();
  const isRecent = (m: MediaRow, years: number) =>
    (m.year !== null && m.year >= thisYear - years) ||
    (typeof m.metadata?.release_date === "string" && m.metadata.release_date >= new Date().toISOString().slice(0, 10));
  const kept = picks.filter((p) => {
    const m = byId.get(p.id);
    return !!m && (p.source === "book" || isRecent(m, p.source === "for_you" ? 5 : 2));
  });
  // Kaynakları ağırlıkla karıştır: her turda sana özel iki, listenden bir, yakında bir, popüler bir (biri bitince
  // diğerleri sürer). Reels bir keşif aracı: kişiye özel olan önde.
  const bySource = (src: Source) => kept.filter((p) => p.source === src);
  const forYou = bySource("for_you");
  const lanes = [
    forYou.filter((p) => p.lane !== "list"),
    forYou.filter((p) => p.lane === "list"),
    bySource("upcoming"),
    bySource("popular"),
  ];
  picks.splice(0, picks.length, ...weaveLanes(lanes, [2, 1, 1, 1]));
  const books = bySource("book");
  // Bu sayfanın payı (her havuzdan sırayla).
  const slice = <T>(arr: T[], per: number) => arr.slice(page * per, (page + pageCount) * per);
  const hasMore = <T>(arr: T[], per: number) => arr.length > (page + pageCount) * per;
  const titlesMore = hasMore(picks, PAGE_TITLES) || hasMore(books, PAGE_EXTRAS);
  picks.splice(0, picks.length, ...slice([...picks], PAGE_TITLES), ...slice(books, PAGE_EXTRAS));
  const vidsById = new Map<string, TmdbVideo[]>();
  const toFetch: MediaRow[] = [];
  for (const p of picks) {
    const m = byId.get(p.id);
    if (!m || p.source === "book") continue;
    const meta = m.metadata ?? {};
    const checked = typeof meta.reel_checked_at === "string" ? Date.parse(meta.reel_checked_at) : 0;
    if (Date.now() - checked < TRAILER_TTL_MS && meta.reel_v === VIDEOS_VERSION) vidsById.set(m.id, (meta.reel_videos as TmdbVideo[] | undefined) ?? []);
    else toFetch.push(m);
  }
  const started = Date.now();
  await pool(toFetch.slice(0, 40), 6, async (m) => {
    if (Date.now() - started > 15_000) return;
    try {
      const blocked = new Set(((m.metadata ?? {}).reel_blocked as string[] | undefined) ?? []);
      const vids = (await videosFor(m)).filter((v) => !blocked.has(v.key));
      vidsById.set(m.id, vids);
      await db
        .from("media_items")
        .update({ metadata: { ...(m.metadata ?? {}), reel_videos: vids, reel_v: VIDEOS_VERSION, reel_checked_at: new Date().toISOString() } })
        .eq("id", m.id);
    } catch (e) {
      console.warn("Fragman alınamadı:", m.title, String(e).slice(0, 100));
    }
  });

  // 2b) Sahneler: izlediğin / izlemekte olduğun (ve sevdiğin) dizi, anime ve filmlerin, bir de popüler dizilerin
  // YouTube'daki sahneleri. Yenilik şartı yok (Gibi gibi sevilen eski diziler de gelir).
  const { data: watched } = await db
    .from("user_library")
    .select("media_id, rating")
    .eq("user_id", userId)
    .in("status", ["completed", "in_progress"])
    .order("rating", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false })
    .limit(25);
  const sceneCands: { id: string; source: Source; reason: string }[] = [];
  const sceneSeen = new Set<string>();
  const addScene = (id: string | undefined, source: Source, reason: string) => {
    if (!id || sceneSeen.has(id)) return;
    sceneSeen.add(id);
    sceneCands.push({ id, source, reason });
  };
  for (const w of watched ?? []) {
    if (w.rating == null || Number(w.rating) >= 7) addScene(w.media_id as string, "for_you", L("İzlediğin yapımdan", "From something you watched"));
  }
  for (const i of [...shelf("tv").slice(0, 8), ...shelf("movies").slice(0, 4)]) {
    if (!unwanted.has(i.id)) addScene(i.id, "popular", L("Sevilen sahne", "Popular scene"));
  }
  const scenesMore = hasMore(sceneCands, PAGE_SCENES);
  sceneCands.splice(0, sceneCands.length, ...slice([...sceneCands], PAGE_SCENES));
  const sceneReels: Reel[] = [];
  if (sceneCands.length) {
    // Fragman önbelleği yazıldıktan sonra güncel metadata ile oku (aynı kayıt üstüne yazılmasın).
    const { data: sm } = await db
      .from("media_items")
      .select("id, type, title, original_title, poster_url, year, metadata")
      .in("id", sceneCands.map((c) => c.id))
      .in("type", ["tv", "anime", "movie"]);
    const sceneMedia = new Map((sm ?? []).map((m) => [m.id as string, m as MediaRow & { original_title: string | null }]));
    let searches = 0;
    const perTitle: { cand: (typeof sceneCands)[number]; m: MediaRow; vids: SceneVideo[] }[] = [];
    for (const c of sceneCands) {
      const m = sceneMedia.get(c.id);
      if (!m) continue;
      const meta = m.metadata ?? {};
      const cache = meta.scene_videos as { at?: string; v?: number; vids?: SceneVideo[] } | undefined;
      let vids = cache?.v === SCENE_V && cache.at && Date.now() - Date.parse(cache.at) < SCENE_TTL_MS ? cache.vids ?? [] : null;
      if (vids === null && youtubeEnabled() && searches < SCENE_SEARCHES_PER_REQUEST && Date.now() - started < 20_000) {
        searches++;
        // YouTube kotası: kişi başı günde en fazla SCENE_SEARCHES_PER_DAY yeni sahne araması (sayfalar çoğalınca da).
        if (
          (await rateLimited(db, userId, "reels-scene", SCENE_SEARCHES_PER_DAY, 86400)) ||
          (await rateLimited(db, ALL_USERS, "reels-scene", SCENE_SEARCHES_ALL_PER_DAY, 86400))
        ) {
          searches = SCENE_SEARCHES_PER_REQUEST;
          continue;
        }
        try {
          const titles = [m.title, m.original_title].filter((t): t is string => !!t && t.length >= 2);
          vids = await searchScenes(titles, { lang: lang(), region: region() });
          const fresh = { ...meta, scene_videos: { v: SCENE_V, at: new Date().toISOString(), vids } };
          await db.from("media_items").update({ metadata: fresh }).eq("id", m.id);
          // Dikeylik yazılırken (flagVertical) yeni sonucun üstüne eskisi yazılmasın.
          m.metadata = fresh;
        } catch (e) {
          console.warn("Sahne aranamadı:", m.title, String(e).slice(0, 120));
          vids = null;
        }
      }
      if (!vids?.length) continue;
      const blockedKeys = new Set((meta.reel_blocked as string[] | undefined) ?? []);
      perTitle.push({ cand: c, m, vids: vids.filter((v) => !blockedKeys.has(v.key) && !isTrailerTitle(v.name)) });
    }
    // Dikey sahneler (YouTube Shorts; Gibi'nin sahnelerinin çoğu): dikey kutuda gösterilsin, yatay kutuda küçük kalmasın.
    // Dikeylik önbelleğe yazılır (her istekte sorulmaz).
    await pool(perTitle, 4, async (p) => {
      p.vids = await flagVertical(p.m, p.vids);
    });
    const verticalKeys = new Set(perTitle.flatMap((p) => p.vids.filter((v) => (v as FlaggedScene).vertical).map((v) => v.key)));
    // Yapım başına en fazla 2 sahne, yapımlar arasında sırayla.
    for (let round = 0; round < 2; round++) {
      for (const { cand, m, vids } of perTitle) {
        const v = vids[round];
        if (!v) continue;
        const meta = m.metadata ?? {};
        sceneReels.push({
          mediaId: m.id,
          type: m.type,
          title: localMedia(m).title,
          posterUrl: localMedia(m).posterUrl,
          year: m.year,
          // Eski sürümler de gösterebilsin diye "kesit" olarak gider; üstteki etiket sahne olduğunu söyler.
          youtubeId: v.key,
          videoKind: "clip",
          ...(verticalKeys.has(v.key) ? { vertical: true } : {}),
          source: cand.source,
          reason: cand.reason,
          overview: v.name,
          ...(isSpoilerTitle(v.name) ? { spoiler: true } : {}),
          creationId: null,
          releaseDate: typeof meta.release_date === "string" ? meta.release_date : null,
          myStatus: myStatus.get(m.id) ?? null,
        });
      }
    }
  }

  // 2c) Kısa sahneler havuzu (dikey akış): herkesin aramalarıyla önbelleğe girmiş sahnelerin dikey olanları. YouTube
  // araması yok; yalnızca dikeylik bir kez sorulup önbelleğe yazılır.
  const { data: poolRows } = await db
    .from("media_items")
    .select("id, type, title, original_title, poster_url, year, metadata")
    .in("type", ["tv", "anime", "movie"])
    .not("metadata->scene_videos", "is", null)
    .order("updated_at", { ascending: false })
    .limit(SHORTS_POOL);
  const poolTitles = ((poolRows ?? []) as (MediaRow & { original_title: string | null })[])
    .filter((m) => !sceneSeen.has(m.id))
    .map((m) => {
      const meta = m.metadata ?? {};
      const blocked = new Set((meta.reel_blocked as string[] | undefined) ?? []);
      const vids = (((meta.scene_videos as { vids?: FlaggedScene[] } | undefined)?.vids ?? []) as FlaggedScene[]).filter(
        (v) => !blocked.has(v.key) && !isTrailerTitle(v.name),
      );
      return { id: m.id, m, vids };
    })
    .filter((r) => r.vids.length > 0);
  // Bu sayfanın yapımlarında dikeyliği bilinmeyenler sorulur (sınırlı).
  const pageTitles = poolTitles.slice(page * SHORTS_PER_PAGE, (page + pageCount) * SHORTS_PER_PAGE);
  let checks = 0;
  await pool(pageTitles, 4, async (r) => {
    const need = unflagged(r.vids).length;
    if (!need || checks + need > SHORTS_CHECKS_PER_REQUEST || Date.now() - started > 22_000) return;
    checks += need;
    r.vids = await flagVertical(r.m, r.vids);
  });
  const shorts = pickShorts(poolTitles, page, pageCount, SHORTS_PER_PAGE);
  const shortReels: Reel[] = shorts.picks.map(({ row: { m }, vid }) => ({
    mediaId: m.id,
    type: m.type,
    title: localMedia(m).title,
    posterUrl: localMedia(m).posterUrl,
    year: m.year,
    youtubeId: vid.key,
    videoKind: "clip",
    vertical: true,
    source: "popular",
    reason: L("Sevilen sahne", "Popular scene"),
    overview: vid.name,
    ...(isSpoilerTitle(vid.name) ? { spoiler: true } : {}),
    creationId: null,
    releaseDate: typeof m.metadata?.release_date === "string" ? m.metadata.release_date : null,
    myStatus: myStatus.get(m.id) ?? null,
  }));

  const mediaReels: Reel[] = [];
  const clipReels: Reel[] = [];
  for (const p of picks) {
    const m = byId.get(p.id);
    if (!m) continue;
    const meta = m.metadata ?? {};
    const local = localMedia(m);
    const base = {
      mediaId: m.id,
      type: m.type,
      title: local.title,
      posterUrl: local.posterUrl,
      year: m.year,
      source: p.source,
      reason: p.reason,
      overview: local.overview?.slice(0, 300) ?? null,
      creationId: null,
      releaseDate: typeof meta.release_date === "string" ? meta.release_date : null,
      myStatus: myStatus.get(m.id) ?? null,
    };
    if (p.source === "book") {
      mediaReels.push({ ...base, youtubeId: null, videoKind: null });
      continue;
    }
    const vids = vidsById.get(m.id) ?? [];
    const trailer = vids.find((v) => v.kind === "trailer");
    const trailers = vids.filter((v) => v.kind === "trailer").map((v) => ({ key: v.key, lang: v.lang ?? null, variant: v.variant ?? null, ...(v.vertical ? { vertical: true } : {}) }));
    if (trailer)
      mediaReels.push({
        ...base,
        youtubeId: trailer.key,
        videoKind: "trailer",
        ...(trailer.vertical ? { vertical: true } : {}),
        ...(trailers.length > 1 ? { trailers } : {}),
      });
    // Kesitler ve kamera arkası: içeriğin fragmanından sonra, akışa serpiştirilir.
    for (const v of vids.filter((x) => x.kind !== "trailer").slice(0, 2)) {
      clipReels.push({ ...base, youtubeId: v.key, videoKind: v.kind, ...(v.vertical ? { vertical: true } : {}), reason: v.kind === "clip" ? L("Kesit", "Clip") : L("Kamera arkası", "Behind the scenes") });
    }
    // Fragmanı yoksa ilk kesit fragman yerine (kesitler listesinde tekrar etmez).
    if (!trailer && vids[0]) {
      mediaReels.push({ ...base, youtubeId: vids[0].key, videoKind: vids[0].kind, ...(vids[0].vertical ? { vertical: true } : {}) });
      const i = clipReels.findIndex((c) => c.youtubeId === vids[0].key);
      if (i >= 0) clipReels.splice(i, 1);
    }
  }

  // 3) Karıştır: fragmanlar arasına her 2 fragmandan sonra bir sahne, her 3 videoda bir kesit; eserler ve kitaplar
  // aşağıda (mixExtras).
  const trailers = mediaReels.filter((r) => r.source !== "book");
  const videos: Reel[] = [];
  while (trailers.length || clipReels.length || sceneReels.length || shortReels.length) {
    videos.push(...trailers.splice(0, 2));
    if (sceneReels.length) videos.push(sceneReels.shift()!);
    // Kısa sahneler dikey akışa düşer; yatay akışın sırasını etkilemez.
    videos.push(...shortReels.splice(0, 2));
    videos.push(...trailers.splice(0, 1));
    if (clipReels.length) videos.push(clipReels.shift()!);
  }
  // Üretici eserleri öne: ilki ilk videodan hemen sonra, sonra her 3 videoda bir eser ya da kitap.
  const creationsMore = hasMore(creationReels, PAGE_CREATIONS);
  const extras = [...slice(creationReels, PAGE_CREATIONS), ...mediaReels.filter((r) => r.source === "book")];
  const out: Reel[] = mixExtras(videos, extras, 1, 3, MAX);
  // Aynı video iki kez olmasın (TMDB'de tekrarlanan kayıtlar, fragmanı olmayanın kesiti vb.).
  const seenVideo = new Set<string>();
  const unique = out.filter((r) => {
    const k = r.youtubeId ? `v:${r.youtubeId}` : `m:${r.mediaId}`;
    if (seenVideo.has(k)) return false;
    seenVideo.add(k);
    return true;
  });
  // Görülenler elenir (fragmanın başka dildeki sürümü görüldüyse de). İstemcinin anahtarıyla aynı biçim (reelKey).
  const isSeen = (r: Reel) =>
    seenKeys.has(r.youtubeId ? `v-${r.youtubeId}` : `m-${r.source}-${r.mediaId}`) ||
    (r.trailers ?? []).some((tr) => seenKeys.has(`v-${tr.key}`));
  const fresh = unique.filter((r) => !isSeen(r));
  // Karışık mod: aynı içerik, rastgele sırayla.
  if (shuffle) {
    for (let i = fresh.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
    }
  }
  const more = (titlesMore || scenesMore || creationsMore || shorts.more) && page + pageCount < MAX_PAGES;
  // Aynı yapımın videoları arka arkaya gelmesin (fragman, kesit, sahne ayrı listelerden karışıyor).
  return json({ reels: spreadByTitle(fresh).slice(0, MAX), nextCursor: more ? page + pageCount : null });
}));
