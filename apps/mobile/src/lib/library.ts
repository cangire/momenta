import type { LibraryEntry, LibraryItem, LibraryStatus, MediaType } from "@momenta/shared";

import { emitFinished } from "@/lib/finished-event";
import { refreshCalendarFor } from "@/lib/calendar";
import { isAiring } from "@/lib/progress";
import { supabase } from "@/lib/supabase";

/** Kullanıcının bu içerik için kütüphane kaydı (yoksa null). */
export async function getLibraryEntry(userId: string, mediaId: string): Promise<LibraryEntry | null> {
  const { data, error } = await supabase
    .from("user_library")
    .select("status, rating, owned, owned_platform, watch_provider, updated_at, progress_season, progress_episode")
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        status: data.status,
        rating: data.rating,
        owned: data.owned,
        ownedPlatform: data.owned_platform,
        watchProvider: data.watch_provider ?? null,
        updatedAt: data.updated_at,
        progress: data.progress_season ? { season: data.progress_season, episode: data.progress_episode ?? 0 } : null,
      }
    : null;
}

/** Kaydı oluşturur ya da günceller. */
export async function saveLibraryEntry(
  userId: string,
  mediaId: string,
  entry: {
    status: LibraryStatus;
    rating: number | null;
    owned?: boolean;
    ownedPlatform?: string | null;
    watchProvider?: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from("user_library").upsert({
    user_id: userId,
    media_id: mediaId,
    status: entry.status,
    rating: entry.rating,
    // Sahiplik verilmediyse mevcut değere dokunma.
    ...(entry.owned !== undefined ? { owned: entry.owned, owned_platform: entry.ownedPlatform ?? null } : {}),
    // İzleme platformu verilmediyse mevcut değere dokunma.
    ...(entry.watchProvider !== undefined ? { watch_provider: entry.watchProvider } : {}),
    // Kullanıcı elle değiştirdi: Steam senkronu artık bu kaydın durumuna dokunmaz.
    source: "manual",
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  if (entry.status === "completed") emitFinished();
  // Takvim tarihleri hemen hesaplansın (arka planda; hata olursa gece işi zaten tarar).
  if (entry.status !== "dropped") refreshCalendarFor([mediaId]).catch(() => {});
}

/** Basılı tutma menüsü için: dizinin sezonu sürüyor mu? Bilgi yoksa ya da geç gelirse false (menü beklemesin). */
export async function getAiring(mediaId: string, waitMs = 500): Promise<boolean> {
  const late = new Promise<false>((r) => setTimeout(() => r(false), waitMs));
  const read = async () => {
    const { data } = await supabase
      .from("media_items")
      .select("season_episodes:metadata->season_episodes, last:metadata->aired->last")
      .eq("id", mediaId)
      .maybeSingle();
    const d = data as { season_episodes: number[] | null; last: { season: number; episode: number } | null } | null;
    return isAiring(d?.season_episodes, d?.last);
  };
  return Promise.race([read().catch(() => false), late]);
}

/**
 * Dizi / anime ilerlemesini (manga / novelde bölüm / cilt) yazar. Kayıt yoksa "izliyorum" olarak oluşturur; varsa durum yalnızca
 * verildiğinde değişir. updated_at'e dokunulmaz: her bölüm Akış'a yeni hareket olarak düşmesin.
 */
export async function saveProgress(
  userId: string,
  mediaId: string,
  progress: { season: number; episode: number },
  status?: LibraryStatus,
): Promise<void> {
  const { data: existing } = await supabase
    .from("user_library")
    .select("status")
    .eq("user_id", userId)
    .eq("media_id", mediaId)
    .maybeSingle();
  if (!existing) {
    const { error } = await supabase.from("user_library").insert({
      user_id: userId,
      media_id: mediaId,
      status: status ?? "in_progress",
      progress_season: progress.season,
      progress_episode: progress.episode,
      source: "manual",
    });
    if (error) throw error;
    if (status === "completed") emitFinished();
    return;
  }
  const { error } = await supabase
    .from("user_library")
    .update({
      progress_season: progress.season,
      progress_episode: progress.episode,
      ...(status && status !== existing.status ? { status, updated_at: new Date().toISOString() } : {}),
    })
    .eq("user_id", userId)
    .eq("media_id", mediaId);
  if (error) throw error;
  if (status === "completed") emitFinished();
}

export async function removeLibraryEntry(userId: string, mediaId: string): Promise<void> {
  const { error } = await supabase.from("user_library").delete().eq("user_id", userId).eq("media_id", mediaId);
  if (error) throw error;
}

export interface LibraryRow {
  media_id: string;
  source: string;
  playtime_minutes: number | null;
  progress_season: number | null;
  progress_episode: number | null;
  owned: boolean;
  owned_platform: string | null;
  watch_provider?: string | null;
  status: LibraryStatus;
  rating: number | null;
  updated_at: string;
  added_at?: string | null;
  media_items: {
    id: string;
    type: MediaType;
    title: string;
    original_title: string | null;
    year: number | null;
    poster_url: string | null;
    genres: string[];
    season_episodes?: unknown;
    last_aired?: { season: number; episode: number } | null;
    chapters?: string | null;
    volumes?: string | null;
    issues?: string | null;
    item_count?: string | null;
    publish_status?: string | null;
    yt_kind?: string | null;
  } | null;
}

const numOrNull = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseInt(v, 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** İlerleme takibi bilgisi (yalnızca dizi, anime, manga, novel, çizgi roman, YouTube serisi için anlamlı). */
function trackOf(m: NonNullable<LibraryRow["media_items"]>): LibraryItem["track"] {
  const se = Array.isArray(m.season_episodes) ? (m.season_episodes as unknown[]).map((x) => numOrNull(x) ?? 0) : null;
  return {
    seasonEpisodes: se?.length ? se : null,
    ...(m.last_aired ? { lastAired: m.last_aired } : {}),
    readTotal: numOrNull(
      m.type === "novel" ? m.volumes : m.type === "comic" ? m.issues : m.type === "youtube" ? m.item_count : m.chapters,
    ),
    ongoing: m.publish_status === "releasing" || m.publish_status === "hiatus",
    videoSeries: m.yt_kind === "playlist",
  };
}

export const LIBRARY_SELECT =
  "media_id, status, rating, owned, owned_platform, watch_provider, source, updated_at, added_at, playtime_minutes, progress_season, progress_episode, media_items(id, type, title:title_l, original_title, year, poster_url:poster_l, genres, season_episodes:metadata->season_episodes, last_aired:metadata->aired->last, chapters:metadata->>chapters, volumes:metadata->>volumes, issues:metadata->>issues, item_count:metadata->>item_count, publish_status:metadata->>publish_status, yt_kind:metadata->>yt_kind)";

function toItem(r: LibraryRow): LibraryItem {
  return {
    status: r.status,
    rating: r.rating,
    updatedAt: r.updated_at,
    addedAt: r.added_at ?? r.updated_at,
    owned: r.owned,
    ownedPlatform: r.owned_platform,
    watchProvider: r.watch_provider ?? null,
    playtimeMinutes: r.playtime_minutes,
    source: r.source,
    progress: r.progress_season ? { season: r.progress_season, episode: r.progress_episode ?? 0 } : null,
    media: {
      id: r.media_items!.id,
      type: r.media_items!.type,
      title: r.media_items!.title,
      originalTitle: r.media_items!.original_title,
      year: r.media_items!.year,
      posterUrl: r.media_items!.poster_url,
      genres: r.media_items!.genres,
    },
    track: r.status === "in_progress" ? trackOf(r.media_items!) : null,
  };
}

/** Sunucu tek istekte en çok 1000 satır veriyor; büyük kütüphane (Letterboxd, Goodreads aktarımı) sayfa sayfa okunur. */
const PAGE_ROWS = 1000;

/** Satırlardan kartlar: aynı içeriğin kayıtları birleşir. */
export const toLibraryItems = (rows: LibraryRow[]): LibraryItem[] =>
  mergeDuplicates(rows.filter((r) => r.media_items !== null).map(toItem));

/** Kullanıcının tüm kütüphanesi, en son güncellenen önce. Kendi kütüphanem için lib/library-sync. */
export const listLibrary = async (userId: string): Promise<LibraryItem[]> =>
  toLibraryItems(await readLibraryRows(userId));

export async function readLibraryRows(userId: string): Promise<LibraryRow[]> {
  const rows: LibraryRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("user_library")
      .select(LIBRARY_SELECT)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      // Toplu aktarılanların tarihi aynı: tekil ikinci sıra olmadan sayfalar arasında kayıt atlanabilir.
      .order("media_id")
      .range(rows.length, rows.length + PAGE_ROWS - 1)
      .returns<LibraryRow[]>();
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE_ROWS) break;
  }
  return rows;
}

/** O yıl bitirilenler (yıl özeti), en son biten önce: sunucudaki özetle aynı kural, bitirme tarihi o yıl içinde. */
export async function listFinishedIn(userId: string, year: number): Promise<LibraryItem[]> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  // Tekrar izleme / okuma tarihleri dizide; sunucuda aralıkla süzülemediği için tekrarı olanlar burada elenir.
  const { data, error } = await supabase
    .from("user_library")
    .select(`${LIBRARY_SELECT}, finished_on, past_finishes`)
    .eq("user_id", userId)
    .or(`and(finished_on.gte.${from},finished_on.lte.${to}),past_finishes.neq.{}`)
    .returns<(LibraryRow & { finished_on: string | null; past_finishes: (string | null)[] | null })[]>();
  if (error) throw error;
  const last = (r: { finished_on: string | null; past_finishes: (string | null)[] | null }) =>
    [...(r.past_finishes ?? []), r.finished_on]
      .filter((d): d is string => !!d && d >= from && d <= to)
      .sort()
      .pop() ?? null;
  const dated = (data ?? [])
    .filter((r) => r.media_items !== null)
    .map((r) => ({ r, at: last(r) }))
    .filter((x): x is { r: (typeof x)["r"]; at: string } => x.at !== null)
    .sort((a, b) => b.at.localeCompare(a.at));
  return mergeDuplicates(dated.map((x) => toItem(x.r)));
}

/** Devam edenler, en son güncellenen önce (ana ekran widget'ı; bütün kütüphaneyi çekmeden). */
export async function listInProgress(userId: string, limit = 5): Promise<LibraryItem[]> {
  const { data, error } = await supabase
    .from("user_library")
    .select(LIBRARY_SELECT)
    .eq("user_id", userId)
    .eq("status", "in_progress")
    .order("updated_at", { ascending: false })
    .limit(limit * 2)
    .returns<LibraryRow[]>();
  if (error) throw error;
  return toLibraryItems(data ?? []).slice(0, limit);
}

/**
 * Birden çok içeriği tek seferde kütüphaneye ekler ya da günceller (Toplu ekle ekranı).
 * Puan gönderilmediği için mevcut puanlar korunur; durum ve sahiplik seçilene göre yazılır.
 */
export async function saveLibraryEntries(
  userId: string,
  mediaIds: string[],
  /** `owned` verilmezse mevcut sahiplik bilgisine dokunulmaz (ör. aramadan toplu durum). */
  entry: { status: LibraryStatus; owned?: boolean; ownedPlatform?: string | null },
): Promise<void> {
  if (mediaIds.length === 0) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from("user_library").upsert(
    mediaIds.map((media_id) => ({
      user_id: userId,
      media_id,
      status: entry.status,
      ...(entry.owned !== undefined
        ? { owned: entry.owned, owned_platform: entry.owned ? (entry.ownedPlatform ?? null) : null }
        : {}),
      source: "manual",
      updated_at: now,
    })),
  );
  if (error) throw error;
  if (entry.status === "completed") emitFinished();
}

/**
 * Listedekileri "sonra" olarak ekler (İzleyeceğim, Okuyacağım…). Kütüphanede olanlara dokunulmaz: bitirdiğin bir şey
 * geri "sonra"ya dönmesin. Yeni eklenenlerin sayısı döner.
 */
export async function addToPlanned(userId: string, mediaIds: string[]): Promise<number> {
  let added = 0;
  for (let i = 0; i < mediaIds.length; i += 200) {
    const { data, error } = await supabase
      .from("user_library")
      .upsert(
        mediaIds
          .slice(i, i + 200)
          .map((media_id) => ({ user_id: userId, media_id, status: "planned", source: "manual" })),
        { onConflict: "user_id,media_id", ignoreDuplicates: true },
      )
      .select("media_id");
    if (error) throw error;
    added += data?.length ?? 0;
  }
  return added;
}

/**
 * Toplu içe aktarma (Spotify, YouTube Music, Netflix, Letterboxd…). Yeni kayıtlar "import" kaynağıyla eklenir;
 * kütüphanede olanların yalnızca durumu ve (verildiyse) puanı güncellenir — kaynak ve zaman korunur, Akış dolmaz.
 */
export async function importLibraryEntries(
  /** `finishedOn` ("2024-05-31") bilinmiyorsa kayıt hiçbir yılın özetinde sayılmaz. */
  entries: { mediaId: string; status: LibraryStatus; rating?: number | null; finishedOn?: string | null }[],
): Promise<void> {
  for (let i = 0; i < entries.length; i += 200) {
    const { error } = await supabase.rpc("import_library", {
      p_items: entries.slice(i, i + 200).map((e) => ({
        media_id: e.mediaId,
        status: e.status,
        rating: e.rating ?? null,
        ...(e.finishedOn ? { finished_on: e.finishedOn } : {}),
      })),
    });
    if (error) throw error;
  }
}

const STATUS_RANK: Record<string, number> = { completed: 4, in_progress: 3, planned: 2, dropped: 1 };

/**
 * Başlık anahtarı: büyük/küçük harf, aksan, noktalama, ™ ® © ve boşluklar fark etmez ("DOOM™ Eternal" = "Doom Eternal",
 * "INSIDE" = "Inside", "Pokémon" = "Pokemon"). ™ normalize'dan önce atılır (NFKD onu "TM" harflerine açar); I / ı / i
 * aynı sayılır (Türkçe küçültme "INSIDE"ı "ınsıde", "Inside"ı "ınside" yapıyordu).
 */
export const titleKey = (type: string, title: string) =>
  `${type}:${title
    .replace(/[™®©]/g, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/[^\p{L}\p{N}]+/gu, "")}`;

/**
 * Aynı içeriğin birden çok kaydı (ör. oyun hem Steam hem Xbox'tan, film iki kaynaktan) tek kartta birleşir:
 * en ileri durum, en yüksek puan, toplam oynama süresi, sahiplik ve bütün platformlar korunur.
 * Liste en yeni önce geldiği için kartın içerik sayfası en son güncellenen kayıttır.
 */
export function mergeDuplicates(items: LibraryItem[]): LibraryItem[] {
  const byKey = new Map<string, LibraryItem>();
  const out: LibraryItem[] = [];
  for (const item of items) {
    const key = titleKey(item.media.type, item.media.title);
    const first = byKey.get(key);
    if (!first) {
      const copy: LibraryItem = {
        ...item,
        mergedSources: [item.ownedPlatform ?? item.source],
        mergedMediaIds: [item.media.id],
      };
      byKey.set(key, copy);
      out.push(copy);
      continue;
    }
    if ((STATUS_RANK[item.status] ?? 0) > (STATUS_RANK[first.status] ?? 0)) first.status = item.status;
    if ((item.rating ?? 0) > (first.rating ?? 0)) first.rating = item.rating;
    if (item.playtimeMinutes) first.playtimeMinutes = (first.playtimeMinutes ?? 0) + item.playtimeMinutes;
    first.owned = first.owned || item.owned;
    if (!first.track && item.track) first.track = item.track;
    if (!first.progress && item.progress) first.progress = item.progress;
    // Birleşen kayıtlardan en eskisi: içeriğin kütüphaneye ilk girdiği an.
    if (item.addedAt && (!first.addedAt || item.addedAt < first.addedAt)) first.addedAt = item.addedAt;
    first.mergedSources = [...new Set([...(first.mergedSources ?? []), item.ownedPlatform ?? item.source])];
    first.mergedMediaIds = [...(first.mergedMediaIds ?? []), item.media.id];
    if (!first.media.posterUrl && item.media.posterUrl)
      first.media = { ...first.media, posterUrl: item.media.posterUrl };
  }
  return out;
}
